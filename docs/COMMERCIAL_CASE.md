# Commercial Case: Aperture for an Australian Tier 3 Lender

**Prepared:** 2026-07-27
**Audience:** Head of Lending Operations, Chief Risk Officer, CFO / warehouse funder relationship owner at a non-bank lender or customer-owned bank writing unsecured personal loans, vehicle finance and/or home loans through broker aggregators.
**Sources:** `docs/BUILD_LOG.md`, `docs/PRD.md`, `docs/ARCHITECTURE.md`, `docs/STORIES.md` (status board).
**How to read this document:** every dollar figure in this document is built up from a stated assumption in a table immediately above or beside it. Where a number cannot be defended from public information, it is labelled an estimate and the table is structured so you can strike it out and substitute your own. Section 7 states plainly what exists today versus what is designed but not yet built — read it before you read anything else as a commitment rather than a description.

---

## 1. The economics of the status quo

Cost-to-originate is a labour cost problem before it is anything else. This section builds it from first principles: a fully loaded assessor cost, a working-hours base, and the touch-time range your own operation already reports internally.

### 1.1 Assumptions

| Assumption | Value | Basis |
|---|---|---|
| Credit assessor base salary (AU tier 3 lender, mid-level) | $80,000/yr | Market estimate — substitute your own banding |
| On-cost & overhead loading | 1.4× | Superannuation (11.5%), payroll tax, leave loading, team-lead/QA overhead, workstation and licence costs. Standard fully-loaded multiplier for a financial-services back-office role sits 1.3×–1.5×; 1.4× is the mid-point |
| Fully loaded annual cost | $112,000/yr | base × loading |
| Working days per year | 230 | 260 weekdays − 20 days annual leave − 10 days public holiday/sick, rounded |
| Productive hours per day on file work | 6.5 hrs | 7.5-hour day less breaks, stand-ups, training and system downtime |
| Fully loaded hourly rate | **$75/hr** | $112,000 ÷ (230 × 6.5) = $74.90, rounded |
| Touch-time per application (status quo) | 30–90 min | PRD baseline range for this lender segment |
| Applications requiring ≥1 document re-request | ~40% | PRD baseline ("right ask, first time" is the stated target this misses today) |
| Incremental assessor time per re-request round trip | 20 min | Estimate: re-chase communication, re-review of the resubmission |

### 1.2 Cost-to-originate

| Scenario | Touch-time cost | Re-request overlay (expected value: 40% × 20 min × $75/hr) | **Cost-to-originate per file** |
|---|---|---|---|
| Low (30 min) | $37.50 | $10.00 | **$47.50** |
| Mid (45 min) | $56.25 | $10.00 | **$66.25** |
| High (90 min) | $112.50 | $10.00 | **$122.50** |

**Headline: call it $66 per file, labour only, at the mid-point.** This excludes bureau, DVS and CDR pass-through fees, which are incurred under the status quo and under Aperture alike and are not part of the comparison this section makes.

### 1.3 A reconciliation note

At 6.5 productive hours/day and a 45-minute mid-case touch-time, an assessor can fully process **~8.7 files/day** if that were their only activity. This is narrower than the 12–20 files/day a lender typically reports for "applications an assessor works," because that figure counts every file an assessor touches in some state that day — a partial review, a re-check after documents land, a five-minute triage — not files taken start to finish. Both numbers are real; they measure different things. The $66/file figure in this document is built from the narrower, fully-loaded measure, because it is the one that survives being audited.

---

## 2. The value model

Three value pools. They are not the same kind of number and should not be blended into one without the caveats attached to each.

### 2.1 Capacity — same team, more volume

| Input | Value |
|---|---|
| Baseline touch-time (mid) | 45 min |
| Target touch-time (read the memo, interrogate the evidence, decide) | < 6 min (PRD G2) |
| Time freed per file | 39 min = 0.65 hr |
| Fully loaded hourly rate (§1.1) | $75/hr |
| **Value freed per file** | **$48.75** |

