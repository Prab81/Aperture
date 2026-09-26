# Stories — Aperture

**Last Updated:** 2026-07-25
**Live dashboard.** Status here is the truth about what is built.

---

## Status Board

| Epic | Stories | Backlog | In Progress | Done |
|---|---|---|---|---|
| A — Kernel & Orchestration | 5 | 5 | 0 | 0 |
| B — Agent Runtime & Roster | 15 | 15 | 0 | 0 |
| C — Policy & Serviceability | 4 | 4 | 0 | 0 |
| D — Integrations & Simulators | 5 | 5 | 0 | 0 |
| E — Mission Control & UI | 7 | 7 | 0 | 0 |
| F — Decision & Human-in-the-Loop | 5 | 5 | 0 | 0 |
| G — Compliance & Audit | 3 | 3 | 0 | 0 |
| H — Demo, Data & Packaging | 4 | 4 | 0 | 0 |
| I — Work Queue & Origination Floor | 9 | 9 | 0 | 0 |
| J — Rule Library & Policy Ingestion | 4 | 4 | 0 | 0 |
| K — Channel & Fulfilment Integration | 8 | 8 | 0 | 0 |
| L — Customer, Authority & Offer Management | 10 | 10 | 0 | 0 |
| M — AI Governance, Adoption & Resilience | 12 | 12 | 0 | 0 |
| N — Correction & Re-derivation | 6 | 6 | 0 | 0 |
| **Total** | **97** | **97** | **0** | **0** |

**Milestone 1 — Vertical Slice (proves the thesis):** STORY-001, 002, 003, 010, 011, 017, 019, 030, 040, 050, 051, 060, 080, **090, 091, 094, 095, 096**
**Milestone 2 — Full Roster:** all remaining Epic B + C + D
**Milestone 3 — Sales-Ready:** Epic E complete, Epic G, Epic H

---

# EPIC A — Kernel & Orchestration

### STORY-001: Event-sourced case kernel
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-002, NREQ-002
**Last Updated:** 2026-07-25

**As a** platform engineer,
**I want** every case state change captured as an immutable, ordered event in an append-only log,
**So that** the UI, the audit trail and demo replay are all served by one source of truth that cannot drift.

#### Acceptance Criteria
- [ ] AC1: `CaseEvent` carries `event_id` (ULID), `case_id`, monotonic `sequence`, UTC `timestamp`, `type`, `actor`, `payload`, `causation_id`, `correlation_id`
- [ ] AC2: The event store is append-only — no update or delete path exists in the API surface
- [ ] AC3: Events are hash-chained; tampering with any historical event is detectable via chain verification
- [ ] AC4: Concurrent appends to the same case serialise correctly and never produce duplicate sequence numbers
- [ ] AC5: All projections are rebuildable from the log alone — dropping every projection table and replaying reproduces identical state
- [ ] AC6: The full event taxonomy from ARCHITECTURE.md §2 is defined as typed events

#### Technical Notes
SQLite for dev, PostgreSQL for production; the store interface hides the difference. ULID over UUID for lexicographic sortability. AC5 is the honesty test for the whole design — write it as an automated test, not a manual check.

#### Change History
- [2026-07-25] Created from REQ-002

---

### STORY-002: Plan compiler and dependency scheduler
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-003, REQ-004
**Last Updated:** 2026-07-25

**As a** platform engineer,
**I want** execution plans defined as YAML and compiled into a validated dependency DAG the scheduler executes with maximum safe concurrency,
**So that** origination flows are configuration rather than code, and independent work runs in parallel.

#### Acceptance Criteria
- [ ] AC1: `config/plans/unsecured_personal_loan.yaml` compiles to a DAG matching ARCHITECTURE.md §5
- [ ] AC2: Plan validation rejects cycles, unknown agent ids and unreachable nodes with actionable error messages
- [ ] AC3: Phase-2 agents (identity, bureau, document collection, banking) execute concurrently, evidenced in the event log by overlapping start/complete timestamps
- [ ] AC4: A node runs only once every `depends_on` node has reached a terminal state
- [ ] AC5: `fan_out: per_artefact` spawns one agent instance per artefact and joins their results
- [ ] AC6: Adding a node to the YAML changes execution with no kernel code change

#### Technical Notes
`asyncio.TaskGroup` for structured concurrency. Node lifecycle: `PENDING → READY → RUNNING → {COMPLETED, SUSPENDED, FAILED, SKIPPED}`.

#### Change History
- [2026-07-25] Created from REQ-003, REQ-004

---

### STORY-003: Case suspension and resumption
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-005, REQ-031
**Last Updated:** 2026-07-25

**As a** credit assessor,
**I want** a case to pause only the branch that needs input and keep every other branch running,
**So that** a missing payslip never stalls the bureau pull and the file progresses as far as it possibly can.

#### Acceptance Criteria
- [ ] AC1: An agent returning `status="needs_input"` suspends only its own node
- [ ] AC2: Nodes not transitively dependent on the suspended node continue to completion
- [ ] AC3: Suspended agent context persists so resumption continues rather than restarts — verified by asserting no repeated tool calls
- [ ] AC4: Resumption is triggered by an inbound event (upload, clarification, assessor action) and re-enters the DAG at the correct node
- [ ] AC5: A case survives a full process restart while suspended and resumes correctly
- [ ] AC6: Edge case — an SLA breach on a suspended node escalates to the assessor rather than silently waiting forever

#### Change History
- [2026-07-25] Created from REQ-005

---

### STORY-004: Deterministic case replay
**Status:** Backlog
**Priority:** P1
**PRD Ref:** REQ-006, NREQ-005
**Last Updated:** 2026-07-25

**As a** sales engineer and as a compliance officer,
**I want** any case replayable from its event log at controllable speed,
**So that** demos are reproducible, bugs are diagnosable, audits are answerable and policy changes are back-testable — all through one mechanism.

#### Acceptance Criteria
- [ ] AC1: A completed case replays to byte-identical projected state
- [ ] AC2: Replay speed is controllable (1×, 4×, instant) with original inter-event pacing preserved at 1×
- [ ] AC3: Replay can stop at any sequence number and expose the exact case state at that point
- [ ] AC4: Replay drives the live UI identically to a real run — the front end cannot distinguish them
- [ ] AC5: Edge case — replaying a case whose policy pack version has since changed still uses the pinned original version

#### Change History
- [2026-07-25] Created from REQ-006

---

### STORY-005: Agent failure containment
**Status:** Backlog
**Priority:** P0
**PRD Ref:** NREQ-007
**Last Updated:** 2026-07-25

**As a** head of lending operations,
**I want** a failing agent to degrade its case to human review rather than corrupt it or fail silently,
**So that** a model outage or a malformed extraction never produces a wrong decision.

#### Acceptance Criteria
- [ ] AC1: Every agent has a `max_duration_s`; exceeding it cancels the agent and emits `agent.failed`
- [ ] AC2: Transient failures retry with exponential backoff to a bounded ceiling; permanent failures do not retry
- [ ] AC3: A failed non-critical agent lets the case continue with that agent's findings explicitly marked unavailable
- [ ] AC4: A failed critical agent routes the case to `REFER` with the failure surfaced in the memo — never a silent partial result
- [ ] AC5: External adapters have timeouts and circuit breakers; an open circuit is visible in the UI
- [ ] AC6: Edge case — schema-validation failure on LLM output triggers bounded repair retries, then fails the agent

#### Change History
- [2026-07-25] Created from NREQ-007

---

# EPIC B — Agent Runtime & Roster

### STORY-010: BaseAgent contract with enforced evidence
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-042, NREQ-002
**Last Updated:** 2026-07-25

**As a** compliance officer,
**I want** the runtime to make it structurally impossible for an agent to assert a value without citing its source,
**So that** provenance is a property of the system rather than a matter of prompt discipline.

#### Acceptance Criteria
- [ ] AC1: `BaseAgent` implements the contract in ARCHITECTURE.md §3.1 with lifecycle event emission handled by the base class
- [ ] AC2: A `Finding` with an empty `evidence` list raises at runtime — enforced in `BaseAgent.run()`, covered by a test
- [ ] AC3: Every `EvidenceRef` resolves to a real artefact and locator; dangling references are rejected
- [ ] AC4: Agents emit `agent.thinking` events during execution so the UI streams reasoning rather than showing a spinner
- [ ] AC5: `AgentMetrics` captures duration, token counts, cost estimate and external call count for every run
- [ ] AC6: Self-assessed confidence is mandatory and range-validated

#### Technical Notes
This is the single most important story in the project. Everything the product claims about auditability rests on AC2 being enforced in code.

#### Change History
- [2026-07-25] Created from REQ-042

---

### STORY-011: LLM gateway with pluggable providers
**Status:** Backlog
**Priority:** P0
**PRD Ref:** NREQ-003, NREQ-005, NREQ-006
**Last Updated:** 2026-07-25

**As a** lender's security architect,
**I want** the platform to run entirely on models inside our perimeter, with the vendor swappable by configuration,
**So that** customer financial data never has to leave our network and we are not locked to one AI vendor.

#### Acceptance Criteria
- [ ] AC1: Providers implemented — `ollama`, `anthropic`, `openai_compatible`, `claude_cli`, `scripted`
- [ ] AC2: Provider selection is config-driven; no agent code references a provider or model name
- [ ] AC3: Model tiers `FAST` / `BALANCED` / `DEEP` map to concrete models per provider in config
- [ ] AC4: Structured output is schema-enforced with validation and bounded repair retries
- [ ] AC5: Token streaming is supported and surfaces in the UI as live agent reasoning
- [ ] AC6: PII redaction runs in the gateway for any non-local provider — enforced at the choke point, not per agent
- [ ] AC7: The whole system runs with zero network access using `ollama` or `scripted`
- [ ] AC8: Edge case — provider unavailable falls back per config chain and emits a visible degradation event

#### Technical Notes
Local default: Ollama at `localhost:11434/v1`, `gpt-oss:20b` for `BALANCED`. The `scripted` provider replays captured traces at realistic pacing — it is demo insurance, not a stub.

#### Change History
- [2026-07-25] Created from NREQ-003

---

### STORY-012: Intake Agent
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-011
**Last Updated:** 2026-07-25

**As a** credit assessor,
**I want** the application validated and the exact evidence checklist derived before any external call is made,
**So that** we ask the applicant for the right things once, and we do not pay for a bureau pull on an application that was never viable.

#### Acceptance Criteria
- [ ] AC1: Application normalised against schema; structural and internal-consistency errors surfaced with field-level detail
- [ ] AC2: Evidence checklist derived from product, amount, employment type and declared circumstances (PAYG salaried differs from self-employed differs from gig)
- [ ] AC3: Internal inconsistencies flagged pre-flight (e.g. declared income implausible for stated occupation and tenure)
- [ ] AC4: Target Market Determination consistency checked and recorded (DDO obligation)
- [ ] AC5: Joint applications produce a per-applicant checklist
- [ ] AC6: Edge case — an application outside product bounds (amount, term, age, residency) terminates early with a clear reason rather than consuming downstream agents

#### Change History
- [2026-07-25] Created from REQ-011

---

### STORY-013: Identity & KYC Agent
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-012
**Last Updated:** 2026-07-25

**As a** compliance officer,
**I want** identity verified and AML screening completed with a recorded risk rating,
**So that** our AML/CTF Act obligations are discharged and evidenced for every applicant.

#### Acceptance Criteria
- [ ] AC1: Identity documents verified via the DVS-shaped port; name, DOB and address match results recorded individually
- [ ] AC2: Biometric/liveness confidence captured where a selfie is provided
- [ ] AC3: PEP, sanctions and adverse-media screening executed with match scores and fuzzy-match candidates retained
- [ ] AC4: A KYC risk rating (`LOW` / `MEDIUM` / `HIGH`) is assigned with its drivers itemised
- [ ] AC5: `HIGH` rating or any true-positive screening hit triggers ECDD and raises an `ASSESSOR_JUDGEMENT` intervention
- [ ] AC6: Edge case — a partial identity match (2 of 3 documents) requests an additional document rather than passing or failing outright

#### Change History
- [2026-07-25] Created from REQ-012

---

### STORY-014: Document Collection Agent
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-013, REQ-030
**Last Updated:** 2026-07-25

**As an** applicant,
**I want** to be told clearly and once what documents are needed and why,
**So that** I am not sent round in circles and my loan is not delayed by a request I did not understand.

#### Acceptance Criteria
- [ ] AC1: The outstanding-items register is maintained as case state, derived from the Intake checklist
- [ ] AC2: Applicant-facing requests are generated in plain language, stating what is needed, why, and acceptable formats
- [ ] AC3: Receipt is tracked per item; the register updates and the agent resumes on upload
- [ ] AC4: SLA timers per item; breach triggers a chase, then escalation to the assessor
- [ ] AC5: Quality failure re-requests with the specific reason (illegible, wrong period, wrong document type) — never a bare "please resend"
- [ ] AC6: Edge case — an item is satisfiable from an already-received artefact (bank statements covering a payslip period) and the agent recognises this instead of asking again

- [ ] AC7: [ADDED] Requests are issued as a secure expiring **upload link** — no account, no email attachments. Issue time, first open, device and every upload are recorded as case events
- [ ] AC8: [ADDED] A **document portal view** shows what the applicant actually submitted, as submitted — original filenames, sizes, page counts, receipt timestamps and channel — before any processing is applied

#### Technical Notes
The primary source of human-in-the-loop wait states. Must interact correctly with STORY-003 so the rest of the graph keeps running.

#### Change History
- [2026-07-25] Created from REQ-013
- [2026-07-25] [REVISED] AC7/AC8 added for upload link and portal view per REQ-070, REQ-071

---

### STORY-015: Document Intelligence Agent
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-014, REQ-042
**Last Updated:** 2026-07-25

**As a** credit assessor,
**I want** every uploaded document classified and its fields extracted with per-field confidence and source coordinates,
**So that** I can click any extracted number and see the exact pixels it came from.

#### Acceptance Criteria
- [ ] AC1: Documents classified by type (payslip, bank statement, ID, rates notice, employment letter, tax return) with confidence
- [ ] AC2: Fields extracted to a per-type schema, each with its own confidence
- [ ] AC3: Every extracted field carries an `EvidenceRef` with page and bounding box
- [ ] AC4: Legibility and quality assessed; below threshold triggers a re-request through STORY-014 with the reason
- [ ] AC5: Tamper signals assessed (font inconsistency, metadata anomalies, arithmetic that does not foot) and surfaced to the Fraud Agent
- [ ] AC6: Multi-page and multi-document files split and handled per logical document
- [ ] AC7: Edge case — an unrecognised document type is flagged for human classification rather than force-fitted to a known schema
- [ ] AC8: [ADDED] **Bundle splitting** — a single scanned PDF containing several distinct documents is segmented at logical boundaries, and each fragment becomes an independent document with its own type, confidence and extraction schema (REQ-072)
- [ ] AC9: [ADDED] **Per-entity confidence** is independent of classification confidence. A document classified at 0.99 may contain a field extracted at 0.61, and that distinction survives to the reviewer (REQ-074)
- [ ] AC10: [ADDED] Fields below the confidence threshold are visually flagged and routed for human confirmation rather than silently accepted
- [ ] AC11: [ADDED] **Redaction** — PII is identified and masked before any content reaches a non-local model, and a redacted view exists for roles not entitled to full PII. Redaction is recorded per field (REQ-076)
- [ ] AC12: [ADDED] **Document-level fraud checks** — font/metrics consistency, embedded metadata and producer analysis, arithmetic self-consistency, digital alteration signals, and duplicate re-use detection across cases (REQ-077)

#### Technical Notes
AC8 is the one that surprises buyers. A single scan containing two payslips, a bank statement, a licence and a Notice of Assessment is the *normal* submission in consumer lending, not an edge case — and no competing product handles it without a human first splitting the file by hand.

#### Change History
- [2026-07-25] Created from REQ-014
- [2026-07-25] [REVISED] AC8–AC12 added — bundle splitting, per-entity confidence, redaction and document fraud checks per REQ-072 to REQ-077

---

### STORY-016: Income Verification Agent
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-015
**Last Updated:** 2026-07-25

**As a** credit assessor,
**I want** assessable income established by reconciling declared income against payslips, bank credits and employer confirmation,
**So that** I am lending against verified income and I can see exactly where the sources disagree.

