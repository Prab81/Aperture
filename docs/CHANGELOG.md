# Changelog — Aperture

All notable changes to this project. Newest first.

---

## [Unreleased] - Persistence: event store, customer registry, SQLite and PostgreSQL

The first production component. Python, as ARCHITECTURE.md specifies: `core/` (kernel, privacy guard, projections, services, seeding), `apps/api` (FastAPI), `migrations/` (Alembic). See `docs/DATABASE.md`.

### Added
- **Append-only event log** - global order, per-stream sequence with optimistic concurrency, per-stream SHA-256 hash chain. Database triggers refuse `UPDATE`/`DELETE` (and `TRUNCATE` on Postgres) on the log and on published policy packs.
- **Projections** rebuilt from the log on demand - cases, applications, artefacts, extracted fields, integrity checks, agent runs, findings, recommendations, decisions.
- **Customer registry** - Aperture id linked to the lender's reference, matching on lender reference or normalised name plus date of birth (never name alone), merges that repoint applications and keep declined history.
- **Sensitive-data guard** on the single write path. Tax file numbers, full bank account numbers, card numbers, licence/passport/Medicare numbers and credentials are never stored; a "seen, not stored" marker is kept. Free text is masked when a number passes the TFN or Luhn check, without touching identifiers such as case references.
- **Seeding from `config/`** - the 18 demo cases, documents, and the scripted agent traces replayed as events. 10 prohibited values are removed on the way in.
- **API** - queue, case detail, findings, events, chain verification, customer view and merge, process (scripted provider), and the human decision with scope, approval-limit and fraud-hold checks. Identity is simulated via `X-Demo-User`.
- `python -m core.cli migrate | seed [--process] | rebuild | verify`; `docker-compose.yml` for a local Postgres.
- 83 Python tests, run on both SQLite and PostgreSQL 16 - including a scan of every stored value for prohibited identifiers, tamper detection with the trigger removed, and rebuild equivalence.

### Decided
- Processing refuses a case until its documents have arrived; a person records every decision.
- A published policy pack version cannot be edited in place; change means a new version.

---

## [Unreleased] - config/ as the source of truth

First step of separating the demonstrator into the services described in ARCHITECTURE.md section 10. No behaviour change.

### Changed
- **Data moved out of the console into `config/`** - the agent plan, product catalogue and status model, the credit policy pack, roles, port authentication and the scenarios (scripted cases, secured cases, document bundles, simulator pools). 34 constants, about 95 KB of scenario data. The policy pack and agent list use full field names in place of positional arrays.
- The console stays one self-contained file. `npm run sync:config` writes each value into a marked `/* @config:NAME */` block; `tools/config-map.js` lists every mapping. Every value was checked identical before and after the move.
- `npm run build:site` refuses to build if the console has drifted from `config/`.
- `tools/build-site.js` no longer crashes on a fresh clone when the git-ignored demo video is absent; it keeps the existing `site/demo.mp4` and warns.

### Added
- **Suite 14 · config source of truth** (10 tests) - the console matches `config/`; the running page holds the config values; every agent dependency runs earlier in the plan; the assessor decision is the single human step; rule ids are unique; severities, categories, statuses, agents and products referenced by scenarios all exist. 197 tests, all passing.

---

## [0.9.0] - 2026-09-27 - Assessment remediation

Closes the three findings of the external assessment of 27 September 2026, plus two more of the same class found while fixing them.

