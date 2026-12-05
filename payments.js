'use strict';
/*
 * Pet taxi card payments with Stripe Checkout (hosted page, so card details never touch this site).
 * No Stripe library: plain calls to the Stripe REST API.
 *
 *   GET  /pay/<reference>            summary of the booking and a "Pay" button (the link the customer and the team use)
 *   POST /pay/<reference>/checkout   creates a Checkout Session and sends the customer to Stripe
 *   GET  /payment/success            where Stripe sends the customer back; the payment is checked with Stripe
 *   GET  /payment/cancelled          back from Stripe without paying
 *   POST /api/stripe/webhook         Stripe's own confirmation (checkout.session.completed), signature checked
 *   GET  /api/payments/config        { enabled } for the booking page
 *
 * The amount is always worked out on the server: the stored booking is priced again by the site's own quote API,
 * and the browser is never asked what to charge.
 */
const fs = require('fs');
const http = require('http');
const path = require('path');
const crypto = require('crypto');

const SITE = 'https://globalpetcab.ae';
const BRAND = 'Global Pet Cab';
const LEGAL = 'PAWPORT PETS RELOCATION SERVICES L.L.C';
const API = () => process.env.STRIPE_API_BASE || 'https://api.stripe.com';
const REF = /^[A-Za-z0-9-]{6,40}$/;

let ctx = null;
let server = null;
/* ctx: { stripe(): {enabled, secretKey, webhookSecret, ready}, db(), dir, onPaid(enquiry, amount, currency, ref) } */
function init(c) { ctx = c; }
function setServer(s) { if (!server) server = s; }

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => 'AED ' + Number(n).toFixed(2).replace(/\.00$/, '');

/* ---------------------------------------------------------------- pages */

