/**
 * Records the Aperture presenter reel to an MP4.
 *
 * Drives the real console in a real Chrome, captures frames while presenter
 * mode plays, and encodes with ffmpeg. Silent by design — narration is a
 * separate track (see docs/DEMO_SCRIPT.md), because the only speech voices on
 * this machine are legacy SAPI desktop voices and dubbing those over a sales
 * demo would cost more credibility than it buys.
 *
 *   node tools/record-demo.js            full ~13 min at 1× (matches the script)
 *   node tools/record-demo.js --speed 4  ~3.3 min preview
 *   node tools/record-demo.js --fps 12 --width 1920 --height 1080
 */
const puppeteer = require('puppeteer-core');
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const arg = (name, dflt) => {
  const i = process.argv.indexOf('--' + name);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
};

const FPS    = +arg('fps', 12);
const WIDTH  = +arg('width', 1920);
const HEIGHT = +arg('height', 1080);
const SPEED  = +arg('speed', 1);
const OUT    = arg('out', path.join('packs', 'Aperture-Demo.mp4'));
const ROOT   = path.resolve(__dirname, '..');
const PAGE   = 'file:///' + path.join(ROOT, 'mocks', 'aperture-console.html').replace(/\\/g, '/');

const CHROME = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].find(p => fs.existsSync(p));

if (!CHROME) { console.error('No Chrome or Edge found.'); process.exit(1); }
if (!spawnSync('ffmpeg', ['-version']).stdout) { console.error('ffmpeg not on PATH.'); process.exit(1); }

(async () => {
  fs.mkdirSync(path.dirname(path.resolve(ROOT, OUT)), { recursive: true });

  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    defaultViewport: { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1 },
    args: ['--force-color-profile=srgb', '--font-render-hinting=none',
           '--allow-file-access-from-files', '--hide-scrollbars'],
  });
  const page = await browser.newPage();
  await page.goto(PAGE, { waitUntil: 'networkidle0' });

  // Dark theme reads better in a recording than the viewer's OS preference.
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));

  // If a narration timing plan exists, stretch the reel onto it so the visuals
  // land with the voice instead of the voice being rushed to hit the visuals.
  const planPath = path.join(ROOT, 'build', 'timing.json');
  let total;
  if (fs.existsSync(planPath)) {
    const plan = JSON.parse(fs.readFileSync(planPath, 'utf8'));
    total = await page.evaluate(p => {
      const secs = p.sections;
      const slot = (arr, i, end) => (i + 1 < arr.length ? arr[i + 1] : { from: 1e9, to: end }) ;
      REEL.forEach(b => {
        let i = 0;
        for (let k = 0; k < secs.length; k++) if (b.t >= secs[k].from) i = k;
        const a = secs[i], nxt = secs[i + 1];
        const oldSpan = (nxt ? nxt.from : REEL_END) - a.from;
        const newSpan = (nxt ? nxt.to : p.total) - a.to;
        const frac = oldSpan > 0 ? (b.t - a.from) / oldSpan : 0;
        b.t = a.to + frac * newSpan;
      });
      window.REEL_END_NEW = p.total;
      return p.total;
    }, plan);
    console.log(`Re-timed to ${plan.script || 'narration plan'}: ${(total / 60).toFixed(1)} min`);
  } else {
    total = await page.evaluate(() => REEL_END);
  }
  const nFrames = Math.ceil((total / SPEED) * FPS);
  console.log(`Reel ${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')} · ` +
              `speed ${SPEED}× · ${FPS}fps · ${nFrames} frames · ${WIDTH}×${HEIGHT}`);

  // Drive the reel clock ourselves so every frame lands on an exact timestamp.
  // Real-time playback would drop or duplicate frames under screenshot latency.
  await page.evaluate(() => {
    enterReel();
    reelPlay = false;                      // we advance the clock manually
    window.__seek = t => {
      if (t < reelT) { reelIdx = 0; reelT = 0; }
      reelT = t;
      while (reelIdx < REEL.length && REEL[reelIdx].t <= reelT) { reelShow(REEL[reelIdx]); reelIdx++; }
      const m = Math.floor(reelT / 60), s = Math.floor(reelT % 60);
      document.getElementById('reel-t').textContent = m + ':' + String(s).padStart(2, '0');
      document.getElementById('reel-prog').style.width =
        Math.min(100, reelT / (window.REEL_END_NEW || REEL_END) * 100) + '%';
    };
  });

  const ff = spawn('ffmpeg', [
    '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '20',
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
    path.resolve(ROOT, OUT),
  ], { stdio: ['pipe', 'ignore', 'pipe'] });

  let ffErr = '';
  ff.stderr.on('data', d => { ffErr += d.toString(); });

  const write = buf => new Promise(res => ff.stdin.write(buf) ? res() : ff.stdin.once('drain', res));

  for (let i = 0; i < nFrames; i++) {
    const t = (i / FPS) * SPEED;
    await page.evaluate(tt => window.__seek(tt), t);
    await write(await page.screenshot({ type: 'png' }));
    if (i % (FPS * 10) === 0) {
      process.stdout.write(`\r  ${((i / nFrames) * 100).toFixed(0)}%  ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}   `);
    }
  }
  ff.stdin.end();
  await new Promise(r => ff.on('close', r));
  await browser.close();

  const out = path.resolve(ROOT, OUT);
  if (!fs.existsSync(out)) { console.error('\nffmpeg failed:\n' + ffErr.slice(-1200)); process.exit(1); }
  console.log(`\nWrote ${OUT} — ${(fs.statSync(out).size / 1048576).toFixed(1)} MB`);
})();
