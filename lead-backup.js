'use strict';
/*
 * Safety net for the two enquiry forms. If the API answers with a server error (the database cannot be written), the
 * enquiry is saved to a file instead and the customer gets a normal confirmation, so no lead is lost. The email module
 * then sends the usual admin and customer emails, and the saved entries are listed in the settings panel.
 * Nothing changes when the database works.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROUTES = { '/api/taxi/enquiry': ['taxi', 'PT'], '/api/international/enquiry': ['relocation', 'INT'] };
const MAX_BODY = 64 * 1024;
const MAX_FILE = 5 * 1024 * 1024;
const WA = '971585036567';

const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max || 200);
const toBuf = (c, enc) => (Buffer.isBuffer(c) ? c : c instanceof Uint8Array ? Buffer.from(c.buffer, c.byteOffset, c.byteLength) : Buffer.from(String(c), typeof enc === 'string' ? enc : 'utf8'));
const hits = new Map();
function allow(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 3600000);
  if (list.length >= 10) return false;
  list.push(now); hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return true;
}

function save(file, entry) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let size = 0;
  try { size = fs.statSync(file).size; } catch (e) { /* new file */ }
  if (size > MAX_FILE) throw new Error('the backup file is full');
  fs.appendFileSync(file, JSON.stringify(entry) + '\n', { mode: 0o600 });
}

/* newest first */
function list(file, limit) {
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return []; }
  return text.split('\n').filter(Boolean).slice(-(limit || 200)).reverse()
    .map((l) => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean);
}

function attach(req, res, file, log) {
  const say = log || ((m) => console.log('[leads] ' + m));
  if (req.method !== 'POST') return;
  const route = ROUTES[String(req.url || '').split('?')[0].replace(/\/$/, '')];
  if (!route) return;
  delete req.headers['accept-encoding'];

  const input = []; let inSize = 0;
  const push = req.push;
  req.push = function (chunk, enc) {
    if (chunk && inSize <= MAX_BODY) { const b = toBuf(chunk, enc); inSize += b.length; input.push(b); }
    return push.apply(this, arguments);
  };

  const orig = { writeHead: res.writeHead, write: res.write, end: res.end, flushHeaders: res.flushHeaders };
  const output = [];
  // hold the reply back until we know whether it is an error
  res.flushHeaders = function () {};
  res.writeHead = function (status, a, b) {
    res.statusCode = status;
    const headers = typeof a === 'object' && a ? a : b;
    if (headers) for (const k of Object.keys(headers)) res.setHeader(k, headers[k]);
    return res;
  };
  res.write = function (c, enc, cb) {
    if (c) output.push(toBuf(c, enc));
    const f = typeof enc === 'function' ? enc : cb; if (typeof f === 'function') f();
    return true;
  };
  res.end = function (c, enc, cb) {
    if (c && typeof c !== 'function') output.push(toBuf(c, enc));
    Object.assign(res, orig);
    let body = Buffer.concat(output);
    if (res.statusCode >= 500) {
      try {
        if (inSize > MAX_BODY) throw new Error('request too large');
        const d = JSON.parse(Buffer.concat(input).toString('utf8'));
        const [form, prefix] = route;
        if (clean(d.customerName).length < 2 || clean(d.phone).replace(/\D/g, '').length < 8) throw new Error('name or phone missing');
        const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || (req.socket && req.socket.remoteAddress) || '?';
        if (!allow(ip)) throw new Error('too many submissions from one address');
        const referenceId = `${prefix}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        save(file, { referenceId, form, receivedAt: new Date().toISOString(), data: d });
        const reply = { success: true, referenceId };
        if (form === 'taxi') reply.whatsappUrl = `https://wa.me/${WA}?text=${encodeURIComponent(`Hello Global Pet Cab, my pet taxi request is ${referenceId}. Name: ${clean(d.customerName, 60)}`)}`;
        body = Buffer.from(JSON.stringify(reply));
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        say(`database unavailable: ${referenceId} saved to the backup file`);
      } catch (e) { say('database unavailable and the enquiry could not be backed up: ' + e.message); }
    }
    res.removeHeader('content-length');
    res.setHeader('Content-Length', body.length);
    return orig.end.call(res, body, typeof c === 'function' ? c : cb);
  };
}

module.exports = { attach, list };
