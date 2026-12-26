import * as THREE from 'three';
import { indoor } from '../core/materials.js';

// The wood-look aluminium slats of the front – data/architecture/facade.json (tools/facade/pack_facade.py), from the 3D Builds design ("חזית הבית עם חיפוי דמוי עץ").
// Avihai 25.12.2026: "תכניס את החיפוי, זהו, סגרנו אותו". One shape is drawn once and repeated (instances). No dimensions here.
const bytes = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
function drawer({ coords, display, materials }, K) {
  const D = display.facade, mats = new Map(), geos = new Map();
  const mat = (s) => {
    const k = s.look + s.color + (s.role || ''); if (mats.has(k)) return mats.get(k); let m;
    if (s.look === 'stone') { m = materials.get(D.stone).clone(); m.name = D.stone; }
    else if (s.look === 'wood') { m = materials.get(D.wood).clone(); m.name = D.wood; materials.paint(m, s.color); m.roughness = D.look.wood.roughness; }
    else m = new THREE.MeshStandardMaterial({ color: s.color, ...D.look[s.look] });
    m = indoor(m, K.slab ? D.lightIn : D.light); if (s.role) m.userData.role = s.role; mats.set(k, m); return m;   // role: a part the colour fan can repaint (js/geometry/fan.js)
  };
  const geo = (i, wood) => {
    const k = i + (wood ? 'w' : ''); if (geos.has(k)) return geos.get(k);
    const s = K.shapes[i], g = new THREE.BufferGeometry(), P = Float32Array.from(new Uint16Array(bytes(s.pos)), (v, j) => (v + s.at[j % 3]) * K.unit_m), N = Float32Array.from(new Int8Array(bytes(s.nrm)), v => v / 127);
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(s.idx)), 1));
    if (wood) { const L = s.size.indexOf(Math.max(...s.size)), uv = new Float32Array(P.length / 3 * 2); for (let j = 0; j < uv.length / 2; j++) { const o = [0, 1, 2].filter(a => a !== L), q = P.subarray(j * 3); uv.set([q[o[0]] + q[o[1]], q[L]], j * 2); } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }   // the grain of the texture is along v: it runs along the slat
    geos.set(k, g); return g;
  };
  let patch; const soft = () => {
    if (patch) return patch; const c = document.createElement('canvas'); c.width = 128; c.height = 1; const x = c.getContext('2d'), G = D.glow;
    for (let i = 0; i < 128; i++) { x.fillStyle = `rgba(255,255,255,${(1 - i / 127) ** G.falloff})`; x.fillRect(i, 0, 1, 1); }
    return patch = new THREE.MeshBasicMaterial({ color: G.color, map: new THREE.CanvasTexture(c), transparent: true, opacity: G.opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, userData: { role: 'light' } });
  };
  const dir = ([E, N]) => new THREE.Vector3(E, 0, -N).normalize();
  return (q, at) => {   // one group, on its place: { originITM, z0Rel, xDir, yDir }
    const g = new THREE.Group(), M = new THREE.Matrix4(), place = new THREE.Matrix4().makeBasis(dir(at.xDir), dir(at.yDir), new THREE.Vector3(0, 1, 0)).setPosition(coords.toLocal(...at.originITM, coords.H0 + (at.z0Rel || 0)));
    for (const s of q.sets) {
      if (s.look === 'stone') {   // slabs: the picture is one slab, laid over the wall (K.slab), so the veins run on across the joints and around the corner
        for (const p of s.places) {
          const o = geo(s.shape).clone(), P = o.attributes.position, uv = new Float32Array(P.count * 2), v = new THREE.Vector3(), [x0, z0] = K.slab.origin_mm, [w, h] = K.slab.size_mm;
          M.set(p[0], p[3], p[6], p[9] / 1000, p[1], p[4], p[7], p[10] / 1000, p[2], p[5], p[8], p[11] / 1000, 0, 0, 0, 1);
          for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(M).multiplyScalar(1000); uv.set([(v.x - x0 + v.y - K.slab.front_mm) / w, (v.z - z0) / h], i * 2); }
          o.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); o.applyMatrix4(M.premultiply(place)); const e = new THREE.Mesh(o, mat(s)); e.castShadow = e.receiveShadow = true; g.add(e);
        }
        continue;
      }
      const im = new THREE.InstancedMesh(geo(s.shape, s.look === 'wood' || (s.role && s.role !== 'light')), mat(s), s.places.length);
      s.places.forEach((p, i) => { M.set(p[0], p[3], p[6], p[9] / 1000, p[1], p[4], p[7], p[10] / 1000, p[2], p[5], p[8], p[11] / 1000, 0, 0, 0, 1); im.setMatrixAt(i, M.premultiply(place)); });
      im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.castShadow = im.receiveShadow = !im.material.transparent; g.add(im);
    }
    for (const s of K.glow?.group === q.id ? K.glow.strips : []) {   // the light of a LED strip on the wall or the floor beside it: a soft patch, not a lamp
      const o = new THREE.BufferGeometry(), a = s.from, c = (i, j) => a.map((v, k) => (v + s.fade[k] * i + s.along[k] * j) / 1000);
      o.setAttribute('position', new THREE.Float32BufferAttribute([...c(0, 0), ...c(1, 0), ...c(1, 1), ...c(0, 1)], 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); o.setIndex([0, 1, 2, 0, 2, 3]); o.applyMatrix4(place);
      const e = new THREE.Mesh(o, soft()); e.raycast = () => {}; Object.assign(e.userData, { annotation: true, noAO: true, keep: true }); g.add(e);
    }
    return g;
  };
}
const size = ([l, d, h]) => [['אורך', l.toFixed(2)], ['עומק', d.toFixed(2)], ['גובה', h.toFixed(2)]];
const check = (K, id) => K.findings.filter(f => (!f.only || [].concat(f.only).some(o => id.startsWith(o))) && f.not !== id).map((f, i) => [i ? '' : 'לבדוק', f.text]);

