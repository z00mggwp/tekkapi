// TekKapı · Engin — AGPL-3.0-or-later (bkz. NOTICE)
'use strict';
const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const { GAMES } = require('./gate');

const ADDRESS = /^(?:[A-Za-z0-9.-]{1,253}:\d{1,5}|cfx\.re\/join\/[A-Za-z0-9]{4,12})$/;

function validate(c) {
  if (typeof c.serverKey !== 'string' || c.serverKey.length < 24 || c.serverKey.startsWith('DEGISTIR')) {
    throw new Error('serverKey en az 24 karakterlik rastgele bir değer olmalı (npm run init üretir).');
  }
  if (!Array.isArray(c.servers) || c.servers.length === 0) throw new Error('servers listesi boş.');
  const ids = new Set();
  for (const s of c.servers) {
    if (!/^[a-z0-9_-]{1,32}$/.test(s.id || '')) throw new Error(`Geçersiz sunucu id: ${s.id}`);
    if (ids.has(s.id)) throw new Error(`Aynı id iki kez: ${s.id}`);
    ids.add(s.id);
    if (!GAMES.includes(s.game)) throw new Error(`Geçersiz oyun "${s.game}". Seçenekler: ${GAMES.join(', ')}`);
    if (s.status && !['soon', 'maintenance'].includes(s.status)) throw new Error(`status "soon" veya "maintenance" olabilir: ${s.id}`);
    if (!ADDRESS.test(s.address || '')) throw new Error(`Geçersiz adres (ip:port olmalı): ${s.address}`);
  }
  if (c.adminKey && (typeof c.adminKey !== 'string' || c.adminKey.length < 24)) {
    throw new Error('adminKey en az 24 karakter olmalı (veya boş bırak).');
  }
  if (c.discordWebhook && !/^https:\/\//.test(c.discordWebhook)) throw new Error('discordWebhook https adresi olmalı.');
  return c;
}

/** Launcher'a gönderilen kısım. serverKey asla buraya girmez. */
function publicConfig(c) {
  return {
    lang: c.lang === 'en' ? 'en' : 'tr',
    brand: c.brand || {},
    servers: c.servers.map(({ id, game, name, address, description, whitelist, status, map, maxPlayers }) =>
      ({ id, game, name, address, description, whitelist: Boolean(whitelist), status: status || '', map: map || '', maxPlayers: maxPlayers || 0 })),
    staff: c.staff || [],
    tips: c.tips || [],
    launcher: c.launcher || {},
    news: c.news || [],
    links: c.links || [],
  };
}

/** Dosya değişince yeniden okur; bozuk düzenleme eski ayarı silmez. */
function loader(file, log = console) {
  let cached = validate(JSON.parse(fs.readFileSync(file, 'utf8')));
  let mtime = fs.statSync(file).mtimeMs;
  return () => {
    try {
      const m = fs.statSync(file).mtimeMs;
      if (m !== mtime) {
        mtime = m;
        cached = validate(JSON.parse(fs.readFileSync(file, 'utf8')));
        log.log('Ayarlar yeniden yüklendi.');
      }
    } catch (err) {
      log.error('Ayar dosyası okunamadı, eskisi kullanılıyor:', err.message);
    }
    return cached;
  };
}

/** Tek sunuculu ayar yazar: `init [en] [oyun] [adres] ["Sunucu Adı"]` (varsayılan oyun fivem). */
function init(file, args = []) {
  const english = args[0] === 'en';
  const [game = 'fivem', address, name] = english ? args.slice(1) : args;
  if (fs.existsSync(file)) return false;
  const example = JSON.parse(fs.readFileSync(path.join(__dirname, english ? 'config.example.en.json' : 'config.example.json'), 'utf8'));
  const server = example.servers.find((s) => s.game === game);
  if (!server) throw new Error(`Geçersiz oyun "${game}". Seçenekler: ${GAMES.join(', ')}`);
  example.servers = [{ ...server, id: 'sunucu', address: address || server.address, name: name || server.name }];
  if (name) example.brand.name = name;
  example.serverKey = crypto.randomBytes(24).toString('hex');
  example.adminKey = crypto.randomBytes(24).toString('hex');
  validate(example);
  fs.writeFileSync(file, JSON.stringify(example, null, 2) + '\n', { mode: 0o600 });
  return true;
}

module.exports = { validate, publicConfig, loader, init };
