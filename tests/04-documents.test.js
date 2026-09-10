'use strict';
/* 04 — Document workspace.
   REQ-070 upload link provenance · REQ-072 bundle splitting · REQ-073
   classification confidence · REQ-074 per-entity confidence · REQ-075
   field-level source provenance · REQ-076 redaction · REQ-077 document fraud.
   STORY-095 (AC1–AC3, AC6, AC7) · STORY-096 (AC1–AC3) · STORY-097 · STORY-098. */

const { suite, test, after, loadPage, eq, ok, gt, gte, includes } = require('./harness');

/* Parse a page-range label such as "1–2", "12", "5–11" into an ascending
   list of page numbers. Handles the en-dash the fixture actually uses. */
function pages(pg) {
  const parts = String(pg).split(/\s*[–—-]\s*/).map(s => Number(String(s).trim()));
  if (parts.length === 1) return [parts[0]];
  const [a, b] = parts;
  const out = [];
  for (let i = a; i <= b; i++) out.push(i);
  return out;
}

suite('04 · document workspace', () => {
  let page, bundles;

  test('bundle fixtures load and expose split, entity and check structures', async () => {
    page = await loadPage();
    bundles = page.json('BUNDLES');
    gte(Object.keys(bundles).length, 6, 'expected the full bundle set');
    for (const [id, b] of Object.entries(bundles)) {
      ok(Array.isArray(b.files) && b.files.length, id + ' has no source files');
      ok(Array.isArray(b.split) && b.split.length, id + ' produced no documents');
      ok(b.link && b.link.sent && b.link.opened && b.link.device && b.link.ip,
        id + ' must record link issue, first open, device and origin (REQ-070 / STORY-094 AC2)');
    }
  });

  test('merged bundles split one file into several classified documents (REQ-072)', () => {
    const merged = Object.entries(bundles).filter(([, b]) => b.merged);
    gte(merged.length, 3, 'the fixture must exercise merged-scan splitting');
    for (const [id, b] of merged) {
      eq(b.files.length, 1, id + ' is a merged bundle and must have exactly one source file');
      gt(b.split.length, 1, id + ' is a merged scan but yielded only one document — nothing was split');
      const types = new Set(b.split.map(d => d.type));
      gt(types.size, 1, id + ' split into documents that are all the same type — classification did nothing');
    }
  });

  test('two consecutive payslips are separated, not merged (STORY-095 AC6)', () => {
    const b1 = bundles.B1;
    const payslips = b1.split.filter(d => d.type === 'Payslip');
    eq(payslips.length, 2, 'B1 must yield two distinct payslips from one 14-page scan');
    ok(payslips[0].id !== payslips[1].id, 'they must be independent documents with their own identity');
    const p0 = pages(payslips[0].pg), p1 = pages(payslips[1].pg);
    eq(p0.filter(x => p1.includes(x)), [], 'the two payslips must not share pages');
    includes(payslips[0].sub, 'Period 25', 'the first payslip should identify its own pay period');
    includes(payslips[1].sub, 'Period 26', 'the second payslip should identify its own pay period');
  });

  test('every document carries its own classification confidence and page range (STORY-095 AC2)', () => {
    for (const [id, b] of Object.entries(bundles)) {
      for (const d of b.split) {
        ok(typeof d.conf === 'number' && d.conf > 0 && d.conf <= 1,
          id + '/' + d.id + ' has no usable classification confidence');
        ok(d.pg != null && String(d.pg).length, id + '/' + d.id + ' has no page range');
        ok(d.type && d.type.length, id + '/' + d.id + ' has no document type');
        const p = pages(d.pg);
        ok(p.every(n => Number.isInteger(n) && n > 0), id + '/' + d.id + ' has an unparseable page range: ' + d.pg);
        for (let i = 1; i < p.length; i++) {
          eq(p[i], p[i - 1] + 1, id + '/' + d.id + ' page range ' + d.pg + ' is not contiguous');
        }
      }
    }
  });

  /* STORY-095 AC3 — the highest-value assertion in this suite. */
  test('merged scans: page ranges are contiguous, complete and non-overlapping (STORY-095 AC3)', () => {
    const merged = Object.entries(bundles).filter(([, b]) => b.merged);
    for (const [id, b] of merged) {
      const total = b.files[0].pg;
      const seen = new Map();
      for (const d of b.split) {
        for (const p of pages(d.pg)) {
          if (seen.has(p)) {
            ok(false, id + ': page ' + p + ' is claimed by both ' + seen.get(p) + ' and ' + d.id + ' — overlapping split');
          }
          seen.set(p, d.id);
        }
      }
      const covered = Array.from(seen.keys()).sort((a, b2) => a - b2);
      const expected = Array.from({ length: total }, (_, i) => i + 1);
      eq(covered, expected,
        id + ' (' + b.files[0].n + ', ' + total + ' pages) does not account for every page of the source: ' +
        'missing ' + expected.filter(p => !seen.has(p)).join(',') +
        ' / out of range ' + covered.filter(p => p > total || p < 1).join(','));
    }
  });

  /* KNOWN DEFECT — see tests/README.md.
     STORY-095 AC3 says every page of the source is accounted for and AC7 says a
     page belonging to no recognised type is surfaced rather than silently
     dropped. For the separately-uploaded bundles B4, B6 and B7 whole pages —
     and in B6/B7 an entire uploaded file — never appear as a classified
     document, and nothing in the UI surfaces the gap. */
  test('separate uploads: every uploaded page is accounted for by a document (STORY-095 AC3/AC7)', () => {
    const simple = Object.entries(bundles).filter(([, b]) => !b.merged);
    gte(simple.length, 3, 'the fixture must exercise separately-uploaded bundles too');

    const gaps = [];
    for (const [id, b] of simple) {
      const uploaded = b.files.reduce((a, f) => a + f.pg, 0);
      const classified = b.split.reduce((a, d) => a + pages(d.pg).length, 0);
      if (uploaded !== classified || b.files.length !== b.split.length) {
        gaps.push(id + ': ' + b.files.length + ' files / ' + uploaded + ' pages uploaded [' +
          b.files.map(f => f.n + ' (' + f.pg + 'p)').join(', ') + '] but only ' +
          b.split.length + ' documents / ' + classified + ' pages classified [' +
          b.split.map(d => d.type + ' pg ' + d.pg).join(', ') + '] — ' + (uploaded - classified) + ' page(s) unaccounted for');
      }
    }
    eq(gaps, [], 'uploaded pages have been silently dropped rather than surfaced');
  });

  test('every extracted entity carries a confidence and a source locator (REQ-074 / REQ-075)', () => {
    const bad = [];
    let total = 0;
    for (const [id, b] of Object.entries(bundles)) {
      for (const d of b.split) {
        gt(d.ent.length, 0, id + '/' + d.id + ' extracted no entities at all');
        for (const e of d.ent) {
          total++;
          if (typeof e.c !== 'number' || !(e.c > 0 && e.c <= 1)) bad.push(id + '/' + d.id + '/' + e.k + ' confidence=' + e.c);
          if (!e.loc || !String(e.loc).trim()) bad.push(id + '/' + d.id + '/' + e.k + ' has no locator');
          if (!e.k || !String(e.v).length) bad.push(id + '/' + d.id + ' entity is missing a label or value');
        }
      }
    }
    gt(total, 150, 'expected a substantial entity corpus across the fixture');
    eq(bad, [], 'entities missing a per-field confidence or a source locator');
  });

  test('entity confidence is independent of document classification confidence (REQ-074)', () => {
    // The claim: a document classified at 0.99 can still contain a 0.61 field.
    const proofs = [];
    for (const [id, b] of Object.entries(bundles)) {
      for (const d of b.split) {
        const min = Math.min(...d.ent.map(e => e.c));
        if (d.conf >= 0.95 && min < 0.75) proofs.push(id + '/' + d.id + ' conf ' + d.conf + ' min entity ' + min);
      }
    }
    gt(proofs.length, 0,
      'no document in the corpus demonstrates a high classification confidence with a low field confidence — ' +
      'the two scores would be indistinguishable to a reviewer');
  });

  test('entities below 0.75 render as flagged, and only those (STORY-096 AC3)', () => {
    page.evalIn('PROD="PL"; openCase("AP-2026-04871","docs"); selDoc=0; selEnt=null; reveal=false; renderDocs(findCase("AP-2026-04871"));');

    for (let i = 0; i < bundles.B1.split.length; i++) {
      page.evalIn('selDoc=' + i + '; selEnt=null; renderDocs(findCase("AP-2026-04871"));');
      const doc = bundles.B1.split[i];
      const rendered = page.$$('#cp-docs .ent');
      eq(rendered.length, doc.ent.length, 'doc ' + doc.id + ' must render one row per entity');

      const flagged = rendered.map((el, idx) => ({ idx, low: el.classList.contains('low') }));
      for (const f of flagged) {
        eq(f.low, doc.ent[f.idx].c < 0.75,
          doc.id + '/' + doc.ent[f.idx].k + ' (confidence ' + doc.ent[f.idx].c + ') flagged=' + f.low +
          ' — the 0.75 review threshold is not being applied');
      }
      // the pane summary must agree with the rows
      const expectLow = doc.ent.filter(e => e.c < 0.75).length;
      includes(page.$$('#cp-docs .pane-hd .rt').map(e => e.textContent).join(' | '),
        expectLow + ' below threshold', doc.id + ' summary must state how many fields need confirmation');
    }
  });

  test('selecting an entity highlights exactly one source region, and the right one (REQ-075)', () => {
    const checked = { locatable: 0, total: 0 };
    for (const ref of ['AP-2026-04871', 'AP-2026-04888']) {
      const bundleId = page.evalIn('findCase(' + JSON.stringify(ref) + ').bundle');
      const bundle = bundles[bundleId];
      page.evalIn('openCase(' + JSON.stringify(ref) + ',"docs"); reveal=false;');

      for (let d = 0; d < bundle.split.length; d++) {
        page.evalIn('selDoc=' + d + '; selEnt=null; renderDocs(findCase(' + JSON.stringify(ref) + '));');
        const doc = bundle.split[d];
        const regionKeys = page.$$('#cp-docs .fx').map(el => el.dataset.f);

        for (let i = 0; i < doc.ent.length; i++) {
          checked.total++;
          const rows = page.$$('#cp-docs .ent');
          page.click(rows[i]);

          const hl = page.$$('#cp-docs .fx.hl');
          const expected = regionKeys.includes(doc.ent[i].f) ? 1 : 0;
          eq(hl.length, expected,
            doc.id + '/' + doc.ent[i].k + ' highlighted ' + hl.length + ' source regions, expected ' + expected);
          if (expected) {
            checked.locatable++;
            eq(hl[0].dataset.f, doc.ent[i].f,
              doc.id + '/' + doc.ent[i].k + ' highlighted the wrong region (' + hl[0].dataset.f + ')');
          }
          // selection is exclusive
          const current = page.$$('#cp-docs .ent').filter(e => e.getAttribute('aria-current') === 'true');
          eq(current.length, 1, 'exactly one entity should read as selected at a time');
        }
      }
    }
    gt(checked.locatable / checked.total, 0.6,
      'only ' + checked.locatable + ' of ' + checked.total + ' entities resolve to a region on the facsimile — ' +
      'REQ-075 requires a reviewer to be able to click any field and see where it was read from');
  });

  test('clicking a source region selects the entity read from it (STORY-096 AC2)', () => {
    page.evalIn('openCase("AP-2026-04871","docs"); selDoc=0; selEnt=null; reveal=false; renderDocs(findCase("AP-2026-04871"));');
    const doc = bundles.B1.split[0];
    const regions = page.$$('#cp-docs .fx');
    gt(regions.length, 3, 'the facsimile must expose clickable regions');

    for (const region of regions.slice(0, 5)) {
      const key = region.dataset.f;
      page.click(region);
      const selected = page.$$('#cp-docs .ent').filter(e => e.getAttribute('aria-current') === 'true');
      eq(selected.length, 1, 'clicking region ' + key + ' should select exactly one entity');
      const idx = Number(selected[0].dataset.e);
      eq(doc.ent[idx].f, key, 'clicking region ' + key + ' selected the entity for ' + doc.ent[idx].f);
    }
  });

  test('PII fields render redacted by default and the reveal toggle clears them (REQ-076)', () => {
    page.evalIn('reveal=false; openCase("AP-2026-04871","docs"); selDoc=3; selEnt=null; renderDocs(findCase("AP-2026-04871"));');
    const doc = bundles.B1.split[3];            // driver licence — PII heavy
    eq(doc.type, 'Driver licence', 'fixture drift: expected the licence at index 3 of B1');

    const regionKeys = page.$$('#cp-docs .fx').map(el => el.dataset.f);
    const expectRedacted = doc.ent.filter(e => e.pii && regionKeys.includes(e.f)).length;
    gt(expectRedacted, 0, 'the licence must contain redactable PII');

    const redacted = page.$$('#cp-docs .fx.red');
    eq(redacted.length, expectRedacted, 'every PII region must be masked before reveal');
    for (const r of redacted) {
      const ent = doc.ent.find(e => e.f === r.dataset.f);
      eq(!!ent.pii, true, 'a non-PII field was redacted: ' + r.dataset.f);
    }
    // every PII entity is tagged in the entity list too (auditable per field)
    eq(page.$$('#cp-docs .ent .piitag').length, doc.ent.filter(e => e.pii).length,
      'each PII field must be individually tagged so redaction is auditable per field');

    page.click(page.$('#revealbtn'));
    eq(page.$$('#cp-docs .fx.red').length, 0, 'revealing must clear every mask');
    eq(page.$('#revealbtn').textContent, 'Hide PII', 'the control must offer to re-mask');

    page.click(page.$('#revealbtn'));
    eq(page.$$('#cp-docs .fx.red').length, expectRedacted, 'and re-masking must restore every mask');
  });

  test('PII coverage spans the categories REQ-076 names', () => {
    const piiLabels = new Set();
    for (const b of Object.values(bundles)) {
      for (const d of b.split) for (const e of d.ent) if (e.pii) piiLabels.add(e.k.toLowerCase());
    }
    const joined = Array.from(piiLabels).join(' | ');
    for (const cat of ['name', 'birth', 'tax file number', 'bsb', 'account number', 'licence number', 'address']) {
      includes(joined, cat, 'no PII entity covers "' + cat + '" anywhere in the corpus');
    }
  });

  test('the tampered bundle B3 fails integrity checks; the clean ones pass (REQ-077 / STORY-098)', () => {
    const b3 = bundles.B3;
    const failing = b3.split.filter(d => d.checks.some(k => k.r === 'fail'));
    gte(failing.length, 3, 'the falsified bundle must fail integrity on more than one document');

    const d1 = b3.split[0];
    const failedNames = d1.checks.filter(k => k.r === 'fail').map(k => k.n.toLowerCase()).join(' | ');
    includes(failedNames, 'font', 'STORY-098 AC1: font/text-metric consistency must be checked and failing');
    includes(failedNames, 'ytd arithmetic', 'STORY-098 AC3: arithmetic self-consistency must fail — the totals do not foot');
    includes(failedNames, 'metadata', 'STORY-098 AC2: producer metadata must be analysed and failing');
    includes(failedNames, 'digital alteration', 'STORY-098 AC4: digital alteration signals must be detected');
    const dupe = d1.checks.find(k => /duplicate/i.test(k.n));
    ok(dupe && dupe.r !== 'pass', 'STORY-098 AC5: duplicate re-use across the corpus must be flagged, got ' + (dupe && dupe.r));

    // and the clean reference bundle passes everything
    for (const d of bundles.B1.split) {
      eq(d.checks.filter(k => k.r === 'fail').length, 0,
        'clean bundle B1/' + d.id + ' should not fail any integrity check');
    }
  });

  test('integrity failures surface in the workspace, not just the data (REQ-077)', () => {
    page.evalIn('openCase("AP-2026-04888","docs"); selDoc=0; selEnt=null; reveal=false; renderDocs(findCase("AP-2026-04888"));');
    const doc = bundles.B3.split[0];

    const failRows = page.$$('#cp-docs .ck.fail');
    eq(failRows.length, doc.checks.filter(k => k.r === 'fail').length, 'every failed check must render as failed');
    for (const row of failRows) {
      eq(row.querySelector('.ci').textContent, '✕', 'failure must be marked by a glyph, not colour alone');
      gt(row.querySelector('.cd').textContent.length, 20, 'a failed check must state the actual problem');
    }
    includes(page.$('#cp-docs').textContent, 'failed', 'the pane header must summarise that checks failed');

    // the document list must badge the tampered documents
    const badged = page.$$('#cp-docs .ditem').filter(b => b.textContent.includes('⚠ integrity'));
    eq(badged.length, bundles.B3.split.filter(d => d.checks.some(k => k.r === 'fail')).length,
      'every document with a failed check must be badged in the document list');
  });

  test('switching documents re-renders the workspace against the selected document', () => {
    page.evalIn('openCase("AP-2026-04871","docs"); selDoc=0; selEnt=null; renderDocs(findCase("AP-2026-04871"));');
    const items = page.$$('#cp-docs .ditem');
    eq(items.length, bundles.B1.split.length, 'one list entry per split document');

    page.click(items[4]);                       // Notice of Assessment
    const doc = bundles.B1.split[4];
    eq(page.evalIn('selDoc'), 4, 'clicking a document must select it');
    const sourceHeader = page.$$('#cp-docs .pane-hd').find(h => h.querySelector('#revealbtn'));
    ok(sourceHeader, 'the source facsimile pane must have a header with the PII control');
    includes(sourceHeader.textContent, doc.type, 'the source pane must switch to the selected document type');
    includes(page.$('#cp-docs .pgtag').textContent, String(doc.pg), 'the facsimile must state which source pages it shows');
    eq(page.$$('#cp-docs .ent').length, doc.ent.length, 'the entity list must switch with it');
    const current = page.$$('#cp-docs .ditem').filter(b => b.getAttribute('aria-current') === 'true');
    eq(current.length, 1, 'exactly one document should read as current');
  });

  test('a case with no bundle shows what is outstanding rather than an empty workspace', () => {
    page.evalIn('openCase("AP-2026-04937","docs")');
    const text = page.$('#cp-docs').textContent;
    includes(text, 'No documents received yet', 'the workspace must explain why it is empty');
    const outstanding = page.json('findCase("AP-2026-04937").outstanding');
    gt(outstanding.length, 0, 'fixture must have outstanding items');
    for (const o of outstanding) includes(text, o, 'each outstanding item must be named specifically (STORY-096 AC6)');
    includes(text, 'resubmit', 'a quality re-request must state the actual problem, not a generic resend');
  });

  test('no errors were produced by any document interaction', () => {
    const problems = page.errors.map(e => e.type + ': ' + e.message);
    eq(problems.length, 0, 'document interactions produced errors:\n         ' + problems.join('\n         '));
  });

  after(() => page && page.close());
});
