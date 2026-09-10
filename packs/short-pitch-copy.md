# Aperture — short pitch deck copy

**12 slides. Every word below is final.** Build to this verbatim.

Audience: the person who owns the P&L at a small or mid-sized lender. Maybe 100–400 loans a month, a handful of assessors. Busy. Has been pitched to a lot. Wants to know what it is, whether it works, what it costs, and what the catch is.

Tone rules for anyone touching this: short sentences next to long ones. No triads. No "seamless", "transform", "empower", "unlock", "journey". No slide where every bullet is the same length. Speak to one person, not to "organisations". It is fine to be blunt.

---

## 1 — Title

**Aperture**

*Loan origination that does the paperwork*

Prepared for a small-to-mid-sized Australian lender · July 2026

**Notes:** Leave this up while people settle. Don't read it out.

---

## 2 — Your assessors aren't assessing

Twelve to twenty files a day. Thirty to ninety minutes each.

Most of that isn't judgement. It's copying a payslip into a spreadsheet, a bank statement into another tab, and a bureau file into a system that talks to neither.

**Stats:** `30–90 min` per file · `~$66` of assessor time at 45 minutes · `1 person` is your throughput ceiling

**Notes:** If they argue with the range, ask what their own number is. Most lenders don't measure it, and the conversation about why they don't is worth having.

---

## 3 — So we built something to do the assembly

Not a decision engine. Those score a file someone else has already put together, which is the last ten per cent of the work.

This does the other ninety. It collects the documents, reads them, checks them against the bureau and the bank, finds what doesn't add up, and hands your assessor a file that's ready to decide.

Thirteen agents, each with one job. They work at the same time, not in a queue.

**Notes:** If they've bought a decision engine before and been let down, this slide is why. Don't rush past it.

---

## 4 — The bit that usually convinces people

Your customer emails one fourteen-page PDF. Two payslips, ninety days of statements, a driver licence, a notice of assessment. All in the one file, scanned crooked.

It splits it. Works out what each document is. Pulls every field out with its own confidence score.

Every assessor you employ has done this by hand.

**Stats:** `1` file in · `5` documents out · `38` fields extracted

**Notes:** This is the demo moment. If the console is open, show it here and stop talking.

---

## 5 — It shows you where every number came from

Click a figure in the credit memo and the exact spot on the payslip lights up.

That isn't a feature we added at the end. An agent physically cannot state a number without recording where it read it. The software rejects it.

**Notes:** Compliance officers care about this more than anyone else in the room. If one's there, slow down.

---

## 6 — One of them argues with the others

Twelve agents are trying to complete the picture. The thirteenth is trying to break it.

It runs last, cross-examines what the others concluded, and it's the only one allowed to formally disagree. When it does, the file stops. Nobody averages the disagreement away.

A confident wrong answer is the expensive kind.

**Notes:** This is the answer to "how do I know it won't approve something bad and feel great about it".

---

## 7 — Nothing that matters is decided by a model

The serviceability calculation is ordinary code. Versioned, testable, same answer every time.

The AI reads the payslip and explains why two numbers disagree. It doesn't work out whether the loan services.

That's deliberate, and it's most of what your risk committee is going to ask about.

**Notes:** Don't rush this. It's the strongest thing about how it's built and it sounds boring, so it needs the airtime.

---

## 8 — Your credit policy, in your credit manager's hands

Thirty-two rules. Each has a plain-English description, the expression it evaluates, and the regulation or policy it came from.

Your credit manager can add one, change one or retire one without waiting for a release. Upload the policy document you already have and it comes back with candidate rules, each pointing at the clause it read them from.

Nothing goes live until it's been run against files you've already decided and you've seen what would have changed.

**Notes:** Ask when they last changed a lending rule and how long it took. The answer is usually "months", or "we didn't".

---

## 9 — What it costs you now

At forty-five minutes a file, an assessor costs you about **$66** in labour per application. That's before external data, and before the files you never wrote because the queue was full.

| Where the money is | A year, at 400 files a month |
|---|---|
| Same team, more volume | $234,000 |
| Audit files that write themselves | $12,000 |
| Faster approvals winning broker flow | We're not going to guess |

Payback lands around **25 months** on the first two alone.

There's a faster number if you credit the third. We can't verify it for you, so it isn't the one we'll put in front of your board.

**Notes:** If they ask for the aggressive number, give it — about ten months — and tell them why you led with the other one.

---

## 10 — What's actually built, and what isn't

**Working and tested.** The queue, the thirteen agents, document splitting, corrections, the rule library. 129 automated tests.

**Designed, not built.** Broker channel integration, contract and settlement handoff, approval authority limits.

**Not built at all — the production system.** There's no server, no database, no live bureau connection, and no agent has yet read a real document with a real model. What you'd be looking at is a working demonstration of the design.

We'd rather tell you now than have your architect find it in week three.

**Notes:** Don't skip this and don't apologise for it. Saying it plainly is what makes everything else believable.

---

## 11 — How you'd try it without betting anything

**Stage one — two weeks.** You look at the demonstration. We load your credit policy and show you what it makes of it.

**Stage two — about ten weeks.** We build the working system behind the design and run it against your bureau feed.

**Stage three — about twelve weeks.** It runs quietly alongside your assessors on real files. They don't see its answers. We compare.

You decide again at the end of each one.

**Notes:** The point is they can stop after any stage and have lost very little. Say that out loud.

---

## 12 — What good looks like

| What we'd measure | Where it needs to land |
|---|---|
| It agrees with your assessor | 9 times out of 10 |
| Time your assessor spends per file | Under 10 minutes |
| Application to ready-to-decide | Under 5 minutes |
| Debts the customer didn't mention | 95% of what the bureau can see |
| Files with a complete audit record | All of them |

If it doesn't hit those on your files, don't buy it. That's what stage three is for.

**Notes:** End here. No thank-you slide.
