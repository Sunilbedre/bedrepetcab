'use strict';
/*
 * Enquiry emails. When a pet taxi booking or relocation request is submitted, one email goes to the admin and one to the
 * customer. Plain Node SMTP client (STARTTLS / TLS), no extra packages. No credentials live in this file: they come from
 * the settings panel or the SMTP_* environment variables (see admin-panel.js mailConfig).
 */
const net = require('net');
const tls = require('tls');
const crypto = require('crypto');

const SITE = 'https://globalpetcab.ae';
const BRAND = 'Global Pet Cab';
const LEGAL = 'PAWPORT PETS RELOCATION SERVICES L.L.C';
const ADDRESS = 'City Avenue Building, 7th Floor, Office 707, 8th St, Port Saeed, Deira, Dubai, United Arab Emirates';
const PHONE = '+971 58 503 6567';
const WA = '971585036567';

/* ---------------------------------------------------------------- cleaning */

const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max || 200);
const noLinks = (v) => String(v).replace(/(https?:\/\/|www\.)\S+/gi, '').trim();
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isEmail = (v) => typeof v === 'string' && v.length <= 254 && /^[^\s@<>,;:"()\[\]\\]+@[^\s@<>,;:"()\[\]\\]+\.[A-Za-z]{2,}$/.test(v);

/* ---------------------------------------------------------------- templates */

