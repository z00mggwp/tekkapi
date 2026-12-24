// Uçtan uca test: gerçek open.mp (SA-MP) sunucusu + TekKapı servisi + eklenti.
// Linux'ta: sudo dpkg --add-architecture i386 && sudo apt-get update &&
//           sudo apt-get install libc6:i386 libstdc++6:i386 libatomic1:i386
//           node test/openmp/run.js
'use strict';
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const VERSION = 'v1.6.7.3218';
const SHA256 = '0f7bfe70bb68ea780fe24a910b69412046e53d10feb65a9d4a9de8ff1f7f1329';
const ARCHIVE = `https://github.com/openmultiplayer/open.mp/releases/download/${VERSION}/open.mp-linux-x86.tar.gz`;
const KEY = 'e'.repeat(32);
const API = 'http://127.0.0.1:8787';

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'tekkapi-omp-'));
const server = path.join(work, 'Server');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const post = (url, body) => fetch(API + url, { method: 'POST', body: new URLSearchParams(body) });
const children = [];
let log = '';

async function waitFor(pattern, seconds) {
  for (let i = 0; i < seconds * 10; i++) {
    if (pattern.test(log)) return;
    await sleep(100);
  }
  throw new Error(`${seconds} sn içinde görülmedi: ${pattern}\n${log}`);
}

function start(command, args, options) {
  const child = spawn(command, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  children.push(child);
  return child;
}

function compile(source) {
  const qawno = path.join(server, 'qawno');
  execFileSync(path.join(qawno, 'pawncc'), [source, `-i${path.join(qawno, 'include')}`, '-;+', '-(+', `-o${source.replace(/pwn$/, 'amx')}`],
    { env: { ...process.env, LD_LIBRARY_PATH: qawno }, stdio: 'pipe' });
}

/** Eklentinin deneme kopyası: NPC'ler oyuncu gibi denetlenir, yoklama 5 saniyede bir. */
function prepare() {
  let plugin = fs.readFileSync(path.join(ROOT, 'plugins', 'samp', 'tekkapi.pwn'), 'utf8');
  for (const [from, to] of [
    ['if (IsPlayerNPC(playerid)) return 1;', ''],
    ['!IsPlayerNPC(i) && ', ''],
    ['config.json-icindeki-serverKey', KEY],
    ['"GateHeartbeat", 30000', '"GateHeartbeat", 5000'],
  ]) {
    assert.ok(plugin.includes(from), `eklentide beklenen satır yok: ${from}`);
    plugin = plugin.replace(from, to);
  }
  fs.writeFileSync(path.join(server, 'filterscripts', 'tekkapi.pwn'), plugin);
  fs.writeFileSync(path.join(server, 'gamemodes', 'tktest.pwn'), `#include <open.mp>
#include <omp_npc>
forward Join(n);
main() {}
public OnGameModeInit() { SetTimerEx("Join", 2000, false, "i", 0); SetTimerEx("Join", 7000, false, "i", 1); return 1; }
public Join(n) { new id = NPC_Create(n ? "Izinli_Oyuncu" : "Izinsiz_Oyuncu"); NPC_Spawn(id); return 1; }
`);
  compile(path.join(server, 'filterscripts', 'tekkapi.pwn'));
  compile(path.join(server, 'gamemodes', 'tktest.pwn'));

  const file = path.join(server, 'config.json');
  const config = JSON.parse(fs.readFileSync(file, 'utf8'));
  config.pawn.main_scripts = ['tktest 1'];
  config.pawn.side_scripts = ['filterscripts/tekkapi'];
  config.network.bind = '127.0.0.1';
  Object.assign(config, { announce: false, enable_query: false, max_bots: 10 });
  fs.writeFileSync(file, JSON.stringify(config, null, 1));

  const example = require(path.join(ROOT, 'server', 'config.example.json'));
  fs.writeFileSync(path.join(work, 'tekkapi.json'), JSON.stringify({
    ...example, serverKey: KEY, adminKey: '', sessionTimeoutSec: 60,
    servers: [{ id: 'sunucu', game: 'samp', name: 'Test', address: '127.0.0.1:7777' }],
  }));
}

async function main() {
  const res = await fetch(ARCHIVE);
  assert.ok(res.ok, `open.mp indirilemedi: ${res.status}`);
  const data = Buffer.from(await res.arrayBuffer());
  assert.equal(crypto.createHash('sha256').update(data).digest('hex'), SHA256, 'arşiv özeti tutmuyor');
  fs.writeFileSync(path.join(work, 'omp.tar.gz'), data);
  execFileSync('tar', ['xzf', 'omp.tar.gz'], { cwd: work });
  prepare();

  start('node', [path.join(ROOT, 'server', 'index.js')], { env: { ...process.env, TEKKAPI_CONFIG: path.join(work, 'tekkapi.json') } });
  await waitFor(/TekKapı · Engin/, 10);
  fs.chmodSync(path.join(server, 'omp-server'), 0o755);
  start('./omp-server', [], { cwd: server });

  // 1) Launcher'sız oyuncu atılır.
  await waitFor(/\[npc:part\] Izinsiz_Oyuncu has left/, 20);
  console.log('✓ launcher olmadan giren atıldı');

  // 2) Launcher'da Oyna'ya basan girer ve kalır.
  const { token } = await (await post('/v1/session', {})).json();
  assert.equal((await post('/v1/play', { token, serverId: 'sunucu', nick: 'Izinli_Oyuncu' })).status, 200);
  await waitFor(/\[connection\] incoming[^]*\[connection\] incoming/, 20);
  await sleep(14000);
  assert.ok(!/Izinli_Oyuncu has left/.test(log), 'izinli oyuncu atılmamalı');
  console.log('✓ launcher ile giren sunucuda kaldı');

  // 3) Launcher kapanınca düşer (iki yoklama).
  assert.equal((await post('/v1/bye', { token })).status, 200);
  await waitFor(/\[npc:part\] Izinli_Oyuncu has left/, 20);
  console.log('✓ launcher kapanınca atıldı');
}

main()
  .catch((err) => { console.error(err.message); process.exitCode = 1; })
  .finally(() => {
    children.forEach((c) => c.kill('SIGKILL'));
    fs.rmSync(work, { recursive: true, force: true });
  });
