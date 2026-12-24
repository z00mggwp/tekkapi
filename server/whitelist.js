// TekKapı · Engin — AGPL-3.0-or-later (bkz. NOTICE)
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

/** Launcher'daki gizli anahtardan herkese söylenebilen oyuncu kodu. */
function playerCode(secret) {
  if (!/^[0-9a-f]{64}$/.test(String(secret || ''))) return '';
  return crypto.createHash('sha256').update(secret).digest('hex').slice(0, 12).toUpperCase().match(/.{4}/g).join('-');
}

function normalizeCode(value) {
  const hex = String(value || '').toUpperCase().replace(/[^0-9A-F]/g, '');
  return hex.length === 12 ? hex.match(/.{4}/g).join('-') : '';
}

const read = (file) => {
  if (!fs.existsSync(file)) return [];
  const list = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(list)) throw new Error('whitelist.json bir liste olmalı.');
  return list;
};

/** Dosya değişince yeniden okur. servers boşsa oyuncu tüm sunuculara girebilir. */
function loader(file, log = console) {
  let cached = read(file);
  let mtime = fs.existsSync(file) ? fs.statSync(file).mtimeMs : 0;
  return (code, serverId) => {
    try {
      const m = fs.existsSync(file) ? fs.statSync(file).mtimeMs : 0;
      if (m !== mtime) {
        mtime = m;
        cached = read(file);
      }
    } catch (err) {
      log.error('whitelist.json okunamadı, eskisi kullanılıyor:', err.message);
    }
    return cached.some((e) => normalizeCode(e.code) === code && code !== ''
      && (!e.servers?.length || e.servers.includes(serverId)));
  };
}

function save(file, list) {
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(list, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(`${file}.tmp`, file);
}

function command(file, [action, rawCode, name = '', servers = '']) {
  const list = read(file);
  if (action === 'list') {
    return list.map((e) => `${e.code}  ${e.name || ''}  ${e.servers?.join(',') || '(tüm sunucular)'}`).join('\n') || 'Liste boş.';
  }
  const code = normalizeCode(rawCode);
  if (!['add', 'remove'].includes(action) || !code) {
    return 'Kullanım: npm run wh -- add KOD "İsim" [sunucu1,sunucu2] | remove KOD | list';
  }
  const rest = list.filter((e) => normalizeCode(e.code) !== code);
  if (action === 'add') rest.push({ code, name, servers: servers.split(',').filter(Boolean) });
  save(file, rest);
  if (action === 'add') return `Eklendi: ${code} ${name}`;
  return rest.length === list.length ? `Listede yok: ${code}` : `Çıkarıldı: ${code}`;
}

if (require.main === module) {
  const file = path.resolve(process.env.TEKKAPI_WHITELIST || path.join(__dirname, 'whitelist.json'));
  console.log(command(file, process.argv.slice(2)));
}

module.exports = { playerCode, normalizeCode, loader, command };
