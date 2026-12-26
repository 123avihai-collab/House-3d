// The tiles (src/tiling): the design and its layouts (pure), then the model and the tile plans in a browser, desktop and phone together.
// Every zone of the house has a tile; every layout covers its floor exactly, for every pattern; the finish passes through the permit spots; one joint grid outdoors;
// a choice in the plans reaches the model; the pool, the coping, the walls and the workbook. Screenshots: node tests/tiling.mjs --shots <dir>
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
import http from 'http';
import fs from 'fs';
import path from 'path';
import { load } from '../tools/finishes/lay_tiles.mjs';
import { TilePlan } from '../src/tiling/plan.js';
import { patternOf, clipRect, area } from '../src/tiling/layout.js';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const shotsDir = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(req.url.split('?')[0].split('#')[0]));
  const f = p.endsWith('/') ? path.join(p, 'index.html') : p;
  fs.readFile(f, (err, buf) => { if (err) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); res.end(buf); });
}).listen(0);
const url = `http://127.0.0.1:${server.address().port}/index.html#open=last`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let failed = false;
const fail = (...a) => { failed = true; console.error(...a); };


// ---- pure
{ const data = load(), P = new TilePlan(data), C = P.C;
  const none = P.zones.filter(z => !P.setOf[z.key]).map(z => z.name); if (none.length) fail('no tile in', none);
  // every pattern: tiles and joints fill a floor, no overlap (the joints are the part that is left)
  for (const p of C.patterns) for (const [L, W] of [[1.2, 0.6], [1.2, 0.2], [0.6, 0.6]]) { if (L / W < (p.minRatio || 0) || L / W > (p.maxRatio || 99)) continue;
    const j = 0.003, R = [[0, 0], [6, 0], [6, 4], [0, 4]], T = [...patternOf(p, L, W, j).tiles(0.13, 0.07, 0, 0, 6, 4)].filter(t => t.x0 < 6 && t.y0 < 4 && t.x0 + t.L > 0 && t.y0 + t.W > 0);
    for (let i = 0; i < T.length; i++) for (let k = i + 1; k < T.length; k++) { const a = T[i], b = T[k]; if (a.x0 < b.x0 + b.L - 1e-6 && b.x0 < a.x0 + a.L - 1e-6 && a.y0 < b.y0 + b.W - 1e-6 && b.y0 < a.y0 + a.W - 1e-6) { fail('tiles overlap', p.id, L, W, a, b); i = k = 1e9; } }
    const grown = T.reduce((s, t) => { const q = clipRect(R, t.x0 - j / 2, t.y0 - j / 2, t.x0 + t.L + j / 2, t.y0 + t.W + j / 2); return s + (q.length > 2 ? Math.abs(area(q)) : 0); }, 0); if (Math.abs(grown - 24) > 24 * 0.002) fail('pattern leaves a gap', p.id, L, W, grown); }
  for (const z of P.zones) { const strips = data.tilingDoorStrips.zones[z.key], ringA = (R) => Math.abs(area(R)), want = strips ? strips.reduce((a, p) => a + ringA(p.ringITM) - (p.holesITM || []).reduce((b, h) => b + ringA(h), 0), 0) : z.r.area;   // with the strips in its doorways
    const L = P.layout(z.key), s = L.stats, S = L.size.l_m * L.size.w_m; if (Math.abs(s.zoneArea_m2 - want) > 0.02) fail('zone area', z.name, s.zoneArea_m2, want);
    if (s.tileArea_m2 > s.zoneArea_m2 + 1e-6 || s.tileArea_m2 < s.zoneArea_m2 * 0.96) fail('tile area', z.name, s.tileArea_m2, s.zoneArea_m2); if (L.q.layTiles > L.q.noReuse || L.q.layTiles * S < s.tileArea_m2 * 0.995 || L.q.order < L.q.layTiles) fail('tiles to buy', z.name, L.q); }
  const T0 = P.sets.map(s => P.setTotals(s.id)); for (const s of P.sets) if (!s.follow) P.set(s.id, { goal: 'save' }); const T1 = P.sets.map(s => P.setTotals(s.id)), n = (T) => T.reduce((a, t) => a + t.tiles, 0); if (n(T1) >= n(T0)) fail('saving does not save', n(T0), n(T1)); P.reset();
  // the rules of the owner: one tile for the central space, corridors and stairs; one for all the bedrooms; the parents' room its own
  P.set('stairs', { finish: 'terrazzo' }); if (['central', 'corridors', 'stairs'].some(i => P.choiceOf(i).finish !== 'terrazzo')) fail('one tile for the central space'); P.set('corridors', { pattern: 'half' }); if (P.choiceOf('central').pattern !== 'grid') fail('pattern of the corridors');
  if (P.setBy.bedrooms.zones.length !== 6 || P.choiceOf('parents').finish === P.choiceOf('bedrooms').finish) fail('bedrooms'); P.set('central', { pattern: 'herringbone' }); if (!P.fits('herringbone', P.choiceOf('central').size)) fail('herringbone size'); P.reset();
  const g = P.setBy.outdoor.zones, starts = new Set(g.map(k => { const L = P.layout(k); return L.frame.toWorld(L.start).map(v => v.toFixed(4)).join(); })); if (starts.size !== 1) fail('outdoor grid', starts.size);
  for (const f of P.followers) { const L = P.layout(f.key), M = P.layout(f.follow); if (!L.pieces.length || L.frame.toWorld(L.start).some((v, i) => Math.abs(v - M.frame.toWorld(M.start)[i]) > 1e-6)) fail('follower off the grid', f.key); }
  for (const s of P.sets.filter(x => x.walls)) for (const z of C.wallSizes) { const w = P.wallLayout(s.id, { size: z.id }); if (!w || w.runs.length < 4) { fail('walls', s.id); continue; } for (const r of w.runs) { const h = r.holes.reduce((a, q) => a + (Math.min(q.u1, r.u1) - Math.max(q.u0, r.u0)) * (Math.min(q.z1, w.z1) - Math.max(q.z0, w.z0)), 0), want = (r.u1 - r.u0) * (w.z1 - w.z0) - h, got = r.pieces.reduce((a, p) => a + p.rects.reduce((b, q) => b + (q[1] - q[0]) * (q[3] - q[2]), 0), 0); if (got > want + 1e-6 || got < want * 0.94) fail('wall tiles', s.id, z.id, got, want); } }
  for (const x of P.stairs().list) { const t = x.pieces.filter(p => p.kind === 'tread').length, r = x.pieces.filter(p => p.kind === 'riser').length; if (!t || r < t || x.pieces.some(p => p.l > 3 || p.w <= 0)) fail('stairs', x.st.id, t, r); }
  console.log('design:', P.zones.length, 'zones,', P.sets.length, 'spaces,', n(T0), 'tiles, saving', n(T1)); }

