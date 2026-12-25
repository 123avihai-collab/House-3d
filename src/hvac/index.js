import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { HvacPlan } from '../../js/ui/hvacPlan.js';
import { indoor } from '../../js/core/materials.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// the geometry of every kind of part, also used by the coloured view of the plan (js/ui/hvacScene.js)
export function hvacShapes(L, qv, D, pitch = () => D.ribPitch_m) {
  const UP = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), one = new THREE.Vector3(1, 1, 1);
  const put = (geo, pos, q) => geo.applyMatrix4(new THREE.Matrix4().compose(pos, q, one));
  const make = {
    box: (s) => [put(new THREE.BoxGeometry(...s.s), L(s.c), qv)],
    tube(s) {
      const o = [], r = s.d / 2, P = s.pts.map(L);
      for (let i = 0; i + 1 < P.length; i++) {
        const d = P[i + 1].clone().sub(P[i]), n = d.length(); if (n < 1e-4) continue;
        const g = new THREE.CylinderGeometry(r, r, n, D.segments), uv = g.attributes.uv; for (let j = 0; j < uv.count; j++) uv.setY(j, uv.getY(j) * n / pitch(s));
        o.push(put(g, P[i].clone().addScaledVector(d, 0.5), new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()))); if (i) o.push(new THREE.SphereGeometry(r, D.segments, 8).translate(...P[i].toArray()));
      } return o;
    },
    // a round jet: a bell that narrows to its throat
    nozzle(s) { const d = new THREE.Vector3(s.dir[0], 0, -s.dir[1]).normalize(), R = s.D / 2, r = s.d / 2, n = s.D * D.jetLength, g = new THREE.LatheGeometry([[R * 1.25, 0], [R * 1.25, n * 0.08], [R, n * 0.12], [r, n * 0.8], [r, n], [r * 0.9, n], [r * 0.9, n * 0.1]].map(p => new THREE.Vector2(...p)), D.segments * 2); return [put(g, L(s.c), new THREE.Quaternion().setFromUnitVectors(UP, d))]; },
    // where a drain ends (a ring on the floor around the trap) and which way the water runs (a cone on the pipe)
    ring: (s) => [new THREE.TorusGeometry(D.ring_m[0], D.ring_m[1], 10, 40).rotateX(Math.PI / 2).translate(...L(s.c).toArray())],
    arrow(s) { const a = L(s.a), b = L(s.b), d = b.clone().sub(a).normalize(); return [put(new THREE.ConeGeometry(D.arrow_m[0], D.arrow_m[1], 14), a.lerp(b, 0.5), new THREE.Quaternion().setFromUnitVectors(UP, d))]; },
    fan(s) {
      const d = new THREE.Vector3(s.dir[0], 0, -s.dir[1]).normalize(), q = new THREE.Quaternion().setFromUnitVectors(Z, d), r = s.d / 2, o = [1, 0.75, 0.5, 0.25].map(k => new THREE.TorusGeometry(r * k, r * 0.02, 6, 36));
      for (let i = 0; i < D.fanBlades; i++) o.push(new THREE.BoxGeometry(r * 2, r * 0.05, r * 0.03).rotateZ(i * Math.PI / D.fanBlades)); return o.map(g => put(g, L(s.c), q));
    },
  };
  return make;
}

