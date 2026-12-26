// Headless smoke test: serves the site, loads it (desktop + phone), fails on any console error.
// Usage: node tests/smoke.mjs [--shots dir] [--only desktop|phone]   (--only: the two parts can run side by side)
import { createRequire } from 'module';
import { execSync } from 'child_process';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const { chromium, devices } = pw;
import http from 'http';
import fs from 'fs';
import path from 'path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const shotsDir = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.hdr': 'application/octet-stream' };
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(req.url.split('?')[0].split('#')[0]));
  const f = p.endsWith('/') ? path.join(p, 'index.html') : p;
  fs.readFile(f, (err, buf) => { if (err) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); res.end(buf); });
}).listen(0);
const port = server.address().port;
const url = `http://127.0.0.1:${port}/index.html#open=last`;

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let failed = false;
const results = {};
for (const [name, opts] of [['desktop', { viewport: { width: 1500, height: 900 } }], ['phone', devices['Pixel 7']]]) {
  if (process.argv.includes('--only') && process.argv[process.argv.indexOf('--only') + 1] !== name) continue;
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); if (m.type() === 'warning' && !/GPU stall|ReadPixels|swiftshader|Automatic fallback/i.test(m.text())) console.log(`[${name} warn]`, m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  page.on('requestfailed', r => errors.push('request failed: ' + r.url()));
  await page.goto(url);
  await page.waitForFunction(() => window.__ready === true || (window.__errors && window.__errors.length), null, { timeout: 120000 });
  await page.waitForTimeout(2500);
  const info = await page.evaluate(() => {
    const a = window.__app;
    return {
      errors: window.__errors,
      components: a.registry.items.length,
      visible: a.registry.items.filter(i => i.object.visible).length,
      layers: Object.keys(a.store.get().layers).length,
      sun: a.sun.last && { az: +a.sun.last.azimuth.toFixed(2), el: +a.sun.last.elevation.toFixed(2) },
      untagged: a.registry.items.filter(i => !i.tags.floor || !i.tags.system || !i.tags.stage).length,
    };
  });
  if (name === 'desktop') {
    // interactions: inspect, measure, note, section, undo/redo, walk
    const box = await page.locator('#viewport > canvas:not(#minimap)').boundingBox();
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    await page.mouse.click(cx, cy); await page.waitForTimeout(300);
    info.inspectShown = await page.evaluate(() => !document.getElementById('info').classList.contains('hidden'));
    await page.evaluate(() => window.__app.setTool('measure'));
    await page.mouse.click(cx - 80, cy); await page.mouse.click(cx + 80, cy + 30); await page.waitForTimeout(300);
    info.measures = await page.evaluate(() => window.__app.tools.measure.items.map(i => +i.d3.toFixed(3)));
    // measure snap: the longest straight edge of a roof parapet (K-41), clicked 6 px beside its corners, must snap to both
    // corners and give the source length (data/structure/floor-roof.json footprintITM) within 1 mm
    info.measureSnap = await (async () => {
      const t = await page.evaluate(() => {
        const a = window.__app, C = a.coords; let best = null;
        for (const w of a.data.floorRoof.walls) { const r = w.footprintITM; for (let i = 0; i < r.length; i++) { const P = r[i], Q = r[(i + 1) % r.length]; const L = Math.hypot(Q[0] - P[0], Q[1] - P[1]); if (!best || L > best.L) best = { L, P, Q, top: w.topRel, r }; } }
        const pa = C.toLocal(best.P[0], best.P[1], C.H0 + best.top), pb = C.toLocal(best.Q[0], best.Q[1], C.H0 + best.top), c = pa.clone().lerp(pb, 0.5);
        a.store.set({ stageIndex: a.data.tags.sequence.length - 1 }, { record: false });
        a.viewer.controls.target.copy(c); a.viewer.camera.position.set(c.x + 6, c.y + 14, c.z + 9); a.viewer.controls.update(); a.viewer.camera.updateMatrixWorld(); a.viewer.invalidate();
        a.setTool('measure'); const m = a.tools.measure; m.clearAll(); m.setOpt('snap', true); m.setOpt('ortho', false);
        const el = a.viewer.renderer.domElement.getBoundingClientRect();
        const sc = (v) => { const s = m.snapper.toScreen(v); return [s.x + el.left, s.y + el.top]; };
        // 6 px from the corner towards the middle of the parapet's top (a fixed +6 / -6 fell off the wall, onto beam B-2 behind it)
        const n = best.r.length, M = sc(C.toLocal(best.r.reduce((q, p) => q + p[0], 0) / n, best.r.reduce((q, p) => q + p[1], 0) / n, C.H0 + best.top));
        const near = ([x, y]) => { const d = Math.hypot(M[0] - x, M[1] - y); return [x + 6 * (M[0] - x) / d, y + 6 * (M[1] - y) / d]; };
        return { L: best.L, pts: [near(sc(pa)), near(sc(pb))] };
      });
      await page.waitForTimeout(600);
      for (const [x, y] of t.pts) { await page.mouse.move(x, y); await page.waitForTimeout(80); await page.mouse.click(x, y); await page.waitForTimeout(150); }
      const r = await page.evaluate(() => { const it = window.__app.tools.measure.items[0]; return it && { d3: it.d3, k: it.ka + '/' + it.kb, dy: it.dy }; });
      await page.evaluate(() => { window.__app.tools.measure.clearAll(); window.__app.setTool('inspect'); });
      return r && Math.abs(r.d3 - t.L) < 0.001 && r.k === 'vertex/vertex' ? 'ok' : JSON.stringify({ src: t.L, r });
    })();
    if (info.measureSnap !== 'ok') errors.push('measure snap: ' + info.measureSnap);
    // smart measure (Avihai 09.11): a wall off the house axes (PW3, 4.9°) – corner to corner in "element" axes = its length
    // along itself (named "אורך", width ~0), and 📦 element box = length × thickness × height of the source
    info.measureElement = await (async () => {
      const t = await page.evaluate(() => {
        const a = window.__app, C = a.coords; const w = a.data.perimeter.walls.find(x => x.id === 'PW3'); const r = w.ringITM;
        let b = null; for (let i = 0; i < r.length; i++) { const P = r[i], Q = r[(i + 1) % r.length]; const L = Math.hypot(Q[0] - P[0], Q[1] - P[1]); if (!b || L > b.L) b = { L, P, Q }; }
        const pa = C.toLocal(b.P[0], b.P[1], C.H0 + w.topRel), pb = C.toLocal(b.Q[0], b.Q[1], C.H0 + w.topRel), c = pa.clone().lerp(pb, 0.5);
        a.store.set({ stageIndex: a.data.tags.sequence.length - 1 }, { record: false });
        a.viewer.controls.target.copy(c); a.viewer.camera.position.set(c.x - 9, c.y + 12, c.z + 8); a.viewer.controls.update(); a.viewer.camera.updateMatrixWorld(); a.viewer.invalidate();
        a.setTool('measure'); const m = a.tools.measure; m.clearAll(); m.setOpt('snap', true); m.setOpt('ortho', false); m.setOpt('axes', 'element');
        const el = a.viewer.renderer.domElement.getBoundingClientRect(); const sc = (v) => { const s = m.snapper.toScreen(v); return [s.x + el.left, s.y + el.top]; };
        const item = a.registry.items.find(i => i.meta.id === 'PW3' || /PW3/.test(i.meta.name || ''));
        const u = [(b.Q[0] - b.P[0]) / b.L, (b.Q[1] - b.P[1]) / b.L], al = w.ringITM.map(q => (q[0] - b.P[0]) * u[0] + (q[1] - b.P[1]) * u[1]);   // mitred corners: the box is as long as the outline along the wall
        return { L: b.L, Lbox: Math.max(...al) - Math.min(...al), pts: [sc(pa), sc(pb)], mid: sc(C.toLocal(w.ringITM.reduce((q, p) => q + p[0], 0) / w.ringITM.length, w.ringITM.reduce((q, p) => q + p[1], 0) / w.ringITM.length, C.H0 + w.topRel)), th: w.thickness_m, h: w.topRel - w.bottomRel, hasItem: !!item };
      });
      await page.waitForTimeout(600);
      // 5 px from each corner towards the other one (along the wall top)
      const [[x0, y0], [x1, y1]] = t.pts; const L = Math.hypot(x1 - x0, y1 - y0) || 1; const ux = (x1 - x0) / L * 5, uy = (y1 - y0) / L * 5;
      // and 3 px off the edge towards the middle of the top (exactly on the outer edge the ray can miss the wall)
      const m = [t.mid[0] - (x0 + x1) / 2, t.mid[1] - (y0 + y1) / 2], ml = Math.hypot(...m) || 1, nx = m[0] / ml * 3, ny = m[1] / ml * 3;
      for (const [x, y] of [[x0 + ux + nx, y0 + uy + ny], [x1 - ux + nx, y1 - uy + ny]]) { await page.mouse.move(x, y); await page.waitForTimeout(80); await page.mouse.click(x, y); await page.waitForTimeout(150); }
      const r = await page.evaluate(() => { const m = window.__app.tools.measure; const it = m.items[0]; return it && { what: it.what, first: m.items[0]?.A, dx: Math.abs(it.dx), dy: Math.abs(it.dy), d3: it.d3, k: it.ka + '/' + it.kb }; });
      const bx = await page.evaluate(() => { const a = window.__app, m = a.tools.measure; const item = a.registry.items.find(i => i.meta.id === 'PW3' || /PW3/.test(i.meta.name || ''));
        let mesh = null; item.object.traverse(o => { if (!mesh && o.isMesh) mesh = o; }); m.measureElement({ object: mesh }); const it = m.items[m.items.length - 1];
        const res = it?.box && { l: it.box.l, w: it.box.w, h: it.box.h }; m.clearAll(); m.setOpt('axes', 'element'); a.setTool('inspect'); return res; });
      const ok = r && r.what === 'אורך' && Math.abs(r.dx - t.L) < 0.001 && r.dy < 0.001 && bx && Math.abs(bx.l - t.Lbox) < 0.005 && Math.abs(bx.w - t.th) < 0.005;
      return ok ? 'ok' : JSON.stringify({ src: { L: t.L, th: t.th, h: t.h }, r, bx });
    })();
    if (info.measureElement !== 'ok') errors.push('measure element: ' + info.measureElement);
    await page.evaluate(() => window.__app.setTool('note'));
    await page.mouse.click(cx, cy + 20);
    await page.fill('.modal textarea', 'בדיקה אוטומטית'); await page.click('.modal .primary');
    info.notes = await page.evaluate(() => window.__app.store.get().notes.length);
    await page.evaluate(() => { const a = window.__app; a.store.set({ section: { ...a.store.get().section, hOn: true, hLevel: 0.2 } }); });
    info.clipPlanes = await page.evaluate(() => window.__app.viewer.renderer.clippingPlanes.length);
    // section fill: cut solids get a back-face cap twin coloured by kind; the stage bar's "גובה קיר" row follows the cut
    info.sectionFill = await page.evaluate(() => { const S = window.__app.tools.section; const row = document.querySelector('.stg-cut');
      return { caps: S.helpers.length, shown: S.helpers.filter(c => c.visible).length, row: !!row && !row.classList.contains('hidden'), floors: S.wallFloors().length }; });
    // the six cut states + the provisional dropped ceiling (editable)
    info.cutPresets = await page.evaluate(() => { const a = window.__app, S = a.tools.section, W = a.data.display.sectionCut.wallCut;
      return { n: W.presets.length, ground: W.presets.map(p => S.presetLevel('ground', p)).filter(v => v != null).length, drop: a.modules.finishes?.dropHeight('ground') }; });
    // plan view (straight down, narrow fov) and back; black fills
    info.planView = await page.evaluate(() => { const a = window.__app, c = a.viewer.camera, P0 = c.position.clone(), T0 = a.viewer.controls.target.clone(); a.nav.planView(true); const t = a.viewer.controls.target, d = c.position.clone().sub(t);
      const r = { fov: c.fov, tilt: Math.atan2(Math.hypot(d.x, d.z), d.y) * 180 / Math.PI }; a.nav.planView(false); r.back = c.fov; c.position.copy(P0); a.viewer.controls.target.copy(T0); a.viewer.controls.update();
      a.store.set({ section: { ...a.store.get().section, mono: true } }, { record: false }); r.mono = a.tools.section.kinds.every(k => k.cap.color.getHexString() === a.data.display.sectionCut.mono.color.slice(1));
      a.store.set({ section: { ...a.store.get().section, mono: false } }, { record: false }); return r; });
    if (info.planView.tilt > 0.01 || info.planView.fov >= info.planView.back || !info.planView.mono) throw new Error('plan view ' + JSON.stringify(info.planView));
    if (info.cutPresets.ground !== info.cutPresets.n || info.cutPresets.drop == null) throw new Error('cut presets ' + JSON.stringify(info.cutPresets));
    if (!info.sectionFill.caps || info.sectionFill.shown !== info.sectionFill.caps || !info.sectionFill.row || !info.sectionFill.floors) throw new Error('section fill ' + JSON.stringify(info.sectionFill));
    await page.evaluate(() => { window.__app.store.undo(); window.__app.store.undo(); });
    info.afterUndo = await page.evaluate(() => ({ notes: window.__app.store.get().notes.length, clip: window.__app.viewer.renderer.clippingPlanes.length }));
    await page.evaluate(() => window.__app.store.redo());
    info.afterRedo = await page.evaluate(() => window.__app.store.get().notes.length);
    await page.evaluate(() => window.__app.nav.startWalk()); await page.keyboard.down('KeyW'); await page.waitForTimeout(700); await page.keyboard.up('KeyW');
    info.walkEyeAboveGround = await page.evaluate(() => { const a = window.__app; const c = a.viewer.camera.position; const g = a.nav.groundAt(c.x, c.z, c.y + 5); a.nav.stopWalk(); return g == null ? null : +(c.y - g).toFixed(3); });
    for (const t of ['layers', 'floors', 'sun', 'section', 'tools', 'nav', 'notes', 'electric', 'settings']) await page.evaluate((t) => window.__app.ui.openTab(t), t);
    // electrical (ח7): every point is on a line, the chases show only from the electrical step on, a breaker shows its line alone
    info.electric = await page.evaluate(() => { const a = window.__app, C = a.data.electricalCircuits, S = a.registry.stepById('electricalRough'), keep = structuredClone(a.store.get()), R = a.registry.items, wall = R.find(i => i.meta.id === C.chases.find(c => c.floor === 'ground').wall && i.meta.variant?.show !== 'changed');
      const shown = () => { let n = 0; wall.object.traverse(o => { if (o.isInstancedMesh && o.visible) n += o.count; }); return n; }; a.store.set({ stageIndex: S - 1 }, { record: false }); const before = shown(); a.store.set({ stageIndex: S }, { record: false }); const cut = shown(), lines = new Set(R.filter(i => i.meta.kind === 'elLine' && i.object.visible).map(i => i.meta.line)).size;
      a.ui.openTab('electric'); const br = [...document.querySelectorAll('.elboard .elbr')], t = br.find(b => b.firstChild.textContent === 'L1'); t.click(); const alone = [...new Set(R.filter(i => i.meta.kind === 'elLine' && i.object.visible).map(i => i.meta.line))].join();
      const on = new Set(C.lines.flatMap(l => l.points)), lost = a.data.electricalPoints.points.filter(p => !on.has(p.id)).length; a.store.set(keep, { record: false }); return { before, cut, lines, alone, tiles: br.length, breakers: C.boards.find(b => b.id === 'MDB').breakers, lost, failed: C.summary.failed }; });
    { const e = info.electric; if (!(e.cut > e.before) || e.alone !== 'L1' || e.lost || e.failed || e.lines < 40 || e.tiles <= e.breakers) errors.push('electric: ' + JSON.stringify(e)); }
    // outside: every zone has its lamps, only 12V near the water, the two small boards hang where they should
    info.outdoor = await page.evaluate(() => { const a = window.__app, C = a.data.electricalCircuits, P = a.data.electricalPoints.points.filter(p => p.zone.startsWith('X-')), T = a.tools.control, line = Object.fromEntries(C.lines.flatMap(l => l.points.map(i => [i, l]))), L = a.ui.panelView.live, items = new Set(a.registry.items.filter(i => i.meta.kind === 'elPoint').map(i => i.meta.id));
      return { zones: new Set(P.map(p => p.zone)).size, drawn: P.every(p => items.has(p.id)), pool: P.filter(p => p.zone === 'X-POOL').every(p => line[p.id].cls === 'lv' && line[p.id].panel === 'DB-PL'), bar: C.boards.length + C.lines.filter(l => l.id === 'Y6').length, fronts: a.modules.electrical.boards.fronts.every(f => f.ready), ways: a.modules.electrical.boards.ways, low: L.path('PL-1').join(), rooms: T.rooms.filter(r => r.z.floor === 'site' && r.lamps.length).length }; });
    { const e = info.outdoor; if (e.zones !== 7 || !e.drawn || !e.pool || e.bar !== 8 || !e.fronts || e.ways !== 4 || !/P-3.*PL-1$/.test(e.low) || e.rooms !== 4 /* the house, the whole wall, the pergola, the pool */) errors.push('outdoor: ' + JSON.stringify(e)); }
    // the live board: who feeds whom, a leak drops one RCD, everything on drops the house and not the units, a lever in the picture works
    info.elLive = await page.evaluate(() => { const a = window.__app, C = a.data.electricalCircuits, P = a.ui.panelView, L = P.live, keep = structuredClone(a.store.get()), on = (id) => L.now().live.has(id); P.open('MDB'); const el = document.getElementById('pv');
      const drawn = C.boards.map(b => { P.board = b.id; P.draw(); return b.layout.every(e => el.querySelector(`[data-id="${e.id}"]`)); }).every(Boolean), start = C.lines.every(l => !L.N.has(l.id) || on(l.id)), path = L.path('L1').join(), unit = L.path('U1-L').includes('QH'), pool = L.path('P-1').includes('Q0'); P.board = 'MDB'; P.draw();
      const hit = () => el.querySelector('[data-id="L2"] [data-lever] rect').dispatchEvent(new MouseEvent('click', { bubbles: true })); hit(); const lever = !on('L2') && on('L1') && P.sel === 'L2' && !el.querySelector('.pv-card'); el.querySelector('[data-pv=more]').click(); const more = !!el.querySelector('.pv-card'); el.querySelector('[data-pv=more]').click(); L.reset(); const leak = L.fault('L1', 'leak') === 'RCD-1' && !on('L2') && on('K1'); L.reset(); L.act({ scn: 'full' }); const full = L.state().trip.join() + !on('L1') + on('U1-L'); L.reset(); L.fault('QH', 'short'); const apart = !on('L1') && on('U1-L') && on('U2-L'); L.reset(); L.act({ conn: false }); const cut = L.now().live.size;
      P.close(); const closed = !L.state().on; a.store.set(keep, { record: false }); return { drawn, start, path, unit, pool, lever: lever && more, leak, full, apart, cut, closed }; });
    { const e = info.elLive; if (!e.drawn || !e.start || e.path !== 'STREET,MT,QP,QH,Q0,RCD-1,L1' || e.unit || !e.pool || !e.lever || !e.leak || !e.apart /* a fault in the house leaves both units on */ || e.full !== 'QPtruefalse' /* everything at once: with the kitchen of unit 2 the main breaker of the street falls first (#302) */ || e.cut || !e.closed) errors.push('live board: ' + JSON.stringify(e)); }
    // the board as a floating window: no breaker moves the camera or hides anything. The remote: what a page of the same person switches happens here, a stranger's does not
    info.elRemote = await page.evaluate(async () => { const a = window.__app, P = a.ui.panelView, K = P.link, keep = structuredClone(a.store.get()), win = { ...P.win }, el = document.getElementById('pv'), cam = () => a.viewer.camera.position.toArray().map(x => x.toFixed(4)).join(), wait = (ms) => new Promise(r => setTimeout(r, ms));
      const f0 = JSON.stringify(keep.floors) + keep.stageIndex, c0 = cam(); P.win.float = true; P.open('MDB'); const p0 = [...a.viewer.camera.position.toArray(), ...a.viewer.controls.target.toArray()], sh0 = a.tools.control.shutters.map(o => o.target), float = document.body.classList.contains('pv-float') && el.getBoundingClientRect().width < innerWidth;
      el.querySelector('[data-id="L1"] [data-lever] rect').dispatchEvent(new MouseEvent('click', { bubbles: true })); await wait(500);
      const S = a.store.get(), still = cam() === c0 && JSON.stringify(S.floors) + S.stageIndex === f0 && S.elLive.off.join() === 'L1' && !S.elCircuit; P.close(); P.live.reset(); P.live.stop();
      const old = window.claude; let cb, sent; window.claude = { use: async (n) => n !== 'room' ? null : ({ presence: async (p) => { sent = p.board; }, onPeers: (f) => { cb = f; }, onConnection: (f) => f(true) }) }; await K.start(); window.claude = old;
      const say = (d, me = true) => cb({ peers: [{ isMe: me, sameTab: false, kind: 'viewer', presence: { board: { id: 'far', remote: true, v: 0, by: 'far', ...d } } }] }), T = a.tools.control;
      say({ v: 50, view: { stageIndex: 3 } }, false); const stranger = !K.on && a.store.get().stageIndex !== 3; say({}); const joined = K.on && sent.v > 0 && !!sent.mot;
      const view = { ...K.view(), stageIndex: 20, floors: { first: { visible: false }, nope: { visible: false } }, layers: { lighting: true, '<b>': true }, elLive: { on: true, conn: true, scn: 'normal', off: ['L2', '<b>', 7], trip: [] }, notes: [{ t: 1 }] }, mot = K.motors(); mot.sh = mot.sh.map(() => 1); say({ v: 90, view, mot, cam: [5, 9, 5, 0, 1, 0], cv: 90, cb: 'far' });
      const s = a.store.get(), far = s.stageIndex === 20 && !s.floors.first.visible && !s.floors.nope && !('<b>' in s.layers) && s.elLive.off.join() === 'L2' && s.notes.length === keep.notes.length && T.shutters.every(o => o.target === 1) && K.camera().join() === '5,9,5,0,1,0', badge = !document.getElementById('pvLink').classList.contains('hidden');
      K.settle(); say({ v: 91, view, mot, cam: [9, 9, 9, 0, 0, 0], cv: 3, cb: 'far' }); const own = K.camera().join() === '5,9,5,0,1,0' && document.body.classList.contains('house-only') === false && getComputedStyle(document.getElementById('toolbar')).display !== 'none';
      a.store.set({ stageIndex: 21 }); const back = sent.v > 91 && sent.view.stageIndex === 21 && JSON.stringify(sent).length < 4000; cb({ peers: [] }); const gone = !K.on; document.querySelector('#pvLink button').click(); K.goal = null; a.viewer.camera.position.fromArray(p0.slice(0, 3)); a.viewer.controls.target.fromArray(p0.slice(3)); P.live.reset(); P.live.stop(); P.win = win; a.store.set(keep, { record: false }); T.shutters.forEach((o, n) => { o.target = o.t = sh0[n]; }); return { float, still, stranger, joined, far, own, badge, back, gone }; });
    if (Object.values(info.elRemote).some(v => !v)) errors.push('floating board / remote: ' + JSON.stringify(info.elRemote));
    // the cabinet in the display tab: a kind shows only its lamps, switches and cables; a lever hides a line; a name marks the line, its rooms and its place in the board; done = all back
    info.elCabinet = await page.evaluate(() => { const a = window.__app, S = a.store, keep = structuredClone(S.get()), X = a.modules.electrical.circuits, q = (s) => document.querySelector('#panel .elshow ' + s), signs = () => a.viewer.scene.getObjectByName('elSigns').children.length;
      a.ui.openTab('control'); document.querySelector('#panel [data-subject=el]').open = true; const all = X.C.boards.every(b => { q(`[data-board="${b.id}"]`).click(); return b.groups.flatMap(g => g.circuits).every(c => q(`[data-cb="${c.id}"]`)); }); q('[data-board=MDB]').click(); const cam = () => a.viewer.camera.position.toArray().join() + JSON.stringify(S.get().floors) + S.get().stageIndex, c0 = cam(); q('[data-kind=light]').click();
      const on = new Set(X.KINDS.find(k => k.id === 'light').ids.flatMap(i => X.pointsOf(i).map(p => p.id))), pts = a.registry.items.filter(i => i.meta.kind === 'elPoint' && i.object.visible).map(i => i.meta.id), only = pts.length > 0 && pts.every(i => on.has(i)), sw = X.KINDS[1].ids.flatMap(i => X.pointsOf(i)).filter(p => p.role === 'switch').length > 0;
      q('[data-cb=L3] .cb-lev').click(); const lever = !S.get().elShow.includes('L3') && S.get().elShow.includes('L2'); q('[data-cb=L3] .cb-name').click(); const one = S.get().elCircuit === 'L3' && signs() >= 6 && a.viewer.scene.getObjectByName('elFocus')?.material.depthTest === true && !!q('.cb-card .elplans svg'); q('[data-cb=L3] .cb-name').click(); const back = !S.get().elCircuit && signs() === 0, still = cam() === c0;
      [...document.querySelectorAll('#panel .cb-all button')].at(-1).click(); const done = !S.get().elShow && S.get().floors.ground.opacity === 1; S.set(keep, { record: false }); return { all, only, sw, lever, one, back, done, still }; });
    if (Object.values(info.elCabinet).some(v => !v)) errors.push('electric cabinet: ' + JSON.stringify(info.elCabinet));
    info.exportOk = await page.evaluate(() => JSON.parse(window.__app.store.exportJson()).app === 'house3d-5187');
    // the marks, the neighbours and the other streets are off when the model opens, the street in front is on (Avihai 26.12.2026), and every "not verified" row finds its element (Avihai 23.12.2026)
    const un = await page.evaluate(() => { const P = window.__app.proposals; const s = window.__app.store.get(), off = window.__app.data.layers.subjects.filter(x => ['marks', 'neighbors'].includes(x.id)).flatMap(x => x.rows.flatMap(r => r.layers)); return { off: !s.proposals && !s.quality.houseAxes && [...off, 'street', 'streetFurniture'].every(i => s.layers[i] === false) && s.layers.frontStreet === true, lost: P.unsure.filter(u => u.marks.some(k => !(window.__app.registry.pending || []).some(d => d.layers.includes(k.layer)) && !window.__app.registry.items.some(i => String(i.meta.id) === k.id && i.tags.layer === k.layer))).map(u => u.id) }; });
    if (!un.off || un.lost.length) errors.push('red marks: ' + JSON.stringify(un));
    // proposals layer (js/tools/proposals.js): plan mode = no waiting change and no red mark; proposals mode = the red ones;
    // approved = joins the plan (shown in plan mode, not red); rejected = never shown
    info.ownerChange = await page.evaluate(() => {
      const a = window.__app, P = a.proposals; if (!P?.list.length) return 'none';
      const L = { ...a.store.get().layers }; for (const k in L) L[k] = true;
      const vis0 = (show) => a.registry.items.filter(i => i.meta.variant?.change === 'OC-3' && i.meta.variant.show === show && i.object.visible).length;
      a.store.set({ stageIndex: a.data.tags.sequence.length - 1, layers: L, proposals: false, proposalShow: {} });
      const stair = [vis0('changed'), vis0('original')]; a.store.set({ proposalShow: { 'OC-3': false } }); stair.push(vis0('changed'), vis0('original')); a.store.set({ proposalShow: {} });   // decided: concrete also in plan mode, floating only by the switch
      const red = new Set([a.display.framing.ownerChangeColor, a.display.framing.ownerChangeRemovedColor].map(c => parseInt(c.slice(1), 16)));
      const redShown = () => { let n = 0; for (const it of a.registry.items) { if (!it.object.visible || !it._oc?.id) continue;
        it.object.traverse(o => { if (o.visible && o.material && !Array.isArray(o.material) && o.material.color && red.has(o.material.color.getHex())) n++; });
        n += it._oc.labels.filter(o => !o.userData.ocHide).length; } return n; };
      const vis = (id, show) => a.registry.items.filter(i => i.meta.variant?.change === id && i.meta.variant.show === show && i.object.visible).length;
      const plan = { red: redShown(), oc4c: vis('OC-4', 'changed'), oc4o: vis('OC-4', 'original'), oc12o: vis('OC-12', 'original') };
      a.store.set({ proposals: true });
      const prop = { red: redShown(), oc4c: vis('OC-4', 'changed'), oc4o: vis('OC-4', 'original'), oc12o: vis('OC-12', 'original') };
      a.store.set({ proposalShow: { 'OC-4': false } });
      const one = { oc4c: vis('OC-4', 'changed'), oc4o: vis('OC-4', 'original') };
      a.store.set({ proposals: false, proposalShow: {} });
      P.live['OC-4'] = 'approved'; a.registry.apply(a.store.get());
      const appr = { oc4c: vis('OC-4', 'changed'), oc4o: vis('OC-4', 'original'), red: redShown() };
      P.live['OC-4'] = 'rejected'; a.store.set({ proposals: true });
      const rej = { oc4c: vis('OC-4', 'changed'), oc4o: vis('OC-4', 'original') };
      delete P.live['OC-4']; a.store.set({ proposals: false });
      // the concrete stair is painted red with the marks, and only with them (26.12.2026)
      { const it = a.registry.items.find(i => i.meta.variant?.change === 'OC-3' && i.meta.variant.show === 'changed' && i.tags.layer === 'stairsProposal'), n = () => { let k = 0; it.object.traverse(o => { if (o.isMesh && o.visible && red.has(o.material?.color?.getHex())) k++; }); return k; }; a.store.set({ proposals: true }); const on = n(); a.store.set({ proposals: false }); if (!on || n()) return 'concrete stair red ' + [on, n()]; }
      const r = { plan, prop, one, appr, rej, stair };
      const ok = stair[0] > 0 && stair[1] === 0 && stair[2] === 0 && stair[3] > 0 && plan.red === 0 && plan.oc4c === 0 && plan.oc4o > 0 && plan.oc12o === 0 && prop.red > 0 && prop.oc4c > 0 && prop.oc4o === 0 && prop.oc12o > 0
        && one.oc4c === 0 && one.oc4o > 0 && appr.oc4c > 0 && appr.oc4o === 0 && appr.red === 0 && rej.oc4c === 0 && rej.oc4o > 0;
      return ok ? 'ok' : JSON.stringify(r);
    });
    if (info.ownerChange !== 'ok' && info.ownerChange !== 'none') errors.push('proposals layer: ' + info.ownerChange);
    // per-layer label switch: piles stay visible, their labels hide
    info.labelsOff = await page.evaluate(() => {
      const a = window.__app; a.store.set({ stageIndex: a.data.tags.sequence.findIndex(s => s.id === 'pilesBasement'), labelsOff: { piles: true } });
      const it = a.registry.items.filter(i => i.tags.layer === 'piles' && i.meta.kind === 'pile');
      let lab = 0; it.forEach(i => i.object.traverse(o => { if (o.isCSS2DObject && o.visible) lab++; }));
      const vis = it.filter(i => i.object.visible).length; a.store.undo();
      return vis > 0 && lab === 0 ? 'ok' : JSON.stringify({ vis, lab });
    });
    if (info.labelsOff !== 'ok') errors.push('labels switch: ' + info.labelsOff);
    // construction steps: ground-floor walls appear only after the ground-floor slab, the ceiling after the walls
    info.sequence = await page.evaluate(() => {
      const a = window.__app, seq = a.data.tags.sequence, idx = id => seq.findIndex(s => s.id === id);
      const vis = (layer) => a.registry.items.filter(i => i.tags.layer === layer && i.object.visible).length;
      const at = (id) => { a.store.set({ stageIndex: idx(id) }); return { slab: vis('groundSlab'), walls: vis('groundWalls'), ceil: vis('groundCeiling') }; };
      const r = { slab: at('groundSlab'), walls: at('groundWalls'), ceil: at('groundCeiling') }; a.store.undo(); a.store.undo(); a.store.undo();
      return r.slab.slab > 0 && r.slab.walls === 0 && r.walls.walls > 0 && r.walls.ceil === 0 && r.ceil.ceil > 0 ? 'ok' : JSON.stringify(r);
    });
    if (info.sequence !== 'ok') errors.push('construction sequence: ' + info.sequence);
    // load path: nothing appears before what it stands on (walls / columns -> the beam, wall or column under them; the
    // K-21 beams no later than the ground slab; every component on some step)
    info.loadPath = await page.evaluate(() => {
      const a = window.__app, R = a.registry, bad = [];
      const byId = {}; for (const it of R.items) if (it.meta.id && it.meta.kind !== 'ghost') (byId[it.meta.id] ||= []).push(it);
      const step = (it) => R.range(it.tags)[0];
      for (const it of R.items) {
        const [from, to] = R.range(it.tags);
        if (from < 0 || to < from) { if (it.meta.kind !== 'ghost' || from < 0) bad.push(`${it.meta.id || it.meta.name}: no step (${from}..${to})`); continue; }
        const on = (it.meta.rows || []).find(r => r[0] === 'יושב על')?.[1] || '';
        const m = on.match(/^(?:קורה|עמוד|קיר) ([A-Z]+-?\d+[A-Z]?)/);
        if (m && byId[m[1]]) { const s = Math.min(...byId[m[1]].map(step)); if (s > from) bad.push(`${it.meta.id} (שלב ${from}) על ${m[1]} (שלב ${s})`); }
      }
      const gs = (byId.GS1 || []).map(step)[0];
      for (const it of R.items) if (['groundFloorBeams', 'ceilingBeams'].includes(it.tags.layer) && it.meta.kind !== 'ghost' && step(it) > gs && !it.tags.step) bad.push(`${it.meta.id} after GS1`);
      return bad.length ? bad.slice(0, 12).join(' | ') : 'ok';
    });
    if (info.loadPath !== 'ok') errors.push('load path: ' + info.loadPath);
    // walk mode stands on the ground-floor slab (not in the basement below it)
    info.walk = await page.evaluate(() => {
      const a = window.__app, v = a.viewer, C = a.display.camera;
      a.store.set({ stageIndex: a.data.tags.sequence.length - 1 });
      const gs = a.data.floorGround.slab.find(s => s.id === 'GS1');
      const r = gs.footprintITM; const c = r.reduce((s, p) => [s[0] + p[0] / r.length, s[1] + p[1] / r.length], [0, 0]);
      // a point of GS1 away from walls: the centroid if it is inside, else the first vertex pulled inward
      const t = a.coords.toLocal(c[0], c[1], a.coords.H0 + gs.topRel);
      v.camera.position.set(t.x, t.y + 1.5, t.z + 0.01); v.camera.lookAt(t); v.camera.updateMatrixWorld();
      a.nav.startWalk(); const eye = v.camera.position.y - (a.coords.H0 - a.coords.H0); a.nav.stopWalk();
      const feetRel = eye - C.eyeHeight_m - (a.coords.toLocal(c[0], c[1], a.coords.H0).y);
      a.store.undo();
      return Math.abs(feetRel - gs.topRel) < 0.06 || feetRel > gs.topRel ? 'ok' : `feet ${feetRel.toFixed(2)} vs GS1 ${gs.topRel}`;
    });
    if (info.walk !== 'ok') errors.push('walk on slab: ' + info.walk);
    // panel (11.11): every tab has a main button; a saved view never "resets" when a layer is added later; the two
    // waterproofing layers are separate; the left toolbar has no pipe / section button and 📝 = edit mode
    info.panel = await page.evaluate(async () => {
      const a = window.__app, U = a.ui, P = a.prefs, bad = [];
      for (const [id] of U.tabs) { U.openTab(id); if (!document.querySelector(`.mainbar button.on`) || U.tab !== id) bad.push('tab ' + id); }
      if (U.sectionOf('sun').id !== 'view' || U.sectionOf('fixes').id !== 'review' || U.sectionOf('finishes').id !== 'data') bad.push('sections');
      // control centre (22.12.2026): one switch per subject, every layer listed exactly once, a subject switch hides and brings back its layers
      U.openTab('layers'); const steps = [...document.querySelectorAll('.cc .cc-step')], K = { ...a.store.get().layers };
      if (U.tab !== 'control' || steps.length < 8 || steps.some(d => d.querySelectorAll('summary input').length !== 1)) bad.push('control centre');
      const names = [...document.querySelectorAll('.cc .cc-step label[data-layers]')].flatMap(e => e.dataset.layers.split(' ')), all = a.data.layers.groups.filter(g => g.implemented).flatMap(g => g.layers.filter(l => l.implemented !== false && U.layerSteps()[l.id] != null).map(l => l.id));
      if (all.some(n => names.filter(x => x === n).length !== 1)) bad.push('layer missing or twice: ' + all.filter(n => names.filter(x => x === n).length !== 1));
      // one tap clears a subject and the next brings back exactly what was shown (22.12.2026): soil, neighbours, street
      for (const [sid, L] of [['earth', 'topoPlanned excavation backfill shoring'], ['neighbors', 'neighborLots neighborSheet04'], ['street', 'frontStreet street']]) {
        const box = () => document.querySelector(`.cc [data-subject="${sid}"] summary input`), vis = () => a.registry.items.filter(i => i.object.visible && L.split(' ').includes(i.tags.layer)).length;
        if (!box().checked) box().click(); const n0 = vis(), l0 = JSON.stringify(a.store.get().layers); box().click(); if (!n0 || vis()) bad.push(sid + ' off ' + n0 + '/' + vis());
        box().click(); if (JSON.stringify(a.store.get().layers) !== l0) bad.push(sid + ' back on');
      }
      a.store.set({ layers: K }, { record: false });
      // basement alone: the beams over it stay, and "רק שלד" leaves concrete only
      const F0 = a.store.get().floors; a.store.set({ floors: Object.fromEntries(Object.entries(F0).map(([k, f]) => [k, { ...f, visible: k === 'unit' }])) }, { record: false });
      if (!a.registry.items.some(i => i.object.visible && i.tags.layer === 'ceilingBeams') || a.registry.items.some(i => i.object.visible && i.tags.layer === 'groundSlab')) bad.push('basement frame');
      a.store.set({ floors: F0, systemFilter: a.data.tags.skeletonSystems }, { record: false }); if (a.registry.items.some(i => i.object.visible && (i.tags.system !== 'structure' || /^perimeterWalls/.test(i.tags.layer)))) bad.push('skeleton only');
      a.store.set({ systemFilter: null }, { record: false }); U.refreshPanel();
      // rows of the skeleton and of the plot stand in the order of construction (22.12.2026)
      const main = (v) => v.length ? [...new Set(v)].sort((p, q) => v.filter(x => x === q).length - v.filter(x => x === p).length || p - q)[0] : Infinity;   // the step most of the row's parts are built in
      for (const sid of ['frame', 'yard']) {
        const st = a.data.layers.subjects.find(x => x.id === sid).rows.map(r => [r.label, main(a.registry.items.filter(i => r.layers.includes(i.tags.layer)).map(i => a.registry.range(i.tags)[0]))]).filter(([l, n]) => isFinite(n) && !/זמניות|מדרגות לקומה/.test(l));
        st.forEach(([l, n], i) => { if (i && n < st[i - 1][1]) bad.push(`order ${l} ${n + 1} after ${st[i - 1][1] + 1}`); });
      }
      // the X / Y / Z icon has its switch; a click marks the whole element and a new click / hiding it clears the mark
      const ax = () => document.querySelector('.cc [data-quality="houseAxes"] input'); if (a.frame.icon.visible) bad.push('axes on at open'); ax().click(); if (!a.frame.icon.visible) bad.push('axes on'); U.refreshPanel(); ax().click(); if (a.frame.icon.visible) bad.push('axes off');
      // his own view (26.12.2026), a row switched on again is not pale, and a view that he uses never lights the marks
      { const K0 = a.store.get(), sub = (i) => U.subjectIds(i), V = a.data.layers.ownerView; U.openTab('control'); document.querySelector('.cc-owner [data-q="owner"]').click(); const s = a.store.get(), on = (i) => a.store.get().layers[i] !== false;
        if (!V.on.flatMap(sub).filter(i => !V.skip.includes(i) && i in s.layers).every(on) || V.off.flatMap(sub).some(on) || on('street') || !a.registry.items.some(i => i.tags.layer === 'frontStreet' && i.object.visible) || s.proposals) bad.push('owner view');
        const row = () => document.querySelector('.cc label[data-layers="puttyWalls"]'); row().querySelector('input').click(); row().querySelector('input').click(); await Promise.resolve(); if (!row().classList.contains('on') || row().classList.contains('cc-dark')) bad.push('pale row');
        // the soil: off in the house, on by itself in the building steps, off again at the end; switched on by hand it stays
        const n = a.data.tags.sequence.length - 1, E = () => sub('earth').map(on), go = (i) => a.store.set({ stageIndex: i }); go(5); const mid = E().every(Boolean); go(n); const end = E().some(Boolean); a.store.set({ layers: { ...a.store.get().layers, topoPlanned: true } }); go(5); go(n); if (!mid || end || a.store.get().layers.topoPlanned !== true || a.store.get().layers.excavation !== false) bad.push('soil with the steps');
        const pid = P.save('t', true); P.p.presets.find(x => x.id === pid).view.proposals = true; P.use(pid); if (a.store.get().proposals) bad.push('a saved view lights the marks'); P.remove(pid); a.store.set(K0, { record: false }); }
      const T = a.tools.inspect, bm = a.registry.items.find(i => i.meta.id === 'B-53'); T.showFor(bm); if (T.marked !== bm || T.group.children.length < 1 || T.group.children.some(o => o.isMesh && !o.isLineSegments2)) bad.push('mark');
      a.store.set({ layers: { ...K, [bm.tags.layer]: false } }, { record: false }); if (T.group.children.length) bad.push('mark stays'); a.store.set({ layers: K }, { record: false }); U.showInfo(null);
      const frame = () => [...document.querySelectorAll('.cc .cc-step')].find(d => d.querySelector('summary span').textContent === 'שלד').querySelector('summary input');
      a.store.set({ layers: { ...K, groundColumns: true } }); frame().click(); const off = a.store.get().layers.groundColumns; if (off === false) frame().click();
      if (a.store.get().layers.groundColumns !== true) bad.push('subject switch on'); if (off !== false) { frame().click(); if (a.store.get().layers.groundColumns !== false) bad.push('subject switch off'); }
      // plumbing: everything that belongs to it is under its subject, and its switch hides all of it, proposal and findings too (22.12.2026). The toilet frames, showers and basins have a subject and a switch of their own (25.12.2026)
      const PK = a.store.get().plumbing, SYS = ['plumbing', 'sewage', 'drainage', 'water'], pipes = () => [...document.querySelectorAll('.cc .cc-step')].find(d => d.querySelector('summary span').textContent === 'אינסטלציה וביוב');
      a.store.set({ layers: { ...K, plProposal: true }, plumbing: { ...(PK || {}), proposal: true } }); U.refreshPanel();
      const seen = () => a.registry.items.filter(i => i.object.visible && SYS.includes(i.tags.system) && !own.has(i.tags.layer)), own = new Set(a.data.layers.subjects.find(x => x.id === 'sanitary').rows.flatMap(r => r.layers)), before = seen().length;
      if (!before || pipes().querySelectorAll('label.lrow').length < 7) bad.push('plumbing subject list');
      if (!pipes().querySelector('summary input').checked) pipes().querySelector('summary input').click();
      pipes().querySelector('summary input').click(); if (seen().length) bad.push('plumbing off leaves ' + [...new Set(seen().map(i => i.tags.layer))]);
      pipes().querySelector('summary input').click(); if (!a.store.get().layers.plProposal || !a.store.get().plumbing.proposal || seen().length < before) bad.push('plumbing on: ' + seen().length + '/' + before);
      a.store.set({ layers: K, plumbing: PK }, { record: false });
      const L0 = { ...a.store.get().layers };
      // saved view without one layer (= saved before it existed) -> applying it turns that layer off, the rest unchanged
      const id = 'groundSlab'; const v = P.snapshot(false); delete v.layers[id]; a.store.set({ layers: { ...L0, [id]: true } });
      P.apply(v, { record: false }); const L1 = a.store.get().layers;
      if (L1[id] !== false) bad.push('new layer not off'); if (Object.keys(L0).some(k => k !== id && L0[k] !== L1[k])) bad.push('view changed other layers');
      a.store.set({ layers: L0 }, { record: false });
      a.store.set({ layers: { ...L0, waterproofing: true, wetProofing: false } });
      const bw = a.registry.items.filter(i => i.tags.layer === 'waterproofing'); if (bw.length && !bw.some(i => i.object.visible) && a.registry.range(bw[0].tags)[0] <= a.store.get().stageIndex) bad.push('basement waterproofing off with wet');
      a.store.set({ layers: L0 }, { record: false });
      const tb = document.getElementById('toolbar');
      if (tb.querySelector('.pl-tool') || document.querySelector('.pl-fab') || [...tb.querySelectorAll('button')].some(b => b.textContent.trim() === '✂')) bad.push('toolbar pipe / section');
      // model 30: no correction button; a subject switch always brings its layers up, also on top of "רק שלד"; nothing turns see-through by itself, one button puts all back to 100%
      if (tb.querySelector('[data-k="edit"]') || U.openFixEditor) bad.push('correction form is back');
      const box = (id) => document.querySelector(`.cc [data-subject="${id}"] summary input`), seenIn = (id) => { const L = a.data.layers.subjects.find(x => x.id === id).rows.flatMap(r => r.layers); return a.registry.items.filter(i => i.object.visible && L.includes(i.tags.layer)).length; };
      const Z = a.store.get(), back = () => a.store.set({ layers: L0, plumbing: Z.plumbing, showHidden: false, systemFilter: null, alsoLayers: [], stageIndex: Z.stageIndex, floors: Z.floors }, { record: false }); U.openTab('control');
      a.store.set({ layers: { ...L0, neighborLots: false }, systemFilter: a.data.tags.skeletonSystems, stageIndex: a.registry.stepById('skeletonEnd') });
      for (const id of ['walls', 'pipes', 'el', 'neighbors']) { if (box(id).checked) box(id).click(); box(id).click(); if (!box(id).checked || !seenIn(id)) bad.push(`skeleton + ${id}: ${box(id).checked} ${seenIn(id)}`); box(id).click(); if (box(id).checked || seenIn(id)) bad.push(`skeleton - ${id}`); }
      back(); if (box('pipes').checked && !box('pipes').indeterminate) box('pipes').click(); box('pipes').click();
      const conc = ['groundWalls', 'ceilingBeams', 'groundColumns'].map(l => a.registry.items.find(i => i.tags.layer === l)); const op = () => conc.map(i => { let m; i.object.traverse(o => { if (o.isMesh) m ||= [o.material].flat()[0]; }); return m.opacity; });
      if (op().some(v => v < 1)) bad.push('see-through by itself ' + op()); document.querySelector('.vm [data-see]').click(); if (op().some(v => v > 0.5)) bad.push('see-through switch ' + op()); document.querySelector('.vm [data-see]').click(); if (op().some(v => v < 1)) bad.push('concrete stays see-through ' + op());
      // model 64: the tiling subject – areas and every layer; the ribs of the pergolas; shutters and windows from the toolbar; the plan with the architect's lines; no microphone on the model
      const S0 = a.store.get(), Q = (x) => document.querySelector(x), kinds = a.data.layers.tileKinds.flatMap(k => k.layers.map(l => l[0])), tiled = a.data.layers.subjects.find(x => x.id === 'tile').rows.flatMap(r => r.layers); if ([...kinds].sort().join() !== [...tiled].sort().join()) bad.push('tile layers listed twice differ');
      a.store.set({ systemFilter: null, stageIndex: a.registry.steps.length - 1, floors: Object.fromEntries(Object.entries(S0.floors).map(([k, f]) => [k, { ...f, visible: true, slab: true }])) }, { record: false }); U.openTab('control'); const tv = () => a.registry.items.filter(i => i.object.visible && tiled.includes(i.tags.layer)), TB = (k) => Q(`[data-tile="${k}"]`);
      // model 92: tiling is only switched on and off here, the design is in the tile plans
      if (tv().length) TB('all').click(); if (tv().length) TB('all').click(); if (tv().length) bad.push('tiling off ' + tv().length); TB('all').click(); if (new Set(tv().map(i => i.tags.layer)).size !== 5) bad.push('tiling on ' + [...new Set(tv().map(i => i.tags.layer))]); TB('step0').click(); if (tv().some(i => !['floorFill', 'extFill', 'poolTile', 'poolCoping'].includes(i.tags.layer)) || !tv().some(i => i.tags.layer === 'floorFill')) bad.push('tiling first layer'); if (TB('workshop') || document.querySelector('[data-tab="tiling"]')) bad.push('tiling workshop is back');
      if (a.registry.items.filter(i => i.tags.layer === 'pergolaRibs').length !== a.data.pergola.sets.length) bad.push('pergola ribs');
      { const X = a.data.fixtures, n = (l) => a.registry.items.filter(i => i.tags.layer === l).length, wall = new Set(a.data.blocks.walls.map(w => w.id)); if (n('wcFrames') !== X.wc.length + X.clashes.length || n('showers') !== X.showers.length || n('basins') !== X.basins.length || n('basinsInset') !== X.basins.length || X.rooms.length !== 5 || n('toilets') !== X.wc.length || n('baths') !== 2 * X.sets.filter(s => s.group === 'bath').length || n('fixturePipes') !== X.sets.filter(s => s.group !== 'bath').length || X.niches.some(c => !wall.has(c.wall))) bad.push('sanitary fixtures'); }   // concealed toilet frames in the walls, showers and basins
      { const L = a.data.unitLayout, n = (l) => a.registry.items.filter(i => i.tags.layer === l).length; const fx = L.items.filter(x => x.body), two = (q) => q.length + q.filter(x => x.withChange).length, wc = two(fx.filter(x => x.kind === 'wc')); if (n('unitPartitions') !== L.walls.length + wc || n('unitStuds') !== L.walls.length + wc || n('unitFixtures') !== two(fx) || fx.length !== 6 || n('unitFurniture') !== two(L.items.filter(x => !x.body)) + L.doors.length) bad.push('units inside');
        const see = (f) => a.registry.items.some(i => i.object.visible && f(i)), door = i => i.meta.id === 'U2-דלת'; for (const [k, v] of [['plan', false], ['after', true]]) { U.setUnits(k); if (see(door) !== v || see(i => i.tags.layer === 'unitFixtures') !== v || U.unitState() !== k) bad.push('units ' + k); } }   // model 73: the housing units from the sketch
      { const it = (id) => a.registry.items.find(i => i.meta.id === id), top = (o) => { let y = -99; o.updateWorldMatrix(true, true); o.traverse(m => { if (m.isMesh) { m.geometry.computeBoundingBox(); y = Math.max(y, m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld).max.y); } }); return y; };   // the designs of 3D Builds in the house, one kind of slats at a time, the showers of the units inside the units, and "בית גמור" there and back
        for (const K of [a.data.facade, a.data.poolPergola, a.data.tvWall, a.data.poolCover, a.data.yardGratings, a.data.roomFurniture, a.data.roomClosets, a.data.carport]) for (const g of K.groups) if (!it(g.id)) bad.push('design ' + g.id);
        for (const m of a.data.carport.moves) { const s = it(m.items[0]); if (s.meta.toggleState()) bad.push(m.items[0] + ' closed at the start'); s.meta.onClick(); a.viewer.updaters.forEach(f => f(m.seconds + 1)); if (!s.meta.toggleSettled() || !s.meta.toggleState()) bad.push(m.items[0]); s.meta.onClick(); a.viewer.updaters.forEach(f => f(m.seconds + 1)); }
        { const s = it('PC-SHEET'), m = a.data.poolCover.motion; if (s.meta.toggleState()) bad.push('pool cover closed at the start'); s.meta.onClick(); a.viewer.updaters.forEach(f => f(m.seconds + 1)); if (!s.meta.toggleSettled() || !s.meta.toggleState()) bad.push('pool cover'); s.meta.onClick(); a.viewer.updaters.forEach(f => f(m.seconds + 1)); }
        for (const id of ['UF-12', 'UF-28']) if (top(it(id).object) > 0) bad.push('shower of a unit in the air ' + id);
        // the house from above (26.12.2026): each view cuts its floor and touches no layer, and back
        { const L = JSON.stringify(a.store.get().layers), K0 = a.store.get(); U.quick(true, 'tops'); for (const v of a.nav.topViews()) { document.querySelector(`#quick [data-top="${v.id}"]`).click(); const c = a.store.get().section; if (!!c.hOn !== !!v.cut || (v.cut && c.wFloor !== v.cut) || a.nav.topNow() !== v.id || !document.querySelector(`#quick [data-top="${v.id}"]`).classList.contains('on')) bad.push('top view ' + v.id); if (v.rooms?.some(k => !a.data.rooms.rooms.some(r => r.key === k))) bad.push('top view rooms ' + v.id); }
          document.querySelector('#quick [data-top="back"]').click(); if (a.store.get().section.hOn || JSON.stringify(a.store.get().layers) !== L) bad.push('back from above'); document.querySelector('#quick [data-top="ceiling"]').click(); if (a.store.get().floors.roof.ceiling !== false) bad.push('no top ceiling'); U.quick(false); a.store.set({ floors: K0.floors, section: K0.section }, { record: false }); }
        const was = JSON.stringify(a.store.get().layers); U.setFinished(true); if (!it('FC-DOOR').object.visible || !it('PP-POOL').object.visible || it('RIB-PG').object.visible) bad.push('finished look'); U.setFinished(false); if (JSON.stringify(a.store.get().layers) !== was) bad.push('back from the finished look'); }
      { const Y = U.systems, K = a.data.kitchen; if (a.registry.items.filter(i => i.meta.kind === 'kitchen').length !== K.groups.length) bad.push('kitchen'); U.openTab('systems'); const YS = a.data.systems, all = YS.systems.length + YS.topics.length, cards = () => document.querySelectorAll('.sy-card').length, fl = (k) => Q(`.sy-f [data-f="${k}"]`).click(); if (cards() !== all) bad.push('systems list'); fl('todo'); if (cards() !== YS.topics.filter(t => t.work === 'todo').length || !Q('.sy-card[data-system="pipesplan"]')) bad.push('not started'); fl('out'); if (cards() !== [...YS.systems, ...YS.topics].filter(t => t.state === 'none').length) bad.push('not in the model'); fl('all'); Q('.sy-card[data-system="electric"] [data-sy="go"]').click(); if (!Q('.ep')) bad.push('the electrical plan from the centre'); U.plan.close(); U.openTab('systems');   // the kitchen, and editing a system over the model
        for (const t of YS.systems.filter(q => q.layers.length)) {   // every system in the house goes off and back as it was, from its card
          const sw = () => Q(`.sy-card[data-system="${t.id}"] [data-sy="switch"]`), L = () => t.layers.map(l => a.store.get().layers[l] !== false).join(), seen = () => a.registry.items.some(i => t.layers.includes(i.tags.layer) && i.object.visible), was = L(); if (!sw()?.checked) { bad.push('switch of ' + t.id); continue; }
          sw().click(); if (sw().checked || L().includes('true') || seen()) bad.push(t.id + ' does not go off'); sw().click(); if (!sw().checked || L() !== was || !seen()) bad.push(t.id + ' does not come back'); }
        const isl = a.registry.items.find(i => i.meta.id === 'KT-ISLAND'); if (Y.of(isl)?.id !== 'kitchen') bad.push('system of the island'); await Y.open('kitchen'); if (!Q('.sy a[href^="https://claude.ai/artifact/"]') || !a.viewer.paused) bad.push('edit screen'); Y.close(); if (Q('.sy') || a.viewer.paused) bad.push('edit screen stays');
        { const was = window.claude; window.claude = { use: async (k) => k === 'embed' ? { render: async () => ({ status: 'fallback', reason: 'unsupported', remove() {}, onStatus() {} }) } : null };   // a viewer without embeds (the phone app): the design button is a link, one tap
          Y.probing = null; U.openTab('tools'); U.openTab('systems'); await new Promise(r => setTimeout(r, 300)); if (!Q('.sy-card[data-system="kitchen"] a[data-sy="edit"][href*="/artifact/"]')) bad.push('design link without embeds');
          window.claude = was; Y.probing = null; Y.live = undefined; } }
      Q('#toolbar [data-k="openings"]').click(); const C = a.tools.control; Q('[data-op="al1"]').click(); if (C.leaves.some(o => !o.target) || !C.shutters.some(o => o.target === 1)) bad.push('open all'); Q('[data-op="al0"]').click(); if (C.leaves.some(o => o.target) || C.shutters.some(o => o.target)) bad.push('close all'); U.quick(false);
      if (getComputedStyle(Q('#mic')).display !== 'none' || !Q('#toolbar [data-k="voice"]')) bad.push('microphone'); a.store.set(S0, { record: false });
      U.openPlan('ground'); for (let i = 0; i < 100 && !Q('.ep-arch.furn'); i++) await new Promise(r => setTimeout(r, 200)); if (!Q('.ep-arch.furn') || document.querySelectorAll('.ep-size').length < 15) bad.push('plan lines'); U.ePlan.close();
      U.openPlan('unit'); if (!Q('.ep-arch.furn') || !/סקיצ/.test(U.ePlan.src.textContent)) bad.push('plan of the units'); U.ePlan.close();
      return bad.length ? bad.join(' | ') : 'ok';
    });
    // element card: at the side, never over the element; the way inside shows the sheet's steel and comes back
    info.card = await page.evaluate(async () => {
      const a = window.__app, bad = [], c = a.registry.items.find(i => i.meta.id === 'C5' && i.tags.floor === 'ground'), n = () => a.registry.items.filter(i => i.object.visible).length, n0 = n(), T = a.tools;
      const box = c.object.children[0].geometry.boundingBox || (c.object.children[0].geometry.computeBoundingBox(), c.object.children[0].geometry.boundingBox), P = box.getCenter(a.viewer.controls.target.clone()).applyMatrix4(c.object.children[0].matrixWorld);
      T.inspect.handleClick({ object: c.object.children[0], point: P }); const land = async () => { while (a.viewer.flying) await new Promise(r => setTimeout(r, 50)); a.viewer.controls.update(); a.viewer.camera.updateMatrixWorld(); }; await land();
      const q = P.clone().project(a.viewer.camera), f = a.ui.freeArea(), x = (q.x + 1) / 2 * f.W, y = (1 - q.y) / 2 * f.H; if (x < f.l || x > f.r || y < f.t || y > f.b) bad.push('card over the element ' + [x, y, f.l, f.r, f.t, f.b].map(Math.round));
      const el = document.getElementById('info'); if (!/C5/.test(el.textContent) || !/שלד/.test(el.textContent) || el.querySelectorAll('.size b').length !== 3) bad.push('card text');
      const r = await T.inside.open(c); if (!r.steel || !r.bars || n() !== 0) bad.push('inside ' + JSON.stringify([r.steel, r.bars, n()])); T.inside.close(); if (n() !== n0 || document.body.classList.contains('inside')) bad.push('not back from inside');
      const w = await T.inside.open(a.registry.items.find(i => i.meta.id === 'GW1')); if (w.steel || n() !== n0) bad.push('steel made up for GW1'); const g = await T.inside.open(a.registry.items.find(i => i.meta.id === 'RW21')); if (!(g.bars > 400) || !g.notes.length) bad.push('wall 60: ' + g.bars); T.inside.close(); a.ui.showInfo(null); T.inspect.clear(); await land();
      return bad.length ? bad.join(' | ') : 'ok';
    });
    if (info.card !== 'ok') errors.push('card: ' + info.card);
    if (info.panel !== 'ok') errors.push('panel: ' + info.panel);
    // mamad (data/architecture/mamad.json): a real click on the window opens it – each steel leaf slides its full travel into
    // its niche inside the wall; the sliding door leaf moves its travel along the wall; a second click closes both
    info.mamad = await (async () => {
      const prep = await page.evaluate(() => {
        const a = window.__app, M = a.data.mamad, W = M.window; a.setTool('inspect');
        const P = (u, v) => a.coords.xz(W.originITM[0] + W.uITM[0] * u + W.vITM[0] * v, W.originITM[1] + W.uITM[1] * u + W.vITM[1] * v);
        const [x, z] = P(0.25, 0.03), [cx, cz] = P(0.45, 2.5);
        a.viewer.controls.target.set(x, 1.6, z); a.viewer.camera.position.set(cx, 1.7, cz); a.viewer.controls.update(); a.viewer.camera.updateMatrixWorld();
        const v = new a.viewer.camera.position.constructor(x, 1.6, z).project(a.viewer.camera), r = a.viewer.renderer.domElement.getBoundingClientRect();
        return { px: [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height], sleeves: a.registry.items.filter(i => i.tags.layer === 'mamadSleeves').length, want: M.sleeves.length };
      });
      if (prep.sleeves !== prep.want || !prep.want) return `sleeves ${prep.sleeves} / ${prep.want}`;
      const pos = () => page.evaluate(() => { const a = window.__app, f = (id) => a.registry.items.find(i => i.meta.id === id);
        const w = f('G09-leaves').object.children.filter(o => o.userData.keep).map(o => o.position.toArray()), d = f('G21-leaf').object.children[0].position.toArray(), wing = f('G09-glass').object.children[0], flat = (p) => Math.hypot(p.x - wing.position.x, p.z - wing.position.z), far = wing.children.map(c => c.getWorldPosition(c.position.clone())).sort((p, q) => flat(q) - flat(p))[0].toArray();   // the free stile: furthest from the hinge on plan
        return { w, d, far, turn: wing.rotation.y, st: [f('G09-leaves').meta.toggleState(), f('G21-leaf').meta.toggleState()] }; });
      const p0 = await pos();
      await page.waitForTimeout(600); await page.mouse.click(prep.px[0], prep.px[1]);
      await page.evaluate(() => window.__app.registry.items.find(i => i.meta.id === 'G21' && i.tags.layer === 'mamadFrames').meta.onClick());   // via the cast frame
      if (await page.evaluate(() => window.__app.registry.items.find(i => i.meta.id === 'G09-glass').meta.toggleState())) return 'the glass opened with the steel';
      await page.evaluate(() => window.__app.registry.items.find(i => i.meta.id === 'G09-glass').meta.onClick());
      await page.waitForFunction(() => { const a = window.__app; return a.registry.items.filter(i => i.tags.layer === 'mamadLeaves').every(i => i.meta.toggleState() === 1 && i.meta.toggleSettled()); }, null, { timeout: 90000 }).catch(() => {});
      const p1 = await pos(), T = await page.evaluate(() => ({ w: window.__app.data.mamad.window.leaves.map(l => l.travel_m), d: window.__app.data.mamad.door.leaf.travel_m }));
      const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      if (p1.st.join() !== '1,1') return 'not opened by the click: ' + p1.st.join();
      for (let i = 0; i < 2; i++) if (Math.abs(dist(p0.w[i], p1.w[i]) - T.w[i]) > 0.001) return `window leaf ${i} moved ${dist(p0.w[i], p1.w[i]).toFixed(3)} / ${T.w[i]}`;
      if (Math.abs(dist(p0.d, p1.d) - T.d) > 0.001) return `door leaf moved ${dist(p0.d, p1.d).toFixed(3)} / ${T.d}`;
      // the glass wing: turned by the angle of the data, its free end inside the room
      const gl = await page.evaluate((far) => { const a = window.__app, W = a.data.mamad.window, [ox, oz] = a.coords.xz(...W.originITM), [vx, vz] = a.coords.xz(W.originITM[0] + W.vITM[0], W.originITM[1] + W.vITM[1]);
        return { deg: W.glass.open.deg, v: (far[0] - ox) * (vx - ox) + (far[2] - oz) * (vz - oz), in: W.glass.v[0] - (W.glass.u[1] - W.glass.u[0]) * 0.9 }; }, p1.far);
      if (Math.abs(Math.abs(p1.turn) * 180 / Math.PI - gl.deg) > 0.1 || gl.v > gl.in) return `glass wing turned ${p1.turn.toFixed(2)}, free end at v ${gl.v.toFixed(2)}`;
      await page.evaluate(() => window.__app.registry.items.filter(i => i.tags.layer === 'mamadLeaves').forEach(i => i.meta.onClick()));
      await page.waitForFunction(() => window.__app.registry.items.filter(i => i.tags.layer === 'mamadLeaves').every(i => i.meta.toggleSettled()), null, { timeout: 90000 }).catch(() => {});
      const p2 = await pos();
      if (dist(p0.w[0], p2.w[0]) > 0.001 || dist(p0.d, p2.d) > 0.001 || Math.abs(p2.turn) > 0.001) return 'did not close back';
      await page.evaluate(() => document.getElementById('info').classList.add('hidden'));
      return 'ok';
    })();
    if (info.mamad !== 'ok') errors.push('mamad open / close: ' + info.mamad);
    // red marks: no loose unit cube – the mark of an instanced element carries its instances
    const loose = await page.evaluate(() => window.__app.registry.items.filter(i => (i._oc?.basic || []).some(m => m.parent?.isInstancedMesh && !m.isInstancedMesh)).map(i => i.meta.id));
    if (loose.length) errors.push('red mark drawn as a loose cube: ' + loose.join(', '));
    // roller shutters: every one opens into its box – no slat leaves the box, the bar stops at its underside – and closes back to the sill
    info.shutters = await page.evaluate(() => {
      const a = window.__app, W = a.modules.windows, want = a.data.windows.items.filter(i => i.shutter).length;
      if (!want || W.shutters.length !== want) return `${W.shutters.length} / ${want}`;
      for (const s of W.shutters) {
        const B = s.it.box, id = s.it.id;
        for (let t = 0; t <= 1.0001; t += 0.05) {
          s.set(Math.min(1, t)); const c = s.c;
          for (let l = 0; l <= c.T; l += 0.01) { const [v, z] = c.at(l), h = c.th / 2; if (z > B.z[0] + 0.01 && (v - h < B.v[0] || v + h > B.v[1] || z + h > B.z[1])) return `${id}: slat outside the box at ${t.toFixed(2)}`; }
        }
        if (Math.abs(s.c.at(0)[1] - B.z[0]) > 0.002) return `${id}: not fully open`;
        if (Math.abs(s.c.env - s.it.shutter.roll_d_m) > 0.002) return `${id}: roll ${s.c.env.toFixed(3)} != ${s.it.shutter.roll_d_m}`;
        if (!s.power) return `${id}: no power point`;
        const e = a.coords.toLocal(...s.power.boxITM), ends = [-1, 1].map(q => s.f.at(q * s.it.width_m / 2, s.it.wallV[0], e.y).distanceTo(e)); if (Math.min(...ends) > 0.05 || e.y < B.z[0] || e.y > B.z[1]) return `${id}: the power point is not at the end of the box`;
        s.set(0); if (Math.abs(s.c.at(0)[1] - s.it.zRel[0]) > 0.002) return `${id}: not closed`;
      }
      // the look into the box: three looks, another slat type, and back to the house as it was
      const o = W.shutters.find(s => s.it.id === 'G16'), V = a.tools.shutter, n = () => a.registry.items.filter(i => i.object.visible).length, was = n();
      a.ui.showInfoFor(o.item); for (const m of ['all', 'motor', 'cut']) { V.open(o, m); if (!V.on || n() > 12 || !o.mech.g.children.length) return `look ${m}: ${n()} items`; }
      o.setType('45'); if (o.k.slat !== '45' || document.querySelector('#info .shcard .warn').hidden) return 'slat type not tried'; V.go(W.shutters.find(s => s.it.id === 'G19')); if (!V.on || !document.querySelector('#info h3').textContent.includes('G19')) return 'next shutter';
      V.close(); if (n() !== was || o.k !== o.it.shutter) return `not back: ${n()} / ${was}`;
      const it = a.registry.items.find(i => i.meta.id === 'SB-G16'); const swId = a.data.electricalPoints.points.find(p => p.role === 'shutter' && p.window === 'G16')?.id; if (!it.meta.onClick || !a.registry.items.find(i => i.meta.kind === 'elPoint' && i.meta.id === swId)?.meta.onClick) return 'no click on the box or on the switch'; a.registry.items.find(i => i.meta.kind === 'elPoint' && i.meta.id === swId).meta.onClick(); a.tools.inspect.showFor(a.registry.items.find(i => i.meta.id === 'SH-G16'));
      return document.querySelector('#info .shcard canvas') ? 'ok' : 'no section card';
    });
    if (info.shutters === 'ok') {
      await page.waitForFunction(() => { const s = window.__app.modules.windows.shutters.find(x => x.it.id === 'G16'); return s.target > 0 && s.t > 0.02; }, null, { timeout: 90000 }).catch(() => { info.shutters = 'the switch on the wall did not start it'; });   // moving is enough – the software renderer is slow, the end positions were checked above
      await page.evaluate(() => { window.__app.modules.windows.shutters.forEach(s => s.set(0)); document.getElementById('info').classList.add('hidden'); });
    }
    if (info.shutters !== 'ok') errors.push('roller shutters: ' + info.shutters);
    // windows: every leaf that is not fixed moves as a whole and comes back, the sunk tracks are level with the floor and no tile runs over them;
    // shutters: first only the gaps open while the bar stays on the sill, and the rays exist only while the gaps do
    info.windows = await page.evaluate(() => {
      const a = window.__app, W = a.modules.windows, items = a.data.windows.items, want = items.filter(i => i.kind !== 'door' && !i.fixed); if (W.movers.length !== want.length) return `${W.movers.length} / ${want.length}`;
      for (const m of W.movers) {
        const at = () => m.parts.map(p => { p.g.updateMatrixWorld(true); return p.g.children.map(c => c.getWorldPosition(p.home.clone())); }), was = at(); if (m.parts.some(p => p.g.children.length !== 5)) return `${m.it.id}: the frame and the glass are apart`;
        m.set(1); const now = at(); if (now.some((g, i) => g.every((q, j) => q.distanceTo(was[i][j]) < 0.05))) return `${m.it.id}: does not open`; m.set(0); if (at().some((g, i) => g.some((q, j) => q.distanceTo(was[i][j]) > 1e-4))) return `${m.it.id}: does not close`;
      }
      const inside = (p, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
      const T = items.filter(i => i.open?.track); if (T.length !== 4) return `tracks: ${T.length}`;
      for (const i of T) { const v = (i.frameV[0] + i.frameV[1]) / 2, p = [0, 1].map(k => i.originITM[k] + v * i.vITM[k]); if (i.open.track.z[1] !== i.zRel[0] || i.open.track.bed[0] >= i.open.track.z[0]) return `${i.id}: track level`; if (a.data.tilingDoorStrips.strips.some(s => s.floor === i.floor && inside(p, s.ringITM))) return `${i.id}: tiles over the track`; }
      for (const s of W.shutters) { s.set(s.vent()); if (Math.abs(s.c.zb - s.it.zRel[0]) > 1e-6 || s.c.gap <= 0) return `${s.it.id}: gaps`; s.set(0); if (s.c.gap !== 0) return `${s.it.id}: gaps in a closed shutter`; }
      const o = W.shutters.find(s => s.it.id === 'F04'), C = a.tools.control, st = a.store.get(); if (!C.sunTime('F04')) return 'no sun at F04'; o.set(o.vent()); W.light.make(); const n = W.light.count; C.lookInside('F04'); const d = C.daylight(C.inside.r); o.set(1); const e = C.daylight(C.inside.r); W.light.make(); const n1 = W.light.count; o.set(0); C.done(); a.store.set(st, { record: false });
      return !n ? 'no rays' : n1 ? 'rays with an open shutter' : !(d < e) ? `daylight ${d} ${e}` : 'ok';
    });
    if (info.windows !== 'ok') errors.push('windows: ' + info.windows);
    // control: a breaker that is down stops shutters and lamps, a switch lights only its room, one light on / off with its cove, a socket on both sides of every bed, and back to the house as it was
    info.control = await page.evaluate(() => {
      const a = window.__app, C = a.tools.control, P = a.data.electricalPoints.points, keep = a.store.get(), of = (id) => C.rooms.find(r => r.z.id === id), item = (id) => a.registry.items.find(i => i.meta.kind === 'elPoint' && i.meta.id === id); if (!C?.rooms) return 'missing';
      const beds = ['G-BED', 'G-MAMAD', 'G-MASTER', 'F-R1', 'F-R2'].filter(z => P.filter(p => p.zone === z && p.role === 'bedSocket').length !== 2 || P.filter(p => p.zone === z && p.role === 'bedSwitch').length !== (z === 'G-MASTER' ? 2 : 0) || new Set(P.filter(p => p.zone === z && /^bedS/.test(p.role)).map(p => p.heightAboveFloor)).size !== 1); if (beds.length) return 'beds: ' + beds;
      const dark = a.data.windows.items.filter(i => i.shutter && !a.data.electricalShutters.circuits.some(c => c.motors.some(m => m.window === i.id && m.cable3d.length > 1))).map(i => i.id); if (dark.length) return 'motor without a feed: ' + dark;
      const M = of('G-MASTER'), door = P.find(p => p.zone === 'G-MASTER' && p.role === 'switch').id, bed = P.find(p => p.zone === 'G-MASTER' && p.role === 'bedSwitch').id; C.lights(false); item(door).meta.onClick(); if (JSON.stringify(C.lit()) !== '{"G-MASTER":"on"}') return 'door switch: ' + JSON.stringify(C.lit());
      const lit = (it) => { let m = null; it.object.traverse(o => { if (o.userData.liveM) m ??= o.material; }); return m; }, led = lit(a.registry.items.find(i => i.meta.id === 'G-MASTER-COVE')), lamp = lit(item(P.find(p => p.zone === 'G-MASTER' && p.role === 'ceilingLight').id)); if (!led || led !== lamp) return 'the cove is not lit with the lamps'; item(bed).meta.onClick(); if (C.isLit(M)) return 'bed switch'; item(door).meta.onClick(); item(door).meta.onClick(); if (C.isLit(M)) return 'second press';
      const sw = of('G-BED').shutters[0], o = sw.windows[0].drives[0], s0 = a.store.get(); C.live.toggle ? null : 0; o.set(0);
      a.store.set({ elLive: { ...C.live.state(), on: true, off: [sw.line, ...M.lines] } }); const down = !C.power(sw.line); if (down && (C.run(sw, 1) || C.set(M, true))) return 'works without power'; if (!down) return 'breaker: ' + JSON.stringify(C.live.state()); a.store.set({ elLive: s0.elLive });
      for (const t of ['shutters', 'lights', 'doors', 'power']) { const el = a.ui.panel_operate(); const b = [el].flat().find(e => e.querySelector?.('[data-ctl]'))?.querySelector(`[data-ctl=${t}]`); if (!b) return 'tab ' + t; b.click(); }
      C.lookWindow('G19'); C.done(); if (a.store.get().elLit) return 'not back'; a.store.set(keep, { record: false }); return 'ok';
    });
    if (info.control !== 'ok') errors.push('control: ' + info.control);
    // air conditioning: every item of the data is in the model, and the tab names one recommended place
    info.hvac = await page.evaluate(() => {
      const a = window.__app, V = a.data.hvac, I = a.registry.items.filter(i => i.tags.system === 'hvac'); if (V.failed) return `${V.failed} failed checks`;
      if (I.length !== V.items.length) return `${I.length} of ${V.items.length} parts`;
      for (const u of V.units) for (const id of [u.id, 'H-' + u.id, 'G-' + u.id, 'C-' + u.id]) if (!I.some(i => i.meta.id === id)) return `no ${id}`;
      const p = a.ui.panel_hvac(); if (p.querySelectorAll('.lit').length !== 1) return 'no single recommendation';
      return 'ok';
    });
    if (info.hvac !== 'ok') errors.push('hvac: ' + info.hvac);
    // the dropped ceilings: boards with an opening for every lamp, the lamp at the level of its board, both layers off with one switch
    info.gypsum = await page.evaluate(() => {
      const a = window.__app, B = a.data.droppedBuild.areas, P = a.data.electricalPoints.points.filter(p => p.inDrop && p.mount === 'ceiling' && p.role !== 'coveFeed'), I = a.registry.items.filter(i => i.meta.kind === 'droppedCeiling'), keep = a.store.get();
      const holes = Object.values(B).flatMap(x => x.boards.flatMap(b => b.holesITM.map(h => ({ h: b.h, c: [0, 1].map(k => h.reduce((s, q) => s + q[k], 0) / h.length) })))), bad = P.filter(p => !holes.some(o => Math.abs(o.h - p.ceilingRel) < 0.005 && Math.hypot(o.c[0] - p.ITM[0], o.c[1] - p.ITM[1]) < 0.01)).map(p => p.id);
      if (I.length !== 2 * Object.keys(B).length) return `${I.length} parts`; { const S = a.registry.items.filter(i => i.tags.layer === 'droppedSeams'), L = (o) => a.store.set({ layers: { ...a.store.get().layers, droppedCeiling: true, droppedSeams: true, ...o } }); L({}); const on = S.some(i => i.object.visible); L({ droppedSeams: false }); const off = S.every(i => !i.object.visible) && I.some(i => i.object.visible); L({ droppedCeiling: false }); const alone = S.some(i => i.object.visible); a.store.set(keep, { record: false }); if (S.length !== Object.values(B).filter(x => x.seams.length).length || !on || !off || alone) return 'division into boards ' + [S.length, on, off, alone]; } if (bad.length) return 'no opening for ' + bad; const el = a.ui.panel_settings().querySelector('[data-drop="droppedCeiling,droppedFrame"]'); if (!el) return 'no switch'; el.checked = false; el.onchange?.({ target: el }); el.dispatchEvent(new Event('change'));
      const off = I.every(i => !i.object.visible); a.store.set(keep, { record: false }); if (!off) return 'does not switch off';
      // and from the toolbar: "מוצג" -> gypsum, all of it or only the boards
      a.ui.quick(true); const g = (k) => document.querySelector(`#quick [data-gyp="${k}"]`), seen = (l) => I.filter(i => i.tags.layer === l && i.object.visible).length;
      if (!g('all')) return 'no switch in the quick list'; if (!g('all').checked) g('all').click(); if (!seen('droppedCeiling')) return 'quick: does not switch on';
      g('droppedCeiling').click(); if (seen('droppedCeiling') || !seen('droppedFrame')) return 'quick: boards only'; g('all').click(); if (I.some(i => i.object.visible)) return 'quick: does not switch off';
      a.ui.quick(false);
      // the same switch in the first tab, and a button on the card of the gypsum itself
      a.ui.openTab('control'); const v = () => document.querySelector('.cc [data-subject="gypsum"] label[data-layers="droppedCeiling"] input'); if (!v()) return 'no switch in the view tab'; if (!v().checked) v().click(); if (!seen('droppedCeiling')) return 'view tab: does not switch on';
      a.tools.search.show(I.find(i => i.tags.layer === 'droppedCeiling')); const c = document.querySelector('[data-act=gypsum-off]'); if (!c) return 'no button on the card'; c.click(); if (I.some(i => i.object.visible)) return 'card: does not switch off'; if (v()?.checked) return 'view tab: not in step'; if (a.tools.search.sel.children.length || a.tools.inspect.group.children.length) return 'the outline of the hidden gypsum stays';
      a.store.set(keep, { record: false }); return 'ok';
    });
    if (info.gypsum !== 'ok') errors.push('gypsum: ' + info.gypsum);
    // the electrical plan: a sign for every point, a switch marks exactly the lamps of its room
    // the structural plans inside the model: every finding of the skeleton check has its element in 3D and on its sheet; there and back
    info.plans = await page.evaluate(async () => {
      const a = window.__app, V = a.ui.plans, bad = [], one = (r) => { const [sh, k] = r.split('|'), [kind, id] = k.split(/:(.*)/); return [sh, kind, id]; };
      a.ui.openTab('plans'); if (!document.querySelector('.plans-tab .sk-row')) bad.push('no list');
      await V.open('K-21', 'beam:BU-2'); const P = await V.api; if (!V.on || !document.querySelector('.pl-host #pl-card [data-3d]')) bad.push('no card with a way to 3D');
      for (const f of a.data.skeletonFindings.items) for (const r of f.el) { const [sh, kind, id] = one(r); if (!V.item(kind, id, sh)) bad.push('3D ' + r); if (!P.has(sh, `${kind}:${kind === 'column' ? id.split('@')[0] : id}`)) bad.push('sheet ' + r); }
      for (const i of a.registry.items) { const w = V.constructor.where(i); if (w && !P.has(w.sheet, w.key)) bad.push(`${i.meta.id} -> ${w.key}`); }
      if (document.documentElement.scrollWidth > innerWidth) bad.push('wide'); const hash = location.hash;
      document.querySelector('.pl-host [data-3d]').click(); if (V.on) bad.push('not back in the model'); if (location.hash !== hash) bad.push('hash');
      if (document.getElementById('info').classList.contains('hidden')) bad.push('no 3D card'); const b = document.querySelector('[data-act=plan-of]'); if (!b) bad.push('no way to the plan'); else { b.click(); if (!V.on) bad.push('plan did not open'); }
      document.querySelector('.pl-host [data-model]').click(); if (V.on) bad.push('back button'); a.ui.showInfo(null); a.store.set({ systemFilter: null, stageIndex: a.registry.steps.length - 1 }); return bad.length ? bad.join(', ') : 'ok'; });
    if (info.plans !== 'ok') errors.push('plans in the model: ' + info.plans);
    info.ePlan = await page.evaluate(() => {
      const a = window.__app, E = (a.ui.openPlan(), a.ui.ePlan), P = a.data.electricalPoints.points; for (const [f] of E.tabs) { E.on = null; E.open(f); const n = E.svg.querySelectorAll('.ep-sign[data-id]').length, m = P.filter(p => (p.floor === f || (f === 'site' && p.lights?.some(i => P.find(q => q.id === i).floor === 'site'))) && p.role !== 'coveFeed').length; if (n !== m) return `${f}: ${n} of ${m}`; }
      E.open('ground'); const p = P.find(q => q.zone === 'G-KIT' && q.role === 'switch'); E.pick(p); const on = [...E.box.querySelectorAll('.ep-sign.on')].map(e => e.dataset.id).sort().join(), want = [p.id, ...P.filter(q => q.zone === 'G-KIT' && q.role === 'ceilingLight').map(q => q.id)].sort().join(); const code = /[A-Z]-[A-Z0-9]+-\d/.test(E.box.textContent); E.close(); return on !== want ? on : code ? 'codes in the text' : 'ok';
    });
    if (info.ePlan !== 'ok') errors.push('plan: ' + info.ePlan);
    // the switches work in the plan: a press lights only its own lamps in the house and colours the line, a second one puts them out, a breaker that is down leaves them dark; the chandelier has a switch of its own
    info.planSwitch = await page.evaluate(() => {
      const a = window.__app, C = a.tools.control, P = a.data.electricalPoints.points, E = a.ui.plan, keep = structuredClone(a.store.get()), bad = []; C.lights(false); a.ui.openPlan('ground');
      const tap = (id) => E.box.querySelector(`.ep-sign[data-id="${id}"]`), on = (id) => E.lit?.(P.find(p => p.id === id)); const lamp = P.find(p => p.chandelier), sw = P.find(p => p.lights?.includes(lamp.id)); if (sw.lights.length !== 1) bad.push('chandelier shares a switch');
      // model 72: every lamp has a switch (the pool waits for a decision), a room is one group, a wardrobe room has its own switch, outside one switch for the house and one for the whole wall
      const dark = P.filter(p => p.type === 'מ' && p.zone !== 'X-POOL' && !P.some(s => s.lights?.includes(p.id))).map(p => p.id); if (dark.length) bad.push('no switch: ' + dark);
      for (const z of ['G-CLOSET', 'F-CL1', 'F-CL2', 'G-MASTER', 'F-R1', 'F-R2']) { const L = P.filter(p => p.zone === z && p.role === 'ceilingLight'); if (L.length !== 1 || P.some(s => s.zone !== z && s.lights?.includes(L[0].id))) bad.push('lamps of ' + z); }
      for (const z of ['X-FACE', 'X-WALLS']) { a.ui.openPlan('site'); const s = P.find(p => p.zone === z && p.type === 'switch'); E.pick(s); if (JSON.stringify(Object.keys(C.lit())) !== `["${z}"]` || !E.box.querySelector('.ep-wire.live')) bad.push(z + ' lights ' + Object.keys(C.lit())); if (z === 'X-WALLS' && P.some(p => p.zone === 'X-POOLW' && !E.isLit(p))) bad.push('the wall by the pool stays dark'); E.pick(s); } a.ui.openPlan('ground');
      for (const s of [sw, P.find(p => p.zone === 'G-KIT' && p.role === 'switch')]) { E.pick(s); if (Object.keys(C.lit()).length !== 1) bad.push(`${s.id} lights ${Object.keys(C.lit())}`); if (!E.box.querySelector('.ep-wire.on')) bad.push('no wire ' + s.id); E.pick(s); if (Object.keys(C.lit()).length) bad.push('still on ' + s.id); }
      const l = a.data.electricalCircuits.lines.find(q => q.points.includes(sw.id)); a.ui.panelView.live.act({}); a.ui.panelView.live.toggle(l.id); E.pick(sw); if (Object.keys(C.lit()).length) bad.push('lit without power'); a.ui.panelView.live.reset(); a.ui.panelView.live.stop();
      const lg = () => E.box.querySelector('.ep-legend').getBoundingClientRect().width > 100, g0 = lg(); E.box.querySelector('[data-ep=legend]').click(); if (lg() === g0) bad.push('legend'); E.box.querySelector('[data-ep=legend]').click(); if (lg() !== g0) bad.push('legend back'); E.close(); a.store.set(keep, { record: false }); return bad.length ? bad.join(', ') : 'ok'; });
    if (info.planSwitch !== 'ok') errors.push('plan switches: ' + info.planSwitch);
    // the control centre: the house stays, two boards and the plan stand beside one another and agree, a window can be dragged and closed, and the end puts everything back
    info.center = await page.evaluate(() => {
      const a = window.__app, Z = a.ui.center, bad = [], keep = structuredClone(a.store.get()), ls = localStorage.getItem('house3d.center'), phone = a.ui.isMobile(), v = Object.assign(new a.viewer.camera.position.constructor(), a.viewer.camera.position); localStorage.removeItem('house3d.center'); Z.open(); if (Z.W.length !== 3) bad.push('start ' + Z.W.length);
      Z.board('DB-F'); const B = Z.W.filter(w => w.kind === 'board'); if (B.length !== 2 || B[0].board() !== 'MDB' || B[1].board() !== 'DB-F') bad.push('two boards'); const n = B[0].view.live; n.toggle('L1'); const both = B.every(w => w.view.live.isOff('L1')); if (!both) bad.push('boards differ'); n.reset();
      const strip = document.getElementById('cc'), r = strip.getBoundingClientRect(); if (r.left < 0 || r.right > innerWidth || r.bottom > innerHeight) bad.push('strip out'); for (const x of ['more', 'plan', 'lights', 'end']) if (!strip.querySelector(`[data-cc=${x}]`)) bad.push('no ' + x);
      if (!phone) { Z.tile(); const q = Z.W.map(w => w.el.getBoundingClientRect()); q.forEach((x, i) => { if (x.bottom > r.top + 1) bad.push('under the strip'); q.slice(i + 1).forEach(y => { if (Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 1) bad.push('overlap'); }); });
        const w = Z.W.find(q => q.kind === 'lights'), x0 = w.el.getBoundingClientRect().left, h = w.el.querySelector('.fw-h b'), ev = (t, x, y) => h.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: 1, clientX: x, clientY: y, button: 0 })); w.el.setPointerCapture = () => {}; ev('pointerdown', x0 + 60, 300); ev('pointermove', x0 - 40, 300); ev('pointerup', x0 - 40, 300); if (Math.abs(w.el.getBoundingClientRect().left - x0 + 100) > 2) bad.push('drag'); }
      const c = Z.W.length; Z.toggle('shutters'); if (Z.W.length !== c + 1) bad.push('open a tool'); Z.toggle('shutters'); if (Z.W.length !== c) bad.push('close a tool'); if (document.documentElement.scrollWidth > innerWidth) bad.push('wide'); Z.close(); if (document.querySelector('.ccw, #cc') || document.body.classList.contains('cc')) bad.push('left behind');
      ls === null ? localStorage.removeItem('house3d.center') : localStorage.setItem('house3d.center', ls); a.store.set(keep, { record: false }); return bad.length ? [...new Set(bad)].join(', ') : 'ok'; });
    if (info.center !== 'ok') errors.push('centre: ' + info.center);
    // line by line: every line of the boards has its route on the page, its points and no codes; a decision is kept. The remote: the board fills the window, the house is not drawn, a tap can mark and not cut
    info.linePlan = await page.evaluate(() => {
      const a = window.__app, bad = [], ls = localStorage.getItem('house3d.elReview'); a.ui.openLine(); const E = a.ui.ePlan, L = E.L, C = a.data.electricalCircuits, ids = new Set(L.list.map(x => x.id)); for (const l of C.lines) if (!ids.has(l.id)) bad.push('missing ' + l.id); for (const i of Object.keys(a.data.electricalReview.lines)) if (!ids.has(i)) bad.push('review ' + i);
      if (E.box.querySelectorAll('.lp-way').length < 40) bad.push('all lines');
      L.list.forEach((x, i) => { L.go(i); if (x.l && x.l.length_m > 1 && !E.box.querySelector('.lp-way:not(.under)')) bad.push('no route ' + x.id); const on = E.box.querySelectorAll('.ep-sign.on').length, n = x.l ? x.l.points.filter(p => { const q = L.pts.get(p); return (q.floor === E.floor || (E.floor === 'site' && q.lights?.some(i => L.pts.get(i).floor === 'site'))) && q.role !== 'coveFeed'; }).length : 0; if (on !== n) bad.push(`points ${x.id} ${on}/${n}`); if (/[A-Z]{1,2}-?[A-Z0-9]*-\d/.test(E.note.querySelector('.lp-info').textContent)) bad.push('code ' + x.id); });
      a.ui.openLine('W3'); const b = E.box.querySelector('[data-lp=change]'), r = b.getBoundingClientRect(); if (document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) !== b) bad.push('button hidden'); b.click(); if (L.done.W3?.state !== 'change' || !E.box.querySelector('[data-lp=change].on')) bad.push('decision'); if (document.documentElement.scrollWidth > innerWidth) bad.push('wide'); E.close(); delete L.done.W3; ls === null ? localStorage.removeItem('house3d.elReview') : localStorage.setItem('house3d.elReview', ls);
      const P = a.ui.panelView, win = { ...P.win }, keep = structuredClone(a.store.get()); P.asRemote(true); const w = document.getElementById('pv').getBoundingClientRect(); if (Math.abs(w.width - innerWidth) > 1 || !a.viewer.paused) bad.push('remote window'); P.list = false; P.win.zoom = 1; P.win.tap = 'mark'; P.draw(); const box = document.querySelector('.pv-scroll'), g = box.firstElementChild.getBoundingClientRect(), q = box.getBoundingClientRect(); if (g.width > q.width || g.height > q.height + 1 || Math.max(g.width / q.width, g.height / q.height) < 0.85) bad.push('board does not fill the window');
      box.querySelector('[data-id="S3"]').dispatchEvent(new MouseEvent('click', { bubbles: true })); if (a.store.get().elCircuit !== 'S3' || !a.store.get().elKeep || P.live.isOff('S3')) bad.push('mark'); delete P.list; P.asRemote(false); P.live.reset(); P.live.stop(); P.win = win; P.keepWin(); if (a.viewer.paused) bad.push('still paused'); a.store.set(keep, { record: false }); return bad.length ? bad.slice(0, 8).join(', ') : 'ok';
    });
    if (info.linePlan !== 'ok') errors.push('line by line / remote window: ' + info.linePlan);
    // the sun against a second, simpler formula (Spencer), and the rays through a shutter only while the sun really stands in front of that window
    info.sunRays = await page.evaluate(() => {
      const a = window.__app, W = a.modules.windows, keep = a.store.get(), r = Math.PI / 180, la = a.coords.lat * r; let worst = 0, seen = 0, none = 0;
      const spencer = (date, min) => { const [Y, M, D] = date.split('-').map(Number), n = Math.round((Date.UTC(Y, M - 1, D) - Date.UTC(Y, 0, 0)) / 864e5), off = M > 3 && M < 11 ? 3 : 2, G = 2 * Math.PI * (n - 1 + (min / 60 - off - 12) / 24) / 365, d = 0.006918 - 0.399912 * Math.cos(G) + 0.070257 * Math.sin(G) - 0.006758 * Math.cos(2 * G) + 0.000907 * Math.sin(2 * G) - 0.002697 * Math.cos(3 * G) + 0.00148 * Math.sin(3 * G), e = 229.18 * (0.000075 + 0.001868 * Math.cos(G) - 0.032077 * Math.sin(G) - 0.014615 * Math.cos(2 * G) - 0.040849 * Math.sin(2 * G)), h = ((min + e + 4 * a.coords.lon - 60 * off) / 4 - 180) * r;
        const up = Math.sin(la) * Math.sin(d) + Math.cos(la) * Math.cos(d) * Math.cos(h), east = -Math.cos(d) * Math.sin(h), north = Math.cos(la) * Math.sin(d) - Math.sin(la) * Math.cos(d) * Math.cos(h), g = a.coords.trueNorthGridAz * r; return [east * Math.cos(g) + north * Math.sin(g), up, -(north * Math.cos(g) - east * Math.sin(g))]; };
      for (const date of ['2026-12-24', '2026-03-21', '2026-06-21', '2026-09-21']) for (let m = 480; m <= 1080; m += 60) { const s = spencer(date, m), d = a.sun.dirAt(date, m); if (s[1] < 0.08) continue; worst = Math.max(worst, Math.acos(Math.min(1, s[0] * d.x + s[1] * d.y + s[2] * d.z)) / r); }
      if (worst > 0.6) return `the sun is ${worst.toFixed(2)} degrees away`;
      for (const id of ['F03', 'F04', 'G17']) { const o = W.shutters.find(s => s.it.id === id); if (!o) continue; for (const x of W.shutters) x.set(0); o.set(o.vent()); for (const m of [540, 720, 900]) { a.store.set({ sun: { ...a.store.get().sun, date: '2026-12-24', minutes: m } }, { record: false }); W.light.make(); const s = spencer('2026-12-24', m), front = s[0] * o.f.V.x + s[2] * o.f.V.z; if (W.light.count && front <= 0) return `${id} ${m}: rays with the sun behind the wall`; W.light.count ? seen++ : none++; } o.set(0); }
      a.store.set(keep, { record: false }); return `ok, ${worst.toFixed(2)} deg, rays ${seen}, none ${none}`;
    });
    if (!info.sunRays.startsWith('ok')) errors.push('sun: ' + info.sunRays);
    // house map: a plan per floor, a click on the ground slab starts walk mode there; a click while walking opens the inspect card
    info.mapWalk = await (async () => {
      const r = await page.evaluate(() => {
        const a = window.__app, mm = a.minimap; if (!mm || mm.mode !== 'house' || mm.plans.length < 3) return { err: 'plans ' + (mm?.plans.length) };
        const gs = a.data.floorGround.slab.find(s => s.id === 'GS1').footprintITM; const c = gs.reduce((s, q) => [s[0] + q[0] / gs.length, s[1] + q[1] / gs.length], [0, 0]);
        const [x, z] = a.coords.xz(c[0], c[1]); const [px, py] = mm.toPx(x, z); const back = mm.toWorld(px, py);
        if (Math.hypot(back[0] - x, back[1] - z) > 1e-6) return { err: 'map px <-> world' };
        document.getElementById('info').classList.add('hidden'); a.setTool('inspect');
        return { ok: a.nav.walkAt(x, z, 0), walking: a.nav.walking };
      });
      if (!r.ok || !r.walking) return JSON.stringify(r);
      await page.waitForTimeout(300);
      const box = await page.locator('#viewport > canvas:not(#minimap)').boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 + 40); await page.waitForTimeout(300);
      const shown = await page.evaluate(() => { const v = !document.getElementById('info').classList.contains('hidden'); window.__app.nav.stopWalk(); return v; });
      return shown ? 'ok' : 'no inspect card while walking';
    })();
    if (info.mapWalk !== 'ok') errors.push('map walk: ' + info.mapWalk);
    // מגרש וסביבה – parts (tags.json floors[site].parts): switch + own opacity on the part's components only
    info.siteParts = await page.evaluate(() => {
      const a = window.__app, parts = a.data.tags.floors.find(f => f.id === 'site').parts || [];
      for (const id of ['neighbors', 'soil', 'garden']) if (!parts.some(p => p.id === id)) return 'missing part ' + id;
      a.store.set({ layers: { ...a.store.get().layers, gardenTurf: true, topoPlanned: true }, partOpacity: { garden: 0.4 } });
      const op = (layer) => { let v = null; a.registry.items.find(i => i.tags.layer === layer && i.object.visible)?.object.traverse(o => { if (o.isMesh && v == null) v = (Array.isArray(o.material) ? o.material[0] : o.material).opacity; }); return v; };
      const g = op('gardenTurf'), t = op('topoPlanned');
      a.store.set({ partOpacity: {} });
      // the gardens belong to "מגרש וסביבה": hiding the floor hides them (Avihai 14.11.2026)
      const st = a.store.get(); a.store.set({ floors: { ...st.floors, site: { ...st.floors.site, visible: false } } });
      const left = a.registry.items.filter(i => /^garden/.test(i.tags.layer) && i.object.visible).length;
      a.store.set({ floors: st.floors });
      if (left) return `${left} garden parts visible with the site floor hidden`;
      return g != null && g < 0.5 && (t == null || t > 0.99) ? 'ok' : `turf ${g} topo ${t}`;
    });
    if (info.siteParts !== 'ok') errors.push('site parts: ' + info.siteParts);
    await page.evaluate(() => { localStorage.clear(); });
    const errs2 = await page.evaluate(() => window.__errors);
    errors.push(...errs2.filter(e => !(info.errors || []).includes(e)));
  }
  errors.push(...(info.errors || []));
  results[name] = { ...info, errors };
  if (shotsDir) { fs.mkdirSync(shotsDir, { recursive: true }); await page.screenshot({ path: path.join(shotsDir, `${name}.png`) }); }
  if (errors.length) failed = true;
  await ctx.close();
}
await browser.close();
server.close();
console.log(JSON.stringify(results, null, 1));
process.exit(failed ? 1 : 0);
