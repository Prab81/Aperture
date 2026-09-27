# Context Log — Aperture

Append-only. Newest entries at the bottom. This file explains *why* the project is the way it is.

---

## [2026-07-25] — Project Inception & Scope Definition
**Type:** Decision
**Impact:** High

### Context
Greenfield build. The brief: an agentic loan origination system covering secured and unsecured lending from application through to the decision point, with specialist agents performing distinct parts of the workflow, a live view of agents working, human-in-the-loop at decisioning, and stubbed external integrations. The commercial objective is explicit — this is being built as a product to sell to a lending company, so the demo experience is a first-class requirement rather than a nice-to-have.

### Decision / Finding
Scope fixed via four decisions:

1. **Market: Australia / New Zealand.** Anchors the platform to NCCP responsible lending, Comprehensive Credit Reporting under Privacy Act Part IIIA, HEM benchmarking, DVS identity, CDR open banking, AML/CTF Act, and PPSR for the secured path.
2. **v1 reference product: unsecured personal loan.** Chosen as the shortest complete path through every origination stage.
3. **Stack: Next.js 15 + TypeScript front end, FastAPI + Python 3.11 orchestrator.**
4. **AI runtime: pluggable, local-first.**

### Rationale
Jurisdiction had to be settled before anything else — bureaus, lien registries, identity rails and affordability rules are all jurisdiction-specific, and building "generic lending" would have produced something credible in no market at all.

Unsecured personal loan as the v1 reference is the highest-information choice: it exercises identity, documents, income, expenses, bureau, fraud, serviceability, policy and decisioning without the additional complexity of collateral. Collateral is an *additional* branch, not a different shape, so proving the unsecured path proves the architecture.

Split stack over full-TypeScript: the front end must be exceptional because it is a sales asset, and Python is where the AI orchestration ecosystem and a technical buyer's expectations both sit. The seam is a WebSocket event stream, which is a boundary we want anyway.

### Implications
- The Collateral Agent ships in v1 as a working stub, not deferred. The product-agnostic claim (G4) has to be demonstrable on day one or it is just an assertion on a slide.
- Every dollar figure, rule and regulatory citation in the system must be genuinely Australian. A compliance officer in a demo will spot a US-shaped assumption immediately, and the credibility loss is unrecoverable.
- NZ (CCCFA) is deferred pending OQ-005 — whether it is a separate policy pack or a parameterised jurisdiction module.

---

## [2026-07-25] — Event-Sourced Kernel
**Type:** Decision
**Impact:** High

### Context
Three requirements initially looked like three separate subsystems: a real-time UI showing live agent activity (REQ-040), an immutable audit trail sufficient for ASIC and AFCA (NREQ-002), and deterministic demo replay (REQ-006, NREQ-005).

### Decision / Finding
All three are served by a single append-only, hash-chained event log per case. The UI is a projection of it. The audit trail is it. Replay is a fold over it. Every projection is derived and disposable — dropping all projection tables and rebuilding from the log must reproduce identical state, and this is enforced as an automated test (STORY-001 AC5).

### Rationale
Rejected: conventional CRUD state with a separate audit table and a separate demo-recording mechanism. That would have meant three sources of truth that inevitably diverge, and the divergence would surface in the worst possible place — an audit where the audit table disagrees with the case record.

The client-side reducer and the server-side projection use the same logic, so the UI cannot drift from the audit trail. This is not just tidiness: if the screen the assessor decided from does not match the record of what happened, the audit position is indefensible.

### Implications
- Every agent action, tool call, external call and human interaction must be modelled as a typed event before it is implemented. Retrofitting events is not possible.
- Replay speed control makes demos reproducible, which makes the sales motion repeatable.
- Policy back-testing (STORY-033) becomes nearly free: replay historical cases against a candidate rule pack.
- Event schema evolution needs a versioning strategy before the first production deployment. Flagged as a future risk.

---

## [2026-07-25] — Deterministic Policy, Non-Deterministic Reasoning
**Type:** Decision
**Impact:** High

### Context
The central design tension in AI lending: LLMs are excellent at reading messy documents and reconciling contradictory sources, and unacceptable as the computation layer for a regulated credit decision.

### Decision / Finding
A hard architectural line (NREQ-009). **LLMs extract, reconcile, reason and explain. They never compute the number that decides the loan.** Serviceability arithmetic and policy rule evaluation are deterministic, versioned, LLM-free code. The rule pack carries regulatory citations, and every evaluation is an event.

### Rationale
"The model said so" fails at three separate gates: a credit risk manager who owns the loss curve, a compliance officer facing ASIC, and an AFCA determination years later. It also fails a practical test — a non-reproducible serviceability calculation cannot be defended when the applicant disputes it.

Rejected: LLM-computed serviceability with a natural-language explanation. Superficially attractive because it demos well and handles edge cases without explicit code. Unacceptable because it is neither reproducible nor auditable, and the failure mode is silent.

### Implications
- Agents that touch money are split: the LLM reads and explains, deterministic code computes. Income Verification is the clearest example — the model reads the payslips and articulates the variance, the code decides the assessable figure.
- This becomes a primary sales differentiator against generic "AI underwriting" products, and it is an architectural property rather than a policy promise, which is what makes it credible.
- Requires a real expression evaluator for the rule DSL. Sandboxing is a security requirement, not an optimisation.

---

## [2026-07-25] — Adversarial Agent & Structural Dissent
**Type:** Decision
**Impact:** High