// ---- the browser
await Promise.all([['desktop', { viewport: { width: 1500, height: 900 }, acceptDownloads: true }], ['phone', { ...devices['Pixel 7'], acceptDownloads: true }]].map(async ([name, opts]) => {
  const ctx = await browser.newContext(opts), page = await ctx.newPage(), errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', e => errors.push(String(e))); page.on('requestfailed', r => errors.push('request failed: ' + r.url()));
  await page.goto(url); await page.waitForFunction(() => window.__ready === true || (window.__errors && window.__errors.length), null, { timeout: 180000 });
  if (!await page.evaluate(() => !!window.__app)) throw new Error('load: ' + JSON.stringify(await page.evaluate(() => window.__errors)));
  const info = await page.evaluate(async () => {
    const a = window.__app, W = a.modules.finishes.tiling, U = a.ui, bad = [], r = { bad }, Q = (x) => document.querySelector(x), items = (k) => a.registry.items.filter(i => i.meta.kind === k);
    W.reset(); W.local(); a.store.set({ layers: { ...a.store.get().layers, floorTile: true, extTile: true, wetTile: true, poolHatches: true }, proposals: false }, { label: 'layers' });
    r.items = items('tiles').filter(i => !i.meta.variant).length; r.zones = W.zones.length; if (r.items !== r.zones) bad.push(`tiles in ${r.items} of ${r.zones} zones`); if (a.registry.items.some(i => i.meta.kind === 'floorLayer' && i.tags.layer === 'floorTile')) bad.push('a floor without a tile');
    if (items('tiles').filter(i => i.meta.variant).length !== W.followers.length) bad.push('followers'); if (items('wetTile').length !== W.sets.filter(s => s.walls).length) bad.push('wall cladding ' + items('wetTile').length); if (items('stairTiles').filter(i => /^stairTiles-ST[12]/.test(i.meta.id)).length < 2) bad.push('interior stairs');
    const H0 = a.modules.finishes.ctx.coords.H0, EXR = a.modules.finishes.EX?.rooms || []; r.ext = { bad: [] };
    const HZ = a.modules.finishes.hatches;
    if (HZ) { a.store.set({ layers: { ...a.store.get().layers, poolHatches: true } }, { label: 'layers' });
      const ids = Object.keys(HZ.lids), L = HZ.lids[ids[0]]; L.t = 1; HZ.pose(ids[0]);
      const ang = 2 * Math.acos(Math.min(1, Math.abs(L.lid.quaternion.w))) * 180 / Math.PI;
      r.hatch = { n: ids.length, items: a.registry.items.filter(i => i.meta.kind === 'hatch').length, ang: +ang.toFixed(2), want: HZ.P.openAngle_deg, attached: L.objs.size };
      L.t = 0; HZ.pose(ids[0]); r.hatch.closed = +(2 * Math.acos(Math.min(1, Math.abs(L.lid.quaternion.w))) * 180 / Math.PI).toFixed(3); if (ids.length !== r.hatch.items || Math.abs(r.hatch.ang - r.hatch.want) > 0.1 || !r.hatch.attached || r.hatch.closed) bad.push('hatches ' + JSON.stringify(r.hatch)); }
    for (const z of W.zones.filter(z => z.r.outdoor && !z.r.hatch && !z.r.stairLanding && !z.r.step)) {
      for (const sp of z.r.spots) { const d = z.zTop(sp.E, sp.N) - (sp.z - H0); const rs = (z.r.raisedSpots || []).find(x => x.handle === sp.handle);
        // a spot inside a raised piece (concrete too high for the permit level – listed in raisedSpots): the finish = the raised level
        if (rs ? Math.abs(z.zTop(sp.E, sp.N) - (rs.raisedTo - H0)) > 0.001 : Math.abs(d) > 0.001) r.ext.bad.push([z.key, sp.handle, +d.toFixed(4)]); }
      const tl = z.r.layers.find(l => l.id === 'extTile'), st = z.r.layers.reduce((a2, l) => a2 + (l.dz0 != null ? l.thickness_m : 0), 0);
      if (Math.abs(tl.dz1) > 1e-6 || Math.abs(st + z.r.layers.find(l => l.id === 'extFill').dz1) > 1e-6) r.ext.bad.push([z.key, 'stack']);
    }
    // step fronts (exterior.json risers): built, cut where the tile joints of the higher zone cross the edge (all zones tiled here)
    r.risers = { want: (a.modules.finishes.EX?.risers || []).length, items: a.registry.items.filter(i => i.meta.kind === 'riserTiles').length, ...(a.modules.finishes.riserStats || {}) };
    // tiled outdoor stairs (exterior.json stairs): one item per stair, a piece on every tread and riser, the finish on the source levels
    const ST = a.modules.finishes.EX?.stairs || [];
    r.stairs = ST.map(S => ({ id: S.id, item: a.registry.items.some(i => i.meta.kind === 'stairTiles' && i.meta.id === 'stairTiles-' + S.id), n: S.pieces.length, want: S.treads + S.risers,
      top: Math.max(...S.pieces.map(p => p.z1)), srcTop: Math.max(...S.finishProfile.map(p => p[1])) }));
    if (!r.risers.items || !(r.risers.pieces > r.risers.want) || r.stairs.some(s => !s.item || s.n < s.want || Math.abs(s.top - s.srcTop) > 0.002)) bad.push('steps ' + JSON.stringify([r.risers, r.stairs]));
    if (items('changeMark').length !== EXR.filter(x => x.change).length || r.ext.bad.length) bad.push('exterior ' + JSON.stringify(r.ext.bad)); for (const x of EXR) if (x.surface?.minZ != null && x.check.fillMin_m < x.check.minFill_m - 1e-6) bad.push(x.room + ' below K-21 minimum');
    { const st = a.store.get(), F = Object.fromEntries(Object.entries(st.floors).map(([k, f]) => [k, { ...f, visible: true }])), seen = () => items('wetTile').filter(i => /^WT-unit/.test(i.meta.id) && i.object.visible && i.object.children.some(c => c.visible)).length, set = (on) => a.store.set({ floors: F, layers: { ...a.store.get().layers, wetTile: true, unitPartitions: on } }, { record: false }); set(false); const off = seen(); set(true); if (off !== 0 || seen() !== 2) bad.push(`unit cladding ${off} without partitions, ${seen()} with`); a.store.set({ floors: st.floors, layers: st.layers }, { record: false }); }
    // the tile plans: every space opens, a choice is kept and reaches the model on the way back
    U.hub.open('plans'); Q('[data-plan="tiles-central"]').click(); const TP = U.tilePlans, frame = () => new Promise(q => requestAnimationFrame(() => requestAnimationFrame(q))); if (!TP.on || !a.viewer.paused) bad.push('plans do not open');
    const ink = async () => { await frame(); const c = TP.cv, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4 * 97) if (Math.abs(d[i] - 243) + Math.abs(d[i + 1] - 245) + Math.abs(d[i + 2] - 248) > 12) n++; return n / (d.length / (4 * 97)); };
    for (const s of W.sets) { U.openTiles(s.id); const v = await ink(); if (v < 0.08) bad.push(`empty plan ${s.id} ${v.toFixed(3)}`); if (s.walls) { U.openTiles(s.id, 'wall'); if (await ink() < 0.08) bad.push('empty walls ' + s.id); } }
    for (const k of ['pool', 'coping', 'materials', 'order']) { Q(`[data-space="${k}"]`).click(); await frame(); if (k === 'pool' ? await ink() < 0.08 : !Q('.tp-page').children.length || Q('.tp-page').hidden) bad.push('empty page ' + k); }
    { const j = a.registry.items.filter(i => ['floorTile', 'extTile', 'poolTile', 'poolCoping', 'wetTile'].includes(i.tags.layer) && i.meta.onClick && !/hatch|מכסה/.test(JSON.stringify([i.meta.id, i.meta.name, i.meta.zone]))); if (j.length) bad.push('a click on tiles jumps to the plans: ' + j.map(i => i.meta.id)); }
    U.openTiles('central'); const cv = TP.cv.getBoundingClientRect(); if (cv.width < 200 || cv.height < 200 || document.querySelector('.tp').scrollWidth > innerWidth + 1) bad.push(`board ${cv.width}x${cv.height}`);
    Q('.tp [data-fin="terrazzo"]').click(); Q('.tp [data-size="60x60"]').click(); for (const k of ['cuts', 'peel', 'lines']) Q(`.tp [data-to="${k}"]`).click(); if (await ink() < 0.08) bad.push('empty peel');
    U.openTiles('central'); Q('.tp [data-to="move"]').click(); const o0 = W.offset(TP.now()[0]).join(); if (!TP.drag(0.1, 0.05)) bad.push('drag'); TP.dropped(); if (W.offset(TP.now()[0]).join() === o0) bad.push('drag does not move'); Q('.tp [data-tp="auto"]').click(); if (W.offset(TP.now()[0]).join() !== o0) bad.push('back to the calculated layout');
    U.openTiles('WC1@ground', 'wall'); Q('.tp [data-wsize="30x60"]').click(); Q('.tp [data-tp="copy"]').click(); if (W.sets.some(s => s.walls && W.wallOf(s.id).size !== '30x60')) bad.push('copy to all bathrooms');
    TP.close(); if (a.viewer.paused || Q('.tp')) bad.push('plans do not close'); if (!items('tiles').some(i => i.meta.zone === W.setBy.corridors.zones[0] && i.meta.name.includes('60×60') && i.meta.name.includes('טרצו'))) bad.push('the choice is not in the model'); if (!items('wetTile').every(i => i.meta.rows[0][1].includes('30×60'))) bad.push('the walls are not in the model');
    if (!JSON.parse(localStorage.getItem('house3d.tileDesign')).sets.central) bad.push('not kept'); W.reset(); W.local(); W.rebuild(); for (const id of ['central', 'stairs', 'outdoor', 'WC1@first']) W.show(id);
    delete r.stairs; return r;
  });
  if (info.bad.length) fail(name, info.bad);
  // pool tiling + coping (src/tiling/pool.js): drawn, quantities = the derived areas, a change rebuilds, coping covers the walls
  const pool = await page.evaluate(async () => {
    const a = window.__app, P = a.modules.finishes.pool; if (!P) return { missing: true };
    try { localStorage.removeItem('house3d.poolTiling'); } catch {}
    await P.set(null);
    a.store.set({ floors: Object.fromEntries(Object.entries(a.store.get().floors).map(([k, f]) => [k, { ...f, visible: true }])), layers: { ...a.store.get().layers, poolTile: true, poolCoping: true } }, { label: 'layers' });
    const kinds = () => a.registry.items.filter(i => ['poolTiles', 'poolCoping'].includes(i.meta.kind));
    const r = { items0: kinds().length, visible0: kinds().filter(i => i.object.visible).length, panel: (a.ui.openTiles('pool'), !!document.querySelector('.tp .pool-ed')) };
    const S = P.S, q = P.quantities();
    r.q = { floor: q.floor, walls: q.walls, steps: q.steps, total: q.total, wallH: q.wallH };
    r.wallExpect = S.areas.perimeterInner_m * (S.copingTop - P.c.coping.thick_m - S.floor) - S.areas.wallCoveredByBlocks_m2;
    // coping: the runs cover the perimeter of the wall tops (long sides over the corners)
    const cp = P.copingPieces(), wt = S.wallThickness_m, oh = P.c.coping.overhang_m;
    // mitre corners (default): each side's outer edge = inner side + 2 × wall (− the corner joints); centre-line length of the coping
    r.copLen = cp.runs.reduce((s, x) => s + x.len, 0);
    r.copExpect = S.innerSides_m.reduce((s, L) => s + L + 2 * wt - P.c.coping.joint_mm / 1000 * Math.SQRT2, 0);
    r.centre = P.quantities().coping.len_m; r.centreExpect = S.innerSides_m.reduce((s, L) => s + L, 0) + 4 * (wt - oh);
    a.ui.openTiles('coping'); r.planSvg = !!document.querySelector('.tp .coping-plan polygon') && document.querySelectorAll('.tp .coping-strip').length === 4;
    r.cutRows = document.querySelectorAll('.tp .coping-ed table')[1]?.querySelectorAll('tr').length || 0;
    r.pieces = cp.pieces.length; r.maxPiece = Math.max(...cp.runs.map(x => x.piece_m));
    await P.set({ tile: 'porc3060', color: 'white', coping: { material: 'basalt', length_m: 1.0, edge: 'square' } });
    r.items1 = kinds().length; r.pieces1 = P.copingPieces().pieces.length; r.tile1 = P.c.tile;
    await P.set(null); a.ui.tilePlans.close();
    return r;
  });
  if (pool.missing || pool.items0 !== 5 || pool.visible0 !== 5 || !pool.panel || pool.items1 !== 5 || pool.tile1 !== 'porc3060' || pool.pieces1 >= pool.pieces
    || Math.abs(pool.q.walls - pool.wallExpect) > 1e-6 || Math.abs(pool.q.total - pool.q.floor - pool.q.walls - pool.q.steps) > 1e-6 || Math.abs(pool.copLen - pool.copExpect) > 2e-3 || pool.maxPiece > 0.6 + 1e-9 || Math.abs(pool.centre - pool.centreExpect) > 0.02 || !pool.planSvg || pool.cutRows < 3)
    fail(name, 'pool tiling check failed', pool);
  // export
  await page.evaluate(() => { window.__app.viewer.paused = true; });   // two software-drawn scenes in one browser starve the download; the export itself does not draw
  const dl = page.waitForEvent('download', { timeout: 20000 }).catch(() => null);
  await page.evaluate(() => window.__app.modules.finishes.tiling.exportXlsx());
  const d = await dl;
  let xlsx = 0;
  if (d) { const p = await d.path(); const buf = fs.readFileSync(p); xlsx = buf.length; if (buf[0] !== 0x50 || buf[1] !== 0x4b) fail(name, 'export is not an xlsx'); } else fail(name, 'no export download');
  await page.evaluate(() => { window.__app.viewer.paused = false; });
  if (shotsDir) { fs.mkdirSync(shotsDir, { recursive: true }); for (const k of ['central', 'outdoor', 'pool']) { await page.evaluate((id) => window.__app.ui.openTiles(id), k); await page.waitForTimeout(900); await page.screenshot({ path: path.join(shotsDir, `tiles-${name}-${k}.png`) }); } }
  console.log(name, JSON.stringify({ ...info, bad: undefined, ext: undefined, xlsx, pool: [pool.items0, pool.q?.total] }));
  const errs = errors.filter(e => !/favicon/.test(e)); if (errs.length) fail(name, 'console errors', errs.slice(0, 5)); await ctx.close();
}));
await browser.close(); server.close();
if (failed) { console.error('tiling: FAILED'); process.exit(1); }
console.log('tiling: OK');
