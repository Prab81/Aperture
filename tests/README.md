# Aperture — automated regression suite

Runnable regression tests for `mocks/aperture-console.html`, the agentic loan
origination console blueprint. The mock is a single self-contained HTML file
with no build step; the suite boots it in **jsdom** and drives it the way an
assessor would — clicking real buttons, reading real rendered values.

---

## Running

```
npm install
npm test
```

Run a subset by passing a suite number or name fragment:

```
node tests/run.js 04            # documents only
node tests/run.js queue policy  # matches 02 and 06
```

`npm test` exits **non-zero if any test fails**, so CI can gate on it.
Set `NO_COLOR=1` to strip ANSI colour from the output.

**Requirements:** Node 18+ (developed against Node 24.12) and `jsdom`. No other
dependencies — the harness is hand-rolled.

---

## Current status

**115 tests · 108 passing · 7 failing.**

All 7 failures are **genuine defects in the mock**, not test bugs. They are
listed under [Known defects](#known-defects) below. The mock is not owned by
this suite and has deliberately not been modified. The failure set is
byte-identical across repeated runs (verified over 8 consecutive full runs) —
if the count or identity changes, something regressed.

---

## What each suite covers

| Suite | File | Focus |
|---|---|---|
| 01 · boot | `01-boot.test.js` | Clean boot with zero jsdom/console errors, all four script blocks executed, product selector as the landing screen, product catalogue counts derived from `CASES`, both theme blocks defining every state colour, theme toggle |
| 02 · work queue | `02-queue.test.js` | Per-product queue rendering and isolation, all nine lifecycle statuses driven through the real renderer, Process/Chase action gating, queue vitals recomputed from data, filter chips, concurrent dispatch |
| 03 · agent orchestration | `03-agents.test.js` | DAG validity, the phase-2 concurrency proof (overlapping windows *and* interleaved events), dependency ordering, terminal states, agent-completion accounting, evidence on every finding, the secured-product roster delta, edge geometry, auto-decline |
| 04 · document workspace | `04-documents.test.js` | Merged-bundle splitting, **page-range contiguity/completeness/non-overlap**, per-entity confidence and locators, the 0.75 review threshold, entity ↔ source-region round-trip, PII redaction and reveal, integrity checks on the tampered bundle |
| 05 · decision & memo | `05-decision.test.js` | Memo rendering against `out`, serviceability and policy tables, conflict register, fraud-hold and auto-decline lockout, decision recording and attribution, provenance |
| 06 · credit policy | `06-policy.test.js` | Rule library completeness and grouping, severity vocabulary, archive/restore round-trip, policy ingestion producing candidates, per-candidate confidence and clause citation, conflict flagging, back-test report, publish |
| 07 · application simulator | `07-simulator.test.js` | 240 draws across three products: verdict-class coverage, **NSR and UMI recomputed independently from the memo's own rows**, rule outcomes following from the figures, amounts inside advertised ranges, roster correctness, every archetype run end to end |
| 08 · accessibility | `08-a11y.test.js` | State conveyed by text not colour alone, status-pill shape markers, tab semantics, keyboard reachability and Enter/Space activation, focus indicator, `prefers-reduced-motion` guard |

### Traceability

| Suite | REQ | STORY |
|---|---|---|
| 01 · boot | REQ-040 (revised entry point) | — |
| 02 · work queue | REQ-060, 061, 062, 063, 066, 067 | STORY-090 (AC1, AC3, AC4, AC6, AC7), STORY-091 (AC1) |
| 03 · agent orchestration | REQ-004, 010, 043, 044, 064 | STORY-092 (AC2, AC3, AC4) |
| 04 · document workspace | REQ-070, 072, 073, 074, 075, 076, 077 | STORY-094 (AC2), STORY-095 (AC1, AC2, AC3, AC6, AC7), STORY-096 (AC1, AC2, AC3, AC6), STORY-097 (AC1, AC3, AC4), STORY-098 (AC1–AC5) |
| 05 · decision & memo | REQ-033, 043, 044, 064, 065, 081 | STORY-092 (AC4), STORY-093 (AC1, AC3), STORY-099 (AC7) |
| 06 · credit policy | REQ-080, 081, 083, 085, 086 | STORY-099 (AC1, AC2, AC4, AC5, AC6), STORY-100 (AC2–AC6), STORY-101 (AC2), STORY-102 (AC1–AC6) |
| 07 · application simulator | REQ-064 | STORY-092 (AC2, AC4) |
| 08 · accessibility | NREQ accessibility; TEST_SCENARIOS cross-cutting "Accessibility" row | STORY-090 (AC3) |

Scenario coverage from `docs/TEST_SCENARIOS.md`: S1 (`AP-2026-04903`), S2
(`04925`), S3 (`04871`), S4 (`04912`), S5 (`04888`), S6 (`04931`), S8 (`04920`),
S9 (`04937`) are all exercised by reference. S7 (self-employed) has no dedicated
seeded PL case in the mock; the closest analogue is `AP-2026-05018`.

---

## Known defects

Each of these is asserted as **correct behaviour** and therefore fails. Do not
"fix" a test by relaxing it — fix the mock, or accept the failure knowingly.

### 1. External-calls vital under-reports (suite 03)
`mocks/aperture-console.html:2165` — `apply()` increments `r.V.ex` only on
activity (`'a'`) events whose text matches
`/DVS|bureau|credit file|CDR|screening|AFSA|register/i`.

Cases that record register queries as **findings**, or word the activity
differently, report zero external calls. `AP-2026-05023` cites PPSR, NEVDIS and
Redbook; `AP-2026-05105` cites a Land Use Victoria title search, a CoreLogic
valuation and a Helia LMI quote; `AP-2026-05112` cites CoreLogic. All three show
**External calls: 0** on the processing view.

*Correct behaviour:* count an external call when one is made, from the event
itself (e.g. an explicit event kind or a per-finding flag) rather than by
keyword-matching prose.

### 2. Uploaded pages silently dropped (suite 04)
`mocks/aperture-console.html:1951–2079` — the separately-uploaded bundles do not
account for every uploaded page:

| Bundle | Uploaded | Classified | Gap |
|---|---|---|---|
| `B4` | 4 files / 12 pages | 4 docs / 10 pages | 2 pages of `payslips_combined.pdf` |
| `B6` | 4 files / 10 pages | 3 docs / 9 pages | a whole file (`payslip2.pdf`) |
| `B7` | 4 files / 8 pages | 3 docs / 7 pages | a whole file (`payslip_period25.pdf`) |

The case records contradict the workspace: `AP-2026-04920` (B6) and
`AP-2026-04931` (B7) both report "4 documents" in their `docint` findings while
the workspace lists 3.

*Correct behaviour:* STORY-095 AC3 requires every page of the source accounted
for; AC7 requires a page belonging to no recognised type to be **surfaced**, not
dropped. Merged bundles (B1, B3, B5) are correct and pass.

### 3. Decided cases cannot be reopened from the queue (suite 05)
`mocks/aperture-console.html:2359–2364` — `renderQueue()` re-implements the
action mapping already declared in the `ST` status model
(`aperture-console.html:825–834`) and the two disagree: `ST.APPROVED.act` and
`ST.DECLINED.act` are both `'Open'`, but the queue's `if/else` chain has no arm
for them and falls through to a disabled `—`.

Once an assessor records a decision, the case can no longer be opened from the
queue to review the written assessment it was decided on.

*Correct behaviour:* render `ST[c.st].act`, or add the missing arms.

### 4. The memo cites the wrong policy pack for non-PL products (suite 05)
`mocks/aperture-console.html:2550`, `2585–2586` — `renderDecision()` hardcodes
`au_unsecured_pl@2.3.0` into the "Policy evaluation" heading and
`unsecured_personal_loan@1.0.0` / `au_unsecured_pl@2.3.0` into the Provenance
table, for **every** case regardless of product.

`AP-2026-05105` is a residential mortgage assessed under
`au_resi_mortgage@3.1.0`; the case header (`#planlbl`) says so correctly, and
the memo on the same screen contradicts it. `AP-2026-05012` (AUTO,
`au_auto_secured@1.4.0`) is affected identically.

*Correct behaviour:* the written assessment must name the pack and plan the case
was actually pinned to, or the decision is not reproducible (REQ-081,
STORY-099 AC7, STORY-102 AC6).

### 5. Publishing a candidate corrupts the rule pack (suite 06)
`mocks/aperture-console.html:2725–2731` — three faults in one handler:

1. The published candidate stays in `CANDIDATES`, so it renders **twice** —
   once as an active rule and once as a still-pending candidate offering
   "Activate".
2. Every accepted candidate is pushed into `RULES[3]` ("Expenses and conduct")
   regardless of subject, so `SRV-007` (a serviceability rule) is filed under
   expenses. REQ-080 requires rules grouped by category.
3. The duplicate guard checks only `RULES[0]` (`!RULES[0].rs.some(...)`), so
   re-publishing the same candidate appends a **second copy** to the pack.

*Correct behaviour:* remove the candidate from the pending set, file it in the
category matching its identifier prefix, and guard against duplicates across the
whole pack.

### 6. Generated hard knockouts are presented as decidable (suite 07)
`mocks/aperture-console.html:2840` — `synth()` builds a knockout case whose
`out.end` is `'AUTO'` and whose memo reads "auto-declined at intake", but it
never sets the `auto` flag that `buildTimeline()` checks
(`aperture-console.html:2073`). The timeline therefore emits `'armed'` instead
of `'auto'`, so:

- the case lands in `APPROVAL`, not `AUTO`;
- **no** downstream agent is marked not-run — all 10 sit at `queued`;
- `renderDecision()` computes `locked = c.st==='FRAUD'||c.st==='AUTO'` → false,
  leaving **all four decision buttons enabled**.

An application that failed a hard policy knockout is offered to the assessor as
an approvable case. The seeded `AP-2026-04941` sets `auto:true` explicitly and
behaves correctly, so only simulator-generated knockouts are affected. Note also
the dead ternary `st: ko?'READY':'READY'` on that line, which suggests the
distinction was intended and lost.

*Correct behaviour:* REQ-064 / STORY-092 AC2 and AC4 — terminate at
`AUTO_DECLINED` without dispatching downstream agents, and keep it out of the
credit officer's action queue.

### 7. Section-nav tabs own no tab panels (suite 08)
`mocks/aperture-console.html:621–628` — the top-level nav declares
`role="tablist"` with five `role="tab"` buttons, but none carry `aria-controls`,
and the five `.screen` sections they switch between carry no `role="tabpanel"`.
A screen reader is told these are tabs and then finds no panel any of them owns.
The in-case tabs (`.ctab`) are wired correctly and pass.

*Correct behaviour:* WCAG 4.1.2 / ARIA APG tabs pattern — add `aria-controls`
and `role="tabpanel"`, or drop the tab roles and expose it as plain navigation.

---

## Observations (not asserted)

Real but lower-severity issues, deliberately left as notes rather than failing
tests:

- **NSR display rounding at the policy boundary.** `synthOut()` evaluates
  `SRV-001` against the raw ratio but prints it with `toFixed(2)`, so a true NSR
  of 1.0996 renders as "1.10" and is marked **fail** against a rule described as
  "≥ 1.10". Suites 07's assertions exclude exactly this half-digit band so they
  stay deterministic.
- **Memo confidence differs from the case confidence.** `synth()` calls
  `verdictOf(p)` twice — once in `synthAg()` and once in `synthOut()` — and the
  function randomises confidence with `RI()`. The `memo` agent's "Case
  confidence" finding therefore disagrees with `out.conf` shown in the
  verdict box.
- **Back-test is not a publication gate.** STORY-102 AC5 requires publication to
  be gated on a back-test having been run against the current change set; the
  mock enables **Publish** as soon as any candidate is accepted. The suite
  asserts only the documented behaviour (disabled until a candidate is
  accepted).
- **Header-only facsimile fields.** Roughly a third of extracted entities map to
  a `FAX` template header rather than a `row()`, so clicking them highlights
  nothing. Suite 04 asserts exactly-one-region for locatable fields and requires
  at least 60% of entities to be locatable, rather than pretending all are.

---

## Harness notes

`tests/harness.js` is dependency-free apart from jsdom.

- **`loadPage()`** boots the mock with `runScripts:'dangerously'` and
  `pretendToBeVisual:true`, capturing `jsdomError` and `console.error` into
  `page.errors`. Every suite ends by asserting that array is empty.
- **Layout stub.** jsdom has no layout engine, so every
  `getBoundingClientRect()` returns zeroes and `drawEdges()` bails on
  `if(!box.width)return` — the SVG stays empty and any edge assertion is
  vacuous. The harness installs a grid-derived rect stub so edge geometry is
  genuinely exercised (suite 03 asserts one real cubic path per declared edge,
  with no `NaN`).
- **`matchMedia` polyfill.** jsdom does not implement it; the mock uses it
  legitimately in the theme toggle. A minimal standards-shaped implementation is
  supplied so this reads as an environment gap, not a mock defect.
- **Determinism.** The recursive `requestAnimationFrame(loop)` executor is
  suppressed by name (everything else still uses rAF normally), and every
  `setInterval` is recorded and cleared after boot so `tickClock()` cannot
  advance case ages or inject new work mid-assertion.
- **`runCase(page, ref)`** drives a case's whole timeline synchronously through
  `apply()`, then mirrors what `loop()` does on completion (mark finished,
  re-render the decision pane and the queue).
- **Page reuse.** Each suite boots one page and reuses it; tests run in
  declaration order, and any test that mutates global state destructively
  restores it or is ordered last.