### Fixed - F01 output encoding (Critical pattern, Low instance)
- **Values reaching `innerHTML` are escaped at the point of render** - 46 call sites: applicant name, occupation, loan purpose, case reference, uploaded filenames, document subtitles, integrity-check descriptions, extracted entity values, correction values, rule fields and the reflected log search box.
- Escaping at render rather than at input is deliberate: encoding on the way in corrupts the stored value, survives only until a second entry path appears, and double-encodes on re-render.
- Both halves of the report's acceptance criterion hold - the recorded payload is inert AND `Siobhan O'Brien & Sons`, `Zoe Muller-Nguyen` and `Li Ming` render exactly as entered.

### Fixed - A01 and A02 (found during remediation, not in the report)
- **A01** - a corrected field value reached the activity feed unescaped. `pushFeed` builds rows with `innerHTML`, so escaping happens at each push site.
- **A02** - rule id and expression were injected into `title="..."` and `data-*="..."`. Attribute injection, not content injection: a double quote escaped the attribute.

### Fixed - F02 the second factor was never read
- `verifyOtp()` now compares all six digits. Empty, incomplete and wrong are three distinct logged failure reasons at `SECURITY` level, and **`mfa.verified` is emitted only after a real comparison**. A log that asserts a check which did not happen is worse than no log.
- Second-factor failures count toward the same three-strike lockout as the password step.
- **This is not MFA.** Fixing F02 made the simulation honest; it did not create authentication.

### Fixed - F03 browser hardening
- Enforced CSP with **hash-based `script-src` and no `unsafe-inline`** - affordable because the console has zero inline `on*=` attributes and zero `javascript:` URLs. Hashes are generated at build time and a test asserts every inline block is covered.
- `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`, `default-src 'none'`, plus `X-Frame-Options`, `nosniff`, `Referrer-Policy`, a closed `Permissions-Policy`, COOP and CORP.
- `connect-src 'self'` is a deliberate tripwire: introducing a model gateway must widen it by hand.
- `/.well-known/security.txt` added.

### Process finding
- **The regression suite had codified F02** - it clicked through MFA with empty boxes and asserted success. A test suite that encodes a vulnerability defends it against being fixed. Fixing the code broke the test, which is how it surfaced.

### Verified
187 tests, 13 suites, all passing. Confirmed on the live deployment: the report's exact payload renders inert with zero `<img>` elements and zero `onerror` attributes, an empty second factor is refused, and all headers are present with zero CSP violations.

### Note
`docs/SECURITY.md` records the remediation, the accepted residuals and what remains open. **G01-G03 are unchanged and no frontend work closes them.** This is not a production security pass.

---

## [0.8.0] - 2026-09-27 - The API surface, written down

### Added - API documentation (STORY-154)
- **`docs/API.md`** - the full reference. Service topology, conventions, error model, authentication, the control plane, the agent contract, all eight upstream providers with request and response shapes, rate limits and SLOs, and the implementation order that de-risks fastest.
- **`docs/openapi/agent-contract.v1.yaml`** - the single interface every agent implements. Both specs validate clean against OpenAPI 3.1.
- **`docs/openapi/control-plane.v1.yaml`** - cases, documents, findings, corrections, decisions, policy back-testing, entitlement and log export.
- **Browsable HTML** rendered from the specs by `build-site.js` rather than committed by hand, so the published docs cannot lag the source.

### Decided
- **Six services, not thirteen.** The contract is uniform, so deployment grouping is configuration rather than architecture. Thirteen deployed agents share one case context, sit inside a five-minute end-to-end budget and would buy thirteen on-call surfaces for a team with no running service. Grouped along real seams: orchestrator, evidence, verification, adjudication, decisioning, narrative.
- **`decisioning` (serviceability + risk) deploys without a model-gateway credential.** NREQ-009 says LLMs never compute the number that decides the loan; a service that cannot reach a model *cannot*, whatever is written in it later. A policy becomes a property.

### Added - drift protection
- **Suite 12** asserts the documentation against the implementation: every port documented, no phantom ports, auth mechanisms and token TTLs matching, the agent roster and the OpenAPI service enum in step, every granted scope declared, and the deterministic agents still flagged as deterministic. Verified by injecting a TTL change and confirming the failure.

### Verified
174 tests, 12 suites, all passing. Both OpenAPI specs lint clean under Redocly.

### Note
Port **auth mechanisms are real**; port **request/response shapes are modelled** from published patterns and flagged in §6.0 as requiring verification against current vendor documentation. Most of these APIs are behind commercial agreements and their specs are not public. Nothing here is deployed - `docs/API.md` §0 carries the status table.

---

## [0.7.0] - 2026-09-27 - Who are you, and what did you just do

### Added - identity and access (REQ-124-125, STORY-151)
- **Sign-in gate.** The console no longer opens on the floor. An OIDC authorization-code + PKCE flow runs against a named but vendor-neutral IdP, with **username and password collected on the identity provider's screen** - not Aperture's, because Aperture holds no passwords and receives only a signed assertion.
- **Failed sign-ins and lockout.** A wrong password or unknown principal is refused, explained, and logged as a `SECURITY` event with its reason; three failures lock the account and the lockout is its own event. These are the first things a SOC searches for.
- **Four demo officers** spanning the access surface: Senior Credit Assessor (2 books, $75k), Credit Risk Manager (4 books, $2m, log access), Lending Operations (3 books, no lending authority), Compliance (read and audit only).
- **Entitlement is licence intersected with role.** A book appears only if the tenant licensed it *and* the officer's role permits it. Priya sees two books where the tenant licenses four.
- **Session detail** in the topbar - role, delegated authority, books, IdP, `amr`, token id, expiry, and the full scope set.

### Added - API authentication (REQ-126, STORY-152)
- **No external call leaves without a credential.** Each of the eight ports declares the mechanism its provider actually uses - OAuth2 client-credentials, OAuth2 authorization-code, mTLS, mTLS + SAML, API key + HMAC.
- Credentials are cached to expiry, reused, re-acquired when stale, and **purged on sign-out**. Acquisition and use are separate log events.
- **CDR calls assert consumer consent**, its type and purpose, before data moves.

### Added - system log (REQ-127-128, STORY-153)
- **A System log screen**, separate from the case activity feed: the operator's record, not the assessor's narrative. Level, source and free-text filters.
- Flat JSON with **Splunk CIM field names**, emitted in **HTTP Event Collector envelopes**. Export produces JSON Lines ingestible without transformation.
- Every event carries `case_ref`, so one search returns everything that happened to one application.
- **A refused action is an event** - the missing scope, the resource, and who was refused.
- `docs/SPLUNK.md` documents index, sourcetype, `inputs.conf`, `props.conf` and worked searches. `tools/splunk-forward.js` batches an export to HEC with validation and retry.

### Added - orchestration made visible (REQ-129, STORY-150)
- **The Orchestrator is now a node in the graph.** The specialist agents were always one-per-task; what was missing was the conductor. Its activity is *derived* from the case's own plan - plan selected, pack pinned, dependency graph compiled, credential pre-flight, parallel dispatch - rather than authored per case.

### Changed
- **STORY-147 [REVISED]**, **REQ-064 re-read.** Auto-decline now runs two nodes, not one: the orchestrator, because withholding dispatch is its decision, and intake, where the knockout is evaluated. The requirement is about *specialist* cost and that is still exactly one.
- The test harness authenticates before every suite.

### Verified
163 tests, 11 suites, all passing - including that a session cannot be established before its factors are verified, that a locked account cannot sign in even when the handler is called directly, that no logged external call lacks a credential, and that every exported line parses as independent JSON.

### Note
**Not production security.** The OIDC flow is simulated in-browser and labelled as such on screen; every external call is marked `simulated: true`; the log is not yet tamper-evident. `ARCHITECTURE.md` section 15.6 carries the full real/not-real table. The demo video still shows the pre-authentication console and has deliberately not been regenerated.

---

## [0.6.0] — 2026-09-11 — Broadsheet

### Changed — visual system (STORY-149)
- **Broadsheet adopted**, chosen from four directions reviewed as token sets over identical markup. **Newsreader** for display, **Libre Franklin** for interface, **JetBrains Mono** for data — the console previously used no webfonts at all.
- **Navy `#1B3A5C` replaces brass** as the accent. The `--brass` token was renamed `--accent` across 86 references rather than left holding a colour it no longer describes.
- **Radius 0 throughout.** Rules and edges carry separation instead of rounded cards.
- **The dark counterpart is warm charcoal, designed rather than inverted** — the light ground is warm paper, and a cool dark would have read as a different product.
- **Document facsimiles keep their fixed paper tones in both themes.** A payslip is paper regardless of the interface theme; theming the evidence surface would make it look like interface chrome.

