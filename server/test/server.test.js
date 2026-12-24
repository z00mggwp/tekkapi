'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createGate, normalizeSteam } = require('../gate');
const { createServer, keepState } = require('../index');
const { playerCode, command, loader: whitelist } = require('../whitelist');
const bans = require('../bans');
const { createLog } = require('../webhook');
const { createDiscord } = require('../discord');
const { createAdmin } = require('../admin');
const settings = require('../settings');
const { validate, publicConfig, loader, init } = require('../config');

const example = require('../config.example.json');
const open = { ...example, servers: example.servers.map((s) => ({ ...s, whitelist: false })) };
const config = () => validate({ ...open, serverKey: 'k'.repeat(32) });
const IP = '203.0.113.7';

function setup() {
  let time = 1000;
  const gate = createGate({ getConfig: config, now: () => time });
  return { gate, advance: (sec) => { time += sec * 1000; } };
}

test('launcher açmadan giriş reddedilir', () => {
  const { gate } = setup();
  assert.equal(gate.check('fivem-ana', { ip: IP }).allow, false);
});

test('sadece launcher açık olması yetmez, Oyna gerekir ve izin tek kullanımlıktır', () => {
  const { gate } = setup();
  const token = gate.createSession(IP);
  assert.equal(gate.check('fivem-ana', { ip: IP }).allow, false);
  assert.ok(gate.play(token, IP, { serverId: 'fivem-ana' }).ok);
  assert.equal(gate.check('fivem-ana', { ip: '198.51.100.1' }).allow, false);
  assert.equal(gate.check('redm-bati', { ip: IP }).allow, false);
  assert.equal(gate.check('fivem-ana', { ip: IP + ':50000' }).allow, true);
  assert.equal(gate.check('fivem-ana', { ip: IP }).allow, false);
});

test('izin süresi dolar, launcher kapanınca oyuncu düşer', () => {
  const { gate, advance } = setup();
  const token = gate.createSession(IP);
  gate.play(token, IP, { serverId: 'gmod-darkrp' });
  assert.equal(gate.check('gmod-darkrp', { ip: IP }).allow, true);
  for (let i = 0; i < 10; i++) { advance(30); assert.ok(gate.heartbeat(token, IP)); }
  assert.equal(gate.stillAlive('gmod-darkrp', { ip: IP }), true);
  advance(61);
  assert.equal(gate.stillAlive('gmod-darkrp', { ip: IP }), false);
  assert.equal(gate.heartbeat(token, IP), false);

  const t2 = gate.createSession(IP);
  gate.play(t2, IP, { serverId: 'gmod-darkrp' });
  for (let i = 0; i < 11; i++) { advance(30); gate.heartbeat(t2, IP); }
  assert.equal(gate.check('gmod-darkrp', { ip: IP }).allow, false);
});

test('SA-MP nick eşleşmeli, SteamID uyuşmazlığı reddedilir', () => {
  const { gate } = setup();
  const token = gate.createSession(IP);
  gate.play(token, IP, { serverId: 'samp-rp', nick: 'Ali_Veli' });
  assert.equal(gate.check('samp-rp', { ip: IP, nick: 'Baska_Biri' }).allow, false);
  assert.equal(gate.check('samp-rp', { ip: IP, nick: 'Ali_Veli' }).allow, true);

  const steam = '76561197960265729';
  assert.equal(normalizeSteam('steam:' + BigInt(steam).toString(16)), steam);
  gate.play(token, IP, { serverId: 'gmod-darkrp', steam });
  assert.equal(gate.check('gmod-darkrp', { ip: IP, steam: '76561197960265730' }).allow, false);
  assert.equal(gate.check('gmod-darkrp', { ip: IP, steam }).allow, true);
});

test('başka IP token kullanamaz, IP başına oturum sınırı var', () => {
  const { gate } = setup();
  const token = gate.createSession(IP);
  assert.equal(gate.play(token, '198.51.100.1', { serverId: 'fivem-ana' }).ok, false);
  for (let i = 1; i < 8; i++) assert.ok(gate.createSession(IP));
  assert.equal(gate.createSession(IP), null);
});

