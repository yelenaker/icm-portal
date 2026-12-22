// Local preview without Google: node test/dev.mjs data.json [port]. Edits stay in memory.
// data.json: [{label, id, raw}] where raw is what load() in src/api.html returns. Never commit real data.
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { page } from '../build.mjs';
const data = JSON.parse(readFileSync(process.argv[2], 'utf8'));
let projects = data.map(({ label, id }) => ({ label, id }));
const sheet = a => data.find(p => p.id === a.project).raw.sheets.find(s => s.gid === a.gid);
const api = {
  boot: () => ({ me: { name: 'Admin', email: 'a@example.com', role: 'admin' }, projects }),
  style: () => null, lists: () => null, copy: a => ({ raw: data.find(p => p.id === a.project).raw }),
  load: async a => (await new Promise(f => setTimeout(f, 1500)), data.find(p => p.id === a.project).raw),
  saveRow: a => { const s = sheet(a), r = a.row - 1; for (const c in a.changes) { s.rows[r][c] = a.changes[c]; delete s.typed[r + '_' + c]; } },
  addRow: a => { const s = sheet(a), n = s.rows.length; s.rows.push(s.rows[0].map((_, c) => a.values?.[c] ?? (c ? '' : String(n)))); s.formulas.push([]); return { row: n + 1 }; },
  clearRow: a => { const s = sheet(a); s.rows[a.row - 1] = s.rows[a.row - 1].map((v, c) => c ? '' : v); },
  saveProjects: a => projects = a.projects,
};
const mock = `<script>var Api = { call: (n, a) => fetch('/api', { method: 'POST', body: JSON.stringify([n, n === 'style' || n === 'lists' ? {} : a]) }).then(async r => { if (!r.ok) throw new Error(await r.text()); const d = await r.json(); if (n === 'lists') a.raw.listed = true; return d; }), arrive: () => '', setup: () => null, signedIn: () => true, known: () => true, settings: () => JSON.parse(localStorage.getItem('dev') || '{"hide":[],"travel":{}}'), saveSettings: s => localStorage.setItem('dev', JSON.stringify({ hide: s.hide || [], travel: s.travel || {} })), setupLink: () => location.href, signOut() {}, signIn() {} };</script>`;
http.createServer((q, s) => {
  if (q.url !== '/api') return s.end(page({ api: mock }));
  let b = ''; q.on('data', d => b += d).on('end', async () => { try { const [n, a] = JSON.parse(b); s.end(JSON.stringify(await api[n](a) ?? null)); } catch (e) { s.statusCode = 500; s.end(e.message); } });
}).listen(+process.argv[3] || 8123, '127.0.0.1');