#### Acceptance Criteria
- [ ] AC1: Payslip YTD, bank salary credits and declared income are reconciled, with the variance between each pair reported explicitly
- [ ] AC2: Income components separated — base, overtime, commission, bonus, allowances — and shaded per the policy pack
- [ ] AC3: Income stability assessed from tenure, pattern regularity and volatility
- [ ] AC4: Self-employed and gig income handled via a distinct path (trading history, averaging, seasonality)
- [ ] AC5: Assessable monthly income emitted as a single finding with full derivation and evidence chain
- [ ] AC6: Variance beyond the policy threshold raises a `Conflict` rather than silently taking the lower figure
- [ ] AC7: Edge case — a recent pay rise evidenced by only one payslip is handled per policy, not averaged away

#### Technical Notes
Reconciliation *logic* is deterministic. The LLM reads the documents and explains the variance; it does not decide the assessable figure.

#### Change History
- [2026-07-25] Created from REQ-015

---

### STORY-017: Banking & Expense Agent
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-016
**Last Updated:** 2026-07-25

**As a** credit assessor,
**I want** real living expenses derived from transaction data and benchmarked against HEM, with conduct risk surfaced,
**So that** serviceability reflects how the applicant actually spends rather than what they estimated on a form.

#### Acceptance Criteria
- [ ] AC1: Transactions ingested via the CDR-shaped port or parsed statements, covering at least 90 days (12 months preferred)
- [ ] AC2: Transactions categorised into the expense taxonomy with per-transaction confidence
- [ ] AC3: Actual living expenses derived by category and compared against the HEM benchmark for household composition, income band and postcode
- [ ] AC4: Assessed expenses set to the higher of declared and benchmark, per policy rule EXP-001
- [ ] AC5: Conduct flags detected — dishonours, gambling velocity, BNPL stacking, payday lending, overdrawn days, cash-advance patterns
- [ ] AC6: Recurring commitments identified and reconciled against declared liabilities and the bureau file
- [ ] AC7: Edge case — insufficient transaction history falls back to statement upload via STORY-014 rather than proceeding on thin data

#### Change History
- [2026-07-25] Created from REQ-016

---

### STORY-018: Credit Bureau Agent
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-017
**Last Updated:** 2026-07-25

**As a** credit assessor,
**I want** the comprehensive credit file retrieved and interpreted, with declared liabilities reconciled against what the bureau shows,
**So that** undisclosed debt is caught before it becomes an arrears problem.

#### Acceptance Criteria
- [ ] AC1: CCR file retrieved via the bureau port with permissible purpose recorded as an event before the call
- [ ] AC2: Repayment History Information parsed into a 24-month grid per account with delinquency patterns summarised
- [ ] AC3: Financial Hardship Information parsed and distinguished from delinquency — an FHI arrangement is not a missed payment
- [ ] AC4: Defaults, court judgments, bankruptcies and enquiry velocity extracted with ages and amounts
- [ ] AC5: Bureau-visible liabilities reconciled against applicant-declared liabilities; undisclosed debt emitted as a `Conflict`
- [ ] AC6: Existing credit limits captured and converted to notional repayments per the policy pack
- [ ] AC7: Edge case — a thin or absent file is handled explicitly as a distinct state, not treated as a clean file

#### Technical Notes
AC3 matters disproportionately. Treating hardship as delinquency penalises exactly the applicants the CR Code protections were created for, and getting it wrong is both a compliance and a fairness failure.

#### Change History
- [2026-07-25] Created from REQ-017

---

### STORY-019: Fraud & Integrity Agent
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-018, REQ-043
**Last Updated:** 2026-07-25

**As a** credit risk manager,
**I want** an agent whose explicit job is to attack the case and disagree with its peers,
**So that** a plausible but false picture assembled from individually reasonable conclusions gets caught before decisioning.

#### Acceptance Criteria
- [ ] AC1: A cross-consistency matrix compares every evidence item against every other; contradictions are emitted with severity
- [ ] AC2: Document tamper signals from STORY-015 are aggregated and adjudicated
- [ ] AC3: Synthetic-identity, first-party-fraud and application-farming patterns are checked (velocity, shared attributes, sequence anomalies)
- [ ] AC4: The agent can raise a `Dissent` against another agent's finding, and dissent escalates to the human rather than being averaged away
- [ ] AC5: A fraud score with itemised contributing factors is emitted
- [ ] AC6: Edge case — a benign explanation for an anomaly (a name change, a genuine second job) is recognised, so the agent is sceptical rather than merely noisy

#### Technical Notes
Uses the `DEEP` model tier. Prompted adversarially and explicitly instructed that finding nothing is an acceptable outcome — an agent rewarded for finding problems will invent them.

#### Change History
- [2026-07-25] Created from REQ-018

---

### STORY-020: Risk Scoring Agent
**Status:** Backlog
**Priority:** P1
**PRD Ref:** REQ-020
**Last Updated:** 2026-07-25

**As a** credit risk manager,
**I want** a probability of default, risk grade and pricing tier with per-factor attribution,
**So that** pricing is risk-based and I can see what drove the score in which direction.

#### Acceptance Criteria
- [ ] AC1: PD estimated from a configurable scorecard — deterministic, versioned, no LLM inference
- [ ] AC2: Risk grade assigned from PD bands defined in the policy pack
- [ ] AC3: Pricing tier derived from grade, term and amount via the rate card
- [ ] AC4: Per-factor attribution shows each factor's contribution with direction and magnitude
- [ ] AC5: Scorecard version pinned to the case
- [ ] AC6: Edge case — insufficient data for a factor uses the documented neutral treatment rather than a silent zero

#### Change History
- [2026-07-25] Created from REQ-020

---

### STORY-021: Credit Memo Agent
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-021, REQ-044
**Last Updated:** 2026-07-25

**As a** credit assessor,
**I want** a complete credit memo with a recommendation, rationale, conditions and every unresolved conflict stated plainly,
**So that** I can make an accountable decision in minutes without reopening every underlying system.

#### Acceptance Criteria
- [ ] AC1: The memo synthesises all agent findings into: recommendation, proposed structure, conditions precedent, strengths, weaknesses, mitigants
- [ ] AC2: Recommendation is one of `APPROVE`, `APPROVE_WITH_CONDITIONS`, `DECLINE`, `REFER` with a stated confidence
- [ ] AC3: Every material figure in the memo links to its evidence — no uncited numbers
- [ ] AC4: Unresolved conflicts and agent dissents appear prominently, never buried
- [ ] AC5: Case-level confidence is aggregated from agent confidences with its drivers named
- [ ] AC6: Confidence below the configured threshold forces `REFER` regardless of the underlying recommendation
- [ ] AC7: The memo is readable by a human with no AI knowledge and survives being handed to AFCA unedited

#### Technical Notes
`DEEP` tier. The single most visible output of the system — this is what a buyer will scrutinise most closely in a demo.

#### Change History
- [2026-07-25] Created from REQ-021

---

### STORY-022: Compliance & Audit Agent (continuous)
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-022, NREQ-002
**Last Updated:** 2026-07-25

**As a** compliance officer,
**I want** obligations verified continuously as the case runs, not audited at the end,
**So that** a gap in reasonable inquiries surfaces while it can still be fixed rather than at an AFCA determination.

#### Acceptance Criteria
- [ ] AC1: The agent subscribes to the event bus and runs from case creation to close, not as a graph stage
- [ ] AC2: NCCP s128–130 obligations tracked as a live checklist — inquiries made, steps to verify taken — each mapped to evidence
- [ ] AC3: An unmet obligation raises an intervention while the case is still open
- [ ] AC4: Statutory artefacts generated automatically: written assessment (s132), credit guide, proposal disclosure
- [ ] AC5: On decline, adverse action reasons are generated per RG 271 in plain language
- [ ] AC6: A complete provenance record is produced covering model, prompt version, policy version and timestamp for every assertion
- [ ] AC7: Edge case — a case decided with an unresolved obligation gap is blocked from closing without a recorded senior override

#### Change History
- [2026-07-25] Created from REQ-022

---

### STORY-023: Collateral Agent (secured stub)
**Status:** Backlog
**Priority:** P2
**PRD Ref:** REQ-023, G4
**Last Updated:** 2026-07-25

**As a** prospective buyer evaluating the platform,
**I want** to see the secured-lending path working end to end on stubs,
**So that** I can believe the claim that this platform covers my whole product range, not just personal loans.

#### Acceptance Criteria
- [ ] AC1: Asset identified and valued via the valuation port (vehicle and property simulators)
- [ ] AC2: PPSR encumbrance search executed and results interpreted
- [ ] AC3: NEVDIS written-off/stolen status checked for vehicles
- [ ] AC4: LVR computed against the assessed value and applied as a policy rule
- [ ] AC5: A `secured_auto_loan` plan runs end to end using the same kernel with no kernel changes — the concrete proof of G4
- [ ] AC6: Edge case — an existing encumbrance triggers a payout-figure requirement as a condition precedent

#### Change History
- [2026-07-25] Created from REQ-023

---

### STORY-024: Orchestrator Agent readiness determination
**Status:** Backlog
**Priority:** P1
**PRD Ref:** REQ-010
**Last Updated:** 2026-07-25

**As a** credit assessor,
**I want** cases to reach my queue only when they are genuinely decision-ready,
**So that** my queue is not full of files I have to hand back.

#### Acceptance Criteria
- [ ] AC1: Readiness requires all mandatory findings present, no blocking interventions and compliance obligations met
- [ ] AC2: Unmet readiness states the exact missing element
- [ ] AC3: A case can be forced to the decision point by an assessor with the gap recorded
- [ ] AC4: Readiness evaluation is emitted as an event and visible in the UI

#### Change History
- [2026-07-25] Created from REQ-010

---

# EPIC C — Policy & Serviceability

### STORY-030: Deterministic policy engine
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-050, REQ-019, NREQ-009
**Last Updated:** 2026-07-25

**As a** credit risk manager,
**I want** every lending rule evaluated by deterministic versioned code with the full trace returned,
**So that** decisions are reproducible and defensible, and no LLM ever computes the number that decides a loan.

#### Acceptance Criteria
- [ ] AC1: Rule packs are YAML with id, description, expression, severity and regulatory citation
- [ ] AC2: Evaluation is fully deterministic — no LLM inference anywhere in the path, enforced by test
- [ ] AC3: **Every** rule evaluated is returned — passes, fails and near-misses — with its inputs and computed values
- [ ] AC4: Near-miss detection flags rules passing within a configurable margin (a rule that passed by $12 is what the assessor needs to see)
- [ ] AC5: Severity drives outcome: `DECLINE`, `REFER`, `HARD`, `WARN`
- [ ] AC6: Every evaluation emits a `policy.rule_evaluated` event with citation
- [ ] AC7: Edge case — a rule referencing an unavailable input fails closed to `REFER`, never silently passes

#### Change History
- [2026-07-25] Created from REQ-050

---

### STORY-031: Serviceability calculator
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-019
**Last Updated:** 2026-07-25

**As a** credit assessor,
**I want** NSR, UMI, DTI and LTI computed with every input traceable,
**So that** I can defend the arithmetic line by line to an auditor.

#### Acceptance Criteria
- [ ] AC1: Assessment rate = contracted rate + policy buffer, applied to the proposed and all existing commitments
- [ ] AC2: Existing credit-card limits converted to notional repayments at the policy percentage of limit
- [ ] AC3: NSR, UMI, DTI and LTI computed to defined formulae with every input carrying an evidence reference
- [ ] AC4: The calculation is reproducible — identical inputs and pack version yield identical outputs, forever
- [ ] AC5: A sensitivity view shows the effect of ±1% rate movement and ±10% income movement
- [ ] AC6: Edge case — joint applications aggregate correctly without double-counting shared commitments

#### Change History
- [2026-07-25] Created from REQ-019

---

### STORY-032: Policy version pinning
**Status:** Backlog
**Priority:** P1
**PRD Ref:** REQ-051
**Last Updated:** 2026-07-25

**As a** compliance officer,
**I want** the policy pack version pinned at case creation and immutable thereafter,
**So that** a decision made in March is reproducible in September under March's rules.

#### Acceptance Criteria
- [ ] AC1: Pack version pinned at case creation via a `policy.pack_pinned` event
- [ ] AC2: Published pack versions are immutable; edits create a new version
- [ ] AC3: Re-running or replaying a case uses the pinned version, never the current one
- [ ] AC4: The pinned version is displayed in the UI and included in the audit artefact

#### Change History
- [2026-07-25] Created from REQ-051

---

### STORY-033: Policy back-testing
**Status:** Backlog
**Priority:** P2
**PRD Ref:** REQ-052, G6
**Last Updated:** 2026-07-25

**As a** credit risk manager,
**I want** to run a proposed policy change against historical cases and see the delta before shipping it,
**So that** I can change risk appetite in a day with evidence instead of in six weeks on a hunch.

#### Acceptance Criteria
- [ ] AC1: A candidate pack runs against a corpus of completed cases using their stored evidence
- [ ] AC2: The delta report shows outcomes changed, approval-rate shift and risk-grade migration
- [ ] AC3: Individual flipped cases are inspectable with the specific rule that caused the flip
- [ ] AC4: Back-testing never mutates the original cases

#### Change History
- [2026-07-25] Created from REQ-052

---

# EPIC D — Integrations & Simulators

### STORY-040: Port and adapter framework
**Status:** Backlog
**Priority:** P0
**PRD Ref:** NREQ-004
**Last Updated:** 2026-07-25

**As a** platform engineer,
**I want** every external dependency behind a protocol with live and simulator adapters,
**So that** going to production swaps an adapter rather than touching an agent.

#### Acceptance Criteria
- [ ] AC1: Protocols defined for all eight ports in ARCHITECTURE.md §7
- [ ] AC2: Adapter selection is config-driven per port, mixable (live bureau + simulated CDR)
- [ ] AC3: Simulators return contract-accurate schemas identical to the live adapters
- [ ] AC4: Simulators model realistic latency distributions, not instant returns
- [ ] AC5: Failure injection supported — timeout, 500, malformed payload, partial data
- [ ] AC6: All external calls emit `external.*` events with request and response captured for audit

#### Change History
- [2026-07-25] Created from NREQ-004

---

### STORY-041: Credit bureau simulator (AU CCR)
**Status:** Backlog
**Priority:** P0
**PRD Ref:** NREQ-004, REQ-017
**Last Updated:** 2026-07-25

**As a** sales engineer,
**I want** a bureau simulator producing realistic Australian comprehensive credit files,
**So that** demos exercise real bureau interpretation logic without a bureau contract.

#### Acceptance Criteria
- [ ] AC1: Full CCR structure — score, file age, accounts, limits, RHI 24-month grids, FHI, defaults, judgments, enquiries
- [ ] AC2: Scenario-driven per persona, matching `config/scenarios/*.yaml`
- [ ] AC3: Realistic RHI patterns including clean, sporadic-late, deteriorating and recovering-after-hardship
- [ ] AC4: Undisclosed liabilities generated to exercise reconciliation
- [ ] AC5: Thin-file and no-file cases supported
- [ ] AC6: Response shape matches a documented real bureau contract closely enough that the live adapter is a transport change

#### Change History
- [2026-07-25] Created from NREQ-004

---

### STORY-042: Open banking simulator (CDR-shaped)
**Status:** Backlog
**Priority:** P0
**PRD Ref:** NREQ-004, REQ-016
**Last Updated:** 2026-07-25

**As a** sales engineer,
**I want** realistic 12-month transaction histories per persona,
**So that** expense categorisation, HEM comparison and conduct detection are demonstrated on believable data.

#### Acceptance Criteria
- [ ] AC1: 12 months of transactions generated per persona with realistic merchants, cadence and amounts
- [ ] AC2: Salary credits match the persona's income pattern (regular PAYG, variable gig, seasonal)
- [ ] AC3: Conduct signals injectable — dishonours, gambling, BNPL, payday lending, overdrawn days
- [ ] AC4: Recurring commitments present and detectable
- [ ] AC5: CDR-shaped consent lifecycle modelled, including consent expiry
- [ ] AC6: Edge case — an account with only 6 weeks of history exercises the thin-data path

