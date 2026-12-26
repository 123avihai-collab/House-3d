// Headless test of the finishes layer (src/finishes): plaster by type, waterproofing, tiling prep, room names.
// Checks: no console errors; the layer totals equal the derived data; a type override moves the area between types;
// the Excel export produces a real xlsx file. Optional screenshots: node tests/finishes.mjs --shots <dir>
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
import http from 'http';
import fs from 'fs';
import path from 'path';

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
const data = JSON.parse(fs.readFileSync(path.join(root, 'data/finishes/plaster/surfaces.json'), 'utf8'));
const want = {};
for (const s of [...data.walls, ...data.ceilings]) want[s.type] = (want[s.type] || 0) + s.net;
for (const s of [...data.tops, ...data.reveals, ...data.beams, ...(data.patches || [])]) want[s.type] = (want[s.type] || 0) + s.area;

for (const [name, opts] of [['desktop', { viewport: { width: 1500, height: 900 }, acceptDownloads: true }], ['phone', { ...devices['Pixel 7'], acceptDownloads: true }]]) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  page.on('requestfailed', r => errors.push('request failed: ' + r.url()));
  await page.goto(url);
  await page.waitForFunction(() => window.__ready === true || (window.__errors && window.__errors.length), null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  const bare = await page.evaluate(() => {   // plaster on both sides: no edge line of the concrete is left behind it; plaster off: they come back
    const a = window.__app, L = a.store.get().layers, edge = new Set(['36424e', 'ff9800']), n = () => { let k = 0; for (const i of a.registry.items) if (i.object.visible && ['structure', 'walls'].includes(i.tags.system)) i.object.traverse(o => { if (o.isLineSegments && o.visible && !o.userData.annotation && !o.material.isLineDashedMaterial && edge.has(o.material.color?.getHexString())) k++; }); return k; };
    const beam = a.registry.items.find(i => i.tags.layer === 'groundBeams' && i.meta.id === 'B-31'), one = () => { let c; beam.object.traverse(o => { if (o.isMesh && !c) c = o.material.color.getHexString(); }); return c; }; const c0 = one();
    const n0 = n(); a.store.set({ layers: { ...L, plaster_interior: true, plaster_exterior: true } }, { record: false }); const n1 = n(), c1 = one(); a.store.set({ layers: L }, { record: false }); return [n0, n1, n(), c0, c1, one()];
  });
  if (!(bare[0] > 50 && bare[1] === 0 && bare[2] === bare[0] && bare[3] !== bare[4] && bare[5] === bare[3])) { failed = true; console.log('x edge lines / colours by kind behind the plaster', bare); }
  const info = await page.evaluate(() => {
    const a = window.__app, F = a.modules.finishes;
    const all = a.data.layers.groups.filter(g => ['plaster', 'waterproofingGroup', 'tilingInterior', 'tilingExterior'].includes(g.id)).flatMap(g => g.layers.map(l => l.id)).filter(id => id !== 'waterproofing');
    const before = a.registry.items.length;
    a.store.set({ layers: { ...a.store.get().layers, ...Object.fromEntries(all.map(l => [l, true])) }, stageIndex: a.data.tags.sequence.length - 1 });
    const items = a.registry.items.filter(i => i.meta.kind === 'plaster');
    const shown = items.filter(i => i.object.visible).length;
    const T = F.totals();
    return { before, after: a.registry.items.length, plasterItems: items.length, shown, byType: T.byType, extras: T.extras, tiling: T.tiling,
      waterproof: a.registry.items.filter(i => i.meta.kind === 'waterproofing').length, floorLayers: a.registry.items.filter(i => i.meta.kind === 'floorLayer').length, cladding: a.registry.items.filter(i => i.meta.kind === 'cladding').length,
      offByDefault: a.data.layers.groups.filter(g => ['plaster', 'waterproofingGroup', 'tilingInterior', 'tilingExterior', 'cladding'].includes(g.id)).flatMap(g => g.layers).filter(l => !['waterproofing', 'wetProofing', 'claddingStone', 'claddingAluminium'].includes(l.id)).every(l => l.visible === false),
      wetOnByDefault: a.data.layers.groups.find(g => g.id === 'waterproofingGroup').layers.find(l => l.id === 'wetProofing').visible === true,
      lastGroup: a.data.layers.groups.at(-1).id, undrawnPlaster: items.filter(i => ['plaster_membrane', 'plaster_none', 'plaster_cladding'].includes(i.tags.layer)).length,
      labels: a.registry.items.filter(i => i.meta.kind === 'room').length };
  });
  const diff = Object.entries(want).map(([k, v]) => Math.abs((info.byType[k] || 0) - v)).reduce((a, b) => Math.max(a, b), 0);
  info.maxDiff_m2 = +diff.toFixed(4);
  if (diff > 0.01) { failed = true; console.error(name, 'totals differ from data', diff); }
  // override: an interior wall face -> scratch coat, area moves between types
  const ov = await page.evaluate(async () => {
    const a = window.__app, F = a.modules.finishes;
    const s = F.surf.find(x => x.cat === 'wall' && x.type === 'interior' && x.net > 2);
    const b = F.totals().byType;
    await F.setType(s, 'exterior');
    const c = F.totals().byType;
    // pick through the triangle map
    const it = a.registry.items.find(i => i.meta.kind === 'plaster' && i.tags.layer === 'plaster_exterior' && i.tags.floor === s.floor);
    const fi = it.object.userData.faceMap.indexOf(s.key);
    it.meta.onClick({ object: it.object, faceIndex: fi, point: it.object.position });
    const shown = document.querySelector('#info h3')?.textContent || '';
    await F.setType(s, s.defaultType);
    const d = F.totals().byType;
    return { key: s.key, net: s.net, moved: +(c.exterior - (b.exterior || 0)).toFixed(3), back: +((d.interior || 0) - (b.interior || 0)).toFixed(3), info: shown };
  });
  info.override = ov;
  if (Math.abs(ov.moved - ov.net) > 0.001 || Math.abs(ov.back) > 0.001 || !ov.info.includes('טיח')) { failed = true; console.error(name, 'override failed', ov); }
  if (!info.offByDefault || info.lastGroup !== 'cladding' || info.undrawnPlaster || info.floorLayers < 4) { failed = true; console.error(name, 'layers check failed', info); }
  // putty (שפכטל) over the interior plaster and the gypsum: switched on, never more than the plaster under it, gone with the boards
  const pt = await page.evaluate(() => {
    const a = window.__app, F = a.modules.finishes, P = F.putty, set = (o) => a.store.set({ layers: { ...a.store.get().layers, ...o } });
    set({ puttyWalls: true, puttyGypsum: true, droppedCeiling: true });
    const it = a.registry.items.filter(i => i.meta.kind === 'putty'), on = it.filter(i => i.object.visible).length, by = F.totals().byType, m2 = Object.values(P.m2).reduce((x, y) => x + y, 0), most = (by.interior || 0) + (by.skim || 0);
    const boards = P.gyp.every(g => g.m.visible); set({ droppedCeiling: false }); const gone = P.gyp.every(g => !g.m.visible); set({ puttyWalls: false, puttyGypsum: false, droppedCeiling: true });
    return { items: it.length, on, m2: +m2.toFixed(1), most: +most.toFixed(1), boards, gone, off: it.every(i => !i.object.visible) };
  });
  info.putty = pt;
  if (pt.on < 7 || !(pt.m2 > pt.most * 0.7 && pt.m2 <= pt.most + 0.1) || !pt.boards || !pt.gone || !pt.off) { failed = true; console.error(name, 'putty check failed', pt); }
  // waterproofing heights from the panel (defaults 0.20 / 1.5 – provisional): area follows, rebuilt, back to the default
  const wp = await page.evaluate(async (dataWall) => {
    const a = window.__app, F = a.modules.finishes;
    const r = { def: { ...F.wpH }, items: a.registry.items.filter(i => i.meta.kind === 'waterproofing').length, wall0: +F.totals().extras.waterproofWalls.toFixed(3), data: dataWall };
    await F.setWp({ wet: 0.3, shower: 2.0 });
    r.wall1 = +F.totals().extras.waterproofWalls.toFixed(3); r.items1 = a.registry.items.filter(i => i.meta.kind === 'waterproofing').length;
    r.top = Math.max(...F.wpWalls().filter(w => w.shower).map(w => +(w.z1 - w.finish).toFixed(3)));
    a.ui.openTab('finishes');
    r.inputs = document.querySelectorAll('.wp-ctl input.wp-h').length;
    await F.setWp({ wet: null, shower: null });
    r.wall2 = +F.totals().extras.waterproofWalls.toFixed(3); r.back = { ...F.wpH };
    return r;
  }, +data.waterproofing.filter(w => w.kind === 'wall').reduce((s, w) => s + w.area, 0).toFixed(3));
  info.wp = wp;
  if (wp.def.wet !== 0.2 || wp.def.shower !== 1.5 || Math.abs(wp.wall0 - wp.data) > 0.01 || !(wp.wall1 > wp.wall0) || wp.items1 !== wp.items || Math.abs(wp.top - 2.0) > 0.001
    || Math.abs(wp.wall2 - wp.wall0) > 0.001 || wp.back.shower !== 1.5 || wp.inputs !== 2 || !info.wetOnByDefault) { failed = true; console.error(name, 'waterproofing heights failed', wp); }
  // panel + export
  await page.evaluate(() => window.__app.ui.openTab('finishes'));
  await page.waitForTimeout(300);
  info.panelRows = await page.evaluate(() => document.querySelectorAll('.finishes table.qty tr').length);
  if (name === 'desktop') {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.evaluate(() => window.__app.modules.finishes.exportXlsx())]);
    const fp = await dl.path(); const buf = fs.readFileSync(fp);
    info.xlsx = { name: dl.suggestedFilename(), bytes: buf.length, zip: buf.slice(0, 2).toString() === 'PK' };
    if (!info.xlsx.zip) { failed = true; console.error('xlsx export failed'); }
  }
  if (shotsDir) {
    fs.mkdirSync(shotsDir, { recursive: true });
    await page.evaluate(() => { const a = window.__app; a.ui.setPanel(false); a.ui.showInfo(null); a.modules.finishes.highlight(null); });
    const views = [['out', [-22, 16, 26], [1, 2, 3]], ['in-ground', [6, 9, 13], [-4, 0.5, 2]], ['floors', [2, 7, 9], [-5, -0.5, 3]]];
    for (const [v, pos, tgt] of views) {
      await page.evaluate(([v, pos, tgt]) => {
        const a = window.__app, fl = ['floorFill', 'floorScreed', 'floorAdhesive', 'floorTile'];
        const L = { ...a.store.get().layers }; for (const k of fl) L[k] = v === 'floors'; for (const k of Object.keys(L)) if (k.startsWith('plaster_')) L[k] = v !== 'floors';
        L.wetProofing = true; a.store.set({ layers: L });
        if (v !== 'out') { const floors = Object.fromEntries(Object.entries(a.store.get().floors).map(([k, x]) => [k, { ...x, visible: k === 'ground' }])); a.store.set({ floors, section: { ...a.store.get().section, hOn: true, hideBeams: true, hLevel: 1.3 } }); }
        a.viewer.camera.position.set(...pos); a.viewer.controls.target.set(...tgt); a.viewer.controls.update(); a.viewer.invalidate();
      }, [v, pos, tgt]);
      await page.waitForTimeout(1500);
      await page.screenshot({ path: path.join(shotsDir, `finishes-${name}-${v}.png`) });
    }
  }
  info.errors = errors;
  if (errors.length) failed = true;
  console.log(name, JSON.stringify(info));
  await ctx.close();
}
await browser.close(); server.close();
if (failed) { console.error('finishes test FAILED'); process.exit(1); }
console.log('finishes OK');
