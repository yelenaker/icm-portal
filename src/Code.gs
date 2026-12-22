/**
 * ICM Portal server. The Google Sheets are the only database; accounts and the
 * project list live in Script Properties so nothing is ever added to the sheets.
 * Names ending in "_" are private: google.script.run cannot call them.
 */
const ROLES = ['admin', 'coordinator', 'viewer'];

/** Run once from the editor before deploying: records the owner (always admin). */
function setup() {
  const p = PropertiesService.getScriptProperties();
  if (p.getProperty('OWNER')) return;
  p.setProperty('OWNER', Session.getEffectiveUser().getEmail().toLowerCase());
  p.setProperty('PROJECTS', '[]');
  p.setProperty('PEOPLE', '[]');
}

function doGet() {
  return HtmlService.createTemplateFromFile('index').evaluate()
    .setTitle('ICM Portal · STU')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL) // for GitHub Pages; app.html refuses any other site
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
function include_(name) { return HtmlService.createHtmlOutputFromFile(name).getContent(); }

/** Single entry point, so that every call passes the same access check. */
function api(action, args) {
  const me = me_();
  const a = ACTIONS_[action];
  if (!a) throw new Error('UNKNOWN_ACTION');
  if (ROLES.indexOf(me.role) > ROLES.indexOf(a.role)) throw new Error('FORBIDDEN');
  if (!a.write) return a.run(args || {}, me);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('BUSY');
  try {
    const res = a.run(args || {}, me);
    SpreadsheetApp.flush();
    // Values are left out on purpose: they are personal data.
    console.log(JSON.stringify({ by: me.email, action: action, project: args.project, sheet: args.gid, row: args.row }));
    return res;
  } finally { lock.releaseLock(); }
}

const ACTIONS_ = {
  boot: { role: 'viewer', run: (a, me) => ({ me: me, projects: projects_(), people: me.role === 'admin' ? people_() : null, owner: prop_('OWNER') }) },
  load: { role: 'viewer', run: a => load_(a.project) },
  saveRow: { role: 'coordinator', write: true, run: a => saveRow_(a) },
  addRow: { role: 'coordinator', write: true, run: a => addRow_(a) },
  clearRow: { role: 'admin', write: true, run: a => clearRow_(a) },
  savePeople: { role: 'admin', write: true, run: a => savePeople_(a.people) },
  saveProjects: { role: 'admin', write: true, run: a => saveProjects_(a.projects) },
};

function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k); }
function people_() { return JSON.parse(prop_('PEOPLE') || '[]'); }
function projects_() { return JSON.parse(prop_('PROJECTS') || '[]'); }

function me_() {
  const email = Session.getActiveUser().getEmail().toLowerCase();
  if (!prop_('OWNER')) throw new Error('NOT_SET_UP');
  if (!email) throw new Error('NO_EMAIL');
  if (email === prop_('OWNER')) return { email: email, name: email, role: 'admin' };
  const p = people_().find(x => x.email === email);
  if (!p) throw new Error('NO_ACCESS ' + email);
  return p;
}

function savePeople_(people) {
  const seen = {};
  const clean = people.map(p => {
    const email = String(p.email || '').trim().toLowerCase(), name = String(p.name || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !name || ROLES.indexOf(p.role) < 0 || seen[email]) throw new Error('BAD_PERSON ' + email);
    seen[email] = 1;
    return { email: email, name: name, role: p.role };
  });
  PropertiesService.getScriptProperties().setProperty('PEOPLE', JSON.stringify(clean));
  return clean;
}

function saveProjects_(list) {
  const known = projects_().map(p => p.id), seen = {};
  const clean = list.map(p => {
    const id = (String(p.id).match(/\/d\/([\w-]+)/) || [0, String(p.id).trim()])[1], label = String(p.label || '').trim();
    if (!label || seen[id] || seen[label]) throw new Error('BAD_PROJECT ' + label);
    seen[id] = seen[label] = 1;
    if (known.indexOf(id) < 0) SpreadsheetApp.openById(id); // throws when it cannot be opened
    return { label: label, id: id };
  });
  PropertiesService.getScriptProperties().setProperty('PROJECTS', JSON.stringify(clean));
  return clean;
}

function open_(project) {
  // Only spreadsheets on the admin's list can be reached.
  const p = projects_().find(x => x.id === project);
  if (!p) throw new Error('UNKNOWN_PROJECT');
  return SpreadsheetApp.openById(p.id);
}

function load_(project) {
  const ss = open_(project), tz = ss.getSpreadsheetTimeZone();
  return {
    project: project, title: ss.getName(), url: ss.getUrl(),
    sheets: ss.getSheets().filter(s => !s.isSheetHidden()).map(s => readSheet_(s, tz)),
  };
}

