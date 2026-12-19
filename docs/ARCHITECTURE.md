# Architecture — Aperture

**Version:** 0.4
**Last Updated:** 2026-09-27
**Status:** Blueprint (pre-implementation) — §14 and §15 are implemented in the demonstrator only

> **Read this first.** Sections 1–13 describe a target architecture. There is no `src/` and no running platform: no kernel, no scheduler, no agent has called a model against real evidence. What exists today is a browser demonstrator (`mocks/aperture-console.html`) and this specification. Sections 14 and 15 are the exceptions — the offering/entitlement model and the identity, access and logging layer are built and tested in the demonstrator. §15.6 states precisely which parts of that are real and which are simulated; read it before quoting §15 to a buyer.

---

## 1. System Shape

```
┌──────────────────────────────────────────────────────────────────────────┐
│  PRESENTATION — Next.js 15 · TypeScript · Tailwind · Framer Motion        │
│                                                                          │
│  Mission Control   Credit Memo   Evidence Ledger   Conflicts   Timeline   │
│  Applicant Portal  Policy Studio  Ops Dashboard                           │
└───────────────┬──────────────────────────────────┬───────────────────────┘
                │ WebSocket (event stream)         │ REST (commands, queries)
┌───────────────▼──────────────────────────────────▼───────────────────────┐
│  API — FastAPI (Python 3.11)                                             │
│  /cases · /agents · /evidence · /decisions · /policy · /ws/cases/{id}     │
└───────────────┬──────────────────────────────────────────────────────────┘
                │
┌───────────────▼──────────────────────────────────────────────────────────┐
│  ORCHESTRATION KERNEL                                                    │
│                                                                          │
│   Plan Compiler ──► Scheduler ──► Agent Runtime ──► Event Bus            │
│        │                │              │                │                │
│   plan YAML       dependency DAG   sandboxed        append-only          │
│   → DAG           concurrency      execution        event log            │
│                   suspend/resume   retry/timeout    ──► projections      │
└───────────────┬──────────────────────────────────────────────────────────┘
                │
┌───────────────▼──────────────────────────────────────────────────────────┐
│  AGENT LAYER — 13 specialists over one BaseAgent contract                │
│                                                                          │
│  Intake · Identity&KYC · DocCollection · DocIntelligence · Income        │
│  Banking&Expense · CreditBureau · Fraud&Integrity · Collateral(stub)     │
│  Serviceability&Policy · RiskScoring · CreditMemo · Compliance&Audit     │
└──────┬──────────────────────┬────────────────────────┬───────────────────┘
       │                      │                        │
┌──────▼──────────┐  ┌────────▼──────────┐  ┌──────────▼──────────────────┐
│ LLM GATEWAY     │  │ POLICY ENGINE     │  │ INTEGRATION PORTS           │
│                 │  │                   │  │                             │
│ claude (default)│  │ deterministic     │  │ bureau · identity · aml     │
│ anthropic       │  │ versioned rules   │  │ banking · valuation · ppsr  │
│ openai-compat   │  │ full trace out    │  │ employer · fraud            │
│ claude-cli      │  │ NO LLM INFERENCE  │  │                             │
│ scripted        │  │                   │  │ each: live | simulator      │
└─────────────────┘  └───────────────────┘  └─────────────────────────────┘
       │                                                │
┌──────▼────────────────────────────────────────────────▼──────────────────┐
│  PERSISTENCE — SQLite (dev) → PostgreSQL (prod)                          │
│  event_log (append-only) · artefacts (blob) · projections (rebuildable)  │
└──────────────────────────────────────────────────────────────────────────┘
```

---

## 2. The Kernel Idea: Event Sourcing

Everything that happens in a case is an immutable, ordered event. There is no other source of truth.

```python
@dataclass(frozen=True)
class CaseEvent:
    event_id: str            # ULID — sortable, unique
    case_id: str
    sequence: int            # monotonic per case
    timestamp: datetime      # UTC
    type: EventType
    actor: Actor             # agent | human | system | external
    payload: dict
    causation_id: str | None # the event that caused this one
    correlation_id: str      # groups a unit of work
```

This single decision satisfies three separate requirements at once, which is why it is the foundation rather than an implementation detail:

| Requirement | How the event log delivers it |
|---|---|
| REQ-040 real-time UI | The UI is a **projection**. Events stream over WebSocket; the client folds them into view state. No polling, no cache invalidation. |
| NREQ-002 auditability | The log **is** the audit trail. Nothing needs to be written twice, so nothing can diverge. Tamper-evident via hash chaining. |
| REQ-006 replay | Fold the log to reconstruct any case at any point in time. Same input → same output. Demos are reproducible; policy changes are back-testable. |

**Event taxonomy**

```
case.*      created, plan_selected, suspended, resumed, decision_ready, closed
agent.*     dispatched, started, thinking, tool_called, tool_returned,
            finding_emitted, confidence_assessed, dissent_raised,
            intervention_requested, completed, failed
evidence.*  artefact_received, classified, extracted, verified,
            contradiction_detected, superseded
policy.*    pack_pinned, rule_evaluated, exception_raised, override_applied
human.*     viewed, comment_added, document_requested, override_recorded,
            decision_made
external.*  call_started, call_succeeded, call_failed, call_timed_out
```

