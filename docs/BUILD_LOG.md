# Build Log — Aperture

**Purpose.** A running, append-only record of what has actually been built, in what order, and what state it is in. `CONTEXT.md` records *why* decisions were made; this file records *what exists*. Read this first when picking up the project cold.

**Convention.** Newest session at the bottom. Every entry states: what was built, what was verified, and what is explicitly not done yet.

---

## Session 1 — 2026-07-25 — Blueprint

**Built (documentation only, no application code)**

| Artefact | Content |
|---|---|
| `docs/PRD.md` | 7 goals, 45 requirements, 5 personas, Australian regulatory obligation map, success metrics, 6 open questions |
| `docs/ARCHITECTURE.md` | Event-sourced kernel, 13-agent roster with contracts, execution graph, deterministic policy engine, 8 integration ports, 5-provider LLM gateway, repo layout, data model |
| `docs/STORIES.md` | 48 stories, 8 epics (A–H), 3 milestones |
| `docs/TEST_SCENARIOS.md` | 9 scenarios doubling as sales demos and regression tests |
| `docs/CONTEXT.md` | 7 decision entries with rejected alternatives |
| `docs/CHANGELOG.md` | v0.1.0 |
| `mocks/aperture-mission-control.html` | Interactive single-case console mock |

**Environment verified.** Ollama at `localhost:11434` (`gpt-oss:20b`, `qwen3:30b`, `qwen3-coder:30b`, `qwen2.5:14b-instruct`, `gemma4`). Node 24.12. Python 3.11.15 via uv (system 3.14 too new for the FastAPI wheel ecosystem). Claude CLI present.

**Key decisions.** Market AU/NZ. v1 reference product unsecured personal loan. Next.js + FastAPI. Event-sourced core. Policy arithmetic deterministic — LLMs never compute the deciding number. Evidence citation enforced at the runtime layer. Fraud agent adversarial with standing to dissent.

**Not done.** No application code. No kernel, no agents, no API.

---

## Session 2 — 2026-07-25 — Mock design refinement

**Built.** Design pass over the mock. No spec changes.

- Fixed a genuinely broken light theme — running state resolved to near-white on white. Light is now a full re-tune with dedicated `--run-bg` / `--wait-bg` / `--done-bg` / `--flag-bg` per theme.
- Replaced colour-only agent state (WCAG 1.4.1 failure) with labelled state chips.
- Stateful graph edges: dormant → animated flow → settled, driven by real agent state.
- Agent inspector — click a node, read what it concluded and cited.
- Pre-run case brief replacing twelve grey boxes reading "idle".
- Vitals hierarchy; confidence converges as evidence lands rather than appearing fully formed.

**Verified.** Headless jsdom: clean init and full-timeline playback, 13/13 agents, 8/8 obligations, edge state transitions correct (4 live edges during phase 2 — the concurrency proof).

**Not done.** Still a single-case replay demo — the fundamental framing problem, corrected next session.

---

## Session 3 — 2026-07-26 — Queue-first origination floor

**Trigger.** User critique: *"In the world of lending you won't have a dropdown you select and then run a case — that's post-event playback, which is not the right way to represent."* Correct, and a category error in the original design.

**Spec changes**

- REQ-040 **[REVISED]** — case processing view is a drill-down, not the entry point.
- REQ-060–067 added — work queue, 9 lifecycle states, parallel dispatch, auto-decline, fraud hold.
- REQ-070–078 added — upload link, document portal, bundle splitting, two-level confidence, field provenance, redaction, document fraud checks.
- REQ-080–086 added — rule library, policy document ingestion, conflict detection, back-test gate.
- Epic I (9 stories, 090–098) and Epic J (4 stories, 099–102) created. STORY-014, 015, 050 revised.

**Built.** `mocks/aperture-console.html` — full rebuild, replacing the single-case mock.

| Surface | State |
|---|---|
| Work queue | 12 seeded applications, 9 statuses, live clock, arrivals mid-session, parallel dispatch with per-case progress |
| Case processing | Agent graph, live event stream, agent inspector, per-case vitals |
| Documents | Merged-scan splitting, per-document classification confidence, per-entity extraction confidence, field↔source highlighting, PII redaction with entitled reveal, integrity checks |
| Decision | Credit memo, serviceability, policy results, conflict register, decision capture; locked for fraud hold and auto-decline |
| Credit policy | 32 rules across 6 categories, archive/restore, policy PDF ingestion → 6 candidate rules with clause citations, conflict detection, back-test gate, publish |