This is the most defensible pool in this document: it is a direct product of two numbers already stated above. It converts to cash or to volume, not both — see §2.4.

### 2.2 Conversion — faster conditional approval wins broker flow

This is the largest pool and the softest. Two things are true and in tension: broker-dependent lenders live and die on time-to-conditional-approval, because a broker sends the next deal to whoever turned the last one around fastest — and no vendor can promise you a specific broker-panel share shift, because that outcome depends on your competitors' response, your BDM relationships, and your pricing, none of which this product touches.

What follows is a bounded, clearly-labelled illustration, not a forecast.

| Assumption | Value | Basis |
|---|---|---|
| Applications lost to withdrawal or a competitor's faster offer before decision | ~10% of complete files | Estimate — you will have your own withdrawal-rate data; substitute it |
| Share of that loss attributable to turnaround speed specifically, and recoverable by cutting it | Low 10% / Mid 25% / High 50% | Estimate, deliberately wide, because this is where the honest answer is "we don't know until you run it" |
| Average unsecured personal loan size | $25,000 | Estimate — replace with your own product mix and average size |
| Illustrative net interest margin on recovered volume | 4% p.a. | Estimate — replace with your own funding cost and pricing |

**We do not recommend building a business case on this pool alone**, and we do not recommend presenting it to your board without the caveats attached. It is real economic logic — brokers do route to speed — but the magnitude is yours to prove, not ours to promise. §2.4 shows it as a range, kept separate from the two defensible pools.

### 2.3 Risk and compliance — consistency and an audit artefact generated, not reconstructed

| Item | Assumption | Value |
|---|---|---|
| Compliance officer fully loaded hourly rate | Base $95,000 × 1.4 loading ÷ (230 × 7 hrs) | ~$83/hr |
| Hours to manually reconstruct one file's audit trail on ASIC/AFCA/audit request | 3 hrs (estimate) | $249/file, rounded to **$250** |
| Files subject to such a request per year | ~1% of volume (estimate) | 48/yr at 400 apps/month |
| **Annual avoided reconstruction cost** | 48 × $250 | **$12,000/yr** |
| Undisclosed-debt detection uplift | Baseline "variable" → target >95% of bureau-visible debt (PRD success metric) | **Not sized here.** Converts to avoided credit loss only against your own loss curve — specifically, the share of your historical charge-offs attributable to debt that was undisclosed at origination and would have been caught. We have not seen that number and will not invent one. Bring your loss data and we will build this line with you. |

The $12,000/yr figure is small and real. The undisclosed-debt line is potentially the largest number in this whole document and is the one we are least willing to guess at — a lender with even a rough estimate of "how many of last year's write-offs involved a liability the applicant didn't declare" can size it in an afternoon with their own risk team.

### 2.4 Worked example — a lender writing ~400 applications a month

| Value pool | Annual value | Confidence |
|---|---|---|
| Capacity (§2.1): 400/mo × 12 × $48.75 | $234,000 | Defensible — direct arithmetic from §1 and PRD targets |
| Compliance (§2.3) | $12,000 | Defensible — small, direct |
| **Conservative floor (capacity + compliance only)** | **$246,000/yr** | — |
| + Conversion, low case (§2.2) | +$48,000 | Illustrative |
| + Conversion, mid case (§2.2) | +$120,000 | Illustrative |
| + Conversion, high case (§2.2) | +$240,000 | Illustrative |
| **Total, low conversion** | $294,000/yr | — |
| **Total, mid conversion** | $366,000/yr | — |
| **Total, high conversion** | $486,000/yr | — |

Undisclosed-debt avoided losses are not in this table for the reason stated in §2.3 — add them once you have your own number.

### 2.5 Illustrative cost and payback

The commercial terms below are **placeholder assumptions for the purpose of showing how payback is calculated** — not a quote. Substitute your actual proposal.

| Cost item | Illustrative value |
|---|---|
| One-off implementation & integration | $180,000 |
| Annual platform licence | $150,000/yr |
| Annual infrastructure — platform hosting + inference (see §3) | ~$8,500/yr |
| **Year 1 total** | $338,500 |
| **Ongoing (Year 2+)** | $158,500/yr |

