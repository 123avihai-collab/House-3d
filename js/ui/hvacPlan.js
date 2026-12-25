// "תוכנית מיזוג" (Avihai 25.12.2026: "תעשה את התוכניות של הבית כמו שעשינו לחשמל, רק למיזוג אוויר … איפה כל מדחס יושב, ואיך הניקוזים עוברים",
// "אם אני לוחץ על החישוב הוא מראה לי את השטח", "שלא יהיה לי פתחי שירות בכל חור"): the plan of the house from above with the air conditioning in colour,
// the calculation of every space with its area marked, ideas for hiding the equipment, and the same systems in 3D (hvacScene.js).
// The walls, doors and furniture are drawn by ElectricPlan (its data is only read here). Data: data/hvac/hvac.json, data/hvac/calc.json, data/electrical/circuits.json.
import { ElectricPlan } from './electricPlan.js';
import { calcCard, ideasCard } from './hvacCards.js';
const NS = 'http://www.w3.org/2000/svg', el = (t, a = {}, ...kids) => { const e = document.createElementNS(NS, t); for (const [k, v] of Object.entries(a)) if (v != null) e.setAttribute(k, v); for (const c of kids.flat()) if (c != null) e.append(c); return e; };
const MODES = [['plan', 'תוכנית'], ['calc', 'חישוב'], ['ideas', 'רעיונות'], ['three', 'תלת ממד']];
const TABS = [['ground', 'קומת קרקע'], ['first', "קומה א'"], ['roof', 'גג'], ['unit', 'יחידות הדיור']];
const iso = (t) => `\u2066${t}\u2069`;

export class HvacPlan extends ElectricPlan {
  constructor(app, h) {
    super(app, h); this.V = app.data.hvac; this.calc = app.data.hvacCalc; this.D = app.data.hvacDisplay.plan; this.mode = 'plan'; this.unit = null; this.space = 'HALL'; this.idea = this.calc.ideas.options.find(o => o.recommended).id;
    this.full = this.P; this.P = { ...this.P, points: [] }; this.L.connect = () => {}; this.tabs = TABS; this.off = new Set(['light', 'size', 'cables']); this.hide = new Set(['air']);   // the architect's drawing only, without the electrical points
    this.unitOf = (it) => it.unit || (/^ACD-(\d)/.test(it.id) ? 'AC-' + it.id.slice(4) : null); const w = this.V.frame; this.dir = (d) => [d[0] * w.v[0] + d[1] * w.v[1], -(d[0] * w.u[0] + d[1] * w.u[1])];
  }
  get showLg() { return false; }
  get layers() { return this.D.layers; }
  at(id) { return this.V.items.find(i => i.id === id); }
  // ---- small shapes: positions come from the data, only the look is here
  rect(s, a) { const [x, y] = this.loc(s.c), w = s.s[0], d = s.s[2]; return el('rect', { x: x - w / 2, y: y - d / 2, width: w, height: d, ...a }); }
  line(pts, a) { let p = null, d = ''; for (const q of pts) { const b = this.loc(q).map(v => v.toFixed(3)).join(' '); if (b !== p) d += (d ? 'L' : 'M') + b; p = b; } return d.includes('L') ? el('path', { d, fill: 'none', 'stroke-linejoin': 'round', 'stroke-linecap': 'round', ...a }) : null; }
  chip(x, y, t, c, id, size = 1) { const z = this.zoomed(), f = this.D.chip_m * size * z, w = [...t].length * f * 0.56 + f * 0.9, g = el('g', { class: 'hp-chip', transform: `translate(${x} ${y})` }, el('rect', { x: -w / 2, y: -f * 0.8, width: w, height: f * 1.6, rx: f * 0.45, fill: '#fff', stroke: c, 'stroke-width': f * 0.13 }), el('text', { 'font-size': f, fill: '#1c2430' }, t)); if (id) this.tap(g, id); return g; }
  // on a narrow screen the labels are larger, so that they can be read before zooming in
  zoomed() { const w = this.box.querySelector('.ep-body').clientWidth; return w < 500 ? this.D.chipPhone : 1; }
  tap(g, id) { g.dataset.unit = id; g.classList.add('hp-hit'); g.addEventListener('click', (e) => { e.stopPropagation(); this.unit = this.unit === id ? null : id; this.draw(); }); return g; }
  put(to, unit, ...kids) { const g = el('g', { class: 'hp-g' + (this.unit && unit && unit !== this.unit ? ' dim' : '') }, kids); if (unit) this.tap(g, unit); to.append(g); return g; }
  arrow(x, y, dx, dy, n, c, w) { const k = Math.hypot(dx, dy) || 1, a = dx / k, b = dy / k, hx = x + a * n, hy = y + b * n, s = w * 2.6; return el('g', {}, el('path', { d: `M${x} ${y}L${hx - a * s} ${hy - b * s}`, stroke: c, 'stroke-width': w, fill: 'none' }), el('path', { d: `M${hx} ${hy}L${hx - a * s * 1.5 - b * s} ${hy - b * s * 1.5 + a * s}L${hx - a * s * 1.5 + b * s} ${hy - b * s * 1.5 - a * s}Z`, fill: c })); }