**Verified.** jsdom: 3 concurrent dispatches; all 8 processable cases to correct terminal states; document deep-dive from the graph node; entity→source highlighting; fraud-hold and auto-decline both un-decidable; auto-decline dispatches 1 of 13 agents; full policy flow.

**Not done.** Single product only. No application intake. No document portal as a standalone surface.

---

## Session 4 — 2026-07-26 — Product suite, intake and portal

**Trigger.** User asked for realistic integration into a lender's existing operation, extension to the full product suite, manual application creation, a document portal, and a randomising application simulator.

**Built**

**Product suite** — `PRODUCTS` config drives roster, policy pack and evidence schedule. A product is a roster delta, never an engine fork.

| Product | Status | Roster |
|---|---|---|
| Personal Loan (unsecured) | Live | 12 nodes |
| Vehicle & Asset Finance (secured) | Live | 13 nodes — adds Collateral & Security |
| Home Loan (secured, residential) | Live | 13 nodes |
| Business Lending | Policy pack in development, card disabled | — |

- Product selector is now the landing screen; queue is scoped to the selected product with a change-product chip.
- `roster()` / `edgesOf()` / `depsOf()` / `orderOf()` make the graph, timeline and edge rendering product-aware.

**Secured cases (7 added)** — Ellis (clear PPSR, LVR 78%, APPROVE) · Farouk (Macquarie encumbrance + LVR 107%, REFER restructure) · Doherty (NEVDIS statutory write-off, DECLINE security ineligible) · Lattier (awaiting docs) · Castellano (LVR 88%, LMI capitalised, APPROVE WITH CONDITIONS) · Reid (12% valuation shortfall, REFER reduced advance) · Mehta (awaiting contract exchange).

**Application intake** — `sc-new`: manual capture plus a **simulator** generating a complete randomised applicant. Eight weighted archetypes (clean, undisclosed, weak income, poor credit, conduct, hardship, fraud, knockout). Serviceability is genuinely *computed* — amortisation, NSR, UMI, DTI — from generated evidence, not scripted. Loan amount derives from income so ratios land in plausible bands.

**Document portal** — `sc-portal`: per-case single-use expiring link, outstanding-items list, upload surface. Three uploads against an `AWAITING` case completes the bundle, flips it to `READY`, and synthesises its agent script if it lacked one.

**Verified.** jsdom, all clean: 4 product cards (1 disabled) · per-product queues (PL 11 / AUTO 4 / HOME 3) · collateral node present in secured graphs, 14/14 agents, 6 collateral findings · all 4 secured outcomes correct · 40 simulator draws produced 5 distinct verdict classes, 38/40 unique names, 40/40 unique income+amount pairs · simulated case runs end to end with computed NSR · new-application flow adds to queue · portal upload transitions AWAITING → READY.

**Not done.** Gap items identified but not yet specified or built — see Session 5.

---

## Session 5 — 2026-07-26 — Integration gap analysis

**Trigger.** User asked what else a real lender needs for the workflow to integrate with their existing operation and stay straight-through with a human only at decisioning.

**Gap analysis produced.** Two classes.

*STP-blockers — without these a human re-keys somewhere:*

1. Channel ingestion — Australian brokers submit LIXI2 CAL XML via aggregators (AFG, Connective, Simpology). No inbound contract exists.
2. Post-decision fulfilment — contract generation, e-signature, settlement instructions, core banking account creation. Approval currently terminates in a PDF.
3. Existing customer and total relationship exposure — every applicant is treated as a stranger.
4. Delegated lending authority — `REFER` has no destination, no authority matrix, no escalation ladder.
5. Pricing and counter-offer issuance — counter-offers are recommended with no mechanism to issue them.
6. Consent and disclosure orchestration — CDR consent lifecycle (90-day re-consent, withdrawal, deletion), credit guide and proposal disclosure timing.

*Adoption and governance — what a board asks before signing:*

7. Shadow → assist → auto adoption ladder. No lender switches on AI decisioning cold.
8. Fairness and disparate impact monitoring. Credit decisioning is high-risk AI.
9. Model risk management — APRA CPS 230 / CPG 235: model inventory, drift, champion/challenger, override-rate tracking.
10. Vulnerability and financial abuse detection.
11. Degraded mode — bureau outage without halting origination.

