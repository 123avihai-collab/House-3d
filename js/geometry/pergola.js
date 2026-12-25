import * as THREE from 'three';

// Ribs of the pergolas as the architect draws them – data/architecture/pergola.json (tools/extract_pergola.py). They are not in the constructor's
// plans: soft tag "לא מאומת" (data/verification/unsure-marks.json, display.json softLayers). No dimensions here.
export function buildPergola({ data, coords, registry, scene, materials }) {
  const P = data.pergola; if (!P) return;
  for (const s of P.sets) {
    const mat = materials.get(s.mat), grp = new THREE.Group(), h = s.topRel - s.bottomRel;
    for (const ring of s.ribs) {
      const pts = ring.map(([E, N]) => { const [x, z] = coords.xz(E, N); return new THREE.Vector2(x, -z); });
      if (THREE.ShapeUtils.area(pts) < 0) pts.reverse();
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: h, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, s.bottomRel, 0);
      const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; grp.add(m);
      grp.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 30), materials.edge || (materials.edge = new THREE.LineBasicMaterial({ color: '#2b2f33' }))));
    }
    scene.add(grp);
    registry.add(grp, { floor: s.floor, system: 'structure', stage: 'finishes', step: s.step, layer: 'pergolaRibs' }, {
      ...(data.poolPergola?.over.includes(s.id) ? { yieldsTo: 'poolPergola' } : {}),   // the slats of the design stand in the same place
      id: 'RIB-' + s.id, name: s.name, status: 'provisional',
      rows: [['צלעות', `${s.ribs.length}`], ['חתך', `${s.section_mm.join('×')} מ"מ`], ['חומר', s.material], ['תחתית', coords.fmtRel(s.bottomRel)], ['לא סגור', s.ask], ['לשאול את', s.whom]],
      source: s.source });
  }
}