| Scenario | Net annual value after ongoing cost | Payback on the $180,000 implementation spend |
|---|---|---|
| Conservative floor (no conversion credit) | $246,000 − $158,500 = $87,500 | **~25 months** |
| + Low conversion | $294,000 − $158,500 = $135,500 | ~16 months |
| + Mid conversion | $366,000 − $158,500 = $207,500 | ~10 months |
| + High conversion | $486,000 − $158,500 = $327,500 | ~7 months |

**The number to defend to a board is the conservative floor: ~25 months, built entirely from capacity and audit-cost avoidance, with no credit taken for winning more broker flow.** Everything faster than that depends on conversion, and conversion depends on how your competitors respond — which is exactly why §2.2 is written the way it is. The infrastructure line above is itself an estimate pending confirmed inference pricing — see §3.

---

## 3. What it costs to run

**The default inference provider is a frontier Claude model**, called from inside the lender's own environment (via CLI or API), not a locally-hosted open-weights model. That is a deliberate choice, not a compromise: the reasoning quality frontier models bring to adjudication work — cross-examining evidence for fraud, synthesising a credit memo, reconciling contradictory sources — is materially better than an open-weights model manages today, and that difference is a large part of what the product is selling. This means there **is** a real per-application inference cost, and it should be modelled honestly rather than waved away.

Local-only inference remains a fully supported deployment option (§4) for a buyer whose security posture requires it. The LLM gateway is pluggable across a frontier hosted model, any OpenAI-compatible endpoint, a local model, and a deterministic scripted provider — portability across all four is the architectural claim, not "everything is local."

### 3.1 Inference cost per application