**Specified.** REQ-090–118 (29 requirements) across three new PRD sections; Epics K, L, M with STORY-110–139 (30 stories). Story total 61 → **91**. Authored by subagent against a brief derived from the gap analysis above.

Three judgements worth preserving: citations were only used where they could be stood behind (credit guide provisions, PPSR perfection timeframes and the comparison rate method were described as obligations with configurable values rather than given invented section numbers); broker quality scoring is walled off from individual credit decisions; and joint-applicant communications are separable as a **safety** requirement, because a shared portal view on a joint application is a real risk to someone leaving a violent relationship.

**Not built.** Epics K, L and M are specification only — no implementation in the mock.

---

## Session 6 — 2026-07-26 — Node legibility and the agent detail drawer

**Trigger 1.** User flagged the node top-right corner as confusing. It was: a findings count (`2 ✓`) and the model tier (`FAST`) occupying the same 40px corner, overlapping, with no legend. `✓` read as "verified" rather than "count"; `FAST` read as a speed setting rather than a model class.

**Built.**
- Corner cleared. Findings now render as a **tally** along the node footer — one bar per finding, conflicts and flags as a red triangle so the signal carries by shape, not colour alone. Label reads `4 findings · 1 flagged`.
- Empty states say something: `working…`, `no findings yet`, `not dispatched`, `awaiting you`.
- Legend added to the graph pane header.
- **Model tier moved to the inspector** in plain words — `balanced model tier`, `deterministic — no model inference`. It is a technical-buyer question asked once, not a glanceable fact for an assessor.

**Trigger 2.** User asked for the ability to zoom into detail behind each node — valuation results, title search, bureau file — reachable from the flow, not as a tab per item.

**Built.** A **detail drawer**: slide-over panel, scrim, Esc and click-outside to close, opened from an expand button in the agent inspector. Same pattern as the documents deep-dive, but overlaying the flow rather than consuming a tab. Document Intelligence keeps its full tab (it is a workspace, not a readout); everything else opens the drawer.

Nine renderers:

| Agent | Detail surface |
|---|---|
| Credit Bureau | File summary tiles, accounts table with **24-month RHI grid**, adverse register, enquiry list, request provenance and permissible purpose |
| Collateral & Security | Asset/property block, valuation with comparables; **AUTO** adds PPSR certificate with secured-party table and NEVDIS status, **HOME** adds title search with dealings |
| Identity & KYC | DVS match matrix per document, biometric, screening lists with candidate counts and top scores against the 0.70 threshold |
| Banking & Expense | CDR consent block with expiry and deletion obligation, accounts, expense categorisation bars, conduct signals against thresholds |
| Serviceability & Policy | Computation walkthrough, full rule evaluation with near-misses |
| Risk Scoring | Outcome tiles, score attribution waterfall with signed contributions |
| Income Verification | Source independence table, assessable income build-up |
| Fraud & Integrity | Cross-consistency matrix grid, adjudication trace |

Detail is generated deterministically from a hash of the case reference, so the same case shows the same integration payload every time it is opened — verified by test.

**Verified.** jsdom: all 9 renderers open across PL, AUTO and HOME with no errors; 72 RHI cells across 3 accounts; legend present; scrim-click and Esc both close; drawer closed by default on opening a case; detail payload byte-identical across regeneration and different between cases.

**Not done.** Detail drawers are read-only. No correction or override from the drawer yet.

---

## Session 7 — 2026-07-26 — Test suite, real source documents, correction & re-derivation

### Test automation (subagent-built, 9 suites)

`npm install && npm test`. Harness stubs `getBoundingClientRect` from the grid (jsdom has no layout engine, so without it `drawEdges` bails and edge assertions are vacuous) and polyfills `matchMedia`.

The suite was written against the documentation and **found 7 genuine defects**, none of which it patched:

