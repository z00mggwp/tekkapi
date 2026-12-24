// TekKapı · Engin — AGPL-3.0-or-later (bkz. NOTICE)
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { read, save } = require('./store');
const whitelist = require('./whitelist');
const bans = require('./bans');

const STATIC = {
  '/admin': ['index.html', 'text/html'],
  '/admin/admin.js': ['admin.js', 'text/javascript'],
  '/admin/admin.css': ['admin.css', 'text/css'],
};

const digest = (v) => crypto.createHash('sha256').update(String(v || '')).digest();
const short = (v) => String(v || '').slice(0, 40);

/** Tarayıcıdan yönetim. adminKey ayarlı değilse tamamen kapalıdır. */
function createAdmin({ getConfig, files, now = Date.now }) {
  const failures = new Map();

  /** Whitelist yüzünden reddedilenler panelde "başvuru" olarak görünür. */
  function record(event) {
    if (event.type !== 'denied' || event.reason !== 'whitelist' || !event.code) return;
    const list = read(files.requests).filter((r) => !(r.code === event.code && r.serverId === event.serverId));
    list.unshift({
      code: event.code, nick: short(event.nick), discord: short(event.discord), discordId: event.discordId || '',
      serverId: event.serverId, server: event.server, at: new Date(now()).toISOString(),
    });
    save(files.requests, list.slice(0, 200));
  }

  const dismiss = (code) => save(files.requests, read(files.requests).filter((r) => r.code !== code));

  const actions = {
    'whitelist/add': (b) => {
      const message = whitelist.command(files.whitelist, ['add', b.code, short(b.name)]);
      if (message.startsWith('Eklendi')) dismiss(whitelist.normalizeCode(b.code));
      return message;
    },
    'whitelist/remove': (b) => whitelist.command(files.whitelist, ['remove', b.code]),
    'ban/add': (b) => {
      const message = bans.command(files.bans, ['add', b.subject, short(b.reason), String(b.days || '')], now());
      if (message.startsWith('Banlandı')) dismiss(bans.normalizeSubject(b.subject));
      return message;
    },
    'ban/remove': (b) => bans.command(files.bans, ['remove', b.subject], now()),
    'requests/dismiss': (b) => { dismiss(String(b.code)); return 'Başvuru silindi.'; },
  };

  /** İsteği üstlendiyse true döner. */
  async function handle(req, res, { ip, gate, readBody }) {
    const url = req.url.split('?')[0];
    if (url !== '/admin' && !url.startsWith('/admin/')) return false;
    const headers = {
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    };
    const send = (status, body, type = 'application/json') => {
      res.writeHead(status, { ...headers, 'Content-Type': `${type}; charset=utf-8` });
      res.end(type === 'application/json' ? JSON.stringify(body) : body);
      return true;
    };
    const key = getConfig().adminKey;
    if (!key) return send(404, { error: 'not found' });
    if (req.method === 'GET' && Object.hasOwn(STATIC, url)) {
      const [file, type] = STATIC[url];
      return send(200, fs.readFileSync(path.join(__dirname, 'admin', file), 'utf8'), type);
    }

    const recent = (failures.get(ip) || []).filter((t) => now() - t < 60000);
    if (recent.length >= 10) return send(429, { error: 'Çok fazla hatalı deneme, bir dakika bekle.' });
    if (!crypto.timingSafeEqual(digest(req.headers.authorization), digest(`Bearer ${key}`))) {
      if (failures.size > 10000) failures.clear();
      failures.set(ip, [...recent, now()]);
      return send(401, { error: 'Yönetici anahtarı yanlış.' });
    }

    if (req.method === 'GET' && url === '/admin/api/state') {
      return send(200, {
        servers: getConfig().servers.map((s) => ({ id: s.id, name: s.name, whitelist: Boolean(s.whitelist), players: gate.playing(s.id) })),
        online: gate.online(),
        requests: read(files.requests),
        whitelist: read(files.whitelist),
        bans: read(files.bans),
      });
    }
    const name = url.slice('/admin/api/'.length);
    if (req.method === 'POST' && Object.hasOwn(actions, name)) {
      const message = actions[name](await readBody(req));
      return send(message.startsWith('Kullanım') ? 400 : 200, { message });
    }
    return send(404, { error: 'not found' });
  }

  return { handle, record };
}

module.exports = { createAdmin };