| Assumption | Value | Basis |
|---|---|---|
| Total tokens per application (blended across the 13-agent roster) | ~42,000 tokens | Estimate: sum of input+output across intake, identity/KYC document matching, document intelligence fan-out across ~5 artefacts (image tokens for scanned documents included), income verification, banking/expense categorisation, bureau interpretation, fraud adjudication, risk scoring, credit memo synthesis and continuous compliance. The deterministic serviceability calculation (ARCHITECTURE.md §6) consumes none of this — it is code, not inference |
| Price per million tokens, blended across model tiers | **[P] — placeholder, not a quote** | **Must be confirmed against current Anthropic API pricing (or the lender's negotiated commercial rate) before this figure is used in any customer-facing proposal.** A wrong price quoted to a buyer is worse than an unfilled placeholder. This document substitutes a deliberately round illustrative value of **$10/million tokens** purely to demonstrate the calculation below — replace it before quoting anyone |
| **Illustrative cost per full 13-agent application** | 42,000 ÷ 1,000,000 × $10 | **≈ $0.42/application** — recompute once [P] is confirmed |

### 3.2 Model tiering as the cost lever

Not every agent call needs the frontier model, and tiering is the mechanism that keeps unit cost down as volume scales, not a hope:

| Tier | Used by | Role in the cost model |
|---|---|---|
| **FAST** | Document classification, field extraction, transaction categorisation | Highest call volume, cheapest model class — most of the 42,000 tokens above sit here |
| **BALANCED** | Income reconciliation, bureau interpretation, expense analysis | Moderate volume, mid-cost model |
| **DEEP** (frontier) | Fraud adjudication, credit memo synthesis, conflict resolution | Fewest calls, reserved for the tasks where reasoning quality — not throughput — is what the buyer is paying for |

A lender with a genuine security or cost constraint can move any tier to a local model without changing the agent contract (§4) — the trade-off is reasoning quality on that tier's tasks, most acutely on DEEP.

### 3.3 Cost per application, by case type

| Case type | Agents dispatched | Illustrative cost (at the $10/M placeholder rate) |
|---|---|---|
| Full 13-agent roster | 13 of 13 | ≈ $0.42/application |
| Auto-decline at intake | 1 agent (intake) + one external call | ≈ $0.03/application on tokens alone; call it a few cents to low tens of cents once orchestration and retry overhead are included — **well under a dollar under any plausible confirmed rate** |

**The comparison that matters, and the one that survives whatever [P] turns out to be:** a hard policy knockout (undischarged bankruptcy, outside product bounds, failed identity, prohibited purpose) terminates at intake for cents of inference, after one agent and one external call — not the ~$56 of assessor time (mid-case rate, §1.2) it costs to reach the same outcome today. Unit inference cost is trivial next to assessor minutes at any rate this section's placeholder is likely to be replaced with; that comparison is the point, not the specific number.

### 3.4 What this is and isn't

This is a metered cost that scales with volume, unlike an amortised local GPU node — it grows as the lender's application volume grows, and it should be re-forecast whenever volume or the confirmed rate changes materially. What it is not: a line item anywhere near the size of the labour cost it is displacing. Even a materially higher confirmed rate than the $10/M placeholder above would need to be an order of magnitude higher before inference cost became a meaningful fraction of the value case in §2.

---

## 4. Deployment options

Two separate choices get conflated if you're not careful, and this document was guilty of that in an earlier draft. **Where the application runs** (on-premise, private cloud, SaaS) is one decision. **Which model answers an agent's call** (frontier Claude, an OpenAI-compatible endpoint, a local open-weights model, or the deterministic scripted provider) is a second, independent decision. Only the inference choice determines whether a prompt leaves the network — the application-hosting choice alone does not.

### 4.1 Inference posture

| Posture | What it means | Data residency implication | Reasoning quality |
|---|---|---|---|
| **Cloud API — Claude (default)** | Agent prompts sent to Anthropic's API from inside the lender's environment | PII is redacted at a single gateway choke point before any prompt leaves the perimeter; the redacted prompt and response still traverse the internet to the API; Australian data residency for the surrounding application is separately configurable, but this specific call is not local | Highest — the recommended default, particularly for the DEEP-tier adjudication and synthesis agents (§3.2) |
| **OpenAI-compatible endpoint** | Any compatible hosted or self-hosted endpoint | Depends entirely on where that endpoint is hosted | Varies by model |
| **Local-only model** | An open-weights model served on infrastructure the lender controls | Strongest — inference never leaves the network | Materially lower than frontier Claude on adversarial and synthesis-heavy tasks (fraud adjudication, memo synthesis); an acceptable trade for FAST-tier extraction, a real quality cost on DEEP-tier work |
| **Scripted (deterministic replay)** | Pre-recorded traces, no live model call | N/A — no live call is made | Demo and fallback only, never decisioning |

### 4.2 Application deployment shape

| | On-premise | Private cloud (AU region) | SaaS (vendor-hosted, multi-tenant) |
|---|---|---|---|
| **What it governs** | Where the kernel, database and agent runtime run — independent of which inference posture (§4.1) is chosen alongside it | Same | Same |
| **Security review implication** | Simplest review for the application layer itself; the inference posture chosen in §4.1 is still a separate line in the review | Adds one cloud provider to the review; most reviewers already have a position on the major AU regions | Full third-party risk assessment of the vendor required for the application layer, on top of whatever the inference posture requires |
| **Who manages infrastructure** | The lender's IT function (or a managed-services contract on top) | Shared — vendor manages the application, cloud provider manages the hardware | Vendor manages everything |
| **Time to stand up** | Slowest — procurement and provisioning | Moderate — a cloud instance can be provisioned in days | Fastest — no lender-side infrastructure at all |
| **Cost profile** | Capital + amortisation for the hosting hardware, predictable; inference is metered separately per §3 regardless of hosting choice | Usage-based instance pricing; inference metered separately per §3 | Vendor's licence fee bundles application hosting; inference still metered per §3 unless bundled into the licence |
| **Best fit for this buyer** | A defensible end state once past pilot, given a compliance function of one or two people who benefit from a simple story on the application layer | A pragmatic pilot posture — fast to start, keeps the application layer in-country, defers the on-prem hosting decision until the pilot proves the case | Workable for the 90-day pilot if the lender has no spare infrastructure and no appetite to provision any before proving value; combine with a local-only inference posture if SaaS hosting plus a cloud API is one degree of externality too many for the security review |

**The honest position, stated plainly:** the default posture — Claude via API, application hosted in a private cloud AU region — sends redacted prompts to Anthropic's infrastructure. That is not "everything stays local." What removes the LLM call as a data-egress point entirely is choosing the local-only inference posture in §4.1, available regardless of which application-hosting shape is chosen. Separately, and unconditionally regardless of any deployment choice: your existing bureau, CDR and DVS integrations already leave your network to Equifax/illion, the CDR ecosystem and the DVS gateway today, with or without Aperture, and none of the options above changes that.

---

## 5. The adoption ladder

No lender switches on AI decisioning cold, and no risk committee should let one. The ladder is the answer to "how do we de-risk this."

| Mode | What runs | Recommendation shown to the assessor | Who decides | Post-decision review | Promotion gate (illustrative — set your own thresholds) | Rough duration |
|---|---|---|---|---|---|---|
| **Shadow** | Full agent roster, on every case | **No** — hidden | The human, entirely unaided, exactly as today | 100% comparison of AI output to the human decision, no effect on any case | Minimum decided volume (e.g. ≥150–200 cases) reached with no severity-1 AI incident | 4–8 weeks |
| **Assist** | Full roster | Yes | The human, on every case | Sampled | Material (approve/decline) agreement rate above an agreed threshold; no unremediated fairness alert; formal sign-off by a named accountable role (e.g. Head of Credit Risk) | 8–12 weeks |
| **Supervised auto** | Full roster | Yes | The system, inside configured bounds (amount ceiling, risk-grade floor, zero unresolved conflicts, zero policy exceptions); the human outside them | **100%** of automated decisions reviewed | Sustained clean performance under 100% review, for a defined minimum volume, with no open severity-1 incident | 8–12+ weeks |
| **Auto** | Full roster | Yes | The system, inside configured (and by now wider) bounds; the human outside them | Sampled at a configured rate | Bounds widen incrementally as evidence accumulates | Ongoing |

Two properties matter more than the stage names:

- **Demotion requires no gate and is instant.** A severity-1 AI incident automatically forces the affected product back to Assist until closed. Promotion is a recorded human authorisation against a named accountable role; it is never an automatic transition.
- **A model cannot run above Shadow without a named owner and a current independent validation date on record.** This is enforced at configuration time, not left to process discipline — it is the direct answer to "what stops this drifting."

---

## 6. Objection handling

### "What happens when the AI gets it wrong?"
It will be, sometimes — no system that reasons over ambiguous evidence gets everything right, and we are not claiming this one does. The design limits the blast radius rather than the probability: every finding must cite its evidence, the Fraud & Integrity agent is built to disagree with the rest of the roster rather than average toward consensus, low confidence routes to a human by construction, and in every mode short of full Auto a human makes the actual decision. When Auto mode is in force, sampled post-decision review and an incident register (§5) catch what falls through — mitigations are process, not a claim of infallibility.

### "How do I explain this to ASIC?"
You hand over the credit memo and the evidence ledger behind it — every extracted value traces to its source document, page and coordinates, the agent, model and policy version that produced it, and the specific inquiries made and steps taken to verify (NCCP s128–130). That artefact is generated automatically for every file, not reconstructed when the request arrives. The honest limit: Aperture produces the evidence base, it does not make ASIC's assessment of adequacy for you, and the accountability for the assessment being right stays with your credit licence, not with a vendor.

### "Our data cannot leave the country / our network."
The default posture sends redacted prompts to Anthropic's API, and we won't pretend otherwise — PII is stripped at a single gateway choke point before any prompt leaves your perimeter, Australian data residency for the application layer is configurable, and a fully local-only inference posture is available if your security review demands it, at the reasoning-quality trade-off described in §4.1. The strongest point, though, isn't about where the model runs at all: the deterministic policy engine computes the number that decides the loan, and no model of any kind — local or hosted — ever touches that arithmetic, so the calculation your reviewer is actually most worried about never leaves the building regardless of the inference posture you choose.

### "We tried a decision engine and it didn't work."
A decision engine scores a package someone else already assembled. If the package was incomplete, inconsistent, or the assessor's own summary of the file rather than the underlying evidence, the engine scored that — garbage in, confident-looking garbage out. Aperture's job starts earlier: it assembles the package — extracts, reconciles, chases what's missing, cross-examines it for contradiction — and the deterministic policy engine only runs once that package exists. If your prior experience was a scoring layer bolted onto manual assembly, you were evaluating a different 10% of the problem than the one this product targets.

### "What if my assessors won't use it?"
That risk is real and we are not going to pretend a demo solves it. The adoption ladder (§5) exists specifically because forcing adoption is how you lose the trust of the people who are personally accountable for every decision they sign. Shadow mode changes nothing about how they work while proving the system's judgement against theirs; Assist keeps every decision in their hands with the AI as a second opinion they can ignore. The evidence-first design — "where did that number come from," one click away — is aimed directly at the assessor who will not sign off on a black box, but genuine change management, retraining time and a rollout that doesn't feel imposed still has to happen, and we budget time for it in §8 rather than assume it away.

### "What does integration actually involve?"
Every external dependency sits behind a defined port — bureau, identity/DVS, AML screening, banking/CDR, valuation, security registration, core banking (ARCHITECTURE.md §7) — each with a live adapter and a contract-accurate simulator. Concretely: a data mapping exercise from your origination front end and core system, a bureau feed (live or simulator, your choice for the pilot), and — for full straight-through processing — a write-back path into your core for account creation and disbursement. The honest limit, stated plainly and expanded in §7: the live adapters and the write-back integration are specified, not yet built for any specific core (Ultracs, Sandstone, Mambu, Fiserv). The pilot in §8 builds the specific adapters your stack requires; it does not assume they already exist.

### "What's the model risk position?"
The framing follows APRA CPS 230 (operational risk, service provider risk) and CPG 235 (data risk across the lifecycle) even though a non-bank tier 3 lender is not always directly bound by them: a model inventory with a named owner and validation date per model, champion/challenger evaluation before any change goes live, input and output drift monitoring, and an override rate tracked as a first-class quality signal because a rising override rate is usually the earliest evidence a model has degraded. Provider concentration risk — dependency on a single model vendor — is mitigated structurally by the pluggable gateway (§4.1): moving a tier to another provider is a configuration change, not a rebuild. The one architectural fact that answers most of this line of questioning on its own: the policy engine that computes the number deciding the loan is deterministic code, not model inference, regardless of which provider answers any given agent's call — the LLMs extract, reconcile and explain, they do not compute the answer. Your warehouse funder's own due diligence increasingly asks these questions whether or not APRA binds you directly; this gives you the answers before they ask.

### "Who is accountable for a bad decision?"
The named human who made it — the architecture is built to keep it that way. The AI's recommendation and the human's decision are stored as separate entities specifically so agreement, disagreement and its direction are always visible, and delegated authority is enforced as configuration: an officer cannot record a decision exceeding their delegation through the system, full stop. The honest limit: this does not change who is accountable under the NCCP. Aperture is not a party to the credit contract, does not assume the credit risk, and does not stand between you and ASIC or AFCA — it makes the file you're accountable for defensible, it doesn't take the accountability off your hands.

### "What happens if you go out of business?"
This is the hardest question to answer well, and the honest answer starts with what's stated plainly in §7: this is an early-stage product, proven today as a validated interactive demonstrator and design specification, not a production system with years of uptime behind it. Vendor risk here is real, not a formality to wave through. The mitigations we can offer — source-code and design-document escrow, an on-premise or private-cloud deployment posture (§4.2) that means your infrastructure and your data do not depend on our continued operation once deployed, and a pluggable inference gateway (§4.1) that means you are never locked to a single model provider — reduce switching cost if the worst happens. They do not fully eliminate the dependency: in the default posture the platform relies on Anthropic's API being available and priced as expected, and only the local-only inference option removes that specific dependency, at the reasoning-quality trade-off described in §4.1. This is a legitimate factor in your vendor selection, and the pilot in §8 is structured to let you assess delivery capability before committing beyond it.

### "Why not wait twelve months?"
Two things can both be true. First, the honest one: this product's production backend is not built yet — §7 is explicit that what exists today is a fully validated interactive demonstrator and specification, not a deployed platform, and twelve months buys real maturation. Second: broker flow is a moving target, not a static one — your competitors are not waiting, and every month spent waiting is a month of turnaround-driven broker share that is not coming back once a broker's habits form around someone else's speed. Waiting twelve months and starting a 90-day pilot now are not symmetric options: the pilot in §8 is structured to cost you a bounded amount of time and no live-decision risk (it runs in Shadow mode), so it is closer to "spend three months finding out" than "commit twelve months early." If your risk appetite genuinely says wait, that is a defensible position — it should just be a decision made with the build status in §7 in view, not despite it.

---

## 7. What is built versus specified

**Read this table before any of the numbers above.** It is deliberately drawn from `docs/BUILD_LOG.md` session by session, not summarised optimistically.

| Status | What it covers |
|---|---|
| **Built** — demonstrated in a single interactive browser file (`mocks/aperture-console.html`), verified by 129 passing automated tests | Work queue across three live products (unsecured personal loan, vehicle & asset finance, home loan) with 9 lifecycle states, live arrivals and concurrent per-case dispatch · the 13-agent roster rendered as a dependency graph with a live event stream and an agent-detail drawer · document intelligence, including merged-scan splitting into independent documents, per-document and per-entity confidence, field-level source provenance, and real (non-OCR) file upload with drag-and-drop, region marking and manual field entry · corrections across five surfaces (entity, document reclassification, screening adjudication, bureau dispute, policy override) with genuine dependency-closure re-derivation — a corrected payslip invalidates and re-runs exactly the agents that depended on it, and no others · a rule library supporting both policy-document ingestion (candidate rules with clause citations and conflict detection) and manual authoring, both gated through the same back-test-then-publish workflow · serviceability arithmetic computed from component rows at render time, never stored, so narrative and numbers cannot drift apart |
| **Not built** — specified in the PRD (Epics K, L, M) with zero implementation, including in the demonstrator | Channel ingestion — no LIXI2 CAL broker-aggregator inbound contract exists · post-decision fulfilment — contract generation, e-signature dispatch, core banking account creation and disbursement, PPSR/title security registration · delegated lending authority — the referral-routing, dual-approval and authority-matrix enforcement described in §5 and §6 is designed, not built · offer and counter-offer issuance, consent and disclosure orchestration · fairness and proxy-discrimination monitoring, the AI incident register, champion/challenger evaluation · degraded-mode circuit breakers and backpressure handling |
| **Not built, and a category below the two rows above** — the production platform itself | There is no event-sourced kernel, no FastAPI backend, no database, no live or simulator port adapters running as server processes, and no actual LLM agent invocation pipeline. The demonstrator's "13 agents" are a deterministic, hash-seeded data generator producing realistic findings for a given case reference — the same case shows the same output every time, which is good for demo reproducibility, but it means no agent in the current build has ever actually called a language model against real evidence. `docs/ARCHITECTURE.md` describes this platform and is explicitly headed "Status: Blueprint (pre-implementation)." `docs/STORIES.md`'s status board shows all 97 stories across 14 epics as Backlog — zero In Progress, zero Done. |

**What this means for everything above it in this document.** Sections 1–6 describe the economics and operating model of the platform as designed and as validated through the demonstrator's logic and UX — the serviceability arithmetic, the correction and re-derivation behaviour, the rule-authoring workflow, and the queue/graph interaction model are real, tested, and not vaporware. What does not yet exist is the server that would run any of it against a live case, a live model call, or a live integration. The pilot proposed in §8 is scoped accordingly: it is not "turn on production," it is "build the kernel and agent runtime behind the validated design, and prove it in Shadow mode on your own files."

---

## 8. Pilot proposal — 90 days

### 8.1 Scope

Build the minimum real backend — event-sourced kernel, agent runtime wired to the lender's chosen inference posture (§4.1: Claude by default, local-only if the security review requires it), one live or simulator bureau adapter, the policy engine loaded from the lender's own credit policy document — for the **unsecured personal loan** product (the reference plan; vehicle and home loan follow the same pattern once the kernel exists), and run it in **Shadow mode** (§5) against the lender's real application flow. No case in the pilot is ever decided by the system, and no assessor's workflow changes.

### 8.2 Timeline

| Weeks | Activity |
|---|---|
| 1–2 | Discovery and integration scoping: sample extract of closed and in-flight unsecured PL applications from the lender's origination front end and core, bureau feed format (live read-only or simulator, lender's choice per §4), mapping workshop |
| 3–6 | Build: kernel and agent runtime stood up on private-cloud AU-hosted or on-premise infrastructure per the lender's preference (§4); adapters wired for whatever the lender can provide live, simulator elsewhere; credit policy document ingested into the rule library and reviewed by the lender's credit risk manager before back-test and publish |
| 7–8 | Shadow run begins on new applications as they arrive — AI recommendation generated and logged, hidden from assessors, zero effect on any decision |
| 9–12 | Shadow run continues to reach minimum decided volume; back-tested in parallel against a sample of the lender's last 6–12 months of closed files |
| End of Week 12 | Joint review against the success criteria below; go/no-go decision |