export function buildFacade(ctx) {
  const { data, registry, scene } = ctx, K = data.facade; if (!K) return; const draw = drawer(ctx, K);
  for (const q of K.groups) {
    const g = draw(q, K); scene.add(g);
    registry.add(g, { floor: q.floor, system: 'finishes', stage: 'finishes', step: 'cladding', layer: 'claddingAluminium' }, { status: K.status, id: q.id, name: `חיפוי דמוי עץ: ${q.name}`, kind: 'facade', source: K.source,
      size: size(q.size_m), rows: [['סרגלים', `${q.slats}, אנכיים, 40/10 מ"מ, רווח 5 ס"מ`], ['גוון', 'אלון כהה'], ...check(K, q.id)],
      note: 'עיצוב מ-3D Builds, לא תוכנית ולא לייצור. הברגים, הקליפסים והעוגנים נמצאים בעיצוב.' });
  }
}
// the sheet of the pool cover: a click pulls it over the water or rolls it back. Lengths: motion in data/architecture/pool-cover.json
function cover({ viewer, coords }, K, items) {
  const m = K.motion, at = K.places.pool, X = new THREE.Vector3(at.xDir[0], 0, -at.xDir[1]).normalize(), base = new THREE.Matrix4().makeBasis(X, new THREE.Vector3(at.yDir[0], 0, -at.yDir[1]).normalize(), new THREE.Vector3(0, 1, 0)).setPosition(coords.toLocal(...at.originITM, 0));
  const back = base.clone().invert(), A = new THREE.Matrix4(), s = { t: 0, target: 0 }, set = () => {
    const k = s.t * s.t * (3 - 2 * s.t), r = m.open_mm + (m.closed_mm - m.open_mm) * k, f = r / m.drawn_mm, sheet = items[m.sheet].object, bar = items[m.bar].object;
    for (const [o, M] of [[sheet, A.clone().makeScale(f, 1, 1).setPosition(m.from_mm / 1000 * (1 - f), 0, 0)], [bar, A.clone().makeTranslation((m.drawn_mm - r) / 1000, 0, 0)]]) { o.matrixAutoUpdate = false; o.matrix.copy(base).multiply(M).multiply(back); o.matrixWorldNeedsUpdate = true; }
  };
  s.toggle = () => { s.target = s.target ? 0 : 1; viewer.invalidate(); return s.target; }; set();
  viewer.updaters.push((dt) => { if (s.t === s.target) return false; const d = dt / m.seconds; s.t = s.target > s.t ? Math.min(s.target, s.t + d) : Math.max(s.target, s.t - d); set(); return true; });
  for (const id of [m.sheet, m.bar]) Object.assign(items[id].meta, { onClick: s.toggle, toggleState: () => s.target, toggleSettled: () => s.t === s.target });
}
// gates that open with a click: 'hinge' turns the leaf on its axis, 'roll' draws the curtain up into its box. Axes and lengths: moves in data/architecture/carport.json
function move({ viewer, coords }, K, m, items) {
  const at = K.places[K.groups.find(g => g.id === m.items[0]).place], base = new THREE.Matrix4().makeBasis(new THREE.Vector3(at.xDir[0], 0, -at.xDir[1]).normalize(), new THREE.Vector3(at.yDir[0], 0, -at.yDir[1]).normalize(), new THREE.Vector3(0, 1, 0)).setPosition(coords.toLocal(...at.originITM, coords.H0 + at.z0Rel));
  const back = base.clone().invert(), M = new THREE.Matrix4(), s = { t: 0, target: 0 }, set = () => {
    const k = s.t * s.t * (3 - 2 * s.t);
    if (m.kind === 'hinge') { const [x, y] = m.at_mm.map(v => v / 1000); M.makeRotationZ(m.deg * k * Math.PI / 180).setPosition(x, y, 0).multiply(new THREE.Matrix4().makeTranslation(-x, -y, 0)); }
    else { const f = 1 - k * (1 - m.left_mm / m.full_mm); M.makeScale(1, 1, f).setPosition(0, 0, m.top_mm / 1000 * (1 - f)); }
    for (const id of m.items) { const o = items[id].object; o.matrixAutoUpdate = false; o.matrix.copy(base).multiply(M).multiply(back); o.matrixWorldNeedsUpdate = true; }
  };
  s.toggle = () => { s.target = s.target ? 0 : 1; viewer.invalidate(); return s.target; };
  viewer.updaters.push((dt) => { if (s.t === s.target) return false; const d = dt / m.seconds; s.t = s.target > s.t ? Math.min(s.target, s.t + d) : Math.max(s.target, s.t - d); set(); return true; });
  for (const id of m.items) Object.assign(items[id].meta, { onClick: s.toggle, toggleState: () => s.target, toggleSettled: () => s.t === s.target });
}
// the other designs of 3D Builds that stand in the house: pool pergola, TV wall, pool cover, gratings, furniture, closets, carport (data/architecture/*.json, tools/design/pack_design.py)
export function buildDesigns(ctx) {
  const { data, registry, scene, coords } = ctx;
  for (const K of [data.poolPergola, data.tvWall, data.poolCover, data.yardGratings, data.roomFurniture, data.roomClosets, data.carport]) {
    if (!K) continue; const draw = drawer(ctx, K), items = {};
    for (const q of K.groups) {
      const g = draw(q, K.places[q.place]); scene.add(g);
      items[q.id] = registry.add(g, { floor: q.floor, system: K.system, stage: K.stage, layer: K.layer, ...(K.step ? { step: K.step } : {}) }, { status: K.status, id: q.id, name: q.name, kind: K.kind, frameBox: true, source: K.source, size: size(q.size_m),
        rows: [...q.rows, ['תחתית', coords.fmtRel(q.bottomRel)], ...check(K, q.id)], note: K.note });
    }
    if (K.motion) cover(ctx, K, items);
    for (const m of K.moves || []) move(ctx, K, m, items);
  }
}
