/**
 * Forward an Aperture JSONL export to a Splunk HTTP Event Collector.
 *
 *   HEC_TOKEN=xxxx node tools/splunk-forward.js aperture-20260927T0130.log
 *   HEC_URL=https://splunk.internal:8088 HEC_TOKEN=xxxx node tools/splunk-forward.js export.log
 *
 * The export is already HEC-shaped — one `{time,host,source,sourcetype,index,event}`
 * envelope per line — so this batches lines and POSTs them. HEC accepts
 * concatenated JSON objects in a single request body, which is far cheaper than
 * one request per event.
 *
 * Self-signed certs are common on an internal Splunk; pass --insecure to skip
 * verification. It is off by default, because silently not verifying TLS on a
 * box that will hold applicant references is not a default worth having.
 */
'use strict';
const fs = require('fs');
const https = require('https');
const http = require('http');
const { URL } = require('url');

const args = process.argv.slice(2).filter(a => a !== '--insecure');
const insecure = process.argv.includes('--insecure');
const file = args[0];
const token = process.env.HEC_TOKEN;
const base = process.env.HEC_URL || 'https://localhost:8088';
const BATCH = 200;

if (!file || !token) {
  console.error('usage: HEC_TOKEN=<token> [HEC_URL=https://host:8088] node tools/splunk-forward.js <export.log> [--insecure]');
  process.exit(2);
}
if (!fs.existsSync(file)) { console.error('no such file: ' + file); process.exit(2); }

const endpoint = new URL('/services/collector/event', base);
const lines = fs.readFileSync(file, 'utf8').split('\n').filter(l => l.trim());

// Fail before sending anything if the file is not what we think it is.
let bad = 0;
for (const [i, l] of lines.entries()) {
  try {
    const o = JSON.parse(l);
    if (!o.event || !o.sourcetype) { bad++; if (bad < 4) console.error('line ' + (i + 1) + ': not an HEC envelope'); }
  } catch {
    bad++; if (bad < 4) console.error('line ' + (i + 1) + ': not valid JSON');
  }
}
if (bad) { console.error(bad + ' malformed line(s) — refusing to forward a partial file'); process.exit(1); }

const post = body => new Promise((resolve, reject) => {
  const mod = endpoint.protocol === 'https:' ? https : http;
  const req = mod.request({
    hostname: endpoint.hostname,
    port: endpoint.port,
    path: endpoint.pathname,
    method: 'POST',
    rejectUnauthorized: !insecure,
    headers: { 'Authorization': 'Splunk ' + token, 'Content-Length': Buffer.byteLength(body) }
  }, res => {
    let out = '';
    res.on('data', d => { out += d; });
    res.on('end', () => (res.statusCode === 200 ? resolve(out) : reject(new Error('HTTP ' + res.statusCode + ' ' + out))));
  });
  req.on('error', reject);
  req.write(body);
  req.end();
});

(async () => {
  let sent = 0;
  for (let i = 0; i < lines.length; i += BATCH) {
    const chunk = lines.slice(i, i + BATCH);
    // HEC accepts concatenated objects in one body — no array, no separators.
    const body = chunk.join('');
    let attempt = 0;
    for (;;) {
      try { await post(body); break; }
      catch (err) {
        if (++attempt >= 3) { console.error('batch at line ' + (i + 1) + ' failed: ' + err.message); process.exit(1); }
        await new Promise(r => setTimeout(r, 400 * attempt));
      }
    }
    sent += chunk.length;
    process.stdout.write('\r  forwarded ' + sent + ' / ' + lines.length);
  }
  console.log('\n  done — ' + sent + ' events to ' + endpoint.origin);
  console.log('  verify:  index=lending sourcetype=aperture:json | stats count by source, action');
})();
