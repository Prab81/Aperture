'use strict';
/* 14 — config/ is the source of truth, and it is internally consistent.

   The console carries generated copies of the config values (see
   tools/sync-config.js). These tests fail if the copies drift from config/,
   and check the things a hand edit to the JSON is most likely to break:
   an agent depending on one that runs after it, a rule id used twice, a
   scenario naming an agent or status that does not exist. */

const fs = require('fs');
const path = require('path');
const { suite, test, loadPage, eq, ok } = require('./harness');
const MAP = require('../tools/config-map');
const { render, PAGE } = require('../tools/sync-config');

const ROOT = path.resolve(__dirname, '..');
const cfg = f => JSON.parse(fs.readFileSync(path.join(ROOT, 'config', f), 'utf8'));

const plan = cfg('plans/agent-graph.json');
const cat = cfg('products/catalogue.json');
const policy = cfg('policy_packs/au_unsecured_pl.json');
const unsecured = cfg('scenarios/cases-unsecured.json').cases;
const secured = cfg('scenarios/cases-secured.json').cases;

suite('14 · config source of truth', () => {

  test('the console matches config/ — run npm run sync:config if this fails', () => {
    const html = fs.readFileSync(PAGE, 'utf8');
    ok(render(html) === html, 'mocks/aperture-console.html has drifted from config/');
  });

  test('the running page holds exactly the config values', async () => {
    const page = await loadPage();
    // The case lists and document bundles become working state once the
    // console boots (cases are tagged and queued, bundles are generated for
    // the remaining cases), so they are covered by the drift check above
    // rather than compared live.
    const LIVE_STATE = new Set(['CASES', 'SEC', 'BUNDLES']);
    const files = {};
    for (const e of MAP) {
      if (LIVE_STATE.has(e.name)) continue;
      const file = files[e.file] = files[e.file] || JSON.parse(fs.readFileSync(path.join(ROOT, e.file), 'utf8'));
      eq(page.json(e.name), e.map.toMock(file[e.key], file), e.name + ' in the page differs from ' + e.file + '#' + e.key);
    }
  });

  test('every agent in the plan has a unique id', () => {
    const ids = plan.agents.map(a => a.id).concat(plan.collateralAgent.id);
    eq(new Set(ids).size, ids.length, 'duplicate agent id');
  });

  test('dependencies and edges only name known agents', () => {
    const known = new Set(plan.agents.map(a => a.id));
    for (const [a, b] of plan.edges) ok(known.has(a) && known.has(b), `edge ${a} → ${b} names an unknown agent`);
    for (const [a, deps] of Object.entries(plan.dependsOn)) {
      ok(known.has(a), 'dependsOn has unknown agent ' + a);
      for (const d of deps) ok(known.has(d), `${a} depends on unknown agent ${d}`);
    }
  });

  test('the run order covers every automated agent once and respects dependencies', () => {
    const automated = plan.agents.filter(a => a.modelTier !== 'HUMAN').map(a => a.id);
    eq([...plan.order].sort(), [...automated].sort(), 'order must list each automated agent exactly once');
    const pos = Object.fromEntries(plan.order.map((id, i) => [id, i]));
    for (const [a, deps] of Object.entries(plan.dependsOn)) {
      for (const d of deps) ok(pos[d] < pos[a], `${a} runs at step ${pos[a]} but depends on ${d} at step ${pos[d]}`);
    }
  });

  test('the assessor decision is a human step — no model decides the loan', () => {
    const human = plan.agents.filter(a => a.modelTier === 'HUMAN');
    eq(human.map(a => a.id), ['human'], 'exactly one human decision step');
    ok(plan.edges.some(([a, b]) => a === 'memo' && b === 'human'), 'the credit memo feeds the human decision');
  });

  test('rule ids are unique across active rules and candidates', () => {
    const ids = policy.rules.flatMap(c => c.rules.map(r => r.id)).concat(policy.candidates.map(r => r.id));
    eq(new Set(ids).size, ids.length, 'duplicate rule id');
  });

  test('every rule uses a known severity and every candidate a known category', () => {
    const sev = new Set(policy.severities);
    const cats = new Set(policy.rules.map(c => c.category));
    for (const r of policy.rules.flatMap(c => c.rules).concat(policy.candidates)) {
      ok(sev.has(r.severity), `${r.id} has unknown severity ${r.severity}`);
    }
    for (const r of policy.candidates) ok(cats.has(r.category), `${r.id} targets unknown category`);
  });

  test('catalogue offerings, bundles and products agree', () => {
    const products = new Set(Object.keys(cat.products));
    for (const k of Object.keys(cat.offerings)) ok(products.has(k), 'offering for unknown product ' + k);
    for (const b of cat.bundleLabels) for (const l of b.lines) ok(products.has(l), `bundle ${b.n} names ${l}`);
  });

  test('scenarios use known statuses, agents and products', () => {
    const statuses = new Set(Object.keys(cat.statuses));
    const agents = new Set(plan.agents.map(a => a.id).concat(plan.collateralAgent.id));
    const refs = new Set();
    for (const c of unsecured.concat(secured)) {
      ok(!refs.has(c.ref), 'duplicate case ref ' + c.ref); refs.add(c.ref);
      ok(statuses.has(c.st), `${c.ref} has unknown status ${c.st}`);
      for (const a of Object.keys(c.ag || {})) ok(agents.has(a), `${c.ref} scripts unknown agent ${a}`);
    }
    for (const c of secured) ok(cat.products[c.pr] && cat.products[c.pr].secured, `${c.ref} is not a secured product`);
    for (const c of unsecured) ok(!(c.ag || {}).collat, `${c.ref} is unsecured but scripts the collateral agent`);
  });
});