function page(title, bodyHtml, status) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>${esc(title)} | ${BRAND}</title>
<style>:root{--navy:#0b2545;--teal:#0e9f9a;--gold:#a86d14}*{box-sizing:border-box}body{margin:0;font:16px/1.6 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f1f5f9;color:#1d2b3a}
header{background:var(--navy);padding:18px 20px}header a{color:#fff;text-decoration:none;font-weight:700;font-size:1.1rem}
main{max-width:560px;margin:28px auto 60px;padding:0 16px}.card{background:#fff;border-radius:16px;padding:26px;box-shadow:0 8px 24px rgba(11,37,69,.08)}
h1{margin:0 0 6px;font-size:1.5rem;color:var(--navy)}p{margin:0 0 14px}table{width:100%;border-collapse:collapse;margin:14px 0 20px}td{padding:9px 0;border-bottom:1px solid #e8eef3;vertical-align:top;font-size:.95rem}td:first-child{color:#64748b;width:38%}td:last-child{font-weight:600;color:var(--navy)}
.total td{font-size:1.15rem;border-bottom:0}.btn{display:inline-block;width:100%;padding:14px 18px;border:0;border-radius:999px;background:var(--gold);color:#fff;font:700 1rem system-ui,sans-serif;text-align:center;text-decoration:none;cursor:pointer}
.btn.alt{background:#fff;color:var(--navy);border:2px solid #cbd5e1;margin-top:10px}.ok{color:#047857}.bad{color:#b91c1c}.small{font-size:.82rem;color:#64748b;margin-top:14px}
footer{text-align:center;color:#64748b;font-size:.8rem;padding:0 16px 30px}</style></head><body>
<header><a href="/">${BRAND} Dubai</a></header><main><div class="card">${bodyHtml}</div></main>
<footer>${BRAND}, a trade name of ${LEGAL}</footer></body></html>`;
  return { status: status || 200, html };
}
const rows = (list) => '<table>' + list.filter((r) => r[1]).map(([k, v, cls]) => `<tr${cls ? ` class="${cls}"` : ''}><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('') + '</table>';
const notice = (title, msg, cls) => page(title, `<h1 class="${cls || ''}">${esc(title)}</h1><p>${esc(msg)}</p><a class="btn alt" href="/">Back to the website</a>`);

function send(res, p, extra) {
  const buf = Buffer.from(p.html);
  res.writeHead(p.status, Object.assign({ 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': buf.length, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' }, extra || {}));
  res.end(buf);
}
function json(res, status, obj) {
  const b = Buffer.from(JSON.stringify(obj));
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': b.length, 'Cache-Control': 'no-store' });
  res.end(b);
}

/* ---------------------------------------------------------------- stripe */

async function stripe(method, endpoint, form, extraHeaders) {
  const cfg = ctx.stripe();
  if (!cfg.secretKey) throw new Error('Stripe is not set up');
  const headers = Object.assign({ Authorization: 'Bearer ' + cfg.secretKey }, extraHeaders || {});
  let body;
  if (form) { body = new URLSearchParams(form).toString(); headers['Content-Type'] = 'application/x-www-form-urlencoded'; }
  const r = await fetch(API() + endpoint, { method, headers, body, signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || ('Stripe answered ' + r.status));
  return j;
}

/* ---------------------------------------------------------------- pricing (server side) */

/* The payment page prices a booking by asking this server's own /api/taxi/quote. It must connect to the address the server really listens on:
 * a host may start it bound to one network address (HOSTNAME=...) or a socket, where 127.0.0.1 is refused. Try the real address first, then loopback. */
function quoteVia(opts, data) {
  return new Promise((resolve, reject) => {
    const q = http.request(Object.assign({}, opts, { path: '/api/taxi/quote', method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': data.length, 'Accept-Encoding': 'identity' } }), (r) => {
      const c = []; r.on('data', (d) => c.push(d));
      r.on('end', () => { try { const j = JSON.parse(Buffer.concat(c).toString('utf8')); j && j.success && j.quote ? resolve(j.quote) : reject(Object.assign(new Error((j && j.message) || 'no quote'), { answered: true })); } catch (e) { reject(e); } });
    });
    q.on('error', reject); q.setTimeout(20000, () => q.destroy(new Error('quote timeout'))); q.end(data);
  });
}
/* Preferred route: call the pricing handler inside this process. No network address, socket or port is involved, so it works however the host starts the site. */
async function quoteInProcess(body) {
  const file = path.join(__dirname, '.next', 'server', 'app', 'api', 'taxi', 'quote', 'route.js');
  const m = require(file);
  const POST = m && m.routeModule && m.routeModule.userland && m.routeModule.userland.POST;
  if (typeof POST !== 'function') throw new Error('pricing handler not found');
  const r = await POST(new Request('http://127.0.0.1/api/taxi/quote', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  const j = await r.json();
  if (j && j.success && j.quote) return j.quote;
  throw Object.assign(new Error((j && j.message) || 'no quote'), { answered: true });
}
async function callQuote(body) {
  const addr = server && server.address();
  const data = Buffer.from(JSON.stringify(body));
  const targets = [];
  if (typeof addr === 'string') targets.push({ socketPath: addr });
  else if (addr && addr.port) {
    const bound = addr.address && !['::', '0.0.0.0', ''].includes(addr.address) ? addr.address : null;
    if (bound) targets.push({ host: bound, port: addr.port });
    targets.push({ host: '127.0.0.1', port: addr.port }, { host: '::1', port: addr.port });
  }
  const envPort = parseInt(process.env.PORT, 10);
  if (envPort && !targets.some((t) => t.port === envPort)) targets.push({ host: '127.0.0.1', port: envPort });
  const tried = [];
  try { return await quoteInProcess(body); }
  catch (e) { if (e.answered) throw e; tried.push('in-process ' + (e.code || e.message)); }
  for (const t of targets) {
    try { return await quoteVia(t, data); }
    catch (e) {
      if (e.answered) throw e; // the pricing service answered: that is the real reason, do not try other addresses
      tried.push((t.socketPath || (t.host + ':' + t.port)) + ' ' + (e.code || e.message));
    }
  }
  throw new Error('could not reach the pricing service (' + tried.join('; ') + ')');
}

/* the price of a stored booking, from the booking's own route; never from what the browser says */
async function priceOf(enq) {
  let saved = {};
  try { saved = JSON.parse(enq.breakdownJson || '{}') || {}; } catch (e) { /* none */ }
  const req = saved._req && typeof saved._req === 'object' ? saved._req : {};
  const body = Object.assign({}, req, {
    pickupLocation: enq.pickupLocation, dropLocation: enq.dropLocation, numPets: enq.numPets,
    tripType: /round|return/i.test(enq.tripType) ? 'return' : 'one_way', pickupTime: enq.pickupTime, travelDate: enq.travelDate,
  });
  if (!['dubai', 'airport', 'city'].includes(body.rideType)) body.rideType = 'dubai';
  const q = await callQuote(body);
  const total = Number(q.total);
  if (!(total >= 2) || total > 20000) throw new Error('the price looks wrong');
  return { total: Math.round(total * 100) / 100, quote: q };
}

/* ---------------------------------------------------------------- payments record */

const paidMarker = (ref) => path.join(ctx.dir, 'paid', String(ref).replace(/[^A-Za-z0-9_-]/g, '_'));
const isPaid = (ref) => fs.existsSync(paidMarker(ref));
const PAYMENTS = () => path.join(ctx.dir, 'payments.jsonl');

function listPayments(limit) {
  let t = ''; try { t = fs.readFileSync(PAYMENTS(), 'utf8'); } catch (e) { return []; }
  return t.split('\n').filter(Boolean).slice(-(limit || 50)).reverse().map((l) => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean);
}

/* records a successful payment once, however many times Stripe or the customer's browser reports it */
async function markPaid(enq, session) {
  const ref = enq.referenceId;
  try { fs.mkdirSync(path.dirname(paidMarker(ref)), { recursive: true }); fs.writeFileSync(paidMarker(ref), session.id, { flag: 'wx' }); } catch (e) { if (e.code === 'EEXIST') return false; throw e; }
  const amount = Number(session.amount_total) / 100;
  const currency = String(session.currency || 'aed').toUpperCase();
  fs.appendFileSync(PAYMENTS(), JSON.stringify({ referenceId: ref, amount, currency, sessionId: session.id, mode: session.livemode ? 'live' : 'test', customer: enq.customerName, paidAt: new Date().toISOString() }) + '\n', { mode: 0o600 });
  try {
    if (['New', 'Contacted'].includes(enq.status)) await ctx.db().taxiEnquiry.update({ where: { referenceId: ref }, data: { status: 'Paid' } });
  } catch (e) { console.error('[pay] could not update the booking status: ' + e.message); }
  try { await ctx.onPaid(enq, amount, currency, ref); } catch (e) { console.error('[pay] payment email failed: ' + e.message); }
  return true;
}

/* ---------------------------------------------------------------- routes */

function baseUrl(req) {
  const host = String(req.headers.host || '').toLowerCase();
  if (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) || /(^|\.)globalpetcab\.ae$/.test(host.split(':')[0])) {
    const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() || (req.socket && req.socket.encrypted ? 'https' : /^localhost|^127/.test(host) ? 'http' : 'https');
    return `${proto}://${host}`;
  }
  return SITE;
}
const hits = new Map();
function allow(key, max) {
  const now = Date.now(); const l = (hits.get(key) || []).filter((t) => now - t < 3600000);
  if (l.length >= max) return false; l.push(now); hits.set(key, l); if (hits.size > 5000) hits.clear(); return true;
}
const ipOf = (req) => String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || (req.socket && req.socket.remoteAddress) || '?';

function readRaw(req, max) {
  return new Promise((resolve, reject) => {
    const c = []; let n = 0;
    req.on('data', (d) => { n += d.length; if (n > (max || 100000)) { reject(new Error('too large')); req.destroy(); } else c.push(d); });
    req.on('end', () => resolve(Buffer.concat(c))); req.on('error', reject);
  });
}

async function findBooking(ref) {
  if (!REF.test(ref)) return null;
  try { return await ctx.db().taxiEnquiry.findUnique({ where: { referenceId: ref } }); } catch (e) { console.error('[pay] database: ' + e.message); return undefined; }
}

async function payPage(req, res, ref) {
  const enq = await findBooking(ref);
  if (enq === undefined) return send(res, notice('Temporarily unavailable', 'We could not load your booking just now. Please try again in a minute or message us on WhatsApp.', 'bad'));
  if (!enq) return send(res, notice('Booking not found', 'Please check the link, or message us on WhatsApp with your reference.', 'bad'));
  if (isPaid(ref)) return send(res, page('Already paid', `<h1 class="ok">Already paid</h1><p>Booking <b>${esc(ref)}</b> has been paid. Thank you.</p><a class="btn alt" href="/">Back to the website</a>`));
  if (!ctx.stripe().ready) return send(res, notice('Online payment is not available', 'Our team will send you a payment link on WhatsApp.'));
  let price;
  try { price = await priceOf(enq); } catch (e) { console.error('[pay] pricing ' + ref + ': ' + e.message); const np = notice('We could not price this booking online', 'Our team will confirm the price and send a payment link on WhatsApp.'); np.html = np.html.replace('</body>', '<!-- pricing: ' + String(e.message).replace(/-->|--/g, '-').slice(0, 300) + ' -->\n</body>'); return send(res, np); }
  const info = rows([['Reference', enq.referenceId], ['Pick-up', enq.pickupLocation], ['Drop-off', enq.dropLocation], ['Date', [enq.travelDate, enq.pickupTime].filter(Boolean).join(' at ')], ['Pet', [enq.petType, enq.petName].filter(Boolean).join(', ')], ['Total (VAT included)', money(price.total), 'total']]);
  send(res, page('Pay for your pet taxi', `<h1>Pay for your pet taxi</h1><p>Hello ${esc(enq.customerName)}, here is your booking.</p>${info}
<form method="POST" action="/pay/${esc(ref)}/checkout"><button class="btn" type="submit">Pay ${esc(money(price.total))} securely by card</button></form>
<p class="small">Payment is handled by Stripe. We never see your card details. The team confirms driver availability with you on WhatsApp.</p>`));
}

async function checkout(req, res, ref) {
  if (!allow('pay-ip:' + ipOf(req), 20) || !allow('pay-ref:' + ref, 10)) return send(res, notice('Too many attempts', 'Please wait a little and try again.', 'bad'));
  const enq = await findBooking(ref);
  if (!enq || isPaid(ref) || !ctx.stripe().ready) return payPage(req, res, ref);
  let price;
  try { price = await priceOf(enq); } catch (e) { return payPage(req, res, ref); }
  const base = baseUrl(req);
  try {
    const s = await stripe('POST', '/v1/checkout/sessions', {
      mode: 'payment',
      client_reference_id: ref,
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': 'aed',
      'line_items[0][price_data][unit_amount]': String(Math.round(price.total * 100)),
      'line_items[0][price_data][product_data][name]': `Pet taxi booking ${ref}`,
      'line_items[0][price_data][product_data][description]': `${enq.pickupLocation} to ${enq.dropLocation}`.slice(0, 250),
      'metadata[referenceId]': ref,
      'payment_intent_data[metadata][referenceId]': ref,
      success_url: `${base}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${base}/payment/cancelled?ref=${encodeURIComponent(ref)}`,
      ...(/^\S+@\S+\.\S+$/.test(enq.email || '') ? { customer_email: enq.email } : {}),
    }, { 'Idempotency-Key': `gpc-${ref}-${Math.round(price.total * 100)}-${Math.floor(Date.now() / 600000)}` });
    if (!s.url) throw new Error('no checkout address returned');
    res.writeHead(303, { Location: s.url, 'Cache-Control': 'no-store' }); res.end();
  } catch (e) {
    console.error('[pay] checkout ' + ref + ': ' + e.message);
    send(res, notice('We could not start the payment', 'Please try again in a minute, or message us on WhatsApp and we will send a payment link.', 'bad'));
  }
}

async function success(req, res) {
  const id = new URL(req.url, 'http://x').searchParams.get('session_id') || '';
  if (!/^cs_[A-Za-z0-9_]{10,200}$/.test(id) || !ctx.stripe().secretKey) return send(res, notice('Payment', 'We could not find that payment.', 'bad'));
  try {
    const s = await stripe('GET', '/v1/checkout/sessions/' + id);
    const ref = (s.metadata && s.metadata.referenceId) || s.client_reference_id;
    const enq = await findBooking(ref);
    if (!enq) return send(res, notice('Payment', 'We could not match that payment to a booking. Please message us on WhatsApp.', 'bad'));
    if (s.payment_status !== 'paid') return send(res, page('Payment not completed', `<h1>Payment not completed yet</h1><p>If you were charged, it will show here shortly. Otherwise you can try again.</p><a class="btn" href="/pay/${esc(ref)}">Try again</a><a class="btn alt" href="/">Back to the website</a>`));
    await markPaid(enq, s);
    send(res, page('Payment received', `<h1 class="ok">Payment received</h1><p>Thank you, ${esc(enq.customerName)}. Your payment for booking <b>${esc(ref)}</b> was successful.</p>${rows([['Reference', ref], ['Amount paid', money(Number(s.amount_total) / 100)], ['Pick-up', enq.pickupLocation], ['Drop-off', enq.dropLocation]])}<p>Our team will confirm driver availability with you on WhatsApp.</p><a class="btn alt" href="/">Back to the website</a>`));
  } catch (e) {
    console.error('[pay] return page: ' + e.message);
    send(res, notice('We could not confirm the payment yet', 'If money was taken, we will see it and contact you. You can also message us on WhatsApp with your reference.', 'bad'));
  }
}

/* Stripe-Signature: t=timestamp,v1=hmac of "timestamp.body" */
function verifySignature(raw, header, secret) {
  const parts = {}; String(header || '').split(',').forEach((p) => { const i = p.indexOf('='); if (i > 0) (parts[p.slice(0, i)] = parts[p.slice(0, i)] || []).push(p.slice(i + 1)); });
  const t = (parts.t || [])[0]; if (!t || Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const want = crypto.createHmac('sha256', secret).update(t + '.').update(raw).digest('hex');
  return (parts.v1 || []).some((v) => v.length === want.length && crypto.timingSafeEqual(Buffer.from(v), Buffer.from(want)));
}

async function webhook(req, res) {
  const cfg = ctx.stripe();
  if (!cfg.webhookSecret) return json(res, 400, { error: 'webhook secret not set' });
  let raw; try { raw = await readRaw(req, 200000); } catch (e) { return json(res, 400, { error: 'bad body' }); }
  if (!verifySignature(raw, req.headers['stripe-signature'], cfg.webhookSecret)) return json(res, 400, { error: 'bad signature' });
  let ev; try { ev = JSON.parse(raw.toString('utf8')); } catch (e) { return json(res, 400, { error: 'bad json' }); }
  try {
    const s = ev.data && ev.data.object;
    if (s && (ev.type === 'checkout.session.completed' || ev.type === 'checkout.session.async_payment_succeeded') && s.payment_status === 'paid') {
      const ref = (s.metadata && s.metadata.referenceId) || s.client_reference_id;
      const enq = await findBooking(ref);
      if (enq) await markPaid(enq, s); else console.error('[pay] webhook for unknown booking ' + ref);
    }
  } catch (e) { console.error('[pay] webhook: ' + e.message); return json(res, 500, { error: 'failed' }); }
  json(res, 200, { received: true });
}

function handle(req, res) {
  if (!ctx) return false;
  const url = String(req.url || '').split('?')[0].replace(/\/$/, '');
  let m;
  const fail = (e) => { console.error('[pay] ' + e.message); try { send(res, notice('Something went wrong', 'Please try again or message us on WhatsApp.', 'bad')); } catch (x) { /* ignore */ } };
  if (url === '/api/payments/config' && req.method === 'GET') { json(res, 200, { enabled: !!ctx.stripe().ready }); return true; }
  if (url === '/api/stripe/webhook' && req.method === 'POST') { webhook(req, res).catch(fail); return true; }
  if (url === '/payment/success' && req.method === 'GET') { success(req, res).catch(fail); return true; }
  if (url === '/payment/cancelled' && req.method === 'GET') {
    const ref = new URL(req.url, 'http://x').searchParams.get('ref') || '';
    send(res, page('Payment cancelled', `<h1>Payment cancelled</h1><p>No money was taken. Your booking request is saved.</p>${REF.test(ref) ? `<a class="btn" href="/pay/${esc(ref)}">Try again</a>` : ''}<a class="btn alt" href="/">Back to the website</a>`));
    return true;
  }
  if ((m = /^\/pay\/([A-Za-z0-9-]{6,40})$/.exec(url)) && (req.method === 'GET' || req.method === 'HEAD')) { payPage(req, res, m[1]).catch(fail); return true; }
  if ((m = /^\/pay\/([A-Za-z0-9-]{6,40})\/checkout$/.exec(url)) && req.method === 'POST') { checkout(req, res, m[1]).catch(fail); return true; }
  return false;
}

module.exports = { init, setServer, handle, stripe, listPayments, isPaid, verifySignature, _internals: { priceOf, markPaid } };
