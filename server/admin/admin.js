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
  fill('servers', data.servers.map((s) => row(s.name || s.id, `${s.players} oyuncu · whitelist ${s.whitelist ? 'açık' : 'kapalı'}`)));
  fill('requests', data.requests.map((r) => row(name(r), `${r.code} · ${r.server} · ${when(r.at)}`, [
    ['Onayla', () => act('whitelist/add', { code: r.code, name: r.nick || r.discord }), true],
    ['Sil', () => act('requests/dismiss', { code: r.code })],
  ])));
  fill('online', data.online.map((p) => row(name(p), `${p.code} · ${p.serverId}`, [['Banla', ban(p.code)]])));
  fill('whitelist', data.whitelist.map((w) => row(w.name || w.code, `${w.code}${w.servers?.length ? ` · ${w.servers.join(', ')}` : ''}`, [
    ['Çıkar', () => act('whitelist/remove', { code: w.code })],
  ])));
  fill('bans', data.bans.map((b) => row(b.subject, `${b.until ? `bitiş ${when(b.until)}` : 'süresiz'}${b.reason ? ` · ${b.reason}` : ''}`, [
    ['Kaldır', () => act('ban/remove', { subject: b.subject })],
  ])));
}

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
