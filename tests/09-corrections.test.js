'use strict';
/**
 * 09 · Correction & re-derivation
 *
 * Covers the correction surfaces and the re-derivation contract:
 *   REQ-032  assessor may intervene mid-flight
 *   REQ-074  per-entity confidence, correctable
 *   REQ-092 (STORY-092 AC6)  a disputed bureau entry must not drive an auto-decline
 *   STORY-013 AC5   screening escalation triggers ECDD
 *   STORY-061 AC3   policy override requires a recorded justification
 *   STORY-095 AC5   split/classification corrections are retained
 *   STORY-096 AC4   original value, correction and actor all retained
 *
 * The load-bearing assertion in this suite is that a correction *re-derives*
 * rather than annotates: the memo's own arithmetic has to move, and the agents
 * downstream of the corrected one have to be invalidated and re-run.
 */
const { suite, test, after, loadPage, eq, ok, gt, gte, includes } = require('./harness');

suite('09 · correction & re-derivation', () => {
  let page;

  const runCase = ref => page.evalIn(
    "(function(){var c=findCase('" + ref + "'),x=rt(c);" +
    "for(var i=0;i<x.tl.length;i++){x.clk=x.tl[i][0];apply(c,x,x.tl[i]);x.idx=i+1;}" +
    "x.fin=true;x.live=false;})()");
  const drain = ref => page.evalIn(
    "(function(){var c=findCase('" + ref + "'),x=RT[c.ref];" +
    "for(var i=x.idx;i<x.tl.length;i++){x.clk=x.tl[i][0];apply(c,x,x.tl[i]);x.idx=i+1;}" +
    "x.fin=true;x.live=false;})()");
  const val = expr => page.evalIn(expr);

  after(() => page && page.close());

  test('a completed case exposes correction controls on every un-actioned entity', async () => {
    page = await loadPage();
    runCase('AP-2026-04871');
    page.evalIn("openCase('AP-2026-04871','docs')");
    const entities = page.$$('#cp-docs .ent').length;
    const controls = page.$$('#cp-docs .ectl').length;
    gt(entities, 5, 'the document must expose a real entity set');
    eq(controls, entities, 'every entity must offer confirm / correct / reject');
    const btns = page.$$('#cp-docs .ectl .ebtn').length;
    eq(btns, entities * 3, 'each entity offers exactly three actions');
  });

  test('confirming an entity raises its confidence and records the actor, without re-running anything', () => {
    const staleBefore = val("Object.values(RT['AP-2026-04871'].ag).filter(a=>a.stale).length");
    page.evalIn("confirmEntity(findCase('AP-2026-04871'),0,12)");
    eq(val("BUNDLES.B1.split[0].ent[12].confirmed"), 1, 'the entity must be marked confirmed');
    eq(val("BUNDLES.B1.split[0].ent[12].c"), 1, 'confirmation lifts confidence to certainty');
    const rec = val("findCase('AP-2026-04871').corrections.filter(x=>x.kind==='confirm').length");
    eq(rec, 1, 'the confirmation must be recorded');
    eq(val("findCase('AP-2026-04871').corrections.slice(-1)[0].by"), 'P. Kaur', 'attributed to the actor');
    eq(val("Object.values(RT['AP-2026-04871'].ag).filter(a=>a.stale).length"), staleBefore,
      'confirming an already-correct value must not invalidate anything');
    eq(val("findCase('AP-2026-04871').st"), 'APPROVAL', 'and must not move the case out of the queue');
  });

  test('correcting an income entity re-derives the memo arithmetic (Q3-B, not annotation)', () => {
    const nsrBefore = +val("findCase('AP-2026-04871').out.ratios[0][1]");
    const incBefore = val("findCase('AP-2026-04871').out.serv[0][1]");
    gte(nsrBefore, 1.10, 'precondition: the case services before correction');

    // Gross YTD $68,412.00 → $61,200.00 is a 10.5% reduction in verified income.
    page.evalIn("correctEntity(findCase('AP-2026-04871'),0,9,'$61,200.00')");

    const incAfter = val("findCase('AP-2026-04871').out.serv[0][1]");
    const nsrAfter = +val("findCase('AP-2026-04871').out.ratios[0][1]");
    ok(incAfter !== incBefore, 'assessable income must move — a correction that changes nothing is annotation');
    ok(nsrAfter < nsrBefore, 'NSR must fall when verified income falls');

    // Recompute NSR independently from the memo's own rows.
    const rows = JSON.parse(val("JSON.stringify(findCase('AP-2026-04871').out.serv)"));
    const n = v => { const x = +String(v).replace(/[^\d.]/g, ''); return isFinite(x) ? x : 0; };
    let inc = 0, exp = 0, com = 0, rep = 0;
    rows.forEach(r => {
      const L = String(r[0]).toLowerCase();
      if (L.indexOf('assessable income') >= 0) inc = n(r[1]);
      else if (L.indexOf('expense') >= 0) exp = n(r[1]);
      else if (L.indexOf('commitment') >= 0 || L.indexOf('notional') >= 0) com += n(r[1]);
      else if (L.indexOf('repayment') >= 0) rep = n(r[1]);
    });
    const expected = inc / (exp + com + rep);
    ok(Math.abs(expected - nsrAfter) < 0.02,
      'the displayed NSR must equal income ÷ (expenses + commitments + repayment) recomputed independently — ' +
      'got ' + nsrAfter + ', recomputed ' + expected.toFixed(2));

    const srv = JSON.parse(val("JSON.stringify(findCase('AP-2026-04871').out.rules.find(r=>r[0]==='SRV-001'))"));
    eq(srv[2], nsrAfter.toFixed(2), 'rule SRV-001 must be evaluated against the corrected figure');
    eq(srv[3], nsrAfter >= 1.10 ? 'ok' : 'bad', 'and its result must follow the corrected figure');
  });

  test('the original value survives the correction (STORY-096 AC4)', () => {
    eq(val("BUNDLES.B1.split[0].ent[9].corrected"), '$68,412.00',
      'the superseded value must be retained, not overwritten');
    eq(val("BUNDLES.B1.split[0].ent[9].v"), '$61,200.00', 'and the current value must be the correction');
    const c = JSON.parse(val("JSON.stringify(findCase('AP-2026-04871').corrections.slice(-1)[0])"));
    eq(c.from, '$68,412.00', 'the correction record keeps the original');
    eq(c.to, '$61,200.00', 'and the replacement');
    eq(c.by, 'P. Kaur', 'and the actor');
    ok(c.at, 'and the time');
  });

  test('a correction invalidates exactly the dependency closure of the corrected agent', () => {
    const stale = val("Object.entries(RT['AP-2026-04871'].ag).filter(e=>e[1].stale).map(e=>e[0]).sort().join(',')");
    eq(stale, 'fraud,income,memo,risk,serv',
      'every agent downstream of Document Intelligence must be invalidated, and nothing upstream');
    eq(val("RT['AP-2026-04871'].ag.bureau.stale"), undefined, 'the bureau pull must not be discarded');
    eq(val("RT['AP-2026-04871'].ag.ident.stale"), undefined, 'nor identity verification');
    eq(val("findCase('AP-2026-04871').st"), 'PROCESSING', 'the case must return to processing');
    eq(val("RT['AP-2026-04871'].live"), true, 'and the re-run must actually be scheduled');
    gt(val("RT['AP-2026-04871'].tl.length"), 10, 'with a real timeline to replay');
  });

  test('the supersession is written to the event stream, not silently applied', () => {
    const feed = val("JSON.stringify(RT['AP-2026-04871'].feed.map(f=>f.x+'|'+(f.sr||'')))");
    includes(feed, 'human.correction_recorded', 'the correction must be an event');
    includes(feed, 'superseded', 'and must be recorded as a supersession');
    includes(feed, 'agent.invalidated', 'the invalidation must be an event too');
  });

  test('re-derivation completes and the agent tally stays within the roster', () => {
    drain('AP-2026-04871');
    eq(val("findCase('AP-2026-04871').st"), 'APPROVAL', 'the case must return to the decision queue');
    const done = val("RT['AP-2026-04871'].V.ag");
    const cap = val("roster('PL').length+1");
    ok(done <= cap, 'agents-complete (' + done + ') must not exceed the roster (' + cap + ')');
    eq(val("Object.values(RT['AP-2026-04871'].ag).filter(a=>a.s==='done').length>=5"), true,
      're-run agents must reach a completed state again');
  });

  test('rejecting an entity re-derives without it', () => {
    runCase('AP-2026-04920');
    const before = val("findCase('AP-2026-04920').out.conf");
    page.evalIn("openCase('AP-2026-04920','docs');rejectEntity(findCase('AP-2026-04920'),0,1)");
    eq(val("BUNDLES.B6.split[0].ent[1].rejected"), 1, 'the entity must be marked rejected');
    ok(val("findCase('AP-2026-04920').out.conf") < before,
      'discarding evidence must reduce case confidence, not leave it unchanged');
    eq(val("findCase('AP-2026-04920').st"), 'PROCESSING', 'and must trigger re-derivation');
    drain('AP-2026-04920');
  });

  test('a disputed bureau entry leaves assessed commitments (STORY-092 AC6)', () => {
    runCase('AP-2026-04931');
    const target = 'AP-2026-04871';
    const before = val("findCase('" + target + "').out.serv.filter(r=>/commitment/i.test(r[0])).length");
    const nsrBefore = +val("findCase('" + target + "').out.ratios[0][1]");
    page.evalIn("disputeBureau(findCase('" + target + "'),420)");
    const after = val("findCase('" + target + "').out.serv.filter(r=>/commitment/i.test(r[0])).length");
    ok(after < before, 'the disputed commitment must be removed from the assessment');
    ok(+val("findCase('" + target + "').out.ratios[0][1]") > nsrBefore,
      'removing a commitment must improve serviceability');
    const c = JSON.parse(val("JSON.stringify(findCase('" + target + "').corrections.slice(-1)[0])"));
    eq(c.kind, 'dispute', 'the dispute must be recorded as such');
    drain(target);
  });

  test('escalating a screening candidate forces enhanced due diligence', () => {
    runCase('AP-2026-04903');
    page.evalIn("openCase('AP-2026-04903','proc')");
    const confBefore = val("findCase('AP-2026-04903').out.conf");
    page.evalIn("adjudicateScreening(findCase('AP-2026-04903'),true)");
    includes(val("findCase('AP-2026-04903').out.v"), 'DUE DILIGENCE',
      'a true-positive screening hit must force the case to enhanced due diligence');
    ok(val("findCase('AP-2026-04903').out.conf") < confBefore,
      'and must reduce case confidence');
    drain('AP-2026-04903');
  });

  test('a fraud hold is never downgraded by an adjudication elsewhere', () => {
    runCase('AP-2026-04888');
    eq(val("findCase('AP-2026-04888').st"), 'FRAUD', 'precondition: the case is on fraud hold');
    page.evalIn("adjudicateScreening(findCase('AP-2026-04888'),false)");
    includes(val("findCase('AP-2026-04888').out.v"), 'FRAUD HOLD',
      'clearing a screening candidate must not resolve a fraud hold');
    eq(val("findCase('AP-2026-04888').out.k"), 'r-f', 'the outcome class must remain a hold');
  });

  test('overriding a failing rule flips it and records the justification', () => {
    runCase('AP-2026-04925');
    const failedBefore = val("findCase('AP-2026-04925').out.rules.filter(r=>r[3]==='bad').length");
    gt(failedBefore, 0, 'precondition: this case has a failing rule');
    const confBefore = val("findCase('AP-2026-04925').out.conf");
    page.evalIn("openCase('AP-2026-04925','proc');overrideRule(findCase('AP-2026-04925'),'BUR-004','test justification')");
    ok(val("findCase('AP-2026-04925').out.rules.filter(r=>r[3]==='bad').length") < failedBefore,
      'the overridden rule must no longer read as a failure');
    const c = JSON.parse(val("JSON.stringify(findCase('AP-2026-04925').corrections.slice(-1)[0])"));
    eq(c.kind, 'override', 'the override must be recorded');
    includes(c.to, 'justification', 'with its justification');
    ok(val("findCase('AP-2026-04925').out.conf") < confBefore,
      'an override must cost confidence — it is a departure from policy, not a free pass');
    drain('AP-2026-04925');
  });

  test('reclassifying a document re-derives from the corrected type (STORY-095 AC5)', () => {
    runCase('AP-2026-04912');
    page.evalIn("openCase('AP-2026-04912','docs')");
    const was = val("BUNDLES.B4.split[1].type");
    page.evalIn("reclassifyDoc(findCase('AP-2026-04912'),1,'Notice of Assessment')");
    eq(val("BUNDLES.B4.split[1].type"), 'Notice of Assessment', 'the type must change');
    eq(val("BUNDLES.B4.split[1].reclassified"), was, 'and the original classification must be retained');
    eq(val("findCase('AP-2026-04912').st"), 'PROCESSING', 'reclassification must re-derive');
    drain('AP-2026-04912');
  });

  test('no correction interaction produced a runtime error', () => {
    const problems = page.errors.map(e => e.type + ': ' + e.message);
    eq(problems, [], 'correction interactions produced errors:\n         ' + problems.join('\n         '));
  });
});