function readSheet_(sheet, tz) {
  const out = { gid: sheet.getSheetId(), name: sheet.getName(), rows: [], typed: {}, formulas: [], bg: {}, fg: {}, lists: {} };
  if (!sheet.getLastRow()) return out;
  const range = sheet.getDataRange(), values = range.getValues(), formulas = range.getFormulas();
  const bg = range.getBackgrounds(), fg = range.getFontColors();
  let rows = range.getDisplayValues(), last = rows.length;
  while (last && !rows[last - 1].some((x, c) => x !== '' && !formulas[last - 1][c])) last--; // drop the formula-only tail
  out.rows = rows = rows.slice(0, last);
  rows.forEach((row, r) => {
    const f = [];
    row.forEach((_, c) => {
      const v = values[r][c], k = r + '_' + c;
      if (formulas[r][c]) f.push(c);
      if (typeof v === 'number') out.typed[k] = v;
      else if (v instanceof Date) out.typed[k] = Utilities.formatDate(v, tz, 'yyyy-MM-dd');
      if (bg[r][c] !== '#ffffff') out.bg[k] = bg[r][c];
      if (fg[r][c] !== '#000000') out.fg[k] = fg[r][c];
    });
    out.formulas.push(f);
  });
  // Drop-down options per column, taken from the first cell in it that has any.
  if (last > 1) range.offset(1, 0, Math.min(last - 1, 40)).getDataValidations().forEach(row => row.forEach((d, c) => {
    if (!d || out.lists[c]) return;
    const type = d.getCriteriaType(), v = d.getCriteriaValues(), T = SpreadsheetApp.DataValidationCriteria;
    if (type === T.VALUE_IN_LIST) out.lists[c] = v[0].map(String);
    else if (type === T.VALUE_IN_RANGE) out.lists[c] = [].concat.apply([], v[0].getDisplayValues()).filter(String);
  }));
  return out;
}

function sheet_(a) {
  const s = open_(a.project).getSheets().find(x => x.getSheetId() === a.gid);
  if (!s) throw new Error('UNKNOWN_SHEET');
  return s;
}

/** Refuses the write when someone changed the row in Google Sheets since the page loaded it. */
function checkRow_(sheet, row, before) {
  if (!(row >= 1 && row <= sheet.getLastRow())) throw new Error('CONFLICT');
  const range = sheet.getRange(row, 1, 1, before.length), now = range.getDisplayValues()[0], formulas = range.getFormulas()[0];
  if (now.some((v, c) => !formulas[c] && v !== before[c])) throw new Error('CONFLICT');
  return formulas;
}

function put_(cell, value) {
  const v = String(value);
  if (/^\s*[=]/.test(v)) throw new Error('FORMULA');
  // Phone numbers and codes such as 0903… or +421… would lose their first character as numbers.
  cell.setValue(/^(\+|0)\d[\d ]*$/.test(v) ? "'" + v : v);
}

/** a: {project, gid, row, before: [display values], changes: {col: value}} - writes only the changed cells. */
function saveRow_(a) {
  const sheet = sheet_(a), formulas = checkRow_(sheet, a.row, a.before);
  const cols = Object.keys(a.changes).map(Number);
  if (cols.some(c => !(c >= 0 && c < a.before.length) || formulas[c])) throw new Error('FORMULA');
  cols.forEach(c => put_(sheet.getRange(a.row, c + 1), a.changes[c]));
}

/** Adds a record under the last numbered row, repeating that row's format, drop-downs and formulas. */
function addRow_(a) {
  const sheet = sheet_(a), width = sheet.getLastColumn();
  const nums = sheet.getRange(1, 1, sheet.getLastRow(), 1).getValues().map(r => r[0]);
  let from = nums.length;
  while (from && typeof nums[from - 1] !== 'number') from--;
  if (!from) throw new Error('NO_TEMPLATE');
  const to = from + 1;
  if (to > sheet.getMaxRows() || sheet.getRange(to, 1, 1, width).getDisplayValues()[0].some(String)) sheet.insertRowAfter(from);
  const src = sheet.getRange(from, 1, 1, width), dst = sheet.getRange(to, 1, 1, width);
  src.copyTo(dst, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
  src.copyTo(dst, SpreadsheetApp.CopyPasteType.PASTE_DATA_VALIDATION, false);
  const formulas = src.getFormulasR1C1()[0];
  formulas.forEach((f, c) => { if (f) sheet.getRange(to, c + 1).setFormulaR1C1(f); });
  const values = Object.assign({}, a.values);
  if (values[0] === undefined) values[0] = Math.max.apply(null, nums.filter(n => typeof n === 'number')) + 1;
  Object.keys(values).forEach(c => { if (!formulas[c]) put_(sheet.getRange(to, Number(c) + 1), values[c]); });
  return { row: to };
}

/** Empties a record but keeps its contract number and formulas, so other sheets' references survive. */
function clearRow_(a) {
  const sheet = sheet_(a), formulas = checkRow_(sheet, a.row, a.before);
  a.before.forEach((v, c) => { if (c && v !== '' && !formulas[c]) sheet.getRange(a.row, c + 1).clearContent(); });
}
