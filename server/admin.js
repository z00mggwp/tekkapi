// TekKapı · Engin — AGPL-3.0-or-later (bkz. NOTICE)
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { read, save } = require('./store');
const whitelist = require('./whitelist');
const bans = require('./bans');
const settings = require('./settings');
const { say } = require('./i18n');

const STATIC = {
  '/admin': ['index.html', 'text/html'],
  '/admin/admin.js': ['admin.js', 'text/javascript'],
  '/admin/admin.css': ['admin.css', 'text/css'],
};

const digest = (v) => crypto.createHash('sha256').update(String(v || '')).digest();
const short = (v) => String(v || '').slice(0, 40);

/** Tarayıcıdan yönetim. adminKey ayarlı değilse tamamen kapalıdır. */
function createAdmin({ getConfig, files, configFile, now = Date.now }) {
  const failures = new Map();

  const perIp = new Map();

  const recent = [];

  /** Son olaylar panelde listelenir; whitelist yüzünden reddedilenler ayrıca "başvuru" olur. */
  function record(event) {
    recent.unshift({
      type: event.type, server: event.server, who: short(event.nick || event.discord), code: event.code || '',
      reason: short(event.reason), at: new Date(now()).toISOString(),
    });
    recent.length = Math.min(recent.length, 100);
    if (event.type !== 'denied' || event.reason !== 'whitelist' || !event.code) return;
    // Tek bir IP sahte kodlarla listeyi doldurup gerçek başvuruları itemesin.
    const codes = perIp.get(event.ip) || new Map();
    for (const [code, at] of codes) if (now() - at > 3600000) codes.delete(code);
    if (!codes.has(event.code) && codes.size >= 3) return;
    if (perIp.size > 10000) perIp.clear();
    perIp.set(event.ip, codes.set(event.code, now()));
    const list = read(files.requests).filter((r) => !(r.code === event.code && r.serverId === event.serverId));
    list.unshift({
      code: event.code, nick: short(event.nick), discord: short(event.discord), discordId: event.discordId || '',
      serverId: event.serverId, server: event.server, at: new Date(now()).toISOString(),
    });
    save(files.requests, list.slice(0, 200));
  }

  const dismiss = (code) => save(files.requests, read(files.requests).filter((r) => r.code !== code));

  const lang = () => getConfig().lang;
  const word = (tr, en) => say(lang(), tr, en);

  const actions = {
    'whitelist/add': (b) => {
      const message = whitelist.command(files.whitelist, ['add', b.code, short(b.name)], lang());
      if (message.startsWith(word('Eklendi', 'Added'))) dismiss(whitelist.normalizeCode(b.code));
      return message;
    },
    'whitelist/remove': (b) => whitelist.command(files.whitelist, ['remove', b.code], lang()),
    'ban/add': (b) => {
      const message = bans.command(files.bans, ['add', b.subject, short(b.reason), String(b.days || '')], now(), lang());
      if (message.startsWith(word('Banlandı', 'Banned'))) dismiss(bans.normalizeSubject(b.subject));
      return message;
    },
    'ban/remove': (b) => bans.command(files.bans, ['remove', b.subject], now(), lang()),
    'settings/save': (b) => {
      try {
        settings.apply(configFile, b);
        return word('Kaydedildi.', 'Saved.');
      } catch (err) {
        return `${word('Kullanım hatası', 'Usage error')}: ${err.message}`;
      }
    },
    'requests/dismiss': (b) => { dismiss(String(b.code)); return word('Başvuru silindi.', 'Request deleted.'); },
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

    const tries = (failures.get(ip) || []).filter((t) => now() - t < 60000);
    if (tries.length >= 10) return send(429, { error: word('Çok fazla hatalı deneme, bir dakika bekle.', 'Too many failed attempts, wait a minute.') });
    if (!crypto.timingSafeEqual(digest(req.headers.authorization), digest(`Bearer ${key}`))) {
      if (failures.size > 10000) failures.clear();
      failures.set(ip, [...tries, now()]);
      return send(401, { error: word('Yönetici anahtarı yanlış.', 'Wrong admin key.') });
    }

    if (req.method === 'GET' && url === '/admin/api/settings' && configFile) {
      return send(200, settings.view(getConfig()));
    }
    if (req.method === 'GET' && url === '/admin/api/state') {
      return send(200, {
        servers: getConfig().servers.map((s) => ({ id: s.id, name: s.name, whitelist: Boolean(s.whitelist), players: gate.playing(s.id) })),
        online: gate.online(),
        events: recent,
        requests: read(files.requests),
        whitelist: read(files.whitelist),
        bans: read(files.bans),
      });
    }
    const name = url.slice('/admin/api/'.length);
    if (req.method === 'POST' && Object.hasOwn(actions, name)) {
      const message = actions[name](await readBody(req));
      return send(message.startsWith(word('Kullanım', 'Usage')) ? 400 : 200, { message });
    }
    return send(404, { error: 'not found' });
  }

  return { handle, record };
}

module.exports = { createAdmin };