### Context
Multi-agent systems have a characteristic failure mode: each agent reaches an individually reasonable conclusion, and the aggregate is a plausible but false picture. In credit, a confident wrong answer is the most expensive possible outcome.

### Decision / Finding
The Fraud & Integrity Agent is adversarial by construction. It runs after the evidence-gathering agents specifically so it can cross-examine their conclusions, and it is the only agent with standing to raise a `Dissent` against a peer's finding. Dissent escalates to the human; it is never averaged away or resolved by the machine.

### Rationale
Consensus mechanisms and confidence-averaging destroy exactly the signal that matters most. If four agents are comfortable and one is not, the one is the interesting one. Surfacing that disagreement prominently is what makes the human-in-the-loop meaningful rather than ceremonial — an assessor rubber-stamping an AI recommendation is worse than no AI at all, because it launders the decision.

### Implications
- Unresolved high-severity conflicts block `decision_ready` (STORY-053 AC4). The system will refuse to present a case as ready when its own agents disagree.
- The Fraud Agent is prompted adversarially and explicitly told that finding nothing is an acceptable outcome. An agent rewarded for finding problems will invent them, which is a real and expensive failure mode in its own right.
- The Conflict Register is a headline UI surface, not a settings-page detail.

---

## [2026-07-25] — Local-First LLM Gateway
**Type:** Decision
**Impact:** High

### Context
Environment probe found Ollama running locally with `gpt-oss:20b`, `qwen3:30b`, `qwen3-coder:30b`, `qwen2.5:14b-instruct` and `gemma4`. Node 24 and Python 3.11 (via uv) available. Claude CLI present. Demos will run on a local machine.

### Decision / Finding
A provider gateway with five adapters: `ollama` (default), `anthropic`, `openai_compatible`, `claude_cli`, and `scripted`. No agent references a provider or model name — selection is config-driven, with agents graded into `FAST` / `BALANCED` / `DEEP` tiers that map to concrete models per provider.

### Rationale
Two distinct problems, one solution.

*Commercial:* a lender's security review will ask whether customer financial data leaves their perimeter. "It does not have to" is the strongest available answer, and it converts a months-long security assessment into a configuration question.

*Practical:* NREQ-005 requires the demo to survive no network, no keys and no cloud. The `scripted` provider — replaying captured real traces at realistic pacing — is demo insurance. A sales demo cannot break on stage.

Model tiering matters because a lender will ask about unit economics per application. Running document classification on a 30B model is indefensible when a 14B model does it better per dollar.

### Implications
- PII redaction lives in the gateway, applied to any non-local provider. Enforcing it at the single choke point is the only version of this that actually holds; per-agent redaction would leak the first time someone adds an agent.
- Structured output is schema-enforced with bounded repair retries. A malformed extraction fails the agent into human review rather than silently corrupting a case.
- The `scripted` provider needs trace capture built in from the start — it cannot be retrofitted once real runs have happened without them.

---

## [2026-07-25] — Evidence Enforced at the Runtime Layer
**Type:** Decision
**Impact:** High

### Context
Explainability in AI products is usually a presentation-layer feature: generate a decision, then generate a narrative explaining it. That narrative is a post-hoc reconstruction, not a record of what happened, and it does not survive contact with an auditor who asks where a specific number came from.

### Decision / Finding
`Finding` requires a non-empty `evidence` list, and this is enforced in `BaseAgent.run()` at runtime — not requested in a prompt, not checked in review. A finding without a citation raises. Every `EvidenceRef` must resolve to a real artefact and locator; dangling references are rejected.

### Rationale
Prompt discipline degrades. Every prompt change, model swap and new agent is an opportunity for citation practice to quietly erode, and nobody notices until an audit. Making it a runtime invariant means the property holds by construction — an agent that stops citing evidence fails loudly and immediately.

This is what makes the Evidence Ledger (STORY-052) possible: click any number in the credit memo, land on the pixels it came from. That interaction is the single most persuasive thing in the demo, and it only exists because the constraint is structural.

### Implications
- STORY-010 AC2 is the most important acceptance criterion in the project. Everything the product claims about auditability rests on it.
- Adds real work to every agent implementation. Accepted deliberately — it is the product's core differentiator, not overhead.
- Derived findings must carry their full derivation chain to source, so `derived_from` needs to be traversable, not decorative.

---

## [2026-07-25] — Blueprint Complete, Awaiting Build Approval
**Type:** Milestone
**Impact:** Medium

### Context
Specification phase complete: PRD (7 goals, 45 requirements), ARCHITECTURE (13-agent roster, event kernel, policy engine, port/adapter layer), STORIES (48 stories across 8 epics), TEST_SCENARIOS (9 scenarios doubling as regression tests).

### Decision / Finding
High-fidelity visual mock produced before implementation, to settle the Mission Control experience — the hero screen every demo opens on — before writing kernel code.

### Rationale
The commercial objective makes the UI a requirement rather than a rendering of the backend. Settling the experience first means the event taxonomy can be designed to serve it, rather than discovering after the kernel is built that the screen needs data the events do not carry.

### Implications
- Mock feedback may change the event taxonomy. That is the cheapest time for it to change.
- Milestone 1 (vertical slice) is scoped to prove the thesis end to end on one scenario rather than build breadth: STORY-001, 002, 003, 010, 011, 017, 019, 030, 040, 050, 051, 060, 080.

---

## [2026-07-25] — The Queue Is the Product, Not the Console
**Type:** Pivot
**Impact:** High

