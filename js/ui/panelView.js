import { PowerBar } from './powerBar.js';
import { PanelLink } from './panelLink.js';
import { whereBox, whereOf, byUse, showLayers } from './cabinet.js';
import { electricView, floorOf } from './electricBoard.js';
import { WAY, roomName } from '../../src/electrical/circuits.js';
import { M, RH, DH, DUCT, PAD, TOP, FOOT } from '../../src/electrical/boardPic.js';
import { peak } from '../../src/electrical/live.js';

// The electric board as it looks on the wall, alive (Avihai 24.12.2026: "that the board will look real, with the breakers, and when I choose
// a breaker it shows me its whole line, how it goes and where it comes from"). A tap on a device chooses it, a tap on its lever switches it.
// Data: data/electrical/circuits.json (boards). What has power and what trips: src/electrical/live.js. The sizes below are of the picture, not of the house.
const WIRE = ['#8a4b22', '#23262a', '#8b9096'];   // a module, a row, a device, the wire ducts, L1 / L2 / L3
const iso = (t) => `\u2066${t}\u2069`, esc = (t) => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const A = (x) => x < 0.05 ? '0' : x < 10 ? x.toFixed(1) : x.toFixed(0);

// The window floats over the house, is dragged by its head and sized by its corner, or is docked to the side. No breaker moves the camera
// (Avihai 24.12.2026: "כל מתג בלוח מקפיץ אותי מהמבט"): only "הקו במודל", "כל הדרך מהרחוב" and "מבט מלמעלה" do.
export class PanelView {
  // key: one more board window of the control centre (js/ui/center.js), beside the main one. Its place is kept under its own name
  constructor(app, h, key = '') {
    this.key = key; this.app = app; this.h = h; this.C = app.data.electricalCircuits; this.E = app.modules.electrical?.boards; if (!this.C || !this.E) return;
    this.live = this.E.live; this.N = this.live.N; this.view = electricView(app); this.board = 'MDB'; this.sel = null; this.fit = false; this.msg = '';
    this.el = document.createElement('section'); this.el.id = key ? '' : 'pv'; this.el.className = key ? 'pvx hidden' : 'hidden'; this.el.setAttribute('aria-label', 'לוח החשמל'); document.body.append(this.el);
    let last = ''; this.off = app.store.on(() => { const k = JSON.stringify(app.store.get().elLive); if (k !== last) { last = k; if (this.shown) this.draw(); } });
    if (key) { this.win = { float: true }; try { Object.assign(this.win, JSON.parse(localStorage.getItem('pvWin:' + key) || '{}'), { float: true }); } catch {} this.drag(); return; }
    this.E.open = (b, d) => this.open(b, d); this.E.draw = (B) => { const sel = this.sel; this.sel = null; try { return this.svg(B, this.live.now()); } finally { this.sel = sel; } }; this.E.refresh();   // the same picture is the front of the board in the model
    this.win = { float: !app.ui.isMobile() }; try { Object.assign(this.win, JSON.parse(localStorage.getItem('pvWin') || '{}')); } catch {}
    this.drag(); this.bar = new PowerBar(app, this.live, h); this.link = new PanelLink(this);
    for (const it of app.registry.items) if (['elLine', 'elPoint'].includes(it.meta.kind) && !it.meta.onClick) it.meta.onClick = () => { if (!this.shown) return; const id = it.meta.line || this.C.lines.find(l => l.points.includes(it.meta.id))?.id; if (this.N.has(id)) this.pick(id, true); };
  }
  get shown() { return !!this.el && !this.el.classList.contains('hidden'); }
  get floats() { return !!this.key || (this.win.float && !this.remote); }
  get remote() { return !!this.link?.remote; }
  // floating window: where it is and how big, kept in this browser
  place() {
    const f = this.floats, b = document.body.classList, e = this.el.style; if (!this.key) b.toggle('pv-float', f && this.shown);
    if (!f) { for (const k of ['left', 'top', 'width', 'height']) e[k] = ''; return; }
    const W = innerWidth, H = innerHeight, m = this.app.ui.isMobile(), w = Math.min(W - 16, Math.max(280, this.win.w || (m ? W - 16 : 480))), t = Math.min(H - 80, Math.max(260, this.win.h || (m ? H * 0.46 : Math.min(640, H * 0.68))));
    const x = Math.min(W - 60, Math.max(60 - w, this.win.x ?? (W - w - 8 - (m ? 0 : 6)))), y = Math.min(H - 48, Math.max(0, this.win.y ?? (m ? H - t - 76 : 72))); Object.assign(e, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${t}px` });
  }
  keepWin() { try { localStorage.setItem(this.key ? 'pvWin:' + this.key : 'pvWin', JSON.stringify(this.win)); } catch {} }
  drag() {
    let g = null; const el = this.el;
    el.addEventListener('pointerdown', (e) => { if (!this.floats || e.button) return; const size = e.target.closest('.pv-grip'); if (!size && (!e.target.closest('.pv-h') || e.target.closest('button'))) return; const r = el.getBoundingClientRect(); g = { size, x: e.clientX, y: e.clientY, r }; el.setPointerCapture(e.pointerId); e.preventDefault(); });
    el.addEventListener('pointermove', (e) => { if (!g) return; const dx = e.clientX - g.x, dy = e.clientY - g.y; Object.assign(this.win, g.size ? { x: g.r.left, y: g.r.top, w: g.r.width + dx, h: g.r.height + dy } : { x: g.r.left + dx, y: g.r.top + dy }); this.place(); });
    const end = () => { if (!g) return; g = null; const r = el.getBoundingClientRect(); Object.assign(this.win, { x: r.left, y: r.top, w: r.width, h: r.height }); this.keepWin(); if (this.fits && !this.asList) this.draw(); }; el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    addEventListener('resize', () => { if (this.shown) { this.place(); if (this.fits && !this.asList) this.draw(); } });
  }
  setFloat(on) { this.win.float = on; this.keepWin(); this.place(); this.dockPanel(); this.draw(); }
  // over the house nothing else stays open; docked: the side is the board's
  dockPanel() { const ui = this.app.ui; if (this.win.float && !this.remote) { this.panelWas ??= ui.panelOpen(); ui.setPanel(false, undefined, false); } else ui.setPanel(ui.panelOpen(), undefined, false); }
  asRemote(on) { if (on && this.shown) this.close(); this.link.setRemote(on); }
  open(board = this.board, dev = null) {
    const CC = this.app.ui.center; if (!this.key && CC?.on) return CC.board(board, dev);
    this.board = board; this.el.classList.remove('hidden'); if (!this.key) { document.body.classList.add('pv-open'); document.body.classList.remove('pv-min'); }
    if (!this.live.state().on) this.live.act({}); this.app.tools.inspect.clear();
    this.place(); if (dev && this.N.has(dev)) this.pick(dev); else { if (this.sel && this.N.get(this.sel).board !== board) this.sel = null; this.draw(); }
    if (!this.key) this.dockPanel();
  }
  // the part of the house a board feeds, open from above, with what is lit; the pillar and the pool room: the board itself
  overview(b = this.board) {
    this.post(true); const fl = { MDB: 'ground', 'DB-F': 'first', 'DB-U1': 'unit', 'DB-U2': 'unit' }[b]; if (fl) return this.view(fl);
    this.view('all', null, false); if (b === 'PIL') this.post(false); const p = this.E.place[b]; if (p) this.app.ui.flyCentred(p.mid, p.n.clone().add({ x: 0, y: 0.25, z: 0 }).normalize(), this.app.data.electricalDisplay.live.viewDist_m[b]);
  }
  // the post of the plot corner stands right in front of the cabinet
  post(on) { const L = this.app.store.get().layers; if (on ? !this.hid : L.plotBoundary === false) return; this.hid = !on; this.app.store.set({ layers: { ...L, plotBoundary: on } }, { record: false }); }
  close() {
    if (this.key) { this.el.classList.add('hidden'); this.onClose?.(); return; }
    this.post(true); const held = this.link.on;
    this.el.classList.add('hidden'); document.body.classList.remove('pv-open', 'pv-min', 'pv-float'); this.sel = null; if (!held) this.live.stop(); this.app.store.set({ elCircuit: null, elKeep: null }, { record: false }); this.app.ui.setPanel(this.panelWas ?? this.app.ui.panelOpen(), undefined, false); this.panelWas = null; this.app.viewer.invalidate();
  }
  min(on) { document.body.classList.toggle('pv-min', on); this.app.ui.setPanel(this.app.ui.panelOpen()); if (on) this.show(); }

  // choose a device: its name in the strip. Its line is marked over the house only when asked ("הראה בבית") or when the line itself was tapped there
  pick(id, mark = false) {
    const n = this.N.get(id); if (!n) return; this.sel = id; this.msg = ''; if (n.board) this.board = n.board; this.draw(); if (mark) this.app.store.set({ elCircuit: this.wire(id), elKeep: true }, { record: false });
  }
  // the remote: the line is coloured in the house on the other screen, and whoever walks there stays where they stand. A second time lets go
  mark(id) {
    const S = this.app.store, off = S.get().elCircuit === id || !this.wire(id); this.sel = id; this.msg = ''; S.set(off ? { elCircuit: null, elKeep: null } : { elCircuit: id, elKeep: true, elShow: null, ...showLayers(this.app) }, { record: false }); this.draw();
  }
  wire(id) { const X = this.app.modules.electrical.circuits; return X.wayOf(id).length ? id : null; }
  show(whole = false) {
    const id = this.sel, X = this.app.modules.electrical.circuits; if (!id) return; 
    const l = this.C.lines.find(x => x.id === id), way = this.wire(id);
    if (way) return this.view(l ? floorOf(l) : this.N.get(id).d?.toBoard?.startsWith('DB-U') ? 'unit' : 'ground', id, true, whole || !l ? X.box([id, ...X.upOf(id)]) : null);
    this.overview(this.N.get(id).board);
  }
  after(fell, id) {
    const n = this.N.get(id), W = fell?.length ? fell.map(f => `${this.N.get(f.id).name} קפץ: ${A(f.amps)} אמפר על ${this.N.get(f.id).amps}`).join(', ') + '. מה שלא תחתיו ממשיך לעבוד' : ''; this.msg = W || (n && this.live.isOff(id) ? 'מורד. כל מה שתחתיו בלי חשמל' : ''); this.draw();
  }

  // the board as a list: a line in its words with a big switch (Avihai 24.12.2026: "השלט לא נוח, צריך להקריב, להרחיק"). It is how the remote opens
  get asList() { return this.list ?? (this.remote && this.app.ui.isMobile()); }
  rows(B, R) {
    const { h, live } = this, sw = (id, name) => { const f = live.isOff(id); return h('button', { class: 'pv-sw' + (f ? f === 'trip' ? ' trip' : '' : ' on'), role: 'switch', 'aria-checked': String(!f), 'aria-label': name, 'data-sw': id, onclick: () => { this.sel = null; this.after(live.toggle(id), id); } }, h('i')); };
    const row = (id, name, cls = '') => {
      const n = this.N.get(id), on = R.live.has(id), f = live.isOff(id), W = n.kind === 'breaker' ? whereOf(this.app, id) : null, rooms = W?.rooms.length ? [...new Set(W.rooms.map(r => roomName(r.z)))].join(', ') : '', me = this.sel === id;
      return h('div', { class: `pv-row ${cls}` + (on ? '' : ' off') + (me ? ' me' : ''), 'data-row': id }, h('button', { class: 'pv-nm', onclick: () => { if (me) { this.sel = null; this.app.store.set({ elCircuit: null, elKeep: null }, { record: false }); this.draw(); } else this.pick(id); } }, h('b', {}, name), h('small', {}, [f === 'trip' ? 'קפץ' : f ? 'כבוי' : on ? '' : 'אין חשמל לפניו', rooms && !name.includes(rooms) ? rooms : ''].filter(Boolean).join(' · '))), this.can(n) ? sw(id, name) : '',
        me && n.kind === 'breaker' ? h('div', { class: 'pv-more' }, whereBox(this.app, h, id, this.C.classes[n.cls]?.color || this.app.data.electricalDisplay.live.feedColor) || '', this.wire(id) ? h('button', { class: 'primary', 'data-see-line': id, onclick: () => this.show() }, 'הראה את הקו בבית') : '') : '');
    };
    const main = B.head.filter(x => x.kind === 'main').map(x => row(x.id, `כל ${B.short}`, 'main'));
    return h('div', { class: 'pv-list', 'data-b': B.id }, main, B.groups.flatMap(g => [g.poles ? row(g.id, g.name, 'grp') : h('h4', {}, g.name), ...g.circuits.filter(c => this.N.has(c.id)).map(c => row(c.id, c.name))]));
  }

  draw() {
    if (this.drawn !== this.board) { this.drawn = this.board; this.onBoard?.(); }
    const { h, C, live } = this, S = live.state(), R = live.now(), B = C.boards.find(b => b.id === this.board), n = this.sel && this.N.get(this.sel);
    const list = this.asList, old = this.el.querySelector(list ? '.pv-list' : '.pv-scroll'), sc = old && old.dataset.b === B.id ? [old.scrollLeft, old.scrollTop] : null;
    const root = (b) => b.head.find(x => ['main'].includes(x.kind) || x.id === 'Q0').id, load = (b) => peak(R.I[root(b)]);
    const tab = (b) => h('button', { class: 'pv-tab' + (b.id === B.id ? ' on' : ''), onclick: () => { this.board = b.id; if (n?.board !== b.id) this.sel = null; this.msg = ''; this.draw(); } }, h('i', { class: R.live.has(root(b)) ? 'ok' : 'no' }), h('b', {}, b.short), h('small', {}, `${A(load(b))} אמפר`));
    const mainN = this.N.get(root(B)), I = R.I[root(B)], max = mainN.amps, sum = I.reduce((a, b) => a + b, 0), un = sum > 0.5 ? (Math.max(...I) - Math.min(...I)) / (sum / 3) : 0;
    const bars = h('div', { class: 'pv-ph' }, I.map((x, i) => h('div', { title: `פאזה L${i + 1}` }, h('span', {}, `L${i + 1}`), h('em', {}, h('i', { class: x > max ? 'bad' : x > max * 0.8 ? 'hi' : '', style: `width:${Math.min(100, x / max * 100)}%;--w:${WIRE[i]}` })), h('small', {}, `${A(x)}/${max}A`))));
    const bal = !R.live.has(root(B)) ? 'אין חשמל בלוח' : un <= 0.25 || Math.max(...I) < max * 0.3 ? 'הפאזות מאוזנות' : `פער בין הפאזות ${Math.round(un * 100)}%`;
    const svg = list ? this.rows(B, R) : document.createElement('div'); if (!list) { svg.className = 'pv-scroll'; svg.dataset.b = B.id; }
    if (!list) svg.addEventListener('click', (e) => { const g = e.target.closest('[data-id]'); if (!g) return; const id = g.dataset.id; if (!this.N.has(id)) return; if (this.remote && this.win.tap === 'mark') return this.mark(id); if (this.can(this.N.get(id))) { this.sel = id; this.after(live.toggle(id), id); } else this.pick(id); });   // one tap = the breaker moves, nothing opens over the board (Avihai 24.12.2026: "קופץ לי זה... מה אני צריך את זה?")
    const seg = (v, t) => h('button', { class: S.scn === v ? 'on' : '', onclick: () => { const f = live.act({ scn: v, trip: [] }); this.after(f); } }, t);
    this.el.classList.toggle('list', list); this.el.replaceChildren(
      h('header', {}, h('div', { class: 'pv-h' }, h('b', {}, B.name), ...(this.key ? [] : [h('button', { class: 'small', 'data-pv': 'center', title: 'כמה לוחות, תוכנית ושליטה בחלונות זה לצד זה', onclick: () => { const b = this.board; this.close(); this.app.ui.center.open(b); } }, 'עוד חלונות'), h('button', { class: 'small pv-look', onclick: () => this.min(true) }, 'במודל'), h('button', { class: 'small', 'data-pv': 'float', title: this.win.float ? 'הצמדה לצד המסך' : 'חלון שגוררים מעל המודל', onclick: () => this.setFloat(!this.win.float) }, this.win.float ? 'הצמד' : 'חלון צף'), h('button', { class: 'small', 'data-pv': 'remote', title: 'המסך הזה שולט במודל שפתוח במסך אחר', onclick: () => this.asRemote(!this.remote) }, this.remote ? 'סיום שלט' : 'שלט')]), h('button', { class: 'pv-x', title: 'סגירה', onclick: () => this.close() }, '✕')), list && this.remote ? h('select', { class: 'pv-pick', 'aria-label': 'איזה לוח', onchange: (e) => { this.board = e.target.value; this.sel = null; this.msg = ''; this.draw(); } }, byUse(C.boards).map(b => h('option', { value: b.id, selected: b.id === B.id }, b.name))) : h('nav', { class: 'pv-tabs' }, byUse(C.boards).map(tab))),
      h('div', { class: 'pv-bar' }, h('button', { class: 'pv-grid' + (S.conn ? ' on' : ''), onclick: () => { live.act({ conn: !S.conn }); this.after(); } }, h('i'), S.conn ? 'מחובר לרשת' : 'מנותק מהרשת'), h('div', { class: 'seg' }, seg('normal', 'ערב רגיל'), seg('full', 'הכול דולק')), ...(S.off.length || S.trip.length || !S.conn ? [h('button', { class: 'small', onclick: () => { live.reset(); this.after(); } }, 'הרם הכול')] : []), ...([h('button', { class: 'small', 'data-pv': 'top', onclick: () => { document.body.classList.toggle('pv-min', this.app.ui.isMobile() && !this.win.float); this.overview(); } }, 'מבט מלמעלה')]), h('button', { class: 'small', 'data-pv': 'list', onclick: () => { this.list = !list; this.draw(); } }, list ? 'כמו לוח אמיתי' : 'רשימה'), ...(this.remote && !list ? [h('div', { class: 'seg', role: 'group', 'aria-label': 'מה עושה לחיצה על מאז' }, [['cut', 'לחיצה מכבה'], ['mark', 'לחיצה מסמנת בבית']].map(([v, t]) => h('button', { class: (this.win.tap || 'cut') === v ? 'on' : '', 'data-tap': v, onclick: () => { this.win.tap = v; this.keepWin(); this.draw(); } }, t))), h('div', { class: 'seg pv-size' }, h('button', { title: 'להקטין את הלוח', 'data-size': '-', onclick: () => this.size(1 / 1.25) }, '−'), h('button', { title: 'הלוח על כל החלון', 'data-size': '0', onclick: () => this.size(0) }, 'כל החלון'), h('button', { title: 'להגדיל את הלוח', 'data-size': '+', onclick: () => this.size(1.25) }, '+'))] : []), list || this.remote ? '' : h('button', { class: 'small pv-fit', onclick: () => { this.fit = !this.fit; this.draw(); } }, this.fit ? 'מקרוב' : 'כל הלוח')),
      h('div', { class: 'pv-load' }, bars, h('small', { class: un > 0.25 && Math.max(...I) >= max * 0.3 ? 'hi' : '' }, bal)),
      svg, ...(list ? this.msg ? [h('div', { class: 'pv-msg' }, this.msg)] : [] : [this.strip(n, R), ...(n && this.more ? [this.card(n, R)] : [])]),
      h('div', { class: 'pv-mini' }, h('span', {}, n ? n.name : B.name), ...(n && this.can(n) ? [this.lev(n)] : []), h('button', { class: 'primary', onclick: () => this.min(false) }, 'חזרה ללוח')), h('i', { class: 'pv-grip', title: 'שינוי גודל' }));
    if (!list) this.picture(B, R);
    if (sc) [svg.scrollLeft, svg.scrollTop] = sc; else svg.scrollLeft = 0;
    if (n && (!sc || this.seenSel !== n.id)) { const g = svg.querySelector(`[data-${list ? 'row' : 'id'}="${n.id}"]`)?.getBoundingClientRect(), v = svg.getBoundingClientRect(); if (g && (g.top < v.top || g.bottom > v.bottom)) svg.scrollTop += g.top + g.height / 2 - v.top - v.height / 2; if (g && (g.left < v.left || g.right > v.right)) svg.scrollLeft += g.left + g.width / 2 - v.left - v.width / 2; }
    this.seenSel = n?.id;
  }
  can(n) { return ['breaker', 'rcd', 'main'].includes(n.kind); }
  lev(n) { const f = this.live.isOff(n.id); return this.h('button', { class: 'pv-lev' + (f ? '' : ' on'), onclick: () => this.after(this.live.toggle(n.id), n.id) }, f === 'trip' ? 'קפץ, הרם' : f ? 'הרם' : 'הורד'); }

  // one thin line under the board, always the same height: what was touched. All the rest only after "פרטים"
  strip(n, R) {
    const { h } = this; if (!n) return h('div', { class: 'pv-strip' }, h('span', { class: 'muted' }, 'לחיצה על מאז מורידה או מרימה אותו'));
    const f = this.live.isOff(n.id), on = R.live.has(n.id), far = this.msg.includes('קפץ');
    return h('div', { class: 'pv-strip' }, h('i', { class: f === 'trip' ? 'trip' : on ? 'ok' : 'no' }), h('span', { title: this.msg }, far ? this.msg : h('b', {}, n.name), far ? '' : h('small', {}, f === 'trip' ? 'קפץ' : f ? 'כבוי' : on ? 'דולק' : 'אין חשמל לפניו')),
      this.wire(n.id) && this.remote ? h('button', { class: 'small' + (this.app.store.get().elCircuit === n.id ? ' on' : ''), 'data-pv': 'mark', title: 'הקו נצבע בבית, במקום שעומדים בו', onclick: () => this.mark(n.id) }, 'סמן בבית') : '',
      this.wire(n.id) ? h('button', { class: 'small', 'data-pv': 'see', onclick: () => { document.body.classList.toggle('pv-min', this.app.ui.isMobile() && !this.win.float && !this.remote); this.show(); } }, this.remote ? 'קח אותי לקו' : 'הראה בבית') : '', h('button', { class: 'small' + (this.more ? ' on' : ''), 'data-pv': 'more', 'aria-expanded': String(!!this.more), onclick: () => { this.more = !this.more; this.draw(); } }, this.more ? 'סגור' : 'פרטים'));
  }
  // the chosen device: where the power comes from, step by step, and where it goes
  card(n, R) {
    const { h, C } = this;
    const tr = (a, b) => h('tr', {}, h('td', {}, a), h('td', {}, b)), on = R.live.has(n.id), f = this.live.isOff(n.id), l = C.lines.find(x => x.id === n.id), d = n.d || {}, amp = peak(R.I[n.id]), K = C.classes[n.cls];
    const chain = this.live.path(n.id).map(id => { const x = this.N.get(id); return h('button', { class: 'pv-step' + (R.live.has(id) ? ' ok' : '') + (id === n.id ? ' me' : ''), title: x.name, onclick: () => x.board && this.pick(id) }, h('b', {}, id === 'STREET' ? 'רחוב' : id), h('small', {}, id === 'STREET' ? 'רשת החשמל' : x.kind === 'breaker' && id === n.id ? 'המאז הזה' : x.kind === 'rcd' ? 'פחת' : x.kind === 'meter' ? 'מונה' : C.boards.find(b => b.id === x.board).short)); });
    const to = d.toBoard ? C.boards.find(b => b.id === d.toBoard) : null;
    if (to) chain.push(h('button', { class: 'pv-step' + (on ? ' ok' : ''), onclick: () => { this.board = to.id; this.sel = null; this.draw(); } }, h('b', {}, to.short), h('small', {}, 'לוח משנה')));
    else if (l?.points.length) chain.push(h('span', { class: 'pv-step' + (on ? ' ok' : '') }, h('b', {}, String(l.points.length)), h('small', {}, 'נקודות')));
    const all = C.boards.find(b => b.id === n.board).groups.flatMap(g => [...(g.poles ? [g.id] : []), ...g.circuits.map(c => c.id)]), i = all.indexOf(n.id), go = (k) => all[i + k] && this.pick(all[i + k]);
    const fault = (kind) => { const hit = this.live.fault(n.id, kind); this.msg = kind === 'leak' ? `זליגה בקו ${n.name}: ${this.N.get(hit)?.name || hit} קפץ. כל מה שתחתיו כבוי, השאר עובד` : `קצר בקו ${n.name}: רק ${this.N.get(hit)?.name || hit} קפץ, השאר עובד`; this.draw(); };
    return h('div', { class: 'pv-card', style: K ? `--c:${K.color}` : '' },
      h('div', { class: 'pv-t' }, h('i', { class: f === 'trip' ? 'trip' : on ? 'ok' : 'no' }), h('b', {}, n.name), h('small', { class: 'muted', title: 'המספר שכתוב על המאז בלוח' }, n.id), ...(i >= 0 ? [h('button', { class: 'small', title: 'הקודם', onclick: () => go(-1) }, '›'), h('button', { class: 'small', title: 'הבא', onclick: () => go(1) }, '‹')] : []), ...(this.can(n) ? [this.lev(n)] : [])),
      h('div', { class: 'pv-chain' }, chain), ...[n.kind === 'breaker' && whereBox(this.app, h, n.id, K?.color || this.app.data.electricalDisplay.live.feedColor)].filter(Boolean),
      h('table', { class: 'kv' }, tr('עכשיו', f === 'trip' ? 'קפץ' : f ? 'מורד' : on ? `חי, ${A(amp)} אמפר${n.amps ? ` מתוך ${n.amps}` : ''}` : 'אין חשמל, משהו לפניו מורד'), ...(n.text ? [tr('גודל', iso(n.text))] : []), ...(d.cable ? [tr('כבל', iso(d.cable) + (l ? `, צינור ø${l.conduit_mm}` : ''))] : []), ...(n.phase ? [tr('פאזה', iso(`L${n.phase}`))] : []),
        ...(l ? [tr('עובר', [...new Set(l.segs.map(s => WAY[s.kind]))].join(' ← ')), tr('אורך', `${l.length_m.toFixed(0)} מ' צינור${l.voltDrop_pct != null ? `, מפל מתח ${l.voltDrop_pct.toFixed(1)}%` : ''}`)] : []), ...(n.note ? [tr('מה זה', n.note)] : []), ...(d.reserve ? [tr('שמור', `${d.reserve}. עוד אין קו במודל`)] : []), ...(d.ask ? [tr('לבירור', d.ask)] : [])),
      h('div', { class: 'btns' }, ...(this.wire(n.id) ? [h('button', { class: 'small', onclick: () => { document.body.classList.toggle('pv-min', this.app.ui.isMobile() && !this.win.float); this.show(); } }, 'הקו במודל'), h('button', { class: 'small', onclick: () => { document.body.classList.toggle('pv-min', this.app.ui.isMobile() && !this.win.float); this.show(true); } }, 'כל הדרך מהרחוב')] : []),
        ...(n.kind === 'breaker' && on && !d.toBoard && n.board !== 'PIL' ? [h('button', { class: 'small', onclick: () => fault('short') }, 'מה קורה בקצר'), h('button', { class: 'small', onclick: () => fault('leak') }, 'מה קורה בזליגה')] : [])));
  }

