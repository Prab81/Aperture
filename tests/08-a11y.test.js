'use strict';
/* 08 — Accessibility.
   TEST_SCENARIOS cross-cutting requirement: "Mission Control passes automated
   WCAG 2.2 AA checks in both themes while agents are actively animating."
   These are the structural checks jsdom can make without a layout engine:
   state conveyed by text as well as colour (1.4.1), correct tab semantics
   (4.1.2), keyboard reachability (2.1.1) and a reduced-motion guard (2.3.3). */

const { suite, test, after, loadPage, runCase, eq, ok, gt, gte, includes } = require('./harness');

suite('08 · accessibility', () => {
  let page;

  test('every agent node states its state in text, not colour alone (WCAG 1.4.1)', async () => {
    page = await loadPage();
    page.evalIn('PROD="PL"; go("queue"); openCase("AP-2026-04871","proc");');

    const CHIP = page.json('CHIP');
    const vocabulary = new Set(Object.values(CHIP));

    const check = phase => {
      const nodes = page.$$('#grid .node');
      gt(nodes.length, 0, 'no agent nodes rendered (' + phase + ')');
      for (const n of nodes) {
        const chip = n.querySelector('.chip');
        ok(chip, phase + ': node ' + n.id + ' has no state chip');
        const label = chip.textContent.trim();
        ok(label.length > 0, phase + ': node ' + n.id + ' has an empty state chip — its state is colour-only');
        ok(vocabulary.has(label), phase + ': node ' + n.id + ' uses an unknown state word "' + label + '"');
        const activity = n.querySelector('.a');
        ok(activity && activity.textContent.trim().length > 0,
          phase + ': node ' + n.id + ' shows no activity text');
      }
      return nodes.map(n => n.querySelector('.chip').textContent.trim());
    };

    const atRest = check('at rest');
    runCase(page, 'AP-2026-04871');
    page.evalIn('openCase("AP-2026-04871","proc")');
    const afterRun = check('after completion');

    ok(atRest.join() !== afterRun.join(), 'the state chips must actually change as agents run');
    includes(afterRun, CHIP.done, 'completed agents must say so in words');
    includes(afterRun, CHIP.armed, 'the human decision node must say a decision is required');
  });

  test('skipped agents on an auto-declined case are labelled, not merely faded', () => {
    runCase(page, 'AP-2026-04941');
    page.evalIn('openCase("AP-2026-04941","proc")');
    const CHIP = page.json('CHIP');
    const skipped = page.$$('#grid .node.skip');
    gt(skipped.length, 5, 'the auto-declined case should show most of the roster as not run');
    for (const n of skipped) {
      eq(n.querySelector('.chip').textContent.trim(), CHIP.skip,
        'node ' + n.id + ' is dimmed to 0.42 opacity but does not say it was not run');
      includes(n.querySelector('.a').textContent, 'not dispatched', 'and must explain why');
    }
  });

  test('queue status pills carry a word and a shape, never colour alone (WCAG 1.4.1)', () => {
    page.evalIn('open=null; PROD="PL"; filter="ALL"; go("queue");');
    const ST = page.json('ST');
    const css = page.styleText();
    for (const pill of page.$$('#qbody .st')) {
      gt(pill.textContent.trim().length, 2, 'a status pill rendered without a readable label');
    }
    // each pill class must also carry a ::before shape rule, so the encoding is not colour-only
    for (const key of Object.keys(ST)) {
      ok(css.includes('.st.' + ST[key].k + '::before{'),
        'status ' + key + ' has no shape marker rule — it would be distinguished by colour alone');
    }
    // policy result pills likewise
    for (const cls of ['p-ok', 'p-near', 'p-bad']) includes(css, '.' + cls + '{', 'missing style for ' + cls);
  });

  test('the case tab panels carry role="tabpanel" and are focusable', () => {
    page.evalIn('openCase("AP-2026-04871","proc")');
    const panes = page.$$('#sc-case .cpane');
    eq(panes.length, 3, 'the case view has three panes');
    for (const p of panes) {
      eq(p.getAttribute('role'), 'tabpanel', 'pane ' + p.id + ' must be exposed as a tab panel');
      eq(p.getAttribute('tabindex'), '0', 'pane ' + p.id + ' must be reachable by keyboard (WCAG 2.1.1)');
    }
    const tabs = page.$$('.ctab');
    eq(tabs.length, 3, 'one tab per pane');
    for (const t of tabs) eq(t.getAttribute('role'), 'tab', 'case tabs must be exposed as tabs');
    eq(page.$('.ctabs').getAttribute('role'), 'tablist', 'the tabs must live in a tablist');
    ok(page.$('.ctabs').getAttribute('aria-label'), 'the tablist must be named');
  });

  test('tab selection is exclusive and reflected in aria-selected', () => {
    for (const target of ['docs', 'dec', 'proc']) {
      page.evalIn('selTab(' + JSON.stringify(target) + ')');
      const selected = page.$$('.ctab').filter(t => t.getAttribute('aria-selected') === 'true');
      eq(selected.length, 1, 'exactly one tab must read as selected');
      eq(selected[0].dataset.ct, target, 'the selected tab must be the one that was activated');
      const shown = page.$$('#sc-case .cpane').filter(p => p.classList.contains('on'));
      eq(shown.length, 1, 'exactly one pane must be visible');
      eq(shown[0].id, 'cp-' + target, 'the visible pane must be the one the tab controls');
    }
  });

  /* KNOWN DEFECT — see tests/README.md.
     The top-level section nav uses role="tablist"/role="tab" but its tabs have
     no aria-controls, and the five .screen sections they switch between carry
     no role="tabpanel". A screen reader is told these are tabs and then finds
     no panel they own. Either wire the relationship up, or drop the tab roles
     and expose it as navigation. WCAG 4.1.2 / ARIA APG tabs pattern. */
  test('every role="tab" owns a role="tabpanel" via aria-controls (WCAG 4.1.2)', () => {
    const problems = [];
    for (const tab of page.$$('[role="tab"]')) {
      const label = (tab.textContent || '').trim();
      const controls = tab.getAttribute('aria-controls');
      if (!controls) {
        problems.push('tab "' + label + '" has no aria-controls');
        continue;
      }
      const panel = page.document.getElementById(controls);
      if (!panel) problems.push('tab "' + label + '" points at #' + controls + ', which does not exist');
      else if (panel.getAttribute('role') !== 'tabpanel') {
        problems.push('tab "' + label + '" controls #' + controls + ', which is not a tabpanel');
      }
    }
    eq(problems, [], 'the tab semantics are incomplete');
  });

  test('every role="tab" sits inside a role="tablist"', () => {
    for (const tab of page.$$('[role="tab"]')) {
      ok(tab.closest('[role="tablist"]'), 'tab "' + tab.textContent.trim() + '" is not inside a tablist');
    }
    for (const list of page.$$('[role="tablist"]')) {
      ok(list.getAttribute('aria-label'), 'a tablist has no accessible name');
      gt(list.querySelectorAll('[role="tab"]').length, 1, 'a tablist with fewer than two tabs is not a tablist');
    }
  });

  test('interactive elements are focusable and never removed from the tab order', () => {
    const surfaces = ['queue', 'prod', 'new', 'portal', 'rules'];
    for (const s of surfaces) {
      page.evalIn('go(' + JSON.stringify(s) + ')');
      const screen = page.$('.screen.on');
      const controls = Array.from(screen.querySelectorAll('button, a[href], input, select, textarea, [tabindex]'));
      gt(controls.length, 0, 'screen ' + s + ' exposes no interactive controls');
      for (const c of controls) {
        const ti = c.getAttribute('tabindex');
        ok(ti === null || Number(ti) >= 0,
          'screen ' + s + ': ' + c.tagName.toLowerCase() + '.' + c.className +
          ' is removed from the tab order (tabindex=' + ti + ')');
      }
    }
  });

  test('agent nodes are real buttons, and entity rows are keyboard operable', () => {
    page.evalIn('openCase("AP-2026-04871","proc")');
    for (const n of page.$$('#grid .node')) {
      eq(n.tagName, 'BUTTON', 'agent node ' + n.id + ' must be a button, not a clickable div');
      eq(n.getAttribute('type'), 'button', 'agent node ' + n.id + ' must not submit anything');
      ok(n.hasAttribute('aria-pressed'), 'agent node ' + n.id + ' must expose its selected state');
    }
    // selecting an agent updates aria-pressed exclusively
    const nodes = page.$$('#grid .node');
    page.click(nodes[2]);
    const pressed = page.$$('#grid .node').filter(n => n.getAttribute('aria-pressed') === 'true');
    eq(pressed.length, 1, 'exactly one agent should read as selected');
    eq(pressed[0].id, nodes[2].id, 'the selected agent must be the one that was activated');

    page.evalIn('selTab("docs"); selDoc=0; selEnt=null; renderDocs(findCase("AP-2026-04871"));');
    const ents = page.$$('#cp-docs .ent');
    gt(ents.length, 0, 'entity rows must render');
    for (const e of ents) {
      eq(e.getAttribute('tabindex'), '0', 'entity rows must be reachable by keyboard');
      eq(e.getAttribute('role'), 'button', 'entity rows behave as buttons and must say so');
      ok(e.hasAttribute('aria-current'), 'entity rows must expose their selected state');
    }
    // and operable by Enter, not only by mouse — pick a field that maps to a
    // region on the facsimile so the highlight is observable
    const regionKeys = page.$$('#cp-docs .fx').map(el => el.dataset.f);
    const entityKeys = page.json('BUNDLES.B1.split[0].ent.map(function(e){return e.f;})');
    const idx = entityKeys.findIndex(f => regionKeys.includes(f));
    gte(idx, 0, 'no entity in this document resolves to a region on the facsimile');

    const target = ents[idx];
    target.dispatchEvent(new page.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    eq(target.getAttribute('aria-current'), 'true', 'pressing Enter on an entity row must select it (WCAG 2.1.1)');
    eq(page.$$('#cp-docs .fx.hl').map(e => e.dataset.f), [entityKeys[idx]],
      'and highlight exactly its source region, matching what a mouse click does');

    // Space must work too — it is the other expected activation key for a button role
    page.evalIn('selEnt=null; renderDocs(findCase("AP-2026-04871"));');
    const target2 = page.$$('#cp-docs .ent')[idx];
    target2.dispatchEvent(new page.window.KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    eq(target2.getAttribute('aria-current'), 'true', 'pressing Space on an entity row must select it');

    const documents = page.$$('#cp-docs .ditem');
    for (const d of documents) eq(d.tagName, 'BUTTON', 'document list entries must be buttons');
  });

  test('a visible focus indicator is defined for every focusable surface (WCAG 2.4.7)', () => {
    const css = page.styleText();
    includes(css, ':focus-visible', 'no focus-visible styling is defined at all');
    for (const sel of ['.btn:focus-visible', 'button:focus-visible', '[tabindex]:focus-visible']) {
      includes(css, sel, 'no focus indicator for ' + sel);
    }
    ok(/:focus-visible[^{]*\{[^}]*outline\s*:\s*2px/.test(css),
      'the focus indicator must be a real outline, not a colour change');
  });

  test('a prefers-reduced-motion guard disables animation (WCAG 2.3.3)', () => {
    const css = page.styleText();
    const guard = css.match(/@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)\s*\{[^}]*\{[^}]*\}/);
    ok(guard, 'no prefers-reduced-motion guard is present, yet the console animates continuously');
    includes(guard[0], 'animation:none', 'the guard must stop animations');
    includes(guard[0], 'transition:none', 'the guard must stop transitions');
    ok(/\*\s*\{/.test(guard[0]), 'the guard must apply to every element, not a hand-picked list');

    // there is real animation to suppress
    gte((css.match(/@keyframes/g) || []).length, 4, 'expected several keyframe animations in the console');
    ok(/animation:\s*beat/.test(css), 'the live indicator animates and must be covered by the guard');
  });

  test('decorative and live regions are marked appropriately', () => {
    page.evalIn('openCase("AP-2026-04871","proc")');
    eq(page.$('#edges').getAttribute('aria-hidden'), 'true',
      'the edge overlay is decorative and must be hidden from assistive technology');
    for (const list of page.$$('[role="tablist"]')) ok(list.getAttribute('aria-label'), 'tablist needs a name');
    for (const chip of page.$$('.fchip')) {
      ok(chip.hasAttribute('aria-pressed'), 'filter chips are toggles and must expose aria-pressed');
    }
  });

  test('no errors were produced by any accessibility interaction', () => {
    const problems = page.errors.map(e => e.type + ': ' + e.message);
    eq(problems.length, 0, 'accessibility interactions produced errors:\n         ' + problems.join('\n         '));
  });

  after(() => page && page.close());
});
