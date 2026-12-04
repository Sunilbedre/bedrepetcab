import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

/*
 * Taxi fare calculator (home, /dubai-pet-taxi, /get-a-quote): after the booking is sent, a "Pay securely by card" button
 * appears above the WhatsApp button when card payments are switched on (window.__gpcPay is set by a small script that the
 * server adds to every page). Patches the browser chunk 879 and the server chunk 262. Idempotent. Run before patch-bust-asset-cache.
 */
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.next');
const MARK = 'Pay securely by card';
const CLS = 'w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-navy hover:opacity-90 text-white font-extrabold font-heading px-8 py-4 rounded-2xl shadow-md text-base transition-all transform active:scale-95';
const ANCHOR = '(0,s.jsxs)("div",{className:"space-y-3 pt-2",children:[(0,s.jsxs)("a",{href:et.whatsappUrl,';
const BTN = `("undefined"!=typeof window&&window.__gpcPay?(0,s.jsx)("a",{href:"/pay/"+et.referenceId,className:${JSON.stringify(CLS)},children:"${MARK}"}):null),`;
const chunks = path.join(ROOT, 'static', 'chunks');
const files = [path.join(ROOT, 'server', 'chunks', '262.js'),
  ...fs.readdirSync(chunks).filter((f) => /^879-[0-9a-f]{16}\.js$/.test(f)).map((f) => path.join(chunks, f))];
const done = [];
for (const f of files) {
  const s = fs.readFileSync(f, 'utf8');
  if (s.includes(MARK)) continue;
  if (!s.includes(ANCHOR)) throw new Error('patch-taxi-pay-button: success screen not found in ' + path.basename(f));
  fs.writeFileSync(f, s.replace(ANCHOR, () => '(0,s.jsxs)("div",{className:"space-y-3 pt-2",children:[' + BTN + '(0,s.jsxs)("a",{href:et.whatsappUrl,'));
  done.push(path.relative(ROOT, f));
}
console.log(done.length ? 'taxi pay button: ' + done.join(', ') : 'taxi pay button already present');
