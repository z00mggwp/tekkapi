// TekKapı · Engin — AGPL-3.0-or-later (bkz. NOTICE)
'use strict';
const crypto = require('node:crypto');

const { say } = require('./i18n');

const API = 'https://discord.com/api/v10';

/** Discord ile giriş: kimliği ve sunucu rollerini Discord'dan alır, istemcinin beyanına güvenmez. */
function createDiscord({ getConfig, send = fetch, now = Date.now }) {
  const pending = new Map();
  const word = (tr, en) => say(getConfig().lang, tr, en);
  const settings = () => {
    const d = getConfig().discord || {};
    return d.clientId && d.clientSecret && d.guildId && d.redirectUri ? d : null;
  };

  function start(token) {
    const d = settings();
    if (!d) return '';
    for (const [state, p] of pending) if (p.expires < now() || p.token === token) pending.delete(state);
    if (pending.size > 1000) return '';
    const state = crypto.randomBytes(24).toString('hex');
    pending.set(state, { token, expires: now() + 600000 });
    const query = new URLSearchParams({
      response_type: 'code', client_id: d.clientId, scope: 'identify guilds.members.read', redirect_uri: d.redirectUri, state,
    });
    return `https://discord.com/oauth2/authorize?${query}`;
  }

  /** state tek kullanımlıktır. */
  function claim(state) {
    const p = pending.get(String(state));
    pending.delete(String(state));
    return p && p.expires >= now() ? p.token : '';
  }

  async function member(access) {
    const d = settings();
    const res = await send(`${API}/users/@me/guilds/${encodeURIComponent(d.guildId)}/member`, {
      headers: { Authorization: `Bearer ${access}` },
    });
    if (!res.ok) throw new Error(res.status === 404 ? word('Discord sunucusunda değilsin.', 'Discord: you are not in the server.')
      : word('Discord bilgisi alınamadı.', 'Discord did not return your details.'));
    const data = await res.json();
    const wanted = d.roleIds || [];
    return {
      id: String(data.user.id),
      name: String(data.nick || data.user.global_name || data.user.username),
      role: (data.roles || []).some((r) => wanted.includes(r)),
      access,
      checked: now(),
    };
  }

  async function exchange(code) {
    const d = settings();
    const res = await send(`${API}/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code', code: String(code), redirect_uri: d.redirectUri,
        client_id: d.clientId, client_secret: d.clientSecret,
      }),
    });
    if (!res.ok) throw new Error(word('Discord girişi tamamlanamadı.', 'Discord sign-in failed.'));
    return member((await res.json()).access_token);
  }

  return { start, claim, exchange, member, enabled: () => Boolean(settings()) };
}

module.exports = { createDiscord };