  // ---- the picture of the board
  // The picture fills the window it was given (Avihai 25.12.2026: "לפרוס אותו על איזה גודל שאני רוצה, את כל החלון"): the rows of the board stand side by side
  // in as many columns as make the breakers largest; "+" and "−" from there
  spread(B) {
    const r = this.el.querySelector('.pv-scroll'), w = r.clientWidth - 20, h = r.clientHeight - 20; let best = { k: 1, s: 0 }; if (!this.fits) return { k: 1, s: 0 };
    for (let k = 1; k <= B.rows; k++) { const [W, H] = this.dims(B, k), s = Math.min(w / W, h / H); if (s > best.s) best = { k, s }; } return best;
  }
  dims(B, k) { return [PAD + k * (PAD + DUCT * 2 + B.rowModules * M), TOP + Math.ceil(B.rows / k) * RH + FOOT]; }
  get fits() { return this.fit || this.remote; }
  size(d) { this.win.zoom = d ? Math.min(4, Math.max(0.5, (this.win.zoom || 1) * d)) : 1; this.keepWin(); this.draw(); }
  picture(B, R) {
    const box = this.el.querySelector('.pv-scroll'), { k, s } = this.spread(B), z = this.remote ? this.win.zoom || 1 : 1; box.innerHTML = this.svg(B, R, k).replace(/(id="|url\(#)pv/g, `$1${this.key || 'm'}pv`);   // every window has its own gradients
    if (this.fits) Object.assign(box.firstElementChild.style, { width: `${Math.floor(this.dims(B, k)[0] * s * z)}px`, maxWidth: 'none', height: 'auto' });
  }
  svg(B, R, k = 1) {
    const { live, C, N } = this, rm = B.rowModules, per = Math.ceil(B.rows / k), cw = PAD + DUCT * 2 + rm * M, [W, H] = this.dims(B, k), X = (r) => PAD + DUCT + Math.floor(r / per) * cw, o = [], P = (s) => o.push(s), Y = (r) => TOP + (r % per) * RH + 26;
    const rect = (x, y, w, h, f, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}" ${more}/>`, txt = (x, y, t, s, f = '#2b3036', more = '') => `<text x="${x}" y="${y}" font-size="${s}" fill="${f}" text-anchor="middle" ${more}>${esc(t)}</text>`, screw = (x, y, r = 5) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#pvS)" stroke="#7f878d" stroke-width=".7"/><path d="M${x - r * .6} ${y - r * .4}L${x + r * .6} ${y + r * .4}" stroke="#5b6166" stroke-width="1.1"/>`;
    P(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" style="--w:${W}px" direction="ltr" role="img" aria-label="${esc(B.name)}"><defs>
<linearGradient id="pvB" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fdfdfb"/><stop offset=".5" stop-color="#f1f1ed"/><stop offset="1" stop-color="#dcdcd6"/></linearGradient>
<linearGradient id="pvD" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#555d64"/><stop offset="1" stop-color="#30363b"/></linearGradient>
<linearGradient id="pvR" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8f979d"/><stop offset=".3" stop-color="#eef1f3"/><stop offset=".7" stop-color="#b7bec3"/><stop offset="1" stop-color="#7d858b"/></linearGradient>
<radialGradient id="pvS" cx=".35" cy=".3"><stop offset="0" stop-color="#f7f8f8"/><stop offset="1" stop-color="#a2a9ae"/></radialGradient>
<linearGradient id="pvC" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e7a26c"/><stop offset="1" stop-color="#a75e28"/></linearGradient>
<pattern id="pvU" width="10" height="8" patternUnits="userSpaceOnUse"><rect width="10" height="8" fill="#a9b0b5"/><rect x="0" y="2" width="10" height="4" fill="#8b9399"/></pattern><filter id="pvF" x="-20%" y="-10%" width="140%" height="130%"><feDropShadow dx="0" dy="1.6" stdDeviation="1.4" flood-opacity=".35"/></filter></defs>`);
    P(rect(1, 1, W - 2, H - 2, '#cfd5d9', 'rx="12" stroke="#8f989e" stroke-width="2"') + rect(9, 9, W - 18, H - 18, '#eceff1', 'rx="7" stroke="#b3bbc0"'));
    P(txt(W / 2, 30, B.name, 15, '#37424a', 'font-weight="700"'));
    P(`<g transform="translate(${W - 44} 16)"><path d="M11 0L22 19H0Z" fill="#ffd23f" stroke="#222" stroke-width="1.4"/><path d="M12.5 5L8 12h3l-1.500 5L14.500 10h-3z" fill="#222"/></g>`);
    for (let c = 0; c < k; c++) for (const x of [PAD + c * cw, (c + 1) * cw - DUCT + 6]) P(rect(x, TOP, DUCT - 6, per * RH, 'url(#pvU)', 'rx="2" stroke="#8b9399"'));
    const L = B.layout, at = (e) => [X(e.row) + e.m * M, Y(e.row), e.n * M];
    for (let r = 0; r < B.rows; r++) {
      const x0 = X(r), y = Y(r), row = L.filter(e => e.row === r), end = Math.max(0, ...row.map(e => e.m + e.n));
      P(rect(x0 - 4, y + DH / 2 - 14, rm * M + 8, 28, 'url(#pvR)', 'stroke="#7d858b" stroke-width=".6"'));
      if (r % per < per - 1 && r < B.rows - 1) P(rect(x0 - 4, y + DH + 30, rm * M + 8, 10, 'url(#pvU)', 'stroke="#8b9399" stroke-width=".6"'));
      for (let m = end; m < rm; m++) P(rect(x0 + m * M + .8, y + 14, M - 1.6, DH - 28, '#e3e6e8', 'rx="1.500" stroke="#c3c9cd"'));
    }
    // the copper comb over the breakers of one group, and the label strip under them
    for (const g of B.groups) for (let r = 0; r < B.rows; r++) {
      const ids = new Set([g.id, ...g.circuits.map(c => c.id), ...g.circuits.map(c => c.id + '-X')]), row = L.filter(e => e.row === r && ids.has(e.id)); if (!row.length) continue;
      const x0 = X(r), a = Math.min(...row.map(e => e.m)), z = Math.max(...row.map(e => e.m + e.n)), y = Y(r), on = g.poles ? R.live.has(g.id) : R.live.has(this.live.path(g.circuits[0].id).at(-2));
      P(rect(x0 + a * M + 3, y - 12, (z - a) * M - 6, 6, on ? 'url(#pvC)' : '#a9aeb2', 'rx="1.500"')); for (let m = a; m < z; m++) P(rect(x0 + m * M + M / 2 - 2, y - 8, 4, 12, on ? '#c47a42' : '#a9aeb2'));
      const w = (z - a) * M, t = g.name.replace(/^פחת (\d): /, '$1 '), fit = Math.max(3, Math.floor(w / 6.4)); P(rect(x0 + a * M + 1, y + DH + 15, w - 2, 14, '#fff', 'rx="2" stroke="#cfd5d9"') + txt(x0 + a * M + w / 2, y + DH + 25.5, t.length > fit ? t.slice(0, fit - 1) + '…' : t, 10, '#4a545b', 'direction="rtl"'));
    }
    for (const e of L) {
      const [x, y, w] = at(e), n = N.get(e.id), base = e.id.replace(/-X$/, ''), own = N.get(base), on = R.live.has(base), f = n ? live.isOff(e.id) : null, sel = e.id === this.sel, lit = R.live.has(base), cx = x + w / 2, dark = e.kind === 'main', poles = e.n;
      const wires = (ph, col) => { for (let i = 0; i < ph.length; i++) { const px = x + (i + .5) * w / ph.length; P(`<path d="M${px} ${y + DH - 4}V${y + DH + 14}" stroke="${WIRE[ph[i]]}" stroke-width="4" stroke-linecap="round" opacity="${on ? 1 : .28}"/>`); } };
      if (e.kind === 'breaker') wires(n.poles === 3 ? [0, 1, 2] : [n.phase - 1]); else if (e.kind === 'main') wires([0, 1, 2]);
      P(`<g data-id="${esc(e.id)}" class="pv-d${sel ? ' sel' : ''}" tabindex="0"><title>${esc(own ? `${own.id}: ${own.name}` : e.id)}</title>`);
      P(rect(x + .8, y, w - 1.6, DH, dark ? 'url(#pvD)' : 'url(#pvB)', `rx="2.500" stroke="${sel ? '#1d78d6' : '#a9afb3'}" stroke-width="${sel ? 2.6 : .8}" filter="url(#pvF)"`));
      const ink = dark ? '#eef2f4' : '#30363b';
      if (['breaker', 'rcd', 'main'].includes(e.kind)) {
        for (let i = 0; i < poles; i++) P(screw(x + (i + .5) * M, y + 9) + screw(x + (i + .5) * M, y + DH - 9)); if (e.kind === 'breaker') for (let i = 1; i < poles; i++) P(`<path d="M${x + i * M} ${y + 1}V${y + DH - 1}" stroke="#c3c7c9"/>`);
        const lw = Math.min(w - 9, e.kind === 'breaker' ? w - 9 : 46), ly = y + 38, up = !f, ty = f === 'trip' ? ly + 9 : up ? ly + 1 : ly + 17;
        P(txt(cx, y + 28, e.kind === 'breaker' ? `${n.d.curve || 'C'}${n.amps}` : `${n.amps}A`, e.kind === 'breaker' ? 10.5 : 12, ink, 'font-weight="700"'));
        P(`<g data-lever="1">${rect(x, y + 32, w, 42, 'transparent')}${rect(cx - lw / 2, ly, lw, 32, '#15181b', 'rx="3"')}<rect x="${cx - lw / 2 + 1.500}" y="${ty}" width="${lw - 3}" height="14" rx="2.500" fill="${f === 'trip' ? '#ff8a1f' : dark || e.kind === 'rcd' ? '#1f6fb8' : '#3c444b'}" stroke="#0c0e10" stroke-width=".6"/><path d="M${cx - lw / 2 + 4} ${ty + 4.500}h${lw - 8}M${cx - lw / 2 + 4} ${ty + 8.500}h${lw - 8}" stroke="#fff" stroke-opacity=".35"/></g>`);
        P(rect(cx - 6, y + 76, 12, 6, f === 'trip' ? '#ff8a1f' : lit ? '#1fbf6c' : '#8f979d', `rx="1.500" ${lit ? 'class="pv-lit"' : ''}`));
        if (e.kind === 'rcd') P(rect(x + 7, y + 40, 15, 15, '#f3c431', 'rx="2" stroke="#8a6d0f"') + txt(x + 14.5, y + 51.5, 'T', 11) + txt(x + w - 14, y + 51, n.mA, 9.5, ink) + txt(x + w - 14, y + 61, 'mA', 8, ink));
        if (e.cls) P(rect(x + 1.6, y + 85, w - 3.2, 5, C.classes[e.cls].color));
      } else if (e.kind === 'meter') {
        const kw = R.I[base].reduce((a, b) => a + b, 0) * C.live.volt * C.live.cosPhi / 1000; P(rect(x + 8, y + 18, w - 16, 30, on ? '#c9dcb8' : '#9aa396', 'rx="3" stroke="#5f6a58"') + txt(cx, y + 39, on ? `${kw.toFixed(1)} kW` : '', Math.min(18, w / 5.4), '#1d2a17', 'font-family="monospace" font-weight="700"') + txt(cx, y + 64, e.id === 'MT' ? 'חברת החשמל' : 'מונה', 10, '#30363b') + `<circle cx="${cx}" cy="${y + 76}" r="3.500" fill="${on ? '#e53935' : '#8f979d'}" ${on ? 'class="pv-lit"' : ''}/>`); for (const i of [.2, .4, .6, .8]) P(screw(x + w * i, y + DH - 11));
      } else if (e.kind === 'lamps') [0, 1, 2].forEach(i => P(`<circle cx="${x + (i + .5) * M}" cy="${y + 46}" r="8" fill="${lit ? ['#ff5a4d', '#ffc53d', '#3ddc84'][i] : '#7e868c'}" stroke="#555d63" ${lit ? 'class="pv-lit"' : ''}/>` + txt(x + (i + .5) * M, y + 74, `L${i + 1}`, 10)));
      else if (e.kind === 'spd') { for (let i = 0; i < e.n; i++) P(rect(x + i * M + 3, y + 28, M - 6, 50, '#c8372d', 'rx="2"') + rect(x + (i + .5) * M - 5, y + 36, 10, 8, lit ? '#3ddc84' : '#8f979d')); P(txt(cx, y + 20, 'מגן נחשולים', 9.5)); }
      else { const X = own?.d?.extra?.name || ''; P(rect(x + 5, y + 24, w - 10, 40, '#dfe8f3', 'rx="2" stroke="#b2bfcd"') + txt(cx, y + 47, X.startsWith('פחת') ? 'פחת' : X.startsWith('שנאי') ? 'שנאי 12V' : 'ציוד', 11, '#2b3036', 'direction="rtl"')); if (e.cls) P(rect(x + 1.6, y + 85, w - 3.2, 5, C.classes[e.cls].color)); }
      const nm = base; P(`</g>` + txt(cx, y + DH + 11, e.id.endsWith('-X') ? '' : nm.replace(/^U[12]-|^P-(?=\d)/, (m) => m[0] === 'P' ? 'P' : ''), nm.length > 4 && e.n === 1 ? 8.5 : 10.5, own?.d?.reserve ? '#7d858b' : '#26323a', 'font-weight="700" stroke="#eceff1" stroke-width="4" paint-order="stroke" stroke-linejoin="round"'));
    }
    const x0 = X(0), fy = TOP + per * RH + 6, bar = (x, w, c, s, t) => { P(rect(x, fy, w, 16, c, 'rx="2" stroke="#6b7277"')); for (let i = 0; i < Math.floor(w / 18); i++) P(screw(x + 10 + i * 18, fy + 8, 4)); P(txt(x + w / 2, fy + 29, t, 10, '#4a545b')); };
    const bw = (rm * M - 20) / 2; bar(x0, bw, '#3f8fd6', 0, 'N אפס'); bar(x0 + bw + 20, bw, '#7dbb3c', 0, 'הארקה');
    P(`<path d="M${W / 2} ${H - 3}V${fy + 36}" stroke="#1b1e21" stroke-width="13" stroke-linecap="round"/>` + txt(W / 2 + 80, H - 14, B.fedBy ? `מגיע מ-${B.fedBy}` : 'מגיע מהרחוב', 11, '#37424a', 'direction="rtl"') + '</svg>');
    return o.join('');
  }
}
