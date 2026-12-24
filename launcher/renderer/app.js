// TekKapı · Engin — AGPL-3.0-or-later
'use strict';
const $ = (id) => document.getElementById(id);
const GAME_NAMES = { fivem: 'FiveM', redm: 'RedM', gmod: "Garry's Mod", mta: 'MTA:SA', samp: 'SA-MP' };
let state = null;
let selected = '';
let painted = '';

function el(tag, text, attrs = {}) {
  const node = document.createElement(tag);
  node.textContent = text;
  Object.assign(node, attrs);
  return node;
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
  add(sig.name, { fill: '#ececee' });
  add(sig.flourish, { fill: 'none', stroke: '#ececee', 'stroke-width': '22', 'stroke-linecap': 'round' });
  $('signature').replaceChildren(svg);
}

function image(node, url) {
  const ok = /^https?:\/\//.test(url || '');
  node.hidden = !ok;
  if (ok && node.getAttribute('src') !== url) node.src = url;
}

function paint() {
  const config = state.config || { brand: {}, servers: [], news: [], links: [] };
  const brand = config.brand;
  $('name').textContent = brand.name || state.brandName;
  document.title = $('name').textContent;
  $('tagline').textContent = brand.tagline || '';
  if (/^#[0-9a-f]{6}$/i.test(brand.accent || '')) document.documentElement.style.setProperty('--accent', brand.accent);
  image($('logo'), brand.logo);
  image($('background'), brand.background);
  $('status').textContent = state.online ? 'Bağlı' : 'Giriş servisine ulaşılamıyor';
  $('status').className = state.online ? 'online' : '';

  // Tek sunuculu kurulumda liste gereksiz.
  $('servers').classList.toggle('single', config.servers.length < 2);
  if (!config.servers.some((s) => s.id === selected)) selected = config.servers[0]?.id || '';
  $('servers').replaceChildren(...config.servers.map((s) => {
    const button = el('button', s.name, { className: s.id === selected ? 'active' : '' });
    button.prepend(el('small', GAME_NAMES[s.game] || s.game, { lang: 'en' }));
    button.onclick = () => { selected = s.id; $('message').textContent = ''; paint(); };
    return button;
  }));

  const server = config.servers.find((s) => s.id === selected);
  $('game').textContent = server ? GAME_NAMES[server.game] : '';
  $('server-name').textContent = server?.name || '';
  $('description').textContent = server?.description || '';
  $('nick-row').hidden = server?.game !== 'samp';
  $('code-row').hidden = !server?.whitelist;
  $('code').textContent = state.code;
  const exe = server && state.needsExe[server.game];
  $('pick').hidden = !exe;
  if (exe) $('pick').textContent = state.settings.exe?.[server.game] ? `${exe} seçildi (değiştir)` : `${exe} seç`;
  $('play').disabled = !(server && state.online);

  $('news').replaceChildren(...config.news.map((n) => {
    const article = el('article', '');
    article.append(el('h3', n.title || ''), el('small', n.date || ''), el('p', n.text || ''));
    return article;
  }));
  $('links').replaceChildren(...config.links.map((l) => {
    const button = el('button', l.label || l.url, { className: 'ghost' });
    button.onclick = () => window.tekkapi.openLink(l.url);
    return button;
  }));
}

async function update(force) {
  state = await window.tekkapi.state();
  const snapshot = JSON.stringify(state);
  if (force || snapshot !== painted) {
    painted = snapshot;
    paint();
  }
}

$('play').onclick = async () => {
  const server = state.config.servers.find((s) => s.id === selected);
  $('play').disabled = true;
  $('message').textContent = 'Oyun başlatılıyor...';
  const result = await window.tekkapi.play({ serverId: selected, nick: server.game === 'samp' ? $('nick').value.trim() : '' });
  $('message').textContent = result.ok ? 'İyi oyunlar! Oyundayken launcher açık kalmalı.' : result.error;
  await update(true);
};
$('copy').onclick = async () => {
  await window.tekkapi.copyCode();
  $('message').textContent = 'Kod kopyalandı. Sunucu yetkilisine gönder.';
};
$('pick').onclick = async () => {
  await window.tekkapi.pickExe(state.config.servers.find((s) => s.id === selected).game);
  await update(true);
};

update(true).then(() => {
  drawSignature(state.signature);
  $('nick').value = state.settings.nick || '';
});
setInterval(update, 5000);
