import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

/*
 * Header: "Import cost" leaves the text menu and becomes a highlighted button right before "Get a free quote"
 * (it is also highlighted in the phone drawer). Patches the server chunk, the browser layout chunk, the prerendered
 * html and the stylesheet. Idempotent. Run before patch-bust-asset-cache.
 */
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.next');
const CTA = 'gpc-import-cta';
const done = [];

function patchJs(file) {
  const s = fs.readFileSync(file, 'utf8');
  if (s.includes(`className:"${CTA}"`)) return;
  const desk = /((?:s\.jsx|\(0,a\.jsx\))\((?:r\.default|n\(\)),\{href:"\/pet-import-cost-uae",)className:"[^"]*",(children:"Import cost"\}\)),/;
  const m = desk.exec(s);
  const quote = /(?:s\.jsx|\(0,a\.jsx\))\((?:r\.default|n\(\)),\{href:"\/get-a-quote",className:"inline-flex items-center justify-center gap-2 px-5 py-2\.5 rounded-xl bg-coral/;
  if (!m || !quote.test(s)) throw new Error('patch-header-import-highlight: header not found in ' + path.basename(file));
  let u = s.replace(desk, '');
  u = u.replace(quote, (q) => `${m[1]}className:"${CTA}",${m[2]},${q}`);
  u = u.replace(/(href:"\/pet-import-cost-uae",onClick:\(\)=>t\(!1\),className:"[^"]*)(")/, `$1 ${CTA}-m$2`);
  fs.writeFileSync(file, u);
  done.push(path.relative(ROOT, file));
}
patchJs(path.join(ROOT, 'server', 'chunks', '322.js'));
const app = path.join(ROOT, 'static', 'chunks', 'app');
for (const n of fs.readdirSync(app).filter((x) => /^layout-.*\.js$/.test(x))) patchJs(path.join(app, n));

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'cache' ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]));
for (const f of walk(path.join(ROOT, 'server')).filter((x) => x.endsWith('.html'))) {
  const s = fs.readFileSync(f, 'utf8');
  if (s.includes(`class="${CTA}"`)) continue;
  const desk = /<a class="px-3 py-2 [^"]*" href="\/pet-import-cost-uae">Import cost<\/a>/;
  const quote = /<a class="inline-flex items-center justify-center gap-2 px-5 py-2\.5 rounded-xl bg-coral[^"]*" href="\/get-a-quote">/;
  if (!desk.test(s) || !quote.test(s)) continue;
  fs.writeFileSync(f, s.replace(desk, '').replace(quote, (q) => `<a class="${CTA}" href="/pet-import-cost-uae">Import cost</a>${q}`));
  done.push(path.relative(ROOT, f));
}

const START = '/*gpc-import-cta*/';
const END = '/*end-gpc-import-cta*/';
const CSS = [
  START,
  `header a.${CTA}{display:inline-flex;align-items:center;gap:.5rem;white-space:nowrap;padding:.625rem 1rem;border-radius:.75rem;background:#e0f5fc;border:2px solid #1691bd;color:#0a5a78;font-weight:800;font-size:.875rem;line-height:1.25rem;transition:background .2s,color .2s}`,
  `header a.${CTA}::before{content:"";width:.5rem;height:.5rem;border-radius:9999px;background:#1691bd;animation:gpcPing 1.8s ease-out infinite}`,
  `header a.${CTA}:hover{background:#1691bd;color:#fff}`,
  `header a.${CTA}:hover::before{background:#fff}`,
  `header a.${CTA}-m{background:#e0f5fc;border:2px solid #1691bd;color:#0a5a78;font-weight:800}`,
  '@keyframes gpcPing{0%{box-shadow:0 0 0 0 rgba(22,145,189,.6)}70%,100%{box-shadow:0 0 0 .45rem rgba(22,145,189,0)}}',
  `@media (prefers-reduced-motion:reduce){header a.${CTA}::before{animation:none}}`,
  // laptop widths: tighten the row so both buttons fit
  `@media (min-width:1024px) and (max-width:1279px){header a.${CTA}{padding:.45rem .55rem;font-size:.8rem}header a.${CTA}::before{display:none}header nav>a,header nav>div>button{padding-left:.3rem;padding-right:.3rem;font-size:.8rem}header div>a.bg-coral[href="/get-a-quote"]{padding-left:.7rem;padding-right:.7rem;font-size:.8rem}}`,
  END,
].join('\n');
const cssDir = path.join(ROOT, 'static', 'css');
for (const n of fs.readdirSync(cssDir).filter((x) => x.endsWith('.css'))) {
  const fp = path.join(cssDir, n);
  const c = fs.readFileSync(fp, 'utf8');
  if (c.includes(CSS)) continue;
  const a = c.indexOf(START); // replace an older version of the block
  const rest = a === -1 ? c : c.slice(0, a) + c.slice(c.indexOf(END) + END.length);
  fs.writeFileSync(fp, rest.trimEnd() + '\n' + CSS + '\n');
  done.push(path.relative(ROOT, fp));
}
console.log('import cost highlight: ' + (done.length ? done.join(', ') : 'already'));
