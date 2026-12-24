// TekKapı · Engin — AGPL-3.0-or-later (bkz. NOTICE)
'use strict';
const fs = require('node:fs');

const mtime = (file) => (fs.existsSync(file) ? fs.statSync(file).mtimeMs : 0);

function read(file) {
  if (!fs.existsSync(file)) return [];
  const list = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(list)) throw new Error(`${file} bir liste olmalı.`);
  return list;
}

function save(file, list) {
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(list, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(`${file}.tmp`, file);
}

/** Dosya değişince yeniden okur; bozuk düzenlemede eski liste kalır. */
function watch(file, log = console) {
  let cached = read(file);
  let seen = mtime(file);
  return () => {
    try {
      const now = mtime(file);
      if (now !== seen) {
        seen = now;
        cached = read(file);
      }
    } catch (err) {
      log.error(`${file} okunamadı, eskisi kullanılıyor:`, err.message);
    }
    return cached;
  };
}

module.exports = { read, save, watch };