| # | Defect | Fix |
|---|---|---|
| 1 | External-calls vital counted only a keyword regex, missing PPSR, NEVDIS, CoreLogic, Helia, title search | Broadened detection |
| 2 | B4/B6/B7 classified fewer pages than were uploaded — B6 and B7 dropped an entire payslip, contradicting their own "4 documents" findings | Added the missing documents; split B4's combined file into two uploads |
| 3 | Decided cases were unreachable — the queue's action switch had drifted from the `ST` status model | Queue now derives the action from `ST` |
| 4 | Memo hardcoded `au_unsecured_pl@2.3.0` for every product — a HOME case's header and its memo contradicted each other on screen | Pack and plan read from the product |
| 5 | Publish corrupted the rule pack: candidates stayed pending, all landed in one category, duplicate guard checked only the first | Candidates declare a category; guard spans the pack; published set |
| 6 | **Generated hard knockouts reached `APPROVAL` with all four decision buttons live** — `synth()` never set the `auto` flag `buildTimeline()` checks | `auto` flag set from the knockout |
| 7 | `role="tab"` without `aria-controls`; screens had no `role="tabpanel"` | Wired both |

Two tests encoded the pre-fix behaviour of the STORY-102 AC5 back-test gate. Those were made **stricter**, not looser — the gate is now actually asserted.

### Real source documents

The facsimiles rendered extracted values as a label/value list, which defeats the purpose of provenance. Replaced with document layouts: a payslip with earnings, deductions and YTD tables; a bank statement with generated transaction lines where the salary credits and the unmatched $420 debit are individually highlightable; a licence card; an ATO Notice of Assessment; a platform earnings summary. Paper stays paper in both themes — a scan does not invert when the operator switches to dark mode.

### Correction & re-derivation (Q1 correctable · Q2 all surfaces · Q3 re-derive)

Five surfaces accept corrections: **entity** (confirm / correct / reject), **document reclassification**, **screening adjudication**, **bureau dispute**, **policy override**.

A correction never mutates. It appends a supersession, invalidates the transitive dependency closure of the corrected agent, and re-runs it. Correcting Okonkwo's Gross YTD from $68,412 to $61,200 moves assessable income $5,842 → $5,226, NSR 1.31 → 1.11, invalidates `income, fraud, serv, risk, memo` — and leaves the bureau pull and identity verification untouched, because neither depended on the payslip.

### Serviceability is now computed, never stored

The suite caught the most important defect of the session: **authored NSR values did not reconcile to their own component rows in nine of eleven seeded cases.** Sarah Mitchell's uncommitted income was out by $764; Marcus Chen's by $100.

The durable fix was not to patch the fixtures. Every displayed ratio is now derived from the assessment's component rows at render, at boot and after every correction, and **narrative text quoting a ratio is rewritten from the computed value**, so prose and arithmetic cannot drift apart again. Chloe Baker's assessed expenses were raised to the level her own conduct findings imply, so she still fails serviceability for a reason that computes.

### Specified

Epic N — Correction & Re-derivation, STORY-140–145. Story total **91 → 97**.

**Verified.** `npm test` — **129 tests, 129 passing**, including a new 14-test suite that independently recomputes NSR from the memo rows and asserts the dependency closure is exact.

**Not done.** Override authority is ungoverned and visibly marked so until STORY-121. Re-derivation re-runs the whole closure rather than skipping agents whose inputs did not change (STORY-141 AC4). Epics K, L and M remain specification only.

---

## Session 8 — 2026-07-26 — Document fidelity, synthesised bundles, rule authoring

### Document fidelity

The facsimiles were structurally too thin to read as real documents. Rebuilt against Australian conventions, with synthetic data throughout:

| Document | What it now carries |
|---|---|
| **Payslip** | Earnings split this-pay / year-to-date with hours and rate, deductions, a boxed net pay, superannuation with fund name and member number at the 11.5% guarantee, leave accruals across annual / personal / long service, and the Fair Work Regulations 2009 note that must appear on every Australian payslip |
| **Bank statement** | Summary box before the ledger (opening, credits, debits, closing), statement number and page count, a three-month running ledger with EFTPOS and direct-debit lines, interest rate and fee footer, 30-day discrepancy notice |
| **Driver licence** | State name in full, family and given names separated as the card does, licence and card numbers, class and conditions, signature strip |
| **Notice of Assessment** | ATO letterhead with postal address, TFN, sequence and assessment type, the full ladder — taxable income → tax → Medicare levy → surcharge → total → PAYG credits → result — and the s174 issuing note |
| **Platform statement** | Month-by-month gross / service fee / net, GST registration, and the note that partners are contractors responsible for their own tax and super |

Paper stays paper in both themes — a scan does not invert when the operator switches to dark mode.

### Synthesised document bundles