test('ayar doğrulama ve gizli anahtar sızmaması', () => {
  assert.throws(() => validate({ ...example }), /serverKey/);
  const bad = { ...config(), servers: [{ id: 'x', game: 'samp', address: '1.2.3.4:7777 -evil' }] };
  assert.throws(() => validate(bad), /adres/);
  assert.ok(!JSON.stringify(publicConfig(config())).includes('k'.repeat(32)));
});

test('init rastgele anahtar üretir; bozuk düzenleme eski ayarı korur', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tk-')), 'config.json');
  assert.equal(init(file), true);
  assert.equal(init(file), false);
  const get = loader(file, { log() {}, error() {} });
  assert.equal(get().serverKey.length, 48);
  fs.writeFileSync(file, '{bozuk');
  fs.utimesSync(file, new Date(), new Date(Date.now() + 5000));
  assert.deepEqual(get().servers.map((s) => s.game), ['fivem']);
});

test('HTTP: tam akış', async (t) => {
  const server = createServer(config);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (url, body) => fetch(base + url, { method: 'POST', body: new URLSearchParams(body) });
  const check = () => post('/v1/check', { key: 'k'.repeat(32), serverId: 'mta-rp', ip: '127.0.0.1' }).then((r) => r.text());

  assert.equal((await post('/v1/check', { key: 'yanlis', serverId: 'mta-rp' })).status, 403);
  assert.match(await check(), /^DENY\|/);
  const { token } = await (await post('/v1/session', {})).json();
  assert.equal((await post('/v1/play', { token, serverId: 'mta-rp' })).status, 200);
  assert.equal(await check(), 'ALLOW');
  assert.equal((await post('/v1/session', { x: 'y'.repeat(9000) }).catch(() => ({ status: 0 }))).status === 200, false);
  assert.equal((await fetch(base + '/v1/config')).status, 200);
});

test('whitelist: listede olmayan izin alamaz, çıkarılan oyuncu düşer', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tk-')), 'whitelist.json');
  const secret = 'a'.repeat(64);
  const code = playerCode(secret);
  const locked = () => validate({ ...example, serverKey: 'k'.repeat(32) });
  const gate = createGate({ getConfig: locked, isListed: whitelist(file) });
  const token = gate.createSession(IP);
  const press = (serverId, s = secret) => gate.play(token, IP, { serverId, secret: s });
  let tick = 1;
  const run = (...args) => {
    command(file, args);
    fs.utimesSync(file, new Date(), new Date(Date.now() + 5000 * tick++));
  };

  assert.deepEqual(press('fivem-ana'), { ok: false, reason: 'whitelist', code });
  run('add', code.toLowerCase(), 'Ali', 'fivem-ana');
  assert.ok(press('fivem-ana').ok);
  assert.equal(press('redm-bati').ok, false);
  assert.equal(press('fivem-ana', code).ok, false, 'kodu bilmek yetmez, gizli anahtar gerekir');
  assert.ok(press('fivem-ana').ok);
  assert.equal(gate.check('fivem-ana', { ip: IP }).allow, true);
  assert.equal(gate.stillAlive('fivem-ana', { ip: IP }), true);
  run('remove', code);
  assert.equal(gate.stillAlive('fivem-ana', { ip: IP }), false);
});

test('init tek sunuculu kurulum yazar', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tk-')), 'config.json');
  init(file, ['samp', '1.2.3.4:7777', 'Los Santos RP']);
  const c = validate(JSON.parse(fs.readFileSync(file, 'utf8')));
  assert.deepEqual(c.servers.map((s) => [s.id, s.game, s.address, s.name]), [['sunucu', 'samp', '1.2.3.4:7777', 'Los Santos RP']]);
  assert.equal(c.brand.name, 'Los Santos RP');
  assert.throws(() => init(file + '2', ['csgo']), /Geçersiz oyun/);
});

