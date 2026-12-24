// TekKapı · Engin — AGPL-3.0-or-later (bkz. NOTICE)
'use strict';
const fs = require('node:fs');
const path = require('node:path');

/** config.json içindeki "lang": "en" ise İngilizce, aksi halde Türkçe. */
const say = (lang, tr, en) => (lang === 'en' ? en : tr);

/** Komut satırı araçları dili ayar dosyasından okur. */
function fileLang(file = process.env.TEKKAPI_CONFIG || path.join(__dirname, 'config.json')) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')).lang;
  } catch {
    return 'tr';
  }
}

module.exports = { say, fileLang };
