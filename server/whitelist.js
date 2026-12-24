// TekKapı · Engin — AGPL-3.0-or-later (bkz. NOTICE)
'use strict';
const path = require('node:path');
const crypto = require('node:crypto');
const { read, save, watch } = require('./store');

/** Launcher'daki gizli anahtardan herkese söylenebilen oyuncu kodu. */
function playerCode(secret) {
  if (!/^[0-9a-f]{64}$/.test(String(secret || ''))) return '';
  return crypto.createHash('sha256').update(secret).digest('hex').slice(0, 12).toUpperCase().match(/.{4}/g).join('-');
}

/** Oyuncu kodu veya "discord:<kullanıcı id>". */
function normalizeCode(value) {
  const text = String(value || '').trim();
  const discord = /^discord:(\d{15,22})$/i.exec(text);
  if (discord) return `discord:${discord[1]}`;
  const hex = text.toUpperCase().replace(/[^0-9A-F]/g, '');
  return /^[0-9A-F\s-]+$/i.test(text) && hex.length === 12 ? hex.match(/.{4}/g).join('-') : '';
}

/** servers boşsa oyuncu tüm sunuculara girebilir. */
function loader(file, log = console) {
  const list = watch(file, log);
  return (code, serverId) => code !== '' && list().some((e) => normalizeCode(e.code) === code
    && (!e.servers?.length || e.servers.includes(serverId)));
}

function command(file, [action, rawCode, name = '', servers = '']) {
  const list = read(file);
  if (action === 'list') {
    return list.map((e) => `${e.code}  ${e.name || ''}  ${e.servers?.join(',') || '(tüm sunucular)'}`).join('\n') || 'Liste boş.';
  }
  const code = normalizeCode(rawCode);
  if (!['add', 'remove'].includes(action) || !code) {
    return 'Kullanım: npm run wh -- add KOD|discord:ID "İsim" [sunucu1,sunucu2] | remove KOD | list';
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
