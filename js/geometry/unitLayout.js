import * as THREE from 'three';
import { fixtureKit } from './fixtures.js';

// The two housing units inside: doors, kitchens, sanitary ware and furniture – data/architecture/unit-layout.json (tools/build_unit_layout.py), from the
// owner's sketch, and the partitions: gypsum boards on studs (Avihai 25.12.2026). The toilets, basins and showers are the bodies of 3D Builds. The rest: plain volumes: they show what stands where. No dimensions here.
export function buildUnitLayout({ data, coords, registry, scene, display, materials }) {
  const L = data.unitLayout; if (!L) return;
  const D = display.unitLayout, mats = {}, mat = (k) => (mats[k] ||= new THREE.MeshStandardMaterial({ color: D.colors[k] || D.colors.other, roughness: 0.75 })), edge = new THREE.LineBasicMaterial({ color: D.edge });
  const solid = (ring, z0, z1, m) => {
    const pts = ring.map(([E, N]) => { const [x, z] = coords.xz(E, N); return new THREE.Vector2(x, -z); }); if (THREE.ShapeUtils.area(pts) < 0) pts.reverse();
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: z1 - z0, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, z0, 0);
    const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; o.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 30), edge)); return o;
  };
  const put = (o, stage, layer, meta) => { scene.add(o); registry.add(o, { floor: 'unit', system: 'finishes', stage: 'finishes', step: stage, layer }, { status: L.status, source: L.source, ...meta }); };
  const kit = data.fixtureBodies && fixtureKit({ data, coords, display, materials }), PAN = display.fixtures.pan, IN = display.fixtures.inWall, steel = new THREE.MeshStandardMaterial({ color: D.steel, roughness: 0.4, metalness: 0.7 });
  const bmat = { steel, board: new THREE.MeshStandardMaterial({ color: D.board, roughness: 0.95 }), wet: new THREE.MeshStandardMaterial({ color: D.boardWet, roughness: 0.95 }) }, unit = new THREE.BoxGeometry(1, 1, 1), joint = new THREE.LineBasicMaterial({ color: D.boardEdge });
  // boxes along an axis: [kind, s0, s1, z0, z1, t0, t1], t to the left of the axis
  const boxes = (list, [E0, N0], [ux, uy], z = 0) => { const g = new THREE.Group(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(uy, ux));
    for (const [k, s0, s1, z0, z1, t0, t1] of list) { const s = (s0 + s1) / 2, t = (t0 + t1) / 2, [x, zz] = coords.xz(E0 + ux * s - uy * t, N0 + uy * s + ux * t), m = new THREE.Mesh(unit, bmat[k]); m.position.set(x, z + (z0 + z1) / 2, zz); m.quaternion.copy(q); m.scale.set(s1 - s0, z1 - z0, t1 - t0); m.castShadow = m.receiveShadow = true;
      if (k !== 'steel') m.add(new THREE.LineSegments(new THREE.EdgesGeometry(unit), joint)); g.add(m); } return g; };
  const G = L.gypsum, mm = (v) => `${+(v * 1000).toFixed(1)}`, cm = (v) => `${+(v * 100).toFixed(1)} ס"מ`;
  for (const w of L.walls) {
    const [a, b] = w.axisITM, u = [(b[0] - a[0]) / w.length_m, (b[1] - a[1]) / w.length_m], two = w.thickness_m > 0.15;
    const rows = [['עובי', cm(w.thickness_m)], ['אורך × גובה', `${w.length_m.toFixed(2)} × ${(w.topRel - w.bottomRel).toFixed(2)} מ'`], ['ניצבים', `פרופיל ${mm(G.stud_m)} כל ${cm(G.spacing_m)}${two ? ', שתי שורות' : ''}`], ['לוחות', `${two ? 'שני לוחות' : 'לוח'} ${mm(G.board_m)} מ"מ מכל צד, ירוק בצד חדר הרחצה`]];
    for (const [layer, keep, what] of [['unitPartitions', k => k !== 'steel', 'לוחות גבס'], ['unitStuds', k => k === 'steel', 'ניצבים ומסילות']])
      put(boxes(w.gypsum.filter(x => keep(x[0])), a, u), 'finishes', layer, { id: layer === 'unitStuds' ? `${w.id}-S` : w.id, name: `מחיצת גבס, ${what}: ${w.name}`, rows, note: L.gypsumNote });
  }
  const real = (t, b, ring, meta) => {   // a toilet, a basin or a shower
    const B = { ...b, group: { wc: 'wc', basin: b.width_m > D.vanityFrom_m ? 'vanity_vessel' : 'small_vessel', shower: 'shower_corner' }[t.kind], low: D.low };
    if (B.group === 'vanity_vessel') B.fit = { x: [-b.width_m / 2, b.width_m / 2], depth_m: display.fixtures.vanityFit.depth_m };
    const g = kit.setOf(B, id => t.kind === 'wc' ? PAN.includes(id) : !IN.includes(id)); if (t.kind === 'shower') { g.updateMatrixWorld(true); g.attach(solid(ring, t.bottomRel, t.topRel - D.showerDrop_m, mat('shower'))); }   // the ring is on the site already: attach keeps it there
    put(g, 'finishes', 'unitFixtures', meta); if (t.kind !== 'wc') return;
    const X = L.wcBox, h = X.width_m / 2, d = X.depth_m, bd = G.board_m, [ax, ay] = b.alongDir, [ix, iy] = b.intoDir, sg = Math.sign(-ay * ix + ax * iy), T = (p, q) => sg > 0 ? [p, q] : [-q, -p];   // the box in front of the concrete wall, and the frame in it
    put(boxes([['wet', -h, h, 0, X.height_m, ...T(0, bd)], ['wet', -h, -h + bd, 0, X.height_m, ...T(bd, d)], ['wet', h - bd, h, 0, X.height_m, ...T(bd, d)], ['wet', -h, h, X.height_m - bd, X.height_m, ...T(bd, d)]], b.originITM, b.alongDir, b.finishRel), 'finishes', 'unitPartitions', { ...meta, id: `${meta.id}-BOX`, name: `ארגז גבס למתקן האסלה: יחידה ${t.unit}`, note: L.wcBoxNote });
    put(kit.setOf({ ...B, originITM: [b.originITM[0] + ix * bd, b.originITM[1] + iy * bd] }, id => !PAN.includes(id)), 'finishes', 'unitStuds', { ...meta, id: `${meta.id}-FR`, name: `מתקן אסלה סמויה: יחידה ${t.unit}`, note: L.wcBoxNote });
  };
  for (const t of L.items) {
    const w = t.withChange, meta = (note, variant) => ({ id: t.id, name: `יחידה ${t.unit}: ${t.name}`, note: ['המיקום לפי סקיצת החלוקה. הגובה להמחשה.', note].filter(Boolean).join(' '), ...(variant ? { variant } : {}) });
    if (t.body && kit) {
      const note = 'הגוף מ-3D Builds, כמו בבית. הצנרת והתעלה לא מתוכננות עדיין.', one = (b, r, m) => real(t, b, r, { ...m, rows: [['איפה', 'לפי סקיצת החלוקה'], ['סטטוס', '⚠ לא מאומת']], note: [m.note, note].join(' ') });
      one(t.body, t.ringITM, meta(t.note, w && { change: w.change, show: 'original' })); if (w) one(w.body, w.ringITM, { ...meta(null, { change: w.change, show: 'changed' }), id: `${t.id}·${w.change}`, note: `${w.change}: ${w.note}` }); continue;
    }
    put(solid(t.ringITM, t.bottomRel, t.topRel, mat(t.kind)), 'finishes', 'unitFurniture', meta(t.note, w && { change: w.change, show: 'original' }));
    if (w) put(solid(w.ringITM, t.bottomRel, t.topRel, mat(t.kind)), 'finishes', 'unitFurniture', { ...meta(null, { change: w.change, show: 'changed' }), id: `${t.id}·${w.change}`, note: `${w.change}: ${w.note}` });   // its place while the owner change is on
  }
  for (const d of L.doors) {   // the leaf stands open, as in the sketch
    const [a, b] = [d.hingeITM, d.leafEndITM], n = Math.hypot(b[0] - a[0], b[1] - a[1]), h = d.leaf_m / 2 / n, x = -(b[1] - a[1]) * h, y = (b[0] - a[0]) * h;
    put(solid([[a[0] + x, a[1] + y], [b[0] + x, b[1] + y], [b[0] - x, b[1] - y], [a[0] - x, a[1] - y]], d.sillRel, d.headRel, mat('door')), 'finishes', 'unitFurniture', { id: d.id, name: d.name, rows: [['רוחב הפתח', `${Math.round(d.width_m * 100)} ס"מ`]], note: 'לפי סקיצת החלוקה. הגובה: כמו דלת הכניסה.' });
  }
}