#### Change History
- [2026-07-25] Created from NREQ-004

---

### STORY-043: Identity, AML and employer simulators
**Status:** Backlog
**Priority:** P1
**PRD Ref:** NREQ-004, REQ-012
**Last Updated:** 2026-07-25

**As a** sales engineer,
**I want** identity, screening and employment verification simulators with realistic noise,
**So that** KYC handling is demonstrated including the ambiguous cases that matter most.

#### Acceptance Criteria
- [ ] AC1: DVS-shaped document verification with per-field match results
- [ ] AC2: Biometric confidence scores including borderline values
- [ ] AC3: PEP/sanctions screening returning fuzzy-match candidates requiring adjudication, not just clean passes
- [ ] AC4: Employment verification with tenure and income confirmation
- [ ] AC5: Edge case — a common-name false positive on sanctions screening exercises the ECDD path

#### Change History
- [2026-07-25] Created from NREQ-004

---

### STORY-044: Secured-lending simulators (valuation, PPSR, NEVDIS)
**Status:** Backlog
**Priority:** P2
**PRD Ref:** REQ-023, NREQ-004
**Last Updated:** 2026-07-25

**As a** prospective buyer,
**I want** collateral valuation and encumbrance checks demonstrated on stubs,
**So that** the secured product path is credible before a single live integration exists.

#### Acceptance Criteria
- [ ] AC1: Vehicle valuation by make/model/year/km with a confidence range
- [ ] AC2: Property AVM valuation with a confidence band
- [ ] AC3: PPSR search returning registered security interests
- [ ] AC4: NEVDIS written-off and stolen status
- [ ] AC5: Edge case — an encumbered asset drives a payout condition precedent

#### Change History
- [2026-07-25] Created from REQ-023

---

# EPIC E — Mission Control & UI

### STORY-050: Live case processing view
**Status:** Revised
**Priority:** P0
**PRD Ref:** REQ-040 [REVISED], REQ-041, G5
**Last Updated:** 2026-07-25

**As a** credit assessor watching a case process,
**I want** to see every agent working live — what it is doing, what it has found, how long it has taken,
**So that** I trust the system because I can see it work, rather than being asked to trust a spinner.

#### Acceptance Criteria
- [ ] AC1: The agent dependency graph renders live with per-node state (pending, running, suspended, complete, failed) and animated transitions
- [ ] AC2: Each agent shows its current activity in plain language, updating as it works
- [ ] AC3: Findings stream into the view as they are emitted, not in a batch at the end
- [ ] AC4: Concurrent agents are visibly concurrent — the parallelism must be legible at a glance
- [ ] AC5: Wait states are unmistakable: what is being waited on, from whom, for how long, with SLA
- [ ] AC6: Case vitals are always visible — elapsed time, agents complete, evidence collected, conflicts open, confidence
- [ ] AC7: Motion is semantic — movement means work, stillness means waiting — and respects `prefers-reduced-motion`
- [ ] AC8: Sustains 60fps with 13 agents active

- [ ] AC9: [ADDED] Reached by drilling into a case from the work queue (STORY-090), with a persistent path back to the queue and the case reference always visible
- [ ] AC10: [ADDED] Multiple cases process concurrently; leaving this view does not pause the case, and returning shows current state rather than a replay

#### Technical Notes
Formerly the product's entry point. It is now a drill-down — the queue is what an officer looks at all day.

#### Change History
- [2026-07-25] Created from REQ-040
- [2026-07-25] [REVISED] No longer the landing screen. AC9/AC10 added for queue entry and background execution. The original framing implied a single-case console opened directly, which misrepresents how a lending floor operates.

---

### STORY-051: WebSocket event streaming to client
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-040, NREQ-001
**Last Updated:** 2026-07-25

**As a** platform engineer,
**I want** the client to subscribe to a case event stream and fold events into view state,
**So that** the UI is a projection of the audit trail and cannot drift from it.

#### Acceptance Criteria
- [ ] AC1: `/ws/cases/{id}` streams events from a client-supplied sequence number
- [ ] AC2: The client reducer is the same logic as the server projection — one definition of what an event means
- [ ] AC3: Reconnection replays missed events from the last received sequence with no gaps or duplicates
- [ ] AC4: Event-to-render latency under 250ms
- [ ] AC5: Edge case — a client far behind receives a snapshot plus a delta rather than a full replay

#### Change History
- [2026-07-25] Created from REQ-040

---

### STORY-052: Evidence Ledger
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-042
**Last Updated:** 2026-07-25

**As a** credit assessor,
**I want** to click any number in the memo and see the exact document, page and region it came from,
**So that** I can verify in seconds instead of reopening source systems.

#### Acceptance Criteria
- [ ] AC1: Every finding links to its evidence refs
- [ ] AC2: Document evidence opens the artefact at the right page with the region highlighted
- [ ] AC3: External evidence shows the source, the specific field and the retrieval timestamp
- [ ] AC4: Derived values expose their full derivation chain to source
- [ ] AC5: Provenance shown per value — agent, model, prompt version, policy version, timestamp
- [ ] AC6: The ledger is filterable by agent, source type and confidence

#### Change History
- [2026-07-25] Created from REQ-042

---

### STORY-053: Conflict Register
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-043
**Last Updated:** 2026-07-25

**As a** credit assessor,
**I want** every material disagreement surfaced prominently with both sides shown,
**So that** contradictions are decisions I make knowingly rather than things the system smooths over.

#### Acceptance Criteria
- [ ] AC1: Conflicts listed with type, severity, the conflicting values and their sources
- [ ] AC2: Agent dissents shown as first-class conflicts naming the disagreeing agents
- [ ] AC3: Conflicts are resolvable by an assessor with a recorded rationale
- [ ] AC4: Unresolved high-severity conflicts block `decision_ready`
- [ ] AC5: Conflicts are impossible to miss on the memo screen

#### Change History
- [2026-07-25] Created from REQ-043

---

### STORY-054: Credit memo and decision screen
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-021, REQ-033
**Last Updated:** 2026-07-25

**As a** credit assessor,
**I want** one screen with the recommendation, the rationale, the evidence and the decision action,
**So that** I can decide in under six minutes without leaving the page.

#### Acceptance Criteria
- [ ] AC1: Recommendation displayed with confidence and its drivers
- [ ] AC2: Serviceability shown with every input traceable and the sensitivity view available
- [ ] AC3: Policy results shown grouped by outcome, near-misses included
- [ ] AC4: Strengths, weaknesses, mitigants and conditions presented for scanning, not prose-dumped
- [ ] AC5: Decision actions available inline with mandatory reasoning capture
- [ ] AC6: Agreement or disagreement with the AI recommendation is captured explicitly
- [ ] AC7: The memo is exportable to PDF for the credit file

#### Change History
- [2026-07-25] Created from REQ-021

---

### STORY-055: Case timeline
**Status:** Backlog
**Priority:** P1
**PRD Ref:** REQ-045
**Last Updated:** 2026-07-25

**As a** compliance officer,
**I want** a complete chronological reconstruction of everything that happened on a case,
**So that** I can answer any audit question about it years later.

#### Acceptance Criteria
- [ ] AC1: Every event rendered chronologically with actor, action and duration
- [ ] AC2: Filterable by actor type, agent and event category
- [ ] AC3: Human actions visually distinct from agent actions
- [ ] AC4: Per-agent and per-case cost and token metrics shown
- [ ] AC5: Exportable as an audit artefact

#### Change History
- [2026-07-25] Created from REQ-045

---

### STORY-056: Value-delivered instrumentation
**Status:** Backlog
**Priority:** P1
**PRD Ref:** REQ-046, G7
**Last Updated:** 2026-07-25

**As a** head of lending operations evaluating this platform,
**I want** the system to quantify what it saved me on every case,
**So that** the business case is a number I can take to my board rather than a claim in a slide.

#### Acceptance Criteria
- [ ] AC1: Assessor minutes saved estimated per case against a configurable manual baseline
- [ ] AC2: Verification steps automated, evidence items processed and external calls made are counted
- [ ] AC3: Metrics aggregate across cases into an operations view
- [ ] AC4: The baseline is configurable per lender so the number is defensible in their terms
- [ ] AC5: Inference cost per case shown against time saved

#### Change History
- [2026-07-25] Created from REQ-046

---

# EPIC F — Decision & Human-in-the-Loop

### STORY-060: Typed intervention requests
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-030
**Last Updated:** 2026-07-25

**As a** credit assessor,
**I want** every wait state to state precisely what is needed, from whom, why, and by when,
**So that** nothing sits in a queue because nobody knew it was their turn.

#### Acceptance Criteria
- [ ] AC1: Types supported — `APPLICANT_DOCUMENT`, `APPLICANT_CLARIFICATION`, `ASSESSOR_JUDGEMENT`, `ASSESSOR_OVERRIDE`, `EXTERNAL_DEPENDENCY`
- [ ] AC2: Each carries reason, blocking impact, SLA and resolution channel
- [ ] AC3: Requests route to the correct queue and actor
- [ ] AC4: Resolution resumes the suspended node with context intact
- [ ] AC5: SLA breach escalates per configuration
- [ ] AC6: Edge case — two agents requesting the same item deduplicate into one applicant request

#### Change History
- [2026-07-25] Created from REQ-030

---

### STORY-061: Assessor mid-flight intervention
**Status:** Backlog
**Priority:** P1
**PRD Ref:** REQ-032
**Last Updated:** 2026-07-25

**As a** credit assessor,
**I want** to intervene in a running case without stopping it,
**So that** I can steer the investigation when I know something the system does not.

#### Acceptance Criteria
- [ ] AC1: Additional evidence can be requested mid-flight
- [ ] AC2: An agent can be re-run with an assessor note as additional context
- [ ] AC3: A policy rule can be overridden with mandatory recorded justification and authority level
- [ ] AC4: A case can be forced to the decision point with the gap recorded
- [ ] AC5: All interventions are events attributed to the assessor's identity

#### Change History
- [2026-07-25] Created from REQ-032

---

### STORY-062: Human decision capture
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-033
**Last Updated:** 2026-07-25

**As a** compliance officer,
**I want** the final decision recorded against an identified authorised human with their reasoning,
**So that** accountability is unambiguous and the AI recommendation is never mistaken for the decision.

#### Acceptance Criteria
- [ ] AC1: Outcomes supported — `APPROVE`, `APPROVE_WITH_CONDITIONS`, `DECLINE`, `REFER`, `WITHDRAW`
- [ ] AC2: Decision recorded with actor identity, role, timestamp and reasoning
- [ ] AC3: Agreement or disagreement with the AI recommendation captured explicitly
- [ ] AC4: Delegated authority enforced — amount and grade limits by role
- [ ] AC5: `Recommendation` and `Decision` remain distinct entities so the gap between them is measurable
- [ ] AC6: Edge case — a decision outside the actor's authority requires and records a second approver

#### Technical Notes
AC5 produces the dataset a risk committee will demand before agreeing to expand autonomy.

#### Change History
- [2026-07-25] Created from REQ-033

---

### STORY-063: Bounded straight-through processing
**Status:** Backlog
**Priority:** P2
**PRD Ref:** REQ-034
**Last Updated:** 2026-07-25

**As a** head of lending operations,
**I want** to delegate automatic approval within tightly bounded conditions,
**So that** obviously clean applications do not consume assessor time.

#### Acceptance Criteria
- [ ] AC1: STP requires all configured conditions — amount ceiling, risk grade floor, confidence floor, zero unresolved conflicts, zero policy exceptions
- [ ] AC2: STP is off by default and requires explicit enablement
- [ ] AC3: Every STP decision is sampled for post-decision human review at a configurable rate
- [ ] AC4: STP decisions are visually distinct everywhere they appear
- [ ] AC5: STP can be disabled instantly without a deployment

#### Change History
- [2026-07-25] Created from REQ-034

---

### STORY-064: Applicant portal
**Status:** Backlog
**Priority:** P2
**PRD Ref:** REQ-013
**Last Updated:** 2026-07-25

**As an** applicant,
**I want** to see where my application stands and upload what is needed,
**So that** I do not have to phone anyone to find out.

#### Acceptance Criteria
- [ ] AC1: Application status shown in plain language with no internal jargon
- [ ] AC2: Outstanding items listed with what is needed and why
- [ ] AC3: Upload supported with immediate acceptance or rejection feedback
- [ ] AC4: Quality rejection explains the specific problem
- [ ] AC5: Mobile-first — most applicants photograph documents on a phone

#### Change History
- [2026-07-25] Created from REQ-013

---

# EPIC G — Compliance & Audit

### STORY-070: Provenance record
**Status:** Backlog
**Priority:** P0
**PRD Ref:** NREQ-002
**Last Updated:** 2026-07-25

**As a** compliance officer,
**I want** every assertion traceable to its model, prompt version, policy version and source,
**So that** I can reconstruct any decision indefinitely.

#### Acceptance Criteria
- [ ] AC1: Every finding records agent, model, provider, prompt version, timestamp and evidence refs
- [ ] AC2: Prompt versions are content-hashed and stored
- [ ] AC3: The provenance record is exportable per case
- [ ] AC4: Provenance survives model and prompt upgrades — historical cases retain what actually ran

#### Change History
- [2026-07-25] Created from NREQ-002

---

### STORY-071: Statutory artefact generation
**Status:** Backlog
**Priority:** P1
**PRD Ref:** REQ-022
**Last Updated:** 2026-07-25

**As a** compliance officer,
**I want** required disclosures generated automatically for every case,
**So that** compliance is a by-product of processing rather than a separate workflow.

#### Acceptance Criteria
- [ ] AC1: Written assessment (NCCP s132) generated for every case
- [ ] AC2: Credit guide and credit proposal disclosure generated
- [ ] AC3: Adverse action reasons generated on decline per RG 271, in plain language, without exposing model internals
- [ ] AC4: Artefacts versioned and immutable once issued
- [ ] AC5: Edge case — a decline driven by a bureau factor cites the bureau and the applicant's correction rights

#### Change History
- [2026-07-25] Created from REQ-022

---

### STORY-072: PII protection and redaction
**Status:** Backlog
**Priority:** P0
**PRD Ref:** NREQ-006
**Last Updated:** 2026-07-25

**As a** lender's security architect,
**I want** PII encrypted, access-controlled and redacted from logs and external prompts,
**So that** the platform passes our security review and our Privacy Act obligations hold.

#### Acceptance Criteria
- [ ] AC1: PII encrypted at rest and in transit
- [ ] AC2: Role-based access control on all case data
- [ ] AC3: PII redacted from application logs
- [ ] AC4: Redaction applied in the LLM gateway for any non-local provider — enforced at the single choke point
- [ ] AC5: Data residency configurable to Australia
- [ ] AC6: Access to a case is itself an auditable event

#### Change History
- [2026-07-25] Created from NREQ-006

---

# EPIC H — Demo, Data & Packaging

### STORY-080: Scenario library
**Status:** Backlog
**Priority:** P0
**PRD Ref:** NREQ-004, NREQ-005
**Last Updated:** 2026-07-25

**As a** sales engineer,
**I want** nine curated personas spanning the full decision surface, each doubling as a regression test,
**So that** demos are compelling and repeatable and the same data proves correctness.

#### Acceptance Criteria
- [ ] AC1: Nine scenarios per `docs/TEST_SCENARIOS.md` — clean approve, thin file, undisclosed debt, income mismatch, fraud signals, hardship history, self-employed, expense blowout, document quality failure
- [ ] AC2: Each defines persona, application, bureau, banking, documents, injected events and expected outcome
- [ ] AC3: Each runs end to end and reaches its expected outcome
- [ ] AC4: Each doubles as an automated regression test
- [ ] AC5: Selectable from the UI for a one-click demo

#### Change History
- [2026-07-25] Created from NREQ-004

---

### STORY-081: One-command local deployment
**Status:** Backlog
**Priority:** P0
**PRD Ref:** NREQ-005
**Last Updated:** 2026-07-25

**As a** sales engineer,
**I want** the entire platform to start with one command on a laptop with no network,
**So that** a demo never fails because of wifi, a key or a cloud outage.

#### Acceptance Criteria
- [ ] AC1: `docker compose up` starts web, API, database and inference
- [ ] AC2: Runs fully offline with no API keys
- [ ] AC3: Seed data and scenarios load automatically on first run
- [ ] AC4: Cold start to a running demo in under 3 minutes
- [ ] AC5: Falls back to the `scripted` provider automatically if no inference backend is reachable