test('oyuncu sayısı, bağlanma durumu, iptal ve kapalı sunucu', () => {
  let time = 1000;
  let current = config();
  const gate = createGate({ getConfig: () => current, now: () => time });
  const token = gate.createSession(IP);
  const press = () => gate.play(token, IP, { serverId: 'fivem-ana' });
  press();
  assert.equal(gate.status(token, IP, 'fivem-ana'), 'waiting');
  gate.cancel(token, IP, 'fivem-ana');
  assert.equal(gate.check('fivem-ana', { ip: IP }).allow, false);
  press();
  gate.check('fivem-ana', { ip: IP });
  assert.equal(gate.status(token, IP, 'fivem-ana'), 'joined');
  assert.equal(gate.playing('fivem-ana'), 1);
  time += 50000;
  gate.heartbeat(token, IP);
  time += 50000;
  gate.heartbeat(token, IP);
  assert.equal(gate.playing('fivem-ana'), 0, 'eklenti sormayı bıraktıysa sayılmaz');
  current = validate({ ...current, servers: current.servers.map((s) => ({ ...s, status: 'maintenance' })) });
  assert.equal(press().reason, 'closed');
});

test('ban: kod, IP ve süre; oyundaki banlı oyuncu düşer', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tk-')), 'bans.json');
  let time = Date.parse('2026-12-24T00:00:00Z');
  const events = [];
  const gate = createGate({
    getConfig: config, now: () => time, findBan: bans.loader(file, console, () => time), onEvent: (e) => events.push(e),
  });
  const secret = 'b'.repeat(64);
  const token = gate.createSession(IP);
  const press = () => gate.play(token, IP, { serverId: 'fivem-ana', secret });
  let tick = 1;
  const run = (...args) => {
    bans.command(file, args, time);
    fs.utimesSync(file, new Date(), new Date(Date.now() + 5000 * tick++));
  };

  assert.ok(press().ok);
  gate.check('fivem-ana', { ip: IP });
  run('add', playerCode(secret), 'hile', '1');
  assert.equal(gate.stillAlive('fivem-ana', { ip: IP }), false);
  assert.deepEqual(press(), { ok: false, reason: 'banned', message: 'Banlandın: hile' });
  run('remove', playerCode(secret));
  run('add', IP, 'troll');
  assert.equal(press().reason, 'banned');
  assert.match(gate.check('fivem-ana', { ip: IP }).reason, /troll/);
  run('remove', IP);
  run('add', playerCode(secret), 'hile', '1');
  time += 2 * 86400000;
  const fresh = gate.createSession(IP);
  assert.ok(gate.play(fresh, IP, { serverId: 'fivem-ana', secret }).ok, 'süreli ban biter');
  assert.deepEqual(events.map((e) => e.type), ['join', 'banned', 'banned']);
  assert.match(bans.command(file, ['add', 'abc'], time), /Kullanım/);
});

test('Discord log: IP yazmaz, etiket atmaz, yalnızca Discord adresine gider', async () => {
  const sent = [];
  let url = 'https://discord.com/api/webhooks/1/abc';
  const hook = createLog({
    getConfig: () => ({ discordWebhook: url }), delay: 10000,
    send: async (u, o) => { sent.push(JSON.parse(o.body)); return { ok: true }; },
  });
  hook.event({ type: 'join', server: 'Ana', code: 'AAAA-BBBB-CCCC', nick: '@everyone `x`' });
  await hook.flush();
  assert.equal(sent[0].content, '🟢 girdi | Ana | everyone  x · AAAA-BBBB-CCCC');
  assert.deepEqual(sent[0].allowed_mentions, { parse: [] });
  url = 'https://kotu.example/api/webhooks/1/abc';
  hook.event({ type: 'join', server: 'Ana' });
  await hook.flush();
  assert.equal(sent.length, 1);
});