Projections are derived and disposable — delete the projection tables and rebuild them from the log. That property is the test that the design is honest.

---

## 3. Agent Model

### 3.1 The contract

Every agent implements one interface. Uniformity is what makes the roster extensible.

```python
class BaseAgent(ABC):
    id: str
    name: str
    role: str
    model_tier: ModelTier          # FAST | BALANCED | DEEP
    tools: list[Tool]
    depends_on: list[str]          # agent ids
    emits: list[FindingType]
    max_duration_s: int

    async def run(self, ctx: CaseContext) -> AgentResult: ...
```

```python
@dataclass
class AgentResult:
    status: Literal["completed", "needs_input", "failed", "skipped"]
    findings: list[Finding]              # each MUST carry evidence refs
    confidence: float                    # 0.0–1.0, self-assessed
    interventions: list[InterventionRequest]
    dissents: list[Dissent]              # disagreement with another agent
    narrative: str                       # assessor-readable summary
    metrics: AgentMetrics                # duration, tokens, cost, calls
```

### 3.2 The non-negotiable rule

```python
@dataclass
class Finding:
    key: str                # "assessable_monthly_income"
    value: Any              # 7_875.00
    confidence: float
    evidence: list[EvidenceRef]   # ← MUST be non-empty. Enforced at runtime.
    reasoning: str
    agent_id: str
    derived_from: list[str]       # other finding keys
```

**An agent cannot assert a value without citing where it came from.** This is enforced in `BaseAgent.run()`, not left to prompt discipline. A finding with an empty `evidence` list raises. That constraint is what makes REQ-042 achievable and what makes the product defensible to Marcus the compliance officer.

```python
@dataclass
class EvidenceRef:
    artefact_id: str
    locator: str            # "page:2/bbox:[120,340,410,362]" | "field:rhi[0].status"
    excerpt: str            # the literal text or value observed
    source_type: Literal["document","bureau","banking","external","declared"]
    observed_at: datetime
```

### 3.3 Model tiering

Not every task needs a frontier model. Tiering is a cost and latency decision, and lenders will ask about unit economics.

| Tier | Used by | Model | Rationale |
|---|---|---|---|
| `FAST` | Document classification, field extraction, transaction categorisation | Claude fast tier | High volume, narrow task, schema-constrained output |
| `BALANCED` | Income reconciliation, bureau interpretation, expense analysis | Claude mid tier | Multi-source reasoning with moderate ambiguity |
| `DEEP` | Fraud adjudication, credit memo synthesis, conflict resolution | Claude frontier tier | Adversarial reasoning and synthesis where quality dominates cost |

Tiers map to concrete model names in config. Swapping the whole roster to a local provider, for a buyer whose security posture demands it, is a config change and nothing more.

---

## 4. Agent Roster

Thirteen specialists. Each has a single bounded responsibility, its own tools, and its own output contract.

| # | Agent | Owns | Key tools | Emits |
|---|---|---|---|---|
| 0 | **Orchestrator** | The plan. Dispatch, concurrency, retries, escalation, readiness. | plan compiler, scheduler | plan state, readiness |
| 1 | **Intake** | Application normalisation, completeness, evidence checklist, TMD check. | schema validator, product config | `evidence_checklist`, `intake_flags` |
| 2 | **Identity & KYC** | Who is this person, and may we lend to them. | DVS port, biometric port, PEP/sanctions port | `identity_verified`, `kyc_risk_rating`, `ecdd_required` |
| 3 | **Document Collection** | The outstanding-items register and every applicant round trip. | notification port, upload receiver, SLA timer | `outstanding_items`, intervention requests |
| 4 | **Document Intelligence** | Classification, extraction, legibility, tamper signals. | OCR, vision LLM, schema extractor | `extracted_fields`, `document_quality`, `tamper_signals` |
| 5 | **Income Verification** | Assessable income, reconciled across independent sources. | payslip parser, salary-credit matcher, employer port | `assessable_income`, `income_stability`, `reconciliation_variance` |
| 6 | **Banking & Expense** | Cashflow truth and conduct risk. | CDR port, statement parser, categoriser, HEM table | `living_expenses`, `hem_comparison`, `conduct_flags`, `surplus` |
| 7 | **Credit Bureau** | The external credit history. | bureau port, RHI/FHI parser | `credit_score`, `rhi_summary`, `defaults`, `undisclosed_liabilities` |
| 8 | **Fraud & Integrity** | Adversarial cross-examination of everything. | consistency matrix, tamper analysis, velocity checks | `fraud_score`, `integrity_flags`, **dissents** |
| 9 | **Collateral** *(stub)* | Asset value and encumbrance. Dormant for unsecured. | valuation port, PPSR port, title port | `asset_value`, `encumbrances`, `lvr` |
| 10 | **Serviceability & Policy** | The arithmetic and the rulebook. **Deterministic.** | policy engine, serviceability calculator | `nsr`, `umi`, `dti`, `lti`, `rule_results`, `exceptions` |
| 11 | **Risk Scoring** | PD, grade, price. | scorecard, pricing matrix | `pd`, `risk_grade`, `pricing_tier`, `score_attribution` |
| 12 | **Credit Memo** | The synthesis and the recommendation. | all findings, memo template | `recommendation`, `conditions`, `memo`, `case_confidence` |
| 13 | **Compliance & Audit** | Continuous. Provenance, obligations, disclosures, adverse action. | obligation checklist, artefact generator | `compliance_status`, `disclosures`, `adverse_action_reasons` |

