# Aperture — Audio Overview Script

**Format:** Two-host "Deep Dive" style audio overview.
**Intended runtime:** ~12 minutes (target 1,700–2,000 words spoken).
**Tone:** Conversational, fast, genuinely curious — not a pitch read aloud. Host A (Mara) asks the questions a sceptical ops lead or credit risk manager would actually ask. Host B (Theo) knows the build cold and answers precisely, occasionally dry. Neither is a cheerleader — enthusiasm comes from specificity and pace, not adjectives.
**Pacing note for the reader:** Contractions throughout. Let sentences run short-short-long. Interruptions are written in — take them at pace, don't smooth them out. Timestamps are approximate section markers, not a metronome.

Source of truth for every claim below: `docs/BUILD_LOG.md`, `docs/PRD.md`, `docs/CONTEXT.md`.

---

**[0:00]**

**MARA:** Okay, so — Tuesday morning, you're a credit assessor at a tier three lender. Twelve applications in the queue before lunch.

**THEO:** Twelve to twenty. Typically.

**MARA:** Each one's meant to take, what, half an hour?

**THEO:** Thirty to ninety minutes — and the embarrassing part isn't the judgment calls, it's that most of that time is retyping. Payslip into a spreadsheet. Bank statement into another tab. Bureau file into a system that doesn't talk to either.

**MARA:** So the assessor's not really assessing.

**THEO:** A well-paid data entry clerk who occasionally gets to use their judgment. That's what Aperture's built to fix — not "score it faster," stop making a human do the assembly work at all.

**MARA:** There's already a category that does "score it faster" — decision engines.

**THEO:** Fine at the last ten percent. Feed them a clean package, they'll score it. Nobody's built the other ninety — pulling the package together, chasing what's missing, working out why two sources disagree. Still a person with twelve tabs open.

---

**[1:10]**

**MARA:** So what is Aperture, structurally? Because "AI does the paperwork" is what everyone says.

**THEO:** Here's the framing that matters: a loan file isn't a form to be scored, it's an investigation. Gather evidence, verify it independently, resolve what contradicts, apply policy, write down why. That's not one task — it's six or seven distinct jobs.

**MARA:** And your answer to "six or seven jobs" is—

**THEO:** Six or seven distinct specialists. Thirteen agents altogether — identity, documents, income, banking, credit bureau, fraud, collateral for secured lending, serviceability, risk, the memo writer. Each owns exactly one job and nothing else.

**MARA:** Thirteen agents sounds like thirteen ways for something to go wrong.

**THEO:** Thirteen ways for something to be checkable, instead of one black box you either trust or you don't.

**MARA:** Show me, don't tell me.

---

**[2:25]**

**THEO:** You don't open Aperture onto one case — you open it onto the queue. Wasn't the first design, actually. Version one had a dropdown: pick a case, hit run.

**MARA:** What's wrong with that?

**THEO:** It's a replay — what already happened, dressed up as what's happening. Nobody on a lending floor works that way, they work a list, and the list keeps moving. So: work queue, every application in flight, arrivals showing up live, nine status states from "just landed" through to approved or declined.

**MARA:** And you pick one up.

**THEO:** Or three — it dispatches in parallel, that's the point. Click into a case, you get the graph. First wave, four agents at once: identity, credit bureau, document collection, banking. None depend on each other, so there's no reason to queue them.

**MARA:** Hang on — that's the whole pitch in one screen. Four things lighting up instead of four things queued.

**THEO:** That's why the graph exists. You can say "parallel processing" in a deck all day. Watching four nodes go live at the same instant is the only version anyone actually believes.

**MARA:** And the target's under five minutes to a decision-ready memo.

**THEO:** Under five minutes processing, under six minutes of the assessor's own time on it — read it, interrogate the evidence, decide. That second number's what actually moves the headcount math.

---

**[4:00]**

**MARA:** Give me the moment that sells this to someone who's actually done the job.