test('Discord ile giriş: rol whitelist sayılır, state tek kullanımlık, başka IP kimlik bağlayamaz', async (t) => {
  const locked = () => validate({
    ...example, serverKey: 'k'.repeat(32),
    discord: { clientId: '1', clientSecret: 's', guildId: '2', roleIds: ['wl'], redirectUri: 'https://x/v1/discord/callback' },
  });
  let roles = ['wl'];
  const fake = async (url) => ({
    ok: true,
    json: async () => (url.endsWith('/token')
      ? { access_token: 'a' }
      : { user: { id: '123456789012345678', username: 'ali' }, roles }),
  });
  const gate = createGate({ getConfig: locked });
  const discord = createDiscord({ getConfig: locked, send: fake });
  const server = createServer(locked, gate, discord);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (url, body) => fetch(base + url, { method: 'POST', body: new URLSearchParams(body) });
  const { token } = await (await post('/v1/session', {})).json();
  const play = () => post('/v1/play', { token, serverId: 'fivem-ana' });

  assert.equal((await play()).status, 403);
  const { url } = await (await post('/v1/discord/start', { token })).json();
  assert.match(url, /^https:\/\/discord\.com\/oauth2\/authorize\?/);
  const callback = `/v1/discord/callback?code=c&state=${new URL(url).searchParams.get('state')}`;
  assert.equal((await fetch(base + callback)).status, 200);
  assert.equal((await fetch(base + callback)).status, 400);
  assert.equal((await (await post('/v1/heartbeat', { token })).json()).discord, 'ali');
  assert.equal((await play()).status, 200);
  assert.equal(gate.setIdentity(token, '198.51.100.9', { id: '1', role: true }), false);

  roles = [];
  gate.identity(token, '127.0.0.1').checked = 0;
  assert.equal((await play()).status, 403, 'rol alınınca giremez');
});