### 4.1 Two agents that are deliberately unusual

**Fraud & Integrity is adversarial by construction.** Every other agent is trying to complete the picture; this one is trying to break it. It runs *after* the evidence-gathering agents specifically so it can cross-examine their conclusions, and it is the only agent with standing to raise a `Dissent` against a peer's finding. Averaging away disagreement is how confident-and-wrong decisions get made, so dissent is escalated to the human rather than resolved by the machine.

**Compliance & Audit is not a stage.** It subscribes to the event bus and runs continuously alongside the case from creation to close. Compliance checked at the end is compliance theatre — by then the inquiry that should have been made was not made. Running it continuously means an obligation gap surfaces while the case can still be fixed.

---

## 5. Execution Plan (Unsecured Personal Loan)

The plan is data. This is `plans/unsecured_personal_loan.yaml` rendered as a graph.

```
                        ┌──────────────┐
                        │   INTAKE     │
                        └──────┬───────┘
                               │  evidence checklist derived
         ┌──────────────┬──────┴───────┬──────────────┐
         │              │              │              │
    ┌────▼────┐  ┌──────▼──────┐ ┌─────▼─────┐ ┌──────▼──────┐
    │IDENTITY │  │   CREDIT    │ │  DOCUMENT │ │  BANKING &  │
    │  & KYC  │  │   BUREAU    │ │ COLLECTION│ │   EXPENSE   │
    └────┬────┘  └──────┬──────┘ └─────┬─────┘ └──────┬──────┘
         │              │              │ ⏸ HITL       │
         │              │        ┌─────▼─────┐        │
         │              │        │  DOCUMENT │        │
         │              │        │   INTEL   │        │
         │              │        └─────┬─────┘        │
         │              │              │              │
         │              │        ┌─────▼──────┐       │
         │              │        │   INCOME   │◄──────┤
         │              │        │VERIFICATION│       │
         │              │        └─────┬──────┘       │
         └──────────────┴──────┬───────┴──────────────┘
                               │
                        ┌──────▼────────┐
                        │    FRAUD &    │  adversarial pass
                        │   INTEGRITY   │  may raise dissent
                        └──────┬────────┘
                               │
                    ┌──────────▼──────────┐
                    │  SERVICEABILITY &   │  deterministic
                    │       POLICY        │  no LLM
                    └──────────┬──────────┘
                               │
                        ┌──────▼───────┐
                        │ RISK SCORING │
                        └──────┬───────┘
                               │
                        ┌──────▼───────┐
                        │ CREDIT MEMO  │  recommendation
                        └──────┬───────┘
                               │
                        ┌──────▼───────┐
                        │  👤  HUMAN   │  ← the decision
                        │   ASSESSOR   │
                        └──────────────┘

  COMPLIANCE & AUDIT ══════════════════════════════════> (continuous, all phases)
```

**Wave 1 runs four agents concurrently.** Identity, bureau, document collection and banking have no dependency on each other, and this is where most of the wall-clock saving comes from. Document collection typically suspends waiting on the applicant while the other three complete — and critically, the case keeps moving (REQ-031). A missing payslip does not stall the bureau pull.

### 5.1 Plan definition

```yaml
plan: unsecured_personal_loan
version: 1.0.0
product: PERSONAL_LOAN_UNSECURED
jurisdiction: AU
policy_pack: au_unsecured_pl@2.3.0

nodes:
  - agent: intake
    phase: 1
  - agent: identity_kyc
    phase: 2
    depends_on: [intake]
  - agent: credit_bureau
    phase: 2
    depends_on: [intake]
    requires_consent: bureau_permissible_purpose
  - agent: document_collection
    phase: 2
    depends_on: [intake]
    may_suspend: true
    sla_hours: 48
  - agent: banking_expense
    phase: 2
    depends_on: [intake]
    requires_consent: cdr_consent
  - agent: document_intelligence
    phase: 3
    depends_on: [document_collection]
    fan_out: per_artefact
  - agent: income_verification
    phase: 3
    depends_on: [document_intelligence, banking_expense]
  - agent: fraud_integrity
    phase: 4
    depends_on: [identity_kyc, credit_bureau, income_verification, banking_expense]
    adversarial: true
  - agent: serviceability_policy
    phase: 5
    depends_on: [income_verification, banking_expense, credit_bureau]
    deterministic: true
  - agent: risk_scoring
    phase: 6
    depends_on: [serviceability_policy, credit_bureau, fraud_integrity]
  - agent: credit_memo
    phase: 7
    depends_on: [risk_scoring, serviceability_policy, fraud_integrity, compliance_audit]
  - agent: compliance_audit
    phase: continuous

gates:
  - id: decision_ready
    after: credit_memo
    requires_human: true
    roles: [CREDIT_ASSESSOR, SENIOR_ASSESSOR]
```