A simulated application previously borrowed one of the seven seeded bundles, so the Documents tab showed someone else's employer and figures behind a generated name. `synthBundle()` now generates a bundle **about the applicant**: employer drawn from a per-occupation pool, ABN, address and BSB in the applicant's state, payslip figures derived from the generated income, two sequential payslips, a bank statement, a licence, and a Notice of Assessment about half the time.

Roughly 45% arrive as a single merged scan, in which case page ranges are renumbered into one contiguous span across the file. Some fields are deliberately generated below the 0.75 review threshold so the correction path has something to act on. Tampered archetypes propagate through to failing integrity checks and a mismatched salary payer.

The document portal now synthesises a bundle when uploads complete a case that had none.

### Manual rule authoring

The rule library is now configurable by hand, not only by ingestion:
- **+ New rule** — identifier, category, severity, plain-language description, expression and citation. Severity and category are constrained choices; a rule with an invented severity would evaluate to nothing, and the engine is only deterministic if the vocabulary is closed.
- **✎ Edit** on any rule — description, expression and severity, with the original shown alongside and an `edited` badge until published.
- Duplicate identifiers are refused across the whole pack.
- Both routes go through the **same accept → back-test → publish gate** as ingested candidates. A rule a credit manager types is no easier to ship than one extracted from their policy document.

### Parallel UI

Option B commissioned as a separate file (`mocks/aperture-console-b.html`) sharing the data and engine layer, redrawing every pixel of presentation. Two candidates over one engine keeps the comparison about design rather than about two different products.

**Verified.** `npm test` — 129 passing, unchanged. Plus targeted runs: synthesised bundles reconcile pages to files and carry the correct applicant name; rule authoring publishes into the right category, refuses duplicates, and applies edits in place after back-test.

---

## Session 9 — 2026-07-26 — Option B, the parallel UI

Both candidates now exist and run side by side. **Neither has been chosen; one should be deleted after the decision.**

| | **Option A** — `mocks/aperture-console.html` | **Option B** — `mocks/aperture-console-b.html` |
|---|---|---|
| Identity | Dark instrument console | Light credit dossier |
| Display face | `system-ui` | **Constantia** → Sitka Text → Cambria |
| UI face | `system-ui` | **Corbel** → Candara → Segoe UI Variable |
| Monospace | Leads the interface | Demoted to references, expressions, event names |
| Navigation | Top tab bar | Persistent left rail that changes register on entering a case |
| Agent view | Horizontal 5-column SVG graph | Vertical ledger grouped by phase, expanding in place |
| Agent state | Labelled chip | Glyph + word + meter |
| Ground | Near-black, brass accent | Warm paper, indigo accent |

**Shared by design.** The data and engine layer is common: `buildTimeline`, `servCalc`, `dependents`, `applyCorrection`, `synthBundle` verified **byte-identical** across both files. Two candidates over one engine keeps the comparison about design; if the logic differed, the winner would be whichever happened to have the better fixtures.

**Kept deliberately in B rather than redrawn:** the source-document facsimiles verbatim, including paper not inverting in dark mode — the artefact the applicant submitted is data, and redesigning it defeats the only thing provenance exists for. Also the shape-coded findings marks, the status vocabulary and the compliance copy, all of which are product decisions rather than presentation.

**The real trade-off to judge.** B states dependencies in words ("waiting on Intake, Banking" → "inputs ready") instead of drawing edges, and its vertical ledger runs ~1,450px for 12 agents where A's graph fits one screen. B is more legible and far better for screen readers; A shows parallelism at a glance, which is the single most persuasive thing in a demo. That is the decision, and it is not obvious.

**Caveats.** Nobody has looked at B with eyes — the preview pane renders files outside the project as static snapshots, so geometry and computed styles were verified programmatically rather than visually. B's `drawEdges` is now a no-op retained only because `loop` calls it.

**Verified.** Option A: `npm test` 129 passing, unmodified. Option B: independent boot with no errors; 4 products; per-product queues; all four sampled cases to correct terminal states; 13-node secured vs 12-node unsecured roster; 5-document split with 13 entities and 39 correction controls; fraud-hold and auto-decline both fully locked; rule library with authoring and editing present; theme overrides in both directions; reduced-motion guard.

**Not done.** No visual review of B. Test suite targets A only — a shared suite parameterised over both files would be the right next step if both are kept for long.

---