### Changed — entitlement display (STORY-147 [REVISED])
- **Unlicensed books no longer appear on the product selector at all.** Previously they rendered as locked cards. That was an upsell aimed at a credit assessor with no authority to buy anything; the floor now shows an officer their own shop, and the full catalogue lives only on the Licensing screen. A licensed-but-unbuilt book is still shown and disabled — the lender paid for it and is owed the delivery status.

### Fixed
- **The dark border had never met the 3:1 non-text floor** — 1.64:1. The earlier contrast pass corrected light only and the dark theme carried the defect silently. Now 3.28:1.
- Three brass-era hardcoded colours that bypassed the tokens: the old dark ground used as a button label colour, and the amber provenance-highlight family. Highlights moved to low-alpha navy with a strong navy edge — navy at the original alpha would have obscured the document text beneath; measured at 11.26:1 for document text under the strongest highlight.

### Verified
142 tests, 10 suites, all passing. Confirmed live: all three typefaces load, both themes resolve every token, radius is 0, and revoking two lines leaves two cards on the floor while all four stay listed on the Licensing screen.

### Note
The demo video still shows the previous brass theme and has deliberately not been regenerated.

---

## [0.5.0] — 2026-09-11 — Four books you can buy one at a time

### Added — commercial model (REQ-119–123, STORY-146–148)
- **Offerings are now separate objects from products.** A product is what a borrower applies for; an offering is what a lender buys. Keyed identically today, deliberately many-to-one in shape — Personal Loans will absorb cards and overdrafts without the commercial model being re-cut.
- **Four independently licensed books.** Personal Loans (`APX-PL`), Vehicle Loans (`APX-VL`), Home Loans (`APX-HL`), Business Loans (`APX-BL`). Each is sold on its own and runs on its own — a lender licensing only vehicle finance gets a complete origination floor for it, with no dependency on any other line. Asserted per line in the suite rather than claimed.
- **Entitlement is enforced, not displayed.** An unlicensed book locks, cannot be pinned, and an officer standing in a revoked book is moved to one they can work. Revocation retains every case, document and event — an entitlement lapse must never destroy a lender's records.
- **Three states kept distinct:** *licensed* (bought), *live* (built), *enabled* (both). "Not licensed" and "policy pack in development" read differently on screen, because one is a purchase away and the other is not.
- **Licensing screen** — the commercial model made visible and operable. Toggle a line and watch the floor change, which is the only honest way to demonstrate that the lines are genuinely independent rather than a price list over one blob.
- **Count-based bundling** — 12% at two lines, 18% at three, 25% at four. Named combinations survive as labels only.

