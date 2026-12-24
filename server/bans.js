// TekKapı · Engin — AGPL-3.0-or-later (bkz. NOTICE)
'use strict';
const net = require('node:net');
const path = require('node:path');
const { read, save, watch } = require('./store');
const { normalizeCode } = require('./whitelist');

/** Banlanabilen: oyuncu kodu, "discord:<id>" veya IPv4 adresi. */
const normalizeSubject = (value) => (net.isIPv4(String(value)) ? String(value) : normalizeCode(value));

const active = (ban, now) => !ban.until || Date.parse(ban.until) > now;

/** Verilen kimliklerden biri banlıysa ban kaydını döndürür. */
function loader(file, log = console, now = Date.now) {
  const list = watch(file, log);
  return (subjects) => list().find((b) => active(b, now()) && subjects.includes(normalizeSubject(b.subject))) || null;
}

function command(file, [action, raw, reason = '', days = ''], now = Date.now()) {
  const list = read(file);
  if (action === 'list') {
    return list.filter((b) => active(b, now))
      .map((b) => `${b.subject}  ${b.until ? `bitiş ${b.until}` : 'süresiz'}  ${b.reason || ''}`).join('\n') || 'Ban yok.';
  }
  const subject = normalizeSubject(raw);
  const length = days === '' ? 0 : Number(days);
  if (!['add', 'remove'].includes(action) || !subject || !(length >= 0)) {
    return 'Kullanım: npm run ban -- add KOD|discord:ID|IP "Sebep" [gün] | remove KOD | list';
  }
  const rest = list.filter((b) => normalizeSubject(b.subject) !== subject);
  if (action === 'add') {
    rest.push({ subject, reason, until: length ? new Date(now + length * 86400000).toISOString() : null });
  }
  save(file, rest);
  if (action === 'add') return `Banlandı: ${subject} (${length ? `${length} gün` : 'süresiz'})`;
  return rest.length === list.length ? `Ban listesinde yok: ${subject}` : `Ban kaldırıldı: ${subject}`;
}

if (require.main === module) {
  const file = path.resolve(process.env.TEKKAPI_BANS || path.join(__dirname, 'bans.json'));
  console.log(command(file, process.argv.slice(2)));
}

module.exports = { loader, command, normalizeSubject };
