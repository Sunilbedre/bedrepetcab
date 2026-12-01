import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

/*
 * Relocation forms (export from Dubai and import to Dubai): the "Tentative travel date" date picker becomes a
 * "Roughly when?" dropdown. Covers the shared form (browser chunk 50 + server chunk 916) and the booking pages'
 * script public/gpc-reloc.js. The chosen text is saved in the existing travelDate field. Idempotent.
 */
const BASE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const NONE = 'Dates not decided yet';
const OPTIONS = [NONE, 'As soon as possible', 'Within 1 month', 'In 1–3 months', 'In 3–6 months', 'More than 6 months away'];
const changed = [];

function edit(file, fn) {
  const s = fs.readFileSync(file, 'utf8');
  const n = fn(s);
  if (n !== s) { fs.writeFileSync(file, n); changed.push(path.relative(BASE, file)); }
}
function must(s, re, to, what, file) {
  if (!re.test(s)) throw new Error(what + ' not found in ' + file);
  return s.replace(re, to);
}

/* ---- shared form ---- */
const chunks = path.join(BASE, '.next', 'static', 'chunks');
const forms = [path.join(BASE, '.next', 'server', 'chunks', '916.js'),
  ...fs.readdirSync(chunks).filter((f) => /^50-[0-9a-f]{16}\.js$/.test(f)).map((f) => path.join(chunks, f))];
for (const f of forms) {
  edit(f, (s) => {
    if (!s.includes('children:"Tentative Travel Date"')) return s;
    const re = /children:"Tentative Travel Date"\}\),(\(0,s\.jsx\)|s\.jsx)\("input",\{type:"date",value:C,onChange:e=>S\(e\.target\.value\),className:"fj-input max-w-md"\}\)/;
    let n = must(s, re, (_, jsx) => {
      const opts = OPTIONS.map((o, i) => `${jsx}("option",{value:${JSON.stringify(i ? o : '')},children:${JSON.stringify(o)}})`).join(',');
      return `children:"Roughly when?"}),(0,s.jsxs)("select",{value:C,onChange:e=>S(e.target.value),className:"fj-select max-w-md","aria-label":"Roughly when?",children:[${opts}]})`;
    }, 'date field', f);
    return must(n, /travelDate:C,/, `travelDate:C||${JSON.stringify(NONE)},`, 'submit field', f);
  });
}

/* ---- booking pages script ---- */
edit(path.join(BASE, 'public', 'gpc-reloc.js'), (s) => {
  if (!s.includes("'Tentative travel date'")) return s;
  const opts = '[' + OPTIONS.map((o, i) => `['${i ? o : ''}', '${o}']`).join(', ') + ']';
  const n = must(s, /field\('date', 'Tentative travel date', input\('date'[^\n]*?'A rough date is fine\. You can change it later\.'\)/,
    () => `field('date', 'Roughly when?', select('date', S.date, ${opts}), 'A rough idea is fine. You can change it later.')`, 'date field', 'gpc-reloc.js');
  return must(n, /travelDate: S\.date,/, `travelDate: S.date || '${NONE}',`, 'submit field', 'gpc-reloc.js');
});

/* ---- new script version so browsers fetch it again ---- */
const appDir = path.join(chunks, 'app');
for (const f of [
  ...['from', 'to'].map((d) => path.join(BASE, '.next', 'server', 'app', `book-pet-relocation-${d}-dubai`, 'page.js')),
  ...fs.readdirSync(appDir).filter((x) => /^layout-.*\.js$/.test(x)).map((x) => path.join(appDir, x)),
]) edit(f, (s) => s.split('gpc-reloc.js?v=1').join('gpc-reloc.js?v=2'));

console.log(changed.length ? 'roughly-when dropdown patched: ' + changed.join(', ') : 'roughly-when dropdown already present');
