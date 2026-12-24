// TekKapı · Engin — AGPL-3.0-or-later
'use strict';
const { app, BrowserWindow, ipcMain, shell, dialog, clipboard } = require('electron');
const { spawn, execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { createClient } = require('./lib/api');
const { newSecret, playerCode } = require('./lib/identity');
const { buildLaunch, steamIdFromReg, safeUrl, newer, NEEDS_EXE, PROCESSES } = require('./lib/launch');
const { say } = require('./lib/i18n');
const { SIGNATURE, intact } = require('./signature');

const brand = require('../brand.json');
const client = createClient(process.env.TEKKAPI_API || brand.apiUrl);
let config = null;
let online = false;
let discordName = '';
let win = null;
let counted = '';
let joinedAt = 0;

// Dil servisten gelir; servise ulaşılamazsa brand.json geçerlidir.
const lang = () => config?.lang || brand.lang || 'tr';
const word = (tr, en) => say(lang(), tr, en);

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
function readSettings() {
  try {
    return JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
  } catch {
    return {};
  }
}
function saveSettings(patch) {
  fs.writeFileSync(settingsFile(), JSON.stringify({ ...readSettings(), ...patch }, null, 2));
}

function secret() {
  let value = readSettings().secret;
  if (!playerCode(value)) {
    value = newSecret();
    saveSettings({ secret: value });
  }
  return value;
}

async function refresh() {
  try {
    config = await client.config();
    discordName = (await client.heartbeat()).discord || '';
    online = true;
  } catch {
    online = false;
  }
}

function run(file, args) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { windowsHide: true }, (err, stdout) => (err ? reject(err) : resolve(stdout)));
  });
}

async function steamId() {
  if (process.platform !== 'win32') return '';
  try {
    return steamIdFromReg(await run('reg', ['query', 'HKCU\\Software\\Valve\\Steam\\ActiveProcess', '/v', 'ActiveUser']));
  } catch {
    return '';
  }
}

const findServer = (id) => config?.servers.find((s) => s.id === id);

/** Bağlanma ekranının aşamaları: oyun süreci açıldı mı, eklenti oyuncuyu içeri aldı mı? */
async function progress(serverId) {
  const server = findServer(serverId);
  if (!server) return { running: false, state: 'none' };
  let running = false;
  if (process.platform === 'win32') {
    try {
      const list = await run('tasklist', ['/NH', '/FI', `IMAGENAME eq ${PROCESSES[server.game]}`]);
      running = /\.exe/i.test(list);
    } catch { /* tasklist yoksa aşama atlanır */ }
  }
  const { state } = await client.status(serverId).catch(() => ({ state: 'waiting' }));
  if (state === 'joined' && counted !== serverId) {
    counted = serverId;
    saveSettings({ connections: (readSettings().connections || 0) + 1 });
    joinedAt = Date.now();
  }
  return { running, state };
}

/** Giriş iznini geri alır; oyuncu onayladıysa oyunu da kapatır. */
async function cancel({ serverId, kill }) {
  const server = findServer(serverId);
  await client.cancel(serverId).catch(() => {});
  if (kill && server && process.platform === 'win32') {
    await run('taskkill', ['/F', '/IM', PROCESSES[server.game]]).catch(() => {});
  }
}

/** Oyunda geçirilen süreyi launcher açık olduğu sürece sayar. */
function addPlayTime() {
  if (!joinedAt) return;
  saveSettings({ playSeconds: (readSettings().playSeconds || 0) + Math.round((Date.now() - joinedAt) / 1000) });
  joinedAt = 0;
}

