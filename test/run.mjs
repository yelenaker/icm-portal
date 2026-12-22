// node test/run.mjs - synthetic data only.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { page } from '../build.mjs';
const read = f => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');

/* ---- core.html: reading the different yearly layouts ---- */
const c = vm.createContext({ Intl, TextEncoder });
vm.runInContext(read('core.html').replace(/<\/?script>/g, '') + ';this.Core = Core', c);
const { Core } = c, plainOf = x => JSON.parse(JSON.stringify(x));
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

{ // Budget Overview: contract parts and a line for every country; managers matched to the plan; recalculation by the rates; own travel prices
  const plan = sheet('Plán', [['', '', '', 'STU (outgoing)', '', '', '', '', '', '', 'Partner (incoming)', '', '', '', '', '', '', '', 'No. Mobility v zmluve', 'Rozpočet v zmluve'], ['R', 'Krajina', 'University', 'typ', 'No.'], ['2', 'Ukraine', 'LVIV POLYTECHNIC (SjF)', 'teaching', '1', '', '', '', '100', '', '', '', '', '', '', '', '', '', '3', '900']]);
  const over = sheet('Budget Overview', [['Country', 'Mobility budget GA', 'Inclusion GA', 'No Mobility GA', 'OS GA', 'TOTAL Used'], ['Ukraine', '900', '100', '3', '1500', '10'], ['Cuba', '50', '', '1', '500', ''], ['TOTAL', '900', '100', '4', '2000', '10'], [], ['Budget overview', 'Mobility', 'OS', 'Inclusion'], ['Total in GA', '850', '1500', '100']]);
  const man = sheet('projektoví manažéri', [['Krajina', 'Univerzita', '', 'STU projektový manažér', 'STU email', 'projektový manažér z partnerskej UNI'], ['Ukraine', 'Lviv Polytechnic', 'Anna', 'Test Manager', 'm@x.sk', ''], ['', '', '', '', '', '']]);
  const p = Core.parse({ sheets: [plan, over, man] }, '2025', '2025-10-01'), st = plainOf(p.sheetTotals);
  assert.deepEqual(st.contract, { mobility: 850, os: 1500, incl: 100 }); assert.deepEqual(st.lines.map(l => [l.code, l.budget, l.used, l.os]), [['UA', 900, 10, 1500], ['CU', 50, 0, 500]]);
  assert.deepEqual(p.managers.map(m => [m.uk === p.plan[0].uk, m.stu, m.mail, m.country]).flat(), [true, 'Test Manager', 'm@x.sk', 'UA']);
  const r = { project: '2025', status: 'completed', kind: 'teaching', flow: 'OUT', paid: 5, road: 2, grant: 100, travel: 309, incl: 0, total: 409, green: 'bus' }, rates = { OUT_staff14: 180, OUT_staff15: 126 };
  assert.equal(Core.expected(r, rates), 7 * 180 + 417); assert.equal(Core.expected({ ...r, paid: 0, green: '' }, rates), 409);
  assert.equal(Core.expected({ ...r, grant: 309, travel: 1260, green: '' }, rates), 1569); // swapped columns are not counted twice
  Core.setTravel({ 2025: [[10, 1, 2]] }); assert.equal(Core.travelOf('2025')[0][1], 1); assert.notEqual(Core.travelOf('2024')[0][1], 1); Core.setTravel({});
}
/* ---- api.html: sign-in, reading, the local copy and writes, against a fake Google ---- */
const ID = 'P'.repeat(30);
const box = (o = {}) => ({ o, getItem: k => o[k] ?? null, setItem: (k, v) => o[k] = v, removeItem: k => delete o[k], clear() { for (const k in o) delete o[k]; } });
function browser({ cells = [], hash = '', token = true, status = 200, ses = box(), loc = box() } = {}) {
  const sent = [], kept = {}, went = [];
  if (token) ses.o['icm.token'] = JSON.stringify({ value: 'T', until: Date.now() + 1e6 });
  loc.o['icm.projects'] = JSON.stringify([{ label: '2025', id: ID }]);
  const fetch = async (url, o) => {
    if (o.method === 'POST') sent.push([url.split(ID)[1], JSON.parse(o.body)]);
    const range = decodeURIComponent(new URL(url).searchParams.get('ranges') || ''), row = +(/!A(\d+)/.exec(range) || [])[1];
    return { ok: status === 200, status, json: async () => ({ email: 'a@x.sk', properties: { title: 'T' }, sheets: [{ properties: { sheetId: 7, title: "O'K", gridProperties: { rowCount: 3 } }, data: [{ rowData: (row ? cells.slice(row - 1, row) : cells).map(values => ({ values })) }] }] }) };
  };
  const ctx = vm.createContext({ Core, URLSearchParams, URL, Response, crypto: globalThis.crypto, console, setTimeout, clearTimeout, fetch, sessionStorage: ses, localStorage: loc, BroadcastChannel: class { postMessage() {} },
    location: { origin: 'https://x.io', pathname: '/p/', hash, assign: u => went.push(u), replace: u => went.push(u) }, history: { replaceState() {} }, window: { close() {}, open: () => null },
    caches: { open: async () => ({ put: async (k, r) => kept[k] = await r.text(), match: async k => kept[k] && new Response(kept[k]), delete: async k => delete kept[k] }), delete: async () => { for (const k in kept) delete kept[k]; } } });
  vm.runInContext(read('api.html').replace(/<\/?script>/g, '') + ';this.Api = Api', ctx);
  return { Api: ctx.Api, sent, kept, went, ses, loc };
}
const X = (v, n, f, type) => ({ formattedValue: v, effectiveValue: { numberValue: n }, userEnteredValue: f && { formulaValue: f }, userEnteredFormat: { numberFormat: { type } } });
const grid = [[X('No'), X('Name'), X('Sum'), X('From')], [X('1', 1), X('Ann'), X('5', 5, '=1'), X('1.9.2025', 45901, '', 'DATE')], [{}, {}, X('0', 0, '=1')]];
const at = { project: ID, gid: 7, row: 2, before: ['1', 'Ann', 'old result', '1.9.2025'] };
{ // drop-down lists: typed in, or taken from another sheet
  const list = (type, ...v) => ({ dataValidation: { condition: { type, values: v.map(x => ({ userEnteredValue: x })) } } }), raw = { sheets: [{ ...sheet("O'K", [['a', 'b', 'c'], ['x', 'y', 'z'], ['q', '', '']]), gid: 7 }] };
  await browser({ cells: [[list('ONE_OF_LIST', 'IN', 'OUT'), list('ONE_OF_RANGE', "='O''K'!$A$2:$A"), list('ONE_OF_RANGE', '=$B$2:$B$3'), list('ONE_OF_RANGE', '=Gone!A1:A3')]] }).Api.call('lists', { project: ID, raw });
  assert.deepEqual(plainOf(raw.sheets[0].lists), { 0: ['IN', 'OUT'], 1: ['x', 'q'], 2: ['y'] });
}
let b = browser({ cells: grid }), raw = plainOf(await b.Api.call('load', { project: ID }));
assert.deepEqual(raw.sheets[0].rows, [['No', 'Name', 'Sum', 'From'], ['1', 'Ann', '5', '1.9.2025']]); // the formula-only tail is dropped
assert.equal(raw.sheets[0].typed['1_3'], '2025-09-01'); assert.deepEqual(raw.sheets[0].formulas[1], [2]); assert.equal(raw.sheets[0].typed['2_2'], undefined);
await b.Api.call('saveRow', { ...at, changes: { 1: 'Eve', 3: '0903 111' } });
assert.deepEqual(b.sent[0], ['/values:batchUpdate', { valueInputOption: 'USER_ENTERED', data: [{ range: "'O''K'!B2", values: [['Eve']] }, { range: "'O''K'!D2", values: [["'0903 111"]] }] }]); // only the changed cells
b = browser({ cells: grid });
await assert.rejects(b.Api.call('saveRow', { ...at, before: ['1', 'Old', '5', '1.9.2025'], changes: { 1: 'Eve' } }), /CONFLICT/);
await assert.rejects(b.Api.call('saveRow', { ...at, changes: { 2: '9' } }), /FORMULA/); await assert.rejects(b.Api.call('saveRow', { ...at, changes: { 1: ' =A1' } }), /FORMULA/);
await assert.rejects(b.Api.call('clearRow', { ...at, before: ['1', 'Old', '5', ''] }), /CONFLICT/); assert.equal(b.sent.length, 0); // nothing was written
await b.Api.call('clearRow', at); assert.deepEqual(b.sent[0][1].data.map(d => d.range), ["'O''K'!B2", "'O''K'!D2"]); // number and formula stay
b = browser({ cells: grid }); assert.equal((await b.Api.call('addRow', { project: ID, gid: 7, values: { 1: '+421 9', 2: 'x' } })).row, 3);
let q = b.sent[0][1].requests; assert.ok(!q.some(r => r.appendDimension)); assert.ok(q.some(r => r.insertDimension)); // the next row holds something: insert, never overwrite
assert.deepEqual(q.filter(r => r.updateCells).map(r => [r.updateCells.range.startRowIndex, r.updateCells.range.startColumnIndex, r.updateCells.rows[0].values[0].userEnteredValue]), [[2, 0, { numberValue: 2 }], [2, 1, { stringValue: '+421 9' }]]);
await assert.rejects(browser({ token: false }).Api.call('load', { project: ID }), /EXPIRED/); await assert.rejects(browser({ token: false }).Api.call('saveRow', at), /EXPIRED/);
await assert.rejects(browser({ status: 401 }).Api.call('load', { project: ID }), /EXPIRED/); await assert.rejects(browser({ status: 403 }).Api.call('load', { project: ID }), /NO_ACCESS/);
{ // the local copy never holds personal details, and the statistics from it are the same
  const secret = ['Číslo pasu', 'Telefón', 'Email', 'Adresa', 'Dátum narodenia', 'Folder'], st = sheet('výučba_tréning', [[...H.map(h => h === 'Folder' ? 'x' : h), ...secret], [...S('1', 'One', 'Uni', '100'), ...secret.map(() => 'SECRET')]]);
  st.typed['1_' + H.length] = 'SECRET'; const gone = sheet('Zrušené mobility', [['1', 'UM', 'SECRET', 'IN', 'SECRET', 'SECRET']]), docs = sheet('doc_staff', [['No', 'Visa', 'Pas'], ['1', 'ok', 'SECRET']]), other = sheet('projektoví manažéri', [['SECRET']]);
  const full = { sheets: [st, gone, docs, other] }, lean = browser().Api.lean(full); assert.ok(!JSON.stringify(lean).includes('SECRET'));
  const [p1, p2] = [full, lean].map(r => { const p = Core.parse(r, '2025', '2025-10-01'); return plainOf([p.records.map(({ sheet, docSheet, folder, ...r }) => r), p.cancelled, p.plan]); }); assert.deepEqual(p1, p2); assert.equal(p1[1].length, 1);
}
b = browser({ cells: grid }); await b.Api.call('load', { project: ID }); await new Promise(f => setTimeout(f, 20)); assert.ok((await b.Api.call('copy', { project: ID })).raw);
{ // sign-in: the answer counts only for the request this tab made
  const ses = box(); let a = browser({ token: false, ses }); a.Api.renew(); const u = new URL(a.went[0]).searchParams; assert.equal(u.get('redirect_uri'), 'https://x.io/p/'); assert.equal(u.get('prompt'), 'none');
  assert.equal(browser({ token: false, hash: '#state=page.fake&access_token=EVIL&expires_in=3599' }).Api.arrive(), 'failed');
  a = browser({ token: false, ses, hash: '#state=' + u.get('state') + '&access_token=T&expires_in=3599' }); assert.equal(a.Api.arrive(), ''); assert.ok(a.Api.signedIn());
}
{ const link = b.Api.setupLink(); assert.deepEqual(plainOf(browser({ hash: link.slice(link.indexOf('#')) }).Api.setup()), { projects: [{ label: '2025', id: ID }], settings: { hide: [], travel: {} } }); assert.equal(browser({ hash: '#setup=%5B%5B%22a%22%2C%22b%22%5D%5D' }).Api.setup(), null); }
{ // settings from a link are checked: unknown pages, texts and unchanged prices are dropped
  const a = browser(), T = Core.defaultTravel('2025').map(x => x.slice()); T[0][1] = 99; a.Api.saveSettings({ hide: ['docs', 'admin', '<b>'], travel: { 2025: T, 2024: Core.defaultTravel('2024'), 2026: [['x', '<b>', 1]] } });
  const l = a.Api.setupLink(), got = plainOf(browser({ hash: l.slice(l.indexOf('#')) }).Api.setup()).settings; assert.deepEqual(got.hide, ['docs']); assert.deepEqual(Object.keys(got.travel), ['2025']); assert.equal(got.travel[2025][0][1], 99);
}
await assert.rejects(b.Api.call('saveProjects', { projects: [{ label: '2027', id: 'bad' }] }), /BAD_PROJECT/);
for (const [, code] of page().matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(code); // the built page has no syntax errors, such as a name used twice
console.log('all tests passed');
