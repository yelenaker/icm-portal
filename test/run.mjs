// node test/run.mjs - synthetic data only.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const read = f => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');

/* ---- core.html: reading the different yearly layouts ---- */
const c = vm.createContext({ Intl });
vm.runInContext(read('core.html').replace(/<\/?script>/g, '') + ';this.Core = Core', c);
const { Core } = c;
assert.equal(Core.num('1 400,00'), 1400); assert.equal(Core.num('33 892 €'), 33892); assert.equal(Core.num('2.5'), 2.5); assert.equal(Core.num('1,054'), 1054); assert.equal(Core.num('#VALUE!'), null); assert.equal(Core.num('-'), null);
assert.equal(Core.date('31. 08 1984'), '1984-08-31'); assert.equal(Core.date('30.12.1899'), ''); assert.equal(Core.date('1899-12-30'), '');
assert.equal(Core.countryCode('Bosna a Hercegovina'), 'BA'); assert.equal(Core.countryCode('Montenegro (FIIT)'), 'ME'); assert.equal(Core.countryCode('Juhoafrická republika'), 'ZA');
assert.equal(Core.reimbursed('ok ok 105.31 Eur'), 105.31); assert.equal(Core.reimbursed('5.12.'), null); assert.equal(Core.reimbursed('-'), null);
assert.equal(Core.greenOf('nie, auto'), 'no'); assert.equal(Core.greenOf('autobus'), 'bus'); assert.equal(Core.greenOf('CARPOOLING'), 'carpool');
assert.equal(Core.semester('2025-02-15'), 'winter'); assert.equal(Core.semester('2025-02-16'), 'summer'); assert.equal(Core.semester('2025-09-01'), 'winter');

const sheet = (name, rows) => ({ gid: 1, name, rows, typed: {}, formulas: rows.map(() => []), bg: {}, fg: {}, lists: {} });
const H = ['Č. zmluvy', 'Fakulta STU', 'Koordinátorka', 'Flow', 'Type', 'Meno', 'Priezvisko', 'Folder', 'Krajina', 'Univerzita', 'Začiatok', 'Koniec', 'Grant-I', 'Grant Cestovné', 'Grant inklúzia', 'Celkový', 'Platba leteniek', 'Pohlavie', 'Ak. Rok', 'Nationality'];
const S = (n, last, uni, total) => [n, 'UM', 'Anna', 'IN', 'teaching', 'Test', last, '', 'Ukraine', uni, '1.9.2025', '5.9.2025', '', '', '', total, '', 'F', '2025/2026', ''];
for (const extra of [[], ['']]) { // 2024 has one more column before "typ"
  const P = (r, k, u, type, nums) => [r, k, u, ...extra, type, ...nums];
  const N = (no, sum, m, b) => ['1', '1', '1', '1', '10', '', no, '1', '1', '1', sum, '', '', '', m, b];
  const raw = { sheets: [
    sheet('výučba_tréning', [H, S('1', 'A', 'ALPHA UNIVERSITY OF TESTING', '1 000,00'), S('2', '', 'BETA UNIVERSITY', '500'), S('3', 'C', 'Elsewhere', '7')]),
    sheet('Plán', [
      ['', '', '', ...extra, 'STU (outgoing)', '', '', '', '', '', '', 'Partner (incoming)', '', '', '', '', '', 'No. Mobility', 'TOTAL', 'No. Mobility v zmluve', 'Rozpočet v zmluve'],
      ['R', 'Krajina', 'University ', ...extra, 'typ '],
      P('2', 'Ukraine', 'Alpha University of Testing (SvF)', 'teaching', N('2', '90', '5', '3 000,00')),
      P('', '', 'Beta University', 'teaching', N('1', '40', '', '')),
      P('3', 'Egypt', 'Gamma', 'teaching', N('1', '40', '', '')),
      ['', '', '', ...extra, '', '4', '4'],
    ]),
  ] };
  const p = Core.parse(raw, '2024', '2026-01-01');
  assert.deepEqual([...p.records].map(r => r.status), ['completed', 'reserved', 'completed']); assert.equal(p.records[0].region, '2'); assert.equal(p.records[0].days, 5);
  assert.equal(p.plan[0].group, p.plan[1].group); assert.notEqual(p.plan[1].group, p.plan[2].group);
  const b = Core.budget(p.plan, p.records), r2 = b.find(x => x.region === '2');
  assert.equal(r2.budget, 3000); // shared budget counted once
  assert.equal(b.find(x => x.region === '3').budget, 50); // no contract yet: planned sum
  assert.equal(b.reduce((s, x) => s + x.used + x.reserved, 0), 1507); // nothing lost, even outside Plán
}