function layout(title, introHtml, rows, buttons, outroHtml) {
  const table = rows.filter((r) => r[1]).map(([k, v]) =>
    `<tr><td style="padding:9px 12px;border-bottom:1px solid #e8eef3;color:#64748b;font-size:13px;vertical-align:top;width:38%">${esc(k)}</td><td style="padding:9px 12px;border-bottom:1px solid #e8eef3;color:#0b2545;font-size:14px;font-weight:600">${esc(v)}</td></tr>`).join('');
  const btns = buttons.map(([label, href, color]) =>
    `<a href="${esc(href)}" style="display:inline-block;margin:0 8px 10px 0;padding:12px 20px;border-radius:999px;background:${color};color:#ffffff;font-weight:700;font-size:14px;text-decoration:none">${esc(label)}</a>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#eef2f6;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f6;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden">
<tr><td style="background:#0b2545;padding:22px 26px;color:#ffffff;font-size:20px;font-weight:700">${BRAND} <span style="color:#7dd3fc">Dubai</span></td></tr>
<tr><td style="padding:26px">
<h1 style="margin:0 0 12px;font-size:21px;color:#0b2545">${esc(title)}</h1>
<div style="font-size:15px;line-height:1.6;color:#334155">${introHtml}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0 22px;border:1px solid #e8eef3;border-bottom:0;border-radius:10px">${table}</table>
${btns}
<div style="font-size:14px;line-height:1.6;color:#475569">${outroHtml || ''}</div>
</td></tr>
<tr><td style="background:#f6f8fa;padding:18px 26px;font-size:12px;line-height:1.6;color:#64748b">${BRAND}, a trade name of ${LEGAL}<br>${ADDRESS}<br>${PHONE} &middot; <a href="${SITE}" style="color:#0e7396">globalpetcab.ae</a></td></tr>
</table></td></tr></table></body></html>`;
}

const textOf = (title, intro, rows, buttons) =>
  [title, '', intro, '', ...rows.filter((r) => r[1]).map(([k, v]) => `${k}: ${v}`), '', ...buttons.map(([l, h]) => `${l}: ${h}`), '', `${BRAND}, a trade name of ${LEGAL}`, ADDRESS, PHONE, SITE].join('\n');

/* turns the submitted form body into labelled rows; safe=true is the customer copy (no links, no internal notes) */
function describe(form, d, safe) {
  const f = (v, max) => { const c = clean(v, max); return safe ? noLinks(c) : c; };
  if (form === 'taxi') {
    const fare = Number(d.estimatedFare) > 0 ? `AED ${Number(d.estimatedFare)}` : '';
    const rows = [
      ['Pick-up', f(d.pickupLocation)], ['Drop-off', f(d.dropLocation)],
      ['Trip', /round|return/i.test(String(d.tripType)) ? 'Return trip' : 'One way'],
      ['Date', f(d.travelDate, 40)], ['Pick-up time', f(d.pickupTime, 20)],
      ['Pet', [f(d.petType, 30), f(d.petName, 40)].filter(Boolean).join(', ')], ['Number of pets', f(d.numPets, 3)],
      ['Estimated fare', fare],
    ];
    if (!safe) rows.push(['Breed', f(d.breed, 60)], ['Crate', f(d.crateAvailable, 40)], ['Distance (km)', f(d.distanceKm, 10)], ['Notes', f(d.notes, 1500)]);
    return { label: 'pet taxi booking', rows };
  }
  const to = String(d.direction) === 'to_dubai';
  const rows = [
    ['Direction', to ? 'Into Dubai (import)' : 'From Dubai (export)'],
    ['From', [f(d.originCity, 60), f(d.originCountry, 60)].filter(Boolean).join(', ')],
    ['To', [f(d.destCity, 60), f(d.destCountry, 60)].filter(Boolean).join(', ')],
    ['Roughly when', f(d.travelDate, 60) || 'Dates not decided yet'],
    ['Pet', [f(d.petType, 30), f(d.petName, 40)].filter(Boolean).join(', ')],
  ];
  if (!safe) {
    rows.push(['Breed', f(d.breed, 60)], ['Age', f(d.age, 20)], ['Gender', f(d.gender, 20)], ['Weight', f(d.weightKg, 30)], ['Size', f(d.dimensions, 60)],
      ['Microchipped', f(d.microchipStatus, 20)], ['Vaccinated', f(d.vaccinationStatus, 20)], ['Rabies / titer', f(d.rabiesStatus, 20)], ['Crate', f(d.crateStatus, 40)], ['Notes', f(d.notes, 1500)]);
  }
  return { label: 'pet relocation request', rows };
}

function customerMail(form, d, ref, opts) {
  const payUrl = opts && opts.payUrl;
  const info = describe(form, d, true);
  const name = noLinks(clean(d.customerName, 60)) || 'there';
  const title = form === 'taxi' ? 'We received your pet taxi request' : 'We received your pet relocation request';
  const next = form === 'taxi'
    ? 'Our team will confirm driver availability and your pick-up time with you shortly.'
    : 'Our relocation specialist will review your route and contact you with a quote and the documents you will need, usually within one working day.';
  const intro = `Hello ${name}, thank you for choosing ${BRAND}. ${next}`;
  const rows = [['Reference', ref], ...info.rows];
  const buttons = [
    ...(payUrl ? [['Pay securely online', payUrl, '#0b2545']] : []),
    ['Chat on WhatsApp', `https://wa.me/${WA}?text=${encodeURIComponent('Hello Global Pet Cab, my reference is ' + ref)}`, '#128c4a'],
    ['Visit our website', SITE, '#a86d14'],
  ];
  return {
    subject: `${title} (${ref})`,
    html: layout(title, esc(intro), rows, buttons, 'If any detail above is wrong, just reply to this email.<br>If you did not send this request, you can ignore this message.'),
    text: textOf(title, intro, rows, buttons),
  };
}

function adminMail(form, d, ref, saved, opts) {
  const payUrl = opts && opts.payUrl;
  const info = describe(form, d, false);
  const name = clean(d.customerName, 80);
  const phone = clean(d.phone, 30);
  const wa = (clean(d.whatsapp, 30) || phone).replace(/\D/g, '');
  const email = clean(d.email, 254);
  const title = `New ${info.label}`;
  const intro = saved ? `${name || 'A customer'} just submitted a ${info.label} on the website.`
    : `${name || 'A customer'} submitted a ${info.label}, but the website could NOT save it to the database. Please follow up from this email.`;
  const rows = [['Reference', ref], ['Name', name], ['Phone', phone], ['WhatsApp', clean(d.whatsapp, 30)], ['Email', email], ...info.rows, ...(payUrl ? [['Payment link', payUrl]] : [])];
  const buttons = [];
  if (wa.length >= 8) buttons.push(['WhatsApp customer', `https://wa.me/${wa}`, '#128c4a']);
  if (phone.replace(/\D/g, '').length >= 8) buttons.push(['Call customer', `tel:+${phone.replace(/\D/g, '')}`, '#0b2545']);
  if (isEmail(email)) buttons.push(['Email customer', `mailto:${email}`, '#a86d14']);
  return {
    subject: `${saved ? '' : '[NOT SAVED] '}${title}${ref ? ' ' + ref : ''}${name ? ' - ' + name : ''}`,
    html: layout(title, esc(intro), rows, buttons, ''),
    text: textOf(title, intro, rows, buttons),
  };
}

const SAMPLES = {
  taxi: { ref: 'PT-SAMPLE', data: { customerName: 'Sara Ahmed', phone: '+971 50 000 0000', email: 'sara@example.com', pickupLocation: 'Dubai Marina', dropLocation: 'Dubai Silicon Oasis', tripType: 'one_way', travelDate: '2026-12-10', pickupTime: '16:30', petType: 'Dog', petName: 'Bruno', numPets: 1, estimatedFare: 185, notes: 'Vet visit' } },
  relocation: { ref: 'INT-SAMPLE', data: { customerName: 'Omar Khan', phone: '+971 50 000 0000', email: 'omar@example.com', direction: 'from_dubai', originCity: 'Dubai', originCountry: 'United Arab Emirates', destCity: 'London', destCountry: 'United Kingdom', travelDate: 'In 1–3 months', petType: 'Cat', petName: 'Milo', notes: 'Needs a travel crate' } },
};
function preview(kind, form) {
  const s = SAMPLES[form] || SAMPLES.taxi;
  return (kind === 'admin' ? adminMail(form, s.data, s.ref, true) : customerMail(form, s.data, s.ref)).html;
}

/* ---------------------------------------------------------------- smtp */

const encWord = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : '=?UTF-8?B?' + Buffer.from(s, 'utf8').toString('base64') + '?=');
const b64lines = (s) => (Buffer.from(s, 'utf8').toString('base64').match(/.{1,76}/g) || []).join('\r\n');

