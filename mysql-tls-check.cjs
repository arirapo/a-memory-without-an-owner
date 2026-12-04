'use strict';

const { readFileSync } = require('node:fs');
const { isIP } = require('node:net');

const timeout = setTimeout(() => {
  console.error('TLS_CHECK_TIMEOUT');
  process.exit(1);
}, 15000);

const safeCodes = new Set([
  'HANDSHAKE_SSL_ERROR',
  'HANDSHAKE_NO_SSL_SUPPORT',
  'PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED',
  'ER_ACCESS_DENIED_ERROR',
  'ER_BAD_DB_ERROR',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'PROTOCOL_SEQUENCE_TIMEOUT',
]);

async function check() {
  const { DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME, DB_SSL_CA_FILE } = process.env;
  const port = DB_PORT === undefined ? 3306 : Number(DB_PORT);
  if (!DB_HOST || !DB_USER || !DB_PASSWORD || !DB_NAME ||
      (DB_PORT !== undefined && !/^\d+$/.test(DB_PORT)) ||
      !Number.isInteger(port) || port < 1 || port > 65535) {
    return 'TLS_CHECK_INVALID_DB_CONFIG';
  }
  // mysql2 3.15.3 explicitly checks the certificate identity for DNS hosts.
  if (isIP(DB_HOST) || !/^[a-z0-9.-]+$/i.test(DB_HOST)) {
    return 'TLS_CHECK_DNS_HOST_REQUIRED';
  }

  const ssl = { rejectUnauthorized: true, verifyIdentity: true, minVersion: 'TLSv1.2' };
  if (DB_SSL_CA_FILE) {
    try {
      ssl.ca = readFileSync(DB_SSL_CA_FILE);
    } catch {
      return 'TLS_CHECK_CA_FILE_UNREADABLE';
    }
  }

  let mysql;
  try {
    mysql = require('mysql2/promise');
  } catch {
    return 'TLS_CHECK_DRIVER_UNAVAILABLE';
  }

  const db = await mysql.createConnection({
    host: DB_HOST,
    port,
    user: DB_USER,
    password: DB_PASSWORD,
    database: DB_NAME,
    connectTimeout: 8000,
    debug: false,
    ssl,
  });

  try {
    const [rows] = await db.query({
      sql: "SHOW SESSION STATUS LIKE 'Ssl_cipher'",
      timeout: 5000,
    });
    if (rows.length === 1 && typeof rows[0].Value === 'string' && rows[0].Value.trim()) {
      return 'TLS_CHECK_VERIFIED';
    }
    return 'TLS_CHECK_NO_SESSION_CIPHER';
  } finally {
    await db.end();
  }
}

check().then((result) => {
  clearTimeout(timeout);
  if (result === 'TLS_CHECK_VERIFIED') {
    console.log(result);
  } else {
    console.error(result);
    process.exitCode = 1;
  }
}, (error) => {
  clearTimeout(timeout);
  console.error(safeCodes.has(error?.code) ? error.code : 'TLS_CHECK_FAILED');
  process.exitCode = 1;
});
