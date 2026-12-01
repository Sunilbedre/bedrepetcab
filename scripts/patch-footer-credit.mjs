import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

/*
 * Footer: "Crafted By Bedre Solutions" (link to bedreweb.com) under the copyright row.
 * Patches the server chunk, the browser layout chunk and the prerendered html. Idempotent. Run before patch-bust-asset-cache.
 */
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.next');
const URL_ = 'https://bedreweb.com';
const P = { marginTop: '14px', textAlign: 'center', fontSize: '13px', color: 'rgba(255,255,255,.55)' };
const A = { color: '#fff', fontWeight: 600, textDecoration: 'underline', textUnderlineOffset: '3px' };
const done = [];

function patchJs(file) {
  const s = fs.readFileSync(file, 'utf8');
  if (s.includes(URL_)) return;
  const m = /\(0,([a-z])\.jsxs\)\("p",\{className:"lg:max-w-none"/.exec(s);
  const end = 'children:"Cancellation Policy"})]})]})';
  if (!m || !s.includes(end)) throw new Error('patch-footer-credit: footer not found in ' + path.basename(file));
  const J = m[1];
  const credit = `(0,${J}.jsxs)("p",{className:"gpc-credit",style:${JSON.stringify(P)},children:["Crafted By ",(0,${J}.jsx)("a",{href:"${URL_}",target:"_blank",rel:"noopener",style:${JSON.stringify(A)},children:"Bedre Solutions"})]})`;
  fs.writeFileSync(file, s.replace(end, () => `${end},${credit}`));
  done.push(path.relative(ROOT, file));
}
patchJs(path.join(ROOT, 'server', 'chunks', '322.js'));
const app = path.join(ROOT, 'static', 'chunks', 'app');
for (const n of fs.readdirSync(app).filter((x) => /^layout-.*\.js$/.test(x))) patchJs(path.join(app, n));

const html = `<p class="gpc-credit" style="margin-top:14px;text-align:center;font-size:13px;color:rgba(255,255,255,.55)">Crafted By <a href="${URL_}" target="_blank" rel="noopener" style="color:#fff;font-weight:600;text-decoration:underline;text-underline-offset:3px">Bedre Solutions</a></p>`;
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'cache' ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]));
for (const f of walk(path.join(ROOT, 'server')).filter((x) => x.endsWith('.html'))) {
  const s = fs.readFileSync(f, 'utf8');
  const end = 'Cancellation Policy</a></div></div>';
  if (s.includes(URL_) || !s.includes(end)) continue;
  fs.writeFileSync(f, s.replace(end, () => end + html));
  done.push(path.relative(ROOT, f));
}
console.log('footer credit: ' + (done.length ? done.join(', ') : 'already'));