### Context
The first mock opened on a single case with a scenario selector and a "Run case" button. Prabuddh's critique, on reviewing it:

> *"In the world of lending you won't have a dropdown you select and then run a case — that's more like after the decisioning is done and a run of the entire execution is being shown. It's more like post-event playback, which is not the right way to represent."*

### Decision / Finding
The **work queue is the product's primary surface**. Applications arrive continuously, sit in explicit lifecycle states, and are picked up for processing. The agent console becomes a drill-down from a queue row, not the entry point. REQ-040 revised; REQ-060–067 added; STORY-050 revised; Epic I added (9 stories).

Nine lifecycle states, of which two are terminal without being credit decisions: `AUTO_DECLINED` (hard policy knockout at intake, never reaches an officer) and `FRAUD_HOLD` (blocks approval entirely and routes to financial crime rather than credit).

### Rationale
The critique identifies a real category error. A scenario picker demonstrates *capability* while implying an *operating model* that does not exist on a lending floor. It would have shown well once and then failed the first question any operations lead asks: "what does my team actually look at all day?"

Auto-decline and fraud hold are deliberately not collapsed into `DECLINED`. Auto-decline must never consume officer time; a fraud hold must not be resolvable by approving the loan. Merging either would lose an operational and regulatory distinction that matters.

### Implications
- The demo narrative changes from "watch this case" to "work this queue" — several cases progressing at once, with the officer choosing what to open.
- Concurrent case execution moves from a nice-to-have to a load-bearing requirement (REQ-067). The kernel already supports it; the UI now has to express it.
- Manual pick-up is v1's default but is explicitly *not* an architectural assumption — STORY-091 AC4 requires the same dispatch path to be drivable by an auto-dispatch rule, so the queue can later run itself.

---

## [2026-07-25] — Document Intake Gets First-Class Surface Area
**Type:** Scope Change
**Impact:** High

### Context
The original spec treated document handling as two agents (Collection, Intelligence) with a modest evidence-ledger view. Prabuddh expanded this substantially: applicant upload links, a portal showing what was actually submitted, splitting of merged scans, per-entity confidence, field-level source provenance, redaction, and document-level fraud checks.

### Decision / Finding
REQ-070–078 added; STORY-014 and STORY-015 revised with AC7–AC12; STORY-094 to STORY-098 created.

The load-bearing capability is **bundle splitting**. Applicants routinely submit one scanned PDF containing two payslips, a bank statement, a driver licence and a Notice of Assessment. The system must detect logical boundaries, split, and treat each fragment as an independent document with its own type, confidence and extraction schema.

Confidence is modelled at two independent levels: classification confidence per document, and extraction confidence per entity. A document classified at 0.99 can contain a field extracted at 0.61, and that distinction must survive to the reviewer rather than being collapsed into one number.

### Rationale
This is where the largest share of manual origination effort actually goes. Agent choreography is architecturally interesting; splitting a customer's messy scan and showing exactly which pixels a number came from is what makes an assessor believe the product, because it is the task they personally hate.

Two-level confidence matters because a single blended score is actively misleading — it lets a high-confidence classification mask a low-confidence field that changes the decision.

### Implications
- Document Intelligence becomes the most complex agent in the roster and needs its own UI surface, not a panel inside the evidence ledger.
- Redaction enforcement moves earlier: PII must be masked before content reaches any non-local model, which reinforces the gateway choke-point decision already taken.
- Document fraud checks feed the Fraud & Integrity Agent rather than deciding anything alone — preserving the single adjudication point for dissent.
- Extraction corrections need to be retained as training signal (STORY-095 AC5, STORY-096 AC4), which implies a feedback store that did not previously exist.

---

## [2026-07-26] — Finite Rules, Unbounded Reasoning
**Type:** Decision
**Impact:** High

### Context
Prabuddh asked the sharpest architectural question of the project so far:

> *"Is there a finite set of rules that this origination system will run through for each step, or is it subjective depending on the application data and input documents?"*

### Decision / Finding
**Both — and the separation is the architecture.**

The **deciding layer is finite**: roughly 34 deterministic rules for unsecured personal lending, across hard knockouts, serviceability, income, expenses and conduct, bureau, and identity/fraud. Enumerable, versioned, expressible, and owned by the credit risk manager.

The **interpreting layer is unbounded**: whether income is stable, whether an undisclosed debt is omission or concealment, whether a 14-page scan contains four documents or five. This is irreducibly subjective and is where the agents earn their place.

Agents establish facts. Rules decide the loan. REQ-080–086 added: a business-facing rule library with add/edit/archive, credit-policy document ingestion producing reviewable candidate rules, conflict detection against the active pack, and mandatory back-testing before publication.

### Rationale
Making the deciding layer finite is not a limitation — it is the entire basis of the auditability claim (NREQ-009). A regulator, a credit risk manager and an AFCA determination all need to know exactly which rules applied and what they evaluated to. That is only possible if the set is closed.

Making the interpreting layer open is equally necessary: real-world evidence is messy, and a rules engine cannot read a smudged payslip or judge whether a hardship arrangement has genuinely resolved.

Policy ingestion is the commercial unlock. Every lender already has a credit policy document, typically 40–80 pages of prose that no system has ever read. Turning it into reviewable candidate rules compresses the implementation conversation from "tell us your rules" — a months-long workshop series — into "upload the document you already have, then review what we found." Deliberately gated: extraction is a *proposal*, never an activation. A model that silently rewrote lending policy would be indefensible, so every candidate carries its own confidence and cites the clause it came from.

