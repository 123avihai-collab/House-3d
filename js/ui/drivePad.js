import * as THREE from 'three';

// The page "תנועה" of the remote (Avihai 24.12.2026: "תן לי גם אפשרות לשלוט בהליכה מפה... ולסובב את המודל"): a stick to walk, a pad to look around or to
// turn the model, rooms and views by name. This page moves its own camera with the same walking rules as the model itself; panelLink.js carries
// the camera to the house, so a slow connection can delay the picture but never lets it run on by itself.
export class DrivePad {
  constructor(link) { this.link = link; this.app = link.app; this.h = link.pv.h; this.C = link.app.display.remote; this.mode = 'walk'; }
  get walking() { return !!this.app.nav.walking; }

  // stand where the picture is: on the floor right under it, else where the middle of the picture points
  ensureWalk() {
    const { app, link } = this, n = app.nav; if (n.walking) return true; link.settle(); app.viewer.flying = null; app.viewer.scene.updateMatrixWorld();
    const c = app.viewer.camera.position, f = n.groundAt(c.x, c.z, c.y), eye = app.display.camera.eyeHeight_m;
    if (f !== null && c.y - f < eye + this.C.nearFloor_m) n.walkAt(c.x, c.z, f); else n.startWalk(); return n.walking;
  }
  setMode(m) { this.mode = m; if (m === 'walk') this.ensureWalk(); else if (this.walking) this.app.nav.goTo(this.app.nav.viewpoints()[0]); this.draw(); }
  toRoom(id) {
    const { app } = this, r = app.tools.control.rooms.find(q => q.z.id === id); if (!r) return; this.link.settle(); app.viewer.scene.updateMatrixWorld();
    if (this.mode === 'walk') {
      const q = r.z.polyITM, m = q.reduce((a, p) => [a[0] + p[0] / q.length, a[1] + p[1] / q.length], [0, 0]), lv = app.data.electricalPoints.points.find(p => p.zone === id)?.floorRel, L = app.coords.toLocal(m[0], m[1], app.coords.H0);
      if (lv !== undefined && app.nav.walkAt(L.x, L.z, lv)) return;
      app.ui.toast('הרצפה של החדר הזה לא מוצגת, רואים אותו מלמעלה'); this.mode = 'turn'; this.draw();
    }
    app.tools.control.lookRoom(r);
  }
  // turn round the middle of the picture; nearer / farther
  turn(dx, dy) {
    const v = this.app.viewer, t = v.controls.target, s = new THREE.Spherical().setFromVector3(v.camera.position.clone().sub(t)); this.link.settle(); v.flying = null;
    s.theta -= dx * this.C.turn_rad; s.phi = Math.max(0.02, Math.min(this.C.maxPhi_rad, s.phi - dy * this.C.turn_rad)); v.camera.position.setFromSpherical(s).add(t); v.camera.lookAt(t); v.invalidate();
  }
  zoom(k) {
    const v = this.app.viewer, t = v.controls.target, d = v.camera.position.clone().sub(t); this.link.settle(); v.flying = null;
    d.setLength(Math.max(this.C.minDist_m, Math.min(this.C.maxDist_m, d.length() * k))); v.camera.position.copy(t).add(d); v.invalidate();
  }

