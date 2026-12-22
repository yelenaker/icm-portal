// Puts src/ together into one page: node build.mjs [output file]. No dependencies.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const src = f => readFileSync(new URL('./src/' + f + '.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
// Only these exact scripts may run and only Google may be contacted, whatever a sheet contains.
const csp = page => `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${[...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`).join(' ')}; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src data:; connect-src 'self' https://sheets.googleapis.com https://www.googleapis.com; base-uri 'none'; form-action 'none'">`;
export function page(swap = {}) { const p = src('index').replace(/<!--include (\w+)-->/g, (_, f) => swap[f] ?? src(f)); return p.replace('<!--csp-->', () => csp(p)); }
if (process.argv[1] === fileURLToPath(import.meta.url)) { const out = process.argv[2] || fileURLToPath(new URL('./docs/index.html', import.meta.url)); mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, page()); console.log('built', out); }