### Implications
- Archiving is reversible; deletion is not offered. A rule that once applied must remain reconstructable for any case decided under it.
- Conflict detection is mandatory, not advisory — a candidate that narrows an active rule (a 3% gambling ceiling against an active 5%) must say so before anyone activates it.
- The rule expression language now needs to be authorable and readable by non-engineers, which raises the bar on the DSL beyond what STORY-030 assumed. Sandboxed evaluation moves from an implementation detail to a security requirement.
- Back-testing (STORY-033) is promoted from P2 to a gate on publication rather than an optional analysis.

---

## [2026-07-26] — Queue Dispatch and In-Workflow Document Deep Dive
**Type:** Decision
**Impact:** Medium

### Context
Follow-up refinement: cases must be dispatchable from the queue in parallel, clicking a processing case must drill into the live workflow, and document processing must be visibly part of that workflow — with the Document Intelligence node itself the way into the detail.

### Decision / Finding
Document processing is not a separate stage that happens before or after the agent graph. It *is* a node in the graph, executing between Document Collection and Income Verification, and the node is the entry point to its own workspace: split, classification, entity extraction, redaction and integrity checks.

### Rationale
Placing the deep dive behind the node preserves a single mental model — the graph is the system, and everything is reachable from where it happens. A separate top-level "documents" area would have implied document processing sits outside the workflow, which is both untrue and a weaker story: the reason splitting matters is that Income Verification is blocked until it completes.

### Implications
- Any agent with a rich internal artefact can expose a workspace the same way. Banking & Expense (transaction categorisation) and Credit Bureau (the RHI grid) are the obvious next two.
- Concurrent dispatch means the queue is the progress surface — case-level progress has to be legible without opening the case.

---

## [2026-07-26] — A Product Is a Roster Delta, Not a Fork
**Type:** Decision
**Impact:** High

### Context
Extending beyond unsecured personal lending to the full suite — vehicle finance, home loans, business lending. G4 claimed a product-agnostic kernel; this was the test of whether that claim survived contact with a second and third product.

### Decision / Finding
It did, with one addition. A product is defined by exactly three things: a **roster delta** (secured products insert the Collateral & Security agent), a **policy pack**, and an **evidence schedule**. `roster()`, `edgesOf()`, `depsOf()` and `orderOf()` derive the graph, the dependency DAG, the timeline and the edge rendering from the product. Nothing in the kernel branches on product type.

The Collateral agent's *behaviour* differs sharply between vehicle and property — PPSR and NEVDIS against title search and LMI — but that is agent-internal, exactly where product-specific knowledge belongs.

### Rationale
The alternative, a per-product pipeline, is how most origination systems end up: three codebases sharing a logo. It fails the moment a lender wants a consistent audit position across products, because the audit trail is generated by whichever pipeline happened to run.

Business Lending is deliberately shown with its policy pack in development and its card disabled. A lender rolls products out one at a time, and a platform that pretends otherwise loses credibility in the first demo question. Showing the roadmap honestly is worth more than showing four fully-live products nobody believes.

### Implications
- The graph layout is fixed at 5 phase columns and 4 rows. Adding a second product-specific agent (a Valuation agent split out from Collateral, say) needs a layout that reflows rather than one with hand-placed grid coordinates.
- Each product needs its own scenario set. Secured cases surface failure modes unsecured never does — an encumbered asset, a statutory write-off, a valuation shortfall — and those are the cases that sell the secured path.

---

## [2026-07-26] — Simulated Applications Compute, They Do Not Script
**Type:** Decision
**Impact:** Medium

### Context
The application simulator needed to produce enough variety for repeated demos without every generated case being obviously the same five fixtures reshuffled.

### Decision / Finding
Generation is two-layer. An **archetype** is drawn from a weighted distribution (clean, undisclosed liability, weak income, poor credit, adverse conduct, hardship, fraud, knockout), then **parameters are randomised within it** — income from an occupation band, expenses against a HEM draw, score, commitments, variance. Serviceability is then genuinely **computed**: amortisation at the buffered assessment rate, then NSR, UMI and DTI. The verdict falls out of the computed figures rather than being asserted by the archetype.

Loan amount derives from income (a proportion of gross) rather than floating free.

### Rationale
Computing rather than scripting means the demo cannot drift from the arithmetic — if the serviceability logic is wrong, the simulator surfaces it immediately instead of masking it behind a pre-written verdict. It also means an archetype can be *overridden by its own numbers*: a case drawn as "undisclosed liability" that happens to generate an NSR of 0.90 correctly returns DECLINE, because unserviceable is unserviceable regardless of the story.

The amount fix came from observing the first implementation: free-floating amounts produced applicants asking for four times their income, and serviceability ratios no real file would show.

### Implications
- The simulator doubles as a property-based test of the serviceability calculator — an independently recomputed NSR must match the one the case reports.
- Archetype weights are the lever for demo tone. Currently roughly half of draws approve, which is about right for a personal loan book.

---

## [2026-07-26] — Option A Selected; the Instrument Console Is the UI
**Type:** Decision
**Impact:** High

### Context
Two complete UIs were built over one shared engine and compared side by side. **Option A** — dark instrument console, `system-ui` with monospace leading, top tab bar, horizontal five-column agent graph. **Option B** — light credit dossier, Constantia/Corbel serif-led typography, persistent left rail, vertical agent ledger grouped by phase.

