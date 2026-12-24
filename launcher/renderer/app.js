// TekKapı · Engin — AGPL-3.0-or-later
'use strict';
const $ = (id) => document.getElementById(id);
const api = window.tekkapi;
const GAME_NAMES = { fivem: 'FiveM', redm: 'RedM', gmod: "Garry's Mod", mta: 'MTA:SA', samp: 'SA-MP' };
const CLOSED = { soon: ['YAKINDA', 'SOON'], maintenance: ['BAKIMDA', 'MAINTENANCE'] };
let state = null;
const word = (tr, en) => (state?.lang === 'en' ? en : tr);
const closed = (status) => CLOSED[status] && word(...CLOSED[status]);
const locale = () => word('tr', 'en');
let selected = '';
let painted = '';
let connecting = null;
let updateDismissed = false;

function el(tag, text = '', attrs = {}) {
  const node = document.createElement(tag);
  node.textContent = text;
  Object.assign(node, attrs);
  return node;
}

const isUrl = (url) => /^https?:\/\//.test(url || '');
const current = () => state.config?.servers.find((s) => s.id === selected);
const duration = (s) => {
  const minutes = `${Math.floor((s % 3600) / 60)} ${word('dk', 'min')}`;
  return s >= 3600 ? `${Math.floor(s / 3600)} ${word('sa', 'h')} ${minutes}` : minutes;
};

/** Sayfadaki sabit yazılar: İngilizce karşılığı data-en özelliklerinde durur. */
function translate() {
  if (document.documentElement.lang === state.lang) return;
  document.documentElement.lang = state.lang;
  const swap = (selector, name, prop) => {
    for (const n of document.querySelectorAll(`[${name}]`)) {
      n.dataset[`${prop}Tr`] ??= n[prop];
      n[prop] = state.lang === 'en' ? n.getAttribute(name) : n.dataset[`${prop}Tr`];
    }
  };
  swap('[data-en]', 'data-en', 'textContent');
  swap('[data-en-placeholder]', 'data-en-placeholder', 'placeholder');
  swap('[data-en-title]', 'data-en-title', 'title');
}

function drawSignature(sig) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', sig.viewBox);
  svg.setAttribute('aria-label', sig.owner);
  const add = (d, attrs) => {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    for (const [k, v] of Object.entries(attrs)) p.setAttribute(k, v);
    svg.append(p);
  };
  add(sig.name, { fill: '#f0e8e8' });
  add(sig.flourish, { fill: 'none', stroke: '#f0e8e8', 'stroke-width': '22', 'stroke-linecap': 'round' });
  $('signature').replaceChildren(svg);
}

function source(node, url) {
  node.hidden = !isUrl(url);
  if (!node.hidden && node.getAttribute('src') !== url) node.src = url;
}

function avatar(member) {
  return isUrl(member.avatar)
    ? el('img', '', { className: 'avatar', src: member.avatar, alt: '' })
    : el('span', (member.name || '?')[0].toLocaleUpperCase(locale()), { className: 'avatar' });
}

function showMember(member) {
  source($('member-avatar'), member.avatar);
  $('member-name').textContent = member.name || '';
  $('member-role').textContent = member.role || '';
  $('member').hidden = false;
}