function mime({ from, fromName, to, replyTo, subject, html, text }) {
  const boundary = 'gpc' + crypto.randomBytes(12).toString('hex');
  const domain = from.split('@')[1];
  const head = [
    `From: ${encWord(clean(fromName, 60).replace(/["<>]/g, ''))} <${from}>`,
    `To: <${to}>`,
    replyTo ? `Reply-To: <${replyTo}>` : null,
    `Subject: ${encWord(clean(subject, 180))}`,
    `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${crypto.randomBytes(16).toString('hex')}@${domain}>`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ].filter(Boolean);
  const part = (type, body) => [`--${boundary}`, `Content-Type: ${type}; charset=UTF-8`, 'Content-Transfer-Encoding: base64', '', b64lines(body)].join('\r\n');
  return head.join('\r\n') + '\r\n\r\n' + part('text/plain', text) + '\r\n' + part('text/html', html) + `\r\n--${boundary}--\r\n`;
}

function reader(socket) {
  let buf = ''; let waiting = null; let failed = null; const replies = [];
  let lines = [];
  const onData = (d) => {
    buf += d.toString('utf8');
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).replace(/\r$/, ''); buf = buf.slice(i + 1);
      lines.push(line);
      if (/^\d{3}(\s|$)/.test(line)) {
        replies.push({ code: +line.slice(0, 3), text: lines.join('\n') }); lines = [];
        if (waiting) { const w = waiting; waiting = null; w.resolve(replies.shift()); }
      }
    }
  };
  const onFail = (e) => { failed = e || new Error('connection closed'); if (waiting) { const w = waiting; waiting = null; w.reject(failed); } };
  socket.on('data', onData); socket.on('error', onFail); socket.on('close', () => onFail());
  return () => new Promise((resolve, reject) => {
    if (replies.length) return resolve(replies.shift());
    if (failed) return reject(failed);
    waiting = { resolve, reject };
  });
}

/* sends one message; resolves when the server has accepted it */
async function send(cfg, msg, timeoutMs) {
  if (!cfg.host || !isEmail(cfg.from) || !isEmail(msg.to)) throw new Error('Email settings are incomplete or an address is invalid');
  const port = Number(cfg.port) || 587;
  const local = /^(localhost|127\.0\.0\.1|::1)$/.test(cfg.host);
  let secure = port === 465;
  let socket = secure ? tls.connect({ host: cfg.host, port, servername: cfg.host }) : net.connect({ host: cfg.host, port });
  const timer = setTimeout(() => socket.destroy(new Error('The mail server did not answer in time')), timeoutMs || 25000);
  try {
    let read = reader(socket);
    const expect = async (codes, step) => {
      const r = await read();
      if (!codes.includes(r.code)) throw new Error(`${step} refused: ${clean(r.text, 200)}`);
      return r;
    };
    const cmd = (line, codes, step) => { socket.write(line + '\r\n'); return expect(codes, step); };
    await expect([220], 'Connection');
    let hello = await cmd('EHLO globalpetcab.ae', [250], 'Greeting');
    if (!secure && /^250[ -]STARTTLS/mi.test(hello.text)) {
      await cmd('STARTTLS', [220], 'STARTTLS');
      socket.removeAllListeners('data');
      socket = tls.connect({ socket, servername: cfg.host });
      await new Promise((resolve, reject) => { socket.once('secureConnect', resolve); socket.once('error', reject); });
      secure = true; read = reader(socket);
      hello = await cmd('EHLO globalpetcab.ae', [250], 'Greeting');
    }
    if (cfg.user) {
      if (!secure && !local) throw new Error('The mail server offered no encryption, so the password was not sent');
      if (/AUTH[ =][^\n]*PLAIN/i.test(hello.text)) {
        await cmd('AUTH PLAIN ' + Buffer.from(`\0${cfg.user}\0${cfg.pass}`).toString('base64'), [235], 'Login');
      } else {
        await cmd('AUTH LOGIN', [334], 'Login');
        await cmd(Buffer.from(cfg.user).toString('base64'), [334], 'Login');
        await cmd(Buffer.from(cfg.pass).toString('base64'), [235], 'Login');
      }
    }
    await cmd(`MAIL FROM:<${cfg.from}>`, [250], 'Sender');
    await cmd(`RCPT TO:<${msg.to}>`, [250, 251], 'Recipient');
    await cmd('DATA', [354], 'Message');
    const data = mime(Object.assign({ from: cfg.from, fromName: cfg.fromName }, msg)).replace(/^\./gm, '..');
    await cmd(data + '\r\n.', [250], 'Message');
    socket.write('QUIT\r\n');
  } finally {
    clearTimeout(timer);
    socket.end();
  }
}