The engine was verified byte-identical across both (`buildTimeline`, `servCalc`, `dependents`, `applyCorrection`, `synthBundle`), so the comparison was strictly about presentation rather than about two different products.

### Decision / Finding
**Option A selected.** Option B removed from the repository; its published artefact remains reachable if the decision is ever revisited.

### Rationale
The load-bearing difference was not light versus dark. Option B replaced the dependency graph with words — *"waiting on Intake, Banking"* → *"inputs ready"* — which is more legible, better for screen readers, and handles a variable roster with no layout special case. But it gives up the at-a-glance picture of parallelism, and four edges lighting up simultaneously in phase 2 is the visual proof of the concurrency claim in REQ-004. Option B's vertical ledger also ran roughly 1,450px for twelve agents where A's graph fits one screen.

For a product whose commercial case rests on *"you can see the machine thinking"*, the graph is not decoration — it is the argument. Option A keeps it.

### Implications
- The queue-to-graph information architecture is now settled; future surfaces should extend it rather than reopen it.
- Option B's strongest ideas are not lost as options: demoting monospace to references and expressions, and a left rail that changes register on entering a case, are both portable to A if the density ever becomes a problem in pilot.
- Accessibility remains the open weakness of the graph form. Option B was materially better for screen readers, and A should carry a non-visual equivalent of the dependency picture — a textual "waiting on / inputs ready" summary per node — before any accessibility audit.

---

## [2026-07-26] — Frontier Claude as the Default, Not a Local Open-Weights Model
**Type:** Pivot
**Impact:** High

### Context
The original gateway decision made local Ollama inference the default, with the commercial argument that customer financial data never has to leave the lender's perimeter. Prabuddh reversed this: the platform should run an advanced Claude model, reached from the local machine via the CLI or API.

### Decision / Finding
**Default provider is a frontier Claude model.** Local inference drops from default to a supported deployment option for buyers whose security posture requires it. The gateway stays pluggable across Claude API, Claude CLI, any OpenAI-compatible endpoint, a local runtime, and the deterministic scripted provider.

### Rationale
The work that actually distinguishes this product is adjudication — cross-examining contradictory evidence, deciding whether an undisclosed debt is omission or concealment, synthesising a credit memo an assessor will stake their name on. That is precisely where reasoning quality separates models, and a 20B open-weights model is not competitive at it. Choosing the weaker model to preserve a marketing line was the wrong trade.

The commercial position changes and is weaker in one respect and stronger in another. Weaker: "no data egress" is no longer true by default, and the honest answer becomes PII redaction enforced at a single gateway choke point, with Australian data residency configurable and local-only inference available on request. Stronger: the claim that survives scrutiny was never about hosting anyway. **No model of any kind computes the number that decides the loan** — serviceability arithmetic and rule evaluation are deterministic versioned code (NREQ-009). That holds wherever inference runs, and it is the property a regulator, a credit risk manager and an AFCA determination each actually care about.

### Implications
- PII redaction moves from a nice-to-have to a launch requirement, since the default path now sends prompts outside the perimeter.
- Model tiering matters more, not less: cheap models for extraction and classification, frontier only for synthesis and adjudication. Unit cost per application becomes a real line in the commercial case rather than zero.
- Every artefact asserting "fully on-premise" or "no data egress" had to be corrected — the mock's provenance panel, the architecture gateway table, and both sales documents in flight.
- OQ-003 (deployment posture) is now partly answered: SaaS and private cloud are the default shapes, on-premise with local inference is the accommodation.

---

## [2026-09-11] — Version Control Established, Nine Sessions In
**Type:** Discovery
**Impact:** High

### Context
Asked to "keep this as a separate version so that we can always revert." Investigating revealed the project was **not under version control at all** — nine sessions of work, a deployed site, 129 tests and a full docs set with no history and nothing to revert to.

### Decision / Finding
`git init`, everything committed as `v0.3-baseline`, and the new work branched to `v0.4-product-lines`. A folder copy was rejected: it gives one restore point rather than a history, and it silently diverges the moment either copy is touched.

### Implications
- `v0.3-baseline` is the revert target for the monetisation work. `git checkout v0.3-baseline` restores the exact deployed state.
- `.gitignore` excludes `node_modules/`, `build/` and the rendered media, so the repository stays reviewable rather than binary-heavy.
- Every future change should now be a commit with a reason, which is also what the audit story the product itself sells depends on.

---

## [2026-09-11] — UI Contrast Failed WCAG AA in Both Themes
**Type:** Bug
**Impact:** Medium

### Context
Reported that grey text "fades into the background" in bright ambient light. Measured rather than adjusted by eye.

### Decision / Finding
`--ink-3` measured **3.76:1** against panel white, below the 4.5:1 AA floor for normal text. It is the token used for every small uppercase label in the interface, which is precisely the text that disappeared. Borders were worse: `--line` at **1.49:1** and `--line-soft` at **1.25:1**, effectively invisible under glare.

Corrected to 5.40:1, 2.76:1 and 1.65:1. Ground deepened from `#E8EDF2` to `#DAE2EA` so panels lift off it.

The dark theme carried the same defect — `--ink-3` at 3.27:1 — and was fixed in the same pass. Fixing one theme while leaving the other failing would have been arbitrary.

### Implications
- The light palette is declared twice (under `prefers-color-scheme` and under `[data-theme="light"]`), so both must move together or the manual toggle disagrees with the OS setting. Same for dark.
- No automated check guards contrast. Worth a test that parses the token blocks and asserts ratios, since this regressed silently through nine design passes.

