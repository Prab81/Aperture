'use strict';
/* 06 — Credit policy: rule library, ingestion, conflicts, back-test, publish.
   REQ-080 rule library · REQ-081 add/edit/archive, archiving reversible ·
   REQ-083 policy ingestion producing candidates · REQ-085 conflict detection ·
   REQ-086 back-test before publication.
   STORY-099 (AC1/AC2/AC4/AC6) · STORY-100 (AC2–AC5) · STORY-101 · STORY-102. */

const { suite, test, after, loadPage, eq, ok, gt, gte, includes } = require('./harness');

const ruleRows = page => page.$$('#sc-rules .rulerow').map(r => ({
  el: r,
  id: r.querySelector('.rid').textContent.trim(),
  desc: r.querySelector('.rdesc').textContent.trim(),
  expr: (r.querySelector('.rexp') || {}).textContent || '',
  sev: (r.querySelector('.rsev') || {}).textContent || '',
  cite: r.querySelector('.rcite').textContent.trim(),
  archived: r.classList.contains('arch'),
  candidate: r.classList.contains('cand'),
  btn: r.querySelector('.rbtn')
}));

suite('06 · credit policy', () => {
  let page, RULES, CANDIDATES;

  test('the rule library renders every category and every rule (REQ-080 / STORY-099 AC1-AC2)', async () => {
    page = await loadPage();
    page.evalIn('go("rules")');
    RULES = page.json('RULES');
    CANDIDATES = page.json('CANDIDATES');

    const categories = page.$$('#sc-rules .rcat').map(e => e.textContent);
    for (const g of RULES) {
      ok(categories.some(c => c.includes(g.c.split('—')[0].trim())), 'category "' + g.c + '" is not rendered');
    }
    eq(categories.length, RULES.length, 'one category header per rule group');

    const rows = ruleRows(page);
    const allRules = RULES.flatMap(g => g.rs);
    eq(rows.length, allRules.length, 'every rule in the pack must be listed');

    for (const [id, desc, expr, sev, cite] of allRules) {
      const row = rows.find(r => r.id === id);
      ok(row, 'rule ' + id + ' is missing from the library');
      eq(row.desc, desc, id + ' must show its plain-language description');
      eq(row.expr, expr, id + ' must show its machine expression');
      eq(row.sev, sev, id + ' must show its severity');
      eq(row.cite, cite, id + ' must show its regulatory or policy citation');
    }
  });

  test('every category header states how many of its rules are active', () => {
    const archived = page.json('Array.from(archived)');
    const headers = page.$$('#sc-rules .rcat').map(e => e.textContent);
    RULES.forEach((g, i) => {
      const active = g.rs.filter(r => !archived.includes(r[0])).length;
      includes(headers[i], active + ' of ' + g.rs.length + ' active',
        'category "' + g.c + '" must state its active count');
    });
  });

  test('severity is explicit and drawn from the declared set (STORY-099 AC6)', () => {
    const allowed = ['KNOCKOUT', 'DECLINE', 'REFER', 'HARD', 'WARN'];
    const used = new Set();
    for (const row of ruleRows(page)) {
      includes(allowed, row.sev, 'rule ' + row.id + ' uses an undeclared severity: ' + row.sev);
      used.add(row.sev);
      ok(row.el.querySelector('.rsev').classList.contains('sv-' + row.sev),
        'rule ' + row.id + ' severity must carry its own class so it is visually distinct');
    }
    gte(used.size, 4, 'the library must exercise more than one severity level');
    includes(Array.from(used), 'KNOCKOUT', 'hard knockouts must be represented');
  });

  test('archive and restore round-trip without losing the rule (REQ-081 / STORY-099 AC4)', () => {
    const target = 'SRV-005';
    const before = ruleRows(page).find(r => r.id === target);
    ok(before, 'fixture check: ' + target + ' must exist');
    eq(before.archived, false, target + ' should start active');
    eq(before.btn.textContent, 'Active', 'an active rule reads as active');
    const activeBefore = page.evalIn('RULES.flatMap(function(g){return g.rs;}).filter(function(r){return !archived.has(r[0]);}).length + accepted.size');

    page.click(before.btn);
    let row = ruleRows(page).find(r => r.id === target);
    eq(row.archived, true, 'archiving must mark the rule as archived');
    eq(row.btn.textContent, 'Restore', 'and offer to restore it');
    eq(page.evalIn('archived.has("' + target + '")'), true, 'archive state must be recorded');
    includes(page.$('#sc-rules').textContent, page.evalIn('archived.size') + ' archived', 'the header count must update');
    // never deleted
    ok(ruleRows(page).some(r => r.id === target),
      'an archived rule must remain listed — deletion is not offered because it must stay reconstructable');
    eq(row.desc, before.desc, 'the archived rule keeps its full definition');

    page.click(ruleRows(page).find(r => r.id === target).btn);
    row = ruleRows(page).find(r => r.id === target);
    eq(row.archived, false, 'restoring must reactivate the rule');
    eq(row.btn.textContent, 'Active', 'and read as active again');
    eq(page.evalIn('archived.has("' + target + '")'), false, 'restore must clear the archive state');
    eq(page.evalIn('RULES.flatMap(function(g){return g.rs;}).filter(function(r){return !archived.has(r[0]);}).length + accepted.size'),
      activeBefore, 'the active count must return to where it started');
  });

  test('a pre-archived rule renders as archived and is restorable', () => {
    const archived = page.json('Array.from(archived)');
    gt(archived.length, 0, 'the fixture should ship with at least one archived rule');
    for (const id of archived) {
      const row = ruleRows(page).find(r => r.id === id);
      ok(row, 'archived rule ' + id + ' must still be visible');
      eq(row.archived, true, id + ' must render as archived');
      eq(row.btn.textContent, 'Restore', id + ' must offer restore');
    }
  });

  test('ingestion runs and produces candidate rules, activating nothing (REQ-083 / STORY-100 AC2)', async () => {
    const activeBefore = page.evalIn('RULES.flatMap(function(g){return g.rs;}).length');
    eq(page.evalIn('ingested'), false, 'nothing should be ingested at rest');

    page.click(page.$('#drop'));
    // the ingest animation steps on a 120ms timer; poll rather than guess
    for (let i = 0; i < 60 && !page.evalIn('ingested'); i++) await page.settle(60);
    eq(page.evalIn('ingested'), true, 'ingestion never completed');

    eq(page.evalIn('RULES.flatMap(function(g){return g.rs;}).length'), activeBefore,
      'ingestion must not activate anything — candidates are proposals only');
    includes(page.$('#sc-rules').textContent, 'nothing takes effect until published',
      'the surface must state that candidates are inert');
    includes(page.$('#sc-rules').textContent, '6 candidate rules', 'the extraction result must be summarised');

    const rows = ruleRows(page);
    for (const cand of CANDIDATES) {
      const row = rows.find(r => r.id === cand[0]);
      ok(row, 'candidate ' + cand[0] + ' is not presented for review');
      eq(row.candidate, true, 'candidate ' + cand[0] + ' must be visually distinguished from active rules');
      eq(row.btn.textContent, 'Activate', 'candidate ' + cand[0] + ' must offer activation, not archival');
    }
  });

  test('each candidate carries its own confidence and cites its source clause (STORY-100 AC3/AC4)', () => {
    const rows = ruleRows(page);
    const confidences = new Set();
    for (const cand of CANDIDATES) {
      const [id, desc, expr, sev, source, conf] = cand;
      const row = rows.find(r => r.id === id);
      const shown = row.el.querySelector('.cf');
      ok(shown, 'candidate ' + id + ' shows no extraction confidence');
      eq(shown.textContent, conf.toFixed(2), 'candidate ' + id + ' confidence must be its own');
      confidences.add(conf);

      eq(row.cite, source, 'candidate ' + id + ' must cite the clause it came from');
      includes(source, 'Retail Credit Policy v9.2', id + ' must name the source document');
      ok(/§\s*[\d.]+/.test(source), id + ' must cite a section: ' + source);
      ok(/p\.\s*\d+/.test(source), id + ' must cite a page so it can be verified against the original: ' + source);
      eq(row.desc, desc, id + ' must render its description');
      eq(row.expr, expr, id + ' must render the expression it was mapped to');
      eq(row.sev, sev, id + ' must render its proposed severity');
    }
    gt(confidences.size, 1, 'every candidate carrying the same confidence would mean it was not scored per clause');
  });

  test('a below-threshold candidate is visually flagged (STORY-100 AC5)', () => {
    const rows = ruleRows(page);
    const low = CANDIDATES.filter(c => c[5] < 0.75);
    gt(low.length, 0, 'the fixture should include a candidate below the review threshold');
    for (const c of low) {
      const badge = rows.find(r => r.id === c[0]).el.querySelector('.cf');
      ok(badge.classList.contains('lo'),
        'candidate ' + c[0] + ' at ' + c[5] + ' is below 0.75 but is not flagged for review');
    }
    for (const c of CANDIDATES.filter(c => c[5] >= 0.9)) {
      ok(rows.find(r => r.id === c[0]).el.querySelector('.cf').classList.contains('hi'),
        'candidate ' + c[0] + ' at ' + c[5] + ' should read as high confidence');
    }
  });

  test('at least one candidate is flagged as conflicting with an active rule (REQ-085 / STORY-101)', () => {
    const warned = CANDIDATES.filter(c => /conflict/i.test(c[6]) && !/no conflict/i.test(c[6]));
    gt(warned.length, 0, 'no candidate is reported as conflicting with the active pack');

    const rows = ruleRows(page);
    for (const c of warned) {
      const row = rows.find(r => r.id === c[0]);
      includes(row.el.textContent, '⚠', 'conflicting candidate ' + c[0] + ' must be marked');
      includes(row.el.textContent, c[6], 'the conflict statement must be shown in full');

      // it must name the active rule it affects and what activation would do
      const named = c[6].match(/[A-Z]{3,4}-\d{3}/);
      ok(named, 'the conflict statement must name the affected rule: ' + c[6]);
      const active = page.evalIn('RULES.flatMap(function(g){return g.rs;}).some(function(r){return r[0]==="' + named[0] + '";})');
      eq(active, true, 'the conflict names ' + named[0] + ', which is not an active rule');
      ok(/supersede|superseding|supersedes/i.test(c[6]),
        'the statement must say what activation would do to it (STORY-101 AC2): ' + c[6]);
    }

    // and every candidate says something about its relationship to the pack
    for (const c of CANDIDATES) {
      ok(c[6] && c[6].length > 8, 'candidate ' + c[0] + ' says nothing about its relationship to the active pack');
    }
  });

  test('publish and back-test are disabled until a candidate is accepted (STORY-102 AC5 gate)', () => {
    eq(page.evalIn('accepted.size'), 0, 'nothing accepted yet');
    eq(page.$('#publish').disabled, true, 'publish must be disabled with an empty change set');
    eq(page.$('#backtest').disabled, true, 'back-test must be disabled with an empty change set');

    const target = CANDIDATES[1][0];       // BNPL-002 — a new rule, no conflict
    page.click(ruleRows(page).find(r => r.id === target).btn);
    eq(page.evalIn('accepted.has("' + target + '")'), true, 'accepting a candidate must record it');
    eq(ruleRows(page).find(r => r.id === target).btn.textContent, '✓ Accepted', 'and confirm it in the UI');

    // STORY-102 AC5 — back-test unlocks on a change set; publish stays gated until it has run.
    eq(page.$('#backtest').disabled, false, 'back-test must unlock once there is a change set');
    eq(page.$('#publish').disabled, true, 'publish must stay gated until the change set has been back-tested');
    page.click(page.$('#backtest'));
    eq(page.$('#publish').disabled, false, 'publish must unlock once the change set has been back-tested');
    includes(page.$('#sc-rules').textContent, '1 pending publish', 'the pending change set must be counted');
    includes(page.$('#sc-rules').textContent, '1 rule change → v2.4.0', 'and attributed to the next version');
  });

  test('accepting is reversible before publication (STORY-100 AC6)', () => {
    const target = CANDIDATES[1][0];
    page.click(ruleRows(page).find(r => r.id === target).btn);
    eq(page.evalIn('accepted.has("' + target + '")'), false, 'un-accepting must clear the change set');
    eq(page.$('#publish').disabled, true, 'and re-lock publication');
    page.click(ruleRows(page).find(r => r.id === target).btn);   // re-accept for the next tests
    eq(page.evalIn('accepted.size'), 1, 'restore the change set');
  });

  test('back-test produces a delta report — outcomes, approval rate, grade migration (REQ-086)', () => {
    const before = page.text('#pubnote');
    page.click(page.$('#backtest'));
    const report = page.text('#pubnote');
    ok(report !== before, 'the back-test must produce a report');

    includes(report, 'Back-test complete', 'the report must state it ran');
    ok(/replayed against [\d,]+ completed cases/.test(report), 'STORY-102 AC1: it must state the corpus it replayed against');
    ok(/\d+ outcomes change/.test(report), 'STORY-102 AC2: it must report how many outcomes changed');
    ok(/Approval rate [−-]?[\d.]+pp/.test(report), 'STORY-102 AC2: it must report the approval-rate shift');
    ok(/risk grade migrates [\d.]+ notch/.test(report), 'STORY-102 AC2: it must report risk-grade migration');
    includes(report, 'inspectable down to the rule that flipped it', 'STORY-102 AC3: flipped cases must be inspectable');

    // back-testing must not mutate anything (AC4)
    eq(page.evalIn('accepted.size'), 1, 'a back-test must not consume the change set');
    eq(page.evalIn('RULES.flatMap(function(g){return g.rs;}).some(function(r){return r[0]==="BNPL-002";})'), false,
      'a back-test must not activate the candidate it is testing');
  });

  test('publishing reports a new immutable version and clears the change set (REQ-086 / STORY-102 AC6)', () => {
    const rulesBefore = page.evalIn('RULES.flatMap(function(g){return g.rs;}).length');
    page.click(page.$('#backtest'));   // AC5 gate: publication requires a back-test
    page.click(page.$('#publish'));

    const note = page.text('#pubnote');
    includes(note, 'Published au_unsecured_pl@2.4.0', 'publication must report the new pack version');
    includes(note, '2.3.0 remains immutable', 'the superseded version must stay immutable');
    includes(note, 'pinned to every case already in flight',
      'STORY-102 AC6 / STORY-099 AC7: in-flight cases keep their pinned version');
    includes(note, 'P. Kaur', 'STORY-099 AC5: the change must be recorded against an actor');

    eq(page.evalIn('accepted.size'), 0, 'publication must clear the pending change set');
    eq(page.evalIn('RULES.flatMap(function(g){return g.rs;}).length'), rulesBefore + 1,
      'the accepted candidate must now be an active rule');
    ok(ruleRows(page).some(r => r.id === 'BNPL-002'), 'the published rule must appear in the library');
    eq(page.$('#publish').disabled, true, 'publish must re-lock once the change set is empty');
  });

  /* KNOWN DEFECT — see tests/README.md. Three faults in the publish handler:
       a) the published candidate is still listed as a pending candidate, so it
          renders twice and reads as un-reviewed;
       b) every published candidate is pushed into RULES[3] ("Expenses and
          conduct") regardless of its subject, so a serviceability rule is filed
          under expenses — REQ-080 requires rules grouped by category;
       c) the duplicate guard only checks RULES[0], so re-publishing the same
          candidate appends it to the pack a second time. */
  test('a published candidate leaves the candidate queue and lands in one category, once', () => {
    const id = 'SRV-007';                      // a serviceability rule
    page.evalIn('ingested=true; ingesting=100; accepted.add("' + id + '"); renderRules();');
    page.click(page.$('#backtest'));   // AC5 gate: publication requires a back-test
    page.click(page.$('#publish'));

    const problems = [];
    const rows = ruleRows(page).filter(r => r.id === id);
    if (rows.length !== 1) {
      problems.push(id + ' renders ' + rows.length + ' times after publication (' +
        rows.map(r => r.candidate ? 'still a pending candidate' : 'active rule').join(' + ') + ')');
    }
    if (rows.some(r => r.candidate)) problems.push(id + ' is still offered for activation after it was published');

    const category = page.json('RULES.filter(function(g){return g.rs.some(function(r){return r[0]==="' + id + '";});})' +
      '.map(function(g){return g.c;})');
    if (!category.some(c => /Serviceability/i.test(c))) {
      problems.push(id + ' is a serviceability rule but was filed under: ' + category.join(' / '));
    }

    page.evalIn('accepted.add("' + id + '"); renderRules();');
    page.click(page.$('#backtest'));   // AC5 gate: publication requires a back-test
    page.click(page.$('#publish'));
    const copies = page.evalIn('RULES.flatMap(function(g){return g.rs;}).filter(function(r){return r[0]==="' + id + '";}).length');
    if (copies !== 1) problems.push('re-publishing appended ' + id + ' again — the pack now holds ' + copies + ' copies');

    eq(problems, [], 'the publish path corrupts the rule pack');
  });

  test('the pack version panel reports active, archived and pinned-case counts', () => {
    const expected = page.json(`({
      active: RULES.flatMap(function(g){return g.rs;}).filter(function(r){return !archived.has(r[0]);}).length + accepted.size,
      archived: archived.size,
      cases: CASES.length })`);
    const panel = page.$$('#sc-rules .pane').map(p => p.textContent).join(' ');
    includes(panel, 'au_unsecured_pl@2.3.0', 'the active pack version must be stated');
    includes(panel, expected.active + ' active · ' + expected.archived + ' archived', 'rule counts must be derived, not hardcoded');
    includes(panel, expected.cases + ' in flight', 'the number of cases pinned to this pack must be stated');
  });

  test('re-ingesting resets the candidate surface', () => {
    page.click(page.$('#reingest'));
    eq(page.evalIn('ingested'), false, 'uploading another policy must reset the candidate view');
    ok(page.$('#drop'), 'and return the drop target');
    eq(ruleRows(page).filter(r => r.candidate).length, 0, 'no candidates should be presented before the new ingest');
  });

  test('no errors were produced by any policy interaction', () => {
    const problems = page.errors.map(e => e.type + ': ' + e.message);
    eq(problems.length, 0, 'policy interactions produced errors:\n         ' + problems.join('\n         '));
  });

  after(() => page && page.close());
});