**THEO:** The document moment. A customer sends one scan — fourteen pages, say — because that's what people actually submit, whatever their phone's scanner app produced. Inside it: two payslips, a bank statement, a driver's licence, a Notice of Assessment from the ATO.

**MARA:** One file, five documents.

**THEO:** No markers between them. The system finds the boundaries, splits it into five, classifies each fragment on its own — and every classification carries its own confidence, separate from every extracted field's confidence.

**MARA:** Isn't "we're 99% sure it's a payslip" good enough?

**THEO:** Not if one field inside it — say the year-to-date gross — extracts at sixty-one percent because that corner's blurred. Blend the scores and you hide the exact number that could flip the decision. Keep them separate and the weak field gets flagged even though the document was an easy call.

**MARA:** And you can see where it actually came from.

**THEO:** Click the field, it highlights the region it was read from. Not "trust us" — here's the box, here's the number inside it. Every assessor who's squinted at a phone photo hunting someone's net pay has done this by hand. Watching a machine do it in one motion is when people go quiet.

**MARA:** That's built, not a slide?

**THEO:** Built — real upload, real region marking. Worth being honest: there's no OCR wired in yet for a genuinely uploaded scan, so a real file you drop in doesn't auto-extract today. The system says so outright rather than faking a result. What you're watching split and score itself runs on the synthesised document set.

---

**[5:55]**

**MARA:** You mentioned fraud in the roster. What's different about that one?

**THEO:** Every other agent's trying to complete a picture. The fraud agent's trying to break it. It runs after the others because its job is cross-examining what they've already concluded — does this income match that bank statement, does this identity check line up with that address history.

**MARA:** And if it doesn't like what it sees?

**THEO:** It dissents. That's the mechanism — the one agent with standing to formally disagree with a peer's finding. The disagreement doesn't get averaged into a blended score, it goes into a conflict register, and it blocks the case from being called decision-ready until a human looks at it.

**MARA:** Why not just average it? Four agents happy, one unhappy — isn't that a mild concern, not a stop-the-line?

**THEO:** Because the unhappy one is the interesting signal, not the noise. Average four comfortable conclusions against one uncomfortable one and you get a moderately confident wrong answer — and that's the most expensive thing that can happen in credit. Worse than an obvious decline.

**MARA:** So disagreement's a feature, not a bug you're designing out.

**THEO:** Explicitly. The fraud agent's even told, in effect, that finding nothing is a perfectly fine outcome — because an agent rewarded for finding problems will invent them.

---

**[7:20]**

**MARA:** Talk to the compliance officer in the room. NCCP sections 128 to 131 — reasonable inquiries, reasonable steps to verify. Is this a nicer UI on the same manual process, or does it actually help there?

**THEO:** Two structural things. First — every finding any agent produces has to carry a citation to a source artefact, or it doesn't exist. Not a prompt asking nicely — enforced at the point the agent tries to return a result. No evidence, it can't be written down.

**MARA:** So an agent can't just assert something.

**THEO:** Can't assert a number without pointing at where it came from — a bureau field, a payslip line, a bank transaction. That's what makes the evidence ledger real instead of decorative. Second — the credit memo cites evidence throughout, so what you hand an assessor already reads like the written assessment NCCP section 132 expects them to produce on request, not something built separately afterwards.

**MARA:** And the serviceability numbers — the surplus ratio, all of it — is that the model too?

**THEO:** No, and this is the line the whole architecture's built around. The models read, reconcile, explain. They don't compute the figure that decides the loan. Net surplus ratio, uncommitted income, debt-to-income — deterministic code, versioned alongside the policy pack it ran under. Thirty-two rules, six categories, every evaluation recorded — pass, fail, or near-miss, not just the failures.

**MARA:** Why near-misses?

**THEO:** Because a rule that passed by twelve dollars is exactly what an assessor needs to see, and a pass/fail system hides it.