async function play({ serverId, nick }) {
  addPlayTime();
  counted = '';
  const server = config?.servers.find((s) => s.id === serverId);
  if (!server) throw new Error(word('Sunucu bulunamadı.', 'Server not found.'));
  const settings = readSettings();
  const plan = buildLaunch(server, { nick, exePath: settings.exe?.[server.game] || '', lang: lang() });
  if (plan.file && !fs.existsSync(plan.file)) throw new Error(word('Oyun dosyası bulunamadı, yeniden seç.', 'Game file not found, choose it again.'));
  if (nick) saveSettings({ nick });

  await client.play({ serverId, nick, steam: await steamId(), secret: secret() });

  if (plan.sampNick && process.platform === 'win32') {
    await run('reg', ['add', 'HKCU\\Software\\SAMP', '/v', 'PlayerName', '/t', 'REG_SZ', '/d', plan.sampNick, '/f']);
  }
  if (plan.url) return shell.openExternal(plan.url);
  return new Promise((resolve, reject) => {
    const child = spawn(plan.file, plan.args, { cwd: path.dirname(plan.file), detached: true, stdio: 'ignore' });
    child.once('error', () => reject(new Error(word('Oyun başlatılamadı (yönetici izni gerekebilir).', 'The game did not start (it may need admin rights).'))));
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}

function registerIpc() {
  ipcMain.handle('state', () => {
    const code = playerCode(secret());
    const { exe, nick, connections = 0, playSeconds = 0, hideConnect = false } = readSettings(); // gizli anahtar arayüze gönderilmez
    const latest = config?.launcher?.version;
    return {
      online, config, discordName, lang: lang(), brandName: brand.name, settings: { exe, nick, connections, playSeconds, hideConnect }, code,
      signature: SIGNATURE, needsExe: NEEDS_EXE, version: app.getVersion(),
      update: newer(latest, app.getVersion()) && safeUrl(config.launcher.url) ? { version: latest, url: config.launcher.url } : null,
    };
  });
  ipcMain.handle('set-hide-connect', (_, value) => saveSettings({ hideConnect: value === true }));
  ipcMain.handle('progress', (_, serverId) => progress(serverId));
  ipcMain.handle('cancel', (_, request) => cancel(request));
  ipcMain.handle('copy-address', (_, serverId) => clipboard.writeText(findServer(serverId)?.address || ''));
  ipcMain.handle('retry', () => refresh());
  ipcMain.handle('minimize', () => win.minimize());
  ipcMain.handle('close', () => win.close());
  ipcMain.handle('discord-login', async () => {
    const { url } = await client.discordStart();
    if (!String(url).startsWith('https://discord.com/oauth2/')) return;
    await shell.openExternal(url);
    // Tarayıcıda onaylanınca adı hemen görmek için kısa süre sık yokla.
    let tries = 0;
    const timer = setInterval(async () => {
      await refresh();
      if (discordName || ++tries > 60) clearInterval(timer);
    }, 3000);
  });
  ipcMain.handle('copy-code', () => clipboard.writeText(playerCode(secret())));
  ipcMain.handle('play', async (_, request) => {
    try {
      await play(request);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });
  ipcMain.handle('pick-exe', async (_, game) => {
    if (!NEEDS_EXE[game]) return;
    const result = await dialog.showOpenDialog(win, {
      title: NEEDS_EXE[game], properties: ['openFile'], filters: [{ name: NEEDS_EXE[game], extensions: ['exe'] }],
    });
    if (!result.canceled) saveSettings({ exe: { ...readSettings().exe, [game]: result.filePaths[0] } });
  });
  ipcMain.handle('open-link', (_, url) => {
    const safe = safeUrl(url);
    if (safe) return shell.openExternal(safe);
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1080, height: 640, minWidth: 1000, minHeight: 600,
    frame: false, backgroundColor: '#0e0707', title: brand.name,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { win?.restore(); win?.focus(); });
  app.whenReady().then(async () => {
    if (!intact()) {
      dialog.showErrorBox('TekKapı', word('İmza değiştirilmiş. Orijinal sürümü kullanın.', 'The signature was changed. Use the original build.'));
      return app.quit();
    }
    registerIpc();
    await refresh();
    createWindow();
    setInterval(refresh, 15000);
  });
  app.on('window-all-closed', () => app.quit());
  let saidBye = false;
  app.on('will-quit', (event) => {
    addPlayTime();
    if (saidBye) return;
    saidBye = true;
    event.preventDefault(); // servise haber ver, en çok 1,5 saniye bekle
    Promise.race([client.bye(), new Promise((r) => setTimeout(r, 1500))]).catch(() => {}).finally(() => app.quit());
  });
}