### Changed
- A combination-matrix bundle table was implemented first and replaced. Personal Loans + Home Loans matched no named bundle and drew no discount; a lender landing in that hole reads it as a pricing trick. Two invariants now hold across all fifteen non-empty subsets: every multi-line selection benefits, and a bundle is never dearer than the lines bought separately.

### Fixed
- **Product cards failed WCAG 2.5.3 (Label in Name).** The accessible name read "Consumer Credit" while the visible name read "Personal Loan", so voice control could not address the card. Accessible names now begin with the visible name. Found by inspecting the rendered accessibility tree, not by the suite — the a11y tests checked that labels exist, not that they contain the visible text. Now covered.

### Verified
141 tests, 10 suites, all passing — 11 new licensing tests plus the Label-in-Name check. Entitlement enforcement confirmed live in-browser: revoking two lines locked both books, left the third open, kept the unbuilt one distinct, and repriced correctly from $780,000 to $330,000.

### Note
List prices in `OFFERINGS` are **indicative configuration, not a rate card**, and are labelled as such on screen. Set them deliberately before any customer sees them.

---

## [0.4.0] — 2026-09-11 — Contrast, and a repository

### Added
- **Version control.** The project is now a git repository. `v0.3-baseline` tags the state as deployed; work continues on `v0.4-product-lines`.

### Fixed
- **UI contrast in both themes.** Secondary text failed WCAG AA at 3.76:1 (light) and 3.27:1 (dark) against the surfaces it sits on — the token used for every small label in the interface. Now 5.40:1 and 5.12:1. Borders raised from 1.49:1 to 2.76:1; the light ground deepened so panels separate from it.

---

## [0.3.0] — 2026-07-26 — Product suite, application intake, document portal

### Added — multi-product
- **Product selector is now the landing screen.** Four products configured; the queue is scoped to the selected one with a change-product chip carrying the active plan and policy pack.
- `roster()` / `edgesOf()` / `depsOf()` / `orderOf()` make the agent graph, timeline generation and edge rendering product-aware. **A product is a roster delta, a policy pack and an evidence schedule — never a fork of the engine.**
- **Vehicle & Asset Finance (secured)** — Collateral & Security agent live in the graph: VIN identification, Redbook valuation with confidence band, PPSR encumbrance search, NEVDIS write-off and theft status, LVR, insurance verification. Four cases including a registered Macquarie interest requiring payout and a statutory write-off that makes the asset ineligible security.
- **Home Loan (secured, residential)** — property valuation with AVM corroboration, title search, encumbrance review, LMI above 80% LVR with premium capitalisation, genuine savings, joint applicants, 3.00% assessment buffer. Three cases including a 12% valuation shortfall.
- **Business Lending** shown with its policy pack in development and the card disabled — a lender rolls products out one at a time and the platform should say so.