Adding secured lending means adding a `collateral` node and a policy pack. It does not mean touching the kernel — which is the claim in G4, made concrete.

---

## 6. Policy Engine — Deterministic by Design

**NREQ-009 is the most important architectural constraint in the system.** LLMs extract, reconcile, reason and explain. They do not compute the number that decides the loan. A regulator will not accept "the model said so" for a serviceability calculation, and neither will a credit risk manager who owns the loss curve.

```yaml
pack: au_unsecured_pl
version: 2.3.0
effective_from: 2026-07-01

parameters:
  assessment_rate_buffer_pct: 2.50
  min_nsr: 1.10
  max_dti: 6.0
  min_umi_monthly: 400.00
  overtime_shading_pct: 80
  commission_shading_pct: 80
  self_employed_min_years: 2
  credit_card_repayment_pct: 3.8   # of limit, monthly

rules:
  - id: SRV-001
    description: Net Surplus Ratio must meet minimum
    expression: nsr >= params.min_nsr
    severity: DECLINE
    citation: NCCP s131(2)(a) — not unsuitable

  - id: SRV-002
    description: Uncommitted Monthly Income floor
    expression: umi >= params.min_umi_monthly
    severity: DECLINE
    citation: NCCP s131(2)(a)

  - id: EXP-001
    description: Assessed expenses must be the higher of declared and HEM benchmark
    expression: assessed_expenses == max(declared_expenses, hem_benchmark)
    severity: HARD
    citation: ASIC RG 209.94

  - id: BUR-004
    description: No unpaid default over $500 in the last 24 months
    expression: count(defaults, amount > 500 and age_months <= 24 and status != 'PAID') == 0
    severity: REFER
    citation: Credit policy — risk appetite

  - id: CDT-002
    description: Enquiry velocity — no more than 5 credit enquiries in 6 months
    expression: count(enquiries, age_months <= 6) <= 5
    severity: REFER

  - id: CND-003
    description: No gambling transactions exceeding 5% of net income in last 90 days
    expression: gambling_ratio_90d <= 0.05
    severity: REFER
    citation: RG 209 — conduct indicators
```

Every rule evaluation is an event (`policy.rule_evaluated`) carrying the inputs, the expression, the result and the citation. The Serviceability Agent returns **every** rule evaluated — passes, fails and near-misses — because a rule that passed by $12 is exactly what an assessor needs to see (REQ-019).

Rule packs are immutable and pinned to the case at instantiation (REQ-051). A decision made in March replays identically in September.

---

## 7. Integration Ports & The Simulator Layer

Every external dependency sits behind a port with two adapters. The demo runs entirely on simulators; production swaps the adapter, not the agent (NREQ-004).

```python
class CreditBureauPort(Protocol):
    async def fetch_comprehensive_report(
        self, subject: Subject, purpose: PermissiblePurpose
    ) -> BureauReport: ...

# adapters/bureau/equifax_au.py   → live HTTP
# adapters/bureau/simulator.py    → contract-accurate, scenario-driven
```

| Port | Live target (AU) | Simulator provides |
|---|---|---|
| `CreditBureauPort` | Equifax AU / illion / Experian AU | Full CCR file: score, RHI 24-month grid, FHI, defaults, judgments, enquiries, existing limits |
| `IdentityPort` | DVS via a gateway | Document match, name/DOB/address verification, biometric confidence |
| `AmlScreeningPort` | Dow Jones / Refinitiv / LexisNexis | PEP, sanctions, adverse media, with fuzzy-match noise |
| `BankingPort` | CDR direct, or Basiq / Frollo | 12 months of categorised transactions, balances, salary credits, dishonours |
| `EmployerVerificationPort` | Manual / ATO STP where available | Employment status, tenure, income confirmation |
| `ValuationPort` *(secured)* | CoreLogic, Redbook, Glass's | Vehicle/property valuation with confidence range |
| `SecurityRegisterPort` *(secured)* | PPSR, NEVDIS, state land titles | Encumbrance search, written-off/stolen status, title particulars |
| `NotificationPort` | Email / SMS / portal | Captured, rendered in the demo applicant portal |

### 7.1 Simulators are scenario-driven, not random

This is what makes the system demonstrable and testable rather than a toy.

```yaml
# scenarios/thin_file_gig_worker.yaml
persona: Marcus Chen, 26, rideshare + delivery, 18 months trading
bureau:
  score: 612
  file_age_months: 22
  enquiries_6m: 4
  defaults: []
  rhi: [0,0,0,1,0,0,0,0,2,0,0,0]     # two late months
banking:
  income_pattern: variable_gig
  monthly_range: [3200, 5800]
  volatility: high
  gambling_ratio_90d: 0.02
injects:
  - at: document_collection
    event: applicant_delay
    delay_hours: 26
  - at: income_verification
    conflict: declared_vs_verified
    declared: 6000
    verified: 4380
expected_outcome: REFER
```

