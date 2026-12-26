// A weak connection must not leave the house without its colours (Avihai 25.12.2026). Usage: node tests/textures.mjs [--shots dir]
// slow: the first two requests of every image fail, then it must arrive by itself. dead: no image ever arrives: the stand-in colour shows, a button says so, and a tap brings them back.
import { createRequire } from 'module';
import { execSync } from 'child_process';
import http from 'http'; import fs from 'fs'; import path from 'path';
const require = createRequire(import.meta.url); let pw; try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); r.end(b); }); }).listen(0);
const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let bad = 0; const ok = (c, t) => { console.log(`  ${c ? 'OK' : 'FAIL'} ${t}`); if (!c) bad++; };
const run = async (name) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true }), seen = new Map(); let down = true;
  await page.route('**/assets/textures/**', (r) => { const u = r.request().url(), n = (seen.get(u) || 0) + 1; seen.set(u, n); return (name === 'dead' ? down : n <= 2) ? r.abort() : r.continue(); });
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html#open=last`); await page.waitForFunction('window.__ready', null, { timeout: 120000 });
  await page.evaluate(async () => { const s = (await (await fetch('data/config/systems.json')).json()).systems.find(q => q.view?.phone); __app.ui.flyTo3(s.view.phone); });
  const state = () => page.evaluate(async () => { const { textureState: s } = await import('./js/core/texload.js'); return [s.pending, s.failed.size]; });
  const done = () => page.waitForFunction(async () => { const { textureState: s } = await import('./js/core/texload.js'); return s.pending === 0; }, null, { timeout: 60000, polling: 500 }).then(() => true, () => false);
  const shot = async (n) => { if (shots) { await page.waitForTimeout(2500); await page.screenshot({ path: `${shots}/tex-${n}.png` }); } };
  if (name === 'slow') { ok(await done(), `${name}: every image arrived after failing twice (${seen.size} images)`); await shot('slow'); }
  else {
    ok(await page.waitForSelector('#texNote', { timeout: 60000 }).then(() => true, () => false), `${name}: the note with the button shows (${(await state())[1]} images missing)`); await shot('dead');
    down = false; await page.tap('#texNote'); ok(await done(), `${name}: one tap brings the images`); ok(!(await page.$('#texNote')), `${name}: the note is gone`); await shot('back');
  }
  const e = await page.evaluate(() => window.__errors); ok(!e.length, `${name}: no errors ${e.join(' | ').slice(0, 200)}`); await page.close();
};
await Promise.all([run('slow'), run('dead')]); await browser.close(); server.close(); console.log(bad ? 'textures: FAILED' : 'textures: OK'); process.exit(bad ? 1 : 0);
