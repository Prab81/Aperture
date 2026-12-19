# config/

The source of truth for Aperture's data: the agent plan, products, credit
policy, roles, integration ports and scenarios. The demonstrator console reads
it today; the production services (`core/`, `apps/api`) will read the same
files, so the demo and the product cannot disagree about what a rule says or
which agent depends on which.

| File | What it holds | Console constants |
|---|---|---|
| `plans/agent-graph.json` | The 13-step personal loan plan: agents, model tier, dependencies, run order, the collateral agent added for secured products, display phases | `AGENTS` `EDGES` `DEPS` `ORDER` `COLLAT` `PHASES` |
| `products/catalogue.json` | Products a borrower applies for, offerings a lender licenses, bundle discounts, the case status model, regulatory obligations | `PRODUCTS` `OFFERINGS` `TIERS` `COMBOS` `ST` `OBLIG` |
| `policy_packs/au_unsecured_pl.json` | Active credit rules by category, and candidate rules awaiting accept → back-test → publish | `RULES` `CANDIDATES` `SEVS` |
| `access/roles.json` | Roles, approval limits and scopes | `ROLES` |
| `integrations/ports.json` | How Aperture authenticates to each external port, and which agent uses which port | `PORTAUTH` `AGENT_PORT` |
| `scenarios/cases-unsecured.json` | The scripted personal loan cases, including every agent step shown in the demo | `CASES` |
| `scenarios/cases-secured.json` | Scripted vehicle and home loan cases | `SEC` |
| `scenarios/document-bundles.json` | Uploaded bundles, split documents, extracted fields and integrity checks; statement merchants | `BUNDLES` `MERCH` |
| `scenarios/demo-users.json` | Demo personas and the simulated identity provider | `USERS` `IDP` |
| `scenarios/simulator-pools.json` | Names, occupations, purposes, channels, archetype weights, employers, banks and addresses for generated applications | `FIRST` `LAST` `OCCS` `PURP` `CHANS` `ARCH` `EMPLOYERS` `BANKS` `STATES` `STREETS` |

## Changing a value

1. Edit the JSON.
2. `npm run sync:config` — writes the value into the marked
   `/* @config:NAME … */` block in `mocks/aperture-console.html`.
3. `npm test` — suite 14 fails if the console and config/ differ, or if an
   edit breaks the plan (an agent depending on one that runs later), reuses a
   rule id, or points a scenario at an unknown agent or status.
4. `npm run build:site` before deploying — the site's CSP pins a hash of
   every inline script, and the hashes change with the data.

Never edit a generated block in the console by hand; the next sync overwrites it.

## Field names

The policy pack and the agent list use full field names. Most other files keep
the short keys the console uses (`n` name, `l` label, `k` CSS class,
`st` status, `ag` agent steps). `tools/config-map.js` lists every mapping, and
each one is checked to round-trip exactly.

Agent steps in a scenario are `[kind, text, detail?, evidence?]` where kind is
`a` activity, `f` finding, `c` conflict or `x` flag.
