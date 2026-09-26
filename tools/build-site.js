/**
 * Assembles the deployable site.
 *
 *   node tools/build-site.js
 *
 * The console is authored as an artifact fragment — no doctype, no <head> —
 * because that is what the Artifact host expects. Served raw from a web server
 * it would render in quirks mode and have no viewport meta, so it is wrapped
 * here rather than the source being changed. One source, two targets.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SITE = path.join(ROOT, 'site');

// The fragment carries its own <title> for the Artifact host. In a real document
// that leaves two, so it is lifted out here rather than duplicated in the body.
const strip = f => f.replace(/^\s*<title>[\s\S]*?<\/title>\s*/i, '');

const wrap = (fragment, { title, description }) => `<!doctype html>
<html lang="en-AU">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="description" content="${description}">
<meta name="color-scheme" content="light dark">
<title>${title}</title>
</head>
<body>
${strip(fragment)}
</body>
</html>
`;

const copy = (from, to) => {
  fs.copyFileSync(path.join(ROOT, from), path.join(SITE, to));
  return (fs.statSync(path.join(SITE, to)).size / 1024).toFixed(0) + ' KB';
};

fs.mkdirSync(SITE, { recursive: true });

// ── the product itself, at the root ──────────────────────────────────
const console_ = fs.readFileSync(path.join(ROOT, 'mocks', 'aperture-console.html'), 'utf8');
fs.writeFileSync(path.join(SITE, 'index.html'), wrap(console_, {
  title: 'Aperture — Loan Origination',
  description: 'Agentic loan origination for the Australian market. Work queue, thirteen specialist agents, document intelligence, and a human decision.',
}));

// ── the commercial material, alongside it ────────────────────────────
const pack = fs.readFileSync(path.join(ROOT, 'packs', 'aperture-tier3-pack.html'), 'utf8');
fs.writeFileSync(path.join(SITE, 'pack.html'), wrap(pack, {
  title: 'Aperture — Product Overview',
  description: 'What Aperture is, what makes it different, where it fits, and what exists today.',
}));

// ── API reference, rendered from the OpenAPI specs ───────────────────
// Generated rather than committed, so the published docs cannot drift from
// the specs the test suite checks against the implementation.
const { execSync } = require('child_process');
const SPECS = [
  ['docs/openapi/control-plane.v1.yaml', 'api-control-plane.html'],
  ['docs/openapi/agent-contract.v1.yaml', 'api-agent-contract.html'],
];
for (const [spec, out] of SPECS) {
  try {
    // Relative paths only. The project directory contains spaces, so the
    // absolute form needs quoting a shell will not do for us; keeping both
    // arguments relative to ROOT sidesteps it entirely.
    execSync(`npx --yes @redocly/cli@latest build-docs ${spec} -o site/${out}`,
      { cwd: ROOT, stdio: 'pipe' });
  } catch (err) {
    // A missing renderer must not silently ship a stale page.
    if (fs.existsSync(path.join(SITE, out))) fs.unlinkSync(path.join(SITE, out));
    console.error('  ! could not render ' + out + ' — ' + String(err.message || '').slice(0, 120));
  }
}

const assets = [
  ['packs/Aperture-Demo-Narrated.mp4', 'demo.mp4'],
  ['packs/Aperture-Product-Pack.pptx', 'Aperture-Product-Pack.pptx'],
  ['packs/Aperture-Short-Pitch.pptx', 'Aperture-Short-Pitch.pptx'],
  ['docs/DEMO_SCRIPT_SOLO.md', 'demo-script.md'],
];
const report = assets.map(([f, t]) => `  ${t.padEnd(30)} ${copy(f, t)}`);

fs.writeFileSync(path.join(SITE, 'robots.txt'),
  '# Working demonstrator, not public marketing. Unlisted by intent.\nUser-agent: *\nDisallow: /\n');

fs.writeFileSync(path.join(SITE, 'vercel.json'), JSON.stringify({
  $schema: 'https://openapi.vercel.sh/vercel.json',
  headers: [
    { source: '/(.*)', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
    { source: '/demo.mp4', headers: [{ key: 'Cache-Control', value: 'public, max-age=3600' }] },
  ],
  cleanUrls: true,
}, null, 2));

const kb = f => (fs.statSync(path.join(SITE, f)).size / 1024).toFixed(0) + ' KB';
console.log('Built site/');
for (const [, out] of SPECS) {
  if (fs.existsSync(path.join(SITE, out))) console.log(`  ${out.padEnd(30)} ${kb(out)}`);
}
console.log(`  index.html (console)           ${kb('index.html')}`);
console.log(`  pack.html                      ${kb('pack.html')}`);
report.forEach(r => console.log(r));
