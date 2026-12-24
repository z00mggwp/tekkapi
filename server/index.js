// TekKapı · Engin — AGPL-3.0-or-later (bkz. NOTICE)
'use strict';
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const crypto = require('node:crypto');
const { createGate, normalizeIp } = require('./gate');
const { publicConfig, loader, init } = require('./config');
const whitelist = require('./whitelist');
const { say } = require('./i18n');
const { dataFile } = require('./store');
const { version } = require('./package.json');
const bans = require('./bans');
const { createLog } = require('./webhook');
const { createDiscord } = require('./discord');
const { createAdmin } = require('./admin');

const MAX_BODY = 4096;
const MAX_ADMIN_BODY = 65536;

function readBody(req, limit = MAX_BODY) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > limit) {
        reject(new Error('too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        const json = String(req.headers['content-type'] || '').includes('json');
        resolve(json ? JSON.parse(data || '{}') || {} : Object.fromEntries(new URLSearchParams(data)));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sameKey(a, b) {
  const hash = (v) => crypto.createHash('sha256').update(String(v || '')).digest();
  return crypto.timingSafeEqual(hash(a), hash(b));
}

const page = (text) => `<!doctype html><meta charset="utf-8"><title>TekKapı</title><body style="font-family:sans-serif;background:#110808;color:#eee;text-align:center;padding-top:20vh"><h2>${text}</h2>`;

function createServer(getConfig, gate = createGate({ getConfig }), discord = createDiscord({ getConfig }), admin = null) {
  return http.createServer(async (req, res) => {
    const send = (status, body) => {
      const text = typeof body === 'string';
      res.writeHead(status, {
        'Content-Type': text ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(text ? body : JSON.stringify(body));
    };
    try {
      const config = getConfig();
      const word = (tr, en) => say(config.lang, tr, en);
      const forwarded = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim();
      const ip = normalizeIp((config.trustProxy && forwarded) || req.socket.remoteAddress);
      const route = `${req.method} ${req.url.split('?')[0]}`;
      if (admin && await admin.handle(req, res, { ip, gate, readBody: (r) => readBody(r, MAX_ADMIN_BODY) })) return;

      if (route === 'GET /v1/health') return send(200, { ok: true, version });
      if (route === 'GET /v1/config') {
        const data = publicConfig(config);
        data.servers.forEach((s) => { s.players = gate.playing(s.id); });
        data.discordLogin = discord.enabled();
        return send(200, data);
      }
      if (route === 'GET /v1/discord/callback') {
        const query = new URL(req.url, 'http://x').searchParams;
        const token = discord.claim(query.get('state'));
        const html = (status, text) => {
          res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end(page(text));
        };
        if (!token || !query.get('code')) return html(400, word('Bağlantının süresi dolmuş. Launcher\'dan tekrar dene.', 'This link has expired. Try again from the launcher.'));
        try {
          const who = await discord.exchange(query.get('code'));
          return gate.setIdentity(token, ip, who)
            ? html(200, word('Giriş tamam. Launcher\'a dönebilirsin.', 'Signed in. You can go back to the launcher.'))
            : html(403, word('Giriş, launcher\'ın çalıştığı bilgisayardan (aynı IP) yapılmalı.',
              'Sign in from the computer that runs the launcher (same IP).'));
        } catch (err) {
          return html(403, /^Discord/.test(err.message) ? err.message : word('Discord girişi tamamlanamadı.', 'Discord sign-in failed.'));
        }
      }
      if (req.method !== 'POST') return send(404, { error: 'not found' });
      const body = await readBody(req);

      // Launcher uçları
      if (route === 'POST /v1/session') {
        const token = gate.createSession(ip);
        return token ? send(200, { token }) : send(429, { error: word('Bu IP için çok fazla oturum.', 'Too many sessions for this IP.') });
      }
      if (route === 'POST /v1/bye') {
        return gate.end(body.token, ip) ? send(200, { ok: true }) : send(401, { error: 'session' });
      }
      if (route === 'POST /v1/heartbeat') {
        if (!gate.heartbeat(body.token, ip)) return send(401, { error: 'session' });
        return send(200, { ok: true, discord: gate.identity(body.token, ip)?.name || '' });
      }
      if (route === 'POST /v1/discord/start') {
        if (!gate.heartbeat(body.token, ip)) return send(401, { error: 'session' });
        const url = discord.start(body.token);
        return url ? send(200, { url }) : send(404, { error: word('Discord girişi ayarlanmamış.', 'Discord sign-in is not set up.') });
      }
      if (route === 'POST /v1/play') {
        // Rol geri alınmış olabilir: bir dakikadan eskiyse Discord'a yeniden sor.
        const who = gate.identity(body.token, ip);
        if (who && discord.enabled() && Date.now() - who.checked > 60000) {
          const fresh = await discord.member(who.access).catch(() => null);
          gate.setIdentity(body.token, ip, fresh);
        }
        const result = gate.play(body.token, ip, body);
        if (result.ok) return send(200, { ok: true });
        if (result.reason === 'whitelist') {
          const code = result.code || word('kod yok', 'no code');
          return send(403, { error: `${word("Whitelist'te değilsin. Yetkiliye oyuncu kodunu gönder", 'You are not on the whitelist. Send your player code to staff')}: ${code}` });
        }
        if (result.reason === 'banned') return send(403, { error: result.message });
        if (result.reason === 'closed') return send(403, { error: word('Bu sunucu şu an kapalı.', 'This server is closed right now.') });
        return send(401, { error: 'session' });
      }
      if (route === 'POST /v1/status') {
        const state = gate.status(body.token, ip, body.serverId);
        return state ? send(200, { state }) : send(401, { error: 'session' });
      }
      if (route === 'POST /v1/cancel') {
        return gate.cancel(body.token, ip, body.serverId) ? send(200, { ok: true }) : send(401, { error: 'session' });
      }

      // Oyun sunucusu uçları (düz metin cevap: Pawn ve Lua kolay okusun)
      if (route === 'POST /v1/check' || route === 'POST /v1/alive') {
        if (!sameKey(body.key, config.serverKey)) return send(403, 'ERROR|bad key');
        if (route === 'POST /v1/alive') return send(200, gate.stillAlive(body.serverId, body) ? 'OK' : 'KICK');
        const result = gate.check(body.serverId, body);
        return send(200, result.allow ? 'ALLOW' : `DENY|${result.reason}`);
      }
      return send(404, { error: 'not found' });
    } catch {
      if (!res.headersSent && !res.destroyed) send(400, { error: 'bad request' });
    }
  });
}

/** Oturumları dosyada tutar; bozuk veya eski dosya yok sayılır. */
function keepState(gate, file, { every = 5000, maxAge = 600000, log = console } = {}) {
  try {
    if (Date.now() - fs.statSync(file).mtimeMs < maxAge) gate.restore(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch (err) {
    if (err.code !== 'ENOENT') log.error('Durum dosyası okunamadı:', err.message);
  }
  const save = () => {
    try {
      fs.writeFileSync(`${file}.tmp`, JSON.stringify(gate.dump()), { mode: 0o600 });
      fs.renameSync(`${file}.tmp`, file);
    } catch (err) {
      log.error('Durum dosyası yazılamadı:', err.message);
    }
  };
  const timer = setInterval(save, every);
  timer.unref();
  return { save, stop: () => clearInterval(timer) };
}

if (require.main === module) {
  const file = path.resolve(process.env.TEKKAPI_CONFIG || path.join(__dirname, 'config.json'));
  if (process.argv.includes('--init')) {
    console.log(init(file, process.argv.slice(process.argv.indexOf('--init') + 1)) ? `Oluşturuldu: ${file}` : `Zaten var, dokunulmadı: ${file}`);
  } else {
    const getConfig = loader(file);
    const { host = '127.0.0.1', port = 8787 } = getConfig();
    const list = dataFile('whitelist.json', 'TEKKAPI_WHITELIST');
    const banList = dataFile('bans.json', 'TEKKAPI_BANS');
    const webhook = createLog({ getConfig });
    const admin = createAdmin({
      getConfig,
      configFile: file,
      files: { whitelist: list, bans: banList, requests: path.join(path.dirname(file), 'requests.json') },
    });
    const gate = createGate({
      getConfig, isListed: whitelist.loader(list), findBan: bans.loader(banList),
      onEvent: (event) => {
        webhook.event(event);
        try {
          admin.record(event);
        } catch (err) {
          console.error('Başvuru kaydedilemedi:', err.message);
        }
      },
    });
    const state = keepState(gate, path.join(path.dirname(file), 'state.json'));
    createServer(getConfig, gate, createDiscord({ getConfig }), admin)
      .listen(port, host, () => console.log(`TekKapı · Engin — http://${host}:${port}`));
    for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { state.save(); process.exit(0); });
  }
}

module.exports = { createServer, keepState };