---

## [2026-09-11] — Offerings Split From Products; Entitlement Made Enforceable
**Type:** Scope Change
**Impact:** High

### Context
The suite was modelled as one thing a lender either has or does not have. `PRODUCTS` was flat configuration with a single selector and no notion of an offering, a licence or a bundle. Commercially that forces a lender who writes only vehicle finance to buy home lending they will never originate, and leaves the vendor nothing to sell into an existing customer.

The user asked to separate Vehicle and Business from the unsecured and home lending lines into three or four independent standing offerings with optional combination. Two ambiguities were resolved before building: "CC" means the existing unsecured personal loan line (Consumer Credit), not a card product; and the model is independent SKUs with a bundle discount, not a core-platform-plus-modules model.

### Decision / Finding
A **product** is what a borrower applies for. An **offering** is what a lender buys. They are now separate objects (`PRODUCTS` / `OFFERINGS`), keyed identically but deliberately many-to-one in shape, so Personal Loans can later hold cards and overdrafts without the commercial model being re-cut.

Three axes are kept distinct rather than collapsed into one availability flag:
- `live` — has the policy pack been built? (product readiness)
- `licensed` — has this lender bought the SKU? (commercial entitlement)
- `enabled` — both

Entitlement is enforced, not displayed: an unlicensed book locks, cannot be pinned, and an officer standing in a revoked book is moved to a workable one. Revocation never touches the underlying cases.

### Rationale
**Why offering ≠ product:** collapsing them makes Consumer Credit permanently synonymous with a single personal-loan product. The first card or overdraft added would force a commercial re-cut.

**Why three axes, not one:** *not licensed* is a purchase away; *pack in development* is not. A buyer shown one message for both cannot tell a sales question from a delivery one.

**Why count-based bundling.** A named-combination matrix was implemented first and rejected. Personal Loans + Home Loans matched no entry and drew no discount — a hole a lender reads as a pricing trick rather than an oversight. Discount now depends only on how many lines are taken, with named combinations surviving as labels. Two invariants are asserted across all fifteen non-empty subsets: every multi-line selection benefits, and a bundle is never dearer than the lines bought separately.

**Why revocation retains data:** retention obligations under the NCCP and the Privacy Act attach to the lender's records regardless of the vendor's commercial arrangement. Implementing entitlement as deletion would put a commercial lever on a regulatory obligation.

### Implications
- Default tenant licenses all four lines, so the demonstrator is unchanged on open and the existing 129 tests were unaffected.
- Business Lending is now *licensed but not built*, which is the realistic state and keeps exactly one disabled card on the product selector.
- List prices in `OFFERINGS` are indicative configuration, not a rate card. They are labelled as such on screen and should be set deliberately before any customer sees them.
- The Licensing screen is a sales surface as much as an operational one — it demonstrates independence by enforcing it live rather than asserting it on a slide.
- 2FA and authorisation (deferred by the user) will need to reconcile with this: entitlement gates *which book*, delegated authority (STORY-121) gates *what an officer may approve within it*. They are different layers and should not be merged.

---

## [2026-09-11] — Product Cards Failed WCAG 2.5.3 Label in Name
**Type:** Bug
**Impact:** Medium

### Context
Naming the offering "Consumer Credit" while the product remained "Personal Loan" meant the product card's `aria-label` read "Consumer Credit" while its visible text read "Personal Loan".

### Decision / Finding
A Label-in-Name failure (WCAG 2.5.3). Voice control resolves commands against the accessible name, so "click Personal Loan" would have matched nothing. Accessible names now begin with the visible product name and append the offering line and state.

### Rationale
Found by inspecting the rendered accessibility tree during visual verification, not by the test suite — the existing a11y suite checked that labels *exist*, not that they *contain the visible text*. A test now asserts the prefix relationship per card.

### Implications
Any control whose commercial name differs from its displayed name carries this risk. The rule is that the accessible name starts with the visible one and adds to it, never replaces it.

---

## [2026-09-11] — Offering Names Aligned To Loan Types
**Type:** Decision
**Impact:** Low

### Context
The first packaging pass gave offerings distinct commercial names — "Consumer Credit", "Vehicle & Asset Finance", "Home Lending", "Business Lending" — while products kept theirs. The user asked to keep the existing loan-type names throughout: personal, vehicle, home, business.

### Decision / Finding
Offerings are now the plural book (`Personal Loans`, `Vehicle Loans`, `Home Loans`, `Business Loans`); products stay singular (`Personal Loan`, `Vehicle Loan`, `Home Loan`, `Business Loan`). SKUs follow: `APX-PL`, `APX-VL`, `APX-HL`, `APX-BL`. Two products were renamed to match: "Vehicle & Asset Finance" → "Vehicle Loan", "Business Lending" → "Business Loan".

### Rationale
A lender's staff, policy documents and customers all say "vehicle loan". A separate commercial vocabulary buys nothing here and costs recognition in a demo — the buyer has to translate. The product/offering *split* is still worth keeping (a book will later hold more than one product); only the naming divergence was dropped.

Aligning the names also retired the Label-in-Name mismatch at its source, so the card's accessible name is now the product name plus its state. The WCAG 2.5.3 test stays regardless: the model still permits the two names to diverge, and the next divergence should fail loudly rather than silently.

### Implications
Historic entries above retain the old names deliberately — they record what was true when written. Any future offering that genuinely needs its own commercial name must re-check the accessible-name rule.