#### Change History
- [2026-07-25] Created from NREQ-005

---

### STORY-082: Design system and brand configuration
**Status:** Backlog
**Priority:** P1
**PRD Ref:** NREQ-008
**Last Updated:** 2026-07-25

**As a** prospective buyer,
**I want** to see the platform in my own brand during evaluation,
**So that** I can picture it as my system rather than someone else's product.

#### Acceptance Criteria
- [ ] AC1: A token-based design system covers colour, type, spacing, motion and elevation
- [ ] AC2: Brand is a single config — name, logo, palette — with no hard-coded references anywhere
- [ ] AC3: Dark and light themes both fully supported
- [ ] AC4: WCAG 2.2 AA verified, including contrast under motion
- [ ] AC5: `prefers-reduced-motion` honoured throughout

#### Change History
- [2026-07-25] Created from NREQ-008

---

### STORY-083: Guided demo mode
**Status:** Backlog
**Priority:** P2
**PRD Ref:** NREQ-005, G7
**Last Updated:** 2026-07-25

**As a** sales engineer presenting to a lender,
**I want** a guided mode that walks the buyer through the story with controllable pacing,
**So that** the demo lands the argument rather than just showing screens.

#### Acceptance Criteria
- [ ] AC1: A scripted walkthrough highlights the differentiating moments in sequence
- [ ] AC2: Pacing is controllable — pause, step, speed up
- [ ] AC3: Presenter notes available off-screen
- [ ] AC4: Any scenario can be launched at any point
- [ ] AC5: Guided mode is visually indistinguishable from live operation

#### Change History
- [2026-07-25] Created from NREQ-005

---

# EPIC I — Work Queue & Origination Floor

*Added 2026-07-25. The queue is the product's primary surface; everything else drills down from it.*

### STORY-090: Live work queue
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-060, REQ-061, REQ-066, REQ-067
**Last Updated:** 2026-07-25

**As a** lending operations officer,
**I want** one live list of every application in flight with its status and what it is waiting on,
**So that** I can work my day from a queue instead of hunting through systems for what needs attention.

#### Acceptance Criteria
- [ ] AC1: The queue shows reference, applicant, product, amount, channel, arrival time, status, SLA position and — once processed — the AI recommendation
- [ ] AC2: New arrivals appear without a refresh, visibly but without stealing focus from work in progress
- [ ] AC3: All nine lifecycle statuses from REQ-061 are represented and visually distinct
- [ ] AC4: Filterable and groupable by status, SLA breach, product, channel and recommendation
- [ ] AC5: Cases update live in the queue while processing — the officer does not have to sit inside a case to see it progress
- [ ] AC6: Multiple cases process concurrently without interfering with each other
- [ ] AC7: Queue-level vitals — depth by status, SLA breaches, throughput today, officer capacity

#### Change History
- [2026-07-25] Created from REQ-060

---

### STORY-091: Case pick-up and dispatch
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-062, REQ-063
**Last Updated:** 2026-07-25

**As a** lending operations officer,
**I want** to start processing a case that has its documents, and be told clearly when one is not ready,
**So that** work starts deliberately and I never kick off a case that will immediately stall.

#### Acceptance Criteria
- [ ] AC1: Cases in `DOCUMENTS_RECEIVED` expose a **Process** action; other statuses do not
- [ ] AC2: Attempting to process an incomplete case states exactly what is outstanding and who it is with
- [ ] AC3: Dispatch is recorded as an event attributed to the officer who initiated it
- [ ] AC4: The same dispatch path is drivable by an auto-dispatch rule, so the queue can later run itself — manual pick-up is v1's default, not an architectural assumption
- [ ] AC5: Edge case — a case whose documents are later invalidated returns to `AWAITING_DOCUMENTS` rather than failing mid-graph

#### Change History
- [2026-07-25] Created from REQ-062

---

### STORY-092: Auto-decline on hard policy knockout
**Status:** Backlog
**Priority:** P1
**PRD Ref:** REQ-064
**Last Updated:** 2026-07-25

**As a** head of lending operations,
**I want** applications that fail a hard policy knockout terminated at intake,
**So that** obviously ineligible applications never consume agent cost or officer time.

#### Acceptance Criteria
- [ ] AC1: Hard knockouts evaluated at intake — undischarged bankruptcy, outside product bounds, failed identity, prohibited purpose
- [ ] AC2: The case terminates at `AUTO_DECLINED` without dispatching downstream agents
- [ ] AC3: Adverse action reasons are still generated per RG 271, and the case remains fully auditable
- [ ] AC4: Auto-declined cases are visually distinct and reviewable, but never enter the credit officer's action queue
- [ ] AC5: Auto-decline is sampled for post-decision human review at a configurable rate
- [ ] AC6: Edge case — a knockout resting on a disputed bureau entry routes to `REFER`, not auto-decline

#### Change History
- [2026-07-25] Created from REQ-064

---

### STORY-093: Fraud hold as a distinct terminal state
**Status:** Backlog
**Priority:** P1
**PRD Ref:** REQ-065
**Last Updated:** 2026-07-25

**As a** financial crime officer,
**I want** cases on fraud hold routed to me and made un-approvable,
**So that** a credit officer cannot resolve a suspected fraud by approving the loan.

#### Acceptance Criteria
- [ ] AC1: `FRAUD_HOLD` blocks approval, decline and auto-decline — the case cannot reach a credit outcome while held
- [ ] AC2: Held cases route to the financial crime queue, not the credit queue
- [ ] AC3: Clearing a hold requires financial-crime authority and a recorded rationale
- [ ] AC4: Held cases retain the full evidence and agent record for investigation
- [ ] AC5: Applicant-facing communication on a held case discloses nothing about detection methodology

#### Change History
- [2026-07-25] Created from REQ-065

---

### STORY-094: Applicant upload link and document portal
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-070, REQ-071
**Last Updated:** 2026-07-25

**As a** credit assessor,
**I want** to see exactly what the applicant submitted, as they submitted it,
**So that** I can judge the source material rather than only the system's interpretation of it.

#### Acceptance Criteria
- [ ] AC1: Evidence requests issue a secure, expiring upload link — no account creation, no email attachments
- [ ] AC2: Link issue, first open, device and every upload are recorded as case events
- [ ] AC3: The portal view shows original filenames, sizes, page counts, receipt timestamps and channel, pre-processing
- [ ] AC4: Original artefacts remain retrievable unchanged for the life of the record
- [ ] AC5: Link expiry and re-issue are handled without losing the case's document history

#### Change History
- [2026-07-25] Created from REQ-070

---

### STORY-095: Merged bundle splitting
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-072, REQ-073
**Last Updated:** 2026-07-25

**As a** credit assessor,
**I want** a single scanned PDF containing several different documents split and classified automatically,
**So that** I stop spending my morning cutting up customer scans by hand.

#### Acceptance Criteria
- [ ] AC1: Logical document boundaries detected within one file — e.g. a 14-page scan yielding two payslips, a bank statement, a driver licence and a Notice of Assessment
- [ ] AC2: Each fragment becomes an independent document with its own type, classification confidence, page range and extraction schema
- [ ] AC3: Page ranges are contiguous, complete and non-overlapping — every page of the source is accounted for
- [ ] AC4: Below-threshold classification routes to human confirmation rather than force-fitting a schema
- [ ] AC5: Split results are correctable by a human, and the correction is recorded as training signal
- [ ] AC6: Edge case — two consecutive payslips from the same employer are separated as two documents, not merged into one
- [ ] AC7: Edge case — a page belonging to no recognised type is surfaced rather than silently dropped

#### Technical Notes
The demo moment. Every assessor in the room has done this by hand.

#### Change History
- [2026-07-25] Created from REQ-072

---

### STORY-096: Entity extraction review surface
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-074, REQ-075, REQ-078
**Last Updated:** 2026-07-25

**As a** credit assessor,
**I want** to review every extracted field with its own confidence and see exactly where in the page it was read from,
**So that** I can verify the extraction in seconds instead of re-reading the document.

#### Acceptance Criteria
- [ ] AC1: Each entity displays its own confidence, independent of the document's classification confidence
- [ ] AC2: Selecting an entity highlights its bounding box on the source page; selecting a region reveals the entity read from it
- [ ] AC3: Entities below the confidence threshold are visually flagged and routed for confirmation
- [ ] AC4: Entities are correctable by a human, with the original value, the correction and the actor all retained
- [ ] AC5: Extraction schema is per document type — a payslip and a Notice of Assessment do not share fields
- [ ] AC6: Quality failure triggers a specific re-request stating the actual problem (illegible, wrong period, wrong type)

#### Change History
- [2026-07-25] Created from REQ-074

---

### STORY-097: Document redaction
**Status:** Backlog
**Priority:** P1
**PRD Ref:** REQ-076, NREQ-006
**Last Updated:** 2026-07-25

**As a** lender's privacy officer,
**I want** PII masked before document content reaches any non-local model, and a redacted view for roles that do not need full PII,
**So that** our Privacy Act obligations hold by construction rather than by policy.

#### Acceptance Criteria
- [ ] AC1: PII entities identified per document type — full name, DOB, TFN, account and BSB numbers, licence number, address
- [ ] AC2: Redaction applied before content leaves the local perimeter for any non-local provider
- [ ] AC3: A redacted document view exists and is the default for roles without full-PII entitlement
- [ ] AC4: Redaction is recorded per field and is auditable — what was masked, when, under which rule
- [ ] AC5: Reveal is restricted to entitled roles, and each reveal is itself an auditable event
- [ ] AC6: Edge case — over-redaction that removes a field required for assessment is detected and surfaced

#### Change History
- [2026-07-25] Created from REQ-076

---

### STORY-098: Document-level fraud checks
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-077
**Last Updated:** 2026-07-25

**As a** financial crime officer,
**I want** every document examined for alteration before its contents are trusted,
**So that** a falsified payslip is caught before it becomes verified income.

#### Acceptance Criteria
- [ ] AC1: Font and text-metric consistency checked within and across pages of one document
- [ ] AC2: Embedded metadata and producer analysed — a payslip authored in an image editor is a signal
- [ ] AC3: Arithmetic self-consistency verified — period amounts must foot to stated YTD totals
- [ ] AC4: Digital alteration signals assessed — resampling, splicing, inconsistent compression
- [ ] AC5: Duplicate and re-use detection across the case corpus — the same document under two applicant names is a strong signal
- [ ] AC6: Results feed the Fraud & Integrity Agent (STORY-019) rather than deciding anything alone
- [ ] AC7: Edge case — a legitimately re-issued or amended payslip is not flagged purely for differing from its predecessor

#### Change History
- [2026-07-25] Created from REQ-077

---

# EPIC J — Rule Library & Policy Ingestion

*Added 2026-07-26. The deciding layer is finite and belongs to the business, not to engineering.*

### STORY-099: Business-facing rule library
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-080, REQ-081
**Last Updated:** 2026-07-26

**As a** credit risk manager,
**I want** to read and change every lending rule myself, in plain language,
**So that** credit policy is something I own rather than something I file a ticket about.

#### Acceptance Criteria
- [ ] AC1: Every rule in the active pack is listed with identifier, plain-language description, expression, severity, citation and active/archived state
- [ ] AC2: Rules are grouped by category — hard knockout, serviceability, income, expenses and conduct, bureau, identity and fraud
- [ ] AC3: Rules can be added, edited and archived by an authorised business user with no engineering involvement
- [ ] AC4: Archiving is reversible; deletion is not offered, because a rule that once applied must remain reconstructable
- [ ] AC5: Every change records the actor, timestamp and rationale
- [ ] AC6: Severity is explicit and drives outcome — `KNOCKOUT`, `DECLINE`, `REFER`, `HARD`, `WARN`
- [ ] AC7: Edge case — editing a rule referenced by an in-flight case does not affect that case, which stays pinned to its original pack version

#### Change History
- [2026-07-26] Created from REQ-080

---

### STORY-100: Credit policy document ingestion
**Status:** Backlog
**Priority:** P1
**PRD Ref:** REQ-083, REQ-084
**Last Updated:** 2026-07-26

**As a** credit risk manager onboarding onto Aperture,
**I want** to upload the credit policy document I already have and get back candidate rules,
**So that** implementation starts from my existing policy instead of months of workshops.

#### Acceptance Criteria
- [ ] AC1: A policy document (PDF or DOCX, up to 200 pages) is ingested, sectioned, and its normative clauses identified
- [ ] AC2: Clauses are mapped to the rule schema and presented as **candidate** rules — never activated automatically
- [ ] AC3: Each candidate carries its own extraction confidence, independent of any other
- [ ] AC4: Each candidate cites its source clause — document, section and page — so it can be verified against the original
- [ ] AC5: Candidates below the review threshold are visually flagged
- [ ] AC6: Candidates are editable before activation
- [ ] AC7: Edge case — a clause that is directional but not testable ("lend prudently") is surfaced as unmappable rather than invented into a false threshold

#### Technical Notes
The commercial unlock. Every lender has this document; no system has ever read it. Strictly a proposal mechanism — a model that silently rewrote lending policy would be indefensible.

#### Change History
- [2026-07-26] Created from REQ-083

---

### STORY-101: Rule conflict detection
**Status:** Backlog
**Priority:** P1
**PRD Ref:** REQ-085
**Last Updated:** 2026-07-26

**As a** credit risk manager,
**I want** to be told when a proposed rule contradicts, duplicates or narrows one already active,
**So that** I never publish a pack that quietly disagrees with itself.

#### Acceptance Criteria
- [ ] AC1: Contradiction, duplication and narrowing are each detected and named as distinct relationships
- [ ] AC2: The conflicting active rule is identified, with a plain statement of what activation would do to it
- [ ] AC3: Conflicts are surfaced before activation, not at publication
- [ ] AC4: Resolution options are offered — supersede, coexist, or discard the candidate
- [ ] AC5: Edge case — a candidate narrowing an active threshold (3% gambling ceiling against an active 5%) is reported as narrowing, not as a contradiction

#### Change History
- [2026-07-26] Created from REQ-085

---

### STORY-102: Back-test as a publication gate
**Status:** Backlog
**Priority:** P1
**PRD Ref:** REQ-086, REQ-052
**Last Updated:** 2026-07-26

**As a** credit risk manager,
**I want** every pending change set replayed against completed cases before it goes live,
**So that** I change risk appetite with evidence rather than on a hunch.

#### Acceptance Criteria
- [ ] AC1: A pending change set is replayed against the completed-case corpus using stored evidence
- [ ] AC2: The report shows outcomes changed, approval-rate shift and risk-grade migration
- [ ] AC3: Every flipped case is inspectable down to the specific rule that flipped it
- [ ] AC4: Back-testing never mutates the original cases
- [ ] AC5: Publication is gated on a back-test having been run against the current change set
- [ ] AC6: Publishing creates a new immutable pack version; in-flight cases retain their pinned version

#### Technical Notes
Promotes STORY-033 from optional analysis to a gate. Same replay mechanism as STORY-004 — one capability, several sales objections answered.

#### Change History
- [2026-07-26] Created from REQ-086; supersedes the optional framing in STORY-033

---

# EPIC K — Channel & Fulfilment Integration

*Added 2026-07-26 from the Session 5 gap analysis. Straight-through is an end-to-end claim. Applications arrive through a route the platform did not define, and approvals leave through a human re-keying into the core. Both ends are re-key points, and every re-key point gives back the time saving and breaks the audit trail.*

### STORY-110: Channel-agnostic inbound contract
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-090, REQ-093
**Last Updated:** 2026-07-26

**As a** platform engineer integrating a new origination channel,
**I want** one inbound contract that every channel submits through, with a structured response it can act on,
**So that** adding an aggregator is an adapter and a mapping, not a change to the kernel or to any agent.