Nine scenarios ship, covering the full decision surface — clean approve, thin file, undisclosed debt, income mismatch, fraud signals, hardship history, self-employed complexity, expense blowout, document quality failure. Each has an expected outcome and doubles as an end-to-end regression test (see `docs/TEST_SCENARIOS.md`).

### 7.2 MCP as the extension boundary — and where it deliberately stops

*Added 2026-09-11, answering "are we using MCP?". We were not, anywhere. The decision is to adopt it for one specific boundary and to keep it out of another, because the two have different threat models.*

**Two classes of integration, not one.**

| | **Core ports** (§7) | **Extension surface** (MCP) |
|---|---|---|
| Examples | Bureau pull, DVS check, PPSR search, CoreLogic AVM | A lender's own fraud service, core banking, internal watchlist, bespoke scorecard |
| Who chooses to call it | Orchestrator code, from the execution plan | An agent, at reasoning time |
| Contract | Typed `Protocol`, versioned, compile-checked | Self-describing MCP tool schema |
| Known at build time | Yes — eight of them, named | No — different for every customer |
| Transport | Direct adapter | MCP server, run by the lender |

**Core ports stay plain typed interfaces. They are not exposed as MCP tools.**

The reason is a security property, not an aesthetic one. MCP tool descriptions are model-readable text, and tool selection is a model decision. Putting the bureau pull behind MCP would mean a model reads a description to decide whether and how to call the single most consequential integration in a regulated credit decision. That is a prompt-injection surface — and the content these agents process is adversarial by construction: applicant-supplied documents, which the Fraud & Integrity agent exists precisely because people forge.

There is also nothing to gain. These eight ports are known at build time, called from a deterministic plan, and never chosen dynamically. MCP solves discovery and dynamic tool selection; neither is a problem we have here.

**The extension surface is where MCP earns its place.**

Every lender has services we cannot anticipate — an internal fraud engine, a core banking system, a bespoke watchlist. Today each one is a hand-written adapter per customer: it does not scale, it makes every deal a delivery project, and it is not sellable. With MCP the lender writes a server against a published contract and Aperture consumes it. That converts integration from professional services into an ecosystem, which bears directly on the commercial model in §14.

**Constraints on any MCP-sourced tool, enforced at the gateway rather than requested in prompts:**

1. **Advisory only.** An MCP tool may contribute *evidence*. It may never contribute a *decision*. NREQ-009 is unchanged: the policy engine computes the number that decides the loan, and it reads only from typed ports.
2. **Declared and pinned per plan.** A case pins the MCP servers available to it at instantiation, exactly as it pins the policy pack. A tool appearing mid-case does not join the run.
3. **Findings from MCP tools carry their origin.** Provenance names the server and tool version, so a finding sourced from a customer-supplied service is distinguishable in the audit trail from one sourced from a contracted bureau.
4. **Tool descriptions are untrusted input.** They are data, not instructions, and are excluded from any prompt region that carries instruction authority.
5. **PII redaction applies before egress**, on the same terms as the LLM gateway (§8). An MCP server is an external service unless it is demonstrably in the lender's own boundary.

**Status: specified, not built.** No MCP client exists in the codebase. This section defines the target so the boundary is settled before the first customer integration forces an ad-hoc answer.

---

## 8. LLM Gateway

No agent knows which model it is talking to (NREQ-003).

```python
class LLMProvider(Protocol):
    async def complete(self, req: CompletionRequest) -> CompletionResponse: ...
    async def stream(self, req: CompletionRequest) -> AsyncIterator[Token]: ...
    async def extract(self, req: ExtractionRequest, schema: type[T]) -> T: ...
```

| Provider | Transport | Role |
|---|---|---|
| `claude` | Anthropic API, or the Claude CLI from the lender's own environment | **Default.** Frontier reasoning quality, which is what adjudication work actually needs |
| `claude_cli` | Subprocess `claude -p --output-format json` | Same model, no key management — runs wherever the operator is already authenticated |
| `openai_compatible` | Any OpenAI-shaped endpoint | LM Studio, vLLM, Together, Azure — buyer's choice |
| `local` | Ollama or any local runtime | For a buyer whose security review requires that nothing leaves the network. Lower reasoning quality on adjudication — a deliberate trade the buyer makes knowingly |
| `scripted` | Pre-recorded traces from the event log | **Demo insurance.** Deterministic, instant, works with no runtime at all |

The `scripted` provider is not a stub — it replays real captured agent traces at realistic pacing. It exists because NREQ-005 says a sales demo cannot break on stage, and because it makes the UI testable without burning inference.

**Structured output is enforced, not requested.** Every agent call that produces findings uses schema-constrained decoding with validation and bounded repair retries. A malformed extraction fails the agent into human review rather than silently corrupting the case (NREQ-007).