---

## [2026-09-11] — Broadsheet Adopted; Unlicensed Books Hidden From The Floor
**Type:** Decision
**Impact:** Medium

### Context
Four UI directions were built as complete token sets over identical console markup and reviewed side by side (`mocks/design-directions.html`). The user selected **Broadsheet** — the editorial/institutional direction. Separately, the user asked that books the lender has not licensed not appear on the main screen.

### Decision / Finding
**Visual system.** Newsreader (display), Libre Franklin (interface), JetBrains Mono (data). Navy `#1B3A5C` replaces brass as the accent; radius drops to 0. The `--brass` token was renamed `--accent` across 86 references rather than left holding a blue.

**Dark counterpart designed, not inverted.** Warm charcoal `#14130F` rather than the previous blue-black, because the light ground is warm paper and a cool dark would read as a different product.

**Entitlement display.** Unlicensed books are now absent from the product selector rather than shown locked. The full catalogue lives only on the Licensing screen.

### Rationale
**Why hide rather than lock.** The locked card was a vendor's instinct: an upsell aimed at a credit assessor who has no authority to buy anything. The origination floor should show an officer their own shop. The purchase decision happens on the Licensing screen, which is where the catalogue belongs. Two states remain distinct where it still matters — a licensed-but-unbuilt book is shown and disabled, because the lender paid for it and is owed the delivery status.

**Why the paper facsimiles keep fixed colours.** Document facsimiles are deliberately exempt from theming. A payslip is paper in both themes; theming it would make the evidence surface look like interface chrome, which is exactly the wrong signal on the screen where an assessor checks where a number came from.

### Implications
- Three brass-era hardcoded colours surfaced during the swap and would not have been caught by the test suite: the old dark ground used as a button label colour, and the amber provenance-highlight family. A token rename is only as clean as the audit for literals that bypassed the tokens.
- Provenance highlights could not simply take the accent colour. Navy at the amber's alpha would have obscured the document text beneath it; they use low-alpha navy tints with a strong navy edge instead, with document text measured at 11.26:1 under the strongest highlight.
- **The dark border had never met the 3:1 non-text floor.** It was 1.64:1 — the earlier contrast pass fixed light only, and the dark theme carried the defect silently. Now 3.28:1. There is still no automated guard on contrast; that remains the gap that lets this recur.
- The demo video still shows the previous brass theme and is deliberately not regenerated yet, at the user's instruction.

---

## [2026-09-27] - Identity, API Authentication and a System Log
**Type:** Scope Change
**Impact:** High

### Context
The platform had no notion of who was using it. Every screen was open to anyone who loaded the page, the delegated authority matrix (REQ-103) had nothing to enforce against, and external calls were depicted without the credentials a real integration cannot move without. The user asked for user authentication, API-level authentication visible in logs, a system log forwardable to Splunk, and separate agents per task with an orchestrator tying them together.

### Decision / Finding
**The specialist agents were already separate.** Credit Bureau, Document Intelligence, Income Verification, Banking & Expense and Fraud & Integrity have been distinct since v0.1. The genuine gap was that the orchestrator did the dispatching without appearing anywhere - twelve specialists and an invisible conductor. It is now a node whose activity is *derived* from the case's own plan rather than authored, because dispatch is what it does.

**Three access layers, kept apart:** authentication (IdP), entitlement (tenant licence intersected with officer role), authority (delegated limit + scopes).

**Aperture holds no passwords.** The credential is collected on the identity provider's screen; Aperture receives a signed assertion. Failed attempts and lockout are modelled because those are the events a SOC watches.

**No external call leaves without a credential**, cached to expiry and purged on sign-out. Acquisition and use are separate events.

**A system log separate from the case feed**, flat JSON with Splunk CIM names in HEC envelopes.

### Rationale
**Why the password sits on the IdP screen, not Aperture's.** It is the architectural claim made visible: swapping Ping for Entra ID changes nothing in the platform. Putting a password field on Aperture's own screen would have taught the buyer the opposite of the truth.

**Why the sign-in is not styled as a real vendor login.** A demo that looks like a live Ping or Okta page is a phishing pattern, and it misleads a technical buyer about what has been built. The screen names the protocol and states plainly that it authenticates against nothing. A labelled demonstration survives a security review; a convincing fake does not.

**Why AUDIT and SECURITY are separate levels.** `SECURITY` is the identity and credential path a SOC watches; `AUDIT` is the regulatory record a compliance officer watches. Different readers, usually different retention.

**Why `case_ref` is on every event.** It makes "show me everything that happened on this file" a single search, which is the question a regulator actually asks.

**Why denials are logged.** An access control that fails silently cannot be evidenced at audit.

### Implications
- Adding the orchestrator changed every roster count by one and moved six existing tests. REQ-064 (auto-decline consumes one agent) needed re-reading rather than re-writing: the orchestrator runs on a knockout because withholding dispatch is its decision. The requirement is about *specialist* cost, still exactly one.
- The harness now signs in before every suite. Suites that care about entitlement sign in as someone else explicitly.
- **Splunk is not stood up.** The format, envelope, config and a batched forwarder (`tools/splunk-forward.js`) exist. Splunk Free has no authentication, which rules it out for anything but synthetic data - noted in `docs/SPLUNK.md`.
- Still missing for production: hash chaining (specified in section 2, not built), a real forwarder, retention matched to the NCCP's seven years, and PII classification in the log.
- The demo video still shows the pre-authentication console and was deliberately not regenerated, at the user's instruction.