#### Acceptance Criteria
- [ ] AC1: `ChannelIngestionPort` accepts a versioned envelope carrying channel id, submitting party, payload format, payload and idempotency key
- [ ] AC2: Adapters exist for broker aggregator, direct web capture, public API, dealer point-of-sale and comparison-site referral, all producing the same internal case
- [ ] AC3: Every submission returns a structured acknowledgement — outcome, Aperture case reference, and for a rejection an itemised list of reason codes each with a plain-language message, the offending field and a correctable/resubmittable flag
- [ ] AC4: Reason codes are a published, versioned enumeration; a rejection never returns a bare HTTP status or free text
- [ ] AC5: A test asserts no agent, rule, scorecard or projection branches on channel, except the attribution path in STORY-113
- [ ] AC6: Edge case — the same idempotency key posted twice returns the original outcome and the original case reference, and creates no second case
- [ ] AC7: Edge case — a submission that is well-formed but for a product the lender does not offer is rejected with a specific reason code, not a generic validation failure

#### Technical Notes
The idempotency key is the aggregator's own submission id where one is supplied, so a broker retry after a network timeout is provably safe.

#### Change History
- [2026-07-26] Created from REQ-090

---

### STORY-111: LIXI2 CAL ingestion and schema mapping
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-091, REQ-092
**Last Updated:** 2026-07-26

**As a** broker submitting through AFG, Connective, Simpology or Salestrekker,
**I want** my LIXI2 CAL submission accepted and validated the way the standard defines,
**So that** I lodge from the system I already use and I am told precisely what is wrong when it is wrong.

#### Acceptance Criteria
- [ ] AC1: LIXI2 CAL XML is schema-validated against the declared schema version before any other processing
- [ ] AC2: Validation returns **every** violation in one response with the XPath of each offending element — never the first failure only
- [ ] AC3: Supported schema versions are configuration; an unsupported or undeclared version is rejected as such rather than parsed optimistically
- [ ] AC4: A declarative, versioned mapping per channel and format populates the internal application schema, and every mapped field records the source path it came from
- [ ] AC5: The mapping version is pinned to the case at instantiation, so a submission remains reproducible after the mapping changes
- [ ] AC6: Aggregator-specific extension elements are retained verbatim on the case even where the mapping does not consume them
- [ ] AC7: Edge case — a valid document containing an element the mapping cannot place is accepted, with the value retained as unmapped data and flagged for mapping review, not discarded
- [ ] AC8: Edge case — a joint application arriving with two applicant nodes but one income node is rejected with a field-specific reason rather than assessed on half the picture

#### Technical Notes
The aggregators do not all emit identical LIXI. Treat per-aggregator quirks as mapping configuration, never as branching code, or the first three integrations will fork the parser.

#### Change History
- [2026-07-26] Created from REQ-091

---

### STORY-112: Cross-channel duplicate detection
**Status:** Backlog
**Priority:** P1
**PRD Ref:** REQ-094
**Last Updated:** 2026-07-26

**As a** head of lending operations,
**I want** to know when the same applicant reaches us twice through different channels,
**So that** we do not assess one person as two customers, pay two commissions, or pull two bureau files on one applicant.

#### Acceptance Criteria
- [ ] AC1: Every submission is matched against in-flight and recently closed applications on identity, contact, employment and loan attributes before a case is instantiated
- [ ] AC2: Relationships are typed — exact resubmission, same applicant via a second broker, same applicant via broker and direct, household or shared-attribute cluster
- [ ] AC3: Each type has a configured handling — block, link to the existing case, or flag for human decision — and the handling applied is recorded as an event
- [ ] AC4: A multi-broker submission is surfaced to operations naming both channels and both brokers, because it changes the commission position and the risk picture at once
- [ ] AC5: A blocked or linked submission still returns a structured response the channel can display (STORY-110 AC3)
- [ ] AC6: Edge case — two genuinely different applicants at one address with one shared phone number (an adult child and a parent) are clustered for review, not merged or blocked
- [ ] AC7: Edge case — a legitimate re-application after a decline, outside the configured re-application window, is not treated as a duplicate

#### Change History
- [2026-07-26] Created from REQ-094

---

### STORY-113: Channel attribution and broker quality scoring
**Status:** Backlog
**Priority:** P2
**PRD Ref:** REQ-095
**Last Updated:** 2026-07-26

**As a** head of lending operations,
**I want** submission quality measured per broker and per aggregator,
**So that** I manage my distribution on evidence rather than on the volume table.

#### Acceptance Criteria
- [ ] AC1: Every case permanently records originating channel, aggregator, broker entity, individual broker and any referral identifier
- [ ] AC2: Per broker and per aggregator: submission volume, validation rejection rate, document re-request rate, decline rate, fraud-flag rate, verified-versus-declared income variance, time to a complete evidence bundle
- [ ] AC3: Metrics are reported with sample sizes; a broker below the minimum volume shows as insufficient data rather than as a score
- [ ] AC4: A test asserts broker and channel attributes are unreachable from every credit rule, scorecard and pricing path — attribution informs distribution management, never an individual credit decision
- [ ] AC5: Deterioration in a broker's quality metrics beyond a threshold raises an alert to a named distribution owner
- [ ] AC6: Edge case — a broker who moves aggregator retains their history under the broker identity rather than starting again as a new party

#### Technical Notes
AC4 is not optional tidiness. Pricing or declining an individual applicant on the identity of the broker who lodged the file is indefensible, and it is the obvious shortcut once the data exists.

#### Change History
- [2026-07-26] Created from REQ-095

---

### STORY-114: Contract and disclosure generation
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-096
**Last Updated:** 2026-07-26

**As a** lending operations officer,
**I want** the contract and disclosure set generated from the approved structure itself,
**So that** nobody re-types an approved figure into a document template and nobody discovers the difference at settlement.

#### Acceptance Criteria
- [ ] AC1: The document set generates from the approved structure — amount, rate, term, repayment, fees, conditions, security — held on the case
- [ ] AC2: The set covers the credit contract, the pre-contractual statement and information statement required by the National Credit Code, direct debit authority and any product-specific schedule
- [ ] AC3: No generated field is manually enterable; every figure resolves to the decisioned value with an evidence reference
- [ ] AC4: A discrepancy between the approved structure and any generated document blocks issue and names the field
- [ ] AC5: Generated documents are versioned, immutable once issued, and attached to the case
- [ ] AC6: Regenerating after an approved variation produces a new version and supersedes rather than overwrites the previous set
- [ ] AC7: Edge case — an approval carrying an unsatisfied condition precedent generates the contract but cannot issue it until the condition is evidenced

#### Change History
- [2026-07-26] Created from REQ-096

---

### STORY-115: E-signature dispatch and tracking
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-097
**Last Updated:** 2026-07-26

**As a** lending operations officer,
**I want** signing dispatched and tracked per signatory inside the case,
**So that** I can see who has signed without logging into the signing provider, and settlement cannot run on an incomplete set.

#### Acceptance Criteria
- [ ] AC1: `ESignaturePort` is implemented with an Annature/DocuSign-shaped live adapter and a contract-accurate simulator (NREQ-004)
- [ ] AC2: Envelope states `DISPATCHED`, `VIEWED`, `PARTIALLY_SIGNED`, `COMPLETED`, `DECLINED`, `EXPIRED`, `VOIDED` are tracked, each transition recorded as a case event
- [ ] AC3: Joint applicants and guarantors are tracked per signatory, not per envelope, and the outstanding party is always identifiable
- [ ] AC4: Consent to sign electronically is captured and retained per the Electronic Transactions Act 1999
- [ ] AC5: Signed artefacts and the provider's completion certificate are retrieved and stored on the case
- [ ] AC6: Expiry raises a re-issue decision to operations rather than lapsing silently
- [ ] AC7: Withdrawing or superseding an offer voids every outstanding envelope for that offer
- [ ] AC8: Edge case — one of two joint signatories declines; the envelope does not complete, settlement remains blocked, and the case routes back to the credit officer rather than to operations

#### Change History
- [2026-07-26] Created from REQ-097

---

### STORY-116: Core banking account creation and disbursement
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-098
**Last Updated:** 2026-07-26

**As a** head of lending operations,
**I want** the approved loan opened in our core and disbursed without anyone re-keying it,
**So that** the straight-through claim survives the last mile, where it currently dies.

#### Acceptance Criteria
- [ ] AC1: `CoreBankingPort` is implemented with a simulator shaped to the Ultracs, Sandstone, Mambu and Temenos operation set — customer create/link, account open, disbursement instruction, status read
- [ ] AC2: The loan account is opened against the approved structure with no re-entered values
- [ ] AC3: The settlement and disbursement instruction carries payee, amount, method and value date; for a refinance or consolidation it carries a payout instruction per retiring liability (STORY-120)
- [ ] AC4: Every operation is idempotent under a case-scoped instruction key, so a retry after a timeout cannot disburse twice — proven by a test that replays a timed-out call
- [ ] AC5: Disbursement releases only when all signatures are complete, all conditions precedent are evidenced, required security is registered (STORY-117) and no fraud hold is open
- [ ] AC6: Every core operation emits an `external.*` event with request and response captured for audit (STORY-040 AC6)
- [ ] AC7: Edge case — the core accepts account creation and then fails on disbursement; the case holds in a defined partial-fulfilment state naming exactly what completed, and never retries the account creation blindly

#### Technical Notes
AC7 is the failure mode that matters. A partially fulfilled settlement recovered by guesswork is how a customer ends up with two loan accounts.

#### Change History
- [2026-07-26] Created from REQ-098

---

### STORY-117: Security registration and fulfilment reconciliation
**Status:** Backlog
**Priority:** P1
**PRD Ref:** REQ-099
**Last Updated:** 2026-07-26

**As a** compliance officer,
**I want** security registered in time and the core reconciled against what was approved,
**So that** our interest is perfected and no loan exists on terms nobody approved.

#### Acceptance Criteria
- [ ] AC1: `SecurityRegistrationPort` registers a personal property security interest on the PPSR under the PPS Act 2009, and lodges a mortgage where the product requires it
- [ ] AC2: Registration occurs within the configured window required to perfect the interest and preserve priority; the window is product configuration, not code
- [ ] AC3: The registration identifier and its timestamp are stored against the case and included in the audit artefact
- [ ] AC4: After the core is updated, a field-by-field reconciliation compares account, principal, rate, term, fee set, repayment, security and customer link against the approved structure
- [ ] AC5: A mismatch raises a blocking exception to operations naming the field, the approved value and the core value; it is never auto-corrected in either direction
- [ ] AC6: Reconciliation runs on a schedule after settlement as well as at settlement, so a later change in the core is detected
- [ ] AC7: Edge case — registration fails or is rejected by the register; disbursement remains blocked and the case escalates rather than proceeding unsecured

#### Change History
- [2026-07-26] Created from REQ-099

---

# EPIC L — Customer, Authority & Offer Management

*Added 2026-07-26 from the Session 5 gap analysis. Three assumptions v1 made that a real lender cannot: that the applicant is a stranger, that `REFER` has somewhere to go, and that a recommended counter-offer is the same thing as an offer the applicant can accept. Consent sits here too, because it is the permission everything else in the file rests on.*

### STORY-118: Customer master lookup and identity resolution
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-100
**Last Updated:** 2026-07-26

**As a** credit assessor,
**I want** to know immediately whether this applicant is already our customer and what they already hold,
**So that** I am not assessing a twelve-year relationship as though a stranger walked in.

#### Acceptance Criteria
- [ ] AC1: `CustomerMasterPort` is queried against the core before assessment, with a simulator adapter for the demo path
- [ ] AC2: Resolution returns candidates with a match confidence and the specific attributes that matched
- [ ] AC3: An ambiguous outcome — multiple candidates above threshold, or one candidate in the ambiguous band — is presented for human confirmation and never auto-linked
- [ ] AC4: A resolved customer brings forward existing facilities, prior applications, prior declines and any current hardship arrangement
- [ ] AC5: The resolution outcome is a case event either way — *no existing relationship found* is recorded as a finding, not left as an absence
- [ ] AC6: A confirmed link is reversible by an authorised officer with a recorded rationale, because a wrong merge is worse than a missed one
- [ ] AC7: Edge case — an applicant whose name has changed since their last facility (marriage, deed poll) resolves on the remaining attributes rather than failing to match
- [ ] AC8: Edge case — a former customer whose relationship was closed after a fraud finding surfaces that history to the assessor rather than presenting as a clean new applicant

#### Change History
- [2026-07-26] Created from REQ-100

---

### STORY-119: Total relationship exposure and concentration limits
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-101
**Last Updated:** 2026-07-26

**As a** credit risk manager,
**I want** every facility a customer holds aggregated into one exposure figure that the rules evaluate against,
**So that** five individually acceptable loans cannot add up to an unacceptable single-name exposure.

#### Acceptance Criteria
- [ ] AC1: Drawn balances, undrawn limits, contingent exposures and exposures held jointly or as guarantor aggregate deterministically into total relationship exposure — no LLM inference in the path (NREQ-009)
- [ ] AC2: Policy rules evaluate the proposed facility against total exposure, not the application alone: single-name ceilings, product sub-limits, and defined attribution for joint and guaranteed exposure
- [ ] AC3: Every exposure input carries an evidence reference to the core record it was read from (REQ-042)
- [ ] AC4: Exposure appears in the credit memo as a stated position with its composition itemised, not as a single number
- [ ] AC5: Breach of a concentration limit produces a `REFER` with the specific limit and the amount of the breach named
- [ ] AC6: Edge case — a facility held jointly with a party who is not on this application is attributed per the configured rule (full, half or excluded) and the attribution used is stated, never left implicit
- [ ] AC7: Edge case — the customer master is unavailable; the case cannot proceed to approval on the assumption of zero existing exposure, and routes per the degraded-mode policy (STORY-138)

#### Change History
- [2026-07-26] Created from REQ-101

---

### STORY-120: Existing commitments in serviceability, refinance and cross-sell detection
**Status:** Backlog
**Priority:** P1
**PRD Ref:** REQ-102
**Last Updated:** 2026-07-26

**As a** credit assessor,
**I want** repayments on facilities the customer holds with us pulled into serviceability automatically,
**So that** the calculation reflects what we can already see rather than what the applicant remembered to declare.

#### Acceptance Criteria
- [ ] AC1: Repayments on internally held facilities enter the serviceability calculation from the core record, not from the declaration
- [ ] AC2: Internal commitments are reconciled three ways — core, declaration and bureau file (STORY-018 AC5)
- [ ] AC3: A commitment visible in the core but absent from the declaration raises a `Conflict`; it is never silently corrected, because the omission is itself information
- [ ] AC4: An application that would retire an existing facility is typed as a refinance or consolidation, each retiring facility identified with its payout figure
- [ ] AC5: Serviceability for a refinance is computed on the post-settlement commitment position, with no double-counting of the facility being retired
- [ ] AC6: Retention and cross-sell signals are surfaced to operations as commercial information and are provably absent from the unsuitability assessment (NCCP s128–131)
- [ ] AC7: Edge case — a facility in an active hardship arrangement is not treated as a routine commitment; it routes to the vulnerability pathway (STORY-137) before any consolidation is proposed

#### Technical Notes
AC7 is the one that gets a lender in trouble. Consolidating a customer already in hardship into a larger facility is precisely the pattern ASIC looks for.

#### Change History
- [2026-07-26] Created from REQ-102

---

### STORY-121: Delegated lending authority matrix
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-103
**Last Updated:** 2026-07-26

**As a** compliance officer,
**I want** approval authority enforced by the system rather than remembered by the officer,
**So that** no loan is ever approved beyond the authority of the person who approved it.

#### Acceptance Criteria
- [ ] AC1: The delegation matrix is versioned configuration over role, product, amount band, risk grade, security position and exception type
- [ ] AC2: Enforcement holds at the API as well as in the UI — a decision exceeding the actor's delegation cannot be recorded by any route
- [ ] AC3: A blocked attempt is logged as a rejected action naming the delegation that blocked it and the authority that would be required
- [ ] AC4: Each officer's delegation records the instrument that granted it, an effective-from date and an expiry
- [ ] AC5: An expired delegation confers no authority, and expiry is visible to the officer before it happens
- [ ] AC6: The matrix version applied to a decision is pinned and appears in the audit artefact
- [ ] AC7: Edge case — an approval within authority that is later varied upward beyond that authority requires re-approval at the higher level; the original approval does not carry
- [ ] AC8: Edge case — an officer holding two roles is evaluated at the higher of the two delegations, and the role relied on is recorded

#### Technical Notes
Supersedes the placeholder in STORY-062 AC4, which asserted delegated authority without defining where it lives.

