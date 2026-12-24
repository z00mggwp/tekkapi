// TekKapı · Engin — AGPL-3.0-or-later
'use strict';
const $ = (id) => document.getElementById(id);
// Anahtar yalnızca bu sekme açıkken saklanır.
let key = sessionStorage.getItem('tekkapi-key') || '';

let lang = 'tr';
const word = (tr, en) => (lang === 'en' ? en : tr);

/** Dil servisten gelir; sayfadaki sabit yazılar data-en özelliklerinden değişir. */
async function loadLang() {
  lang = (await fetch('/v1/config').then((r) => r.json()).catch(() => ({}))).lang || 'tr';
  if (lang !== 'en') return;
  document.documentElement.lang = 'en';
  document.title = 'TekKapı Admin';
  for (const n of document.querySelectorAll('[data-en]')) n.textContent = n.dataset.en;
  for (const n of document.querySelectorAll('[data-en-placeholder]')) n.placeholder = n.dataset.enPlaceholder;
}

async function api(path, body) {
  const res = await fetch(`/admin/api/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${key}`, ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error || data.message), { status: res.status });
  return data;
}

function row(title, detail, buttons = []) {
  const li = document.createElement('li');
  const span = document.createElement('span');
  span.textContent = title;
  const small = document.createElement('small');
  small.textContent = detail;
  span.append(small);
  li.append(span);
  for (const [label, action, primary] of buttons) {
    const button = document.createElement('button');
    button.textContent = label;
    if (primary) button.className = 'primary';
    button.onclick = action;
    li.append(button);
  }
  return li;
}

function fill(id, rows) {
  const empty = document.createElement('li');
  empty.className = 'empty';
  empty.textContent = word('Yok.', 'None.');
  $(id).replaceChildren(...(rows.length ? rows : [empty]));
}

async function act(path, body) {
  try {
    $('message').textContent = (await api(path, body)).message;
  } catch (err) {
    $('message').textContent = err.message;
  }
  await refresh();
}

const ban = (subject) => () => {
  $('ban-subject').value = subject;
  $('ban-reason').focus();
};
const when = (iso) => new Date(iso).toLocaleString(word('tr-TR', 'en-GB'));
const name = (p) => p.nick || p.discord || p.code;

async function refresh() {
  if (!key) return;
  let data;
  try {
    data = await api('state');
  } catch (err) {
    $('message').textContent = err.message;
    if (err.status === 401) {
      key = '';
      sessionStorage.removeItem('tekkapi-key');
      $('login').hidden = false;
      document.querySelector('main').hidden = true;
    }
    return;
  }
  $('login').hidden = true;
  document.querySelector('main').hidden = false;
  if (!loaded) await loadSettings();
  fill('servers', data.servers.map((s) => row(s.name || s.id, `${s.players} ${word('oyuncu', 'players')} · whitelist ${s.whitelist ? word('açık', 'on') : word('kapalı', 'off')}`)));
  fill('requests', data.requests.map((r) => row(name(r), `${r.code} · ${r.server} · ${when(r.at)}`, [
    [word('Onayla', 'Approve'), () => act('whitelist/add', { code: r.code, name: r.nick || r.discord }), true],
    [word('Sil', 'Delete'), () => act('requests/dismiss', { code: r.code })],
  ])));
  const TYPES = { join: word('girdi', 'joined'), denied: word('reddedildi', 'refused'), banned: word('banlı deneme', 'banned attempt') };
  fill('events', data.events.slice(0, 20).map((e) => row(`${e.who || e.code || word('bilinmeyen', 'unknown')} · ${TYPES[e.type] || e.type}`,
    `${e.server} · ${when(e.at)}${e.reason ? ` · ${e.reason}` : ''}`)));
  fill('online', data.online.map((p) => row(name(p), `${p.code} · ${p.serverId}`, [[word('Banla', 'Ban'), ban(p.code)]])));
  fill('whitelist', data.whitelist.map((w) => row(w.name || w.code, `${w.code}${w.servers?.length ? ` · ${w.servers.join(', ')}` : ''}`, [
    [word('Çıkar', 'Remove'), () => act('whitelist/remove', { code: w.code })],
  ])));
  fill('bans', data.bans.map((b) => row(b.subject, `${b.until ? `${word('bitiş', 'until')} ${when(b.until)}` : word('süresiz', 'permanent')}${b.reason ? ` · ${b.reason}` : ''}`, [
    [word('Kaldır', 'Lift'), () => act('ban/remove', { subject: b.subject })],
  ])));
}

