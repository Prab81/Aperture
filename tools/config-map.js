'use strict';
/* ═══════════════════════════════════════════════════════════════════════
   Which config value feeds which constant in the console.

   config/ is the source of truth. The console stays a single self-contained
   file (the Artifact host, the jsdom suite and the site build all need that),
   so each value below is written into a marked block in
   mocks/aperture-console.html by tools/sync-config.js.

   Most values are copied as they are. Where the console uses short keys or
   positional arrays, the config uses named fields and `toMock` converts back.
   Every entry must round-trip exactly: toMock(toConfig(x)) deep-equals x.
   ═══════════════════════════════════════════════════════════════════════ */

const PLAN = 'config/plans/agent-graph.json';
const CATALOGUE = 'config/products/catalogue.json';
const POLICY = 'config/policy_packs/au_unsecured_pl.json';
const ACCESS = 'config/access/roles.json';
const PORTS = 'config/integrations/ports.json';
const CASES = 'config/scenarios/cases-unsecured.json';
const SECURED = 'config/scenarios/cases-secured.json';
const BUNDLES = 'config/scenarios/document-bundles.json';
const POOLS = 'config/scenarios/simulator-pools.json';
const USERS = 'config/scenarios/demo-users.json';

const same = { toConfig: v => v, toMock: v => v };

const agent = {
  toConfig: a => ({ id: a.id, name: a.n, gridColumn: a.c, gridRow: a.r, modelTier: a.t }),
  toMock: a => ({ id: a.id, n: a.name, c: a.gridColumn, r: a.gridRow, t: a.modelTier }),
};

/* RULES rows: [id, name, expression, severity, source, active(1|0)] */
const rules = {
  toConfig: cats => cats.map(c => ({
    category: c.c,
    rules: c.rs.map(([id, name, expression, severity, source, active]) =>
      ({ id, name, expression, severity, source, active: active === 1 })),
  })),
  toMock: cats => cats.map(c => ({
    c: c.category,
    rs: c.rules.map(r => [r.id, r.name, r.expression, r.severity, r.source, r.active ? 1 : 0]),
  })),
};

/* CANDIDATES rows: [id, name, expression, severity, citation, confidence,
   reviewNote, index of the RULES category it would join]. The config names
   the category instead of indexing it, so reordering categories cannot
   silently file a rule in the wrong place. */
const candidates = {
  toConfig: (rows, file) => rows.map(([id, name, expression, severity, citation, confidence, reviewNote, cat]) => ({
    id, name, expression, severity, citation, confidence, reviewNote,
    category: file.rules[cat].category,
  })),
  toMock: (rows, file) => rows.map(r => {
    const cat = file.rules.findIndex(c => c.category === r.category);
    if (cat < 0) throw new Error(`candidate ${r.id}: unknown category "${r.category}"`);
    return [r.id, r.name, r.expression, r.severity, r.citation, r.confidence, r.reviewNote, cat];
  }),
};

const occupations = {
  toConfig: rows => rows.map(([occupation, incomeMinK, incomeMaxK]) => ({ occupation, incomeMinK, incomeMaxK })),
  toMock: rows => rows.map(o => [o.occupation, o.incomeMinK, o.incomeMaxK]),
};
const archetypes = {
  toConfig: rows => rows.map(([archetype, weight]) => ({ archetype, weight })),
  toMock: rows => rows.map(a => [a.archetype, a.weight]),
};

/* name = constant in the console · file#key = where it lives in config/ */
module.exports = [
  // agent graph — the execution plan for the unsecured personal loan
  { name: 'AGENTS', file: PLAN, key: 'agents', map: { toConfig: v => v.map(agent.toConfig), toMock: v => v.map(agent.toMock) } },
  { name: 'EDGES', file: PLAN, key: 'edges', map: same },
  { name: 'DEPS', file: PLAN, key: 'dependsOn', map: same },
  { name: 'ORDER', file: PLAN, key: 'order', map: same },
  { name: 'COLLAT', file: PLAN, key: 'collateralAgent', map: agent },
  { name: 'PHASES', file: PLAN, key: 'phases', map: same },

  // products, the commercial catalogue, the case status model
  { name: 'PRODUCTS', file: CATALOGUE, key: 'products', map: same },
  { name: 'OFFERINGS', file: CATALOGUE, key: 'offerings', map: same },
  { name: 'TIERS', file: CATALOGUE, key: 'bundleTiers', map: same },
  { name: 'COMBOS', file: CATALOGUE, key: 'bundleLabels', map: same },
  { name: 'ST', file: CATALOGUE, key: 'statuses', map: same },
  { name: 'OBLIG', file: CATALOGUE, key: 'obligations', map: same },

  // credit policy pack
  { name: 'SEVS', file: POLICY, key: 'severities', map: same },
  { name: 'RULES', file: POLICY, key: 'rules', map: rules },
  { name: 'CANDIDATES', file: POLICY, key: 'candidates', map: candidates },

  // access and integrations
  { name: 'ROLES', file: ACCESS, key: 'roles', map: same },
  { name: 'PORTAUTH', file: PORTS, key: 'portAuth', map: same },
  { name: 'AGENT_PORT', file: PORTS, key: 'agentPorts', map: same },

  // scenarios — demo and test data, and the replay source for scripted agents
  { name: 'CASES', file: CASES, key: 'cases', map: same },
  { name: 'SEC', file: SECURED, key: 'cases', map: same },
  { name: 'BUNDLES', file: BUNDLES, key: 'bundles', map: same },
  { name: 'MERCH', file: BUNDLES, key: 'merchants', map: same },
  { name: 'USERS', file: USERS, key: 'users', map: same },
  { name: 'IDP', file: USERS, key: 'identityProvider', map: same },
  { name: 'FIRST', file: POOLS, key: 'firstNames', map: same },
  { name: 'LAST', file: POOLS, key: 'lastNames', map: same },
  { name: 'OCCS', file: POOLS, key: 'occupations', map: occupations },
  { name: 'PURP', file: POOLS, key: 'purposes', map: same },
  { name: 'CHANS', file: POOLS, key: 'channels', map: same },
  { name: 'ARCH', file: POOLS, key: 'archetypes', map: archetypes },
  { name: 'EMPLOYERS', file: POOLS, key: 'employers', map: same },
  { name: 'BANKS', file: POOLS, key: 'banks', map: same },
  { name: 'STATES', file: POOLS, key: 'states', map: same },
  { name: 'STREETS', file: POOLS, key: 'streets', map: same },
];
