// TekKapı · Engin — AGPL-3.0-or-later (bkz. NOTICE)
'use strict';
const crypto = require('node:crypto');

const GAMES = ['fivem', 'redm', 'gmod', 'mta', 'samp'];

/** 'steam:1100001...' (FiveM, hex) ve ondalık SteamID64 aynı biçime çevrilir. */
function normalizeSteam(value) {
  const s = String(value || '').trim().toLowerCase();
  if (/^steam:[0-9a-f]{1,16}$/.test(s)) return BigInt('0x' + s.slice(6)).toString();
  return /^\d{17}$/.test(s) ? s : '';
}

function normalizeIp(value) {
  return String(value || '').trim().replace(/^::ffff:/, '').replace(/^(\d+\.\d+\.\d+\.\d+):\d+$/, '$1');
}

function createGate({ getConfig, now = Date.now }) {
  const sessions = new Map();

  const timeouts = () => {
    const c = getConfig();
    return { session: (c.sessionTimeoutSec || 60) * 1000, grant: (c.joinWindowSec || 300) * 1000 };
  };
  const alive = (s) => now() - s.seen <= timeouts().session;
  const findServer = (id) => getConfig().servers.find((s) => s.id === id);

  function sweep() {
    for (const [token, s] of sessions) if (!alive(s)) sessions.delete(token);
  }

  function createSession(ip) {
    sweep();
    ip = normalizeIp(ip);
    let sameIp = 0;
    for (const s of sessions.values()) if (s.ip === ip) sameIp++;
    if (sameIp >= (getConfig().maxSessionsPerIp || 8)) return null;
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, { ip, seen: now(), grants: new Map(), active: new Map() });
    return token;
  }

  function session(token, ip) {
    const s = sessions.get(String(token));
    if (!s || !alive(s) || s.ip !== normalizeIp(ip)) return null;
    return s;
  }

  function heartbeat(token, ip) {
    const s = session(token, ip);
    if (s) s.seen = now();
    return Boolean(s);
  }

  /** Oyuncu launcher'da "Oyna"ya bastı: tek kullanımlık giriş izni. */
  function play(token, ip, { serverId, nick, steam }) {
    const s = session(token, ip);
    if (!s || !findServer(serverId)) return false;
    s.seen = now();
    s.grants.set(serverId, {
      expires: now() + timeouts().grant,
      nick: String(nick || ''),
      steam: normalizeSteam(steam),
    });
    return true;
  }

  function matches(server, record, player) {
    if (server.game === 'samp' && record.nick !== String(player.nick || '')) return false;
    const steam = normalizeSteam(player.steam);
    return !(record.steam && steam && record.steam !== steam);
  }

  /** Oyun sunucusu soruyor: bu oyuncu girebilir mi? İzin varsa harcanır. */
  function check(serverId, player) {
    sweep();
    const server = findServer(serverId);
    if (!server) return { allow: false, reason: 'Bilinmeyen sunucu kimliği' };
    const ip = normalizeIp(player.ip);
    for (const s of sessions.values()) {
      const grant = s.grants.get(serverId);
      if (s.ip !== ip || !grant || grant.expires < now() || !matches(server, grant, player)) continue;
      s.grants.delete(serverId);
      s.active.set(serverId, grant);
      return { allow: true };
    }
    return { allow: false, reason: 'Bu sunucuya yalnızca launcher üzerinden girilebilir.' };
  }

  /** Oyundaki oyuncunun launcher'ı hâlâ açık mı? */
  function stillAlive(serverId, player) {
    sweep();
    const server = findServer(serverId);
    if (!server) return false;
    const ip = normalizeIp(player.ip);
    for (const s of sessions.values()) {
      const record = s.active.get(serverId);
      if (s.ip === ip && record && matches(server, record, player)) return true;
    }
    return false;
  }

  return { createSession, heartbeat, play, check, stillAlive, sweep };
}

module.exports = { createGate, normalizeIp, normalizeSteam, GAMES };