#### Change History
- [2026-07-26] Created from REQ-103

---

### STORY-122: Referral routing, dual approval and escalation
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-104
**Last Updated:** 2026-07-26

**As a** credit assessor referring a case,
**I want** the referral to arrive with a named approver, a clear question and a running SLA,
**So that** `REFER` is a destination rather than a way of putting a file down.

#### Acceptance Criteria
- [ ] AC1: A `REFER` outcome routes to the authority queue the matrix identifies, carrying the reason for referral and the precise decision being asked
- [ ] AC2: Above configured thresholds, approval requires two distinct authorised officers, each recording their own reasoning
- [ ] AC3: The second approver may be neither the recommending officer nor the case's assessor — enforced, not advisory
- [ ] AC4: Each referral carries an SLA; breach escalates up a configured ladder to a named role, and the escalation is an event
- [ ] AC5: Reassignment and time-bounded cover are supported and recorded; an unavailable approver's queue does not stall
- [ ] AC6: Cover never widens the covering officer's own authority — a covering officer cannot approve what they could not approve in their own right
- [ ] AC7: Edge case — every officer with the required authority is unavailable; the case escalates to the next authority level rather than waiting, and the reason is recorded
- [ ] AC8: Edge case — a case referred and then materially amended (amount, term, security) re-enters routing at the level the amended structure requires

#### Change History
- [2026-07-26] Created from REQ-104

---

### STORY-123: Rate card and pricing configuration
**Status:** Backlog
**Priority:** P1
**PRD Ref:** REQ-105, REQ-053
**Last Updated:** 2026-07-26

**As a** credit risk manager,
**I want** rate cards, risk-based tiers, fees and margin floors as versioned configuration pinned to the case,
**So that** I can move pricing at market speed and still reproduce the price a customer was quoted in March.

#### Acceptance Criteria
- [ ] AC1: Rate cards, risk-tier margins, fee schedules and margin floors are versioned configuration, editable without a release
- [ ] AC2: The pricing version is pinned to the case at instantiation and is immutable thereafter (REQ-051)
- [ ] AC3: The priced rate derives deterministically from risk grade, term, amount band and security position — no LLM inference in the path
- [ ] AC4: The comparison rate is computed deterministically to the method prescribed under the National Credit Code and its regulations, for the product's benchmark amount and term
- [ ] AC5: The comparison rate regenerates automatically whenever rate or fees change, and a document cannot issue carrying a stale one
- [ ] AC6: Pricing changes are back-testable against the historical corpus on the same mechanism as policy changes (STORY-102)
- [ ] AC7: Edge case — a rate card change published while an offer is live does not alter that offer; the offer holds its pinned pricing until it expires

#### Change History
- [2026-07-26] Created from REQ-105

---

### STORY-124: Discretionary pricing authority
**Status:** Backlog
**Priority:** P2
**PRD Ref:** REQ-105, REQ-103
**Last Updated:** 2026-07-26

**As a** head of lending operations,
**I want** discounts below the carded rate to require authority and a recorded reason, with the margin impact shown at the moment of approval,
**So that** discretion is a managed lever rather than something we discover in the margin report a month later.

#### Acceptance Criteria
- [ ] AC1: Any price below the carded rate requires an authority level drawn from the delegation matrix (STORY-121)
- [ ] AC2: A justification is mandatory — selected from a defined list plus free text — and is recorded against the approver's identity
- [ ] AC3: The margin impact in dollars and basis points is displayed at the point of approval, not in a later report
- [ ] AC4: Pricing below the configured margin floor is blocked outright regardless of authority level
- [ ] AC5: Discretion is reported per officer, per product and per justification reason
- [ ] AC6: Edge case — a discount applied to win a refinance where the customer already holds a facility surfaces the relationship-level margin, not just the facility-level margin

#### Change History
- [2026-07-26] Created from REQ-105

---

### STORY-125: Offer and counter-offer issuance
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-106
**Last Updated:** 2026-07-26

**As an** applicant told my $40,000 request can be approved at $26,000,
**I want** to receive that as an actual offer explaining what changed and why, with a date it expires,
**So that** I can accept it, decline it or ask a question instead of waiting for a phone call.

#### Acceptance Criteria
- [ ] AC1: An approval produces an `Offer` entity carrying structure, pricing, comparison rate, fees, conditions, the pre-contract disclosure set, a validity period and an explicit expiry
- [ ] AC2: An approval on terms other than those applied for issues as a **counter-offer** naming what changed — amount, term, security, guarantor — and why, in language the applicant can act on without an interpreter of banking terms
- [ ] AC3: Offer states `DRAFT`, `ISSUED`, `VIEWED`, `ACCEPTED`, `DECLINED`, `EXPIRED`, `WITHDRAWN` are tracked, each transition a case event
- [ ] AC4: Acceptance is captured against the applicant's identity with timestamp and channel
- [ ] AC5: Only an accepted, unexpired offer may proceed to contract generation (STORY-114)
- [ ] AC6: An expired offer cannot be accepted; it may only be superseded by a new offer, which re-checks that the underlying assessment is still current
- [ ] AC7: Edge case — an applicant accepts a counter-offer after their bureau file or verified income has materially changed; acceptance is held and the case returns for re-assessment rather than settling on stale evidence
- [ ] AC8: Edge case — an applicant part-accepts (accepts the amount, rejects a condition); this is captured as a counter-response routed to the credit officer, not silently treated as acceptance

#### Technical Notes
The counter-offer is where a lender's conversion actually lives. Today the recommendation to reduce $40,000 to $26,000 exists in the memo and dies there.

#### Change History
- [2026-07-26] Created from REQ-106

---

### STORY-126: Consent lifecycle management
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-107, REQ-002
**Last Updated:** 2026-07-26

**As a** privacy officer,
**I want** every consent tracked as an object with a lifecycle and an event history,
**So that** I can state what we were permitted to hold at any moment in the past, and prove we deleted what we had to.

#### Acceptance Criteria
- [ ] AC1: CDR consent records purpose, scope and duration; expiry defaults to 90 days and never exceeds the maximum the CDR Rules permit
- [ ] AC2: Re-consent is prompted before expiry, and an expired consent stops further collection immediately
- [ ] AC3: Withdrawal is available at any time through a channel no harder to use than the one that granted the consent
- [ ] AC4: On withdrawal or expiry, collected CDR data is deleted or de-identified as the Rules require, and the deletion itself is recorded as an event with what was deleted and when
- [ ] AC5: Bureau permissible purpose is recorded as an event **before** the call, naming the purpose relied on under Privacy Act Part IIIA and the CR Code — enforced in the adapter, so a call without a recorded purpose cannot be made
- [ ] AC6: Privacy collection notice issue and acknowledgement are recorded with the notice version
- [ ] AC7: Every consent state change — grant, amend, expire, renew, withdraw, delete — is a case event, so the consent position at any past moment is reconstructable
- [ ] AC8: Edge case — consent is withdrawn mid-assessment; agents depending on that data stop, the case does not silently continue on cached data, and the applicant is told what the withdrawal means for their application
- [ ] AC9: Edge case — data already relied on for a completed decision is retained where the law requires the assessment record to be kept, and the basis for retention is recorded rather than assumed

#### Technical Notes
AC9 is the tension a lender will ask about first: the deletion obligation and the record-keeping obligation both apply, and the system must be explicit about which data sits under which.

#### Change History
- [2026-07-26] Created from REQ-107

---

### STORY-127: Statutory disclosure sequencing
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-107, REQ-022
**Last Updated:** 2026-07-26

**As a** compliance officer,
**I want** disclosures issued in the order the law requires, enforced by the system,
**So that** the sequence is a property of the workflow rather than a training issue.

#### Acceptance Criteria
- [ ] AC1: The credit guide is issued and recorded before any quote is presented
- [ ] AC2: The credit proposal disclosure is issued and recorded before the credit contract is presented
- [ ] AC3: Sequence is enforced — the system refuses to present a document whose prerequisite disclosure has not been issued and recorded, and states which one is missing
- [ ] AC4: Every issued disclosure records its version, issue timestamp, channel and recipient
- [ ] AC5: The disclosure timeline appears in the case audit artefact alongside the decision record
- [ ] AC6: Disclosure issue and receipt are events, so the sequence is reconstructable years later (NREQ-002)
- [ ] AC7: Edge case — an applicant who never opens a disclosure sent by email is recorded as issued-not-viewed, and the distinction survives to the audit artefact rather than being reported as delivered

#### Change History
- [2026-07-26] Created from REQ-107

---

# EPIC M — AI Governance, Adoption & Resilience

*Added 2026-07-26 from the Session 5 gap analysis. Epics K and L close the gaps that stop a file flowing. This epic closes the gaps that stop a board saying yes: a staged path to autonomy, evidence the outcomes are fair, a model risk regime a risk committee recognises, a defensible answer on customers facing vulnerability, and proof that a supplier outage does not stop lending.*

### STORY-128: Autonomy mode ladder
**Status:** Backlog
**Priority:** P1
**PRD Ref:** REQ-108, REQ-034
**Last Updated:** 2026-07-26

**As a** chief risk officer,
**I want** to run the AI in shadow first, then alongside my assessors, then within bounds under full review, before it decides anything on its own,
**So that** I can adopt this without asking my board to trust a system that has never been measured against my own people.

#### Acceptance Criteria
- [ ] AC1: Four modes implemented — `shadow`, `assist`, `supervised_auto`, `auto` — with the behaviour defined in REQ-108
- [ ] AC2: In `shadow`, agents run in full and the recommendation is **withheld from the assessor** — verified by a test asserting no recommendation field reaches the client payload
- [ ] AC3: Mode is configured per product **and** per segment, so `auto` for salaried applicants under $15,000 can coexist with `assist` for self-employed at any amount
- [ ] AC4: The mode in force is pinned to the case at instantiation and displayed wherever the decision appears
- [ ] AC5: `shadow` is the default on first deployment; nothing ships with autonomy enabled
- [ ] AC6: `supervised_auto` places 100% of automated decisions into post-decision review; `auto` samples at a configured rate
- [ ] AC7: A downgrade takes effect immediately for every case not yet decided; an upgrade never applies retrospectively
- [ ] AC8: Edge case — a case straddles a mode change (dispatched in `auto`, mode downgraded to `assist` mid-processing) and completes under the stricter of the two

#### Technical Notes
The commercial point of this story: shadow mode produces the agreement dataset that makes the promotion argument for the lender, using their own files and their own assessors. It is the strongest sales asset in the product and it costs the buyer nothing to switch on.

#### Change History
- [2026-07-26] Created from REQ-108

---

### STORY-129: Agreement measurement and the promotion gate
**Status:** Backlog
**Priority:** P1
**PRD Ref:** REQ-109, REQ-033
**Last Updated:** 2026-07-26

**As a** chief risk officer,
**I want** the AI recommendation and the human decision measured against each other continuously, with a published gate for moving up a mode,
**So that** expanding autonomy is a decision I can evidence to my board rather than defend on instinct.

#### Acceptance Criteria
- [ ] AC1: `Recommendation` and `Decision` remain distinct entities (STORY-062 AC5) and are compared on every decided case in every mode
- [ ] AC2: Agreement rate is reported per product, per segment, per risk grade and per officer
- [ ] AC3: Direction of disagreement is reported — AI more conservative, or less conservative, than the human
- [ ] AC4: **Material** disagreement (approve against decline) is reported separately from differences in conditions or structure
- [ ] AC5: Promotion criteria are published configuration — minimum decided volume, minimum observation window, agreement and material-disagreement thresholds, no unremediated fairness alert, no open severity-1 AI incident
- [ ] AC6: Promotion is a recorded human authorisation against a named accountable role; the system never promotes itself
- [ ] AC7: Demotion requires no gate and takes effect immediately
- [ ] AC8: Edge case — high agreement driven by a single dominant segment does not satisfy the gate; thresholds are evaluated per segment, so a product cannot be promoted on the strength of its easiest cases

#### Change History
- [2026-07-26] Created from REQ-109

---

### STORY-130: Outcome and pricing distribution monitoring
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-110
**Last Updated:** 2026-07-26

**As a** compliance and risk officer,
**I want** approval rates, pricing and decline reasons monitored across cohorts continuously,
**So that** a disparity is something we detect and act on, not something a regulator or a journalist tells us about.

#### Acceptance Criteria
- [ ] AC1: Approval, decline and referral rates, priced-rate average and dispersion, average approved amount, and primary decline reason distribution are computed per cohort on a defined cadence
- [ ] AC2: Cohorts include age band, gender where held, postcode and postcode-derived socio-economic band, income band, employment type, channel, language preference where held, and the autonomy mode in force
- [ ] AC3: Every metric carries its cohort sample size and a confidence interval
- [ ] AC4: A cohort below the minimum sample size reports as *insufficient data*, never as a result
- [ ] AC5: The baseline is the lender's own pre-Aperture distribution where available, otherwise the platform's first full reporting period, and which baseline is in use is stated on the report
- [ ] AC6: Metrics are traceable to the case population that produced them, and that population is inspectable
- [ ] AC7: Edge case — a genuine portfolio mix shift (a new channel bringing a different applicant profile) is distinguishable from an outcome shift, because cohort composition is reported alongside cohort outcomes

#### Change History
- [2026-07-26] Created from REQ-110

---

### STORY-131: Proxy discrimination detection and the monitoring-use boundary
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-111
**Last Updated:** 2026-07-26

**As a** compliance and risk officer,
**I want** inputs tested for whether they are standing in for a protected attribute, and the monitoring data walled off from the decision,
**So that** we neither discriminate by proxy nor create the very use of protected attributes we are trying to prevent.

#### Acceptance Criteria
- [ ] AC1: For each input consumed by a rule, scorecard or model, a proxy-strength measure against each monitored attribute is computed and reported — postcode, employer, school, name-derived features, device and channel signals all in scope
- [ ] AC2: An input above the proxy-strength threshold is flagged for documented review of whether its predictive value for default is justified independently of the correlation; the justification or the input's removal is recorded
- [ ] AC3: Disparity beyond a configured threshold, or drift in disparity beyond a configured rate, raises an alert to a named owner with an SLA
- [ ] AC4: An alert names the specific input, cohort and metric — never a bare composite fairness score
- [ ] AC5: Attributes collected or derived solely for monitoring are held in a separate store, unreachable from every agent, rule, scorecard and pricing path
- [ ] AC6: **An automated test asserts no monitoring attribute is reachable from the decisioning path.** This is enforced in code, not in policy
- [ ] AC7: Access to monitoring data is aggregate and role-restricted, cannot be joined back to a live case, and every access is itself audited
- [ ] AC8: Where an attribute is sensitive information under Privacy Act APP 3, it is derived only where lawful, retained only in aggregate, and its derivation method is documented
- [ ] AC9: Edge case — an input is a strong proxy **and** genuinely predictive (postcode correlating with both ethnicity and property values); the system reports both facts and forces a recorded human judgement rather than resolving it automatically

#### Technical Notes
AC6 is the story's hard requirement. A fairness programme that quietly makes protected attributes available to the model is worse than no programme, and the failure is invisible without a test that asserts the boundary.

#### Change History
- [2026-07-26] Created from REQ-111

---

### STORY-132: Fairness report for the board risk committee
**Status:** Backlog
**Priority:** P1
**PRD Ref:** REQ-112
**Last Updated:** 2026-07-26

**As a** non-executive director on the risk committee,
**I want** a periodic fairness report I can actually read and challenge,
**So that** I can discharge my oversight of an automated credit decision without being an AI specialist.

#### Acceptance Criteria
- [ ] AC1: The report covers population and cohort composition, outcome and pricing disparity by cohort with sample sizes and intervals, and movement since the previous period
- [ ] AC2: Every alert raised in the period is listed with its owner and remediation status — including alerts that were closed without action, and why
- [ ] AC3: Proxy findings are listed with the justification recorded for each retained input
- [ ] AC4: The autonomy mode in force per product is stated, with any promotion or demotion in the period and who authorised it
- [ ] AC5: Limitations are stated plainly in the body, not a footnote — including which attributes are not held and are therefore not monitored
- [ ] AC6: The report is readable by a non-technical director, and every figure is traceable to the case population that produced it
- [ ] AC7: The report is versioned and immutable once issued
- [ ] AC8: Edge case — a period with no alerts still reports the monitoring that ran and what it would have detected, so silence is evidenced rather than assumed

