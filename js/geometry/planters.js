import * as THREE from 'three';

// Built planters as the architect draws them – data/site/planters.json (tools/extract_planter.py): a kerb and the soil inside it.
// Not in the constructor's plans, soil level not written: tag "לא מאומת" (data/verification/unsure-marks.json). No dimensions here.
export function buildPlanters({ data, coords, registry, scene, materials }) {
  for (const p of data.planters?.planters || []) {
    const grp = new THREE.Group();
    const add = (ring, top, mat, edge) => {
      const pts = ring.map(([E, N]) => { const [x, z] = coords.xz(E, N); return new THREE.Vector2(x, -z); });
      if (THREE.ShapeUtils.area(pts) < 0) pts.reverse();
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: top - p.bottomRel, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, p.bottomRel, 0);
      const m = new THREE.Mesh(g, materials.get(mat)); m.castShadow = m.receiveShadow = true; grp.add(m);
      if (edge) grp.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 30), materials.edge || (materials.edge = new THREE.LineBasicMaterial({ color: '#2b2f33' }))));
    };
    add(p.kerbITM, p.topRel, p.kerbMat, true); add(p.bedITM, p.soilTopRel, p.soilMat, false);
    scene.add(grp);
    registry.add(grp, { floor: 'site', system: 'site', stage: 'finishes', layer: 'planters' }, {
      id: p.id, name: p.name, status: p.status, provisional: true,
      rows: [['ראש הדופן', `${coords.fmtRel(p.topRel)} (${(coords.H0 + p.topRel).toFixed(2)})`], ['אורך', `${p.length_m.toFixed(2)} מ'`], ['עובי הדופן', p.kerbWidth_m.map(w => `${Math.round(w * 100)}`).join(' / ') + ' ס"מ'],
        ['שטח גינון', `${p.bedArea_m2.toFixed(2)} מ"ר (כתוב בתוכנית: ${p.writtenArea_m2})`], ['לא סגור', p.open], ['לשאול את', p.whom]],
      note: 'docs/open-issues.md ' + p.issue, source: p.source });
  }
}
