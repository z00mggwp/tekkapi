// TekKapı · Engin — AGPL-3.0-or-later
'use strict';
const $ = (id) => document.getElementById(id);
// Anahtar yalnızca bu sekme açıkken saklanır.
let key = sessionStorage.getItem('tekkapi-key') || '';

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
  empty.textContent = 'Yok.';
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
const when = (iso) => new Date(iso).toLocaleString('tr-TR');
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
  fill('servers', data.servers.map((s) => row(s.name || s.id, `${s.players} oyuncu · whitelist ${s.whitelist ? 'açık' : 'kapalı'}`)));
  fill('requests', data.requests.map((r) => row(name(r), `${r.code} · ${r.server} · ${when(r.at)}`, [
    ['Onayla', () => act('whitelist/add', { code: r.code, name: r.nick || r.discord }), true],
    ['Sil', () => act('requests/dismiss', { code: r.code })],
  ])));
  const TYPES = { join: 'girdi', denied: 'reddedildi', banned: 'banlı deneme' };
  fill('events', data.events.slice(0, 20).map((e) => row(`${e.who || e.code || 'bilinmeyen'} · ${TYPES[e.type] || e.type}`,
    `${e.server} · ${when(e.at)}${e.reason ? ` · ${e.reason}` : ''}`)));
  fill('online', data.online.map((p) => row(name(p), `${p.code} · ${p.serverId}`, [['Banla', ban(p.code)]])));
  fill('whitelist', data.whitelist.map((w) => row(w.name || w.code, `${w.code}${w.servers?.length ? ` · ${w.servers.join(', ')}` : ''}`, [
    ['Çıkar', () => act('whitelist/remove', { code: w.code })],
  ])));
  fill('bans', data.bans.map((b) => row(b.subject, `${b.until ? `bitiş ${when(b.until)}` : 'süresiz'}${b.reason ? ` · ${b.reason}` : ''}`, [
    ['Kaldır', () => act('ban/remove', { subject: b.subject })],
  ])));
}

/* Görünüm ve sunucu ayarları: kaydedilince launcherlar birkaç saniyede güncellenir. */
const LABELS = {
  name: 'Ad', subtitle: 'Alt başlık', tagline: 'Slogan', accent: 'Tema rengi', logo: 'Logo adresi',
  background: 'Arka plan adresi', video: 'Video adresi', music: 'Müzik adresi', address: 'Adres (ip:port)',
  description: 'Açıklama', map: 'Harita', maxPlayers: 'En fazla oyuncu', status: 'Durum',
};
const LISTS = {
  news: ['Güncelleme notları (başlık | tarih | metin)', ['title', 'date', 'text']],
  staff: ['İdari ekip (ad | görev | resim adresi)', ['name', 'role', 'avatar']],
  tips: ['Kural ipuçları (başlık | metin)', ['title', 'text']],
  links: ['Destek düğmeleri (yazı | adres)', ['label', 'url']],
};
let loaded = null;

function node(tag, text = '', attrs = {}) {
  return Object.assign(document.createElement(tag), { textContent: text }, attrs);
}

function field(id, key, value) {
  if (key === 'whitelist') {
    const label = node('label', '', { className: 'check' });
    label.append(node('input', '', { id, type: 'checkbox', checked: value }), 'Whitelist açık');
    return label;
  }
  const label = node('label', LABELS[key]);
  let input;
  if (key === 'status') {
    input = node('select', '', { id });
    for (const [v, t] of [['', 'Açık'], ['soon', 'Yakında'], ['maintenance', 'Bakımda']]) input.append(node('option', t, { value: v }));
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
    parts.push(node('h3', `Sunucu: ${s.id} (${s.game})`),
      grid(`server${i}`, s, Object.keys(s).filter((k) => k !== 'id' && k !== 'game')));
  });
  for (const [name, [title, keys]] of Object.entries(LISTS)) {
    const value = loaded[name].map((item) => keys.map((k) => item[k].replace(/[|\n]/g, ' ')).join(' | ')).join('\n');
    parts.push(node('h3', title), node('textarea', '', { id: `list-${name}`, rows: 4, value }));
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
refresh();
setInterval(refresh, 10000);