### Added — application intake
- Manual capture screen with a **randomising simulator**. Eight weighted archetypes: clean, undisclosed liability, weak income verification, poor credit, adverse conduct, hardship recovery, document fraud, hard knockout.
- Serviceability on simulated cases is **genuinely computed** — amortisation, NSR, UMI, DTI derived from the generated evidence rather than scripted. Loan amount derives from income so ratios land in bands a real applicant would present with.
- Draft documents can be attached at capture; leaving them empty issues an upload link and the case lands at `AWAITING_DOCUMENTS`.

### Added — document portal
- Per-case single-use expiring customer link with issue/open/device recorded, outstanding-items list, chase and re-send.
- Upload surface: three uploads against an `AWAITING` case completes the bundle, flips it to `READY`, and synthesises its agent script if it lacked one.

### Added — documentation
- `docs/BUILD_LOG.md` — append-only record of what has been built, session by session. `CONTEXT.md` records *why*; the build log records *what exists*.

### Verified
jsdom, all clean: 4 product cards with 1 correctly disabled · per-product queue scoping (PL 11 / AUTO 4 / HOME 3) · collateral node present in secured graphs with 14/14 agents and 6 collateral findings · all four secured outcomes correct · 40 simulator draws produced 5 distinct verdict classes with 38/40 unique names and 40/40 unique income+amount pairs · simulated cases run end to end with computed serviceability · new-application flow adds to the queue · portal upload transitions `AWAITING` → `READY`.

---

## [0.2.0] — 2026-07-26 — Queue-first origination floor

Requirements pivot plus a rebuilt mock: `mocks/aperture-console.html`.

### Changed
- **The work queue is now the product's primary surface.** The scenario selector and "Run case" button are gone — that was post-event playback, not an origination system. REQ-040 revised; the agent console is a drill-down from a queue row.
- **REQ-040 [REVISED]**, **STORY-050 [REVISED]** (AC9/AC10 added for queue entry and background execution), **STORY-014 [REVISED]** (AC7/AC8), **STORY-015 [REVISED]** (AC8–AC12).

### Added — work queue (REQ-060–067, Epic I, 9 stories)
- Nine explicit lifecycle states. `AUTO_DECLINED` and `FRAUD_HOLD` are terminal without being credit decisions — the first never reaches an officer, the second cannot be resolved by approving the loan.
- Parallel dispatch: any number of cases process concurrently, with live per-case progress visible in the queue. Leaving a case does not pause it.
- Twelve seeded applications spanning the outcome surface, plus live arrivals: clean approve, undisclosed debt, fraud hold, weak income verification, poor credit score, expense blowout, hardship recovery, auto-decline, two awaiting documents, one arriving mid-session.

### Added — document intake (REQ-070–078, Epic I stories 094–098)
- Applicant upload link with issue, open, device and origin recorded; portal view of what was actually submitted.
- **Merged bundle splitting** — a 14-page scan resolved into five documents (2× payslip, bank statement, licence, Notice of Assessment) with contiguous, complete page ranges.
- Two-level confidence: classification per document, extraction per entity. A document classified at 0.99 can contain a field at 0.61, and that survives to the reviewer.
- Field-level provenance — click an entity, its source region highlights; click the region, the entity selects.
- PII redaction with an entitled reveal, and per-document integrity checks (font metrics, YTD arithmetic footing, producer metadata, alteration signals, cross-case duplicate re-use).
- Reached from the Document Intelligence node in the graph, because document processing *is* a workflow step rather than something beside it.

### Added — rule library (REQ-080–086, Epic J, 4 stories)
- Answers the finite-vs-subjective question: the deciding layer is finite (32 deterministic rules across 6 categories, business-editable), the interpreting layer is not (agents establish the facts the rules run on).
- Add, edit and archive rules without engineering. Archiving is reversible; deletion is not offered.
- **Credit policy ingestion** — upload the policy document the lender already has, get reviewable candidate rules, each with its own extraction confidence and a citation to the source clause and page.
- Conflict detection against the active pack, distinguishing contradiction, duplication and narrowing.
- Back-test promoted to a publication gate: outcomes changed, approval-rate shift, risk-grade migration.