{ // Budget rules: rates per year, a stale partner amount, regular and green travel
  const row = (o) => Array.from({ length: 24 }, (_, i) => o[i] === undefined ? '' : String(o[i])), W = [];
  const plan = sheet('Plán', [row({ 3: 'STU (outgoing)', 10: 'Partner (incoming)', 18: 'No. Mobility v zmluve', 19: 'Rozpočet v zmluve', 21: 'Grant - sums' }), row({ 0: 'R', 1: 'Krajina', 2: 'University', 3: 'typ' }),
    row({ 0: 1, 1: 'Albania', 2: 'One', 3: 'teaching', 18: 4, 19: 700, 20: 900, 21: 'OUT Staff do 14.', 22: 190 }), row({ 1: 'Kosovo', 2: 'Two', 3: 'teaching', 18: 3, 19: 100, 21: 'OUT Staff od 15.', 22: 133 }),
    row({ 0: 2, 1: 'Ukraine', 2: 'Three', 3: 'teaching', 19: 50, 20: 50, 21: 'IN Student', 22: 850 }), row({ 1: 'Georgia', 3: 'training', 21: 'monthly', 22: 250 })]);
  const p = Core.parse({ sheets: [plan] }, '2026', '2026-01-01');
  assert.equal(Core.budget(p.plan, []).reduce((s, r) => s + r.budget, 0), 950); // the country total 900 wins over 700 + 100
  assert.equal(Core.budget(p.plan, []).reduce((s, r) => s + r.contracted, 0), 7);
  assert.equal(p.warnings.filter(w => w.type === 'block').length, 1); assert.equal(JSON.stringify(p.rates), '{"OUT_staff14":190,"OUT_staff15":133,"IN_long":850,"incl_month":250}');
  const r = (x) => ({ project: '2026', status: 'completed', flow: 'OUT', kind: 'teaching', paid: 14, road: 2, grant: 14 * 190 + 2 * 133, travel: 417, incl: 0, total: 14 * 190 + 2 * 133 + 417, green: 'bus', ...x }), types = x => Core.check(r(x), p.rates).map(c => c.type).join();
  assert.equal(types({}), ''); assert.equal(types({ green: 'no' }), 'greenHigh'); assert.equal(types({ travel: 309, total: 2926 + 309 }), 'greenLow'); assert.equal(types({ project: '2023' }), 'travelOdd'); assert.equal(types({ grant: 2900 }), 'grant,sum');
  assert.equal(types({ flow: 'IN', kind: 'long', paid: 3, road: 0, grant: 2550, incl: 750, total: 2550 + 750 + 417 }), ''); assert.equal(types({ status: 'undated', grant: 1 }), '');
}
// Empty values never become a group of their own, and the count says how many records were used.
const rec = (x) => ({ fac: 'UM', flow: 'IN', stay: [], total: 10, days: 5, uk: 'u', country: 'UA', ...x });
let pv = Core.pivot([rec({}), rec({ fac: '' }), rec({ fac: 'SvF', flow: '' })], 'fac', 'flow', 'count');
assert.deepEqual([pv.rows.map(r => r.key).join(), pv.used, pv.total], ['UM', 1, 1]);
assert.equal([...Core.months('2024-11', '2025-02')].join(), '2024-11,2024-12,2025-01,2025-02'); assert.equal(Core.months('', '').length, 0); assert.equal(Core.months('2024-01', '2924-01').length, 72);
pv = Core.pivot([rec({ stay: ['2024-01', '2024-02'] }), rec({ stay: ['2024-02'] })], 'stay', '', 'count');
assert.deepEqual([...pv.rows].map(r => r.key + '=' + r.total).join(), '2024-01=1,2024-02=2'); assert.equal(pv.total, 2); // a person is counted once in the total
assert.equal(Core.MEASURES.perDay([rec({}), rec({ total: 20 }), rec({ days: null })]), 3);
{ // prepared numbered rows are hidden, a person without documents is not
  const st = sheet('štúdium', [['No', 'Name', 'F'], ['1', 'Ann', '5'], ['2', '', '0'], ['', '', '']]), ds = sheet('doc_student', [['No', 'Visa'], ['1', ''], ['2', '']]); st.formulas[2] = [2];
  const p = { tabs: { student: st, docStudent: ds }, records: [{ tab: 'student', num: '1' }] };
  assert.equal([...Core.filledRows(p, st)].join(), '0,1'); assert.equal([...Core.filledRows(p, ds)].join(), '0,1');
}