**PII redaction sits in the gateway, not in each agent.** Any prompt bound for a non-local provider passes through a redaction pass first (NREQ-006). Enforcing it at the single choke point is the only version of this that actually holds — per-agent redaction leaks the first time someone adds an agent.

**On where the model runs.** The default is a frontier Claude model reached from the lender's own environment, because adjudication work — cross-examining contradictory evidence, synthesising a credit memo — is exactly where reasoning quality shows. Local-only inference remains a first-class option for a buyer who requires it. The claim worth making is not "nothing leaves"; it is that **no model of any kind computes the number that decides the loan** (NREQ-009). That property holds regardless of where inference runs, and it is the one a regulator actually cares about.

---

## 9. Front End

**Next.js 15 (App Router) · TypeScript · Tailwind · Framer Motion · shadcn/ui · Zustand · Recharts**

| Screen | Purpose | Persona |
|---|---|---|
| **Mission Control** | The hero. Live agent graph, per-agent activity streams, findings as they emerge, wait states, case vitals. | Priya, and every demo |
| **Credit Memo** | The decision surface. Recommendation, rationale, conditions, conflicts, the approve/decline/refer action. | Priya |
| **Evidence Ledger** | Every value traced to its source document, page and coordinates. The "where did that number come from" answer. | Priya, Marcus |
| **Conflict Register** | Material disagreements, severity, resolution status. | Priya |
| **Case Timeline** | Full reconstruction — what happened, when, which agent, what it cost. | Marcus |
| **Ops Dashboard** | Queue depth, throughput, stall points, SLA breaches, capacity. | Angela |
| **Policy Studio** | Author rules, version packs, back-test against historical cases. | Daniel |
| **Applicant Portal** | Status, outstanding items, upload. | Sam |

### 9.1 State model

```ts
// The client is a fold over the event stream. Not a cache of REST responses.
const useCaseStore = create<CaseState>((set) => ({
  events: [],
  agents: {},        // ─┐
  findings: {},      //  ├─ all projections, derived from `events`
  conflicts: [],     //  │
  evidence: {},      // ─┘
  applyEvent: (e) => set((s) => reduce(s, e)),
}))
```

Same reducer server-side and client-side. One definition of what an event means, so the UI cannot drift from the audit trail.

### 9.2 Design direction

Dark-first, instrument-panel aesthetic — closer to a trading terminal or a mission console than to enterprise SaaS. Rationale: the emotional claim of the product is *"you can see the machine thinking."* Sales differentiation lives in the live agent view, so every design decision serves motion, density and legibility under motion.

- Motion is semantic, never decorative. Movement means work is happening; stillness means waiting.
- Confidence rendered continuously (opacity, saturation, ring fill), never as a bare number.
- Evidence is always one click from any assertion.
- Dense but calm — a trading terminal, not a dashboard with a chart library dropped on it.
- WCAG 2.2 AA throughout, including motion-reduction preferences (NREQ-008).

---

## 10. Repository Layout

```
apps/
  web/                      Next.js 15 front end
    app/                    routes: cases, memo, evidence, ops, policy
    components/
      mission-control/      agent graph, activity stream, vitals
      memo/  evidence/  timeline/  ui/
    lib/  events/ store/ types/
  api/                      FastAPI service
    routes/                 cases, agents, evidence, decisions, policy, ws
    schemas/

core/
  kernel/                   events, event store, projections, replay
  orchestration/            plan compiler, scheduler, agent runtime
  agents/                   base + the 13 specialists
  llm/                      gateway + providers
  policy/                   deterministic engine, packs, serviceability
  ports/                    protocols
  adapters/                 live + simulator per port
  domain/                   case, applicant, finding, evidence, decision

config/
  plans/                    execution graphs (YAML)
  policy_packs/             versioned rule packs
  products/                 rate cards, evidence requirements, shading
  scenarios/                demo + test personas

tests/
  unit/  integration/  scenarios/   (mirrors src)

docs/
  PRD.md  STORIES.md  ARCHITECTURE.md  CONTEXT.md
  CHANGELOG.md  TEST_SCENARIOS.md
```

---

## 11. Data Model (core entities)

```
Case ──1:1── Application ──1:N── Applicant
 │                                   │
 │                                   └──1:N── DeclaredLiability / DeclaredIncome
 │
 ├──1:N── CaseEvent          (append-only, the source of truth)
 ├──1:N── Artefact           (uploaded or externally retrieved document)
 ├──1:N── Finding            (agent assertion + evidence refs)
 ├──1:N── Conflict           (material disagreement, severity, resolution)
 ├──1:N── InterventionRequest(typed HITL wait, SLA, channel)
 ├──1:1── PolicyEvaluation   (pinned pack version + every rule result)
 ├──1:1── Assessment         (serviceability arithmetic — reproducible)
 ├──1:1── Recommendation     (AI: outcome, confidence, conditions, rationale)
 └──1:1── Decision           (human: outcome, actor, reasoning, agreement flag)
```