---

**[8:45]**

**MARA:** I want to push on something, because this is the bit that decides whether a risk committee signs off. Where's this thing actually running? "AI does my credit assessments" is the exact phrase that stalls a security review for six months.

**THEO:** Fair. Default provider's a frontier Claude model, called from inside your own environment — CLI or API, not a black-box SaaS hop. Deliberate, not a compromise: for the fraud agent cross-examining everyone else, a memo synthesised out of six conflicting reads, reasoning quality is the actual product. An open-weights model isn't in the same league there.

**MARA:** So the applicant's payslip is leaving the building.

**THEO:** Anything bound for a non-local provider passes through a redaction gateway first — PII stripped before it goes anywhere, one choke point rather than something every agent has to remember individually. Data residency's configurable to Australia, and if a buyer's posture won't wear an external call at all, local-only inference is a supported deployment — the gateway's pluggable across Claude, any OpenAI-compatible endpoint, a local model, or a scripted deterministic one. Portability's the real story, not "everything stays on a laptop."

**MARA:** And none of that touches the number that decides the loan.

**THEO:** Correct. Wherever the model's running, it never computes the serviceability arithmetic — still deterministic code, still the real answer to model risk. Hosting is a reasoning-and-data-handling question; the arithmetic doesn't move regardless of which model you point at it.

**MARA:** Okay — so what happens when it's just wrong?

**THEO:** Two kinds. First — the AI's read of the evidence is wrong, or a figure needs correcting. A correction never overwrites, it appends a new fact and re-derives forward. Real example in the build log: an assessor corrects one payslip figure, the system re-runs everything downstream of it — income, fraud, serviceability, risk, the memo — but leaves the bureau pull and identity check alone, because neither depended on that payslip.

**MARA:** That's the well-behaved kind. What about the platform itself being broken?

**THEO:** That's happened, honestly. A hundred and twenty-nine automated tests, written against the spec rather than to flatter the demo, found seven genuine defects. One was bad — a hard policy knockout that should auto-decline immediately was reaching the approval screen with all four decision buttons live. A flag just wasn't set.

**MARA:** That's alarming to admit to on a call with a lending exec.

**THEO:** More alarming to discover after a lender's live on it. The tests catch exactly the failure that matters — the AI getting more authority than it's supposed to have.

**MARA:** So who actually pulls the trigger, today, on a real file?

**THEO:** A human. Every time, no exception — the design, not a limitation waiting on a feature. The AI takes the file to the decision point with a recommendation and a full rationale; an accountable person approves, declines, or refers. There's a rollout model for extending the system's own authority later — shadow, then assist, then supervised auto within tight bounds, then autonomous within bounds — but I'll be straight: that ladder is specified, it is not built. Nobody sane switches AI decisioning on cold.

**MARA:** I appreciate you not just saying "don't worry about it."

**THEO:** "Don't worry about it" is how you lose a risk committee.

---

**[11:45]**

**MARA:** So — pilot. What does that actually look like for someone running origination at a twenty-assessor shop?

**THEO:** You'd start where the product already is: personal loans live, vehicle and asset finance live, home loans live — same engine, the roster just gains a collateral agent for secured products. Business lending's on the roadmap, shown disabled rather than pretended into existence. You run it in shadow first — it watches real files, produces its own recommendation, nobody sees it, you check afterwards how often it would've agreed with your assessors.

**MARA:** No risk, in other words. It's not deciding anything.

**THEO:** None — not even visible to whoever's making the actual call. Once the agreement rate earns trust, you move to assist — same case, the assessor sees the recommendation before they decide. That's the pitch, really: watch the queue, watch four agents light up at once, watch it split someone's messy scan and show you the exact pixel a number came from — then decide, on your own terms, how much of the next step you're ready to hand over.

**MARA:** Thirteen agents, thirty-two rules, one human at the end of every single file.

**THEO:** That's the whole thing.
