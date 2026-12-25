// The air conditioning in 3D beside its plan (Avihai 25.12.2026: "כדי להבין איך זה עובד ואיך תולים … התעלות, הכל, הג'טים", each system in its own colour,
// as in an MEP cutaway): the floor without its ceiling, walls cut under the units, labels with leaders, and the installation one step after another.
// Its own small scene; the shapes are those of the model (src/hvac), the walls are those of the plan. Display constants: data/hvac/display.json (scene).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { hvacShapes } from '../../src/hvac/index.js';
const COLOR = { unit: 'unit', duct: 'supply', flex: 'supply', jet: 'supply', grille: 'back', pipe: 'gas', cable: 'gas', drain: 'drain', drainEnd: 'drain', cond: 'cond', isolator: 'power', shaft: 'gas', steel: 'unitEdge', rubber: 'unitEdge', fan: 'unitEdge' };
const STEPS = [
  ['hang', 'מוטות הברגה', 'ארבעה מוטות הברגה מעוגנים בתקרת הבטון. על כל מוט בולם גומי, כדי שרעידות לא יעברו לבית.'],
  ['unit', 'היחידה', 'היחידה מונפת, מונחת על המוטות ומפולסת. שיפוע קל לכיוון הניקוז.'],
  ['duct', 'תעלות', 'קופסת פיזור צמודה ליציאה, וממנה תעלות גמישות ומבודדות. כל תעלה נתלית בנפרד, עם מדף ויסות בתחילתה.'],
  ['out', "ג'טים ומפזרים", "הפתחים שדרכם האוויר יוצא: ג'טים לסלון, מפזרים מרובעים למטבח, מפזר קווי בחדרים."],
  ['gas', 'צנרת גז', 'שני צינורות נחושת מבודדים וכבל ביניהם, מהיחידה דרך הפיר עד המדחס על הגג.'],
  ['drain', 'ניקוז', 'מי העיבוי יורדים בצינור 32 מ"מ בשיפוע 2%, עד מחסום ברצפה. בודקים עם מים לפני שסוגרים גבס.'],
  ['power', 'חשמל', 'קו נפרד לכל יחידה מהלוח, ומנתק מוגן מים ליד המדחס.'],
  ['back', 'אוויר חוזר ושירות', 'אחרי הגבס: הפתח שדרכו האוויר חוזר, ודרכו מנקים מסנן ומגיעים ליחידה.']];
const stepOf = (i) => i.id.startsWith('H-') ? 0 : i.layer === 'hvacPipes' ? 4 : i.layer === 'hvacDrains' ? 5 : i.id.startsWith('G-') ? 7 : /^(J|KD|S)-(?!AC$)/.test(i.id) ? (i.id === 'SH-AC' ? 4 : 3) : i.layer === 'hvacDucts' ? 2 : 1;

export class HvacScene {
  constructor(P, h) {
    this.P = P; this.h = h; this.app = P.app; this.K = P.app.data.hvacDisplay.scene; this.step = 7; this.inside = false; this.key = null;
    const w = this.wrap = h('div', { class: 'hv-3d' }); P.box.querySelector('.ep-body').append(w);
    const r = this.r = new THREE.WebGLRenderer({ antialias: true, alpha: true }); r.setPixelRatio(Math.min(2, devicePixelRatio)); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; w.append(r.domElement);
    const l = this.l = new CSS2DRenderer(); l.domElement.className = 'hv-lbls'; w.append(l.domElement);
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(38, 1, 0.1, 200); this.ctl = new OrbitControls(this.cam, r.domElement); this.ctl.maxPolarAngle = Math.PI * 0.95; this.ctl.addEventListener('change', () => this.render());
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#c8d0d8', 2.1)); const s = this.sun = new THREE.DirectionalLight('#ffffff', 1.7); s.castShadow = true; s.shadow.mapSize.set(2048, 2048); s.shadow.bias = -0.0005; s.shadow.normalBias = 0.03; Object.assign(s.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 60 }); this.scene.add(s, s.target);
    this.mats = {}; this.ro = new ResizeObserver(() => this.size()); this.ro.observe(w); this.tapAt(r.domElement);
  }
  mat(c, o = {}) { return this.mats[c + (o.opacity || '')] ||= new THREE.MeshStandardMaterial({ color: c, roughness: 0.65, metalness: 0.05, side: THREE.DoubleSide, ...(o.opacity ? { transparent: true, opacity: o.opacity, depthWrite: false } : {}) }); }
  L(p) { return this.app.coords.toLocal(p[0], p[1], p[2]); }
  set(fl, unit) { const key = fl + '|' + (unit || '') + '|' + this.step; if (this.key === key) return; const fresh = !this.key || this.key.split('|')[0] !== fl || this.key.split('|')[1] !== (unit || ''); this.key = key; this.fl = fl; this.unit = unit; this.build(); if (fresh) this.frame(); this.render(); }