`Recommendation` and `Decision` are deliberately separate entities. The gap between them — how often the human agreed, and where they did not — is the dataset that governs whether autonomy can safely be expanded, and it is the first thing a risk committee will ask to see.

---

## 12. Deployment

| Environment | Shape |
|---|---|
| **Local demo** | `docker compose up` — Next.js, FastAPI, SQLite, Ollama. Zero external dependencies. Runs on a laptop, offline (NREQ-005). |
| **Pilot** | Single-tenant private cloud, PostgreSQL, live bureau + CDR adapters, local or hosted inference per buyer's security posture. |
| **Production** | Multi-tenant or on-premise per buyer. Horizontal agent workers, Postgres + object storage, OpenTelemetry, Australian data residency (NREQ-006). |

---

## 13. What Makes This Defensible

Written down explicitly, because it is what the sales conversation turns on.

1. **Evidence-first architecture.** Findings cannot exist without citations — enforced in the runtime, not the prompt. Competing products bolt explainability on afterwards, which is why theirs is a log and this one is a ledger.
2. **Deterministic where it counts.** LLMs never compute the decision arithmetic. This is the answer to the model-risk question that ends most AI-in-credit conversations, and it is an architectural property rather than a policy promise.
3. **Structural dissent.** An agent whose job is to disagree, with escalation instead of averaging. Confident-and-wrong is the expensive failure mode in credit, and nothing else on the market designs against it.
4. **Human-in-the-loop as a first-class primitive.** Suspend/resume at any node with the rest of the graph still running. Most systems treat a wait as a failure state; here it is an expected one.
5. **Replayable everything.** Demos, audits, regression tests and policy back-tests are all the same mechanism. One capability, four sales objections answered.
6. **Local-first inference.** Customer financial data never has to leave the perimeter. A security review that could have taken months becomes a configuration question.
7. **Product-agnostic kernel.** Secured lending is a plan file plus a policy pack. The buyer sees their whole roadmap, not just the first product.

---

## 14. Offerings, Entitlement & Packaging

*Added 2026-09-11 (REQ-119–123). The kernel was always product-agnostic; the commercial model was not. This section makes the suite sellable one line at a time.*

### 14.1 Product ≠ Offering

Two objects, deliberately distinct:

- A **product** is what a borrower applies for — a personal loan, a vehicle loan. It owns a policy pack, an agent roster delta and an evidence schedule.
- An **offering** is what a lender licenses — a SKU with a commercial name, a price, and the set of products it contains.

The mapping is **many-to-one**. Today every offering holds exactly one product, but the Personal Loans book is the line that will hold cards and overdrafts. Modelling them as one object would make that addition a commercial re-cut rather than a configuration change.

```
OFFERING  APX-PL   Personal Loans   → PRODUCT  Personal Loan   [→ Cards, Overdraft]
OFFERING  APX-VL   Vehicle Loans    → PRODUCT  Vehicle Loan
OFFERING  APX-HL   Home Loans       → PRODUCT  Home Loan
OFFERING  APX-BL   Business Loans   → PRODUCT  Business Loan
```

### 14.2 Three axes, never collapsed

| Axis | Question | Owner |
|---|---|---|
| `live` | Has the policy pack been built? | Delivery |
| `licensed` | Has this lender bought the SKU? | Commercial |
| `enabled` | Both — can an officer open it? | Derived |

These are reported differently on screen. *Not licensed* is a purchase away; *policy pack in development* is not. A buyer shown one message for both cannot tell a sales question from a delivery one — which is exactly the confusion that loses a deal cycle.

### 14.3 Entitlement is enforced, not displayed

The licensed set gates the running system: an unlicensed book cannot be pinned, its queue is unreachable, and an officer standing in a revoked book is relocated to one they can work rather than stranded on a dead queue.

**Revocation removes access, never records.** Cases, documents, events and decisions survive intact and return on re-licensing. Retention obligations under the NCCP and the Privacy Act attach to the lender's records regardless of the vendor's commercial arrangement — implementing entitlement as deletion would put a commercial lever on a regulatory obligation.

### 14.4 Bundling discounts on count

12% at two lines, 18% at three, 25% at four. Named combinations ("Secured Portfolio", "Full Origination Suite") are **labels only** and never determine price.

A named-combination matrix was built first and rejected: Personal Loans + Home Loans matched no entry and drew no discount. Any table of named combinations leaves holes, and a lender who lands in one reads it as a pricing trick rather than an oversight. Two invariants are asserted across all fifteen non-empty subsets — every multi-line selection attracts a discount, and a bundled price is never higher than the same lines bought separately.

### 14.5 Relationship to authorisation

Entitlement and authority are different layers and must not be merged:

- **Entitlement** (this section) gates *which book* a lender may operate at all. Tenant-scoped, commercial.
- **Delegated authority** (REQ-103, STORY-121) gates *what an officer may approve within a book*. User-scoped, regulatory.

A fully licensed lender still has officers who cannot approve above their delegation. A future authentication layer sits above both and identifies the officer; it does not replace either.

### 14.6 Status

