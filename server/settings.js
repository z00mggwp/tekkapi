// TekKapı · Engin — AGPL-3.0-or-later (bkz. NOTICE)
'use strict';
const fs = require('node:fs');
const { validate } = require('./config');

// Panelden yalnızca bu alanlar okunup yazılır; anahtarlar ve Discord sırları asla.
const BRAND = ['name', 'subtitle', 'tagline', 'accent', 'logo', 'background', 'video', 'music'];
const SERVER = ['name', 'address', 'description', 'map', 'maxPlayers', 'whitelist', 'status'];
const LISTS = {
  news: ['title', 'date', 'text'],
  staff: ['name', 'role', 'avatar'],
  tips: ['title', 'text'],
  links: ['label', 'url'],
};

const text = (v) => String(v ?? '').slice(0, 500);
const pick = (source, keys) => Object.fromEntries(keys.map((k) => [k, text(source?.[k])]));

function view(config) {
  return {
    brand: pick(config.brand, BRAND),
    servers: config.servers.map((s) => ({
      id: s.id, game: s.game, ...pick(s, SERVER), maxPlayers: s.maxPlayers || 0, whitelist: Boolean(s.whitelist),
    })),
    ...Object.fromEntries(Object.entries(LISTS).map(([name, keys]) => [name, (config[name] || []).map((i) => pick(i, keys))])),
  };
}

/** Gönderilen alanları ayara uygular, doğrular ve dosyayı tek seferde değiştirir. */
function apply(file, change) {
  const config = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (change.brand) config.brand = { ...config.brand, ...pick(change.brand, BRAND) };
  for (const wanted of change.servers || []) {
    const server = config.servers.find((s) => s.id === wanted.id);
    if (!server) throw new Error(`Bilinmeyen sunucu: ${text(wanted.id)}`);
    Object.assign(server, pick(wanted, SERVER), {
      maxPlayers: Math.max(0, Math.floor(Number(wanted.maxPlayers) || 0)), whitelist: wanted.whitelist === true,
    });
  }
  for (const [name, keys] of Object.entries(LISTS)) {
    if (!Array.isArray(change[name])) continue;
    // Ekranda görünmeyen alanlar (ör. haberdeki "new") aynı sıradaki kayıttan korunur.
    config[name] = change[name].slice(0, 30).map((item, i) => {
      const old = (config[name] || [])[i];
      const next = pick(item, keys);
      return old && old[keys[0]] === next[keys[0]] ? { ...old, ...next } : next;
    });
  }
  validate(config);
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(config, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(`${file}.tmp`, file);
}

module.exports = { view, apply };