  build() {
    this.g?.traverse(o => { o.geometry?.dispose(); if (o.isCSS2DObject) o.element.remove(); }); this.g?.removeFromParent(); const g = this.g = new THREE.Group(), { app, K, P, fl } = this, D = app.data.hvacDisplay, C = P.D.colors, plan = app.minimap.plans.find(q => q.id === fl), H0 = app.data.origin.H0, low = Math.min(...plan.blocks.map(b => b.bottomRel)), base = H0 + (Number.isFinite(low) ? low : plan.level), cut = base + K.wallCut_m; this.scene.add(g); this.base = base; this.house = [];
    const add = (geo, m, sh = true) => { const e = new THREE.Mesh(geo, m); e.castShadow = sh; e.receiveShadow = true; g.add(e); return e; }, edge = (e) => { e.add(new THREE.LineSegments(new THREE.EdgesGeometry(e.geometry, 30), this.ink ||= new THREE.LineBasicMaterial({ color: K.edge }))); this.house.push(e); }, shape = (r, holes = []) => { const v = (q) => { const a = this.L([q[0], q[1], 0]); return new THREE.Vector2(a.x, -a.z); }, s = new THREE.Shape(r.map(v)); s.holes = holes.map(q => new THREE.Path(q.map(v))); return s; };
    const pillar = (ring, holes, z0, z1, m) => { const e = add(new THREE.ExtrudeGeometry(shape(ring, holes), { depth: z1 - z0, bevelEnabled: false }).rotateX(-Math.PI / 2), m); e.position.y = z0 - H0; return e; };
    for (const s of plan.slabs) pillar(s.ring, s.holes, base - 0.12, base, this.mat(K.slab)).castShadow = false;
    const top = fl === 'roof' ? base + 1.1 : cut; for (const w of [...plan.walls, ...plan.cols]) edge(pillar(w.ring, w.holes || [], base, top, this.mat(K.concrete)));
    for (const b of plan.blocks) { const [A, B] = b.axisITM.map(p => this.L([p[0], p[1], 0])), len = A.distanceTo(B), z0 = b.bottomRel, z1 = Math.min(b.topRel, top - H0); if (z1 <= z0 || !len) continue; const ang = Math.atan2(-(B.z - A.z), B.x - A.x);
      const W = this.mat(K.wall), box = (s0, s1, a, c, t, m) => { if (s1 - s0 < 0.005 || c - a < 0.005) return; const e = add(new THREE.BoxGeometry(s1 - s0, c - a, t), m), k = (s0 + s1) / 2 / len; e.position.set(A.x + (B.x - A.x) * k, (a + c) / 2, A.z + (B.z - A.z) * k); e.rotation.y = ang; if (m === W) edge(e); }; let s = 0;
      for (const o of [...(b.openings || [])].sort((p, q) => p.s0 - q.s0)) { const s0 = Math.max(s, o.s0); box(s, s0, z0, z1, b.thickness_m, W); box(s0, o.s1, z0, Math.min(z1, Math.max(z0, o.z0)), b.thickness_m, W); box(s0, o.s1, Math.min(z1, o.z1), z1, b.thickness_m, W); if (o.kind !== 'door') box(s0, o.s1, Math.max(z0, o.z0), Math.min(z1, o.z1), 0.03, this.mat(K.glass, { opacity: 0.45 })); s = Math.max(s, o.s1); } box(s, len, z0, z1, b.thickness_m, W); }
    // the systems
    const f = app.data.hvac.frame, ax = new THREE.Vector3(f.v[0], 0, -f.v[1]).normalize(), make = hvacShapes((p) => this.L(p), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), ax), D), I = app.data.hvac.items.filter(i => i.floor === fl), mine = (u) => !this.unit || !u || u === this.unit;
    this.pick = []; for (const i of I) { const st = stepOf(i), u = P.unitOf(i); if ((fl !== 'roof' && st > this.step) || !mine(u)) continue; for (const s of i.shapes) for (const geo of make[s.t](s)) { const e = add(geo, i.id === 'SH-AC' ? this.mat(C.gas, { opacity: 0.25 }) : this.mat(C[s.m === 'grille' && !i.id.startsWith('G-') ? 'supplyEdge' : COLOR[s.m]] || '#888')); e.userData.unit = u; this.pick.push(e); } }
    if (this.step >= 6) for (const [id, pt] of [...app.data.hvac.units.map(u => [u.id, u.point]), ...P.calc.spaces.filter(s => !s.unit).map(s => [s.id, s.point])]) { const q = P.feed(pt); if (!q.l || !mine(id)) continue; for (const s of q.l.segs) if (s.floor === fl) for (const geo of make.tube({ pts: s.pts, d: K.powerPipe_m })) add(geo, this.mat(C.power)); }
    if (fl === 'unit') for (const s of P.calc.spaces) if (!s.unit && mine(s.id)) { const p = P.full.points.find(q => q.id === s.point); this.label(s.name + `, עילי ${s.wall_W / 1000} קילוואט`, this.L(p.ITM.length > 2 ? p.ITM : [...p.ITM, base + 1.9]), C.unit); }
    this.labels(I, C, mine);
  }
  label(t, at, c, up = this.K.label_m) { const top = at.clone(); top.y += up; const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([at, top]), new THREE.LineBasicMaterial({ color: '#1c2430', depthTest: false })); l.renderOrder = 9; this.g.add(l); const o = new CSS2DObject(this.h('div', { class: 'hv-lbl', style: `--c:${c}` }, t)); o.position.copy(top); o.center.set(0.5, 1); this.g.add(o); }
  labels(I, C, mine) {
    const at = (i, k = 0) => { const s = i.shapes[k]; return this.L(s.c || s.pts[Math.floor(s.pts.length / 2)]); }, get = (id) => I.find(i => i.id === id), V = this.app.data.hvac, U = V.units, st = this.step, small = this.wrap.clientWidth < 500 && !this.unit;
    if (this.fl === 'roof') { for (const u of U) if (mine(u.id)) this.label('מדחס ' + u.name.replace(", קומה א'", ''), at(get('C-' + u.id)), C.unitEdge, 1.3); return; }
    for (const u of U) if (u.floor === this.fl && mine(u.id) && st >= 1) this.label(small ? u.name.replace(", קומה א'", '') : `${u.name.replace(", קומה א'", '')}, ${V.equipment[u.eq].name.match(/([\d.]+) כ"ס/)[1]} כ"ס`, at(get(u.id)), C.unitEdge, 1.25);
    if (small) return;
    const one = (id, t, c, k, up) => { const i = get(id); if (i && st >= stepOf(i) && mine(this.P.unitOf(i))) this.label(t, at(i, k), c, up); };
    const T = I.find(i => i.id.startsWith('D-') && i.shapes[0].m === 'flex' && mine(i.unit)); if (T && st >= 2) this.label('תעלות אספקה', at(T), C.supplyEdge, 0.7); one('J-4', "ג'טים לסלון", C.supplyEdge, 0, 0.5); one('KD-6', 'מפזר מטבח', C.supplyEdge, 0, 0.9); one('SH-AC', 'פיר לגג', C.gas, 0, 1.6);
    const d = I.find(i => i.layer === 'hvacDrains' && mine(this.P.unitOf(i))); if (d && st >= 5) { const r = d.shapes.find(s => s.t === 'ring'); this.label('ניקוז', this.L(r.c), C.drain, this.K.wallCut_m + 0.5); }
    if (this.unit) { one('G-' + this.unit, 'אוויר חוזר ושירות', C.back, 0, 0.35); one('P-' + this.unit + '-1', 'צנרת גז', C.gas, 0, 0.5); }
  }
  frame() {
    const u = this.app.data.hvac.units.find(q => q.id === this.unit), K = this.K, V = this.app.data.hvac, c = new THREE.Vector3(); let R;
    if (this.inside && u && this.fl !== 'roof') { const s = V.items.find(i => i.id === u.id).shapes[0], t = this.L(s.c), n = u.eq === 'big' ? K.back_m * 1.7 : K.back_m, p = t.clone().add(new THREE.Vector3(u.blow[0], 0, -u.blow[1]).normalize().multiplyScalar(n)); p.y = this.base - this.app.data.origin.H0 + K.eye_m; this.cam.fov = this.cam.aspect < 1 ? 88 : 62; this.cam.position.copy(p); this.ctl.target.copy(t); }
    else { const b = new THREE.Box3(); if (u || (this.unit && this.fl !== 'unit')) this.pick.forEach(e => b.expandByObject(e)); if (b.isEmpty()) { this.g.updateMatrixWorld(true); this.house.forEach(e => b.expandByObject(e)); } b.getCenter(c); R = b.getSize(new THREE.Vector3()).length() / 2; const f = V.frame, right = new THREE.Vector3(f.v[0], 0, -f.v[1]), out = new THREE.Vector3(-f.u[0], 0, f.u[1]), a = Math.min(1, this.cam.aspect); this.cam.fov = 38; this.cam.position.copy(c).add(right.multiplyScalar(K.view[0]).add(out.multiplyScalar(K.view[2])).add(new THREE.Vector3(0, K.view[1], 0)).normalize().multiplyScalar(R * K.fit / a)); this.ctl.target.copy(c); }
    this.sun.position.copy(this.ctl.target).add(new THREE.Vector3(8, 22, 10)); this.sun.target.position.copy(this.ctl.target); this.cam.updateProjectionMatrix(); this.ctl.update();
  }
  size() { const w = this.wrap.clientWidth, h = this.wrap.clientHeight; if (!w || !h) return; const first = !this.w; this.w = w; this.r.setSize(w, h, false); this.l.setSize(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); if (first && this.g) this.frame(); this.render(); }
  render() { if (this.q) return; this.q = requestAnimationFrame(() => { this.q = 0; if (this.wrap.hidden || !this.g) return; this.r.render(this.scene, this.cam); this.l.render(this.scene, this.cam); }); }
  tapAt(c) { let a; c.addEventListener('pointerdown', e => { a = [e.clientX, e.clientY]; }); c.addEventListener('click', (e) => { if (!a || Math.hypot(e.clientX - a[0], e.clientY - a[1]) > 6) return; const b = c.getBoundingClientRect(), r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), this.cam); const q = r.intersectObjects(this.pick)[0]?.object.userData.unit; if (q) { this.P.unit = this.P.unit === q ? null : q; this.P.draw(); } }); }
  card() {
    const { h, P } = this, go = (n) => () => { this.step = Math.max(0, Math.min(7, n)); P.draw(); }, s = STEPS[this.step], U = this.app.data.hvac.units.filter(u => u.floor === this.fl), S = P.calc.spaces.filter(q => !q.unit);
    const pick = h('select', { class: 'lp-pick', 'aria-label': 'בחירת מזגן', onchange: (e) => { P.unit = e.target.value || null; if (!P.unit) this.inside = false; P.draw(); } }, h('option', { value: '' }, 'כל הקומה'), ...(this.fl === 'roof' ? this.app.data.hvac.units : this.fl === 'unit' ? S : U).map(u => h('option', { value: u.id }, u.name))); pick.value = P.unit || ''; if (pick.selectedIndex < 0) pick.value = '';
    if (this.fl === 'roof' || this.fl === 'unit') return [pick, h('small', {}, this.fl === 'roof' ? 'המדחסים על הגג, והצנרת מהפיר לכל אחד.' : 'גובה 2.20 מ\', לכן מזגנים עיליים. מיקום המדחסים עוד פתוח.')];
    return [h('div', { class: 'lp-nav' }, h('button', { title: 'השלב הקודם', 'data-st': 'prev', onclick: go(this.step - 1) }, '›'), h('b', { class: 'hv-st' }, `${this.step + 1} מתוך 8: ${s[1]}`), h('button', { title: 'השלב הבא', 'data-st': 'next', onclick: go(this.step + 1) }, '‹')), h('small', {}, s[2]),
      h('div', { class: 'btns' }, pick, h('button', { class: 'lp-fl' + (this.inside ? ' on' : ''), 'data-inside': 1, onclick: () => { this.inside = !this.inside; if (!P.unit || !U.some(u => u.id === P.unit)) P.unit = U[0]?.id; this.key = null; P.draw(); } }, this.inside ? 'מבט מלמעלה' : 'מבט מבפנים'))];
  }
  show(on) { this.wrap.hidden = !on; if (on) { this.size(); this.render(); } }
  stop() { this.ro.disconnect(); this.ctl.dispose(); cancelAnimationFrame(this.q); this.g?.traverse(o => o.geometry?.dispose()); Object.values(this.mats).forEach(m => m.dispose()); this.r.dispose(); this.wrap.remove(); }
}