/* Görünüm ve sunucu ayarları: kaydedilince launcherlar birkaç saniyede güncellenir. */
const LABELS = {
  name: ['Ad', 'Name'], subtitle: ['Alt başlık', 'Subtitle'], tagline: ['Slogan', 'Tagline'], accent: ['Tema rengi', 'Theme colour'],
  logo: ['Logo adresi', 'Logo URL'], background: ['Arka plan adresi', 'Background URL'], video: ['Video adresi', 'Video URL'],
  music: ['Müzik adresi', 'Music URL'], address: ['Adres (ip:port)', 'Address (ip:port)'], description: ['Açıklama', 'Description'],
  map: ['Harita', 'Map'], maxPlayers: ['En fazla oyuncu', 'Max players'], status: ['Durum', 'Status'],
};
const LISTS = {
  news: [['Güncelleme notları (başlık | tarih | metin)', 'Update notes (title | date | text)'], ['title', 'date', 'text']],
  staff: [['İdari ekip (ad | görev | resim adresi)', 'Staff (name | role | picture URL)'], ['name', 'role', 'avatar']],
  tips: [['Kural ipuçları (başlık | metin)', 'Rule tips (title | text)'], ['title', 'text']],
  links: [['Destek düğmeleri (yazı | adres)', 'Support buttons (label | URL)'], ['label', 'url']],
};
let loaded = null;

function node(tag, text = '', attrs = {}) {
  return Object.assign(document.createElement(tag), { textContent: text }, attrs);
}

function field(id, key, value) {
  if (key === 'whitelist') {
    const label = node('label', '', { className: 'check' });
    label.append(node('input', '', { id, type: 'checkbox', checked: value }), word('Whitelist açık', 'Whitelist on'));
    return label;
  }
  const label = node('label', word(...LABELS[key]));
  let input;
  if (key === 'status') {
    input = node('select', '', { id });
    for (const [v, t] of [['', word('Açık', 'Open')], ['soon', word('Yakında', 'Coming soon')], ['maintenance', word('Bakımda', 'Maintenance')]]) input.append(node('option', t, { value: v }));
  } else {
    input = node('input', '', { id });
  }
  input.value = value;
  label.append(input);
  return label;
}

async function loadSettings() {
  loaded = await api('settings').catch(() => null);
  if (!loaded) return;
  const grid = (prefix, source, keys) => {
    const div = node('div', '', { className: 'grid' });
    div.append(...keys.map((k) => field(`${prefix}-${k}`, k, source[k])));
    return div;
  };
  const parts = [grid('brand', loaded.brand, Object.keys(loaded.brand))];
  loaded.servers.forEach((s, i) => {
    parts.push(node('h3', `${word('Sunucu', 'Server')}: ${s.id} (${s.game})`),
      grid(`server${i}`, s, Object.keys(s).filter((k) => k !== 'id' && k !== 'game')));
  });
  for (const [name, [title, keys]] of Object.entries(LISTS)) {
    const value = loaded[name].map((item) => keys.map((k) => item[k].replace(/[|\n]/g, ' ')).join(' | ')).join('\n');
    parts.push(node('h3', word(...title)), node('textarea', '', { id: `list-${name}`, rows: 4, value }));
  }
  $('fields').replaceChildren(...parts);
}

$('settings').onsubmit = async (event) => {
  event.preventDefault();
  const read = (prefix, keys) => Object.fromEntries(keys.map((k) => {
    const input = $(`${prefix}-${k}`);
    return [k, input.type === 'checkbox' ? input.checked : input.value.trim()];
  }));
  const change = {
    brand: read('brand', Object.keys(loaded.brand)),
    servers: loaded.servers.map((s, i) => ({ id: s.id, ...read(`server${i}`, Object.keys(s).filter((k) => k !== 'id' && k !== 'game')) })),
  };
  for (const [name, [, keys]] of Object.entries(LISTS)) {
    change[name] = $(`list-${name}`).value.split('\n').filter((line) => line.trim()).map((line) => {
      const cells = line.split('|').map((c) => c.trim());
      // Son alan içinde "|" geçerse kaybolmasın.
      return Object.fromEntries(keys.map((k, i) => [k, i === keys.length - 1 ? cells.slice(i).join(' | ') : cells[i] || '']));
    });
  }
  await act('settings/save', change);
};

$('login').onsubmit = async (event) => {
  event.preventDefault();
  key = $('key').value.trim();
  sessionStorage.setItem('tekkapi-key', key);
  $('key').value = '';
  $('message').textContent = '';
  await refresh();
};
$('add-wl').onsubmit = async (event) => {
  event.preventDefault();
  await act('whitelist/add', { code: $('wl-code').value, name: $('wl-name').value });
  event.target.reset();
};
$('add-ban').onsubmit = async (event) => {
  event.preventDefault();
  await act('ban/add', { subject: $('ban-subject').value.trim(), reason: $('ban-reason').value, days: $('ban-days').value });
  event.target.reset();
};
loadLang().then(refresh);
setInterval(refresh, 10000);
