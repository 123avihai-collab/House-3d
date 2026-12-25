import { floating } from './center.js';
import { openHvacPlan } from '../../src/hvac/index.js';
import { ic } from './icons.js';

// "תוכניות" (Avihai 25.12.2026: "אנחנו צריכים תוכניות צפות … תוכניות קונסטרוקציה, חשמל, אינסטלציה, לוחות חשמל, מיזוג … להוציא את זה מהמצגה הראשית ותהיה בכפתור אחר"):
// one button in the top bar, one window with every plan of the house. A plan opens in a window of its own over the house: dragged, sized, a few together, or the whole screen.
// "מה סגור" ("איך אנחנו יכולים לשמור בתוך המודל את הדברים שאנחנו סגורים עליהם"): the topics of the house, closed and open. The list: data/decisions.json;
// his marks here go to the artifact's database (collection "decisions", read by Claude), outside claude.ai to this browser. Sizes: data/config/display.json (hub).
const LS = 'house3d.hub', LSD = 'house3d.decisions';
const FLOORS = [['ground', 'קומת קרקע'], ['first', "קומה א'"], ['unit', 'יחידות הדיור']];
const TILES = [['central', 'חלל מרכזי'], ['corridors', 'מסדרונות'], ['stairs', 'מדרגות פנים'], ['bedrooms', 'חדרי שינה'], ['parents', 'חדר הורים'], ['WC2@ground', 'חדרי רחצה'], ['outdoor', 'ריצוף חוץ'], ['pool', 'בריכה ופסיפס'], ['coping', 'קופינג'], ['materials', 'חומרים'], ['order', 'כמויות']];
const SHEETS = [['K-400', 'יסודות וכלונסאות'], ['K-11', 'מרתף'], ['K-21', 'קומת קרקע'], ['K-31', "קומה א'"], ['K-41', 'גג']];

export class PlansHub {
  constructor(app, h) {
    this.app = app; this.h = h; this.K = app.data.display.hub; this.tab = 'plans'; this.mark = {}; this.z = 0;
    try { this.win = JSON.parse(localStorage.getItem(LS)) || {}; } catch { this.win = {}; }
    try { this.mark = JSON.parse(localStorage.getItem(LSD)) || {}; } catch {}
    addEventListener('resize', () => { this.put?.(); }); this.connect();
  }
  get on() { return !!this.el; }
  get phone() { return this.app.ui.isMobile(); }
  get remote() { return document.body.classList.contains('remote'); }
  place(k) { const K = this.K, w = this.win[k]; if (w && ['x', 'y', 'w', 'h'].every(i => Number.isFinite(w[i]))) return w;
    // the list on the right, the plans beside it: the first time nothing covers the list
    const n = Math.max(0, Object.keys(K.at).indexOf(k) - 1), top = document.getElementById('topbar').getBoundingClientRect().bottom + K.gap, s = K.at[k], hub = k === 'hub', room = innerWidth - K.at.hub.w - 3 * K.gap;
    const W = hub ? s.w : Math.max(K.min, Math.min(s.w, room - n * K.step)), y = top + (hub ? 0 : n * K.step); return this.win[k] = { w: W, h: Math.min(s.h, innerHeight - y - K.gap), x: hub ? innerWidth - W - K.gap : K.gap + n * K.step, y };
  }
  keep() { try { localStorage.setItem(LS, JSON.stringify(this.win)); } catch {} }
  front(el) { el.style.zIndex = this.K.z + (this.z = this.z % 60 + 1); }

