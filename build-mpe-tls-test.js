'use strict';
// Temporary read-only TLS diagnosis for GoDaddy MPE.
// This does not change existing connection functions or database contents.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const file = path.join(__dirname, 'server.js');
let code = fs.readFileSync(file, 'utf8');
const marker = "  if (req.method === 'GET' && p === '/api/test/marker') {";
if (code.includes("p === '/api/admin/tls-check'")) throw Error('TLS check already installed');
if (code.split(marker).length !== 2) throw Error('Unexpected server.js structure');
const route = `
  // Temporary administrator-only, read-only verified TLS check.
  if (p === '/api/admin/tls-check') {
    if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' });
    if (!sameOrigin(req)) return json(res, 403, { error: 'origin_rejected' });
    if (!authorized(req)) return json(res, 401, { error: 'admin_key_required' });
    let db;
    try {
      db = await mysql.createConnection({
        host: process.env.DB_HOST,
        port: Number(process.env.DB_PORT || 3306),
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        database: process.env.DB_NAME,
        connectTimeout: 6000,
        ssl: { rejectUnauthorized: true }
      });
      await db.query('SELECT 1 AS connection_test');
      const [rows] = await db.query("SHOW SESSION STATUS LIKE 'Ssl_cipher'");
      const cipher = rows[0]?.Value || '';
      return json(res, 200, {
        connected: true,
        tlsVerified: true,
        encrypted: cipher.length > 0,
        tlsCipher: cipher || null
      });
    } catch (error) {
      const code = typeof error.code === 'string' ? error.code : 'UNKNOWN';
      console.error('Verified TLS check:', code);
      return json(res, 503, {
        connected: false,
        tlsVerified: false,
        errorCode: code
      });
    } finally {
      if (db) await db.end().catch(() => {});
    }
  }

`;
code = code.replace(marker, route + marker);
const uiMarker = '<pre id="result">Ready.</pre>';
const actionMarker = "document.getElementById('read').onclick =";
if(code.split(uiMarker).length!==2 || code.split(actionMarker).length!==2) throw Error('Studio markup changed');
code = code.replace(uiMarker, '<button id="tlsCheck" class="secondary">Test verified MySQL TLS</button>\n' + uiMarker);
code = code.replace(actionMarker, "document.getElementById('tlsCheck').onclick =\n  () => call('/api/admin/tls-check', 'POST');\n\n" + actionMarker);
new vm.Script(code,{filename:'server.js'});
const m=code.match(/<script>([\s\S]*?)<\/script>/);
if(!m) throw Error('Studio script missing');
new vm.Script(m[1],{filename:'studio-inline.js'});
fs.copyFileSync(file,file+'.before-tls-test');
fs.writeFileSync(file,code);
console.log('Verified TLS test installed. Only server.js updated.');
console.log('Memory and database contents unchanged.');
