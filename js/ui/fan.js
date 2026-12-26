import { floating } from './center.js';
import { fanPainter } from '../geometry/fan.js';
import * as THREE from 'three';

// "מניפה" (Avihai 26.12.2026: "צריך לעשות אופציה של מניפה, כדי לראות איך אני מחליף צבעים ומה יפה"): ready-made mixes and a grid of samples for every part of the TV wall.
// A tap changes the wall in the house at once. What he picked and the mixes he kept stay in this browser, and in the artifact's database (collection "decisions", id tvwall-fan) when it is there.
const LS = 'house3d.fan';
export class ColourFan {
  constructor(app, h) {
    this.app = app; this.h = h; this.F = app.data.tvFan; let s = {}; try { s = JSON.parse(localStorage.getItem(LS)) || {}; } catch {}
    this.win = s.win && ['x', 'y', 'w', 'h'].every(i => Number.isFinite(s.win[i])) ? s.win : null; this.pick = this.clean(s.pick); this.kept = (Array.isArray(s.kept) ? s.kept : []).map(k => this.clean(k)); this.paint = fanPainter(app);
    for (const [r, v] of Object.entries(this.pick)) this.paint.set(r, v);
    addEventListener('resize', () => this.put?.());
  }
  clean(p) { return Object.fromEntries(this.F.roles.map(r => [r.id, r.options.some(o => o.id === p?.[r.id]) ? p[r.id] : this.F.start[r.id]])); }
  get phone() { return this.app.ui.isMobile(); }
  option(r, id) { return this.F.roles.find(q => q.id === r).options.find(o => o.id === id); }
  same(a, b) { return this.F.roles.every(r => a[r.id] === b[r.id]); }
  save() {
    try { localStorage.setItem(LS, JSON.stringify({ win: this.win, pick: this.pick, kept: this.kept })); } catch {}
    const col = this.app.ui.hub.col; if (col) col.doc('tvwall-fan').set({ pick: this.pick, kept: this.kept, at: new Date().toISOString() }).catch(() => {});
  }
  choose(p) { for (const [r, v] of Object.entries(p)) if (this.pick[r] !== v) { this.pick[r] = v; this.paint.set(r, v); } this.save(); this.draw(); }
  step(d) { const M = this.F.mixes, i = M.findIndex(m => this.same(m.pick, this.pick)); this.choose({ ...M[(i < 0 ? (d > 0 ? 0 : M.length - 1) : i + d + M.length) % M.length].pick }); }
  look() {   // stand in front of the wall
    const f = this.app.ui.freeArea(), cam = this.app.viewer.camera, it = this.app.registry.items.find(i => i.meta.id === this.F.item), K = this.app.data.tvWall.places.wall, V = this.F.view; if (!it) return; const c = new THREE.Box3().setFromObject(it.object).getCenter(new THREE.Vector3()), half = it.meta.size[0][1] / 2 * V.fit, back = Math.min(this.phone ? V.phoneMax_m : V.max_m, Math.max(V.back_m, half * f.H / (f.w * Math.tan(cam.fov * Math.PI / 360)))), H = this.app.coords.H0, y = (e) => this.app.coords.toLocal(0, 0, H + e).y;
    const n = new THREE.Vector3(K.yDir[0], 0, -K.yDir[1]).normalize().multiplyScalar(-back), s = new THREE.Vector3(K.xDir[0], 0, -K.xDir[1]).normalize().multiplyScalar(V.side_m); c.y = y(V.look_m); const from = c.clone().add(n).add(s); from.y = y(V.eye_m); const d = from.sub(c), l = d.length();
    this.app.ui.flyCentred(c, d.divideScalar(l), l);
  }
  open() {
    const { h, app } = this; if (this.el) return this.close(); app.ui.showInfo(null); if (app.store.get().layers[this.F.layer] === false) app.store.set({ layers: { ...app.store.get().layers, [this.F.layer]: true } }, { label: 'fan' });
    this.win ||= { w: this.F.window.w, h: Math.min(this.F.window.h, innerHeight - 100), x: 90, y: 80 }; this.body = h('div', { class: 'fw-body' });
    this.el = h('section', { class: 'fw fan', dir: 'rtl', role: 'dialog', 'aria-label': this.F.title }, h('div', { class: 'fw-h' }, h('b', {}, this.F.title), h('button', { class: 'fw-x', title: 'סגירה', 'aria-label': 'סגירה', onclick: () => this.close() }, '✕')), this.body, h('i', { class: 'fw-grip' }));
    document.body.append(this.el); this.put = floating(this.el, this.win, { head: '.fw-h', grip: '.fw-grip', min: [280, 260], on: () => !this.phone, done: () => this.save() }); this.put(); this.draw(); this.look();
  }
  close() { this.el?.remove(); this.el = this.put = null; }
  face(r, id) { const o = this.option(r, id); return o.texture ? `background-image:url(assets/swatches/${r}-${id}.webp)` : `background-color:${o.color || o.light || '#3a3b3d'}`; }
  draw() {
    if (!this.el) return; const { h, F } = this, top = this.body.scrollTop, name = (p) => F.roles.map(r => this.option(r.id, p[r.id]).label).join(', ');
    const mix = (m, id, label) => { const on = this.same(m, this.pick); return h('button', { class: 'fan-mix' + (on ? ' on' : ''), 'data-mix': id, 'aria-pressed': String(on), title: name(m), onclick: () => this.choose({ ...m }) }, h('span', { class: 'fan-c' }, ['wall', 'doors', 'top'].map(r => h('i', { style: this.face(r, m[r]) }))), h('small', {}, label)); };
    const isKept = this.kept.some(k => this.same(k, this.pick));
    this.body.replaceChildren(
      h('div', { class: 'fan-bar' }, h('button', { class: 'small', 'data-fan': 'prev', onclick: () => this.step(-1) }, 'הקודם'), h('button', { class: 'small', 'data-fan': 'next', onclick: () => this.step(1) }, 'הבא'), h('button', { class: 'small', 'data-fan': 'look', onclick: () => this.look() }, 'עמוד מול הקיר'),
        h('button', { class: 'small' + (isKept ? ' on' : ''), 'data-fan': 'keep', 'aria-pressed': String(isKept), onclick: () => { this.kept = isKept ? this.kept.filter(k => !this.same(k, this.pick)) : [...this.kept, { ...this.pick }]; this.save(); this.draw(); } }, isKept ? 'שמור אצלך' : 'שמור')),
      h('h4', {}, 'שילובים מוכנים'), h('div', { class: 'fan-m' }, F.mixes.map(m => mix(m.pick, m.id, m.label))),
      this.kept.length ? h('h4', {}, 'ששמרת') : '', this.kept.length ? h('div', { class: 'fan-m' }, this.kept.map((k, i) => mix(k, 'kept-' + i, this.option('wall', k.wall).label))) : '',
      ...F.roles.flatMap(r => [h('h4', {}, `${r.label}: `, h('span', {}, this.option(r.id, this.pick[r.id]).label)), h('div', { class: 'fan-g' }, r.options.map(o => h('button', { class: 'fan-s' + (this.pick[r.id] === o.id ? ' on' : ''), 'data-role': r.id, 'data-opt': o.id, 'aria-pressed': String(this.pick[r.id] === o.id), title: o.label, 'aria-label': `${r.label}: ${o.label}`, style: this.face(r.id, o.id), onclick: () => this.choose({ [r.id]: o.id }) })))]),
      h('p', { class: 'muted' }, 'הדמיה בלבד. הגוון על המסך שונה מהחומר עצמו, בוחרים סופית מול דוגמה פיזית.'));
    this.body.scrollTop = top;
  }
}
