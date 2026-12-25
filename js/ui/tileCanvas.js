// The drawing board of the tile plans (js/ui/tilePlans.js): a canvas in metres with pan, wheel and pinch zoom, and the painters – a floor with its real
// tiles, the layers under it, the walls of a bathroom unrolled, the interior stairs, the pool. Positions and sizes come from src/tiling/plan.js and
// src/tiling/pool.js, display constants from data/config/display.json "tilePlans". No dimension of the house is written here.
import { frameOf, area } from '../../src/tiling/layout.js';
import { rnd } from '../../src/tiling/design.js';

// 60×120 keeps its order inside Hebrew text
export const ltr = (t) => String(t).replace(/[\d.,]+(×[\d.,]+)+/g, m => `\u2066${m}\u2069`);
const cm = (v) => (Math.round(v * 1000) / 10).toLocaleString('he-IL', { maximumFractionDigits: 1 });
const box = (R) => { const X = R.map(p => p[0]), Y = R.map(p => p[1]); return [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)]; };

export class TileCanvas {
  constructor(app, W, canvas, on) {
    this.app = app; this.W = W; this.D = app.data.display.tilePlans; this.cv = canvas; this.on = on; this.x = canvas.getContext('2d'); this.imgs = {}; this.key = null; this.v = { k: 1, x: 0, y: 0 };
    const P = new Map(); let d0 = 0, moved = 0;
    const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const zoom = (f, [px, py]) => { const v = this.v, k = Math.min(this.D.maxZoom_px, Math.max(this.k0 * 0.6, v.k * f)); v.x = px - (px - v.x) * k / v.k; v.y = py - (py - v.y) * k / v.k; v.k = k; this.draw(); };
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.0015), at(e)); }, { passive: false });
    canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); P.set(e.pointerId, at(e)); moved = 0; if (P.size === 2) { const [a, b] = [...P.values()]; d0 = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
    canvas.addEventListener('pointermove', (e) => { const p = P.get(e.pointerId); if (!p) return; const q = at(e), dx = q[0] - p[0], dy = q[1] - p[1]; moved += Math.abs(dx) + Math.abs(dy); P.set(e.pointerId, q);
      if (P.size === 2) { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (d0) zoom(d / d0, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]); d0 = d; this.v.x += dx / 2; this.v.y += dy / 2; }
      else if (on.shift?.(dx / this.v.k, -dy / this.v.k)) return; else { this.v.x += dx; this.v.y += dy; this.draw(); } });
    const up = (e) => { if (!P.delete(e.pointerId)) return; if (moved < 6 && e.type === 'pointerup') { const q = at(e); on.tap?.((q[0] - this.v.x) / this.v.k, -(q[1] - this.v.y) / this.v.k); } else on.done?.(); };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    this.ro = new ResizeObserver(() => { this.key = null; this.draw(); }); this.ro.observe(canvas);
  }
  // what is shown: { key: a new key fits the view again, box: [x0, y0, x1, y1] in metres, y up, paint(ctx) }
  show(scene) { this.scene = scene; this.draw(); }
  close() { this.ro.disconnect(); }
  draw() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.paint(); }); }
  paint() {
    const { cv, x, scene: S } = this, r = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight; if (!S || !w || !h) return;
    if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
    if (this.key !== S.key) { this.key = S.key; const [a, b, c, d] = S.box, m = this.D.margin_px, H = h - this.D.tools_px, k = Math.min((w - 2 * m) / (c - a), (H - 2 * m) / (d - b)); this.k0 = k; this.v = { k, x: w / 2 - (a + c) / 2 * k, y: H / 2 + (b + d) / 2 * k }; }
    const v = this.v; this.base = [r * v.k, 0, 0, -r * v.k, r * v.x, r * v.y]; x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = this.D.paper; x.fillRect(0, 0, cv.width, cv.height); this.home(); this.px = 1 / v.k; S.paint(x, this);
  }
  home() { this.x.setTransform(...this.base); }
  // the plane of another frame: its origin and its u axis, given in the plane that is drawn
  into(o, u, v) { this.home(); this.x.transform(u[0] - o[0], u[1] - o[1], v[0] - o[0], v[1] - o[1], o[0], o[1]); }
  text(t, p, { size = 13, color = '#1c2430', bold = false, back = true, plate = '', align = 'center' } = {}) {
    t = ltr(t);
    const x = this.x, r = devicePixelRatio || 1, m = new DOMMatrix(this.base), q = m.transformPoint(new DOMPoint(...p)); x.save(); x.setTransform(r, 0, 0, r, q.x, q.y); x.font = `${bold ? 700 : 500} ${size}px system-ui, "Segoe UI", Arial, sans-serif`; x.textAlign = align; x.textBaseline = 'middle'; x.direction = 'rtl';
    if (plate) { const w = x.measureText(t).width + 8; x.fillStyle = plate; x.fillRect(-w / 2, -size * 0.6, w, size * 1.2); } else if (back) { x.lineWidth = 4; x.lineJoin = 'round'; x.strokeStyle = 'rgba(255,255,255,.88)'; x.strokeText(t, 0, 0); } x.fillStyle = color; x.fillText(t, 0, 0); x.restore();
  }
  path(rings) { const x = this.x; x.beginPath(); for (const R of rings) { R.forEach((p, i) => (i ? x.lineTo(...p) : x.moveTo(...p))); x.closePath(); } }

  // ---- the picture of a material, tinted once
  image(fin) {
    const c = this.imgs[fin.id]; if (c) return c.ready ? c : null; const o = this.imgs[fin.id] = { ready: false };
    const make = (img) => { const s = Math.min(1, this.D.texture_px / Math.max(img.width / (fin.faces || 1), img.height)), q = document.createElement('canvas'); q.width = Math.round(img.width * s); q.height = Math.round(img.height * s); const g = q.getContext('2d'); g.drawImage(img, 0, 0, q.width, q.height);
      if (fin.color && !/^#f{6}$/i.test(fin.color)) { g.globalCompositeOperation = 'multiply'; g.fillStyle = fin.color; g.fillRect(0, 0, q.width, q.height); } o.img = q; o.ready = true; this.draw(); this.on.image?.(); };
    if (fin.slab) { make(this.W.slab().image); return o; }
    if (!fin.texture && !fin.faceTexture) return null;
    const im = new Image(); im.onload = () => make(im); im.src = fin.faceTexture || `${fin.texture}/color.webp`; return null;
  }
  // one tile in the plane that is set: L along x, W along y
  tile(fin, i, j, x0, y0, L, W, gap) {
    const x = this.x, o = this.image(fin), g = Math.max(0, gap), a = rnd(j, i), b = rnd(i + 11, j), rx = x0 + g / 2, ry = y0 + g / 2, w = L - g, h = W - g; if (w <= 0 || h <= 0) return;
    if (!o) { x.fillStyle = fin.swatch || fin.color; x.fillRect(rx, ry, w, h); if (fin.vary) { x.fillStyle = a > 0.5 ? '#fff' : '#000'; x.globalAlpha = Math.abs(a - 0.5) * fin.vary * 3; x.fillRect(rx, ry, w, h); x.globalAlpha = 1; } return; }
    const I = o.img, n = fin.faces || 1, S = fin.slab ? this.W.data.wallTiling.slab : fin.faceTexture ? { w_m: fin.faceSize_m || L, h_m: fin.faceSize_m || W } : { w_m: fin.texSize_m, h_m: fin.texSize_m }, turn = fin.grainAlongLength && L >= W, lu = turn ? W : L, lv = turn ? L : W, fw = I.width / n, fu = Math.min(1, lu / S.w_m), fv = Math.min(1, lv / S.h_m), face = Math.min(n - 1, Math.floor(rnd(i * 7 + 3, j * 5 + 1) * n));
    const sx = (face + a * (1 - fu)) * fw, sy = b * (1 - fv) * I.height, sw = Math.max(1, fu * fw), sh = Math.max(1, fv * I.height);
    if (!turn) { x.drawImage(I, sx, sy, sw, sh, rx, ry, w, h); return; }
    x.save(); x.transform(0, 1, 1, 0, rx, ry); x.drawImage(I, sx, sy, sw, sh, 0, 0, h, w); x.restore();
  }

  // ---- a floor: the zones of one frame of view. o: { cuts, sizes, peel, lines, sel }
  floor(keys, o) {
    const W = this.W, Z = keys.map(k => W.zoneBy[k]), big = Z.reduce((a, b) => (a && a.r.area >= b.r.area ? a : b), null), F = frameOf(W.bigPart(big), {}, null, null), parts = Z.map(z => z.parts.map(p => p.map(r => r.map(F.toLocal)))), B = box(parts.flat(3)), pad = this.D.dim_m;
    return { key: 'floor' + keys.join(), box: [B[0] - pad, B[1] - pad, B[2] + pad * 0.4, B[3] + pad * 0.4], F, paint: (x) => {
      const u = this.px, dark = '#26303c';
      Z.forEach((z, n) => {
        const L = W.layout(z.key), c = L.choice, fin = W.finBy[c.finish], gr = W.groutOf(c, fin), LF = L.frame, m = (p) => F.toLocal(LF.toWorld(p)), O = m([0, 0]), gap = Math.max(L.tile.j, this.D.minJoint_px * u), one = parts[n];
        this.home(); x.save(); this.path(one.flat()); x.clip('evenodd');
        const layers = z.r.layers, b = box(one.flat(2)), N = layers.length, step = o.peel ? (b[2] - b[0]) / (N + 1) : 0;
        if (o.peel) { x.fillStyle = this.D.concrete; x.fillRect(b[0], b[1], step, b[3] - b[1]); layers.slice(0, -1).forEach((l, i) => { x.fillStyle = this.colorOf(l.id); x.fillRect(b[0] + step * (i + 1), b[1], step, b[3] - b[1]); }); x.beginPath(); x.rect(b[0] + step * N, b[1], step + 1, b[3] - b[1]); x.clip(); }
        x.fillStyle = gr.color; x.fillRect(b[0], b[1], b[2] - b[0], b[3] - b[1]); this.into(O, m([1, 0]), m([0, 1]));
        for (const p of L.pieces) { this.tile(fin, p.i, p.j, p.x0, p.y0, p.L, p.W, gap - L.tile.j); if (o.cuts && !p.full && !p.trace) { x.fillStyle = p.sev === 2 ? this.D.sliver : p.sev === 1 ? this.D.narrow : this.D.cut; x.fillRect(p.x0, p.y0, p.L, p.W); } }
        if (o.sel && o.sel.zone === z.key) { const p = L.pieces[o.sel.i]; if (p) { x.lineWidth = 3 * u; x.strokeStyle = this.D.pick; x.strokeRect(p.x0, p.y0, p.L, p.W); } }
        x.restore(); this.home(); this.path(one.flat()); x.lineWidth = 2 * u; x.strokeStyle = dark; x.stroke();
        if (o.peel) [{ short: 'בטון' }, ...layers].forEach((l, i) => { const t = (l.short || this.nameOf(l.id)).split(' '), y = (b[1] + b[3]) / 2; t.slice(0, 2).forEach((q, k) => this.text(q, [b[0] + step * (i + 0.5), y - k * 16 * u], { size: 12, bold: true })); });
        if (o.sizes) for (const p of L.pieces) if (!p.full && !p.trace) { const X = p.poly.map(q => q[0]), Y = p.poly.map(q => q[1]), t0 = m([Math.min(...X), Math.min(...Y)]), t1 = m([Math.max(...X), Math.max(...Y)]); if (!this.fits(t1[0] - t0[0], t1[1] - t0[1]) || (p.bw > p.L - 1e-3 && p.bh > p.W - 1e-3)) continue; this.text(`${cm(p.bw)}×${cm(p.bh)}`, m([(Math.min(...X) + Math.max(...X)) / 2, (Math.min(...Y) + Math.max(...Y)) / 2]), { size: 11 }); }
        if (Z.length > 1) { const a = one.reduce((q, p) => (Math.abs(area(p[0])) > Math.abs(area(q[0])) ? p : q), one[0])[0], q = box(a); if ((q[2] - q[0]) / u > 70) this.text(z.name, [(q[0] + q[2]) / 2, (q[1] + q[3]) / 2], { bold: true }); }
      });
      if (o.lines) this.arch(big.floor, F, B, big.unitRoom, big.r.outdoor && Z.length > 1);
      if (Z.length === 1) { this.dim([B[0], B[1] - pad * 0.45], [B[2], B[1] - pad * 0.45], cm(B[2] - B[0])); this.dim([B[0] - pad * 0.45, B[1]], [B[0] - pad * 0.45, B[3]], cm(B[3] - B[1])); }
    } };
  }
  // is there room for a size label inside a piece
  fits(w, h) { return Math.abs(w) / this.px > this.D.label_px * 3.4 && Math.abs(h) / this.px > this.D.label_px; }
  dim(a, b, t) { const x = this.x, u = this.px, h = a[1] === b[1]; this.home(); x.lineWidth = u; x.strokeStyle = this.D.dim; x.beginPath(); x.moveTo(...a); x.lineTo(...b); for (const p of [a, b]) { x.moveTo(p[0] - (h ? 0 : 4 * u), p[1] - (h ? 4 * u : 0)); x.lineTo(p[0] + (h ? 0 : 4 * u), p[1] + (h ? 4 * u : 0)); } x.stroke(); this.text(t, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], { size: 12, color: this.D.dim, plate: this.D.paper }); }
  colorOf(id) { const T = this.app.data, l = [...T.tiling.buildUp.layers, ...T.tilingExterior.buildUp.layers].find(q => q.id === id); return l?.color || '#ccc'; }
  nameOf(id) { for (const k of this.app.data.layers.tileKinds) for (const [i, t] of k.layers) if (i === id) return t; return id; }
  // the architect's lines over the floor: doors, sanitary ware and furniture (data/plumbing/plan-background.json, for the units – the owner's sketch)
  arch(floor, F, B, unit, outdoor) {
    const x = this.x, U = unit && this.app.data.unitLayout?.lines; if (!U && !this.bg) { this.ask ||= fetch(this.app.data.manifest.editorFiles.planBackground).then(r => r.json()).then(j => { this.bg = j.floors; this.draw(); }).catch(() => {}); return; }
    const G = U ? { openings: U.openings, fixtures: U.fixtures } : this.bg[floor]?.groups || {}, m = this.D.dim_m * 0.3; this.home(); x.lineWidth = 1.2 * this.px; x.strokeStyle = this.D.line;
    for (const g of outdoor ? ['walls'] : ['openings', 'fixtures']) { x.beginPath(); for (const l of G[g] || []) { const q = l.map(F.toLocal); if (q.every(p => p[0] > B[0] - m && p[0] < B[2] + m && p[1] > B[1] - m && p[1] < B[3] + m)) q.forEach((p, i) => (i ? x.lineTo(...p) : x.moveTo(...p))); } x.stroke(); }
  }

  // ---- the walls of a bathroom, one beside the other, seen from inside
  walls(id, o) {
    const w = this.W.wallLayout(id); if (!w) return null; const H = w.z1 - w.z0, gap = this.D.wallGap_m, runs = w.runs, len = runs.map(r => r.u1 - r.u0), total = len.reduce((a, b) => a + b, 0) + gap * (runs.length - 1), asp = this.cv.clientWidth / Math.max(1, this.cv.clientHeight - this.D.tools_px);
    let rows = 1, best = 0; for (let n = 1; n <= runs.length; n++) { const wd = Math.max(total / n, ...len), k = Math.min(asp / wd, 1 / (n * (H + gap))); if (k > best) { best = k; rows = n; } }
    const max = Math.max(total / rows, ...len) + 1e-6, at = []; let X = 0, row = 0; runs.forEach((r, i) => { if (X && X + len[i] > max) { X = 0; row++; } at.push([X, -row * (H + gap)]); X += len[i] + gap; });
    const B = [-0.1, -row * (H + gap) - gap * 0.6, Math.max(...at.map((p, i) => p[0] + len[i])) + 0.1, H + 0.15];
    return { key: `walls${id}${rows}`, box: B, paint: (x) => { const u = this.px, j = w.T.joint_m, g = Math.max(0, this.D.minJoint_px * u - j), gr = this.W.groutOf(w.c, w.fin); let n = 0;
      runs.forEach((r, i) => { const [ox, oy] = at[i], X0 = (q) => ox + q - r.u0, Y0 = (z) => oy + z - w.z0; this.home(); x.save(); x.beginPath(); x.rect(ox, oy, len[i], H); x.clip(); x.fillStyle = w.big && w.fin.slab ? '#c9c5bd' : gr.color; x.fillRect(ox, oy, len[i], H);
        for (const p of r.pieces) { x.save(); x.beginPath(); for (const [a, b, c, d] of p.rects) x.rect(X0(a), Y0(c), b - a, d - c); x.clip(); this.tile(w.fin, n++, 7, X0(p.x), Y0(p.z), w.slab.w_m, w.slab.h_m, g); if (o.cuts && !p.full) { x.fillStyle = Math.min(p.bw, p.bh) < this.W.C.cuts.hardMin_m ? this.D.sliver : this.D.cut; x.fillRect(X0(p.u0), Y0(p.z0), p.u1 - p.u0, p.z1 - p.z0); } x.restore(); }
        for (const h of r.holes) { x.fillStyle = this.D.opening; x.fillRect(X0(h.u0), Y0(h.z0), h.u1 - h.u0, h.z1 - h.z0); x.lineWidth = u; x.strokeStyle = '#8a97a6'; x.strokeRect(X0(h.u0), Y0(h.z0), h.u1 - h.u0, h.z1 - h.z0); }
        x.restore(); x.lineWidth = 1.5 * u; x.strokeStyle = '#26303c'; x.strokeRect(ox, oy, len[i], H);
        if (o.sizes) for (const p of r.pieces) if (!p.full && this.fits(p.bw, p.bh) && !(p.bw > w.slab.w_m - 1e-3 && p.bh > w.slab.h_m - 1e-3)) { const q = p.rects.reduce((a, b) => ((b[1] - b[0]) * (b[3] - b[2]) > (a[1] - a[0]) * (a[3] - a[2]) ? b : a)); this.text(`${cm(p.bw)}×${cm(p.bh)}`, [X0((q[0] + q[1]) / 2), Y0((q[2] + q[3]) / 2)], { size: 11 }); }
        this.dim([ox, oy - gap * 0.35], [ox + len[i], oy - gap * 0.35], `קיר ${i + 1}: ${cm(len[i])}`); }); } };
  }

  // ---- one interior stair from above
  stair(n, o) {
    const S = this.W.stairs(), s = S.list[n], P = s.pieces.filter(p => p.kind !== 'riser'), ring = (p) => p.ringITM || p.ring, F = frameOf([P.flatMap(ring)], {}, null, null), R = P.map(p => ring(p).map(F.toLocal)), B = box(R.flat()), pad = this.D.dim_m;
    const f0 = P.find(p => p.ring), a0 = f0.ring, d = [a0[1][0] - a0[0][0], a0[1][1] - a0[0][1]], q = Math.hypot(...d), gr = this.W.groutOf(S.c, S.fin), j = S.c.joint_mm / 1000;
    return { key: 'stair' + n, box: [B[0] - pad, B[1] - pad, B[2] + pad * 0.4, B[3] + pad * 0.4], paint: (x) => { const u = this.px, g = Math.max(j, this.D.minJoint_px * u) - j;
      P.forEach((p, i) => { this.home(); x.save(); this.path([R[i]]); x.clip(); x.fillStyle = gr.color; const b = box(R[i]); x.fillRect(b[0], b[1], b[2] - b[0], b[3] - b[1]);
        if (p.lay) { const m = (t) => F.toLocal(p.lay.frame.toWorld(t)); this.into(m([0, 0]), m([1, 0]), m([0, 1])); for (const t of p.lay.pieces) this.tile(S.fin, t.i, t.j, t.x0, t.y0, t.L, t.W, g); }
        else { const e = [(p.ring[1][0] - p.ring[0][0]), (p.ring[1][1] - p.ring[0][1])], l = Math.hypot(...e), w = (a, c) => F.toLocal([p.ring[0][0] + e[0] / l * a - e[1] / l * c, p.ring[0][1] + e[1] / l * a + e[0] / l * c]); this.into(w(0, 0), w(1, 0), w(0, 1)); const c = p.ring.map(v => (v[0] - p.ring[0][0]) * -e[1] / l + (v[1] - p.ring[0][1]) * e[0] / l), lo = Math.min(...c); this.tile(S.fin, i, 5, 0, lo, S.size.l_m, S.size.w_m, 0); }
        x.restore(); this.home(); this.path([R[i]]); x.lineWidth = 1.5 * u; x.strokeStyle = '#26303c'; x.stroke(); const c = R[i].reduce((a, v) => [a[0] + v[0] / R[i].length, a[1] + v[1] / R[i].length], [0, 0]); this.text(p.kind === 'landing' ? 'משטח' : o.sizes ? `${cm(p.l)}×${cm(p.w)}` : String(p.n), c, { size: 12, bold: !o.sizes }); });
      this.dim([B[0], B[1] - pad * 0.45], [B[2], B[1] - pad * 0.45], cm(B[2] - B[0])); this.dim([B[0] - pad * 0.45, B[1]], [B[0] - pad * 0.45, B[3]], cm(B[3] - B[1])); } };
  }

  // ---- the pool: the floor with the steps and the coping, or its four walls
  poolFill(P, key) { const t = P.tileBy[P.c.tile] || P.C.tiles[0], T = P.tileTex(t, key), x = this.x; let I = T.map.image;
    // far away a mosaic is smaller than a pixel: the picture is made smaller first, so no false pattern appears
    const w = Math.max(4, Math.round(this.v.k * (devicePixelRatio || 1) / T.map.repeat.x)); if (w < I.width) { const q = document.createElement('canvas'); q.width = w; q.height = Math.max(4, Math.round(w * I.height / I.width)); let a = I; while (a.width > 2 * w) { const n = document.createElement('canvas'); n.width = a.width >> 1; n.height = Math.max(1, a.height >> 1); n.getContext('2d').drawImage(a, 0, 0, n.width, n.height); a = n; } q.getContext('2d').drawImage(a, 0, 0, q.width, q.height); I = q; }
    const p = x.createPattern(I, 'repeat'); p.setTransform(new DOMMatrix([1 / T.map.repeat.x / I.width, 0, 0, 1 / T.map.repeat.y / I.height, 0, 0])); return p; }
  pool(P, part) {
    const S = P.S, c = P.c, R = S.innerRingITM.map(p => P.uv(p)), wt = S.wallThickness_m, pad = this.D.dim_m;
    if (part === 'walls') { const len = S.innerSides_m, H = P.copingBottom() - S.floor, g = this.D.wallGap_m; const col = this.cv.clientWidth > this.cv.clientHeight * 1.6 ? 2 : 1, wd = Math.max(...len), at = len.map((l, i) => [(i % col) * (wd + g), -Math.floor(i / col) * (H + g)]);
      return { key: 'poolWalls' + col, box: [-0.1, at.at(-1)[1] - g, (col - 1) * (wd + g) + wd + 0.1, H + 0.1], paint: (x) => { const f = this.poolFill(P, P.surfColor('walls')); len.forEach((l, i) => { this.home(); x.save(); x.translate(at[i][0], at[i][1] + H); x.fillStyle = f; x.fillRect(0, -H, l, H); x.lineWidth = 1.5 * this.px; x.strokeStyle = '#26303c'; x.strokeRect(0, -H, l, H); x.restore(); this.dim([at[i][0], at[i][1] - g * 0.35], [at[i][0] + l, at[i][1] - g * 0.35], `קיר ${i + 1}: ${cm(l)} × ${cm(H)}`); }); } }; }
    const flip = (p) => [p[0], -p[1]], Q = R.map(flip), B = box(Q), L = P.copingLayout(), oh = c.coping.overhang_m, mat = P.copBy[c.coping.material];
    return { key: 'pool', box: [B[0] - wt - pad, B[1] - wt - pad, B[2] + wt + 0.2, B[3] + wt + 0.2], paint: (x) => { const u = this.px; this.home(); x.scale(1, -1);
      const fill = (ring, k, w = 1) => { this.path([ring]); x.fillStyle = this.poolFill(P, typeof k === 'string' ? P.surfColor(k) : k); x.fill(); if (w) { x.lineWidth = w * u; x.strokeStyle = 'rgba(30,45,60,.75)'; x.stroke(); } };
      fill(R, 'floor', 1.5); for (const b of [...S.blocks].sort((a, b2) => a.top - b2.top)) fill(b.ringITM.map(p => P.uv(p)), 'steps');
      if (c.stepEdge) for (const e of P.edgeRuns()) { const w = c.stepEdgeWidth_m, i = (p) => P.uv([p[0] - e.n[0] * w, p[1] - e.n[1] * w]); fill([P.uv(e.a), P.uv(e.b), i(e.b), i(e.a)], P.colBy[c.stepEdgeColor] || P.C.colors[0], 0.5); }
      for (const p of L.pieces) { const r = L.runs[p.side], pt = (s, t) => P.uv([r.a[0] + r.d[0] * s + r.n[0] * t, r.a[1] + r.d[1] * s + r.n[1] * t]); this.path([[pt(p.A.c - p.A.k * oh, -oh), pt(p.B.c - p.B.k * oh, -oh), pt(p.B.c + p.B.k * wt, wt), pt(p.A.c + p.A.k * wt, wt)]]); x.fillStyle = mat?.color || '#ddd'; x.fill(); x.lineWidth = u; x.strokeStyle = '#6b6457'; x.stroke(); }
      this.dim([B[0], B[1] - wt - pad * 0.45], [B[2], B[1] - wt - pad * 0.45], cm(B[2] - B[0])); this.dim([B[0] - wt - pad * 0.45, B[1]], [B[0] - wt - pad * 0.45, B[3]], cm(B[3] - B[1])); } };
  }
}
export { cm };
