'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createGate, normalizeSteam } = require('../gate');
const { createServer } = require('../index');
const { playerCode, command, loader: whitelist } = require('../whitelist');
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
