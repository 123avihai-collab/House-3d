import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

// Attention marks (Avihai 11.12.2026: "anything that needs attention – bright solid red, not transparent"):
// the volume where two sources disagree (architect opening vs beam, beam length K-41 vs K-42 …), drawn solid red over the
// element as the sheets show it, with the question and who answers it. Nothing is moved. Data: data/verification/attention-marks.json
// (made by tools/attention_marks.py from the sheets). No dimensions here.
export function buildAttention(ctx) {
  const { data, coords, registry, scene, materials } = ctx;
  const mat = materials.get('ownerChangeHeld'), edge = new THREE.LineBasicMaterial({ color: ctx.display.framing.ownerChangeRemovedColor });
  for (const e of data.attentionMarks?.marks || []) {
    const pad = 0.01;   // just proud of the element under it, against z-fighting
    const cx = e.ringITM.reduce((a, p) => a + p[0], 0) / e.ringITM.length, cy = e.ringITM.reduce((a, p) => a + p[1], 0) / e.ringITM.length;
    const shape = new THREE.Shape(e.ringITM.map(([E, N]) => {
      const dE = E - cx, dN = N - cy, l = Math.hypot(dE, dN) || 1; const [x, z] = coords.xz(E + dE / l * pad, N + dN / l * pad); return new THREE.Vector2(x, -z);
    }));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: e.topRel - e.bottomRel + 2 * pad, bevelEnabled: false }); geo.rotateX(-Math.PI / 2); geo.translate(0, e.bottomRel - pad, 0);
    const m = new THREE.Mesh(geo, mat); m.renderOrder = 3;
    const grp = new THREE.Group(); grp.add(m, new THREE.LineSegments(new THREE.EdgesGeometry(geo), edge));
    const d = document.createElement('div'); d.className = 'lbl removed-q'; d.textContent = `${e.title} – לבדיקה`;
    const lo = new CSS2DObject(d); lo.position.copy(coords.toLocal(cx, cy, coords.H0 + e.topRel + 0.3)); grp.add(lo);
    registry.add(grp, { floor: e.floor, system: 'structure', stage: 'walls', step: e.step, layer: 'attentionMarks' }, {
      id: e.id, name: `${e.title} (באדום: לבדיקה)`, kind: 'attention', status: 'attention',
      rows: [['מפלסים', `${coords.fmtH(coords.H0 + e.bottomRel)} – ${coords.fmtH(coords.H0 + e.topRel)}`], ['שאלה ל', e.whom], ['השאלה', e.ask]],
      note: e.what, source: e.source,
    });
    scene.add(grp);
  }
}
