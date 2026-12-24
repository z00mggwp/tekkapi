// TekKapı · Engin — AGPL-3.0-or-later (bkz. NOTICE)
'use strict';
const net = require('node:net');
const { dataFile, read, save, watch } = require('./store');
const { normalizeCode } = require('./whitelist');
const { say, fileLang } = require('./i18n');

/** Banlanabilen: oyuncu kodu, "discord:<id>" veya IPv4 adresi. */
const normalizeSubject = (value) => (net.isIPv4(String(value)) ? String(value) : normalizeCode(value));

const active = (ban, now) => !ban.until || Date.parse(ban.until) > now;

/** Verilen kimliklerden biri banlıysa ban kaydını döndürür. */
function loader(file, log = console, now = Date.now) {
  const list = watch(file, log);
  return (subjects) => list().find((b) => active(b, now()) && subjects.includes(normalizeSubject(b.subject))) || null;
}

function command(file, [action, raw, reason = '', days = ''], now = Date.now(), lang = 'tr') {
  const forever = say(lang, 'süresiz', 'permanent');
  const list = read(file);
  if (action === 'list') {
    return list.filter((b) => active(b, now))
      .map((b) => `${b.subject}  ${b.until ? `${say(lang, 'bitiş', 'until')} ${b.until}` : forever}  ${b.reason || ''}`).join('\n') || say(lang, 'Ban yok.', 'No bans.');
  }
  const subject = normalizeSubject(raw);
  const length = days === '' ? 0 : Number(days);
  if (!['add', 'remove'].includes(action) || !subject || !(length >= 0)) {
    return say(lang, 'Kullanım: npm run ban -- add KOD|discord:ID|IP "Sebep" [gün] | remove KOD | list',
      'Usage: npm run ban -- add CODE|discord:ID|IP "Reason" [days] | remove CODE | list');
  }
  const rest = list.filter((b) => normalizeSubject(b.subject) !== subject);
  if (action === 'add') {
    rest.push({ subject, reason, until: length ? new Date(now + length * 86400000).toISOString() : null });
  }
  save(file, rest);
  if (action === 'add') return `${say(lang, 'Banlandı', 'Banned')}: ${subject} (${length ? `${length} ${say(lang, 'gün', 'days')}` : forever})`;
  return `${rest.length === list.length ? say(lang, 'Ban listesinde yok', 'Not on the ban list') : say(lang, 'Ban kaldırıldı', 'Ban removed')}: ${subject}`;
}

if (require.main === module) {
  const file = dataFile('bans.json', 'TEKKAPI_BANS');
  console.log(command(file, process.argv.slice(2), Date.now(), fileLang()));
}

module.exports = { loader, command, normalizeSubject };