  toggle(tab) { if (this.on && (!tab || tab === this.tab)) return this.close(); this.open(tab); }
  open(tab) {
    if (tab) this.tab = tab; if (!this.el) {
      const { h } = this; this.body = h('div', { class: 'fw-body' }); this.tabs = h('span', { class: 'hub-tabs', role: 'tablist' }, [['plans', 'תוכניות'], ['closed', 'מה סגור']].map(([k, t]) => h('button', { role: 'tab', 'data-hub': k, onclick: () => { this.tab = k; this.draw(); } }, t)));
      this.el = h('section', { class: 'fw hub', dir: 'rtl', role: 'dialog', 'aria-label': 'תוכניות' }, h('div', { class: 'fw-h' }, this.tabs, h('button', { class: 'fw-x', title: 'סגירה', 'aria-label': 'סגירה', onclick: () => this.close() }, '✕')), this.body, h('i', { class: 'fw-grip' }));
      document.body.append(this.el); this.put = floating(this.el, this.place('hub'), { head: '.fw-h', grip: '.fw-grip', min: [300, 260], on: () => !this.phone && !this.remote, done: () => this.keep() }); this.el.addEventListener('pointerdown', () => this.front(this.el), true); this.put();
    }
    this.front(this.el); this.draw(); this.lit();
  }
  close() { if (!this.el) return; this.el.remove(); this.el = this.put = null; this.lit(); }
  lit() { const b = document.getElementById('plansBtn'); b?.classList.toggle('on', this.on); b?.setAttribute('aria-pressed', String(this.on)); }
  draw() { if (!this.el) return; const s = this.body.scrollTop; this.tabs.querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.hub === this.tab); b.setAttribute('aria-selected', String(b.dataset.hub === this.tab)); }); this.body.replaceChildren(this.tab === 'closed' ? this.closed() : this.plans()); this.body.scrollTop = s; }

  // ---------------- the plans
  plans() {
    const { h, app } = this, btn = (id, t, fn) => h('button', { 'data-plan': id, onclick: fn }, t), sec = (id, t, note, ...rows) => h('section', { class: 'hub-s', 'data-sec': id }, h('h4', {}, t), note ? h('p', { class: 'muted' }, note) : '', ...rows.map(r => h('div', { class: 'btns' }, r)));
    return h('div', { class: 'hub-b' },
      sec('construction', 'קונסטרוקציה', '', SHEETS.map(([id, t]) => btn(id, `${t} ${id}`, () => this.structure(id))), [btn('qa', 'השאלות שלך', async () => { await this.structure(); (await app.ui.plans.api).questions(); }), btn('check', 'בדיקת השלד', () => this.panel('plans'))]),
      app.modules.finishes?.tiling ? sec('tiles', 'ריצוף', 'הצעה. בוחרים חומר ופריסה, והבית מתעדכן בסגירה.', TILES.map(([k, t]) => btn('tiles-' + k, t, () => this.tiles(k)))) : '',
      sec('electric', 'חשמל', 'הצעה, לאישור חשמלאי.', [...FLOORS, ['site', 'חוץ']].map(([f, t]) => btn('el-' + f, t, () => this.electric(f))), [btn('el-lines', 'קו אחר קו', () => this.electric(null, 'lines'))]),
      sec('boards', 'לוחות חשמל', 'הצעה, לאישור חשמלאי.', app.data.electricalCircuits.boards.map(b => btn('board-' + b.id, b.short || b.name, () => this.board(b.id)))),
      sec('hvac', 'מיזוג אוויר', 'הצעה, לאישור יועץ מיזוג.', [FLOORS[0], FLOORS[1], ['roof', 'גג'], FLOORS[2]].map(([f, t]) => btn('ac-' + f, t, () => this.air('plan', f))), [['calc', 'חישוב לכל חלל'], ['ideas', 'רעיונות להסתרה'], ['three', 'תלת ממד']].map(([m, t]) => btn('ac-' + m, t, () => this.air(m)))),
      sec('plumbing', 'אינסטלציה', 'תוכנית שטוחה עוד אין. בינתיים רואים את הצנרת בתוך הבית.', [btn('pipes', 'הצנרת בבית', () => this.show(['coldWater', 'hotWater', 'sewagePipes']))]));
  }
  // under the plan the list makes way on a phone; on a computer it stays beside it
  away() { if (this.phone || this.remote) this.close(); else if (this.el) this.front(this.el); }
  // a plan in a window: "מסך מלא" and back, kept for every kind of plan
  frame(k, P) {
    const el = P.box || P.el; if (!el || el.dataset.hubWin) return; el.dataset.hubWin = k; const w = this.place(k); el.classList.add('hub-win'); el.classList.toggle('full', !!w.full);
    el.addEventListener('pointerdown', () => { if (!w.full) this.front(el); }, true); if (!w.full) this.front(el);
  }
  big(k, el, put) { const w = this.place(k); w.full = !w.full; el.classList.toggle('full', w.full); this.keep(); if (!w.full) this.front(el); put(); dispatchEvent(new Event('resize')); }
  bigBtn(k, el, put) { return this.h('button', { class: 'hub-big', 'data-big': k, title: 'מסך מלא / חלון', onclick: () => this.big(k, el(), put) }, 'מסך מלא'); }
  small() { return this.phone || this.remote; }
  electric(floor, mode = 'points') {
    const ui = this.app.ui, P = ui.plan; if (ui.center?.on || this.small()) { mode === 'lines' ? ui.openLine() : ui.openPlan(floor); return this.away(); }
    if (P.box && !P.win) P.close(); if (!P.box) { P.openIn(this.place('electric'), () => P.close(), () => this.keep()); this.head('electric', P); }
    P.on = null; P.mode = mode; if (floor) P.floor = floor; if (mode === 'lines') P.L.goId ? P.draw() : 0; else P.draw(); this.front(P.box);
  }
  air(mode, floor) {
    const { app, h } = this; let P = app.hvacPlan; if (this.small()) { openHvacPlan(app, h, mode, floor || 'ground'); return this.away(); }
    if (P?.box && !P.win) P.close(); if (P?.box) { P.mode = mode; if (floor) P.floor = floor; P.draw(); return this.front(P.box); }
    if (!P) { openHvacPlan(app, h, mode, floor || 'ground'); P = app.hvacPlan; P.close(); } P.win = this.place('hvac'); P.onX = () => P.close(); P.onMove = () => this.keep(); P.mode = mode; P.open(floor || 'ground'); this.head('hvac', P);
  }
  head(k, P) { const w = P.win, x = P.box.querySelector('.ep-head .ep-x'), box = P.box; x.before(this.bigBtn(k, () => box, () => { P.view = null; P.draw(); this.fitWin(P); })); P.box.querySelector('[data-ep=center]')?.remove(); this.frame(k, P); this.fitWin(P); }
  fitWin(P) { P.putWin?.(); P.fit(); }
  async structure(sheet, key) {
    const V = this.app.ui.plans, { h } = this, small = this.small(); await V.open(sheet, key); if (small) { V.el.classList.remove('win'); for (const k of ['left', 'top', 'right', 'width', 'height', 'z-index']) V.el.style.removeProperty(k); return this.away(); }   // a window from the wide screen fills the narrow one
    if (!V.el.dataset.hubWin) {
      const w = this.place('structure'), put0 = (V.el.prepend(h('div', { class: 'fw-h' }, h('b', {}, 'תוכניות קונסטרוקציה'), this.bigBtn('structure', () => V.el, () => put()), h('button', { class: 'fw-x', title: 'סגירה', 'aria-label': 'סגירה', onclick: () => V.close() }, '✕'))), V.el.append(h('i', { class: 'fw-grip' })), floating(V.el, w, { head: '.fw-h', grip: '.fw-grip', min: [340, 320], on: () => !this.small() && !w.full, done: () => this.keep() })), put = () => put0();
      this.putPlans = put; this.frame('structure', V); addEventListener('resize', () => { if (V.on && V.el.classList.contains('win')) put(); });
    }
    V.el.classList.add('win'); this.putPlans(); if (!this.seen) { this.seen = true; requestAnimationFrame(() => (V.root.clientWidth <= this.K.narrow) && V.root.dataset.card === 'open' && V.root.querySelector('.pm-tog')?.click()); }   // a small window: first the drawing, the card is one press away if (!this.place('structure').full) this.front(V.el); V.app.viewer.invalidate();
  }
  // the tile plans are a whole screen of their own (js/ui/tilePlans.js)
  tiles(id = 'central') { this.close(); this.app.ui.openTiles(id); }
  board(id) { const ui = this.app.ui; ui.panelView.open(id); this.away(); }
  panel(tab) { this.away(); this.app.ui.openTab(tab); }
  show(layers, sys) {
    const { app } = this, s = app.data.systems.systems.find(q => q.id === sys); this.away(); if (s?.layers.length) return app.ui.systems.show(s);
    const st = app.store.get(), fl = Object.fromEntries(Object.entries(st.floors).map(([k, v]) => [k, { ...v, visible: true }]));
    app.store.set({ systemFilter: null, alsoLayers: [], stageIndex: app.registry.steps.length - 1, floors: fl, layers: { ...st.layers, ...Object.fromEntries(layers.map(l => [l, true])) } }, { label: 'hub' });
    const it = app.registry.items.find(i => layers.includes(i.tags.layer) && i.object.visible); if (it) { app.tools.search.show(it); app.tools.search.highlight(null); app.ui.showInfo(null); } app.ui.toast('מוצג בבית');
  }

  // ---------------- what is closed
  topics() { return this.app.data.decisions.topics.map(t => { const m = this.mark[t.id]; return m && (m.state === 'closed' || m.state === 'open') && m.state !== t.state ? { ...t, state: m.state, date: m.state === 'closed' ? m.date : null, mine: true } : t; }); }
  closed() {
    const { h } = this, T = this.topics(), go = { construction: () => this.structure(), electric: () => this.electric('ground'), boards: () => this.board('MDB'), hvac: () => this.air('plan', 'ground'), tiles: () => this.tiles() };
    const card = (t) => h('section', { class: 'hub-t ' + t.state, 'data-topic': t.id }, h('div', { class: 'hub-th' }, h('b', {}, t.name), h('span', {}, t.state === 'closed' ? `סגור ${t.date || ''}` : 'פתוח')), h('p', {}, t.what), t.open ? h('p', { class: 'hub-o' }, t.open) : '',
      h('div', { class: 'btns' }, t.layers?.length ? h('button', { 'data-t': 'show', onclick: () => this.show(t.layers, t.system) }, 'בבית') : '', t.plan ? h('button', { 'data-t': 'plan', onclick: go[t.plan] }, 'תוכנית') : '', t.system ? h('button', { 'data-t': 'edit', onclick: () => { this.away(); this.app.ui.systems.open(t.system); } }, 'עיצוב') : '',
        h('button', { class: t.state === 'closed' ? 'hub-re' : 'primary', 'data-t': 'mark', onclick: () => this.set(t, t.state === 'closed' ? 'open' : 'closed') }, t.state === 'closed' ? 'פתיחה מחדש' : 'סגור')));
    const A = T.filter(t => t.state === 'closed'), B = T.filter(t => t.state !== 'closed');
    return h('div', { class: 'hub-b' }, h('p', { class: 'muted' }, 'מה שסגור לא משתנה בלי שתבקש.'), h('button', { 'data-t': 'center', onclick: () => this.panel('systems') }, 'מה נבנה ומה חסר: 3D Builds'), h('h4', {}, `סגור (${A.length})`), ...A.map(card), h('h4', {}, `עוד פתוח (${B.length})`), ...B.map(card), this.where ? '' : h('p', { class: 'muted' }, 'הסימון נשמר בדפדפן הזה בלבד.'));
  }
  async set(t, state) {
    const m = { state, date: new Date().toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric' }), at: new Date().toISOString() }, was = this.mark[t.id]; this.mark = { ...this.mark, [t.id]: m }; this.draw();
    if (this.col) { try { await this.col.doc(t.id).set(m); } catch { this.mark = { ...this.mark, [t.id]: was }; this.draw(); return this.app.ui.toast('לא נשמר. אפשר לנסות שוב'); } } else try { localStorage.setItem(LSD, JSON.stringify(this.mark)); } catch {}
    this.app.ui.toast(state === 'closed' ? `${t.name}: סגור` : `${t.name}: פתוח`);
  }
  async connect() {
    const db = await window.claude?.use?.('db').catch(() => null); if (!db) return; this.col = db.collection('decisions'); this.where = 'db';
    this.col.onSnapshot((s) => { this.mark = Object.fromEntries(s.docs.map(d => [d.id, d.data()])); this.draw(); }, () => { this.col = null; this.where = null; this.draw(); });
  }
}
