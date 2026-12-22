// Local preview without Google: node test/dev.mjs data.json [port]. Edits stay in memory.
// data.json: [{label, id, raw}] where raw is what load_() returns. Never commit real data.
import http from 'node:http';
import { readFileSync } from 'node:fs';
const src = f => readFileSync(new URL('../src/' + f + '.html', import.meta.url), 'utf8');
const data = JSON.parse(readFileSync(process.argv[2], 'utf8'));
let people = [{ name: 'Test Coordinator', email: 'coordinator@example.com', role: 'coordinator' }];
let projects = data.map(({ label, id }) => ({ label, id }));
const sheet = a => data.find(p => p.id === a.project).raw.sheets.find(s => s.gid === a.gid);
const api = {
  boot: () => ({ me: { name: 'Admin', email: 'a@example.com', role: 'admin' }, projects, people, owner: 'a@example.com' }),
  load: a => data.find(p => p.id === a.project).raw,
  saveRow: a => { const s = sheet(a), r = a.row - 1; for (const c in a.changes) { s.rows[r][c] = a.changes[c]; delete s.typed[r + '_' + c]; } },
  addRow: a => { const s = sheet(a), n = s.rows.length; s.rows.push(s.rows[0].map((_, c) => a.values?.[c] ?? (c ? '' : String(n)))); s.formulas.push([]); return { row: n + 1 }; },
  clearRow: a => { const s = sheet(a); s.rows[a.row - 1] = s.rows[a.row - 1].map((v, c) => c ? '' : v); },
  savePeople: a => people = a.people, saveProjects: a => projects = a.projects,
};
const mock = `<meta name="viewport" content="width=device-width, initial-scale=1"><script>window.google={script:{run:{withSuccessHandler(f){return Object.assign(Object.create(this),{ok:f})},withFailureHandler(f){this.no=f;return this},api(n,a){fetch('/api',{method:'POST',body:JSON.stringify([n,a])}).then(async r=>r.ok?this.ok(await r.json()):this.no(new Error(await r.text())))}}}}</script>`;
http.createServer((q, s) => {
  if (q.url !== '/api') return s.end(src('index').replace(/<\?!= include_\('(\w+)'\) \?>/g, (_, f) => (f === 'core' ? mock : '') + src(f)));
  let b = ''; q.on('data', d => b += d).on('end', () => { try { const [n, a] = JSON.parse(b); s.end(JSON.stringify(api[n](a) ?? null)); } catch (e) { s.statusCode = 500; s.end(e.message); } });
}).listen(+process.argv[3] || 8123, '127.0.0.1');