### 8.3 Success criteria (measurable thresholds — set your own numbers; these are the ones we would propose)

| Criterion | Threshold |
|---|---|
| Decided cases run in Shadow | ≥150 |
| Material (approve/decline direction) agreement rate with the assessor's actual decision | ≥85% — an illustrative bar; your risk committee should set the one it will actually stand behind |
| Severity-1 AI incidents during the pilot | 0 |
| Evidence-citation completeness | 100% of findings carry a source reference — this is enforced at the runtime layer, not aspirational, so it should be trivially met |
| Undisclosed-liability detection on a seeded test set of known cases | ≥95%, matching the PRD's stated target |
| Assessor qualitative sign-off (structured survey of pilot participants) | ≥70% report the memo as useful and trustworthy |

### 8.4 What the lender provides

- A sample of historical closed unsecured PL applications, de-identified or consented as required
- Read access (sandboxed/test acceptable) to a bureau feed, or agreement to run on the contract-accurate simulator
- One to two assessors' time for structured review sessions
- Credit risk manager time to review the ingested policy pack before publish
- IT/security sign-off on the chosen hosting posture (§4)
- Either infrastructure for on-premise hosting, or approval for a private-cloud AU-region deployment

### 8.5 What we provide

- The kernel and agent-runtime build-out described in §8.1, scoped to the pilot
- Inference configured to the lender's chosen posture (§4.1) and hosting configured to their chosen deployment shape (§4.2)
- Policy ingestion support and back-test reporting
- Weekly progress reporting through the 12 weeks
- An end-of-pilot report scored against §8.3, including the raw agreement-rate and disagreement data — the lender keeps this data regardless of the pilot's outcome

### 8.6 The decision point

At Week 12: if the thresholds in §8.3 are met, the recommended next step is a transition to **Assist mode** on live cases under the commercial terms modelled in §2.5, with the pilot's implementation work credited against Year 1. If they are not met, the specific shortfall determines the path — a defined remediation period against the same criteria, or a clean exit in which the lender retains the agreement-rate and fairness data generated, at no further cost. There is no scenario in this proposal where a live credit decision is made by the system before Week 12, and none where the lender is committed to anything beyond the pilot before that review.
