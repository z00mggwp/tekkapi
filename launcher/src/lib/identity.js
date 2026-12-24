// TekKapı · Engin — AGPL-3.0-or-later
'use strict';
const crypto = require('node:crypto');

const newSecret = () => crypto.randomBytes(32).toString('hex');

/** server/whitelist.js ile aynı hesap; test ikisini karşılaştırır. */
function playerCode(secret) {
  if (!/^[0-9a-f]{64}$/.test(String(secret || ''))) return '';
  return crypto.createHash('sha256').update(secret).digest('hex').slice(0, 12).toUpperCase().match(/.{4}/g).join('-');
}

module.exports = { newSecret, playerCode };