Implemented in the demonstrator (`mocks/aperture-console.html`), covered by `tests/10-licensing.test.js`. In the production platform, entitlement belongs in the tenant configuration read at case instantiation and pinned to the case alongside the policy pack, so a decision made under a lapsed licence remains reconstructable.

**List prices in `OFFERINGS` are indicative configuration, not a rate card.**


---

## 15. Identity, Access & Observability

*Added 2026-09-27 (REQ-124-129). The platform had no notion of who was using it. This section closes what a security review opens with.*

### 15.1 Three layers of access control, deliberately separate

```
AUTHENTICATION   who are you               IdP (OIDC) -> signed assertion -> session
      |
ENTITLEMENT      which book may you open   tenant licence  n  officer role
      |
AUTHORITY        what may you approve      delegated limit + scopes (REQ-103)
```

Collapsing any two produces a familiar bug. Merge authentication and entitlement and every authenticated user sees every product. Merge entitlement and authority and a lender who licenses Home Loans has implicitly given every officer mortgage approval rights.

### 15.2 Aperture holds no passwords

Sign-in is an OIDC authorization-code flow with PKCE against the lender's IdP. The password is entered on the **identity provider's** screen and Aperture receives only a signed assertion - which is why swapping Ping for Entra ID, Okta or ForgeRock changes nothing in the platform.

The second factor is the IdP's policy, not Aperture's. The platform records which factors were used (`amr`) and never evaluates one itself.

| Event | When |
|---|---|
| `authorize.request` | Redirect to the IdP, with `code_challenge` |
| `authn.failed` | Wrong credential or unknown principal - with the reason |
| `account.locked` | Threshold of failed attempts reached |
| `authn.succeeded` | Password verified by the directory |
| `mfa.challenged` / `mfa.verified` | Second factor |
| `token.exchange` | Code exchanged at the token endpoint |
| `session.established` | Claims mapped to role, scopes and delegated authority |

A session may not be established before its factors are verified; the log ordering is asserted in the test suite, because "prove the MFA actually gated it" is a question an assessor will ask.

### 15.3 No external call leaves without a credential

Each of the eight ports declares the mechanism its provider actually uses:

| Port | Provider | Mechanism |
|---|---|---|
| `bureau` | Equifax AU | OAuth2 client-credentials |
| `identity` | DVS (Attorney-General) | mTLS + SAML assertion |
| `aml` | Dow Jones Risk & Compliance | OAuth2 client-credentials |
| `banking` | CDR / Basiq | OAuth2 authorization-code + **consumer consent** |
| `employer` | ATO STP | mTLS |
| `valuation` | CoreLogic AU | API key + HMAC-SHA256 |
| `register` | PPSR (AFSA) | mTLS |
| `nevdis` | NEVDIS (Austroads) | mTLS |

Credentials are acquired before the call, cached until shortly before expiry, re-acquired when stale, and **purged when the session ends**. Acquisition and use are logged as separate events: one is a security concern, the other an availability concern, and they are read by different people.

A CDR call additionally asserts the consumer consent it relies on, with its type and purpose, before any data moves - Competition and Consumer Act Pt IVD.

### 15.4 Two logs, two audiences

The **case activity feed** is a narrative for an assessor: what the agents found, in the order they found it.

The **system log** is an operational record for an operator: authentication, credentials, external calls, agent dispatch, findings, and access denials. Flat JSON with Splunk CIM field names, emitted in HEC envelopes.

`AUDIT` and `SECURITY` are separate levels on purpose - `SECURITY` is the identity and credential path a SOC watches, `AUDIT` is the regulatory record a compliance officer watches. Different readers, often different retention policies.

Every event carries `case_ref`, so one search returns everything that happened to one application:

```
index=lending case_ref="AP-2026-04871" | sort _time
```

That is the query behind "show me everything that happened on this file", which is what ASIC, AFCA or an internal auditor actually asks for. See `docs/SPLUNK.md`.

### 15.5 A refused action is an event

Denials record the missing scope, the resource sought and who was refused. An access control that fails silently cannot be evidenced at audit, and "prove someone tried and was stopped" is a question a regulator asks.

### 15.6 Status - read this before quoting the section above

| Claim | Real? |
|---|---|
| Access control enforced in the demonstrator | **Yes** - screens and books genuinely gate on scope and role |
| Security events logged and exportable | **Yes** - 163 tests, including the log ordering |
| Port auth *mechanisms* correctly modelled | **Yes** - these are the real ones |
| Actual OIDC against a real IdP | **No** - the flow is simulated, in-browser, and labelled as such on screen |
| Actual credentials on actual API calls | **No** - every call is `simulated: true` in the log |
| Tamper-evident log | **In the persistence layer, yes** - per-stream SHA-256 hash chain plus append-only triggers on SQLite and Postgres (`docs/DATABASE.md`). The browser demonstrator's own log still has none |
| PII classification in the log | **No** - required before real applicant data flows |

The sign-in screen is deliberately **not** styled as a real vendor's login page. A demonstration that looks like a live Ping or Okta sign-in is a phishing pattern and misleads a technical buyer about what has been built.
