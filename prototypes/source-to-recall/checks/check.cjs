// Browser checks and screenshots. Needs Playwright with Chromium on the machine.
// Usage: npm run build && npm run check
const { chromium } = require('playwright');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '../dist/demo');
const shots = path.join(__dirname, 'screens');
fs.mkdirSync(shots, { recursive: true });
let failed = 0;
const report = [];
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  const line = `${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`;
  report.push(line); console.log(line);
};
// Runs in the page: read the canvas right after a synchronous render.
const probe = (times) => {
  const src = sketch.current.canvas;
  const c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  const x = c.getContext('2d', { willReadFrequently: true });
  const grab = (t) => { sketch.current.seek(t); x.drawImage(src, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
  const bg = grab(0).slice(0, 3);
  let edge = 0;
  for (const t of times) {
    const d = grab(t);
    const far = (i) => Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 6;
    for (let i = 0; i < c.width; i++) if (far(i * 4) || far(((c.height - 1) * c.width + i) * 4)) edge++;
    for (let j = 0; j < c.height; j++) if (far(j * c.width * 4) || far((j * c.width + c.width - 1) * 4)) edge++;
  }
  const diff = (a, b) => { const p = grab(a); const q = grab(b); let n = 0; for (let i = 0; i < p.length; i++) n = Math.max(n, Math.abs(p[i] - q[i])); return n; };
  const d = grab(7.75); let accent = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] === 0xdc && d[i + 1] === 0x79 && d[i + 2] === 0x5c) accent++;
  return { edge, seam: diff(0, 9.99999), accent, bg: [...bg] };
};

(async () => {
  const server = http.createServer((q, r) => {
    const f = path.join(root, path.basename(q.url.split('?')[0]) || 'index.html');
    r.setHeader('content-type', f.endsWith('.js') ? 'text/javascript' : 'text/html');
    r.end(fs.readFileSync(f));
  }).listen(0, '127.0.0.1');
  await new Promise((done) => server.once('listening', done));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  const problems = [];
  const open = async (options, query = '') => {
    const page = await browser.newPage(options);
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !m.text().includes('ReadPixels')) problems.push(m.text()); });
    await page.goto(url + query);
    return page;
  };
  const times = Array.from({ length: 40 }, (_, i) => i / 4);

  for (const [name, width, height, cols] of [['desktop', 1280, 720, 2], ['phone-375', 375, 667, 4], ['phone-320', 320, 568, 0], ['landscape-phone', 844, 390, 0]]) {
    const page = await open({ viewport: { width, height } }, '?t=0');
    const o = await page.evaluate(() => { const e = document.documentElement; return [e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight]; });
    check(`${name}: page has no overflow`, o[0] <= 0 && o[1] <= 0, `x ${o[0]}, y ${o[1]}`);
    const p = await page.evaluate(probe, times);
    check(`${name}: nothing touches the canvas edge in 40 frames`, p.edge === 0, `${p.edge} px`);
    check(`${name}: loop start equals loop end`, p.seam <= 2, `max channel difference ${p.seam}`);
    check(`${name}: accent renders as exact #DC795C`, p.accent > 50, `${p.accent} px`);
    if (cols) {
      const images = [];
      for (let i = 0; i < 8; i++) {
        await page.evaluate((t) => sketch.current.seek(t), i * 1.25);
        images.push((await page.screenshot()).toString('base64'));
      }
      const sheet = await browser.newPage({ viewport: { width: cols === 2 ? 1624 : 1540, height: 100 } });
      await sheet.setContent(`<body style="margin:0;padding:8px;background:#888;display:grid;gap:8px;grid-template-columns:repeat(${cols},1fr)">${images.map((x) => `<img style="width:100%;display:block" src="data:image/png;base64,${x}">`).join('')}`);
      await sheet.screenshot({ path: path.join(shots, `${name}-8-frames.png`), fullPage: true });
      const still = await open({ viewport: { width, height }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
      await still.screenshot({ path: path.join(shots, `${name}-still.png`) });
      await still.close(); await sheet.close();
    }
    await page.close();
  }

  const page = await open({ viewport: { width: 375, height: 667 } });
  const state = () => page.evaluate(() => ({ playing: sketch.current.playing, time: sketch.current.time }));
  const a = await state(); await page.waitForTimeout(700); const b = await state();
  check('plays by default', b.playing && b.time !== a.time);
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.waitForTimeout(100);
  const c = await state(); await page.waitForTimeout(400); const d = await state();
  check('reduced motion stops on one still, live', !d.playing && c.time === d.time && d.time === 7.75, `t=${d.time}`);
  await page.emulateMedia({ reducedMotion: 'no-preference' }); await page.waitForTimeout(300);
  check('playback resumes when the setting is turned off', (await state()).playing);
  await page.setViewportSize({ width: 1000, height: 600 }); await page.waitForTimeout(200);
  const size = await page.evaluate(() => [sketch.current.canvas.clientWidth, sketch.current.canvas.width, document.documentElement.scrollWidth]);
  check('resizes with its container', size.every((v) => v === 1000), size.join(', '));
  const gone = await page.evaluate(() => {
    let lost = 0;
    for (let i = 0; i < 24; i++) {
      const canvas = sketch.current.canvas; const gl = canvas.getContext('webgl2');
      sketch.current.dispose(); sketch.current.dispose();
      if (gl.isContextLost() && !canvas.isConnected && !sketch.current.playing) lost++;
      if (i < 23) sketch.current = sketch.mount();
    }
    return { lost, canvases: document.querySelectorAll('canvas').length };
  });
  check('24 mount/dispose cycles release every canvas and WebGL context', gone.lost === 24 && gone.canvases === 0, JSON.stringify(gone));
  await page.close();

  const repo = await open({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 }, '?palette=figma&t=7.75');
  await repo.screenshot({ path: path.join(shots, 'desktop-still-figma-palette.png') });
  check('no console errors or warnings', problems.length === 0, [...new Set(problems)].slice(0, 3).join(' | '));
  await browser.close(); server.close();
  fs.writeFileSync(path.join(__dirname, 'results.txt'), report.join('\n') + '\n');
  process.exitCode = failed ? 1 : 0;
})();