#### Change History
- [2026-07-26] Created from REQ-112

---

### STORY-133: Model inventory and independent validation
**Status:** Backlog
**Priority:** P1
**PRD Ref:** REQ-113
**Last Updated:** 2026-07-26

**As a** model risk manager,
**I want** every model in origination registered with an owner, a purpose and a validation date,
**So that** I can answer APRA's question about what models we run and who is accountable for each.

#### Acceptance Criteria
- [ ] AC1: The inventory registers every model — the LLM behind each agent, the PD scorecard, the document classifier, each extraction model, transaction categorisation, and the duplicate and proxy detectors
- [ ] AC2: Third-party scores consumed from a supplier are registered too, with the supplier named and the extent of our visibility into the model stated
- [ ] AC3: Each entry records purpose, version, provider, training or configuration basis, input data, the decisions it influences, an accountable owner, risk tier, last validation date and next validation date
- [ ] AC4: **A model without a named owner and a current validation date cannot be enabled above `shadow` mode** — enforced at configuration time, not by review
- [ ] AC5: Independent validation is performed by a party other than the model's owner, scheduled by risk tier
- [ ] AC6: Validation findings and their remediation are recorded against the inventory entry and visible with it
- [ ] AC7: Inventory entries version with the model — replacing a model does not overwrite the record of what previously ran (NREQ-002)
- [ ] AC8: Edge case — a prompt change materially alters an agent's behaviour; it registers as a new model version requiring validation, because a prompt is a model artefact and treating it as a config tweak is how governance is quietly bypassed

#### Change History
- [2026-07-26] Created from REQ-113

---

### STORY-134: Champion/challenger, drift and override-rate monitoring
**Status:** Backlog
**Priority:** P2
**PRD Ref:** REQ-114
**Last Updated:** 2026-07-26

**As a** model risk manager,
**I want** challengers running silently on live traffic and drift monitored on both inputs and outputs,
**So that** a model change is evidenced before adoption and degradation is caught before it becomes a loss.

#### Acceptance Criteria
- [ ] AC1: A challenger model, prompt version or scorecard runs alongside the champion on live cases with its output recorded and provably never acted upon
- [ ] AC2: Champion/challenger comparison reports agreement, disagreement direction and outcome differences over a defined observation window
- [ ] AC3: Input drift is monitored — distribution shift in features, document mix and inbound payloads — against a pinned reference period with an alert threshold
- [ ] AC4: Output drift is monitored — shift in scores, classifications, confidences and recommendations — against the same reference period with its own threshold
- [ ] AC5: Human override rate is reported by agent, model version, product and override reason, and is presented alongside accuracy as a first-class quality signal
- [ ] AC6: A rising override rate beyond threshold raises an alert to the model owner
- [ ] AC7: Challenger execution cost is reported separately so the governance overhead is visible rather than buried in the per-case cost
- [ ] AC8: Edge case — drift caused by a known upstream change (a bureau altering its file format, a new aggregator onboarding) is annotatable, so a genuine explanation is recorded rather than the alert being silenced

#### Change History
- [2026-07-26] Created from REQ-114

---

### STORY-135: AI incident register
**Status:** Backlog
**Priority:** P1
**PRD Ref:** REQ-115
**Last Updated:** 2026-07-26

**As a** compliance and risk officer,
**I want** a register of every occasion the AI got it wrong or was unavailable, with the affected cases named,
**So that** I can meet CPS 230 and answer a regulator with a list rather than an estimate.

#### Acceptance Criteria
- [ ] AC1: An incident is recordable for a materially wrong output, a harmful or unfair output, operation outside the designed envelope, or unavailability that affected origination
- [ ] AC2: Each entry records detection time and detection method, consumer impact, root cause, containment, remediation, accountable owner and closure
- [ ] AC3: Affected cases are **enumerated** from the event log, not estimated — the log makes the exact population knowable (REQ-002)
- [ ] AC4: Cases affected by an open incident are identifiable and filterable in the work queue
- [ ] AC5: A severity-1 incident automatically forces the affected product down to `assist` mode until the incident is closed (STORY-128)
- [ ] AC6: The register is exportable as an operational-risk artefact
- [ ] AC7: Edge case — an incident detected weeks later still enumerates its affected cases from the event log and triggers the remediation pathway for decisions already made, including customer contact where the outcome was adverse

#### Change History
- [2026-07-26] Created from REQ-115

---

### STORY-136: Recognising vulnerability and financial abuse
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-116
**Last Updated:** 2026-07-26

**As a** credit assessor,
**I want** the system to quietly point out when something about an application suggests the person in front of us may be under pressure, unwell, unsafe or in serious difficulty,
**So that** I can respond as a person rather than processing a file that should never have been processed.

#### Acceptance Criteria
- [ ] AC1: Signals of financial abuse or coercion are detected — a third party consistently answering for the applicant, proceeds directed to another party, a guarantor with no apparent benefit, funds moving persistently to a controlling party, recent changes to authorities on existing accounts
- [ ] AC2: Signals that the applicant may not have grasped the commitment are detected — contradictory answers about purpose and terms, reliance on another party to complete the application
- [ ] AC3: Markers consistent with family violence are detected — recent address suppression, correspondence indicating a protection order, a request to separate or remove a joint party, urgency to establish independent finances
- [ ] AC4: Severe financial hardship signals are detected — an existing hardship arrangement, sustained payday borrowing, escalating dishonours, essential-service arrears, credit sought to service existing credit
- [ ] AC5: Every signal is expressed as an **observation with its evidence**, never as a conclusion or a label applied to the person, and is worded so that it would cause no harm if the applicant read it — this is verified by review, not left to prompt wording
- [ ] AC6: No signal is shown to the applicant, transmitted to a broker or aggregator, or included in any decline reason
- [ ] AC7: A test asserts vulnerability signals are unreachable from the scorecard and every pricing path, and are never sufficient alone to produce a decline
- [ ] AC8: Edge case — a genuine benign explanation (a partner attending an appointment together by choice, a one-off dishonour) does not raise a signal; the threshold is tuned so that trained staff are not desensitised by noise
- [ ] AC9: Edge case — signals present on a case that is otherwise a clear approval still route through the pathway in STORY-137; a strong file does not override a concern for the person

#### Technical Notes
Wording matters more here than anywhere else in the product. These are people in difficult circumstances, not a risk category, and the system's job is to notice and hand over — never to diagnose, label or decide. Signals are visible only to staff trained for the pathway (STORY-137), and the copy should be written as though the applicant will one day read it, because they may.

#### Change History
- [2026-07-26] Created from REQ-116

---

### STORY-137: Vulnerability handling pathway
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-117
**Last Updated:** 2026-07-26

**As a** customer who may be under coercion or in serious hardship,
**I want** my application handled by a trained person, in private, rather than decided automatically,
**So that** I am not approved into harm, declined without a conversation, or exposed to someone who should not know I applied.

#### Acceptance Criteria
- [ ] AC1: A signal above threshold suppresses automated decisioning — the case cannot be auto-declined (STORY-092) and cannot be straight-through approved (STORY-063) in any autonomy mode, and the suppression is recorded
- [ ] AC2: The case routes to an officer with the recorded training for the indicated pathway, not to the general credit queue, with the reason and the underlying observations stated to that officer
- [ ] AC3: Where abuse or coercion is indicated, the pathway supports contacting the applicant alone through a channel they nominate
- [ ] AC4: **No system-generated communication discloses to any other party** — joint applicant, guarantor, broker or referrer — that the pathway was invoked; this holds for status updates, decline notices and portal views alike
- [ ] AC5: Where hardship is indicated on an existing facility, the hardship pathway takes precedence over the new credit decision and the National Credit Code s72 hardship notice process is initiated
- [ ] AC6: Interpreter and accessibility needs are recorded as a case attribute, honoured in every subsequent communication, and carried to the core on fulfilment (STORY-116)
- [ ] AC7: Applicant-facing content on this pathway meets NREQ-008 and is available in plain language
- [ ] AC8: A decline on a case with an indicated vulnerability requires a recorded human rationale and presents the internal dispute resolution pathway (ASIC RG 271) with a referral to free financial counselling
- [ ] AC9: Edge case — a joint application where the signal concerns one applicant and the other is the likely source of pressure; case communications, portal access and document visibility are separable per applicant rather than shared by default
- [ ] AC10: Edge case — the pathway is invoked and the applicant then withdraws; the withdrawal is recorded without a reason being demanded, and no further automated contact is generated

#### Technical Notes
AC4 and AC9 are safety requirements, not privacy niceties. A status email visible to a controlling party, or a shared portal view on a joint application, can put someone at real risk — the default must be separable communications, with sharing an explicit choice.

#### Change History
- [2026-07-26] Created from REQ-117

---

### STORY-138: Circuit breakers and degraded-mode policy
**Status:** Backlog
**Priority:** P1
**PRD Ref:** REQ-118, NREQ-007
**Last Updated:** 2026-07-26

**As a** head of lending operations,
**I want** a defined answer to "the bureau is down" that was decided before it happened,
**So that** a supplier outage at 2pm degrades my origination rather than stopping it.

#### Acceptance Criteria
- [ ] AC1: Every port in ARCHITECTURE.md §7 has an independent circuit breaker with `CLOSED` / `OPEN` / `HALF_OPEN` states and configured failure and recovery thresholds
- [ ] AC2: Each breaker has a **defined fallback behaviour**, not an exception — documented per port and evaluated deterministically
- [ ] AC3: Breaker state is visible in the UI, and a breaker affecting a case is an event on that case
- [ ] AC4: The degraded-mode policy is versioned configuration owned by the credit risk manager, stating which decisions may still be made without which data source
- [ ] AC5: Policy examples hold as tests — no approval without a bureau file at any amount; approval permitted on parsed statements where the CDR connection is unavailable; an identity check is never degradable
- [ ] AC6: Any case decided in a degraded state records which sources were unavailable and under which degraded-mode rule it proceeded, and this appears in the credit memo and the audit artefact
- [ ] AC7: Inference continuity — an unavailable inference layer falls back down the configured provider chain and finally to `scripted` (STORY-011 AC8); cases processed on the fallback are marked and forced to human decision
- [ ] AC8: Intake, document collection, deterministic policy evaluation and serviceability arithmetic continue with no inference available at all (NREQ-009)
- [ ] AC9: Edge case — a partially degraded response (a bureau returning a file with the RHI section missing) is treated as degraded rather than complete, and does not silently produce a clean-file assessment

#### Change History
- [2026-07-26] Created from REQ-118

---

### STORY-139: Backpressure and outage reprocessing
**Status:** Backlog
**Priority:** P2
**PRD Ref:** REQ-118, REQ-093
**Last Updated:** 2026-07-26

**As a** head of lending operations,
**I want** submissions queued rather than rejected when we are over capacity, and affected cases re-run once the outage clears,
**So that** an outage costs us time rather than applications.

#### Acceptance Criteria
- [ ] AC1: When inbound volume or a downstream outage exceeds capacity, submissions are accepted and queued rather than rejected
- [ ] AC2: Queue depth, expected wait and recovery estimate are visible to operations and reflected in the acknowledgement returned to the channel (STORY-110 AC3)
- [ ] AC3: Load shedding, where it occurs, follows configured priority and never silently drops a submission
- [ ] AC4: Cases whose processing touched a failed dependency are identifiable as a cohort
- [ ] AC5: A cohort can be re-run from the point of failure once the dependency recovers, without re-requesting anything from the applicant and without discarding completed agent work (STORY-003)
- [ ] AC6: Reprocessing is recorded on each case, so a file that ran twice is evidenced as such rather than appearing to have run once
- [ ] AC7: Edge case — a case that reached a decision during the outage under degraded-mode policy is **not** silently re-run; it is flagged for human review of whether the decision should stand now the missing source is available

#### Technical Notes
AC7 is the honest reading of the requirement. Quietly re-deciding a file a customer has already been told about is a worse outcome than leaving the degraded decision in place and reviewing it.

#### Change History
- [2026-07-26] Created from REQ-118

---

# EPIC N — Correction & Re-derivation

*Added 2026-07-26. Every review surface accepts corrections, and a correction re-derives rather than annotates. Built in the mock; specified here for the platform build.*

### STORY-140: Correction as supersession, never mutation
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-032, NREQ-002
**Last Updated:** 2026-07-26

**As a** compliance officer,
**I want** a correction to append a new value rather than overwrite the old one,
**So that** the record still shows what the system originally concluded and who chose to change it.

#### Acceptance Criteria
- [ ] AC1: A correction emits `human.correction_recorded` carrying the original value, the replacement, the actor, the timestamp and the reason
- [ ] AC2: The superseded finding is retained and marked superseded — never deleted or edited in place
- [ ] AC3: The evidence reference of the original finding remains resolvable after correction
- [ ] AC4: Corrections appear in the case timeline as human actions, visually distinct from agent findings
- [ ] AC5: Every correction is retained as training signal against the model and prompt version that produced the original
- [ ] AC6: Edge case — correcting the same value twice retains the full chain, not just the most recent pair

#### Change History
- [2026-07-26] Created

---

### STORY-141: Dependency-closure invalidation
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-004, REQ-032
**Last Updated:** 2026-07-26

**As a** credit assessor,
**I want** a correction to invalidate exactly the agents that depended on the corrected value,
**So that** the decision reflects my correction without discarding work that was never affected by it.

#### Acceptance Criteria
- [ ] AC1: Invalidation covers the transitive dependency closure of the corrected agent and nothing outside it
- [ ] AC2: Upstream and unrelated agents retain their findings, their evidence and their completion state
- [ ] AC3: Invalidation emits `agent.invalidated` naming the agents affected and the correction that caused it
- [ ] AC4: External calls already made are not repeated unless their inputs changed — a corrected payslip must not re-pull the bureau
- [ ] AC5: The case returns to `PROCESSING` and re-enters the queue with its progress visible
- [ ] AC6: Edge case — a correction with no downstream dependants updates the record without re-running anything

#### Technical Notes
AC4 is where the money is. Re-running the whole graph on every correction is slow and expensive in external-call fees, and a lender will ask what a correction costs.

#### Change History
- [2026-07-26] Created

---

### STORY-142: Entity correction, confirmation and rejection
**Status:** Backlog
**Priority:** P0
**PRD Ref:** REQ-074, REQ-075, REQ-078
**Last Updated:** 2026-07-26

**As a** credit assessor,
**I want** to confirm, correct or reject any extracted field against its source region,
**So that** a low-confidence extraction is resolved where I spot it rather than by referring the whole case.

#### Acceptance Criteria
- [ ] AC1: Every un-actioned entity offers confirm, correct and reject
- [ ] AC2: Confirming raises the field to full confidence, records the actor, and re-runs nothing
- [ ] AC3: Correcting replaces the value, retains the original, and re-derives the dependency closure
- [ ] AC4: Rejecting excludes the value from assessment and reduces case confidence — discarding evidence is never free
- [ ] AC5: Actioned entities are visually distinct and cannot be silently re-actioned
- [ ] AC6: Edge case — correcting a numeric field that feeds serviceability moves the computed ratios proportionally, verified by independent recomputation

#### Change History
- [2026-07-26] Created

---

### STORY-143: Screening adjudication and bureau dispute
**Status:** Backlog
**Priority:** P1
**PRD Ref:** REQ-012, REQ-017, REQ-064
**Last Updated:** 2026-07-26

**As a** compliance officer,
**I want** to escalate a below-threshold screening candidate and to mark a bureau entry disputed,
**So that** my judgement can override a threshold, and an applicant's dispute is not steamrolled by an automated decision.

#### Acceptance Criteria
- [ ] AC1: A screening candidate below the match threshold can be escalated as a true positive, triggering ECDD and forcing the case to `REFER`
- [ ] AC2: A candidate can be cleared as a false positive, recording the judgement without changing the outcome
- [ ] AC3: A bureau entry can be marked disputed, removing it from assessed commitments and re-deriving serviceability
- [ ] AC4: A disputed entry blocks any auto-decline resting on it (STORY-092 AC6) and remains on the file and in the audit trail
- [ ] AC5: Adjudications and disputes are recorded against the actor with a reason
- [ ] AC6: Edge case — an adjudication on one agent never downgrades a fraud hold raised by another