## Session 10 — 2026-07-26 — Option A selected, Option B removed

**Decision.** Option A — the dark instrument console — is the UI. `mocks/aperture-console-b.html` deleted; its published artefact remains reachable if the decision is revisited. Rationale recorded in `CONTEXT.md`.

The deciding factor was the agent graph. Option B stated dependencies in words, which read better and was materially stronger for screen readers, but gave up the at-a-glance picture of parallelism — and for a product sold on *"you can see the machine thinking"*, that picture is the argument rather than decoration.

**Carried forward as open items, not lost:**
- **Accessibility of the graph form** is now the acknowledged weakness. Option B was better here. Option A should gain a non-visual equivalent — a textual "waiting on / inputs ready" summary per node — before any accessibility audit.
- Two of B's ideas remain portable if density becomes a problem in pilot: demoting monospace to references and expressions only, and a left rail that changes register on entering a case.

**State of the build.** One mock, `mocks/aperture-console.html`. `npm test` — **129 passing**. Documentation: PRD (118 requirements), STORIES (97 across 14 epics), ARCHITECTURE, TEST_SCENARIOS, CONTEXT, CHANGELOG, BUILD_LOG.

**Next, in order of value:**
1. Textual dependency summary per node — closes the accessibility gap the comparison exposed.
2. STORY-141 AC4 — skip re-running agents whose inputs did not change, so a corrected payslip does not re-pull the bureau.
3. Milestone 1 of the real platform: the vertical slice listed in `STORIES.md`.

---

## Session 11 — 2026-07-26 — Real document upload

**Trigger.** The upload zones were fake. Clicking pushed a fabricated filename into an array — nothing was read, and an operator could not try the product with their own documents.

**Built.** Genuine file handling on both the New Application screen and the Document Portal.

- Real multi-file input plus drag-and-drop, accepting PDF and common image formats.
- Files are read locally with `FileReader` and **never leave the browser**. Name, byte size and MIME type come off the file; image dimensions from an `Image()` load; PDF page count by scanning the file's own object table for `/Type /Page` and `/Count`.
- Uploaded **images render as the source document** at full fidelity, in place of the synthetic facsimile.
- **Region marking** — drag a box over any value on the image to record where it was read from, then name it. Coordinates are stored as percentages so highlights survive resizing, and the region becomes the evidence reference the memo cites.
- **Manual field entry** for PDFs, or for images without a marked region. Every entry is recorded at confidence 1.00 with the locator `manually entered by P. Kaur` and an event `human.field_entered`.
- Attached files can be removed before submission; the case carries a real bundle keyed `UPL-<ref>`.

**The honest limit, stated in the UI.** There is no OCR or PDF renderer in the browser, so nothing is extracted automatically from a real upload. The PDF panel says so directly rather than substituting a lookalike document. Fabricating an extraction over someone's genuine payslip would be worse than no extraction, and it would undermine the one property the product is sold on.

**Verified.** `npm test` — 129 passing, unchanged. Plus a targeted run against a real PNG data URI and PDF metadata: the bundle builds, the uploaded image renders and its `src` matches the file, real filenames and page counts are shown, zero entities are invented, region marking records percentage coordinates and provenance, the entry is written to the case event stream, the PDF placeholder states the limitation, and reclassification still works on a real upload.

**Not done.** No OCR. Client-side extraction would need a WASM OCR bundle — a real option, but a different build.

---

## Session 12 — 2026-07-27 — Sales pack, decks, and a narrated demo

**Built**

| Artefact | |
|---|---|
| `packs/aperture-tier3-pack.html` | Long-form sales pack, 11 sections |
| `packs/Aperture-Product-Pack.pptx` | 22 slides, 16:9, speaker notes throughout |
| `packs/Aperture-Short-Pitch.pptx` | 12 slides, plainer register, copy written by hand |
| `packs/Aperture-Demo.mp4` | 13:40, 1080p, silent |
| `packs/Aperture-Demo-Narrated.mp4` | Same cut with two-voice Australian narration |
| `docs/DEMO_SCRIPT.md` | Two-host audio-overview script, 72 turns |
| `docs/COMMERCIAL_CASE.md` | Cost model, value pools, deployment, ten objections |
| `tools/record-demo.js`, `tools/build-voiceover.js`, `tools/tts.py`, `tools/tts.ps1` | The recording and narration pipeline |

