// TekKapı · Engin — AGPL-3.0-or-later
'use strict';
const { app, BrowserWindow, ipcMain, shell, dialog, clipboard } = require('electron');
const { spawn, execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { createClient } = require('./lib/api');
const { newSecret, playerCode } = require('./lib/identity');
const { buildLaunch, steamIdFromReg, safeUrl, NEEDS_EXE } = require('./lib/launch');
const { SIGNATURE, intact } = require('./signature');

const brand = require('../brand.json');
const client = createClient(process.env.TEKKAPI_API || brand.apiUrl);
let config = null;
let online = false;
let win = null;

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
    await client.heartbeat();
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

async function play({ serverId, nick }) {
  const server = config?.servers.find((s) => s.id === serverId);
  if (!server) throw new Error('Sunucu bulunamadı.');
  const settings = readSettings();
  const plan = buildLaunch(server, { nick, exePath: settings.exe?.[server.game] || '' });
  if (plan.file && !fs.existsSync(plan.file)) throw new Error('Oyun dosyası bulunamadı, yeniden seç.');
  if (nick) saveSettings({ nick });

  await client.play({ serverId, nick, steam: await steamId(), secret: secret() });

  if (plan.sampNick && process.platform === 'win32') {
    await run('reg', ['add', 'HKCU\\Software\\SAMP', '/v', 'PlayerName', '/t', 'REG_SZ', '/d', plan.sampNick, '/f']);
  }
  if (plan.url) return shell.openExternal(plan.url);
  await new Promise((resolve, reject) => {
    const child = spawn(plan.file, plan.args, { cwd: path.dirname(plan.file), detached: true, stdio: 'ignore' });
    child.once('error', () => reject(new Error('Oyun başlatılamadı (yönetici izni gerekebilir).')));
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}

function registerIpc() {
  ipcMain.handle('state', () => {
    const code = playerCode(secret());
    const { exe, nick } = readSettings(); // gizli anahtar arayüze gönderilmez
    return { online, config, brandName: brand.name, settings: { exe, nick }, code, signature: SIGNATURE, needsExe: NEEDS_EXE };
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
    width: 1060, height: 660, minWidth: 860, minHeight: 560,
    backgroundColor: '#101114', autoHideMenuBar: true, title: brand.name,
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
      dialog.showErrorBox('TekKapı', 'İmza değiştirilmiş. Orijinal sürümü kullanın.');
      return app.quit();
    }
    registerIpc();
    await refresh();
    createWindow();
    setInterval(refresh, 15000);
  });
  app.on('window-all-closed', () => app.quit());
}