test('yönetim paneli: anahtar, başvuru onayı, ban ve kapanan launcher', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tk-'));
  const files = Object.fromEntries(['whitelist', 'bans', 'requests'].map((n) => [n, path.join(dir, `${n}.json`)]));
  const adminKey = 'y'.repeat(32);
  let current = validate({ ...example, serverKey: 'k'.repeat(32), adminKey });
  const getConfig = () => current;
  const admin = createAdmin({ getConfig, files });
  const gate = createGate({ getConfig, isListed: whitelist(files.whitelist), findBan: bans.loader(files.bans), onEvent: admin.record });
  const server = createServer(getConfig, gate, createDiscord({ getConfig }), admin);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (url, body) => fetch(base + url, { method: 'POST', body: new URLSearchParams(body) });
  const manage = (name, body, key = adminKey) => fetch(`${base}/admin/api/${name}`, {
    method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${key}` }, body: body && new URLSearchParams(body),
  });

  const secret = 'c'.repeat(64);
  const { token } = await (await post('/v1/session', {})).json();
  const play = () => post('/v1/play', { token, serverId: 'fivem-ana', secret, nick: 'Ali' });
  assert.equal((await play()).status, 403);

  const state = await (await manage('state')).json();
  assert.deepEqual(state.requests.map((r) => [r.nick, r.code]), [['Ali', playerCode(secret)]]);
  assert.equal((await manage('whitelist/add', { code: 'bozuk' })).status, 400);
  assert.equal((await manage('whitelist/add', { code: playerCode(secret), name: 'Ali' })).status, 200);
  assert.equal((await (await manage('state')).json()).requests.length, 0);
  assert.equal((await play()).status, 200);
  gate.check('fivem-ana', { ip: '127.0.0.1' });
  assert.equal((await (await manage('state')).json()).online[0].nick, 'Ali');

  assert.equal((await post('/v1/bye', { token })).status, 200);
  assert.equal(gate.stillAlive('fivem-ana', { ip: '127.0.0.1' }), false);

  const page = await fetch(`${base}/admin`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal((await fetch(`${base}/admin/..%2fconfig.js`)).status, 401);
  for (let i = 0; i < 9; i++) assert.equal((await manage('state', null, 'yanlis')).status, 401);
  assert.equal((await manage('state')).status, 429, 'deneme sınırı');
  current = { ...current, adminKey: '' };
  assert.equal((await fetch(`${base}/admin`)).status, 404, 'anahtar yoksa panel kapalı');
});

test('panelden ayar düzenleme sırlara dokunmaz, bozuk ayarı yazmaz; başvuru listesi spamlenemez', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tk-'));
  const file = path.join(dir, 'config.json');
  init(file, ['fivem']);
  const before = JSON.parse(fs.readFileSync(file, 'utf8'));
  const view = settings.view(before);
  assert.ok(!JSON.stringify(view).includes(before.serverKey) && !JSON.stringify(view).includes(before.adminKey));
  view.brand.name = 'Yeni Ad';
  view.servers[0].address = '5.6.7.8:30120';
  settings.apply(file, { ...view, serverKey: 'x', adminKey: 'x', discordWebhook: 'https://kotu.example' });
  const after = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(after.brand.name, 'Yeni Ad');
  assert.equal(after.servers[0].address, '5.6.7.8:30120');
  assert.equal(after.news[0].new, true);
  assert.deepEqual([after.serverKey, after.adminKey, after.discordWebhook], [before.serverKey, before.adminKey, '']);
  view.servers[0].address = 'bozuk adres';
  assert.throws(() => settings.apply(file, view), /adres/);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).servers[0].address, '5.6.7.8:30120');

  const files = { requests: path.join(dir, 'r.json') };
  const admin = createAdmin({ getConfig: config, files });
  const ask = (i, ip) => admin.record({ type: 'denied', reason: 'whitelist', code: `C${i}`, ip, serverId: 'a' });
  for (let i = 0; i < 20; i++) ask(i, '1.1.1.1');
  ask(99, '2.2.2.2');
  assert.deepEqual(JSON.parse(fs.readFileSync(files.requests, 'utf8')).map((r) => r.code), ['C99', 'C2', 'C1', 'C0']);
});

test('yeniden başlatma: oyuncu düşmez, durum dosyasında token yok', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tk-')), 'state.json');
  const first = createGate({ getConfig: config });
  const token = first.createSession(IP);
  first.play(token, IP, { serverId: 'fivem-ana' });
  first.check('fivem-ana', { ip: IP });
  const state = keepState(first, file);
  state.save();
  state.stop();
  assert.ok(!fs.readFileSync(file, 'utf8').includes(token));

  const second = createGate({ getConfig: config });
  keepState(second, file).stop();
  assert.equal(second.stillAlive('fivem-ana', { ip: IP }), true);
  assert.equal(second.heartbeat(token, IP), true);

  fs.utimesSync(file, new Date(), new Date(Date.now() - 3600000));
  const third = createGate({ getConfig: config });
  keepState(third, file).stop();
  assert.equal(third.heartbeat(token, IP), false, 'eski durum yüklenmez');
});

test('komut satırı, TEKKAPI_CONFIG başka klasördeyse de servisin okuduğu dosyaya yazar', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tk-'));
  const env = { ...process.env, TEKKAPI_CONFIG: path.join(dir, 'config.json') };
  delete env.TEKKAPI_WHITELIST;
  delete env.TEKKAPI_BANS;
  const cli = (script, ...args) => execFileSync(process.execPath, [path.join(__dirname, '..', script), ...args], { env });
  cli('whitelist.js', 'add', 'AAAA-BBBB-CCCC', 'Ali');
  cli('bans.js', 'add', '203.0.113.5', 'x');
  assert.deepEqual(fs.readdirSync(dir).sort(), ['bans.json', 'whitelist.json']);
});

test('lang "en": oyuncu ve yönetici mesajları İngilizce gelir', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tk-')), 'config.json');
  init(file, ['en', 'gmod', '198.51.100.9:27015', 'My City']);
  const c = validate(JSON.parse(fs.readFileSync(file, 'utf8')));
  assert.equal(publicConfig(c).lang, 'en');
  assert.equal(c.servers[0].name, 'My City');
  assert.equal(publicConfig(config()).lang, 'tr');
  const gate = createGate({ getConfig: () => c });
  assert.equal(gate.check('sunucu', { ip: IP }).reason, 'You can only join this server through its launcher.');
  const list = path.join(path.dirname(file), 'bans.json');
  assert.equal(bans.command(list, ['add', IP, 'cheating'], Date.now(), 'en'), `Banned: ${IP} (permanent)`);
  assert.equal(gate.check('sunucu', { ip: IP }).allow, false);
  assert.match(command(path.join(path.dirname(file), 'w.json'), ['add', 'x'], 'en'), /^Usage:/);
});

test('İngilizce örnek ayar, Türkçe örnekle aynı alanlara sahiptir', () => {
  const en = require('../config.example.en.json');
  assert.deepEqual(Object.keys(en).filter((k) => k !== 'lang'), Object.keys(example));
  assert.deepEqual(en.servers.map((s) => s.game), example.servers.map((s) => s.game));
});