**Presenter mode** added to the console — a `▶ Demo` control that drives the real UI through 31 beats keyed to the script, with chapter cards and captions. It is what the video records, and it is usable live in a meeting.

**The honesty correction.** The first draft of the pack marked capabilities "Built" that are built *in a browser demonstrator*. The commercial-case agent caught it. Section 10 now has three tiers, the third stating plainly that there is no production platform: no kernel, no backend, no database, no live integrations, and no agent has yet called a model against real evidence. Both decks carry it unsoftened. A lender's architect finding that in week three would cost more than saying it in week one.

**Narration.** Windows ships only legacy SAPI voices, which would have hurt the pitch more than silence. `edge-tts` provides Azure neural voices including genuine **en-AU** — Natasha and William — at 48 kHz. The pipeline defaults to those and retains OneCore behind `--engine local` for an air-gapped machine. Text goes to Microsoft's Read Aloud service, which is fine for a sales script and noted in the tool header as unsuitable for anything confidential.

**A sequencing lesson worth keeping.** The first narrated cut ran 15.4 minutes against a 13.2 minute video — two minutes adrift by the end. Compressing speech with `atempo` to fit made two sections audibly rushed at 1.45×. The correct fix was the other way round: the visuals are generated, so they bend to the voice. `build-voiceover.js --plan` emits a timing plan and `record-demo.js` remaps every beat proportionally within its section. The neural voices then came in at 13.7 minutes, close to the script author's own estimate — the pacing was always right, the old voices were just slow.

**Verified.** Decks: 22 and 12 slides, 16:9, notes on every slide, nothing off-slide, no placeholder text, copy matched line by line against source. Video: h264 1920×1080, AAC 48 kHz, 13:40, no silence gap over 8 seconds anywhere in the track. `npm test` — 129 passing throughout.

**Not done.** The console artefact could not be republished — a concurrent change to the published version, and forcing it would discard someone else's edit. Presenter mode is in the local file. The three engineering items (textual dependency summary, selective re-run, Milestone 1) remain queued.

---

## Session 13 — 2026-07-28 — Single-presenter demo

**Trigger.** The narrated demo read as a podcast pastiche rather than a product showcase, and the voice was judged well short of NotebookLM.

**Diagnosis — three separable problems, not one.**

| Problem | Status |
|---|---|
| Format — two synthetic voices performing rapport | Fixed. One narrator |
| Writing — scripted as a conversation | Fixed. `docs/DEMO_SCRIPT_SOLO.md`, rewritten as a walkthrough |
| Voice model — Azure Neural via edge-tts | Unchanged. This is the remaining gap |

The first two carried most of the artificiality. Two AI voices doing banter is uncanny in a way one steady narrator is not, whatever model sits behind it.

**Built.** `docs/DEMO_SCRIPT_SOLO.md` — 1,401 words, 50 paragraphs, 10.7 minutes against the two-hander's 13.7. The pipeline now takes `--script` and `--voice`; the duo version remains buildable. Paragraph gap widened to 0.75s because a solo read needs air that a two-hander gets free from turn-taking.

**NotebookLM MCP.** Added and connecting (`claude mcp add notebooklm -- npx notebooklm-mcp@latest`). Three caveats recorded because they are not obvious: MCP tools load at session start so it is unusable until a restart; `setup_auth` opens a visible Chrome for an interactive Google login, which is the account holder's to perform; and NotebookLM's Audio Overview **is** the two-host podcast format, so routing through it would reintroduce exactly the style this session removed. The value wanted from NotebookLM was voice quality, not format, and those are separable.

**A bug worth keeping.** Adding solo/duo support moved the voiceover directory, but `record-demo.js` still read the timing plan from the old path. It silently used a **stale plan** and rendered 13.7 minutes for a 10.7 minute narration — nothing failed, because a stale file is a valid file. Only the length guard in the mux step caught it. Fixed with one canonical `build/timing.json`, and the plan now records which script produced it so the recorder logs the source rather than a bare duration. Two tools deriving the same path independently was the mistake.

**Verified.** h264 1920×1080, AAC 48 kHz, 10:40, no silence gap over 6 seconds anywhere. `npm test` — 129 passing.

**Not done.** Voice model quality. edge-tts will not match NotebookLM or ElevenLabs. A human reading the solo script would beat all of them and the script is written to be spoken — the paragraph breaks are breathing points.

---
