// TekKapı · Engin — AGPL-3.0-or-later (bkz. NOTICE)
'use strict';
const { say } = require('./i18n');
const WEBHOOK = /^https:\/\/(?:[a-z]+\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/;

/** Oyuncudan gelen metin (nick) Discord biçimlendirmesini bozmasın. */
const clean = (value) => String(value || '').replace(/[`*_~|>@\\\r\n]/g, ' ').slice(0, 60).trim();

/** Olayları biriktirip Discord'a yollar. IP adresi bilerek yazılmaz. */
function createLog({ getConfig, send = fetch, delay = 2000, log = console }) {
  let queue = [];
  let timer = null;

  async function flush() {
    clearTimeout(timer);
    timer = null;
    const url = getConfig().discordWebhook;
    const lines = queue.splice(0, 15);
    if (queue.length) timer = setTimeout(flush, delay).unref();
    if (!lines.length || !WEBHOOK.test(url || '')) return;
    try {
      const res = await send(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: lines.join('\n'), allowed_mentions: { parse: [] } }),
      });
      if (!res.ok) log.error('Discord log gönderilemedi: HTTP', res.status);
    } catch (err) {
      log.error('Discord log gönderilemedi:', err.message);
    }
  }

  function event({ type, server, code, nick, discord, reason }) {
    if (!getConfig().discordWebhook || queue.length > 200) return;
    const word = (tr, en) => say(getConfig().lang, tr, en);
    const icons = { join: word('🟢 girdi', '🟢 joined'), denied: word('🔴 reddedildi', '🔴 refused'), banned: word('⛔ banlı deneme', '⛔ banned attempt') };
    const who = [clean(nick), clean(discord), code].filter(Boolean).join(' · ') || word('bilinmeyen', 'unknown');
    queue.push(`${icons[type] || type} | ${clean(server)} | ${who}${reason ? ` | ${clean(reason)}` : ''}`);
    timer ||= setTimeout(flush, delay).unref();
  }

  return { event, flush };
}

module.exports = { createLog };
