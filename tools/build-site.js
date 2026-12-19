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
  // Large media is kept out of Git (.gitignore). On a fresh clone the source
  // is absent; keep whatever copy site/ already has rather than failing.
  if (!fs.existsSync(path.join(ROOT, from))) {
    const kept = fs.existsSync(path.join(SITE, to));
    console.warn(`  ! ${from} not found — ${kept ? 'keeping the existing site/' + to : 'site/' + to + ' will be missing'}`);
    if (!kept) return 'missing';
  } else {
    fs.copyFileSync(path.join(ROOT, from), path.join(SITE, to));
  }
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

// ── security response headers (F03) ─────────────────────────────────
// script-src is enforced with per-block SHA-256 hashes rather than
// 'unsafe-inline'. That is the directive that closes the XSS class, and it is
// only affordable because the console wires every handler as a JS property
// (el.onclick = fn) — there is not one inline on*= attribute in the source.
//
// style-src keeps 'unsafe-inline': 196 inline style attributes rely on it.
// That is a real residual, recorded in docs/SECURITY.md. Style-only injection
// cannot execute script, so closing script-src first is the right order.
const crypto = require('crypto');

const scriptHashes = html =>
  [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)]
    .map(m => "'sha256-" + crypto.createHash('sha256').update(m[1], 'utf8').digest('base64') + "'");

const authored = ['index.html', 'pack.html'];
const hashes = [...new Set(authored.flatMap(fname =>
  scriptHashes(fs.readFileSync(path.join(SITE, fname), 'utf8'))))];

const CSP = [
  "default-src 'none'",
  "script-src " + hashes.join(' '),
  // Google Fonts stylesheet + the inline <style> blocks and style attributes.
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com",
  // data: is required — uploaded documents render as data URIs, and the
  // facsimiles are inline SVG.
  "img-src 'self' data:",
  // Nothing calls out today. This must be widened deliberately when a real
  // model gateway or API is introduced, not left open in advance.
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "object-src 'none'",
  "upgrade-insecure-requests",
].join('; ');

// Generated API reference pages are third-party output with their own inline
// scripts; they get the baseline hardening but not the console's hash list.
const BASELINE = [
  { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy',
    value: 'accelerometer=(), autoplay=(), camera=(), display-capture=(), encrypted-media=(), ' +
           'fullscreen=(self), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), ' +
           'midi=(), payment=(), publickey-credentials-get=(), screen-wake-lock=(), usb=(), xr-spatial-tracking=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
];

fs.writeFileSync(path.join(SITE, 'vercel.json'), JSON.stringify({
  $schema: 'https://openapi.vercel.sh/vercel.json',
  headers: [
    { source: '/(.*)', headers: BASELINE },
    { source: '/', headers: [{ key: 'Content-Security-Policy', value: CSP }] },
    { source: '/index.html', headers: [{ key: 'Content-Security-Policy', value: CSP }] },
    { source: '/pack.html', headers: [{ key: 'Content-Security-Policy', value: CSP }] },
    { source: '/pack', headers: [{ key: 'Content-Security-Policy', value: CSP }] },
    { source: '/demo.mp4', headers: [{ key: 'Cache-Control', value: 'public, max-age=3600' }] },
  ],
  cleanUrls: true,
}, null, 2));

// A disclosure route costs nothing and is the difference between a researcher
// reporting a finding and posting it.
fs.mkdirSync(path.join(SITE, '.well-known'), { recursive: true });
fs.writeFileSync(path.join(SITE, '.well-known', 'security.txt'),
  ['# Aperture — demonstration deployment. Synthetic data only.',
   'Contact: mailto:security@aperture.invalid',
   'Preferred-Languages: en',
   'Expires: 2027-09-27T00:00:00.000Z',
   'Policy: https://site-chi-ten-91.vercel.app/',
   '',
   '# This host serves a browser demonstrator with simulated identity and',
   '# simulated external integrations. It holds no real applicant data.',
   ''].join('\n'));

console.log('  CSP script hashes: ' + hashes.length);

const kb = f => (fs.statSync(path.join(SITE, f)).size / 1024).toFixed(0) + ' KB';
console.log('Built site/');
for (const [, out] of SPECS) {
  if (fs.existsSync(path.join(SITE, out))) console.log(`  ${out.padEnd(30)} ${kb(out)}`);
}
console.log(`  index.html (console)           ${kb('index.html')}`);
console.log(`  pack.html                      ${kb('pack.html')}`);
report.forEach(r => console.log(r));