// Air conditioning – a proposal (Avihai 24.12.2026): a concealed unit in every room, a strong one for the central space, ducts, jets, diffusers,
// return grilles that open for service, hangers, refrigerant lines, drains, condensers on the roof.
// Data: data/hvac/hvac.json (tools/hvac/propose_hvac.py), display constants: data/hvac/display.json. No dimensions here.
export function buildHvac(ctx) {
  const { data, coords, registry, scene } = ctx, V = data.hvac, D = data.hvacDisplay; if (!V || !D) return null;
  const L = (p) => coords.toLocal(p[0], p[1], p[2]);
  const ax = new THREE.Vector3(V.frame.v[0], 0, -V.frame.v[1]).normalize(), qv = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), ax);
  const cv = document.createElement('canvas'); cv.width = 4; cv.height = 16; const cx = cv.getContext('2d'), gr = cx.createLinearGradient(0, 0, 0, 16); gr.addColorStop(0, '#fff'); gr.addColorStop(0.5, '#fff'); gr.addColorStop(0.8, '#777'); gr.addColorStop(1, '#fff'); cx.fillStyle = gr; cx.fillRect(0, 0, 4, 16);
  const ribs = new THREE.CanvasTexture(cv); ribs.wrapS = ribs.wrapT = THREE.RepeatWrapping; ribs.colorSpace = THREE.SRGBColorSpace;
  const mats = {}, mat = (m) => mats[m] ||= (() => { const { ribs: r, opacity, ribPitch_m, bump, ...c } = D.materials[m]; return new THREE.MeshStandardMaterial({ ...c, map: r && !bump ? ribs : null, ...(bump ? { bumpMap: ribs, bumpScale: bump, map: ribs } : {}), emissive: new THREE.Color(D.tint), emissiveIntensity: D.glow, side: r ? THREE.DoubleSide : THREE.FrontSide, ...(opacity ? { transparent: true, opacity, depthWrite: false } : {}) }); })();
  const make = hvacShapes(L, qv, D, (s) => D.materials[s.m].ribPitch_m || D.ribPitch_m);
  // the bodies made in 3D Builds (data/hvac/bodies.json): one geometry for every colour of a group, shared by the units; a left-handed place is a mirror image
  const W = data.hvacBodies, bytes = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer, made = new Map(), bodyMats = new Map();
  const bodyGeo = (g, turn) => { const k = g + turn; if (!made.has(k)) { const by = new Map();
    for (const p of W.parts) if (p.group === g) { const o = new THREE.BufferGeometry(), t = turn.includes(p.id), P = Float32Array.from(new Int16Array(bytes(p.pos)), (v, i) => (t && i % 3 === 0 ? -v : v) * W.unit_m), N = Float32Array.from(new Int8Array(bytes(p.nrm)), (v, i) => (t && i % 3 === 0 ? -v : v) / 127), I = new Uint16Array(bytes(p.idx)); if (t) for (let i = 0; i < I.length; i += 3) [I[i], I[i + 1]] = [I[i + 1], I[i]];
      o.setAttribute('position', new THREE.BufferAttribute(P, 3)); o.setAttribute('normal', new THREE.BufferAttribute(N, 3)); o.setIndex(new THREE.BufferAttribute(I, 1)); const c = p.color + (p.metal ? 'm' : ''); by.set(c, [...(by.get(c) || []), o]); }
    made.set(k, [...by].map(([c, L]) => [c, mergeGeometries(L)])); } return made.get(k); };
  const bodyMat = (c) => { if (!bodyMats.has(c)) bodyMats.set(c, indoor(new THREE.MeshStandardMaterial({ color: c.slice(0, 7), ...(c[7] ? D.body.metal : D.body.plain) }), D.body.light)); return bodyMats.get(c); };
  const body = (b) => { const o = new THREE.Group(), x = new THREE.Vector3(b.x[0], 0, -b.x[1]).normalize().multiplyScalar(b.fit[0]), y = new THREE.Vector3(b.y[0], 0, -b.y[1]).normalize().multiplyScalar(b.fit[1]);
    for (const [c, geo] of bodyGeo(b.g, b.turn || [])) { const m = new THREE.Mesh(geo, bodyMat(c)); m.castShadow = m.receiveShadow = true; m.userData.keep = true; o.add(m); }
    o.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3(0, 1, 0)).setPosition(L(b.at))); return o; };
  const items = [], nameOf = Object.fromEntries(V.units.map(u => [u.id, u]));
  for (const it of V.items) {
    const g = new THREE.Group(), by = new Map(); for (const s of it.shapes) if (!(s.b && W)) by.set(s.k || s.m, [...(by.get(s.k || s.m) || []), ...make[s.t](s).map(x => x.index ? x.toNonIndexed() : x)]);
    for (const [m, geos] of by) { const me = new THREE.Mesh(mergeGeometries(geos), mat(m)); me.castShadow = me.receiveShadow = true; me.userData.keep = true; g.add(me); }
    if (W) for (const b of it.bodies || []) g.add(body(b));
    if (nameOf[it.id]) { const d = document.createElement('div'); d.className = 'lbl el'; d.textContent = `${it.id} ${nameOf[it.id].name}`; const o = new CSS2DObject(d), c = L(it.shapes[0].c); o.position.set(c.x, c.y - D.labelOffset_m, c.z); o.userData.annotation = true; g.add(o); }
    scene.add(g);
    items.push(registry.add(g, { floor: it.floor, system: 'hvac', stage: 'finishes', layer: it.layer, step: 'electricalRough' }, { id: it.id, name: it.name, kind: 'hvac', status: 'provisional', source: V.source,
      rows: [['מעמד', D.statusLabel], ...it.rows, ...(it.warn ? [['⚠ לאישור', it.warn]] : [])], note: 'לא מופיע בתוכניות. הצעה בלבד' }));
  }
  return { items, data: V };
}