  pad() {
    const { h } = this, el = h('div', { class: 'dp-pad' }, h('span', {}, this.mode === 'walk' ? 'גוררים כאן כדי להסתכל' : 'גוררים כאן כדי לסובב, שתי אצבעות לקירוב')), P = new Map(); let gap = 0;
    const two = () => { const [a, b] = [...P.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); P.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (P.size === 2) gap = two(); if (this.mode === 'walk') this.ensureWalk(); });
    el.addEventListener('pointermove', (e) => {
      const p = P.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      if (this.mode === 'walk') { if (this.ensureWalk()) this.app.nav.look(dx * this.C.lookGain, dy * this.C.lookGain); return; }
      if (P.size === 2) { const g = two(); if (g > 1 && gap > 1) this.zoom(gap / g); gap = g; } else this.turn(dx / el.clientWidth, dy / el.clientWidth);
    });
    const end = (e) => { P.delete(e.pointerId); }; el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); return el;
  }
  stick() {
    const { h } = this, k = h('i'), el = h('div', { class: 'dp-stick', role: 'application', 'aria-label': 'הליכה: גוררים לכיוון' }, k); let id = null;
    const move = (e) => { if (e.pointerId !== id) return; const r = el.getBoundingClientRect(), R = r.width / 2; let x = (e.clientX - r.left - R) / R, y = (e.clientY - r.top - R) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } this.app.nav.joy = { x, y }; k.style.transform = `translate(${x * R * 0.55}px, ${y * R * 0.55}px)`; };
    el.addEventListener('pointerdown', (e) => { id = e.pointerId; el.setPointerCapture(id); if (this.ensureWalk()) move(e); }); el.addEventListener('pointermove', move);
    const end = (e) => { if (e.pointerId === id) this.stop(); id = null; }; el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); this.stop = () => { this.app.nav.joy = { x: 0, y: 0 }; k.style.transform = ''; }; return el;
  }
  stop() {}

  open() { if (!this.el) { this.el = this.h('section', { id: 'drive', 'aria-label': 'תנועה בבית' }); document.body.append(this.el); } this.el.hidden = false; this.app.viewer.scene.updateMatrixWorld(); this.draw(); }
  close() { this.stop(); if (this.el) this.el.hidden = true; }
  draw() {
    if (!this.el || this.el.hidden) return; this.stop(); const { h, app } = this, walk = this.mode === 'walk', C = app.display.camera, V = app.nav.viewpoints(), by = {}, sp = app.store.get().quality.walkSpeed ?? 1;
    for (const r of app.tools.control.rooms) if (!r.own && r.z.polyITM && r.z.floor !== 'site') (by[r.z.floor] ||= []).push(r);
    const seg = (m, t) => h('button', { class: this.mode === m ? 'on' : '', 'data-dm': m, onclick: () => this.setMode(m) }, t);
    const rooms = h('select', { 'aria-label': 'מעבר לחדר', 'data-dp': 'room', onchange: (e) => { const id = e.target.value; e.target.value = ''; if (id) this.toRoom(id); } }, h('option', { value: '' }, 'מעבר לחדר'),
      ['ground', 'first', 'unit'].filter(f => by[f]).map(f => h('optgroup', { label: { ground: 'קומת קרקע', first: "קומה א'", unit: 'מרתף' }[f] }, by[f].map(r => h('option', { value: r.z.id }, r.name)))));
    this.el.replaceChildren(h('div', { class: 'seg dp-mode' }, seg('walk', 'הליכה בבית'), seg('turn', 'סיבוב המודל')), rooms,
      h('div', { class: 'dp-views' }, [['overview', 'מבט כללי'], ['top', 'מלמעלה'], ['street', 'מהרחוב']].map(([id, t]) => h('button', { 'data-dv': id, onclick: () => { this.mode = 'turn'; this.link.settle(); app.nav.goTo(V.find(v => v.id === id)); this.draw(); } }, t))),
      this.pad(),
      walk ? h('div', { class: 'dp-row' }, this.stick(), h('div', { class: 'dp-speed' }, h('b', {}, 'מהירות'), C.walkSpeeds_mps.map((_, i) => h('button', { class: i === sp ? 'on' : '', onclick: () => { app.nav.setSpeed(i); this.draw(); } }, C.walkSpeedLabels[i]))))
        : h('div', { class: 'dp-zoom' }, h('button', { 'data-dz': 'in', onclick: () => this.zoom(1 / this.C.zoomStep) }, 'קרוב יותר'), h('button', { 'data-dz': 'out', onclick: () => this.zoom(this.C.zoomStep) }, 'רחוק יותר')),
      h('button', { class: 'small dp-here', onclick: () => this.link.lookHere() }, 'לראות את הבית גם במסך הזה'));
  }
}
