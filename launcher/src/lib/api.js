// TekKapı · Engin — AGPL-3.0-or-later
'use strict';
const http = require('node:http');
const https = require('node:https');

/** IPv4 zorlanır: oyun sunucusunun gördüğü IP ile servisin gördüğü aynı olsun. */
function request(base, path, body) {
  const url = new URL(path, base);
  const payload = body ? JSON.stringify(body) : null;
  const lib = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = lib.request(url, {
      method: payload ? 'POST' : 'GET',
      family: 4,
      timeout: 8000,
      headers: payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {},
    }, (res) => {
      let data = '';
      res.on('data', (c) => {
        data += c;
        if (data.length > 1e6) req.destroy(new Error('Cevap çok büyük / response too large.'));
      });
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          if (res.statusCode === 200) return resolve(json);
          reject(Object.assign(new Error(json.error || `HTTP ${res.statusCode}`), { status: res.statusCode }));
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on('timeout', () => req.destroy(new Error('Servis cevap vermiyor / the service is not responding.')));
    req.on('error', reject);
    req.end(payload);
  });
}

/** Oturumu açık tutar; süresi dolmuşsa yenisini alır. */
function createClient(base, send = request) {
  let token = '';
  const open = async () => { token = (await send(base, '/v1/session', {})).token; };

  async function authed(path, extra = {}) {
    if (!token) await open();
    try {
      return await send(base, path, { token, ...extra });
    } catch (err) {
      if (err.status !== 401) throw err;
      await open();
      return send(base, path, { token, ...extra });
    }
  }

  return {
    config: () => send(base, '/v1/config'),
    heartbeat: () => authed('/v1/heartbeat'),
    play: (info) => authed('/v1/play', info),
    bye: async () => { if (token) await send(base, '/v1/bye', { token }); },
    discordStart: () => authed('/v1/discord/start'),
    status: (serverId) => authed('/v1/status', { serverId }),
    cancel: (serverId) => authed('/v1/cancel', { serverId }),
  };
}

module.exports = { request, createClient };
