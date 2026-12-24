// TekKapı · Engin — AGPL-3.0-or-later (bkz. NOTICE)
'use strict';
const crypto = require('node:crypto');
const { dataFile, read, save, watch } = require('./store');
const { say, fileLang } = require('./i18n');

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

function command(file, [action, rawCode, name = '', servers = ''], lang = 'tr') {
  const list = read(file);
  if (action === 'list') {
    return list.map((e) => `${e.code}  ${e.name || ''}  ${e.servers?.join(',') || say(lang, '(tüm sunucular)', '(all servers)')}`).join('\n') || say(lang, 'Liste boş.', 'The list is empty.');
  }
  const code = normalizeCode(rawCode);
  if (!['add', 'remove'].includes(action) || !code) {
    return say(lang, 'Kullanım: npm run wh -- add KOD|discord:ID "İsim" [sunucu1,sunucu2] | remove KOD | list',
      'Usage: npm run wh -- add CODE|discord:ID "Name" [server1,server2] | remove CODE | list');
  }
  const rest = list.filter((e) => normalizeCode(e.code) !== code);
  if (action === 'add') rest.push({ code, name, servers: servers.split(',').filter(Boolean) });
  save(file, rest);
  if (action === 'add') return `${say(lang, 'Eklendi', 'Added')}: ${code} ${name}`;
  return `${rest.length === list.length ? say(lang, 'Listede yok', 'Not on the list') : say(lang, 'Çıkarıldı', 'Removed')}: ${code}`;
}

if (require.main === module) {
  const file = dataFile('whitelist.json', 'TEKKAPI_WHITELIST');
  console.log(command(file, process.argv.slice(2), fileLang()));
}

module.exports = { playerCode, normalizeCode, loader, command };
