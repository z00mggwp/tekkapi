// TekKapı · Engin — AGPL-3.0-or-later (bkz. NOTICE)
'use strict';
const crypto = require('node:crypto');
const { playerCode } = require('./whitelist');
const { say } = require('./i18n');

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

function createGate({ getConfig, isListed = () => false, findBan = () => null, onEvent = () => {}, now = Date.now }) {
  // Anahtar token'ın özeti: diske yazılan durum dosyasından oturum çalınamaz.
  const sessions = new Map();
  const hash = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

  const timeouts = () => {
    const c = getConfig();
    return { session: (c.sessionTimeoutSec || 60) * 1000, grant: (c.joinWindowSec || 300) * 1000 };
  };
  const alive = (s) => now() - s.seen <= timeouts().session;
  const findServer = (id) => getConfig().servers.find((s) => s.id === id);

  /** Launcher ile oyunda olan (son 90 sn içinde eklentinin sorduğu) oyuncu sayısı. */
  function playing(serverId) {
    sweep();
    let count = 0;
    for (const s of sessions.values()) {
      const record = s.active.get(serverId);
      if (record && now() - record.seen <= 90000) count++;
    }
    return count;
  }

  /** Yönetim paneli için: şu an oyunda olanlar. */
  function online() {
    sweep();
    const list = [];
    for (const s of sessions.values()) {
      for (const [serverId, r] of s.active) {
        if (now() - r.seen <= 90000) list.push({ serverId, code: r.code, nick: r.nick, discord: r.discordName });
      }
    }
    return list;
  }

  /** Launcher kapanırken haber verir; oyuncu bir sonraki kontrolde düşer. */
  function end(token, ip) {
    return Boolean(session(token, ip)) && sessions.delete(hash(token));
  }

  /** Bağlanma ekranı için: izin bekliyor mu, oyuna girdi mi? */
  function status(token, ip, serverId) {
    const s = session(token, ip);
    if (!s) return null;
    s.seen = now();
    if (s.grants.has(serverId)) return 'waiting';
    return s.active.has(serverId) ? 'joined' : 'none';
  }

  function cancel(token, ip, serverId) {
    const s = session(token, ip);
    s?.grants.delete(serverId);
    return Boolean(s);
  }

  /** Whitelist kapalı sunucuda herkes geçer; açıksa kod, Discord id veya Discord rolü yeter. */
  const permitted = (server, who) => !server.whitelist || Boolean(who.role) || isListed(who.code, server.id)
    || Boolean(who.discordId && isListed(`discord:${who.discordId}`, server.id));
  const banOf = (who, ip) => findBan([who.code, who.discordId && `discord:${who.discordId}`, ip].filter(Boolean));
  const word = (tr, en) => say(getConfig().lang, tr, en);
  const banText = (ban) => `${word('Banlandın', 'You are banned')}${ban.reason ? `: ${ban.reason}` : '.'}`;
  const report = (type, server, who, reason, ip) => onEvent({
    ip,
    type, server: server.name || server.id, serverId: server.id, code: who.code, nick: who.nick,
    discord: who.discordName, discordId: who.discordId, reason,
  });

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
    sessions.set(hash(token), { ip, seen: now(), grants: new Map(), active: new Map() });
    return token;
  }

  function session(token, ip) {
    const s = sessions.get(hash(token));
    if (!s || !alive(s) || s.ip !== normalizeIp(ip)) return null;
    return s;
  }

  function heartbeat(token, ip) {
    const s = session(token, ip);
    if (s) s.seen = now();
    return Boolean(s);
  }

  const identity = (token, ip) => session(token, ip)?.discord || null;

  /** Discord girişi yalnızca launcher ile aynı IP'den tamamlanabilir (bağlantı tuzağına karşı). */
  function setIdentity(token, ip, discord) {
    const s = session(token, ip);
    if (s) s.discord = discord;
    return Boolean(s);
  }

  /** Oyuncu launcher'da "Oyna"ya bastı: tek kullanımlık giriş izni. */
  function play(token, ip, { serverId, nick, steam, secret }) {
    const s = session(token, ip);
    const server = findServer(serverId);
    if (!s || !server) return { ok: false, reason: 'session' };
    s.seen = now();
    if (server.status) return { ok: false, reason: 'closed' };
    s.active.delete(serverId);
    const who = {
      code: playerCode(secret),
      nick: String(nick || '').slice(0, 32),
      discordId: s.discord?.id || '',
      discordName: s.discord?.name || '',
      role: Boolean(s.discord?.role),
    };
    const ban = banOf(who, s.ip);
    if (ban) {
      s.grants.delete(serverId);
      report('banned', server, who, ban.reason);
      return { ok: false, reason: 'banned', message: banText(ban) };
    }
    if (!permitted(server, who)) {
      s.grants.delete(serverId);
      report('denied', server, who, 'whitelist', s.ip);
      return { ok: false, reason: 'whitelist', code: who.code };
    }
    s.grants.set(serverId, { ...who, expires: now() + timeouts().grant, steam: normalizeSteam(steam) });
    return { ok: true };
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
    if (!server) return { allow: false, reason: word('Bilinmeyen sunucu kimliği', 'Unknown server id') };
    const ip = normalizeIp(player.ip);
    for (const s of sessions.values()) {
      const grant = s.grants.get(serverId);
      if (s.ip !== ip || !grant || grant.expires < now() || !matches(server, grant, player)) continue;
      s.grants.delete(serverId);
      if (banOf(grant, ip) || !permitted(server, grant)) continue;
      s.active.set(serverId, { ...grant, seen: now() });
      report('join', server, grant);
      return { allow: true };
    }
    const ban = findBan([ip]);
    if (ban) return { allow: false, reason: banText(ban) };
    report('denied', server, { nick: player.nick }, word('launcher yok', 'no launcher'));
    return { allow: false, reason: word('Bu sunucuya yalnızca launcher üzerinden girilebilir.', 'You can only join this server through its launcher.') };
  }

  /** Oyundaki oyuncunun launcher'ı hâlâ açık mı? */
  function stillAlive(serverId, player) {
    sweep();
    const server = findServer(serverId);
    if (!server) return false;
    const ip = normalizeIp(player.ip);
    for (const s of sessions.values()) {
      const record = s.active.get(serverId);
      if (s.ip === ip && record && matches(server, record, player) && !banOf(record, ip) && permitted(server, record)) {
        record.seen = now();
        return true;
      }
    }
    return false;
  }

  /** Servis yeniden başlayınca oyundakiler düşmesin diye oturumlar saklanır. */
  function dump() {
    sweep();
    return [...sessions].map(([id, s]) => ({
      id, ip: s.ip, grants: [...s.grants], active: [...s.active],
      // Discord erişim anahtarı diske yazılmaz.
      discord: s.discord ? { id: s.discord.id, name: s.discord.name, role: s.discord.role, checked: s.discord.checked } : null,
    }));
  }

  /** Geri yüklenen oturuma, launcher nabız gönderene kadar bir zaman aşımı süresi tanınır. */
  function restore(list) {
    for (const s of Array.isArray(list) ? list : []) {
      sessions.set(s.id, { ip: s.ip, seen: now(), grants: new Map(s.grants), active: new Map(s.active), discord: s.discord || null });
    }
  }

  return { dump, restore, createSession, heartbeat, play, check, stillAlive, sweep, playing, status, cancel, identity, setIdentity, online, end };
}

module.exports = { createGate, normalizeIp, normalizeSteam, GAMES };
