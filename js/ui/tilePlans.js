// "תוכניות ריצוף" (Avihai 25.12.2026: "תוכניות חדשות בנפרד, ובמודל רק מדליקים ומכבים ריצוף … לכל חדר כפתור משלו … ניצול חומר, אדריכלות ועיצוב"):
// a full screen over the model, opened from the "תוכניות" button. A button for every space, its floor with the real tiles, the material, size, pattern,
// joints and layers, how much of the tile is used, the wall cladding of the bathrooms, the pool with its mosaic, the coping, the materials and the order.
// The design is src/tiling/plan.js; what is chosen here is what the model shows (src/tiling/design.js). The drawing: js/ui/tileCanvas.js.
import { TileCanvas, cm, ltr } from './tileCanvas.js';
import { patternOf } from '../../src/tiling/layout.js';

const f1 = (v) => (Math.round(v * 10) / 10).toLocaleString('he-IL', { maximumFractionDigits: 1 }), n0 = (v) => Math.round(v).toLocaleString('he-IL');
const NS = 'http://www.w3.org/2000/svg', el = (t, a = {}, ...k) => { const e = document.createElementNS(NS, t); for (const [q, v] of Object.entries(a)) e.setAttribute(q, v); e.append(...k); return e; };
const EXTRA = [['pool', 'בריכה ופסיפס'], ['coping', 'קופינג'], ['materials', 'חומרים'], ['order', 'כמויות']];

export class TilePlans {
  constructor(app, h) { this.app = app; this.h = h; this.W = app.modules.finishes.tiling; this.P = app.modules.finishes.pool; this.view = 'central'; this.tab = 'floor'; this.zone = {}; this.o = { cuts: false, sizes: false, peel: false, lines: true }; this.poolPart = 'floor'; }
  get on() { return !!this.el; }
  open(id = this.view, tab) {
    const { h, app } = this; this.view = id; this.tab = tab || 'floor'; this.sel = null; if (this.el) { this.draw(); return; }
    const b = (k, t, title) => h('button', { 'data-to': k, title, onclick: () => { this.o[k] = !this.o[k]; if (k === 'cuts' && this.o.cuts) this.o.sizes = true; this.draw(); } }, t);
    this.cv = h('canvas', { class: 'tp-cv', 'aria-label': 'תוכנית הריצוף' }); this.tools = h('div', { class: 'tp-tools' }, b('cuts', 'חיתוכים', 'סימון החתיכות החתוכות'), b('sizes', 'מידות', 'מידה על כל חתיכה חתוכה'), b('peel', 'שכבות', 'מהבטון ועד האריח'), b('lines', 'ריהוט', 'הקווים של האדריכל'), b('move', 'הזזה', 'גוררים את האריחים'));
    this.nav = h('nav', { class: 'tp-nav', 'aria-label': 'חללים' }); this.side = h('aside', { class: 'tp-side' }); this.page = h('div', { class: 'tp-page tiling' }); this.sub = h('div', { class: 'tp-sub' }); this.tip = h('div', { class: 'tp-tip' });
    this.el = h('div', { class: 'ep tp', role: 'dialog', 'aria-label': 'תוכניות ריצוף' }, h('div', { class: 'ep-head' }, h('b', {}, 'תוכניות ריצוף'), h('span', { class: 'ep-end' }, h('button', { 'data-tp': 'show', onclick: () => this.show() }, 'הצג בבית'), h('button', { class: 'ep-x', 'aria-label': 'סגירה', onclick: () => this.close() }, '✕'))),
      h('div', { class: 'tp-body' }, this.nav, h('section', { class: 'tp-main' }, this.sub, h('div', { class: 'tp-board' }, this.cv, this.tools, this.tip), this.page), this.side));
    document.body.append(this.el); this.C = new TileCanvas(app, this.W, this.cv, { shift: (u, v) => this.drag(u, v), done: () => this.dropped(), tap: (u, v) => this.tap(u, v), image: () => {} });
    this.esc = (e) => { if (e.key === 'Escape') this.close(); }; addEventListener('keydown', this.esc); this.was = app.viewer.paused; app.viewer.paused = true; this.draw();
  }
  // the house is drawn again only on the way back to it: a change here is quick on a phone
  close() { if (!this.el) return; this.C.close(); this.el.remove(); this.el = null; removeEventListener('keydown', this.esc); this.app.viewer.paused = this.was; if (this.dirty) { this.dirty = false; this.W.rebuild(); } this.app.viewer.invalidate(); }
  show() { const v = this.view, S = this.W.setBy[v]; this.close(); if (this.app.ui.isMobile()) this.app.ui.setPanel(false, false, false); if (v === 'pool' || v === 'coping') this.P.show(); else this.W.show(S ? v : 'central', this.tab === 'wall'); }
  changed() { this.dirty = true; this.sel = null; this.W.save(); this.draw(); }

