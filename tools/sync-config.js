'use strict';
/* ═══════════════════════════════════════════════════════════════════════
   Writes config/ into the console's generated blocks.

     npm run sync:config            rewrite mocks/aperture-console.html
     npm run sync:config -- --check exit 1 if the console has drifted

   Each generated block looks like

     /* @config:RULES config/policy_packs/au_unsecured_pl.json#rules … *\/
     const RULES=[…];
     /* @end-config *\/

   Edit the JSON, never the block. The test suite runs the --check form.
   ═══════════════════════════════════════════════════════════════════════ */

const fs = require('fs');
const path = require('path');
const MAP = require('./config-map');

const ROOT = path.resolve(__dirname, '..');
const PAGE = path.join(ROOT, 'mocks', 'aperture-console.html');
const NOTE = 'generated from config/ — edit the JSON, then run npm run sync:config';

const files = {};
const load = f => (files[f] = files[f] || JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')));

/* One element per line once a value is long, so a change to one case or one
   rule shows up as a one-line diff in the console as well as in the JSON. */
function literal(name, v) {
  const flat = JSON.stringify(v);
  if (flat.length <= 160) return `const ${name}=${flat};`;
  if (Array.isArray(v)) return `const ${name}=[\n${v.map(e => JSON.stringify(e)).join(',\n')}];`;
  return `const ${name}={\n${Object.entries(v).map(([k, e]) => JSON.stringify(k) + ':' + JSON.stringify(e)).join(',\n')}};`;
}

const block = e => {
  const file = load(e.file);
  if (!(e.key in file)) throw new Error(`${e.file} has no "${e.key}" (needed for ${e.name})`);
  return `/* @config:${e.name} ${e.file}#${e.key} — ${NOTE} */\n` +
    literal(e.name, e.map.toMock(file[e.key], file)) + '\n/* @end-config */';
};

const RE = /\/\* @config:(\w+) [^\n]*\*\/\n[\s\S]*?\n\/\* @end-config \*\//g;

function render(html) {
  const byName = Object.fromEntries(MAP.map(e => [e.name, e]));
  const seen = new Set();
  const out = html.replace(RE, (_, name) => {
    const e = byName[name];
    if (!e) throw new Error(`console has a block for ${name}, which config-map.js does not know`);
    if (seen.has(name)) throw new Error(`console has two blocks for ${name}`);
    seen.add(name);
    return block(e);
  });
  const missing = MAP.filter(e => !seen.has(e.name)).map(e => e.name);
  if (missing.length) throw new Error('console has no block for: ' + missing.join(', '));
  return out;
}

module.exports = { render, literal, block, PAGE };

if (require.main === module) {
  const html = fs.readFileSync(PAGE, 'utf8');
  const next = render(html);
  if (process.argv.includes('--check')) {
    if (next !== html) {
      console.error('mocks/aperture-console.html is out of step with config/. Run: npm run sync:config');
      process.exit(1);
    }
    console.log('console matches config/ (' + MAP.length + ' blocks)');
  } else if (next === html) {
    console.log('console already matches config/ — nothing to write');
  } else {
    fs.writeFileSync(PAGE, next);
    console.log('wrote ' + MAP.length + ' config blocks into mocks/aperture-console.html');
    console.log('run node tools/build-site.js before deploying — the CSP script hashes change');
  }
}