export function openHvacPlan(app, h, mode = 'plan', floor = 'ground') { const P = app.hvacPlan ||= new HvacPlan(app, h); P.mode = mode; P.open(floor); return P; }

// "מיזוג": which place is best for the big unit, why, and a way to every unit
export function hvacPanel(app, h) {
  const V = app.data.hvac; if (!V) return h('p', {}, 'אין נתוני מיזוג');
  const look = (id) => { const i = app.registry.items.find(x => x.meta.id === id); if (i) app.tools.search.show(i); }, P = V.load, end = (q) => q.lowest_m <= 0.3 ? 'מגיע לרצפה' : `יורד עד ${q.lowest_m} מ'`;
  // a unit is seen from inside its room, looking up – there is no gypsum yet
  const K = app.data.hvacDisplay.view, room = (u) => { const f = app.store.get().floors, l = app.store.get().layers, on = Object.fromEntries(Object.keys(l).filter(k => k.startsWith('hvac')).map(k => [k, true]));
    app.store.set({ layers: { ...l, ...on }, floors: { ...f, [u.floor]: { ...f[u.floor], visible: true } } }); app.ui.flyCentred(app.coords.toLocal(...u.at), new THREE.Vector3(u.blow[0], -(u.eq === 'big' ? K.bigDown : K.down), -u.blow[1]).normalize(), u.eq === 'big' ? K.bigDist_m : K.dist_m); app.viewer.invalidate(); };
  const btn = (t, id) => h('button', { class: 'small', 'data-hvac': id, onclick: () => look(id) }, t);
  return h('div', { class: 'hvac' },
    h('p', { class: 'muted' }, 'הצעה, לאישור יועץ מיזוג. לא מופיע בתוכניות.'),
    h('div', { class: 'btns' }, ...[['plan', 'תוכנית מיזוג'], ['calc', 'חישוב לכל חלל'], ['ideas', 'רעיונות להסתרה'], ['three', 'תלת ממד']].map(([m, t], i) => h('button', { class: i ? 'small' : '', 'data-hvplan': m, onclick: () => openHvacPlan(app, h, m) }, t))),
    h('button', { class: 'small', 'data-act': 'edit-system', onclick: () => app.ui.systems.open('hvac') }, 'עריכת היחידות ב-3D Builds'),
    h('h4', {}, 'החלל המרכזי'), h('p', {}, `${Math.round(P.area_m2 + P.gallery_m2)} מ"ר כולל המסדרון למעלה, ${P.volume_m3} מ"ק. ${P.why}.`),
    h('h4', {}, 'איפה לשים אותו'),
    ...V.options.map(o => h('div', { class: 'ctl-row' + (o.recommended ? ' lit day' : '') }, h('div', { class: 'hv-o' }, h('b', {}, (o.recommended ? '✓ מומלץ: ' : '') + o.name), h('small', {}, `קירור: ${end(o.cool)}. חימום: ${end(o.heat)}.`), h('small', { class: 'muted' }, `בעד: ${o.pros}. נגד: ${o.cons}.`)))),
    h('small', { class: 'muted' }, V.jetNote),
    h('h4', {}, 'היחידות'),
    ...V.units.map(u => h('div', { class: 'ctl-row' }, h('div', { class: 'hv-o' }, h('b', {}, `${u.id} ${u.name}`), h('small', { class: 'muted' }, `${V.equipment[u.eq].name}. צנרת ${u.pipe_m.toFixed(0)} מ'`)), h('span', { class: 'ctl-btn' }, h('button', { class: 'small', 'data-hvac': u.id, onclick: () => room(u) }, 'יחידה'), btn('מדחס', 'C-' + u.id)))),
    h('h4', {}, 'פיר וניקוזים'), h('div', { class: 'btns' }, btn('הפיר לגג', 'SH-AC'), ...V.items.filter(i => i.layer === 'hvacDrains').map(i => btn(i.name, i.id))),
    h('small', { class: 'muted' }, V.notIncluded + '.'));
}
