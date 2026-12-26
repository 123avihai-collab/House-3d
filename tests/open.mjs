// how the model opens (Avihai 26.12.2026): in his view, with the button that goes back to it; a refresh goes on from where he was; views from above
import http from 'http'; import fs from 'fs'; import path from 'path'; import { createRequire } from 'module';
const pw = createRequire('/')('playwright'), root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const T = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': T[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); }); await new Promise(r => srv.listen(0, r));
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 1200, height: 800 } }), bad = []; p.setDefaultTimeout(180000);
p.on('pageerror', e => bad.push(String(e))); const ready = () => p.waitForFunction(() => window.__ready === true);
const own = () => p.evaluate(() => { const a = window.__app, L = a.store.get().layers, W = a.ui.ownerPatch().layers; return Object.keys(W).filter(i => (L[i] !== false) !== (W[i] !== false)); });
await p.goto(`http://127.0.0.1:${srv.address().port}/index.html`); await ready();
let d = await own(); if (d.length) bad.push('does not open in his view: ' + d);
if (!await p.evaluate(() => ['stairs', 'floorTile', 'hvacUnits'].every(l => window.__app.registry.items.some(i => i.tags.layer === l && i.object.visible)))) bad.push('stairs / tiles / air conditioning not seen');
await p.evaluate(() => { const S = window.__app.store; S.set({ layers: { ...S.get().layers, groundColumns: false } }); }); await p.reload(); await ready();
d = await own(); if (d.join() !== 'groundColumns') bad.push('a refresh lost the last change: ' + d);
await p.click('#toolbar [data-k="owner"]'); d = await own(); if (d.length) bad.push('the button does not go back: ' + d);
// a click on plaster / putty frames the wall that was clicked, not every edge of the floor (Avihai 26.12.2026)
const fr = await p.evaluate(() => { const a = window.__app, I = a.tools.inspect, out = []; for (const id of ['PL-exterior-ground', 'PT-ground']) { const it = a.registry.items.find(i => i.meta.id === id); let m; it.object.traverse(o => { if (!m && o.isMesh && o.geometry.attributes.position.count > 100) m = o; }); m.updateWorldMatrix(true, false);
  const P = m.geometry.attributes.position, ix = m.geometry.index, pt = I.group.position.clone().fromBufferAttribute(P, ix ? ix.getX(30) : 30).applyMatrix4(m.matrixWorld); I.mark(it, { object: m, faceIndex: 10, point: pt }); out.push([id, I.group.children.reduce((n, o) => n + (o.geometry.instanceCount || 0), 0)]); I.clear(); } return out; });
for (const [id, n] of fr) if (n !== 4) bad.push(`the frame on ${id} has ${n} lines, not one rectangle`);
await b.close(); srv.close(); if (bad.length) { console.error('OPEN FAIL', bad); process.exit(1); } console.log('open OK: his view at open, refresh, button, one frame per wall');
