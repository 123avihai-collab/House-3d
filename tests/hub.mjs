// the button "תוכניות" (js/ui/hub.js): every plan opens in a window over the house, a few together, full screen and back; what is closed; on a computer, a phone and the remote. Run: node tests/hub.mjs
import { createRequire } from 'module'; import http from 'http'; import fs from 'fs'; import path from 'path';
const require = createRequire(import.meta.url); let pw; try { pw = require('playwright'); } catch { pw = require(require('child_process').execSync('npm root -g').toString().trim() + '/playwright'); }
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png' };
const srv = http.createServer((q, r) => fs.readFile(path.join(root, decodeURIComponent(q.url.split('?')[0])), (e, b) => { r.writeHead(e ? 404 : 200, { 'Content-Type': T[path.extname(q.url.split('?')[0])] || 'application/octet-stream' }); r.end(b); })).listen(0);
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 1200, height: 800 } }), bad = []; let n = 0; const ok = (c, t) => { n++; if (!c) { bad.push(t); console.log('x', t); } };
p.on('pageerror', e => ok(false, 'page error: ' + e.stack)); p.on('console', m => m.type() === 'error' && ok(false, 'console: ' + m.text()));
await p.goto(`http://127.0.0.1:${srv.address().port}/index.html#open=last`); await p.waitForFunction(() => window.__ready === true, null, { timeout: 90000 });
p.setDefaultTimeout(12000); const S = process.env.SHOTS, shot = (n) => S && p.screenshot({ path: `${S}/${n}.png` }), at = (f, a) => p.evaluate(f, a), box = (q) => at((q) => { const r = document.querySelector(q)?.getBoundingClientRect(); return r && { x: r.left, y: r.top, w: r.width, h: r.height }; }, q);
// the parts stand alone: node tests/hub.mjs windows | closed | phone (none: all)
let r;
const part = (n) => !process.argv[2] || process.argv[2] === n;
if (part('windows')) {
await p.click('#plansBtn'); ok(await at(() => !!document.querySelector('.hub [data-plan="K-400"]')), 'the button opens the list'); ok(!(await at(() => document.querySelector('.mainbar [data-sec=plans]'))), 'the plans are no longer a tab of the panel');
ok(await at(() => __app.data.electricalCircuits.boards.every(b => document.querySelector(`.hub [data-plan="board-${b.id}"]`))), 'every board is in the list');
await p.click('.hub [data-plan="K-21"]'); await p.waitForSelector('.pl-host.win #pl-svg path'); await p.waitForTimeout(600); r = await box('.pl-host'); ok(r.w < 1000 && r.h < 780, 'the structural plan is a window'); ok(await at(() => document.querySelector('#pl-sheets .on, #pl-sheets [aria-current], #pl-sheets [aria-pressed=true]')?.textContent.includes('K-21') ?? true), 'on K-21'); await shot('hub-structure');
await p.click('.hub [data-plan=el-first]'); ok(await at(() => document.querySelector('.ep.win') && __app.ui.ePlan.floor === 'first'), 'the electrical plan beside it'); ok(await at(() => !!document.querySelector('.pl-host.win:not(.hidden)')), 'two plans together');
await p.click('.hub [data-plan=ac-roof]'); ok(await at(() => document.querySelector('.ep.hv.win') && __app.hvacPlan.floor === 'roof'), 'the air conditioning plan'); await shot('hub-three');
for (const k of ['electric', 'hvac', 'structure']) { const q = { electric: '.ep.win:not(.hv)', hvac: '.ep.hv.win', structure: '.pl-host.win' }[k]; await at((k) => document.querySelector(`[data-big=${k}]`).click(), k); r = await box(q); ok(r.w === 1200 && r.h === 800, `${k}: full screen (${r.w}×${r.h})`); await at((k) => document.querySelector(`[data-big=${k}]`).click(), k); r = await box(q); ok(r.w < 1000, `${k}: back to a window`); }
r = await box('.ep.hv.win'); await p.mouse.move(r.x + r.w / 2, r.y + 4); await at(() => { __app.ui.hub.front(__app.hvacPlan.box); }); await p.mouse.down(); await p.mouse.move(r.x + r.w / 2 + 60, r.y + 44, { steps: 4 }); await p.mouse.up(); const r2 = await box('.ep.hv.win'); ok(Math.abs(r2.x - r.x - 60) < 3 && Math.abs(r2.y - r.y - 40) < 3, 'a plan is dragged');
await at(() => { __app.hvacPlan.close(); __app.ui.ePlan.close(); }); await at(() => document.querySelector('.pl-host [data-model]').click()); ok(await at(() => !document.querySelector('.ep') && document.querySelector('.pl-host').classList.contains('hidden')), 'they close');
await at(() => __app.ui.openPlan('ground')); r = await box('.ep'); ok(r.w === 1200, 'from the electrical tab the plan is still the whole screen'); await at(() => __app.ui.ePlan.close());
await p.click('.hub [data-plan=el-lines]'); ok(await at(() => __app.ui.ePlan.mode === 'lines' && document.querySelector('.ep.win .lp-nav')), 'line by line'); await at(() => __app.ui.ePlan.close());
await p.click('.hub [data-plan="board-DB-F"]'); ok(await at(() => __app.ui.panelView.shown && __app.ui.panelView.board === 'DB-F'), 'a board'); await at(() => __app.ui.panelView.close());
await at(() => __app.ui.hub.close());
}
if (part('closed')) {
await p.click('#plansBtn'); await p.click('[data-hub=closed]'); ok(await at(() => __app.data.decisions.topics.length === document.querySelectorAll('.hub-t').length), 'every topic is listed'); await shot('hub-closed');
await p.click('[data-topic=windows] [data-t=mark]'); ok(await at(() => document.querySelector('[data-topic=windows]').classList.contains('closed')), 'closing a topic'); await p.click('[data-topic=windows] [data-t=mark]'); ok(await at(() => !document.querySelector('[data-topic=windows]').classList.contains('closed')), 'opening it again');
const hidden = await at(() => { const a = __app; a.viewer.paused = true; const bad = a.data.decisions.topics.filter(t => t.layers?.length).filter(t => { a.ui.hub.tab = 'closed'; a.ui.hub.open(); document.querySelector(`[data-topic=${t.id}] [data-t=show]`).click(); return !a.registry.items.some(i => t.layers.includes(i.tags.layer) && i.object.visible); }).map(t => t.id); a.viewer.paused = false; return bad; }); ok(!hidden.length, 'shown in the house: ' + hidden);
await at(() => __app.ui.hub.close());
}
if (part('phone')) {
await at(() => { __app.ui.hub.tab = 'plans'; });   // the part before it leaves the list on "what is closed"
await p.setViewportSize({ width: 360, height: 780 }); await p.waitForTimeout(300); ok(await at(() => { const r = document.getElementById('plansBtn').getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= 360 && document.documentElement.scrollWidth <= 361; }), 'the button on a phone'); await shot('hub-phone0');
await p.click('#plansBtn'); await p.click('[data-hub=plans]'); r = await box('.hub'); ok(r.w === 360 && r.h === 780, 'the list fills a phone'); await shot('hub-phone'); ok(await at(() => [...document.querySelectorAll('.hub button')].filter(b => b.offsetWidth).every(b => { const r = b.getBoundingClientRect(); return r.left >= -1 && r.right <= 361; })), 'nothing is cut');
await p.click('.hub [data-plan="K-11"]'); await p.waitForTimeout(700); r = await box('.pl-host'); ok(r.w === 360 && r.h === 780, 'a plan fills a phone'); await shot('hub-phone-plan'); await p.click('.pl-host [data-model]');
await p.click('#plansBtn'); await p.click('.hub [data-plan=ac-first]'); r = await box('.ep.hv'); ok(r.w === 360 && r.h === 780, 'the air conditioning plan fills a phone'); await p.click('.ep.hv .ep-x');
await p.setViewportSize({ width: 900, height: 900 }); await at(() => __app.ui.panelView.asRemote(true)); await p.click('#rbar [data-r=plans]'); r = await box('.hub'); ok(r.w === 900 && r.y === 52, 'the plans are a page of the remote'); await shot('hub-remote'); await p.click('.hub [data-plan=el-ground]'); ok(await at(() => document.querySelector('.ep').getBoundingClientRect().width === 900), 'a plan on the remote'); await p.click('.ep .ep-x');
await p.click('#rbar [data-r=operate]'); ok(await at(() => !document.querySelector('.hub')), 'another page of the remote'); await at(() => __app.ui.panelView.asRemote(false));
}
console.log(`plans button: ${n} checks, ${bad.length} failed`); await b.close(); srv.close(); process.exit(bad.length ? 1 : 0);
