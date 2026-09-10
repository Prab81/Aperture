'use strict';
/* 05 — Credit memo and the assessor decision.
   REQ-033 human decision recorded against identity · REQ-043 conflict register
   · REQ-064 auto-decline is reviewable but not re-decidable · REQ-065 fraud
   hold blocks every credit outcome.
   STORY-092 AC4 · STORY-093 AC1/AC3. */

const { suite, test, after, loadPage, runCase, eq, ok, gt, gte, includes } = require('./harness');

const NORMAL = 'AP-2026-04871';   // Okonkwo — approve with conditions, 1 conflict
const CLEAN = 'AP-2026-04903';    // Mitchell — approve, no conflicts
const FRAUD = 'AP-2026-04888';    // "Turner" — fraud hold
const AUTO = 'AP-2026-04941';     // Cole — auto-declined at intake
const HOME = 'AP-2026-05105';     // Castellano — residential mortgage

suite('05 · decision & memo', () => {
  let page;

  test('a completed case renders its memo with verdict, confidence and lede', async () => {
    page = await loadPage();
    page.evalIn('PROD="PL"; go("queue");');
    runCase(page, NORMAL);
    page.evalIn('openCase(' + JSON.stringify(NORMAL) + ',"dec")');

    const out = page.json('findCase(' + JSON.stringify(NORMAL) + ').out');
    eq(page.text('#cp-dec .verdictbox .vt'), out.v, 'the memo must render the recommendation verbatim');
    includes(page.text('#cp-dec .verdictbox .vs'), out.lede.slice(0, 60), 'the memo must render the lede');
    includes(page.text('#cp-dec .cnf .big'), String(out.conf), 'case confidence must be shown (REQ-044)');
    includes(page.$('#cp-dec').textContent, out.saved + ' min saved', 'assessor time saved must be attributed');
    includes(page.$('#cp-dec .verdictbox').textContent, 'not a decision',
      'the memo must state the recommendation is advisory, never the decision (REQ-033)');
  });

  test('an unprocessed case shows no recommendation at all', () => {
    page.evalIn('openCase("AP-2026-04934","dec")');   // Marinos, awaiting documents
    const text = page.$('#cp-dec').textContent;
    includes(text, 'No recommendation yet', 'a case that has not run must not present a verdict');
    includes(text, 'waiting on the applicant', 'and must say why');
    eq(page.$$('#cp-dec .dbtn').length, 0, 'no decision buttons before there is anything to decide');
  });

  test('the serviceability table renders every row of the deterministic calculation', () => {
    page.evalIn('openCase(' + JSON.stringify(NORMAL) + ',"dec")');
    const out = page.json('findCase(' + JSON.stringify(NORMAL) + ').out');
    const rows = page.$$('#cp-dec .sect table.d tr')
      .filter(tr => tr.children.length === 2)
      .map(tr => [tr.children[0].textContent, tr.children[1].textContent]);

    for (const [label, value] of out.serv) {
      const found = rows.find(r => r[0] === label);
      ok(found, 'serviceability row "' + label + '" is missing from the memo');
      eq(found[1], value, 'serviceability row "' + label + '" rendered the wrong figure');
    }
    includes(page.$('#cp-dec').textContent, 'deterministic, no model inference',
      'the memo must declare that serviceability is computed, not inferred');
  });

  test('the policy evaluation table maps every rule result to its own pill', () => {
    const out = page.json('findCase(' + JSON.stringify(NORMAL) + ').out');
    const rendered = page.$$('#cp-dec table.d tr')
      .filter(tr => tr.querySelector('.pill'))
      .map(tr => ({
        id: tr.children[0].textContent,
        observed: tr.children[2].textContent,
        result: tr.querySelector('.pill').textContent,
        cls: Array.from(tr.querySelector('.pill').classList).find(c => c.startsWith('p-')),
        cite: tr.children[4].textContent
      }));

    eq(rendered.length, out.rules.length, 'every rule in the pack evaluation must be listed');
    const expect = { ok: ['pass', 'p-ok'], near: ['near-miss', 'p-near'], bad: ['fail', 'p-bad'] };
    for (const [id, , observed, result, cite] of out.rules) {
      const row = rendered.find(r => r.id === id);
      ok(row, 'rule ' + id + ' missing from the evaluation table');
      eq(row.observed, observed, 'rule ' + id + ' rendered the wrong observed value');
      eq(row.result, expect[result][0], 'rule ' + id + ' (' + result + ') rendered the wrong outcome word');
      eq(row.cls, expect[result][1], 'rule ' + id + ' rendered the wrong outcome pill');
      eq(row.cite, cite, 'rule ' + id + ' must carry its regulatory or policy citation');
    }
    gt(out.rules.filter(r => r[4].includes('NCCP')).length, 0, 'serviceability rules must cite the NCCP');
  });

  test('the conflict register renders every conflict with its severity and resolution (REQ-043)', () => {
    const out = page.json('findCase(' + JSON.stringify(NORMAL) + ').out');
    gt(out.cflicts.length, 0, 'fixture must have conflicts');

    includes(page.$('#cp-dec').textContent, 'Conflict register — ' + out.cflicts.length + ' raised',
      'the register must state how many disagreements were raised');
    const blocks = page.$$('#cp-dec .conflict');
    eq(blocks.length, out.cflicts.length, 'one block per conflict');
    for (let i = 0; i < out.cflicts.length; i++) {
      const [title, detail, severity, resolution] = out.cflicts[i];
      includes(blocks[i].textContent, title, 'conflict ' + i + ' title');
      includes(blocks[i].textContent, detail.slice(0, 50), 'conflict ' + i + ' must carry its full narrative');
      eq(blocks[i].querySelector('.pill').textContent, severity, 'conflict ' + i + ' severity');
      includes(blocks[i].textContent, 'Resolution — ' + resolution, 'conflict ' + i + ' resolution status');
    }
  });

  test('a case with no conflicts says so explicitly rather than hiding the section', () => {
    runCase(page, CLEAN);
    page.evalIn('openCase(' + JSON.stringify(CLEAN) + ',"dec")');
    eq(page.json('findCase(' + JSON.stringify(CLEAN) + ').out.cflicts').length, 0, 'fixture check');
    eq(page.$$('#cp-dec .conflict').length, 0, 'no conflict blocks for a clean case');
    includes(page.$('#cp-dec').textContent, 'No material disagreements',
      'reporting a null result explicitly is the point — the section must not silently vanish');
  });

  test('the fraud-hold case disables every decision button (REQ-065 / STORY-093 AC1)', () => {
    runCase(page, FRAUD);
    eq(page.evalIn('findCase(' + JSON.stringify(FRAUD) + ').st'), 'FRAUD', 'the case must route to fraud hold');
    page.evalIn('openCase(' + JSON.stringify(FRAUD) + ',"dec")');

    const buttons = page.$$('#cp-dec .dbtn');
    eq(buttons.length, 4, 'the four credit outcomes must still be shown, so the block is visible');
    eq(buttons.filter(b => b.disabled).length, 4,
      'a fraud hold must block approve, approve-with-conditions, refer and decline — ' +
      'a credit officer cannot resolve a suspected fraud by approving the loan');
    includes(page.$('#cp-dec .blocked').textContent, 'fraud hold', 'the block must be explained');
    includes(page.$('#cp-dec .blocked').textContent, 'financial-crime authority',
      'STORY-093 AC3: clearing the hold requires financial-crime authority');
    const paneLabels = page.$$('#cp-dec .pane-hd .lbl').map(e => e.textContent.trim());
    includes(paneLabels, 'Decision blocked', 'the decision pane must be titled as blocked, not as a normal decision pane');
    ok(!paneLabels.includes('Assessor decision'), 'a held case must not present a normal assessor decision pane');
  });

  test('clicking a disabled decision button changes nothing', () => {
    const before = page.evalIn('findCase(' + JSON.stringify(FRAUD) + ').st');
    for (const b of page.$$('#cp-dec .dbtn')) page.click(b);
    eq(page.evalIn('findCase(' + JSON.stringify(FRAUD) + ').st'), before,
      'a disabled control must not be able to move a held case to a credit outcome');
  });

  test('the auto-declined case is reviewable but not re-decidable (REQ-064 / STORY-092 AC4)', () => {
    runCase(page, AUTO);
    eq(page.evalIn('findCase(' + JSON.stringify(AUTO) + ').st'), 'AUTO', 'fixture check');
    page.evalIn('openCase(' + JSON.stringify(AUTO) + ',"dec")');

    eq(page.$$('#cp-dec .dbtn').filter(b => b.disabled).length, 4, 'all four outcomes must be locked');
    includes(page.$('#cp-dec .blocked').textContent, 'auto-declined at intake', 'the block must state why');
    includes(page.text('#decnote'), 'not re-decidable here', 'and that this queue cannot resolve it');
    // but the full audit record is still present
    includes(page.$('#cp-dec').textContent, 'Knockouts', 'the knockouts must be listed for review');
    const out = page.json('findCase(' + JSON.stringify(AUTO) + ').out');
    for (const w of out.weak) includes(page.$('#cp-dec').textContent, w.slice(0, 40), 'each knockout must be readable');
  });

  test('a normal completed case enables all four decision buttons', () => {
    page.evalIn('openCase(' + JSON.stringify(NORMAL) + ',"dec")');
    const buttons = page.$$('#cp-dec .dbtn');
    eq(buttons.length, 4, 'four credit outcomes');
    eq(buttons.filter(b => b.disabled).length, 0, 'a decision-ready case must be decidable');
    eq(buttons.map(b => b.dataset.dec),
      ['Approved', 'Approved with conditions', 'Referred', 'Declined'],
      'the outcome set must match REQ-033');
    eq(page.$$('#cp-dec .blocked').length, 0, 'nothing should be blocked on a normal case');
    includes(page.text('#decnote'), 'advisory', 'the note must restate that the AI recommendation is advisory');
  });

  test('recording a decision changes case status and writes the attribution (REQ-033)', () => {
    page.evalIn('openCase(' + JSON.stringify(NORMAL) + ',"dec")');
    const approve = page.$$('#cp-dec .dbtn').find(b => b.dataset.dec === 'Approved with conditions');
    page.click(approve);

    eq(page.evalIn('findCase(' + JSON.stringify(NORMAL) + ').st'), 'APPROVED',
      'recording an approval must move the case to APPROVED');
    const note = page.text('#decnote');
    includes(note, 'Approved with conditions', 'the note must record which outcome was chosen');
    includes(note, 'P. Kaur', 'the decision must be recorded against the assessor\'s identity');
    includes(note, 'Senior Credit Assessor', 'including their role');
    includes(note, 'human.decision_made', 'and appended to the case log as an event');
    includes(note, 'agreement-with-AI', 'REQ-033: agreement or disagreement with the AI must be captured separately');
    includes(page.text('#c-st'), 'Approved', 'the case header must reflect the recorded decision');
  });

  test('the decision propagates to the queue without a manual refresh', () => {
    page.evalIn('open=null; go("queue"); filter="ALL"; renderQueue();');
    const row = page.$$('#qbody tr.qrow').find(tr => (tr.querySelector('.ref') || {}).textContent === NORMAL);
    ok(row, 'the decided case must still be listed');
    includes(row.querySelector('.st').textContent, 'Approved', 'the queue must show the recorded outcome');
    eq(row.querySelector('.st').classList.contains('s-done'), true, 'and pill it as a decided case');
    eq(Number(page.text('#q-done')) > 0, true, 'the decided-today vital must count it');
  });

  /* KNOWN DEFECT — see tests/README.md.
     The status model (ST) declares the action each lifecycle state offers, and
     renderQueue() re-implements that mapping in a parallel switch. The two
     disagree for APPROVED and DECLINED: ST declares 'Open', renderQueue falls
     through to a disabled '—'. The effect is that once an assessor records a
     decision, the case can no longer be opened from the queue to review the
     written assessment it was decided on. */
  test('the queue action offered for each status matches the status model', () => {
    const ST = page.json('ST');
    const ref = NORMAL;
    const original = page.evalIn('findCase(' + JSON.stringify(ref) + ').st');
    const wrong = [];

    for (const key of Object.keys(ST)) {
      page.evalIn('findCase(' + JSON.stringify(ref) + ').st=' + JSON.stringify(key) + '; filter="ALL"; renderQueue();');
      const row = page.$$('#qbody tr.qrow').find(tr => (tr.querySelector('.ref') || {}).textContent === ref);
      const btn = row.querySelector('.act');
      const rendered = btn.disabled ? null : btn.textContent.trim();
      const declared = ST[key].act;
      if (rendered !== declared) {
        wrong.push(key + ': ST declares ' + JSON.stringify(declared) + ' but the queue renders ' +
          JSON.stringify(rendered) + (btn.disabled ? ' (disabled)' : ''));
      }
    }
    page.evalIn('findCase(' + JSON.stringify(ref) + ').st=' + JSON.stringify(original) + '; renderQueue();');
    eq(wrong, [], 'the queue action switch has drifted from the status model it is supposed to implement');
  });

  test('declining is recorded distinctly from approving', () => {
    runCase(page, 'AP-2026-04920');           // Baker — DECLINE recommendation
    page.evalIn('openCase("AP-2026-04920","dec")');
    page.click(page.$$('#cp-dec .dbtn').find(b => b.dataset.dec === 'Declined'));
    eq(page.evalIn('findCase("AP-2026-04920").st'), 'DECLINED', 'declining must move the case to DECLINED');
    includes(page.text('#decnote'), 'Declined', 'and record the outcome word');
    // referring is not a terminal credit outcome and must not mark the case decided
    runCase(page, 'AP-2026-04925');
    page.evalIn('openCase("AP-2026-04925","dec")');
    page.click(page.$$('#cp-dec .dbtn').find(b => b.dataset.dec === 'Referred'));
    eq(page.evalIn('findCase("AP-2026-04925").st'), 'APPROVAL',
      'a referral leaves the case awaiting a decision rather than closing it');
  });

  test('the provenance panel reports how many agents actually ran', () => {
    page.evalIn('openCase(' + JSON.stringify(CLEAN) + ',"dec")');
    const expected = page.json('({ran: RT[' + JSON.stringify(CLEAN) + '].V.ag, total: roster("PL").length + 1})');
    includes(page.$('#cp-dec').textContent, expected.ran + ' of ' + expected.total,
      'the memo must state how much of the roster ran on this case');
    // The inference default is now a frontier Claude model, so "no data egress" is
    // no longer the claim. What must hold is the pair that survives scrutiny:
    // PII is redacted at the gateway, and no model computes the deciding number.
    includes(page.$('#cp-dec').textContent, 'redacted at the gateway',
      'the memo must state how PII is handled before a prompt leaves the gateway');
    includes(page.$('#cp-dec').textContent, 'deterministic, no model inference',
      'and that the serviceability arithmetic is computed without a model');
  });

  /* KNOWN DEFECT — see tests/README.md.
     renderDecision() hardcodes 'au_unsecured_pl@2.3.0' and
     'unsecured_personal_loan@1.0.0' into the policy-evaluation heading and the
     provenance table for every case, regardless of product. The case header
     (#planlbl) correctly shows the product's own pinned pack, so a secured
     case contradicts itself on the same screen. Reproducibility (STORY-099
     AC7 / REQ-081) depends on the memo naming the pack the case was actually
     assessed under. */
  test('the memo names the policy pack the case was actually assessed under', () => {
    for (const ref of [HOME, 'AP-2026-05012']) {
      runCase(page, ref);
      const meta = page.json('(function(){var c=findCase(' + JSON.stringify(ref) + ');' +
        'return {pr:c.pr, pack:PRODUCTS[c.pr].pack, plan:PRODUCTS[c.pr].plan};})()');
      page.evalIn('PROD="' + meta.pr + '"; openCase(' + JSON.stringify(ref) + ',"dec")');

      includes(page.text('#planlbl'), meta.pack, 'sanity: the case header names the right pack');
      const memo = page.$('#cp-dec').textContent;
      includes(memo, meta.pack,
        ref + ' is a ' + meta.pr + ' case assessed under ' + meta.pack +
        ', but its memo cites a different policy pack — the written assessment would be unreproducible');
      includes(memo, meta.plan,
        ref + ' provenance must name the plan the case actually ran (' + meta.plan + ')');
    }
  });

  test('no errors were produced by any decision interaction', () => {
    const problems = page.errors.map(e => e.type + ': ' + e.message);
    eq(problems.length, 0, 'decision interactions produced errors:\n         ' + problems.join('\n         '));
  });

  after(() => page && page.close());
});