### Process note
Two self-inflicted bugs, same root cause: `$$` in a `String.replace` replacement collapses to a single `$`, which silently rewrote every `$$(...)` selector in an inserted block to `$(...)`. The repair then hit the same rule and looped forever. Use `split`/`join` for literal replacement, never `String.replace`, when the replacement text contains `$`.

---

## [2026-09-27] - API Documentation, and a Deliberate Retreat From Thirteen Microservices
**Type:** Decision
**Impact:** Medium

### Context
The user asked for full API documentation covering every stubbed and used API, based on a microservices architecture for agents.

### Decision / Finding
**One uniform agent service contract**, so that where an agent runs is a deployment decision rather than an architectural one. Every agent implements the same `/execute`, `/capabilities`, `/healthz`, `/readyz`.

**Six services, not thirteen.** Grouped along seams that genuinely differ: orchestrator, evidence (OCR-bound), verification (I/O-bound on providers), adjudication (adversarial input), decisioning (deterministic), narrative (latency-tolerant).

Two OpenAPI 3.1 specifications, both validating clean, plus a prose reference covering all eight upstream providers with request and response shapes.

### Rationale
**Why not thirteen microservices.** The user asked for microservices and the honest answer is "yes, by contract; no, by deployment". Thirteen deployed services share one case context (chatty), sit inside NREQ-001's five-minute budget (every hop costs), and would buy thirteen CI pipelines and on-call surfaces for a team that does not yet have one service running. The uniform contract means this is reversible for free: split any group later without a caller changing.

**Why `decisioning` is its own service regardless.** NREQ-009 says LLMs never compute the number that decides the loan. A service deployed without a model-gateway credential *cannot*, whatever anyone later writes in it. That converts a policy into a property.

**Why the port shapes carry a caveat.** The auth mechanisms are real and verifiable. The request/response bodies are modelled from published patterns — most of these APIs sit behind commercial agreements and their specs are not public. Presenting modelled shapes as verified would be the kind of detail a buyer's integration lead checks first.

**Why the docs are tested.** Documentation drifts silently and is usually discovered wrong by a customer. Suite 12 asserts ports, TTLs, agent roster, scopes and the deterministic flags against the running code. Verified by injecting a TTL change and watching it fail.

### Implications
- `build-site.js` now renders the browsable HTML from the specs, so the published docs cannot lag the source.
- If the platform is built, §9 gives the order that de-risks fastest: control plane and event bus, then one agent end to end against its simulator, then the plan compiler, then `serv` to prove the deterministic claim.
- Getting `execSync` to run the renderer took three attempts on Windows: `shell:true` does not quote arguments and the project path contains spaces; `.cmd` cannot be spawned without a shell. Relative paths for both arguments sidestep both.

---

## [2026-09-27] - External Assessment Remediated; Two More Sinks Found
**Type:** Bug
**Impact:** High

### Context
An external public-site-only assessment on 27 September 2026 reported three confirmed findings: F01 XSS via the applicant name, F02 an empty second factor accepted, F03 missing browser hardening headers. All three were real defects.

### Decision / Finding
All three closed, plus **two more of the same class found while fixing them** - the report predicted analogous renderers but could not reach them without a correction flow or `policy:write`:
- **A01** corrected field values reached the activity feed unescaped.
- **A02** rule id and expression were injected into HTML attributes, not just content.

Escaping is applied **at the point of render**, not at input. Encoding on the way in corrupts the stored value, survives only until a second entry path appears, and double-encodes on re-render. Only the render site knows the output context.

CSP enforces **hash-based `script-src` with no `unsafe-inline`**, which was only affordable because the console has zero inline `on*=` attributes - every handler is a JS property assignment.

### Rationale
**Why F01's severity needed restating.** Low is right for the demonstrator, where the attacker is the operator typing into their own form. The same path in the target architecture takes the applicant name from a broker aggregator feed and renders it in an authenticated assessor's session - attacker-controlled input, privileged victim. And once agents produce real output, model output through the same renderer is the LLM01 to XSS chain: a prompt injection in an uploaded payslip becomes script in the assessor's browser. The pattern had to be fixed, not the field.

**Why F02 was the worst of the three despite its Low rating.** The handler logged `mfa.verified status=success` without reading the inputs. A log that asserts a check which did not happen is worse than no log, because it is the artefact an auditor relies on. Fixing it does not create MFA - the code is a constant compared in the browser - it makes the simulation honest.

**Why `connect-src 'self'` stays closed.** Nothing calls out today. Introducing the OpenRouter/Hermes gateway must widen it deliberately; an exfiltration path should require a conscious edit rather than already being open.

### Implications
- **The regression suite had codified F02.** It clicked through MFA with empty boxes and asserted success, so fixing the code broke the test. A test suite that encodes a vulnerability actively defends it. Worth checking the rest of the suite for the same shape.
- A retest searching the DOM for the execution marker string will still find it, as escaped text inside the payload. The correct check is whether an `<img>` element exists and whether anything carries an `onerror` attribute.
- G01-G03 are unchanged. No frontend work closes them, and this remediation must not be presented as a production security pass.
- The Hermes and OpenRouter inference work was paused mid-investigation for this. `HERMES_HOME=V:\Hermes` is installed with a running gateway; `nvidia/nemotron-3-ultra-550b-a55b:free` confirmed available on OpenRouter at 1M context.

---
