import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

/*
 * Service cards order on /get-a-quote, same as the home page: From Dubai, Into Dubai, Dubai Pet Taxi.
 * Patches the server bundle and the browser chunk. Idempotent. Run before patch-bust-asset-cache.
 */
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.next');
const dir = path.join(ROOT, 'static', 'chunks', 'app', 'get-a-quote');
const files = [path.join(ROOT, 'server', 'app', 'get-a-quote', 'page.js'),
  ...fs.readdirSync(dir).filter((f) => /^page-.*\.js$/.test(f)).map((f) => path.join(dir, f))];
const changed = [];
for (const f of files) {
  const s = fs.readFileSync(f, 'utf8');
  const start = s.indexOf('o=[{id:"taxi",href:"/book-pet-taxi"');
  if (start === -1) continue;
  const from = s.indexOf('{id:"from",', start);
  const end = s.indexOf('}];function c()', from);
  if (from === -1 || end === -1) throw new Error('patch-quote-card-order: card list not found in ' + f);
  const taxi = s.slice(start + 'o=['.length, from - 1); // without the comma that follows it
  const others = s.slice(from, end + 1);
  fs.writeFileSync(f, s.slice(0, start) + 'o=[' + others + ',' + taxi + s.slice(end + 1));
  changed.push(path.relative(ROOT, f));
}
console.log(changed.length ? 'quote card order: ' + changed.join(', ') : 'quote card order already set');