/* ---- Code.gs: access rules and writes ---- */
function server({ user, people = [], cells = [], formulas = {} }) {
  const log = [], props = { OWNER: 'owner@x.sk', PEOPLE: JSON.stringify(people), PROJECTS: JSON.stringify([{ label: '2023', id: 'P' }]) };
  const range = (r, c, h = 1, w = 1) => ({
    getDisplayValues: () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => String(cells[r - 1 + i]?.[c - 1 + j] ?? ''))),
    getValues: () => Array.from({ length: h }, (_, i) => [cells[r - 1 + i]?.[0]]),
    getFormulas: () => [Array.from({ length: w }, (_, j) => formulas[c - 1 + j] || '')], getFormulasR1C1: () => [Array.from({ length: w }, (_, j) => formulas[c - 1 + j] || '')],
    setValue: v => log.push([r, c, v]), setFormulaR1C1: v => log.push([r, c, 'F' + v]), clearContent: () => log.push([r, c, null]), copyTo: () => {},
  });
  const sh = { getSheetId: () => 7, getLastRow: () => cells.length, getLastColumn: () => cells[0].length, getMaxRows: () => 99, getRange: range, insertRowAfter: r => log.push(['insert', r]) };
  const ctx = vm.createContext({
    console: { log() {} }, Session: { getActiveUser: () => ({ getEmail: () => user }) }, LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => props[k] = v }) },
    SpreadsheetApp: { flush() {}, openById: id => { if (id !== 'P') throw new Error('no such file'); return { getSheets: () => [sh] }; }, CopyPasteType: {} },
  });
  vm.runInContext(read('Code.gs'), ctx);
  return { api: ctx.api, log, props };
}
const cells = [['No', 'Name', 'Sum', 'Phone'], [1, 'Ann', '5', ''], [2, 'Bob', '6', '']], F = { 2: '=1' };
const row = { project: 'P', gid: 7, row: 2, before: ['1', 'Ann', '5', ''] };
const people = [{ email: 'c@x.sk', name: 'C', role: 'coordinator' }, { email: 'v@x.sk', name: 'V', role: 'viewer' }];
assert.throws(() => server({ user: 'x@x.sk' }).api('boot'), /NO_ACCESS/); assert.throws(() => server({ user: '' }).api('boot'), /NO_EMAIL/);
assert.throws(() => server({ user: 'v@x.sk', people }).api('saveRow', row), /FORBIDDEN/);
for (const a of ['clearRow', 'savePeople', 'saveProjects']) assert.throws(() => server({ user: 'c@x.sk', people }).api(a, row), /FORBIDDEN/);
assert.equal(server({ user: 'c@x.sk', people }).api('boot').people, null);
let s = server({ user: 'c@x.sk', people, cells, formulas: F });
s.api('saveRow', { ...row, changes: { 1: 'Eve', 3: '0903 111' } }); assert.deepEqual(s.log, [[2, 2, 'Eve'], [2, 4, "'0903 111"]]); // only the changed cells
s = server({ user: 'c@x.sk', people, cells, formulas: F });
assert.throws(() => s.api('saveRow', { ...row, before: ['1', 'Old', '5', ''], changes: { 1: 'Eve' } }), /CONFLICT/);
assert.throws(() => s.api('saveRow', { ...row, changes: { 1: 'Eve', 2: '9' } }), /FORMULA/); assert.throws(() => s.api('saveRow', { ...row, changes: { 1: '=A1' } }), /FORMULA/);
assert.throws(() => s.api('load', { project: 'other' }), /UNKNOWN_PROJECT/); assert.deepEqual(s.log, []);
assert.equal(s.api('addRow', { project: 'P', gid: 7 }).row, 4); assert.deepEqual(s.log, [[4, 3, 'F=1'], [4, 1, '3']]);
s = server({ user: 'owner@x.sk', cells, formulas: F });
s.api('clearRow', row); assert.deepEqual(s.log, [[2, 2, null]]); // number and formula stay
s.api('savePeople', { people: [{ name: 'New', email: ' New@X.sk ', role: 'coordinator' }] }); assert.match(s.props.PEOPLE, /"new@x.sk"/);
assert.throws(() => s.api('savePeople', { people: [{ name: 'N', email: 'bad', role: 'admin' }] }), /BAD_PERSON/);
assert.throws(() => s.api('saveProjects', { projects: [{ label: '2027', id: 'missing' }] }), /no such file/);
console.log('all tests passed');