  // ---- the page of the chosen space
  get set() { return this.W.setBy[this.view]; }
  zonesOf(s = this.set) { return s.zones; }
  now() { const s = this.set, z = this.zone[s.id]; if (z === 'all' || (s.outdoor && !z)) return s.zones.filter(k => this.W.zoneBy[k].floor !== 'first'); return [z && s.zones.includes(z) ? z : s.zones.reduce((a, b) => (this.W.zoneBy[a].r.area >= this.W.zoneBy[b].r.area ? a : b))]; }
  draw() {
    if (!this.el) return; const { h, W } = this, s = this.set, wall = s?.walls && this.tab === 'wall', group = s?.group, G = [], done = new Set();
    for (const x of W.sets) { if (x.group && done.has(x.group)) continue; done.add(x.group); G.push(x.group ? [x.group, W.design.groups[x.group], group === x.group, () => this.open(x.id)] : [x.id, x.label, this.view === x.id, () => this.open(x.id)]); }
    this.nav.replaceChildren(...G.map(([k, t, on, fn]) => h('button', { 'data-space': k, class: on ? 'on' : '', onclick: fn }, t)), ...EXTRA.filter(([k]) => this.P || !/pool|coping/.test(k)).map(([k, t], i) => h('button', { 'data-space': k, class: (this.view === k ? 'on' : '') + (i ? '' : ' first'), onclick: () => this.open(k) }, t)));
    const cur = this.nav.querySelector('.on'); if (cur && this.at !== this.view) { this.at = this.view; cur.scrollIntoView({ block: 'nearest', inline: 'center' }); }
    const chip = (t, on, fn, k) => h('button', { class: on ? 'on' : '', 'data-sub': k, onclick: fn }, t), sub = [];
    if (group) sub.push(h('div', { class: 'tp-row' }, W.sets.filter(x => x.group === group).map(x => chip(x.label, x === s, () => this.open(x.id, this.tab), x.id))), h('div', { class: 'tp-tabs' }, chip('רצפה', !wall, () => this.open(s.id, 'floor'), 'floor'), chip('חיפוי קירות', wall, () => this.open(s.id, 'wall'), 'wall')));
    else if (s?.zones.length > 1) { const now = this.now(), pick = (z) => () => { this.zone[s.id] = z; this.sel = null; this.draw(); }; sub.push(h('div', { class: 'tp-row' }, s.outdoor ? chip('כל החוץ', now.length > 1, pick('all'), 'all') : '', s.zones.map(k => chip(W.zoneBy[k].name, now.length === 1 && now[0] === k, pick(k), k)))); }
    else if (s?.stairs) sub.push(h('div', { class: 'tp-row' }, W.stairs(s.id).list.map((x, i) => chip(x.st.name, (this.stair || 0) === i, () => { this.stair = i; this.draw(); }, x.st.id))));
    else if (this.view === 'pool') sub.push(h('div', { class: 'tp-tabs' }, chip('רצפה ומדרגות', this.poolPart === 'floor', () => { this.poolPart = 'floor'; this.draw(); }, 'poolFloor'), chip('קירות', this.poolPart === 'walls', () => { this.poolPart = 'walls'; this.draw(); }, 'poolWalls')));
    this.sub.replaceChildren(...sub); this.sub.hidden = !sub.length; const board = !!s || this.view === 'pool'; this.el.dataset.page = board ? 'board' : this.view; this.page.hidden = board; this.cv.parentElement.hidden = !board;
    this.tools.querySelectorAll('button').forEach(b => { const k = b.dataset.to; b.classList.toggle('on', !!this.o[k]); b.setAttribute('aria-pressed', String(!!this.o[k])); b.hidden = !s || (s.stairs ? k !== 'sizes' : wall ? !/cuts|sizes/.test(k) : false); });
    const keep = this.side.dataset.of === this.view + this.tab ? this.side.scrollTop : 0; this.side.dataset.of = this.view + this.tab;
    if (s) this.side.replaceChildren(...(wall ? this.wallSide(s) : this.floorSide(s))); else if (this.view === 'pool') this.side.replaceChildren(h('div', { class: 'tiling' }, this.P.panel('tile'))); else this.side.replaceChildren();
    if (!board) this.page.replaceChildren(...(this.view === 'coping' ? [this.P.panel('coping')] : this.view === 'materials' ? this.materials() : this.order())); this.side.hidden = !board; this.side.scrollTop = keep; this.board();
  }
  board() {
    const s = this.set, wall = s?.walls && this.tab === 'wall'; if (s) this.C.show(s.stairs ? this.C.stair(this.stair || 0, this.o) : wall ? this.C.walls(s.id, this.o) : this.C.floor(this.now(), { ...this.o, sel: this.sel })); else if (this.view === 'pool') this.C.show(this.C.pool(this.P, this.poolPart)); this.say();
  }
  say() {
    const { h } = this, s = this.set; let t = ''; if (s && !s.stairs && this.tab !== 'wall') { if (this.sel) { const p = this.W.layout(this.sel.zone).pieces[this.sel.i]; if (p) t = p.full ? 'אריח שלם' : `חתיכה ${ltr(`${cm(p.bw)}×${cm(p.bh)}`)} ס"מ${p.sev === 2 ? ', צרה מדי' : p.sev === 1 ? ', צרה משליש אריח' : ''}`; } else if (this.o.move) t = 'גוררים את הרצפה. הפוגות זזות יחד בכל החדר'; }
    if (!t && this.o.cuts && s && !s.stairs) t = [h('i', { class: 'k cut' }), 'חתוך ', h('i', { class: 'k nar' }), 'צר ', h('i', { class: 'k sl' }), 'פחות מ-5 ס"מ']; this.tip.replaceChildren(...[t].flat()); this.tip.hidden = !t || !t.length;
  }
  tap(u, v) { const s = this.set, S = this.C.scene; if (!s || !S?.F) return; const [E, N] = S.F.toWorld([u, v]); this.sel = null; for (const k of this.now()) { const L = this.W.layout(k), i = this.W.pieceAt(L, E, N); if (i != null && L.pieces[i] && inside(this.W.zoneBy[k].parts, [E, N])) { this.sel = { zone: k, i }; break; } } this.board(); }
  drag(du, dv) {
    const s = this.set; if (!this.o.move || !s?.zones.length || this.tab === 'wall') return false; const z = this.now()[0], F = this.C.scene.F, L = this.W.layout(z).frame, a = F.toWorld([0, 0]), b = F.toWorld([du, dv]), p = L.toLocal(a), q = L.toLocal(b), o = this.W.offset(z);
    this.W.shift(z, [o[0] + (q[0] - p[0]) * 100, o[1] + (q[1] - p[1]) * 100]); this.sel = null; this.moving = z; this.C.draw(); return true;
  }
  dropped() { const z = this.moving; if (!z) return; this.moving = null; this.W.shift(z, this.W.offset(z).map(v => Math.round(v * 10) / 10)); this.changed(); }

