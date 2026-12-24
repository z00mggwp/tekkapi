// TekKapı · Engin — AGPL-3.0-or-later
'use strict';
const HOSTPORT = /^[A-Za-z0-9.-]{1,253}:\d{1,5}$/;
const CFX_JOIN = /^cfx\.re\/join\/[A-Za-z0-9]{4,12}$/;
const SAMP_NICK = /^[A-Za-z0-9_\[\]()$@.=]{3,24}$/;
const NEEDS_EXE = { redm: 'RedM.exe', samp: 'samp.exe' };

/** Sunucu adresi uzaktan geldiği için burada da doğrulanır. */
function buildLaunch(server, { nick = '', exePath = '' } = {}) {
  const { game, address } = server;
  const cfx = game === 'fivem' || game === 'redm';
  if (!(HOSTPORT.test(address) || (cfx && CFX_JOIN.test(address)))) throw new Error('Geçersiz sunucu adresi.');
  if (NEEDS_EXE[game] && !exePath.toLowerCase().endsWith('.exe')) throw new Error(`Önce ${NEEDS_EXE[game]} dosyasını seç.`);
  switch (game) {
    case 'fivem': return { url: `fivem://connect/${address}` };
    case 'redm': return { file: exePath, args: ['+connect', address] };
    case 'gmod': return { url: `steam://connect/${address}` };
    case 'mta': return { url: `mtasa://${address}` };
    case 'samp':
      if (!SAMP_NICK.test(nick)) throw new Error('Nick 3-24 karakter olmalı (harf, rakam, _ [ ] ( ) $ @ . =).');
      return { file: exePath, args: [address], sampNick: nick };
    default: throw new Error('Desteklenmeyen oyun.');
  }
}

/** Steam'in kayıt defterindeki ActiveUser (hesap no) → SteamID64. */
function steamIdFromReg(output) {
  const m = /ActiveUser\s+REG_DWORD\s+0x([0-9a-f]+)/i.exec(String(output));
  const account = m ? BigInt('0x' + m[1]) : 0n;
  return account ? (76561197960265728n + account).toString() : '';
}

const safeUrl = (value) => {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '';
  } catch {
    return '';
  }
};

module.exports = { buildLaunch, steamIdFromReg, safeUrl, NEEDS_EXE };