/* ---------------------------------------------------------------- limits (the forms are public) */

const hits = new Map();
function allow(key, max) {
  const now = Date.now();
  const list = (hits.get(key) || []).filter((t) => now - t < 3600000);
  if (list.length >= max) { hits.set(key, list); return false; }
  list.push(now); hits.set(key, list);
  if (hits.size > 5000) hits.clear();
  return true;
}

async function notify(cfg, form, data, ref, saved, ip, log, once) {
  if (!cfg.ready) {
    const why = !cfg.enabled ? '"Send emails" is switched off' : !cfg.user ? 'the SMTP username is not set' : !cfg.pass ? 'the SMTP password is not set' : 'the SMTP server is not set';
    log(`email not sent for ${ref || form}: ${why}`); return;
  }
  let jobs = [];
  const email = clean(data.email, 254);
  const payUrl = form === 'taxi' && cfg.payOnline && ref ? `${SITE}/pay/${ref}` : undefined;
  if (isEmail(cfg.admin)) jobs.push(['admin', Object.assign(adminMail(form, data, ref, saved, { payUrl }), { to: cfg.admin, replyTo: isEmail(email) ? email : undefined })]);
  if (saved && cfg.sendClient && isEmail(email)) jobs.push(['customer', Object.assign(customerMail(form, data, ref, { payUrl }), { to: email, replyTo: isEmail(cfg.admin) ? cfg.admin : undefined })]);
  // each email goes out once, whichever of the request hook and the safety net gets there first
  const key = (who) => `${ref}-${who}`;
  if (once && ref) jobs = jobs.filter(([who]) => !once.done(key(who)));
  if (!jobs.length) return;
  if (!allow('ip:' + ip, 10)) { log('email not sent: too many submissions from one address'); return; }
  for (const [who, msg] of jobs) {
    if (once && ref && !once.claim(key(who))) continue;
    if (who === 'customer' && !allow('to:' + email.toLowerCase(), 3)) { log(`customer email not sent for ${ref || form}: this address already received 3 in the last hour`); continue; }
    try { await send(cfg, msg); log(`${who} email sent for ${ref || form}`); }
    catch (e) { log(`${who} email failed for ${ref || form}: ${e.message}`); if (once && ref) once.release(key(who)); }
  }
}

/* ---------------------------------------------------------------- request hook (called from server.js) */

const ROUTES = { '/api/taxi/enquiry': 'taxi', '/api/international/enquiry': 'relocation' };
const MAX = 64 * 1024;
const toBuf = (c, enc) => (Buffer.isBuffer(c) ? c : c instanceof Uint8Array ? Buffer.from(c.buffer, c.byteOffset, c.byteLength) : Buffer.from(String(c), typeof enc === 'string' ? enc : 'utf8'));