function paint() {
  translate();
  const config = { brand: {}, servers: [], news: [], links: [], staff: [], ...state.config };
  const brand = config.brand;
  const name = brand.name || state.brandName;
  $('name').textContent = name;
  $('subtitle').textContent = brand.subtitle || '';
  document.title = name;
  $('tagline').textContent = brand.tagline || '';
  $('initial').textContent = $('connect-initial').textContent = name[0].toLocaleUpperCase(locale());
  if (/^#[0-9a-f]{6}$/i.test(brand.accent || '')) document.documentElement.style.setProperty('--accent', brand.accent);
  source($('logo'), brand.logo);
  $('initial').hidden = !$('logo').hidden;
  source($('background'), brand.background);

  if (!config.servers.some((s) => s.id === selected)) selected = config.servers[0]?.id || '';
  const server = current();
  // Tek sunucuda liste yerine yalnızca o sunucu gösterilir.
  const solo = config.servers.length === 1;
  $('solo').hidden = !solo;
  $('servers').hidden = $('servers-title').hidden = solo;
  if (solo) {
    $('solo-name').textContent = server.name;
    $('solo-game').textContent = GAME_NAMES[server.game] || server.game;
    $('solo-text').textContent = server.description || '';
  }
  $('no-connect').checked = state.settings.hideConnect;
  $('servers').replaceChildren(...config.servers.map((s) => {
    const button = el('button', '', { className: `${s.id === selected ? 'active' : ''} ${s.status ? 'closed' : ''}` });
    const count = closed(s.status) || `${s.players}${s.maxPlayers ? ` / ${s.maxPlayers}` : ''} ${word('oyuncu', 'players')}`;
    button.append(el('b', s.name), el('small', GAME_NAMES[s.game] || s.game, { lang: 'en' }), el('small', ` · ${count}`));
    button.onclick = () => { selected = s.id; $('message').textContent = ''; paint(); };
    return button;
  }));

  const count = server ? `${server.players}${server.maxPlayers ? ` / ${server.maxPlayers}` : ''}` : '-';
  $('players').textContent = `${count} ${word('Oyuncu', 'Players')}`;
  $('player').textContent = state.settings.nick || '';
  $('status').textContent = !state.online ? word('Giriş servisine ulaşılamıyor', 'Login service unreachable') : closed(server?.status) || word('Çevrimiçi', 'Online');
  $('status').className = state.online && !server?.status ? 'online' : '';
  // Whitelist'te yetkili başvuranı tanıyabilsin diye her oyunda ad sorulur.
  $('nick-row').hidden = !(server?.game === 'samp' || server?.whitelist);
  $('nick-label').textContent = server?.game === 'samp' ? 'Nick' : word('Adın', 'Your name');
  $('code-row').hidden = !server?.whitelist;
  $('code').textContent = state.code;
  $('discord').hidden = !(config.discordLogin && server?.whitelist);
  $('discord').textContent = state.discordName ? `Discord: ${state.discordName}` : word('Discord ile giriş', 'Sign in with Discord');
  $('discord').disabled = Boolean(state.discordName) || !state.online;
  $('play').disabled = !(server && state.online && !server.status) || Boolean(connecting && !connecting.joined);

  $('news').replaceChildren(...config.news.map((n) => {
    const article = el('article');
    const title = el('h3', n.title || '');
    if (n.new) title.append(el('span', word('YENİ', 'NEW'), { className: 'new' }));
    article.append(title, el('small', n.date || ''), el('p', n.text || ''));
    return article;
  }));
  const stats = [
    [word('Oyuncu', 'Players'), count], [word('Sunucu', 'Server'), server?.name || '-'], [word('Harita', 'Map'), server?.map || '-'],
    [word('Adres', 'Address'), server?.address || '-'],
    [word('Durum', 'Status'), closed(server?.status) || (state.online ? word('Açık', 'Open') : word('Kapalı', 'Closed'))],
    [word('Toplam bağlantı', 'Total joins'), state.settings.connections],
    [word('Oyun', 'Game'), GAME_NAMES[server?.game] || '-'], [word('Oyun süren', 'Play time'), duration(state.settings.playSeconds)],
  ];
  $('stats').replaceChildren(...stats.flatMap(([k, v]) => [el('dt', k), el('dd', String(v), { title: String(v) })]));
  $('staff').replaceChildren(...config.staff.map((member) => {
    const button = el('button');
    const text = el('span', member.name || '');
    text.append(el('small', member.role || ''));
    button.append(avatar(member), text);
    button.onclick = () => showMember(member);
    return button;
  }));
  $('links').replaceChildren(...config.links.map((l) => {
    const button = el('button', l.label || l.url);
    button.onclick = () => api.openLink(l.url);
    return button;
  }));

  $('exes').replaceChildren(...Object.entries(state.needsExe)
    .filter(([game]) => config.servers.some((s) => s.game === game))
    .map(([game, exe]) => {
      const button = el('button', state.settings.exe?.[game] ? `${exe}: ${state.settings.exe[game]}` : word(`${exe} seç`, `Choose ${exe}`));
      button.onclick = async () => { await api.pickExe(game); await update(true); };
      return button;
    }));
  $('version').textContent = `${word('Sürüm', 'Version')} ${state.version}`;
  if (state.update && !updateDismissed) {
    $('update-text').textContent = word(`Launcher ${state.update.version} yayımlandı (sende ${state.version}).`,
      `Launcher ${state.update.version} is out (you have ${state.version}).`);
    $('update').hidden = false;
  }
}

async function update(force) {
  state = await api.state();
  const snapshot = JSON.stringify(state);
  if (force || snapshot !== painted) {
    painted = snapshot;
    paint();
  }
}

function showError(text) {
  $('error-text').textContent = text;
  $('error').hidden = false;
}

/* Bağlanma ekranı */
function tipAt(seconds) {
  const tips = state.config.tips || [];
  $('tip').hidden = !tips.length;
  if (!tips.length) return;
  const tip = tips[Math.floor(seconds / 8) % tips.length];
  $('tip-title').textContent = tip.title || '';
  $('tip-text').textContent = tip.text || '';
}

function setStage(done) {
  const labels = [word('Oyun başlatılıyor...', 'Starting the game...'), word('İçerik yükleniyor...', 'Loading content...'),
    word('Sunucuya giriş bekleniyor...', 'Waiting to join the server...'), word('İyi oyunlar!', 'Have fun!')];
  $('stage').textContent = labels[done === 3 ? 3 : done];
  $('fill').style.width = `${[10, 40, 70, 100][done]}%`;
  [...$('stages').children].forEach((li, i) => li.classList.toggle('done', i < done));
}

function stopConnecting() {
  clearInterval(connecting?.timer);
  connecting = null;
  $('video').pause();
  $('music').pause();
  $('connect').hidden = $('confirm').hidden = $('show-connect').hidden = true;
}

/** Ekran gizliyken bağlanma izlenmeye devam eder; düğme durumu gösterir. */
function hideConnecting() {
  $('connect').hidden = true;
  $('video').pause();
  $('music').pause();
  $('show-connect').hidden = connecting.joined;
  paint();
}

function showConnecting() {
  $('connect').hidden = false;
  $('show-connect').hidden = true;
  if (!$('video').hidden) $('video').play().catch(() => {});
  if ($('music').getAttribute('src')) $('music').play().catch(() => {});
}

function startConnecting(server) {
  const brand = state.config.brand;
  source($('video'), brand.video);
  $('mute').hidden = !isUrl(brand.music);
  if (isUrl(brand.music)) {
    $('music').src = brand.music;
    $('music').volume = 0.4;
  } else {
    $('music').removeAttribute('src');
  }
  $('connect-server').textContent = `${server.name} · ${server.address}`;
  $('cancel').textContent = word('İptal', 'Cancel');
  setStage(0);
  tipAt(0);
  connecting = { serverId: server.id, seconds: 0, running: false, joined: false };
  if (state.settings.hideConnect) hideConnecting();
  else showConnecting();
  $('show-connect').textContent = `${$('stage').textContent} (${word('göster', 'show')})`;
  connecting.timer = setInterval(async () => {
    const mine = connecting;
    mine.seconds++;
    $('elapsed').textContent = `${word('Geçen süre', 'Elapsed')} ${String(Math.floor(mine.seconds / 60)).padStart(2, '0')}:${String(mine.seconds % 60).padStart(2, '0')}`;
    tipAt(mine.seconds);
    if (mine.joined || mine.seconds % 3) return;
    const result = await api.progress(mine.serverId);
    if (connecting !== mine) return;
    mine.running ||= result.running;
    mine.joined = result.state === 'joined';
    setStage(mine.joined ? 3 : mine.running ? 2 : 0);
    $('show-connect').textContent = `${$('stage').textContent} (${word('göster', 'show')})`;
    if (mine.joined) {
      $('cancel').textContent = word('Ekranı kapat', 'Close screen');
      $('show-connect').hidden = true;
      paint();
    }
  }, 1000);
}

$('play').onclick = async () => {
  const server = current();
  $('play').disabled = true;
  $('message').textContent = '';
  const result = await api.play({ serverId: server.id, nick: $('nick').value.trim() });
  await update(true);
  if (result.ok) startConnecting(server);
  else showError(result.error);
};
$('cancel').onclick = () => {
  if (connecting.joined) stopConnecting();
  else $('confirm').hidden = false;
};
$('hide-connect').onclick = hideConnecting;
$('show-connect').onclick = showConnecting;
$('no-connect').onchange = async () => {
  await api.setHideConnect($('no-connect').checked);
  await update(true);
};
$('confirm-yes').onclick = async () => {
  const { serverId } = connecting;
  stopConnecting();
  await api.cancel({ serverId, kill: true });
};
$('confirm-no').onclick = () => { $('confirm').hidden = true; };
$('mute').onclick = () => {
  $('music').muted = !$('music').muted;
  $('mute').textContent = $('music').muted ? word('Sesi aç', 'Unmute') : word('Sesi kapat', 'Mute');
};
$('copy').onclick = async () => {
  await api.copyCode();
  $('message').textContent = word('Kod kopyalandı. Yetkiliye gönder.', 'Code copied. Send it to staff.');
};
$('discord').onclick = async () => {
  $('message').textContent = word('Tarayıcıda Discord onayını ver.', 'Approve Discord in your browser.');
  await api.discordLogin().catch(() => showError(word('Discord girişi başlatılamadı.', 'Could not start Discord sign-in.')));
};
$('copy-address').onclick = async () => {
  await api.copyAddress(selected);
  $('message').textContent = word('Sunucu adresi kopyalandı.', 'Server address copied.');
};
$('open-settings').onclick = () => { $('settings').hidden = false; };
$('close-settings').onclick = () => { $('settings').hidden = true; };
$('minimize').onclick = () => api.minimize();
$('close').onclick = () => api.close();
$('error-retry').onclick = async () => { $('error').hidden = true; await api.retry(); await update(true); };
$('error-close').onclick = () => { $('error').hidden = true; };
$('member-close').onclick = () => { $('member').hidden = true; };
$('update-get').onclick = () => api.openLink(state.update.url);
$('update-later').onclick = () => { updateDismissed = true; $('update').hidden = true; };

update(true).then(() => {
  drawSignature(state.signature);
  $('nick').value = state.settings.nick || '';
  if (!state.online) showError(word('Giriş servisine ulaşılamıyor.', 'Login service unreachable.'));
});
setInterval(update, 5000);
