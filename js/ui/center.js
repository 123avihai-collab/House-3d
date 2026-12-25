import { PanelView } from './panelView.js';
import { controlPanel } from './controlPanel.js';
import { byUse } from './cabinet.js';
import { electricView } from './electricBoard.js';

// The control centre (Avihai 25.12.2026: "במקום לפתוח הרבה חלונות בגוגל כרום, אז עדיף לי לפתוח אחד שאני יכול להגדיל ולהקטין את החלונות"): one page, the house in the
// middle, and over it windows that are dragged and sized, as many as wanted: boards beside one another, the plan with its switches, lamps, shutters.
// All of them hold the same state, so a switch in the plan, a breaker in a board and a lamp in the house always agree. On a phone one window at a time, chosen from the strip.
// Where every window stands is kept in this browser. Sizes: data/config/display.json (center).
const LS = 'house3d.center';

// drag by the head, size by the corner. win = { x, y, w, h }, kept by the caller
export function floating(el, win, { head, grip, min = [260, 180], on = () => true, done = () => {}, live = () => {} }) {
  const put = () => {
    const W = innerWidth, H = innerHeight, w = Math.min(W - 8, Math.max(min[0], win.w)), t = Math.min(H - 8, Math.max(min[1], win.h)), x = Math.min(W - 60, Math.max(60 - w, win.x)), y = Math.min(H - 48, Math.max(0, win.y));
    Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${t}px` });
  };
  let g = null;
  el.addEventListener('pointerdown', (e) => { if (!on() || e.button) return; const size = e.target.closest(grip); if (!size && (!e.target.closest(head) || e.target.closest('button, select, input'))) return; const r = el.getBoundingClientRect(); g = { size, x: e.clientX, y: e.clientY, r }; el.setPointerCapture(e.pointerId); e.preventDefault(); });
  el.addEventListener('pointermove', (e) => { if (!g) return; const dx = e.clientX - g.x, dy = e.clientY - g.y, { r } = g; Object.assign(win, g.size ? { x: r.left, y: r.top, w: r.width + dx, h: r.height + dy } : { x: r.left + dx, y: r.top + dy, w: r.width, h: r.height }); put(); live(); });
  const end = () => { if (!g) return; g = null; const r = el.getBoundingClientRect(); Object.assign(win, { x: r.left, y: r.top, w: r.width, h: r.height }); done(); }; el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  return put;
}

const TOOLS = { plan: 'תוכנית', lights: 'תאורה', shutters: 'תריסים', doors: 'חלונות' };

export class ControlCenter {
  constructor(app, h) { this.app = app; this.h = h; this.K = app.data.display.center; this.on = false; this.W = []; this.z = 0; addEventListener('resize', () => { if (this.on) { this.W.forEach(w => w.put()); this.size(); } }); }
  get phone() { return this.app.ui.isMobile(); }
  save() { try { localStorage.setItem(LS, JSON.stringify(this.W.map(w => ({ k: w.kind, b: w.board?.(), ...w.win })))); } catch {} }
  short(id) { return this.app.data.electricalCircuits.boards.find(b => b.id === id)?.short || id; }
  title(w) { return w.kind === 'board' ? `לוח: ${this.short(w.board())}` : TOOLS[w.kind]; }

  open(board = null) {
    const { app, h } = this, ui = app.ui; if (this.on) { if (board) this.board(board); return; }
    if (ui.panelView.remote) ui.panelView.asRemote(false); if (ui.panelView.shown) ui.panelView.close(); ui.ePlan?.close?.();
    this.on = true; this.wasPanel = ui.panelOpen(); document.body.classList.add('cc'); ui.setPanel(false, undefined, false); app.tools.inspect.clear(); if (!app.modules.electrical.boards.live.state().on) app.modules.electrical.boards.live.act({});
    this.bar = h('div', { id: 'cc', role: 'toolbar', 'aria-label': 'מרכז בקרה' }); document.body.append(this.bar);
    let was = [], fresh = false; try { was = JSON.parse(localStorage.getItem(LS) || '[]'); } catch {} was = Array.isArray(was) ? was.filter(w => w && (w.k in TOOLS || (w.k === 'board' && this.short(w.b) !== w.b))).slice(0, this.K.max) : [];
    if (was.length && !board) for (const { k, b, ...win } of was) this.add(k, b, Number.isFinite(win.x) ? win : null);
    else { this.add('board', board || 'MDB'); this.add('plan'); this.add('lights'); fresh = true; }
    this.front(this.W[0]); this.draw(); if (fresh) this.tile(); if (!app.nav?.walking && !board) this.look('ground');
  }
  close() {
    this.on = false; this.save(); for (const w of [...this.W]) w.kill(); this.W = []; this.bar.remove(); document.body.classList.remove('cc', 'cc-big'); const ui = this.app.ui; ui.setPanel(this.wasPanel, undefined, false); if (!ui.panelView.link?.on) this.app.modules.electrical.boards.live.stop(); this.app.store.set({ elCircuit: null, elKeep: null }, { record: false }); this.size();
  }
  // the board of a breaker tapped in the house: its window comes to the front, or a new one opens
  board(id, dev = null) { let w = this.W.find(q => q.kind === 'board' && q.board() === id); if (!w) { w = this.add('board', id); this.spot(w); } this.front(w); if (dev) w.view.pick(dev); this.draw(); }
  // the house between the windows: a floor open from above, with its lamps, switches and lines
  look(f) { (this.view ||= electricView(this.app))(f); }
  toPlan(floor, line) { let w = this.W.find(q => q.kind === 'plan'); if (!w) { w = this.add('plan'); this.spot(w); } this.front(w); const P = this.app.ui.plan; if (floor) P.floor = floor; P.mode = line === undefined ? 'points' : 'lines'; if (line) P.L.goId(line); else P.draw(); this.draw(); }
  toggle(kind) { const w = this.W.find(q => q.kind === kind); if (w && (!this.phone || this.top === w)) return this.drop(w); if (w) this.front(w); else { const n = this.add(kind); this.spot(n); this.front(n); } this.draw(); }
  drop(w) { w.kill(); this.W = this.W.filter(q => q !== w); if (this.top === w) this.top = null; if (this.W.length) this.front(this.W.at(-1)); this.save(); this.draw(); }

  add(kind, board, win = null) {
    const { app, h, K } = this, w = { kind, win: win || { x: 80, y: 80, w: K.w[kind === 'board' ? 'board' : kind === 'plan' ? 'plan' : 'list'], h: K.h } }; this.W.push(w);
    if (kind === 'board') {
      const v = w.view = new PanelView(app, h, 'cc' + (this.n = (this.n || 0) + 1)); v.win = w.win; w.win.float = true; v.keepWin = () => this.save(); v.fit = true; if (this.phone) v.list = true; w.el = v.el; w.board = () => v.board; w.put = () => { v.place(); if (this.on) v.draw(); }; v.onClose = () => this.drop(w); v.onBoard = () => { this.save(); this.draw(); }; w.kill = () => { v.off?.(); v.el.remove(); }; v.open(board || 'MDB');
    } else if (kind === 'plan') {
      const P = app.ui.plan; if (this.phone) P.lg = false; if (w.win.fl) P.floor = w.win.fl; P.openIn(w.win, () => this.drop(w), () => { w.win.fl = P.floor; this.save(); }); w.el = P.box; w.put = () => P.put(); w.kill = () => { P.onX = null; P.close?.(); };
    } else {
      const body = h('div', { class: 'fw-body' }), mem = { tab: kind }, draw = () => { const s = body.scrollTop, p = controlPanel(app, h, { mem, refresh: draw, win: true }); p.querySelector('.ctl-tabs')?.remove(); body.replaceChildren(p); body.scrollTop = s; };
      w.el = h('section', { class: 'fw', dir: 'rtl', 'aria-label': TOOLS[kind] }, h('div', { class: 'fw-h' }, h('b', {}, TOOLS[kind]), h('button', { class: 'fw-x', title: 'סגירה', onclick: () => this.drop(w) }, '✕')), body, h('i', { class: 'fw-grip' })); document.body.append(w.el);
      let last = ''; const off = app.store.on(() => { const s = app.store.get(), k = JSON.stringify([s.elLit, s.elLive]); if (k !== last) { last = k; draw(); } }); w.put = floating(w.el, w.win, { head: '.fw-h', grip: '.fw-grip', on: () => !this.phone, done: () => this.save() }); w.kill = () => { off?.(); w.el.remove(); }; draw();
    }
    w.el.classList.add('ccw'); w.el.addEventListener('pointerdown', () => { if (this.top !== w) { this.front(w); this.draw(); } }, true); w.put(); return w;
  }
  front(w) { if (!w) return; this.top = w; w.el.style.zIndex = this.K.z + (this.z = this.z % 60 + 1); if (this.z === 1) [...this.W].filter(q => q !== w).forEach(q => { q.el.style.zIndex = this.K.z; }); for (const q of this.W) q.el.classList.toggle('top', q === w); if (this.phone) w.put(); this.size(); }
  // the free part of the page: under the top bar, above the strip, beside the tools
  room() { const g = this.K.gap, t = document.getElementById('topbar').getBoundingClientRect().bottom + g, l = (document.getElementById('toolbar')?.getBoundingClientRect().right || 0) + g; return { l, r: innerWidth - g, t, b: innerHeight - this.bar.getBoundingClientRect().height - 2 * g }; }
  // a new window: the first place that hides the fewest of the others
  spot(w) { if (this.phone) return; const R = this.room(), g = this.K.gap, { w: a, h: b } = w.win, o = this.W.filter(q => q !== w).map(q => q.el.getBoundingClientRect()); let best = null; for (const x of [R.r - a, R.l, (R.l + R.r - a) / 2]) for (let y = R.t; y <= Math.max(R.t, R.b - b) + 1; y += 40) { const hid = o.reduce((s, r) => s + Math.max(0, Math.min(x + a, r.right) - Math.max(x, r.left)) * Math.max(0, Math.min(y + b, r.bottom) - Math.max(y, r.top)), 0); if (!best || hid < best.hid - 1) best = { hid, x, y }; } Object.assign(w.win, { x: Math.max(g, best.x), y: best.y }); w.put(); this.save(); }
  // in order: a column on the right, a column on the left, the house between them
  tile() {
    if (this.phone) return; const R = this.room(), g = this.K.gap, cols = [[], []]; this.W.forEach((w, i) => cols[i % 2].push(w)); const full = R.r - R.l, cw = Math.max(this.K.min, Math.min(this.K.col, full * this.K.share));
    cols.forEach((c, i) => { const ht = (R.b - R.t - g * (c.length - 1)) / Math.max(1, c.length); c.forEach((w, k) => { Object.assign(w.win, { x: i ? R.l : R.r - cw, y: R.t + k * (ht + g), w: cw, h: ht }); w.put(); }); }); this.save();
  }
  size() { const v = this.app.viewer, m = this.phone && this.on && this.W.length; v.dock = { right: 0, bottom: m ? (this.top?.el.getBoundingClientRect().height || 0) + this.bar.getBoundingClientRect().height : 0 }; dispatchEvent(new Event('cc-size')); v.resize?.(); v.invalidate(); }

  draw() {
    const { h, W } = this, C = this.app.data.electricalCircuits, has = (k) => W.some(w => w.kind === k), b = (t, on, fn, act, title = t) => h('button', { class: on ? 'on' : '', 'data-cc': act, title, onclick: fn }, t);
    const more = h('select', { 'aria-label': 'פתיחת עוד לוח', 'data-cc': 'more', onchange: (e) => { const id = e.target.value; e.target.value = ''; const w = this.add('board', id); this.spot(w); this.front(w); this.save(); this.draw(); } }, h('option', { value: '' }, '+ עוד לוח'), byUse(C.boards).map(x => h('option', { value: x.id }, x.name)));
    const see = h('select', { 'aria-label': 'מה רואים בבית', 'data-cc': 'house', onchange: (e) => { const f = e.target.value; e.target.value = ''; this.look(f); } }, h('option', { value: '' }, 'הבית מלמעלה'), [['ground', 'קומת קרקע'], ['first', "קומה א'"], ['unit', 'יחידות הדיור'], ['all', 'כל הבית']].map(([f, t]) => h('option', { value: f }, t)));
    this.bar.replaceChildren(h('b', {}, 'מרכז בקרה'), more, ...W.filter(w => w.kind === 'board').map(w => b(this.title(w), this.top === w, () => { this.front(w); this.draw(); }, 'w')), ...Object.entries(TOOLS).map(([k, t]) => b(t, has(k) && (!this.phone || this.top?.kind === k), () => this.toggle(k), k, has(k) ? `סגירה: ${t}` : `פתיחה: ${t}`)),
      see, this.phone ? b(document.body.classList.contains('cc-big') ? 'הקטן' : 'הגדל', false, () => { document.body.classList.toggle('cc-big'); this.top?.put(); this.size(); this.draw(); }, 'big') : b('סדר', false, () => this.tile(), 'tile', 'לסדר את החלונות משני צדי הבית'), b('סיום', false, () => this.close(), 'end', 'סגירת מרכז הבקרה'));
    const R = getComputedStyle(this.bar).height; document.documentElement.style.setProperty('--cc-h', R);
  }
}
