import * as THREE from 'three';

// The sanitary fixtures at the architect's places – data/plumbing/fixtures.json (tools/plumbing/build_fixtures.py): the concealed toilet frame in its niche in
// the block wall (the toilets themselves are not shown yet, Avihai 25.12.2026), the showers as drawn on the plan and the basins. The niche is cut by
// js/geometry/blocks.js. The body of the frame: data/plumbing/wc-frame.json, made in 3D Builds. No dimensions here.
const bytes = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
export function buildFixtures({ data, coords, registry, scene, display, materials }) {
  const X = data.fixtures, W = data.wcFrame; if (!X || !W) return;
  const D = display.fixtures, P = X.product, cm = (m) => `${+(m * 100).toFixed(1)} ס"מ`, up = new THREE.Vector3(0, 1, 0);
  const parts = W.parts.map((p) => {
    const g = new THREE.BufferGeometry(), pos = new Int16Array(bytes(p.pos)), nrm = new Int8Array(bytes(p.nrm));
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(pos, v => v * W.unit_m), 3)); g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(nrm, v => v / 127), 3)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(p.idx)), 1));
    return [g, new THREE.MeshStandardMaterial({ color: p.color, roughness: p.metal ? 0.42 : 0.7, metalness: p.metal ? 0.55 : 0 })];
  });
  const put = (o, floor, layer, meta) => { scene.add(o); registry.add(o, { floor, system: 'plumbing', stage: 'finishes', step: 'electricalRough', layer }, { status: X.status, ...meta }); };
  const dir = ([E, N]) => new THREE.Vector3(E, 0, -N).normalize();
  for (const w of X.wc) {
    const g = new THREE.Group(); for (const [geo, mat] of parts) { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; g.add(m); }
    g.applyMatrix4(new THREE.Matrix4().makeBasis(dir(w.alongDir), dir(w.intoDir), up).setPosition(coords.toLocal(...w.faceITM, coords.H0 + w.finishRel))); g.updateMatrixWorld(true);
    const T = P.typical, C = X.clashes.filter(c => c.fixture === w.id);
    put(g, w.floor, 'wcFrames', { id: `FR-${w.id}`, name: `מתקן אסלה סמויה: ${w.label}`, kind: 'wcFrame', source: `${w.source} · ${P.name}`,
      rows: [['מתקן', P.name], ['רוחב × גובה × עומק', `${P.width_m * 100} × ${P.height_m * 100} × ${cm(P.depth_m)}`], ['קיר', `${w.wall}, מתחת לחלון ${w.window}`], ['נשאר מאחור', `${cm(w.behind_m)} בלוק`], ['עד אדן החלון', cm(w.underSill_m)],
        ['יציאה לביוב', `${cm(T.drainCentre_m)} מהריצוף (מקובל)`], ['ברגים לאסלה', `${cm(T.bolts_m)} מהריצוף, מרווח ${cm(T.boltSpacing_m)} (מקובל)`], ['צינור הדחה', `${cm(T.flushPipe_m)} מהריצוף (מקובל)`], ...C.map(c => ['התנגשות', `קורה ${c.beam}, ${cm(c.z[1] - c.z[0])} מהריצוף`])],
      note: `המיקום לפי האדריכל. ${P.typicalNote}. האסלה עוד לא מוצגת.` });
  }
  const shape = (ring, hole) => { const pts = (r) => r.map(([E, N]) => { const [x, z] = coords.xz(E, N); return new THREE.Vector2(x, -z); }), s = new THREE.Shape(pts(ring)); if (hole) s.holes.push(new THREE.Path(pts(hole))); return s; };
  const body = (s, z0, z1) => { const g = new THREE.ExtrudeGeometry(s, { depth: z1 - z0, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, z0, 0); return g; };
  const line = new THREE.LineBasicMaterial({ color: D.edge }), white = new THREE.MeshStandardMaterial({ color: D.basin, roughness: 0.25 }), water = new THREE.MeshStandardMaterial({ color: D.shower, roughness: 0.6, transparent: true, opacity: D.showerOpacity, depthWrite: false }), steel = new THREE.MeshStandardMaterial({ color: D.drain, roughness: 0.4, metalness: 0.5 });
  for (const s of X.showers) {
    const g = new THREE.Group(), geo = body(shape(s.ringITM), s.z[0], s.z[1] + D.lift_m), at = ([E, N]) => { const [x, z] = coords.xz(E, N); return new THREE.Vector3(x, s.z[1] + 2 * D.lift_m, z); };
    g.add(new THREE.Mesh(geo, water), new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), line), new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(s.innerITM.map(at)), line));
    if (s.drainITM) { const d = new THREE.Mesh(new THREE.CylinderGeometry(D.drainRadius_m, D.drainRadius_m, D.lift_m, 24), steel); d.position.copy(at(s.drainITM)); g.add(d); }
    put(g, s.floor, 'showers', { id: `FX-${s.id}`, name: `מקלחת: ${s.label}`, kind: 'shower', source: s.source, rows: [['מידות', `${Math.round(s.size_m[0] * 100)} × ${Math.round(s.size_m[1] * 100)} ס"מ`], ['ניקוז', s.drain ? `${s.drain}, לפי יועץ האינסטלציה` : 'אין']], note: s.note });
  }
  for (const b of X.basins) {
    const g = new THREE.Group(), base = b.z[0] + D.basinBase_m;
    for (const geo of [body(shape(b.ringITM), b.z[0], base), body(shape(b.ringITM, b.innerITM), base, b.z[1])]) { const m = new THREE.Mesh(geo, white); m.castShadow = m.receiveShadow = true; g.add(m); }
    put(g, b.floor, 'basins', { id: `FX-${b.id}`, name: `כיור: ${b.label}`, kind: 'basin', source: b.source, rows: [['מידות', `${Math.round(b.size_m[1] * 100)} × ${Math.round(b.size_m[0] * 100)} ס"מ`], ['גובה השפה', `${cm(b.rim_m)} מהריצוף (מקובל)`]], note: b.note });
  }
  // the frame meets concrete that rises above the floor: solid red, nothing is moved
  for (const c of X.clashes) {
    const w = X.wc.find(q => q.id === c.fixture), n = c.ringITM.length, mid = [0, 1].map(k => c.ringITM.reduce((a, p) => a + p[k], 0) / n), pad = c.ringITM.map(p => { const l = Math.hypot(p[0] - mid[0], p[1] - mid[1]); return [0, 1].map(k => p[k] + (p[k] - mid[k]) / l * D.clashPad_m * 1.5); }), geo = body(shape(pad), c.z[0], c.z[1] + D.clashPad_m), g = new THREE.Group(); g.add(new THREE.Mesh(geo, materials.get('ownerChangeHeld')));
    scene.add(g);
    registry.add(g, { floor: c.floor, system: 'plumbing', stage: 'finishes', step: 'electricalRough', layer: 'wcFrames' }, { id: c.id, name: `מתקן האסלה נופל על קורה ${c.beam} (${w.label})`, kind: 'attention', status: 'attention',
      rows: [['החפיפה', `${cm(c.width_m)} רוחב, ${cm(c.z[1] - c.z[0])} גובה`], ['הקורה בולטת לחדר', cm(Math.max(0, c.intoRoom_m))], ['ראש הקורה', coords.fmtH(coords.H0 + c.beamZ[1])]], note: 'שום דבר לא הוזז. נדרשת החלטה של האדריכל והקונסטרוקטור לפני יציקת הקורה.', source: c.source });
  }
}