#### Change History
- [2026-07-26] Created

---

### STORY-144: Governed policy override
**Status:** Backlog
**Priority:** P1
**PRD Ref:** REQ-032, REQ-103
**Last Updated:** 2026-07-26

**As a** credit risk manager,
**I want** rule overrides to require justification and to be capped by the officer's delegated authority,
**So that** an override is a governed exception rather than a way around policy.

#### Acceptance Criteria
- [ ] AC1: Overriding a failing rule requires a recorded justification; the control is unavailable without one
- [ ] AC2: The override is capped by the officer's delegated lending authority (STORY-121) and refused beyond it
- [ ] AC3: An override reduces case confidence — a departure from policy is never free
- [ ] AC4: Overrides are reported as a distinct population for monitoring, by officer, rule and product
- [ ] AC5: The overridden rule still displays its original result alongside the override
- [ ] AC6: Edge case — a hard knockout (`KO-*`) cannot be overridden at any authority level

#### Technical Notes
Until STORY-121 exists, the override surface must be visibly marked as ungoverned. An override control that looks governed and is not is worse than none.

#### Change History
- [2026-07-26] Created

---

### STORY-145: Serviceability computed at render, never stored
**Status:** Backlog
**Priority:** P0
**PRD Ref:** NREQ-009, REQ-019
**Last Updated:** 2026-07-26

**As a** credit risk manager,
**I want** every displayed ratio derived from its component inputs at the moment it is shown,
**So that** the arithmetic on screen always reconciles to the lines above it.

#### Acceptance Criteria
- [ ] AC1: NSR, UMI, DTI and LTI are computed from the assessment's component rows, never read from a stored field
- [ ] AC2: Rule results for SRV-001 and SRV-002 follow the computed figures automatically
- [ ] AC3: Narrative text quoting a ratio is generated from the computed value, so prose and arithmetic cannot diverge
- [ ] AC4: An automated test recomputes every displayed ratio independently from the component rows and asserts agreement
- [ ] AC5: Edge case — a case with no establishable income reports serviceability as unassessable rather than computing from a zero

#### Technical Notes
Written after the test suite caught authored NSR values that did not reconcile to their own component rows across nine of eleven seeded cases. A stored ratio and its inputs will always drift; the only durable fix is to stop storing the ratio.

#### Change History
- [2026-07-26] Created

---

### STORY-146: Offering model separate from product model
**Status:** Done
**Priority:** P0
**PRD Ref:** REQ-119, REQ-120
**Last Updated:** 2026-09-11

**As a** vendor selling into tier-2 and tier-3 Australian lenders,
**I want** what a lender buys modelled separately from what a borrower applies for,
**So that** a line can be sold on its own and can later hold more than one product without the commercial model being re-cut.

#### Acceptance Criteria
- [x] AC1: `OFFERINGS` covers `PRODUCTS` exactly, keyed identically, with a unique SKU per line
- [x] AC2: An offering carries its commercial name, the products it holds, the agents and packs it activates, and its list price
- [x] AC3: Each line is fully operable as the only licensed line — complete agent roster, reachable queue, no dependency on any other line
- [x] AC4: An automated test asserts standalone operability per line rather than accepting it as a design claim
- [x] AC5: Edge case — the offering name and the product name may differ, and the difference must not break the accessible name of any control (WCAG 2.5.3)

#### Technical Notes
The mapping is 1:1 today and deliberately many-to-one in shape — the Personal Loans book is the line that will absorb cards and overdrafts. Offering names are the plural book (what a lender licenses); product names stay singular (what a borrower applies for). An earlier naming pass used distinct commercial names ("Consumer Credit") and surfaced a Label-in-Name defect on the product cards; names are aligned now, but the test stays because the model still permits them to diverge.

#### Change History
- [2026-09-11] Created from REQ-119 after the monetisation restructure

---

### STORY-147: Entitlement enforced at runtime
**Status:** Done
**Priority:** P0
**PRD Ref:** REQ-121, REQ-123
**Last Updated:** 2026-09-11

**As a** lender who has licensed two of four books,
**I want** the floor to reflect exactly what I have bought,
**So that** entitlement is a property of the running system rather than a line in a contract.

#### Acceptance Criteria
- [x] ~~AC1: An unlicensed book locks on the product selector and cannot be pinned~~ **[REVISED 2026-09-11]**
- [x] AC1a: An unlicensed book does not appear on the product selector at all, and cannot be pinned
- [x] ~~AC2: *Not licensed* and *policy pack in development* render as visibly different states with different copy~~ **[REVISED 2026-09-11]**
- [x] AC2a: The only unavailable state shown on the floor is *policy pack in development*; the full catalogue, including unlicensed lines, appears on the Licensing screen and nowhere else
- [x] AC3: Revoking the pinned book moves the officer to a workable one rather than leaving a dead queue
- [x] AC4: Revoking a licence retains every case, document and event belonging to that book
- [x] AC5: Edge case — the licensed set can never be emptied; the last remaining line is not revocable
- [x] AC6: Entitlement toggles expose `role="switch"` with `aria-checked` tracking actual state

#### Technical Notes
Three axes are kept distinct in code: `live` (built), `licensed` (bought), `enabled` (both). Collapsing them would make a purchasable gap and an unbuilt one read identically to a buyer.

#### Change History
- [2026-09-11] Created from REQ-121
- [2026-09-11] [REVISED] AC1 and AC2 replaced. The user asked that unlicensed books not appear on the main screen at all. The locked-card state was a vendor's instinct — an upsell shown to an officer who cannot act on it. The floor now shows an officer their own shop; the Licensing screen carries the full catalogue.

---

### STORY-148: Count-based multi-line bundling
**Status:** Done
**Priority:** P1
**PRD Ref:** REQ-122
**Last Updated:** 2026-09-11

**As a** lender combining two or more books,
**I want** the discount to depend on how many lines I take,
**So that** no combination I choose leaves me worse off than one someone else thought to name.

#### Acceptance Criteria
- [x] AC1: Discount is a function of line count — 12% at two, 18% at three, 25% at four
- [x] AC2: Named combinations are labels only and never determine price
- [x] AC3: Every multi-line subset attracts a discount — asserted across all 15 non-empty subsets
- [x] AC4: A bundled price is never higher than the same lines bought separately — asserted across all 15 subsets
- [x] AC5: Edge case — an unnamed combination still prices and is described ("2-line bundle")

#### Technical Notes
A named-combination matrix was implemented first and replaced. Personal Loans + Home Loans matched no entry and drew no discount — a hole that reads as a pricing trick. Count is defensible in a meeting and impossible to fall through. List prices are indicative configuration in `OFFERINGS`, not a rate card.

#### Change History
- [2026-09-11] Created from REQ-122; replaced the rejected combination-matrix approach


---

### STORY-149: Broadsheet visual system
**Status:** Done
**Priority:** P1
**PRD Ref:** NREQ-007
**Last Updated:** 2026-09-11

**As a** lender evaluating the product against incumbent vendors,
**I want** an interface that reads as institutional rather than as another SaaS dashboard,
**So that** the credit memo looks like something defensible at audit.

#### Acceptance Criteria
- [x] AC1: Newsreader for display, Libre Franklin for interface, JetBrains Mono for data, loaded from a font CDN with real fallback stacks
- [x] AC2: Navy replaces brass as the accent; the `--brass` token is renamed `--accent` rather than left holding a colour it does not describe
- [x] AC3: Corner radius is 0 throughout — rules and edges carry separation instead of rounded cards
- [x] AC4: The dark counterpart is warm charcoal, designed rather than inverted, because the light ground is warm paper
- [x] AC5: Every token declared in all four theme blocks (`:root`, light media query, both `data-theme` stamps)
- [x] AC6: Secondary text clears WCAG AA 4.5:1 and borders clear the 3:1 non-text floor in **both** themes
- [x] AC7: Edge case — document facsimiles keep their fixed paper tones in both themes; a payslip is paper regardless of the interface theme

#### Technical Notes
Chosen from four directions reviewed as token sets over identical markup (`mocks/design-directions.html`). Applying it was a token swap plus three genuine leftovers: the old dark ground hardcoded as a button label colour, and the amber provenance-highlight family from the brass era. Provenance highlights moved to low-alpha navy with a strong navy edge — navy at the old alpha would have obscured the document text underneath; measured at 11.26:1 for document text under the strongest highlight.

The dark border was 1.64:1 before this pass and had never met the 3:1 non-text floor; the earlier contrast fix only corrected light. Now 3.28:1.

#### Change History
- [2026-09-11] Created after the design review selected Broadsheet


---

### STORY-150: Orchestrator becomes a node in the graph
**Status:** Done
**Priority:** P1
**PRD Ref:** REQ-129
**Last Updated:** 2026-09-27

**As a** buyer being shown the agent architecture,
**I want** to see the component that coordinates the specialists,
**So that** the system does not look like twelve agents and no conductor.

#### Acceptance Criteria
- [x] AC1: `orch` is the first node in the roster for every product, secured and unsecured
- [x] AC2: `intake` depends on the orchestrator; the orchestrator depends on nothing
- [x] AC3: Its activity is derived from the case's own plan — plan selected, pack pinned, dependency graph compiled, credential pre-flight, parallel dispatch — not authored per case
- [x] AC4: On a hard knockout it reports dispatch withheld, and every specialist is still marked not-run
- [x] AC5: Edge case — a generated case has no authored `orch` script; the plan materialises one at `buildTimeline()`

#### Technical Notes
The specialist agents were already one-per-task — Credit Bureau, Document Intelligence, Income Verification, Banking & Expense and Fraud & Integrity have been separate since v0.1. The gap was purely that the orchestrator did the dispatching without appearing anywhere. Adding it changed every roster count by one, which is why six existing tests moved.

REQ-064 (auto-decline consumes one agent) needed re-reading rather than re-writing: the orchestrator runs on a knockout because withholding dispatch is its decision to make. The requirement is about *specialist* cost, and that is still exactly one.

#### Change History
- [2026-09-27] Created from REQ-129

---

### STORY-151: Sign-in against the lender's identity provider
**Status:** Done
**Priority:** P0
**PRD Ref:** REQ-124, REQ-125
**Last Updated:** 2026-09-27

**As a** credit assessor,
**I want** to sign in with my corporate identity,
**So that** what I can open and approve follows from who I am.

#### Acceptance Criteria
- [x] AC1: The console opens on a sign-in gate; the floor is not reachable unauthenticated
- [x] AC2: An OIDC authorization-code + PKCE flow is shown leg by leg, against a named but vendor-neutral IdP
- [x] AC3: A session may not be established before its second factor is verified — asserted on log ordering
- [x] AC4: The session carries role, scopes, delegated lending authority, `amr` and a correlatable `jti`
- [x] AC5: Books visible on the floor are the intersection of tenant licence and officer role
- [x] AC6: Sign-out destroys the session and purges cached port credentials
- [x] AC7: Edge case — the gate collects no password and authenticates against nothing, and says so on screen

#### Technical Notes
Deliberately **not** styled as a real vendor's sign-in page. A demonstration that looks like a live Ping or Okta login is a phishing pattern and would mislead a technical buyer about what has been built. The screen names the protocol and states plainly that it is a simulator.

Four personas span the access surface: Senior Credit Assessor (2 books, $75k), Credit Risk Manager (4 books, $2m, log access), Lending Operations (3 books, no lending authority), Compliance (read and audit only).

#### Change History
- [2026-09-27] Created from REQ-124

---

### STORY-152: Credentialled external calls
**Status:** Done
**Priority:** P0
**PRD Ref:** REQ-126
**Last Updated:** 2026-09-27

**As a** security reviewer at a prospective lender,
**I want** to see how Aperture authenticates to each external provider,
**So that** the integration story survives a security assessment.

#### Acceptance Criteria
- [x] AC1: Each of the eight ports declares its real mechanism — OAuth2 client-credentials, OAuth2 authorization-code, mTLS, mTLS + SAML, API key + HMAC
- [x] AC2: No external call is logged without a credential id and an `Authorization` presentation
- [x] AC3: Token acquisition and token use are separate log events
- [x] AC4: A credential is reused within its TTL and re-acquired once stale
- [x] AC5: A CDR call asserts consumer consent, its type and its purpose, before data moves
- [x] AC6: Edge case — every simulated call is marked `simulated: true` in the log rather than passing as real

#### Technical Notes
Mechanisms are the ones each provider actually uses; the calls are simulated, the auth pattern is not invented. Activity text is routed to a port by `portFor()`, so a line that names CoreLogic acquires a CoreLogic credential.

#### Change History
- [2026-09-27] Created from REQ-126

---

### STORY-153: System log, exportable and Splunk-ready
**Status:** Done
**Priority:** P1
**PRD Ref:** REQ-127, REQ-128
**Last Updated:** 2026-09-27

**As a** lending operations lead,
**I want** an operational log separate from the case narrative,
**So that** it can be forwarded to the SIEM the bank already runs.

#### Acceptance Criteria
- [x] AC1: A System log screen with level, source and free-text filters
- [x] AC2: Entries are flat JSON with Splunk CIM field names — `action`, `user`, `dest`, `status`, `duration`
- [x] AC3: Every entry carries `case_ref`, so one search returns everything that happened to one application
- [x] AC4: Export produces JSON Lines in HTTP Event Collector envelopes, ingestible without transformation
- [x] AC5: The screen itself requires `log:read`; a refusal is recorded with the missing scope and who was refused
- [x] AC6: `inputs.conf` / `props.conf` and a worked HEC example are shown in-app and documented
- [x] AC7: Edge case — the export is validated line by line before forwarding; a malformed file is refused whole

#### Technical Notes
`AUDIT` and `SECURITY` are separate levels on purpose. `SECURITY` is the identity and credential path a SOC watches; `AUDIT` is the regulatory record a compliance officer watches. Different readers, often different retention.

The demonstrator holds a 5,000-event ring buffer in the browser. `docs/SPLUNK.md` documents the forwarding path and `tools/splunk-forward.js` implements batched HEC delivery. A live Splunk instance has **not** been stood up — Splunk Free has no authentication, which rules it out for anything but synthetic data.

#### Change History
- [2026-09-27] Created from REQ-127


---

### STORY-154: API reference and machine-readable contracts
**Status:** Done
**Priority:** P1
**PRD Ref:** REQ-090, REQ-126, REQ-129
**Last Updated:** 2026-09-27

**As an** architect at a prospective lender evaluating Aperture,
**I want** the full API surface documented with real request and response shapes,
**So that** I can judge whether the design is sound before anyone writes an adapter.

#### Acceptance Criteria
- [x] AC1: A uniform agent service contract every agent implements, as OpenAPI 3.1
- [x] AC2: The control plane API as OpenAPI 3.1 — cases, documents, findings, corrections, decisions, policy, entitlement, log export
- [x] AC3: All eight integration ports documented with auth mechanism, request, response, error modes and cost model
- [x] AC4: Both specs validate clean against the OpenAPI 3.1 schema
- [x] AC5: A recommended service grouping with the reasoning, not thirteen deployments by reflex
- [x] AC6: Automated tests assert the documentation matches the implementation — ports, TTLs, agent roster, scopes
- [x] AC7: Browsable HTML rendered from the specs as part of `build-site.js`, not committed by hand
- [x] AC8: Edge case — port request/response shapes are flagged as modelled rather than verified against vendor docs

#### Technical Notes
**The contract is uniform, so deployment grouping is configuration.** Thirteen separately deployed agents would be a mistake now: they share one case context, sit inside a five-minute end-to-end budget, and would cost thirteen CI pipelines for a team with no running service. Six services along real seams — orchestrator, evidence, verification, adjudication, decisioning, narrative.

`decisioning` (serv + risk) being its own deployment is the one that earns itself: it ships without a model-gateway credential, so NREQ-009 is enforced by infrastructure rather than discipline.

Auth mechanisms are real. Request/response shapes are modelled from published patterns and flagged in §6.0 as needing verification against current vendor specs — most of these APIs sit behind commercial agreements and are not public.

Suite 12 fails if a port is added without documentation, a TTL changes, an agent is renamed, or a scope is granted without being declared. Verified by injecting a TTL change and confirming the failure.

#### Change History
- [2026-09-27] Created
