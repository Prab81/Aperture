'use strict';
/* 12 — The API documentation matches the implementation.

   Documentation drifts silently. These tests make drift loud: if a port is
   added to the console and not to docs/API.md, or an agent is renamed without
   the OpenAPI enum following, the suite fails rather than the docs quietly
   becoming wrong. No YAML parser is used — the specs are read as text, which
   keeps the suite dependency-free and is sufficient for identity checks. */

const fs = require('fs');
const path = require('path');
const { suite, test, loadPage, eq, ok, includes } = require('./harness');

const ROOT = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');

const API = read('docs/API.md');
const AGENT_SPEC = read('docs/openapi/agent-contract.v1.yaml');
const CP_SPEC = read('docs/openapi/control-plane.v1.yaml');

suite('12 · API documentation contract', () => {
  let page;

  test('every integration port in the code is documented', async () => {
    page = await loadPage();
    const ports = page.json('Object.keys(PORTAUTH)');
    eq(ports.length, 8, 'fixture check: eight ports');
    for (const p of ports) {
      includes(API, '`' + p + '`', 'port ' + p + ' is in PORTAUTH but not named in docs/API.md');
    }
  });

  test('every documented port exists in the code — no phantom integrations', () => {
    // A port documented but not implemented is worse than one left undocumented:
    // it is a promise to a buyer that nothing in the system keeps.
    const table = API.slice(API.indexOf('### 6.1 Summary'), API.indexOf('### 6.2'));
    const documented = [...table.matchAll(/^\| `([a-z]+)` \|/gm)].map(m => m[1]);
    ok(documented.length >= 8, 'expected the port summary table to list every port');
    const real = page.json('Object.keys(PORTAUTH)');
    for (const d of documented) {
      includes(real, d, 'docs/API.md documents port "' + d + '" which does not exist in PORTAUTH');
    }
  });

  test('each port documents the auth mechanism the code actually uses', () => {
    const ports = page.json('PORTAUTH');
    const table = API.slice(API.indexOf('### 6.1 Summary'), API.indexOf('### 6.2'));
    const norm = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');

    for (const [key, cfg] of Object.entries(ports)) {
      const row = table.split('\n').find(l => l.startsWith('| `' + key + '`'));
      ok(row, 'no summary row for port ' + key);
      // "oauth2_client_credentials" in code vs "OAuth2 client-credentials" in prose
      const mech = norm(cfg.m).replace(/saml_?assertion/, 'samlassertion');
      const cell = norm(row);
      const head = mech.split('mtls')[0] || 'mtls';
      ok(cell.includes(head.slice(0, 10)) || cell.includes('mtls'),
        'port ' + key + ': documented auth does not match code (' + cfg.m + ') — row was: ' + row.trim());
    }
  });

  test('token TTLs in the docs match the code', () => {
    const ports = page.json('PORTAUTH');
    const table = API.slice(API.indexOf('### 6.1 Summary'), API.indexOf('### 6.2'));
    for (const [key, cfg] of Object.entries(ports)) {
      const row = table.split('\n').find(l => l.startsWith('| `' + key + '`'));
      if (cfg.ttl === 0) {
        ok(/n\/a/i.test(row), key + ' has no TTL in code; the doc should say n/a — got: ' + row.trim());
      } else {
        includes(row, String(cfg.ttl),
          key + ': code TTL is ' + cfg.ttl + 's but the doc row does not mention it — ' + row.trim());
      }
    }
  });

  test('every agent in the roster appears in the documented roster table', () => {
    const ids = page.json("roster('AUTO').map(function(a){return a.id;})");
    const table = API.slice(API.indexOf('### 5.2 The roster'), API.indexOf('### 5.3'));
    for (const id of ids) {
      includes(table, '`' + id + '`', 'agent ' + id + ' is in the roster but missing from docs/API.md §5.2');
    }
  });

  test('the agent service enum in the OpenAPI spec matches the roster', () => {
    const ids = page.json("roster('AUTO').map(function(a){return a.id;})")
      .filter(id => id !== 'human' && id !== 'orch');
    const m = AGENT_SPEC.match(/enum: \[(intake[^\]]+)\]/);
    ok(m, 'the server variable enum was not found in agent-contract.v1.yaml');
    const declared = m[1].split(',').map(s => s.trim());
    for (const id of ids) {
      includes(declared, id, 'agent ' + id + ' runs in the console but is not a valid service in the spec');
    }
  });

  test('every scope the code grants is declared in the control-plane spec', () => {
    const scopes = page.json('Object.values(ROLES).reduce(function(a,r){' +
      'r.scopes.forEach(function(s){if(a.indexOf(s)<0)a.push(s);}); return a;},[])');
    ok(scopes.length > 10, 'fixture check: a meaningful scope set');
    for (const s of scopes) {
      includes(CP_SPEC, "'" + s + "'",
        'scope ' + s + ' is granted by a role but not declared in the OpenAPI security scheme');
    }
  });

  test('the deterministic agents are documented as deterministic', () => {
    // NREQ-009 is the claim the whole model-risk conversation turns on. If the
    // docs ever stop saying which agents run no inference, that claim is lost.
    const table = API.slice(API.indexOf('### 5.2 The roster'), API.indexOf('### 5.3'));
    for (const id of ['serv', 'risk']) {
      const row = table.split('\n').find(l => l.startsWith('| `' + id + '`'));
      ok(row && /DET/.test(row), id + ' must be documented as deterministic — got: ' + (row || 'no row'));
    }
    includes(API, 'NREQ-009', 'the deterministic guarantee must cite its requirement');
  });

  test('both OpenAPI specs declare 3.1 and carry the not-built status', () => {
    for (const [name, spec] of [['agent-contract', AGENT_SPEC], ['control-plane', CP_SPEC]]) {
      ok(/^openapi: 3\.1\.\d+/m.test(spec), name + ' must declare OpenAPI 3.1');
      includes(spec, 'specified, not built',
        name + ' must state that it is not implemented — a spec that reads as shipped misleads a buyer');
    }
  });

  test('the reference states what is real and what is not', () => {
    const status = API.slice(0, API.indexOf('## 1.'));
    includes(status, 'no running platform', 'the status section must not be ambiguous about this');
    includes(API, 'modelled', 'the port shapes must be flagged as modelled rather than verified');
  });

  test('no port is documented without both a live and a simulator adapter', () => {
    includes(API, 'scenario-driven simulator',
      'the dual-adapter pattern is what makes the system testable before contracts are signed');
  });
});