  // ---- the choices beside the plan
  block(t, ...k) { return this.h('div', { class: 'tp-bl' }, this.h('h5', {}, t), ...k); }
  chips(L, now, fn, k) { return this.h('div', { class: 'tp-chips' }, L.map(([v, t]) => this.h('button', { class: v === now ? 'on' : '', 'aria-pressed': String(v === now), ['data-' + k]: v, onclick: () => fn(v) }, ltr(t)))); }
  face(fin) { return fin.slab ? `url(${this.slabUrl ||= this.W.slab().image.toDataURL('image/jpeg', 0.7)})` : fin.faceTexture ? `url(${fin.faceTexture})` : fin.texture ? `url(${fin.texture}/color.webp)` : ''; }
  swatch(fin) { const tint = fin.color && !fin.slab && !/^#f{6}$/i.test(fin.color); return this.h('i', { style: `background:${fin.swatch || fin.color} ${this.face(fin)};background-size:${fin.faceTexture ? (fin.faces || 1) * 100 + '% 100%' : 'cover'};${tint ? `background-color:${fin.color};background-blend-mode:multiply;` : ''}` }); }
  finishes(use, now, fn) { return this.h('div', { class: 'tp-mats' }, this.W.C.finishes.filter(f => f.use.includes(use)).map(f => this.h('button', { class: f.id === now ? 'on' : '', 'aria-pressed': String(f.id === now), 'data-fin': f.id, onclick: () => fn(f.id) }, this.swatch(f), this.h('span', {}, f.label)))); }
  grouts(now, fn) { return this.h('div', { class: 'tp-gr' }, this.W.C.grouts.map(g => this.h('button', { class: g.id === now ? 'on' : '', title: g.label, 'aria-label': 'רובה ' + g.label, 'data-grout': g.id, style: `background:${g.color}`, onclick: () => fn(g.id) }))); }
  stats(use, rows) { const { h } = this, u = Math.min(100, use); return h('div', { class: 'tp-stats' }, h('div', { class: 'tp-use' }, h('b', {}, `${Math.round(u)}%`), h('span', {}, 'ניצול חומר'), h('div', { class: 'tp-bar' }, h('i', { style: `width:${u}%` }))), h('dl', {}, rows.filter(Boolean).flatMap(([k, v, c]) => [h('dt', {}, k), h('dd', { class: c || '' }, v)]))); }
  // the pattern as a small drawing, made by the same code that lays the floor
  icon(p, size) {
    const D = this.app.data.display.tilePlans.icon, long = size.l_m / size.w_m > 1.4 || p.kind, L = D.tile, W = long ? L / 2 : L, svg = el('svg', { viewBox: `0 0 ${D.w} ${D.h}`, class: 'tp-ic' }), g = el('g', { transform: `rotate(${p.rotate_deg || 0} ${D.w / 2} ${D.h / 2})` });
    for (const t of patternOf(p, L, W, D.joint).tiles(0, 0, -D.w, -D.w, D.w * 2, D.w * 2)) g.append(el('rect', { x: t.x0, y: t.y0, width: t.L, height: t.W })); svg.append(g); return svg;
  }
  floorSide(s) {
    const { h, W } = this, C = W.C, c = W.choiceOf(s.id), T = W.setTotals(s.id), fin = T.fin, size = T.size, set = (p) => { W.set(s.id, p); this.changed(); }, root = W.root(s.id), share = W.sets.filter(x => W.root(x.id) === root), notes = [];
    if (share.length > 1) notes.push(`אותו אריח ב${share.map(x => x.label).join(', ')}. שינוי כאן משנה את כולם.`);
    if (s.zones.length > 1 && !s.outdoor) notes.push(`אותו אריח בכל ${s.label}.`); if (s.outdoor) notes.push('הפוגות ממשיכות מאזור לאזור. לחוץ בוחרים מוצר נגד החלקה.');
    if (fin.product && size.product !== fin.product) notes.push(`${fin.label}: המידה ${size.label} לא נבדקה מול הספק.`); if (s.stairs) notes.push('בתוכנית הבטון הוא המדרך הגמור. הריצוף מוסיף גובה לכל מדרגה, לבדיקה מול הקונסטרוקטור.');
    const moved = s.zones.some(z => W.patch.shift[W.shiftKey(z)]), goal = (g) => { if (!s.zones.length || moved) return ''; const L = s.zones.map(z => W.quick(z, { goal: g.id })); return L.some(x => x == null) ? '' : ` (${L.reduce((a, b) => a + b, 0)})`; };
    return [h('h3', {}, s.label), this.stats(T.use_pct, [['שטח', `${f1(T.area)} מ"ר`], ['להזמנה', `${n0(T.order)} אריחים, ${T.boxes} קרטונים`], s.zones.length ? ['שלמים / חתוכים', `${T.full} / ${T.cut}`] : ['אריחים', String(T.tiles)], s.zones.length && T.minCut_m < 9 ? ['חיתוך צר ביותר', `${cm(T.minCut_m)} ס"מ`, T.slivers ? 'bad' : T.narrow ? 'mid' : 'ok'] : null, s.zones.length ? ['נחסך משאריות', `${T.noReuse - T.tiles} אריחים`] : null]),
      ...notes.map(t => h('p', { class: 'tp-note' }, ltr(t))), this.block('חומר', this.finishes(s.outdoor ? 'out' : 'floor', c.finish, (v) => set({ finish: v, ...(W.finBy[v].product && !W.sizeBy[c.size] ? { size: v } : {}) }))),
      this.block('מידה', this.chips(this.sizes(c).map(z => [z.id, z.label]), c.size, (v) => set({ size: v }), 'size')),
      s.stairs ? '' : this.block('דוגמה', h('div', { class: 'tp-chips pat' }, C.patterns.map(p => h('button', { class: c.pattern === p.id ? 'on' : '', 'data-pat': p.id, title: W.fits(p.id, c.size) ? '' : 'מחליף למידה מתאימה', onclick: () => set({ pattern: p.id }) }, this.icon(p, size), p.label)))),
      s.stairs ? '' : this.block('כיוון', this.chips(C.directions.map(d => [d.id, d.label]), c.direction, (v) => set({ direction: v }), 'dir')),
      s.stairs ? '' : this.block('מטרה (מספר אריחים)', this.chips(C.goals.map(g => [g.id, g.label + goal(g)]), c.goal, (v) => set({ goal: v }), 'goal'), moved ? h('button', { 'data-tp': 'auto', onclick: () => { for (const z of s.zones) W.shift(z, null); this.changed(); } }, 'חזרה לפריסה המחושבת') : ''),
      this.block('פוגה (מ"מ)', this.chips(C.joints_mm.map(v => [v, String(v)]), c.joint_mm, (v) => set({ joint_mm: v }), 'joint')), this.block('רובה', this.grouts(W.groutOf(c, fin).id, (v) => set({ grout: v }))),
      s.zones.length ? this.section(this.now()[0]) : '', this.ends(s, () => { for (const x of W.sets) if (x.group === s.group) W.set(x.id, pick(c, ['size', 'finish', 'pattern', 'direction', 'joint_mm', 'grout', 'goal'])); })];
  }
  sizes(c) { return this.W.C.sizes.filter(z => !z.product || this.W.finBy[c.finish]?.product === z.product || c.size === z.id).filter((z, i, A) => z.product || !A.some(y => y.product && y.w_m === z.w_m && y.l_m === z.l_m)); }
  ends(s, copy) { const { h, W } = this; return h('div', { class: 'tp-end' }, s.group ? h('button', { 'data-tp': 'copy', onclick: () => { copy(); this.changed(); this.app.ui.toast('הועתק לכל חדרי הרחצה'); } }, 'אותו דבר בכל חדרי הרחצה') : '', W.patch.sets[s.id] || s.zones.some(z => W.patch.shift[W.shiftKey(z)]) ? h('button', { 'data-tp': 'reset', onclick: () => { W.reset(s.id); this.changed(); } }, 'חזרה להצעה המקורית') : ''); }
  // the layers under the tile, to scale in height
  section(zone) {
    const { h } = this, z = this.W.zoneBy[zone], L = [...z.r.layers].reverse(), size = this.W.sizeOf(this.W.choice[zone]); return this.block(`שכבות, ${z.name}`, h('div', { class: 'tp-sec' }, L.map((l, i) => { const t = i ? l.thickness_m : size.thick_m; return h('div', { style: `--h:${Math.max(18, Math.min(60, t * 600))}px;--c:${i ? this.C.colorOf(l.id) : this.W.finOf(zone).swatch || this.W.finOf(zone).color}` }, h('span', {}, i ? this.C.nameOf(l.id) : 'אריח'), h('b', {}, `${cm(t)} ס"מ`)); }), h('div', { class: 'con' }, h('span', {}, 'בטון'))), h('small', { class: 'muted' }, 'העוביים זמניים, אין פרט רצפה בתוכניות.'));
  }
  wallSide(s) {
    const { h, W } = this, w = W.wallLayout(s.id); if (!w) return [h('h3', {}, s.label), h('p', {}, 'אין קירות לחיפוי.')]; const c = w.c, set = (p) => { W.setWall(s.id, p); this.changed(); };
    return [h('h3', {}, `חיפוי קירות, ${s.label}`), this.stats(w.q.use_pct, [['שטח בלי פתחים', `${f1(w.q.area)} מ"ר`], ['גובה', `${cm(w.z1 - w.z0)} ס"מ`], ['להזמנה', `${w.q.order} ${w.big ? 'לוחות' : 'אריחים'}`], ['שלמים / חתוכים', `${w.q.whole} / ${w.q.cut}`], ['חתיכה צרה ביותר', `${cm(w.q.narrow)} ס"מ`, w.q.narrow < W.C.cuts.hardMin_m ? 'bad' : 'ok']]),
      w.floor === 'unit' ? h('p', { class: 'tp-note' }, 'המחיצות של היחידה לפי הסקיצה, גובה התקרה משוער. לאימות.') : '', this.block('מידה', this.chips(W.C.wallSizes.map(z => [z.id, z.label]), c.size, (v) => set({ size: v }), 'wsize')), this.block('חומר', this.finishes('wall', c.finish, (v) => set({ finish: v }))),
      w.big && w.fin.slab ? '' : this.block('רובה', this.grouts(W.groutOf(c, w.fin).id, (v) => set({ grout: v }))), w.big ? '' : this.block('פוגה (מ"מ)', this.chips(W.C.joints_mm.map(v => [v, String(v)]), c.joint_mm, (v) => set({ joint_mm: v }), 'joint')),
      this.ends(s, () => { for (const x of W.sets) if (x.group === s.group) W.setWall(x.id, pick(c, ['size', 'finish', 'joint_mm', 'grout'])); })];
  }

  // ---- all the materials in one place, and the order
  materials() {
    const { h, W } = this, used = (f) => W.sets.filter(s => W.choiceOf(s.id).finish === f.id).map(s => s.label), wall = (f) => W.sets.filter(s => W.wallOf(s.id)?.finish === f.id).map(s => 'קירות ' + s.label), roots = (use) => W.sets.filter(s => !s.follow && (use === 'out' ? s.outdoor : !s.outdoor));
    const card = (f, use) => { const on = use === 'wall' ? wall(f) : used(f), pickIt = h('select', { 'aria-label': 'לשים את החומר בחלל', onchange: (e) => { const v = e.target.value; if (!v) return; use === 'wall' ? W.setWall(v, { finish: f.id }) : W.set(v, { finish: f.id }); this.changed(); } }, h('option', { value: '' }, 'לשים ב…'), (use === 'wall' ? W.sets.filter(s => s.walls) : roots(use)).map(s => h('option', { value: s.id }, s.label)));
      const p = W.products.find(q => q.id === f.id); return h('section', { class: 'tp-card', 'data-mat': f.id }, this.swatch(f), h('b', {}, f.label), h('small', {}, p ? `${p.brand}, מק"ט ${p.sku}, ${p.surface}, ${p.slip}` : 'מראה בלבד, אין מוצר'), h('small', { class: 'on' }, on.length ? on.join(', ') : 'לא בשימוש'), pickIt, p ? h('a', { href: p.url, target: '_blank', rel: 'noopener' }, 'דף המוצר') : ''); };
    const part = (t, use) => [h('h3', {}, t), h('div', { class: 'tp-cards' }, W.C.finishes.filter(f => f.use.includes(use)).map(f => card(f, use)))], P = this.P, dot = (x, on, fn) => h('button', { class: on ? 'on' : '', onclick: fn }, h('i', { style: `background:${x.color}` }), h('span', {}, x.label));
    return [...part('רצפה בפנים', 'floor'), ...part('ריצוף חוץ', 'out'), ...part('חיפוי קירות', 'wall'), ...(P ? [h('h3', {}, 'בריכה'), h('div', { class: 'tp-chips' }, P.C.tiles.map(t => h('button', { class: P.c.tile === t.id ? 'on' : '', onclick: () => P.set({ tile: t.id }) }, ltr(t.label)))), h('div', { class: 'tp-mats' }, P.C.colors.map(x => dot(x, P.c.color === x.id, () => P.set({ color: x.id })))), h('h3', {}, 'קופינג'), h('div', { class: 'tp-mats' }, P.C.coping.materials.map(x => dot(x, P.c.coping.material === x.id, () => P.set({ coping: { material: x.id } }))))] : [])];
  }
  order() {
    const { h, W } = this, T = W.totals(), P = this.P?.quantities(), sum = (k) => T.reduce((a, r) => a + r[k], 0);
    return [h('h3', {}, 'כמויות להזמנה'), h('div', { class: 'tp-scroll' }, h('table', { class: 'tp-tab' }, h('thead', {}, h('tr', {}, ['אריח', 'מ"ר', 'להזמנה', 'קרטונים'].map(t => h('th', {}, t)))), h('tbody', {}, T.map(r => h('tr', {}, h('td', {}, h('b', {}, ltr(`${r.kind === 'wall' ? 'קיר ' : ''}${r.size}`)), `, ${r.finish}`, h('small', {}, r.where.join(', '))), h('td', {}, f1(r.area)), h('td', {}, n0(r.order)), h('td', {}, n0(r.boxes)))),
      P ? [h('tr', {}, h('td', {}, h('b', {}, ltr(P.tile.label)), `, ${this.P.surfColor('floor').label}`, h('small', {}, 'בריכה')), h('td', {}, f1(P.total)), h('td', {}, `${n0(P.units)} ${P.unitLabel}`), h('td', {}, '')), h('tr', {}, h('td', {}, h('b', {}, 'קופינג'), `, ${P.coping.mat.label}`, h('small', {}, `בריכה, ${f1(P.coping.len_m)} מ"א`)), h('td', {}, f1(P.coping.area_m2)), h('td', {}, `${n0(P.coping.order)} יחידות`), h('td', {}, ''))] : ''))),
      h('p', {}, `דבק לרצפות כ-${n0(sum('adhesive_kg'))} ק"ג, רובה כ-${n0(sum('grout_kg'))} ק"ג.`), h('p', { class: 'muted' }, 'כולל ניצול שאריות ורזרבה של 5%. האריזה ומקדמי הצריכה זמניים, לבדוק מול הספק.'), h('button', { class: 'primary', 'data-tp': 'xlsx', onclick: () => W.exportXlsx() }, 'קובץ אקסל')];
  }
}
const pick = (o, ks) => Object.fromEntries(ks.filter(k => o[k] !== undefined).map(k => [k, o[k]]));
const inside = (parts, [x, y]) => parts.some(rings => { let c = false; for (const R of rings) for (let i = 0, j = R.length - 1; i < R.length; j = i++) if ((R[i][1] > y) !== (R[j][1] > y) && x < (R[j][0] - R[i][0]) * (y - R[i][1]) / (R[j][1] - R[i][1]) + R[i][0]) c = !c; return c; });