  draw() {
    if (!this.box) return; const m = this.mode; this.box.dataset.mode = m; this.scene?.show(m === 'three'); this.box.querySelectorAll('[data-hm]').forEach(b => { b.classList.toggle('on', b.dataset.hm === m); b.setAttribute('aria-pressed', String(b.dataset.hm === m)); });
    if (m === 'three') { this.three(); this.marks(); return; }
    this.on = null; super.draw(); const fl = this.floor, V = this.view; if (this.zoomed() > 1 && !V.wide) { const m = this.D.phoneSide_m; Object.assign(V, { wide: true, x: V.x - m, w: V.w + 2 * m }); this.fit(); } const to = el('g', { class: 'hp' }), top = el('g', { class: 'hp hp-top' }); const nm = this.svg.children[1]; this.svg.append(to, nm, top);   // the names of the rooms over the ducts
    if (m === 'calc') this.drawCalc(to, top, fl); else { this.drawPlan(to, top, fl); if (m === 'ideas') { to.classList.add('hp-old'); top.classList.add('hp-old'); this.drawIdea(this.svg, fl); } }
    this.clear(top); this.marks(); this.note.replaceChildren(...(m === 'calc' ? calcCard(this, this.h, el) : m === 'ideas' ? ideasCard(this, this.h) : this.card()));
  }
  // a room's name moves aside from the labels and the units, and is left out where there is no room for it
  clear(top) {
    const box = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.right, r.top, r.bottom]; }, B = [...this.svg.querySelectorAll('.hp-chip, .hp-g rect')].map(box), k = this.svg.getScreenCTM().a, names = [...this.svg.children].slice(0, -1).flatMap(g => g.classList.contains('hp') ? [] : [...g.querySelectorAll('text')]);
    for (const t of names) { const b = box(t), hit = (dx, dy) => B.some(q => b[0] + dx * k < q[1] + 2 && b[1] + dx * k > q[0] - 2 && b[2] + dy * k < q[3] + 2 && b[3] + dy * k > q[2] - 2); const o = [[0, 0], ...[0.35, 0.7, 1].flatMap(d => [[0, d], [0, -d]]), [-0.8, 0.5], [0.8, 0.5]].find(q => !hit(...q)); if (!o) t.remove(); else if (o[0] || o[1]) { t.setAttribute('x', +t.getAttribute('x') + o[0]); t.setAttribute('y', +t.getAttribute('y') + o[1]); B.push(box(t)); } }
  }
  // is the chosen unit on this floor; if not, moving to the floor shows all of it
  stands(id, f) { return (this.V.units.find(u => u.id === id)?.floor || 'unit') === f; }
  marks() { this.box.querySelectorAll('[data-fl]').forEach(b => b.classList.toggle('on', b.dataset.fl === this.floor)); this.box.querySelectorAll('[data-hl]').forEach(b => b.classList.toggle('on', !this.hide.has(b.dataset.hl))); }

  // ---- the plan
  drawPlan(to, top, fl) {
    const { V, D } = this, C = D.colors, see = (k) => !this.hide.has(k), here = (i) => i.floor === fl, I = V.items.filter(here), K = D;
    if (see('air')) for (const g of this.airOf(fl)) to.append(g);
    if (see('back')) for (const i of I) if (i.id.startsWith('G-AC')) { const q = i.shapes.map(s => { const [x, y] = this.loc(s.c); return [x - s.s[0] / 2, x + s.s[0] / 2, y - s.s[2] / 2, y + s.s[2] / 2]; }), x0 = Math.min(...q.map(v => v[0])), x1 = Math.max(...q.map(v => v[1])), y0 = Math.min(...q.map(v => v[2])), y1 = Math.max(...q.map(v => v[3])); this.put(to, i.unit, el('rect', { x: x0, y: y0, width: x1 - x0, height: y1 - y0, fill: C.back, 'fill-opacity': 0.28, stroke: C.back, 'stroke-width': K.thin_m * 1.6 }), ...i.shapes.slice(4).map(s => this.rect(s, { fill: C.back, opacity: 0.7 }))); }
    if (see('supply')) {
      for (const i of I) if (i.layer === 'hvacDucts') for (const s of i.shapes) if (s.m === 'flex') this.put(to, i.unit, this.line(s.pts, { stroke: C.supplyEdge, 'stroke-width': s.d }), this.line(s.pts, { stroke: C.supply, 'stroke-width': s.d - K.thin_m * 2 }), this.line(s.pts, { stroke: '#fff', 'stroke-opacity': 0.55, 'stroke-width': s.d - K.thin_m * 2, 'stroke-dasharray': `${K.rib_m * 0.3} ${K.rib_m}`, 'stroke-linecap': 'butt' })); else if (s.t === 'box') this.put(to, i.unit, this.rect(s, { fill: C.supply, stroke: C.supplyEdge, 'stroke-width': K.thin_m }));
      for (const i of I) if (i.id.startsWith('KD-')) { const s = i.shapes[0], [x, y] = this.loc(s.c), a = s.s[0] / 2, g = this.put(to, i.unit, this.rect(s, { fill: '#fff', stroke: C.supplyEdge, 'stroke-width': K.thin_m * 1.5 }), el('path', { d: `M${x - a} ${y - a}l${2 * a} ${2 * a}M${x + a} ${y - a}l${-2 * a} ${2 * a}`, stroke: C.supplyEdge, 'stroke-width': K.thin_m })); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) g.append(this.arrow(x + dx * a, y + dy * a, dx, dy, a * 1.1, C.supplyEdge, K.thin_m * 1.4)); }
        else if (i.id.startsWith('J-')) { const s = i.shapes[0], [x, y] = this.loc(s.c), [dx, dy] = this.dir(s.dir), r = s.D / 2; this.put(to, i.unit, el('path', { d: `M${x - r * 0.6} ${y - r}L${x + r * 1.3} ${y - r * 0.6}V${y + r * 0.6}L${x - r * 0.6} ${y + r}Z`, fill: '#fff', stroke: C.supplyEdge, 'stroke-width': K.thin_m * 1.6 }), this.arrow(x + r * 1.4, y, dx, dy, K.jetArrow_m, C.supplyEdge, K.thin_m * 2.4)); }
        else if (i.id.startsWith('S-')) { const s = i.shapes[0], u = V.units.find(q => q.id === i.unit), [dx, dy] = this.dir(u.blow), [x, y] = this.loc(s.c), n = Math.max(s.s[0], s.s[2]), t = s.s[0] > s.s[2] ? [1, 0] : [0, 1], g = this.put(to, i.unit, this.rect({ ...s, s: s.s.map(v => Math.max(v, K.rib_m)) }, { fill: C.supplyEdge })); for (const k of [-0.32, 0, 0.32]) g.append(this.arrow(x + t[0] * n * k, y + t[1] * n * k, dx, dy, K.jetArrow_m * 0.7, C.supplyEdge, K.thin_m * 1.8)); }
    }
    if (see('unit')) for (const u of V.units) if (u.floor === fl) { const i = this.at(u.id), [s, p] = i.shapes, [x, y] = this.loc(s.c), [dx, dy] = this.dir(u.blow), g = this.put(to, u.id, p && this.rect(p, { fill: C.supply, stroke: C.supplyEdge, 'stroke-width': K.thin_m }), this.rect(s, { fill: C.unit, stroke: '#1c2430', 'stroke-width': K.thin_m * 1.6, rx: 0.03 }), this.arrow(x - dx * 0.2, y - dy * 0.2, dx, dy, 0.4, '#1c2430', K.thin_m * 2)); g.dataset.id = u.id; }
    if (see('gas')) this.pipes(to, I.filter(i => i.layer === 'hvacPipes'), C, K);
    if (see('drain')) for (const i of I) if (i.layer === 'hvacDrains') { const g = this.put(to, this.unitOf(i)); for (const s of i.shapes) if (s.m === 'drain') g.append(this.line(s.pts, { stroke: '#fff', 'stroke-width': K.pipe_m * 1.9 }), this.line(s.pts, { stroke: C.drain, 'stroke-width': K.pipe_m })); else if (s.t === 'arrow') { const a = this.loc(s.a), b = this.loc(s.b), x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2; g.append(this.arrow(x, y, b[0] - a[0], b[1] - a[1], 0.18, C.drain, K.pipe_m)); } else if (s.t === 'ring') { const [x, y] = this.loc(s.c); g.append(el('circle', { cx: x, cy: y, r: 0.13, fill: '#fff', stroke: C.drain, 'stroke-width': K.pipe_m }), el('circle', { cx: x, cy: y, r: 0.05, fill: C.drain })); } }
    if (see('power')) this.wiring(to, top, fl, C, K);
    for (const i of I) if (i.id.startsWith('C-')) { const [s, f] = i.shapes, [x, y] = this.loc(s.c), [dx, dy] = this.dir(f.dir), iso_ = i.shapes.find(q => q.m === 'isolator'); if (see('unit')) this.put(to, i.unit, this.rect(s, { fill: C.cond, stroke: '#1c2430', 'stroke-width': K.thin_m * 1.6, rx: 0.03 }), el('circle', { cx: x, cy: y, r: s.s[0] * 0.36, fill: 'none', stroke: '#1c2430', 'stroke-width': K.thin_m }), el('path', { d: [0, 60, 120].map(a => { const q = a * Math.PI / 180, r = s.s[0] * 0.36; return `M${x - r * Math.cos(q)} ${y - r * Math.sin(q)}L${x + r * Math.cos(q)} ${y + r * Math.sin(q)}`; }).join(''), stroke: '#1c2430', 'stroke-width': K.thin_m }), this.arrow(x + dx * s.s[0] / 2, y + dy * s.s[0] / 2, dx, dy, 0.35, C.back, K.thin_m * 2)); if (see('power') && iso_) this.put(to, i.unit, this.rect({ ...iso_, s: iso_.s.map(v => Math.max(v, 0.12)) }, { fill: C.power, stroke: '#fff', 'stroke-width': K.thin_m })); }
    if (see('name')) this.names(top, fl, C);
  }
  // refrigerant: one band per unit (liquid + gas + cable together), a ring where it rises
  pipes(to, items, C, K) {
    for (const i of items) { if (i.id === 'SH-AC') { const S = i.shapes.map(s => { const [x, y] = this.loc(s.c); return [x - s.s[0] / 2, x + s.s[0] / 2, y - s.s[2] / 2, y + s.s[2] / 2]; }), x = Math.min(...S.map(v => v[0])), y = Math.min(...S.map(v => v[2])), w = Math.max(...S.map(v => v[1])) - x, d = Math.max(...S.map(v => v[3])) - y; to.append(el('rect', { x, y, width: w, height: d, fill: C.gas, 'fill-opacity': 0.18, stroke: C.gas, 'stroke-width': K.thin_m * 2, 'stroke-dasharray': '.06 .04' })); continue; }
      const T = i.shapes.filter(s => s.m === 'pipe'), g = this.put(to, i.unit); for (const s of T) { const l = this.line(s.pts, { stroke: C.gas, 'stroke-width': Math.max(s.d, K.pipe_m) }); if (l) g.append(this.line(s.pts, { stroke: '#fff', 'stroke-width': Math.max(s.d, K.pipe_m) * 1.7 }), l); }
      const p = T[0].pts, a = this.loc(p.at(-1)); if (i.id.endsWith('-1')) g.append(el('circle', { cx: a[0], cy: a[1], r: K.pipe_m * 1.5, fill: '#fff', stroke: C.gas, 'stroke-width': K.pipe_m * 0.7 })); }
  }
  // the electrical feed of every unit: its line from the board (the route of data/electrical), the breaker, the point
  feed(pt) { const E = this.app.data.electricalCircuits, l = E.lines.find(q => q.points.includes(pt)), d = l && E.boards.flatMap(b => (b.groups || []).flatMap(g => g.circuits.map(c => ({ ...c, board: b.name })))).find(c => c.id === l.id); return l ? { l, d, p: this.full.points.find(p => p.id === pt) } : { p: this.full.points.find(p => p.id === pt) }; }
  // the pieces of a line on one floor joined, so that the dashes run on
  runs(l, fl) { const R = []; for (const s of l.segs) if (s.floor === fl) { const r = R.at(-1), a = r?.at(-1), b = s.pts[0]; if (a && Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.01) r.push(...s.pts); else R.push([...s.pts]); } return R; }
  wiring(to, top, fl, C, K) {
    const U = [...this.V.units.map(u => [u.id, u.point]), ...this.calc.spaces.filter(s => !s.unit).map(s => [s.id, s.point])], B = [];
    for (const [id, pt] of U) { const { l, d, p } = this.feed(pt), g = this.put(to, id); if (l) { for (const pts of this.runs(l, fl)) { const q = this.line(pts, { stroke: C.power, 'stroke-width': K.pipe_m * 0.8, 'stroke-dasharray': '.14 .08', 'stroke-linecap': 'butt' }); if (q) g.append(q); } const a = l.segs[0]; if (a.floor === fl) { const [x, y] = this.loc(a.pts[0]); if (!B.some(b => Math.hypot(b[0] - x, b[1] - y) < 1)) { B.push([x, y]); if (!this.hide.has('name')) top.append(this.chip(x, y, 'לוח החשמל', C.power)); } } }
      if (p && p.floor === fl) { const [x, y] = this.loc(p.ITM), r = 0.13; g.append(el('circle', { cx: x, cy: y, r, fill: C.power, stroke: '#fff', 'stroke-width': K.thin_m * 1.5 }), el('path', { d: `M${x + r * 0.15} ${y - r * 0.7}L${x - r * 0.4} ${y + r * 0.1}H${x}L${x - r * 0.15} ${y + r * 0.7}L${x + r * 0.4} ${y - r * 0.1}H${x}Z`, fill: '#fff' }));
        if (id.startsWith('U-')) { const n = p.normalLoc || [1, 0], nx = n[0], ny = -n[1], W = Math.abs(nx) > 0.5 ? [0.25, 0.85] : [0.85, 0.25], cx = x + nx * 0.14, cy = y + ny * 0.14; g.prepend(el('rect', { x: cx - W[0] / 2, y: cy - W[1] / 2, width: W[0], height: W[1], rx: 0.04, fill: C.unit, stroke: '#1c2430', 'stroke-width': K.thin_m * 1.6 }), this.arrow(cx, cy, nx, ny, 0.6, C.supplyEdge, K.thin_m * 2)); } } }
  }
  names(top, fl, C) {
    const add = (x, y, t, c, id, z) => { const g = this.chip(x, y, t, c, id, z); if (this.unit && id && id !== this.unit) g.classList.add('dim'); top.append(g); }, S = this.calc.spaces, R = [];
    for (const u of this.V.units) { const e = this.V.equipment[u.eq], hp = e.name.match(/([\d.]+) כ"ס/)[1]; if (u.floor === fl) { const [x, y] = this.loc(this.at(u.id).shapes[0].c); add(x, y + (this.D.nameUp?.[u.id] ?? 0.62), this.zoomed() > 1 ? u.name.split(',')[0].replace('החלל המרכזי', 'סלון') : `${u.name.split(',')[0]} ${hp} כ"ס`, C.unitEdge, u.id); } if (fl === 'roof') { const [x, y] = this.loc(this.at('C-' + u.id).shapes[0].c), left = this.dir(this.at('C-' + u.id).shapes[1].dir)[0] < 0; add(x + (left ? -1.45 : 1.45), y, u.name.replace(", קומה א'", ''), C.gas, u.id); } }
    if (fl === 'unit') for (const s of S) if (!s.unit) { const p = this.full.points.find(q => q.id === s.point), [x, y] = this.loc(p.ITM), n = p.normalLoc || [1, 0]; add(x + n[0] * 1.2, y - n[1] * 0.75, `עילי ${s.wall_W / 1000} קילוואט`, C.unitEdge, s.id); }
    if (!this.hide.has('gas') && (fl === 'first' || fl === 'ground')) { const q = this.at('SH-AC').shapes[0], [x, y] = this.loc(q.c); add(x - 0.75, y - 0.45, fl === 'first' ? 'פיר לגג' : 'עולה לפיר', C.gas); }
    if (!this.hide.has('drain')) for (const i of this.V.items) if (i.layer === 'hvacDrains' && i.floor === fl) { const r = i.shapes.find(s => s.t === 'ring'), [x, y] = this.loc(r.c); if (!R.some(q => Math.hypot(q[0] - x, q[1] - y) < 1)) { R.push([x, y]); add(x - 0.9, y, 'ניקוז', C.drain); } }
  }
  // where the air goes, to scale: the width of every jet is that of the throw calculation
  airOf(fl) {
    const J = this.calc.jets, out = [], C = this.D.colors;
    if (fl === 'ground') for (const i of this.V.items) if (i.id.startsWith('J-')) { const s = i.shapes[0], [x, y] = this.loc(s.c), P = J.cool.path.slice(1); out.push(el('path', { class: 'hp-air', d: `M${x} ${y}` + P.map(p => `L${x + p[0]} ${y - p[2]}`).join('') + [...P].reverse().map(p => `L${x + p[0]} ${y + p[2]}`).join('') + 'Z', fill: C.supply })); }
    for (const d of this.calc.diffusers) { const u = this.V.units.find(q => q.id === d.unit); if (u.floor !== fl) continue; const s = this.at('S-' + d.unit).shapes[0], [x, y] = this.loc(s.c), [dx, dy] = this.dir(u.blow), n = Math.max(s.s[0], s.s[2]) / 2, L = d.down ? 0.45 : d.far_m, w = n + L * 0.2, tx = -dy, ty = dx; out.push(el('path', { class: 'hp-air', d: `M${x + tx * n} ${y + ty * n}L${x + dx * L + tx * w} ${y + dy * L + ty * w}L${x + dx * L - tx * w} ${y + dy * L - ty * w}L${x - tx * n} ${y - ty * n}Z`, fill: d.overBed > 0.05 ? C.warn : C.supply })); } return out;
  }
  // ---- the calculation: every space in its colour, the chosen one with its parts, walls and windows
  drawCalc(to, top, fl) {
    const C = this.D.colors, ring = (r) => 'M' + r.map(q => this.loc(q).join(' ')).join('L') + 'Z';
    for (const s of this.calc.spaces) for (const p of s.pieces) if (p.floor === fl || (p.double && fl === 'first' && s.floor === 'ground')) { const on = s.id === this.space, g = el('path', { d: ring(p.ring), fill: C[s.ok], 'fill-opacity': on ? 0.42 : 0.13, stroke: on ? C[s.ok] : 'none', 'stroke-width': 0.07, class: 'hp-hit', 'data-space': s.id }); g.addEventListener('click', (e) => { e.stopPropagation(); this.space = s.id; this.draw(); }); to.append(g); if (on) { const q = p.ring.map(this.loc), X = q.map(v => v[0]), Y = q.map(v => v[1]), cx = (Math.min(...X) + Math.max(...X)) / 2, cy = (Math.min(...Y) + Math.max(...Y)) / 2; top.append(this.chip(cx, cy + 0.45, `${p.area_m2} מ"ר × ${p.h_m} מ'`, C[s.ok])); } }
    const s = this.calc.spaces.find(q => q.id === this.space); for (const w of s.windows) { const o = this.app.data.openings.openings.find(q => q.id === w.id); if (o.floor !== fl) continue; const c = o.centerITM, k = o.width_m / 2, a = o.axisITM; to.append(this.line([[c[0] - a[0] * k, c[1] - a[1] * k], [c[0] + a[0] * k, c[1] + a[1] * k]], { stroke: w.door ? '#8a5a2b' : '#ff9d00', 'stroke-width': 0.16, 'stroke-linecap': 'butt' })); }
  }
  // ---- an idea on the plan: where the units would go, over the present ones (faded)
  drawIdea(svg, fl) {
    const o = this.calc.ideas.options.find(q => q.id === this.idea), C = this.D.colors, g = el('g', { class: 'hp hp-new' }), ring = (r) => 'M' + r.map(q => this.loc(q).join(' ')).join('L') + 'Z', K = this.D; svg.append(g);
    for (const b of o.boxes) { if (b.floor !== fl) continue; if (b.kind === 'stay') { const s = this.at(b.unit).shapes[0], [x, y] = this.loc(s.c); g.append(this.rect(s, { fill: C.good, stroke: '#1c2430', 'stroke-width': K.thin_m * 1.6 }), this.chip(x, y + 0.62, b.label, C.good)); continue; } if (b.kind === 'duct') { g.append(this.line(b.pts, { stroke: C.supplyEdge, 'stroke-width': b.d }), this.line(b.pts, { stroke: C.supply, 'stroke-width': b.d - K.thin_m * 2 })); continue; }
      const q = b.ring.map(this.loc), cx = (q[0][0] + q[2][0]) / 2, cy = (q[0][1] + q[2][1]) / 2; g.append(el('path', { d: ring(b.ring), fill: b.kind === 'slot' ? C.supplyEdge : b.kind === 'center' ? C.gas : C.good, stroke: '#1c2430', 'stroke-width': K.thin_m * 1.6 }));
      if (b.kind === 'slot') { const d = { '-u': [0, 1], '+u': [0, -1], '+v': [1, 0], '-v': [-1, 0] }[b.dir]; g.append(this.arrow(cx, cy, ...d, K.jetArrow_m * 1.4, C.supplyEdge, K.thin_m * 2.6)); } else g.append(this.chip(cx, cy - 0.62, b.label, b.kind === 'center' ? C.gas : C.good)); }
  }

  // ---- the card under the plan: all the units, or everything about one
  card() {
    const { h, V } = this, list = [...V.units.map(u => u.id), ...this.calc.spaces.filter(s => !s.unit).map(s => s.id)], i = list.indexOf(this.unit), nm = (id) => V.units.find(u => u.id === id)?.name || this.calc.spaces.find(s => s.id === id)?.name, go = (d) => () => { const n = list.length, k = i < 0 ? (d > 0 ? 0 : n - 1) : i + d; this.unit = k < 0 || k >= n ? null : list[k]; const u = V.units.find(q => q.id === this.unit), s = this.calc.spaces.find(q => q.id === this.unit); if (u) this.floor = u.floor; else if (s) this.floor = 'unit'; this.draw(); };
    const pick = h('select', { class: 'lp-pick', 'aria-label': 'בחירת מזגן', onchange: (e) => { this.unit = e.target.value || null; const u = V.units.find(q => q.id === this.unit); if (u) this.floor = u.floor; else if (this.unit) this.floor = 'unit'; this.draw(); } }, h('option', { value: '' }, 'כל המזגנים יחד'), ...list.map(id => h('option', { value: id }, nm(id)))); pick.value = this.unit || '';
    const nav = h('div', { class: 'lp-nav' }, h('button', { title: 'הקודם', 'data-hv': 'prev', onclick: go(-1) }, '›'), pick, h('button', { title: 'הבא', 'data-hv': 'next', onclick: go(1) }, '‹')); if (!this.unit) return [nav, h('small', {}, 'לחיצה על מזגן, תעלה, צינור או מדחס מראה רק את המערכת שלו, מהלוח ועד הגג.')];
    const s = this.calc.spaces.find(q => q.unit === this.unit || q.units?.includes(this.unit) || q.id === this.unit), u = V.units.find(q => q.id === this.unit), F = this.feed(u?.point || s.point), row = (k, v) => v ? h('p', {}, h('b', {}, k + ': '), v) : '', D = u && V.items.find(q => q.layer === 'hvacDrains' && this.unitOf(q) === u.id), dr = (k) => D?.rows.find(r => r[0] === k)?.[1], E = u && V.equipment[u.eq];
    const els = F.l ? `מאז ${iso((F.d?.text || F.d?.amps + 'A'))} ב${F.d?.board || 'לוח'}, כבל ${iso(F.l.cable)}, ${F.l.length_m.toFixed(0)} מ' צינור` : null;
    return [nav, h('div', { class: 'lp-info' }, h('b', {}, u?.name || s.name), row('יחידה', u ? E.name : `מזגן עילי ${s.wall_W / 1000} קילוואט לפי החישוב. מיקום המדחס פתוח`), row('אוויר', s.equip && `${s.units.length > 1 ? 'שתי היחידות יחד, ' : ''}${s.equip.flow_m3h.toLocaleString()} מ"ק לשעה. צריך ${s.flow_m3h.toLocaleString()}`),
      row('חשמל', els), u && row('הזנת המדחס', 'כבל 5×1.5 עם צנרת הגז, ומנתק מוגן מים על דופן המדחס'), u && row('צנרת גז', `${iso(E.liquid_mm + ' / ' + E.gas_mm)} מ"מ, ${u.pipe_m.toFixed(0)} מ' עד המדחס על הגג`), row('ניקוז', D && `${dr('צינור')}, ${dr('אורך')}, עד ${D.rows[0][1].replace(/ \(.*/, '')}`),
      h('p', {}, h('button', { class: 'lp-fl', onclick: () => { this.mode = 'calc'; this.space = s.id; this.floor = s.floor; this.draw(); } }, 'החישוב של החלל'), u ? h('button', { class: 'lp-fl', onclick: () => { this.floor = this.floor === 'roof' ? u.floor : 'roof'; this.draw(); } }, this.floor === 'roof' ? 'ליחידה' : 'למדחס בגג') : ''))];
  }
  async three() { if (!this.scene) { const { HvacScene } = await import('./hvacScene.js'); if (!this.box || this.scene) return; this.scene = new HvacScene(this, this.h); this.scene.show(this.mode === 'three'); } this.scene.set(this.floor, this.unit); this.note.replaceChildren(...this.scene.card()); }
  pick() { if (this.mode === 'plan' && this.unit) { this.unit = null; this.draw(); } }
  open(floor) {
    const h = this.h; if (floor) this.floor = floor; if (this.box) { this.draw(); return; } const draw = this.draw; this.draw = () => {}; super.open(); this.draw = draw;
    const B = this.box, head = B.querySelector('.ep-head'), foot = B.querySelector('.ep-foot'), off = this.close; B.classList.add('hv'); this.close = () => { this.scene?.stop(); this.scene = null; off(); }; B.setAttribute('role', 'dialog'); B.setAttribute('aria-label', 'תוכנית מיזוג');
    head.replaceChildren(h('b', {}, 'תוכנית מיזוג'), h('span', { class: 'ep-mode' }, MODES.map(([m, t]) => h('button', { 'data-hm': m, onclick: () => { this.mode = m; if (m === 'calc') this.floor = this.calc.spaces.find(s => s.id === this.space).floor; this.draw(); } }, t))), h('span', { class: 'ep-tabs' }, TABS.map(([f, t]) => h('button', { 'data-fl': f, onclick: () => { this.floor = f; if (f !== 'roof' && !this.stands(this.unit, f)) this.unit = null; this.draw(); } }, t))), h('button', { class: 'ep-x', title: 'סגירה', onclick: () => this.close() }, '✕'));
    const L = this.layers; foot.replaceChildren(this.note, h('div', { class: 'ep-kinds' }, Object.entries(L).map(([k, [t, c]]) => h('button', { 'data-hl': k, onclick: () => { this.hide.has(k) ? this.hide.delete(k) : this.hide.add(k); this.draw(); } }, c ? h('i', { style: `background:${this.D.colors[c]}` }) : '', t))), h('small', { class: 'muted hv-src' }, 'קירות, דלתות וריהוט: תוכנית האדריכל. המיזוג: הצעה, אין תוכנית יועץ.'));
    this.view = null; this.draw();
  }
}
