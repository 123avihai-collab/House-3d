import * as THREE from 'three';

// The two housing units inside: doors, kitchens, sanitary ware and furniture – data/architecture/unit-layout.json (tools/build_unit_layout.py), from the
// owner's sketch. The partitions are drawn by js/geometry/blocks.js. Plain volumes: they show what stands where. No dimensions here.
export function buildUnitLayout({ data, coords, registry, scene, display }) {
  const L = data.unitLayout; if (!L) return;
  const D = display.unitLayout, mats = {}, mat = (k) => (mats[k] ||= new THREE.MeshStandardMaterial({ color: D.colors[k] || D.colors.other, roughness: 0.75 })), edge = new THREE.LineBasicMaterial({ color: D.edge });
  const solid = (ring, z0, z1, m) => {
    const pts = ring.map(([E, N]) => { const [x, z] = coords.xz(E, N); return new THREE.Vector2(x, -z); }); if (THREE.ShapeUtils.area(pts) < 0) pts.reverse();
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: z1 - z0, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, z0, 0);
    const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; o.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 30), edge)); return o;
  };
  const put = (o, stage, layer, meta) => { scene.add(o); registry.add(o, { floor: 'unit', system: 'finishes', stage: 'finishes', step: stage, layer }, { status: L.status, source: L.source, ...meta }); };
  for (const t of L.items) {
    const w = t.withChange, meta = (note, variant) => ({ id: t.id, name: `יחידה ${t.unit}: ${t.name}`, note: ['המיקום לפי סקיצת החלוקה. הגובה להמחשה.', note].filter(Boolean).join(' '), ...(variant ? { variant } : {}) });
    put(solid(t.ringITM, t.bottomRel, t.topRel, mat(t.kind)), 'finishes', 'unitFurniture', meta(t.note, w && { change: w.change, show: 'original' }));
    if (w) put(solid(w.ringITM, t.bottomRel, t.topRel, mat(t.kind)), 'finishes', 'unitFurniture', { ...meta(null, { change: w.change, show: 'changed' }), id: `${t.id}·${w.change}`, note: `${w.change}: ${w.note}` });   // its place while the owner change is on
  }
  for (const d of L.doors) {   // the leaf stands open, as in the sketch
    const [a, b] = [d.hingeITM, d.leafEndITM], n = Math.hypot(b[0] - a[0], b[1] - a[1]), h = d.leaf_m / 2 / n, x = -(b[1] - a[1]) * h, y = (b[0] - a[0]) * h;
    put(solid([[a[0] + x, a[1] + y], [b[0] + x, b[1] + y], [b[0] - x, b[1] - y], [a[0] - x, a[1] - y]], d.sillRel, d.headRel, mat('door')), 'finishes', 'unitFurniture', { id: d.id, name: d.name, rows: [['רוחב הפתח', `${Math.round(d.width_m * 100)} ס"מ`]], note: 'לפי סקיצת החלוקה. הגובה: כמו דלת הכניסה.' });
  }
}
