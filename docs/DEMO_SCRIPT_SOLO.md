# Aperture — Product Demo Narration (single presenter)

**Format:** One narrator. A product walkthrough, not a conversation.
**Runtime:** ~9 minutes.
**Voice direction:** Even, unhurried, confident. This is someone who built the thing showing you around it — not a host performing enthusiasm. Let the specifics carry the interest. Where a sentence is short, it is short on purpose; do not smooth it out.

Section markers align to the presenter reel in `mocks/aperture-console.html`. Paragraph breaks are breathing points.

---

**[0:00]**

Here is what a credit assessor actually does on a Tuesday.

Twelve to twenty applications in the queue. Thirty to ninety minutes each. And the bulk of that time is not judgement — it is retyping. A payslip into a spreadsheet. A bank statement into another tab. A bureau file into a system that talks to neither.

The assessor is not assessing. They are doing data entry, and occasionally getting to use the expertise you hired them for.

That is the ceiling on your business. Not capital, not appetite. How many files one person can physically work in a day.

This is Aperture. It does the assembly, so the assessor does the deciding.

---

**[1:10]**

There is already a category of product that promises this — the decision engine. Feed it a clean, complete application and it will score it.

That is the last ten per cent of the work. Nobody built the other ninety: collecting the documents, reading them, checking them against the bureau and the bank, and working out why two sources disagree.

So the framing here is different. A loan file is not a form to be scored. It is an investigation. You gather evidence, verify it independently, resolve what contradicts, apply policy, and write down why.

Investigations decompose into specialists. Aperture is thirteen of them. Identity. Documents. Income. Banking. Credit bureau. Fraud. Collateral, for secured lending. Serviceability. Risk. And the one that writes the memo.

Each owns exactly one job. They run at the same time, not in a queue.

---

**[2:25]**

This is the floor.

Every application in flight, with an explicit status. New. Awaiting documents. Documents received. Processing. Ready for approval. And two that never reach a credit officer at all — but I will come back to those.

Only a file with a complete evidence bundle can be dispatched. The rest are chased, not queued, and the queue says which is which.

Watch what happens when one is picked up.

Four agents start at once. Identity, credit bureau, banking, and document collection — none of them depends on the others, so none of them waits. That parallelism is where most of the time saving comes from. A missing payslip does not stall the bureau pull.

Findings appear as they are produced. And every single one carries the evidence it came from. That is not a convention the agents follow. An agent physically cannot state a value without recording where it read it — the software rejects the finding.

Here, the bureau agent has found a fifteen thousand dollar loan the applicant did not declare.

---

**[4:00]**

Now the part that tends to land hardest with people who have done this job.

A customer sends one document. Fourteen pages. Inside it: two payslips, ninety days of bank statements, a driver licence, and a notice of assessment. All scanned into a single PDF, slightly crooked.

Aperture splits it. Finds the boundaries between documents, separates them, and accounts for every page.

Then it classifies each one and pulls the fields out.

Look at the confidence numbers, because there are two of them and the difference matters. The document is classified at ninety-eight per cent. But one field inside it — the leave balance — reads at sixty-one. A single blended score would have hidden that. Here it is flagged for a human to confirm.

And provenance is not a report generated afterwards. Click any extracted value and the exact region lights up on the source page. Click the region and the value selects.

Where did that number come from. Two seconds.

---

**[5:55]**

Twelve of the thirteen agents are trying to complete the picture. One is trying to break it.

The fraud agent runs last, deliberately, so it can cross-examine everything the others concluded. It is the only agent permitted to formally disagree with a peer.

When it does, the case stops. Nothing is averaged. If four agents are comfortable and one is not, the uncomfortable one is the signal — and consensus mechanisms are extremely good at burying exactly that.

On this file it has found a payslip whose font metrics change between pages, a year-to-date figure that does not add up, and a salary credit from an employer that is not the one on the payslip. Three independent signals.

So the case goes to fraud hold. Not decline — hold. It is a separate terminal state, and every decision control is disabled, because a credit officer should not be able to resolve a suspected fraud by approving the loan.

---

**[7:20]**

Now the part your risk committee will ask about.

The serviceability calculation is ordinary code. Versioned, testable, the same answer every time from the same inputs.

A model reads the payslip. A model explains why two income figures disagree. No model works out whether the loan services. That line is deliberate and it is architectural, not a policy someone promised to follow.

Which means when the regulator asks how this decision was reached, the arithmetic they are examining never touched a language model.

Every rule that was evaluated is shown — the ones that passed, the ones that failed, and the ones that passed narrowly. A rule that cleared by twelve dollars is precisely what an assessor needs to see, and most engines only surface the failures.

The policy pack is pinned to the case when it is created. A decision made in March is reproducible in September, against March's rules, from the same evidence.

---

**[8:45]**

Two more things, and then what this actually is.

First — corrections. An assessor spots a misread figure and fixes it. The original is not overwritten; it is kept and marked superseded. Then the system invalidates exactly the agents that depended on that value and re-runs them. Income, fraud, serviceability, risk, the memo.

The bureau pull and the identity check are left alone, because neither of them depended on that payslip. The recommendation moves. The arithmetic on screen always reconciles to the lines above it.

Second — your credit policy. Thirty-two rules, each with a plain-English description, the expression it evaluates and the regulation it comes from. Your credit manager can change one without waiting for a release. Upload the policy document you already have and it comes back with candidate rules, each pointing at the clause it read them from. Nothing goes live until it has been tested against files you have already decided.

Now the honest part.

What you have just watched is a working demonstration, backed by a hundred and twenty-nine automated tests. The queue, the agents, the document handling, the corrections, the rule library — all real, all tested.

What does not exist yet is the production platform. There is no server, no database, no live bureau connection, and no agent has yet read a real document with a real model. That is engineering we would rather do against your credit policy and your files than in a vacuum.

We would rather tell you that now than have your architect find it in week three.

---

**[11:45]**

So — what trying this actually looks like.

Three stages. Two weeks to evaluate the design and see what the system makes of your credit policy. Around ten weeks to build the working platform behind it and run it against your bureau feed. Then around twelve weeks where it runs quietly alongside your assessors on live files — they do not see its answers, and we compare.

You decide again at the end of each stage. You can stop after any of them.

And the measures are agreed up front. It agrees with your assessor nine times out of ten. Under ten minutes of assessor time per file. Under five minutes from application to ready-to-decide. Ninety-five per cent of the debts your customer forgot to mention.

If it does not hit those numbers on your files, do not buy it.

That is what stage three is for.