### Verified
Headless (jsdom): clean init; 3 cases dispatched and running concurrently; all 8 processable cases played to their expected outcome with correct terminal states; document deep-dive reachable from the graph node; entity→source highlighting correct; fraud-hold and auto-decline both un-decidable from the credit queue; auto-decline dispatches 1 of 13 agents; rule archive/restore, policy ingestion, conflict flagging, back-test and publish all functional.

---

## [0.1.1] — 2026-07-25 — Mock design refinement

Design pass over `mocks/aperture-mission-control.html`. No spec changes.

### Fixed
- **Light theme was broken.** Running-state background resolved to near-white on white, so the single most important state in the console was invisible. Light is now a full re-tune rather than an inversion: dedicated `--run-bg` / `--wait-bg` / `--done-bg` / `--flag-bg` fills per theme, with state colour carried by fill on light where dark carries it on border.
- Agent state was encoded in dot colour alone — a WCAG 1.4.1 failure and unreadable across a room. Replaced with labelled state chips (`queued` / `running` / `suspended` / `complete` / `decision`).
- Activity text clipped mid-line against a fixed height. Now clamps cleanly to two lines.
- Timeline row labels were unreadably small and truncated.
- Tab panels lacked `role="tabpanel"` / `aria-labelledby`; agent nodes were non-focusable `div`s.

### Added
- **Stateful graph edges.** Dormant until the upstream agent completes, animated flow while the downstream agent runs, settled afterwards. Verified: exactly four edges go live during phase 2 — the visual proof of the concurrency claim in REQ-004.
- **Agent inspector.** Clicking any node shows what that agent concluded and what it cited. The screen invited this interaction and previously did not deliver it.
- **Pre-run case brief.** The console opened as twelve grey boxes reading "idle" — a buyer's first impression. It now states the case, the plan, the pinned policy version, and that inference is local with no data egress.
- **Vitals hierarchy.** Case confidence and assessor-time-saved promoted to large primary cells; operational counters demoted to a secondary row. Confidence now converges as evidence lands rather than appearing fully formed at the end.
- Case progress rail across the vitals bar.
- Event feed given three legible weights — findings assert, conflicts interrupt, routine activity recedes.

### Verified
Headless render test (jsdom): clean init and clean full-timeline playback across all three scenarios, 13/13 agents complete, 8/8 obligations ticked, inspector populated, edge state transitions correct. Test dependency removed afterwards; no lockfile committed.

---

## [0.1.0] — 2026-07-25 — Blueprint

Specification and design groundwork. No application code yet.

### Added
- `docs/PRD.md` — product requirements. 7 goals, 45 requirements (functional + non-functional), 5 personas, Australian regulatory obligation map, success metrics, 6 open questions.
- `docs/ARCHITECTURE.md` — system design. Event-sourced kernel, 13-agent roster with contracts, unsecured personal loan execution graph, deterministic policy engine, 8 integration ports with simulator adapters, 5-provider LLM gateway, front-end architecture, repository layout, data model.
- `docs/STORIES.md` — 48 stories across 8 epics with acceptance criteria, mapped to requirements and grouped into 3 milestones.
- `docs/TEST_SCENARIOS.md` — 9 scenarios spanning the decision surface, each serving as both sales demo and automated regression test.
- `docs/CONTEXT.md` — 7 architectural decision entries with rationale and rejected alternatives.
- Interactive high-fidelity mock of Mission Control, the credit memo/decision surface and the evidence ledger.

### Decisions
- Market: Australia / New Zealand. NCCP, CCR, HEM, DVS, CDR, AML/CTF, PPSR.
- v1 reference product: unsecured personal loan. Collateral agent ships as a working stub to prove the product-agnostic kernel on day one.
- Stack: Next.js 15 + TypeScript, FastAPI + Python 3.11, WebSocket event stream.
- Event-sourced core — one mechanism serves the live UI, the audit trail and deterministic replay.
- Policy arithmetic is deterministic code. LLMs never compute the decision.
- LLM gateway is local-first (Ollama `gpt-oss:20b` default) with 5 pluggable providers; runs fully offline.
- Evidence citation enforced at the runtime layer, not requested in prompts.
- Fraud & Integrity agent is adversarial with standing to dissent; dissent escalates rather than averaging.

### Environment verified
Ollama at `localhost:11434` with `gpt-oss:20b`, `qwen3:30b`, `qwen3-coder:30b`, `qwen2.5:14b-instruct`, `gemma4`. Node 24.12, Python 3.11.15 (uv) and 3.14, Claude CLI available.

