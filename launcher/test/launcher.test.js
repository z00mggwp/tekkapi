'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildLaunch, steamIdFromReg, safeUrl, newer } = require('../src/lib/launch');
const { createClient } = require('../src/lib/api');
const { SIGNATURE, intact } = require('../src/signature');
const { newSecret, playerCode } = require('../src/lib/identity');

test('her oyun için başlatma komutu', () => {
  const address = '1.2.3.4:30120';
  assert.equal(buildLaunch({ game: 'fivem', address }).url, `fivem://connect/${address}`);
  assert.equal(buildLaunch({ game: 'gmod', address }).url, `steam://connect/${address}`);
  assert.equal(buildLaunch({ game: 'mta', address }).url, `mtasa://${address}`);
  assert.deepEqual(buildLaunch({ game: 'redm', address }, { exePath: 'C:\\R\\RedM.exe' }).args, ['+connect', address]);
  const samp = buildLaunch({ game: 'samp', address }, { exePath: 'C:\\S\\samp.exe', nick: 'Ali_Veli' });
  assert.deepEqual([samp.args, samp.sampNick], [[address], 'Ali_Veli']);
});

test('kötü adres ve nick reddedilir', () => {
  assert.throws(() => buildLaunch({ game: 'fivem', address: '1.2.3.4:1/+exec x' }), /adres/);
  assert.throws(() => buildLaunch({ game: 'samp', address: '1.2.3.4:7777' }, { exePath: 'a.exe', nick: 'a b' }), /Nick/);
  assert.throws(() => buildLaunch({ game: 'redm', address: '1.2.3.4:1' }, { exePath: 'a.bat' }), /RedM/);
  assert.equal(safeUrl('file:///etc/passwd'), '');
  assert.equal(safeUrl('javascript:alert(1)'), '');
});

test('SteamID64 kayıt defterinden okunur', () => {
  assert.equal(steamIdFromReg('    ActiveUser    REG_DWORD    0x1\r\n'), '76561197960265729');
  assert.equal(steamIdFromReg('    ActiveUser    REG_DWORD    0x0'), '');
});

test('oturum süresi dolunca yenilenir', async () => {
  let sessions = 0;
  const client = createClient('http://x', async (_, path, body) => {
    if (path === '/v1/session') return { token: `t${++sessions}` };
    if (body.token === 't1') throw Object.assign(new Error('session'), { status: 401 });
    return { ok: true };
  });
  assert.deepEqual(await client.heartbeat(), { ok: true });
  assert.equal(sessions, 2);
});

test('imza değiştirilirse fark edilir', () => {
  assert.ok(intact());
  assert.equal(intact({ ...SIGNATURE, owner: 'Baskasi' }), false);
});

test('oyuncu kodu servisle aynı hesaplanır', () => {
  const secret = newSecret();
  assert.match(playerCode(secret), /^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
  assert.equal(playerCode(secret), require('../../server/whitelist').playerCode(secret));
});

test('sürüm karşılaştırma', () => {
  assert.ok(newer('1.10.0', '1.9.2'));
  assert.equal(newer('0.3.0', '0.3.0'), false);
  assert.equal(newer('', '0.3.0'), false);
});