/* watches the two enquiry endpoints without changing them: copies the request and the reply, then emails */
function attach(req, res, getConfig, log, once) {
  const say = log || ((m) => console.log('[mail] ' + m));
  if (req.method !== 'POST') return;
  const form = ROUTES[String(req.url || '').split('?')[0].replace(/\/$/, '')];
  if (!form) return;
  delete req.headers['accept-encoding']; // keep the reply readable
  const input = []; let inSize = 0;
  const push = req.push;
  req.push = function (chunk, enc) {
    if (chunk && inSize <= MAX) { const b = toBuf(chunk, enc); inSize += b.length; input.push(b); }
    return push.apply(this, arguments);
  };
  const output = []; let outSize = 0;
  const keep = (c, enc) => { if (c && typeof c !== 'function' && outSize <= MAX) { const b = toBuf(c, enc); outSize += b.length; output.push(b); } };
  const write = res.write, end = res.end;
  res.write = function (c, enc) { keep(c, enc); return write.apply(this, arguments); };
  res.end = function (c, enc) { keep(c, enc); return end.apply(this, arguments); };
  res.on('finish', () => {
    try {
      if (inSize > MAX) return;
      const data = JSON.parse(Buffer.concat(input).toString('utf8'));
      let reply = {};
      try { reply = JSON.parse(Buffer.concat(output).toString('utf8')); } catch (e) { /* not json */ }
      const saved = res.statusCode < 300 && reply.success === true;
      const lost = res.statusCode >= 500 && clean(data.customerName) && clean(data.phone);
      say(`form received (${form}) ${clean(reply.referenceId, 40)}: reply ${res.statusCode}, ${saved ? 'saved' : 'not saved'}`);
      if (!saved && !lost) return;
      const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || (req.socket && req.socket.remoteAddress) || '?';
      notify(getConfig(), form, data, clean(reply.referenceId, 40), saved, ip, say, once).catch((e) => say('email error: ' + e.message));
    } catch (e) { say('email skipped: ' + e.message); }
  });
}

/* payment received: one email to the admin and one to the customer */
function paymentMails(d, ref, amount, currency) {
  const money = `${currency} ${Number(amount).toFixed(2).replace(/\.00$/, '')}`;
  const rows = [['Reference', ref], ['Amount paid', money], ['Pick-up', clean(d.pickupLocation)], ['Drop-off', clean(d.dropLocation)], ['Date', [clean(d.travelDate, 40), clean(d.pickupTime, 20)].filter(Boolean).join(' at ')]];
  const name = noLinks(clean(d.customerName, 60)) || 'there';
  const cTitle = 'Payment received';
  const cIntro = `Hello ${name}, thank you. We have received your payment for pet taxi booking ${ref}. Our team will confirm driver availability with you on WhatsApp.`;
  const cBtn = [['Chat on WhatsApp', `https://wa.me/${WA}?text=${encodeURIComponent('Hello Global Pet Cab, I paid for booking ' + ref)}`, '#128c4a']];
  const aTitle = 'Pet taxi payment received';
  const phone = clean(d.phone, 30), email = clean(d.email, 254);
  const aRows = [...rows.slice(0, 2), ['Name', clean(d.customerName, 80)], ['Phone', phone], ['Email', email], ...rows.slice(2)];
  const aIntro = `${clean(d.customerName, 80) || 'A customer'} paid ${money} online for booking ${ref}. Please confirm the driver with the customer.`;
  const aBtn = [];
  const wa = (clean(d.whatsapp, 30) || phone).replace(/\D/g, '');
  if (wa.length >= 8) aBtn.push(['WhatsApp customer', `https://wa.me/${wa}`, '#128c4a']);
  if (isEmail(email)) aBtn.push(['Email customer', `mailto:${email}`, '#a86d14']);
  return {
    customer: { subject: `Payment received for booking ${ref}`, html: layout(cTitle, esc(cIntro), rows, cBtn, ''), text: textOf(cTitle, cIntro, rows, cBtn) },
    admin: { subject: `[PAID] ${money} pet taxi ${ref}`, html: layout(aTitle, esc(aIntro), aRows, aBtn, ''), text: textOf(aTitle, aIntro, aRows, aBtn) },
  };
}
async function notifyPaid(cfg, d, ref, amount, currency, log, once) {
  if (!cfg.ready) { log(`payment email not sent for ${ref}: email is not set up`); return; }
  const m = paymentMails(d, ref, amount, currency);
  const email = clean(d.email, 254);
  const jobs = [];
  if (isEmail(cfg.admin)) jobs.push(['admin', Object.assign(m.admin, { to: cfg.admin, replyTo: isEmail(email) ? email : undefined })]);
  if (cfg.sendClient && isEmail(email)) jobs.push(['customer', Object.assign(m.customer, { to: email, replyTo: isEmail(cfg.admin) ? cfg.admin : undefined })]);
  for (const [who, msg] of jobs) {
    const key = `pay-${ref}-${who}`;
    if (once && once.done(key)) continue;
    if (once && !once.claim(key)) continue;
    try { await send(cfg, msg); log(`payment ${who} email sent for ${ref}`); }
    catch (e) { log(`payment ${who} email failed for ${ref}: ${e.message}`); if (once) once.release(key); }
  }
}

module.exports = { notifyPaid, paymentMails, attach, notify, send, preview, customerMail, adminMail, isEmail };
