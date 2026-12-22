import * as THREE from 'three';

// Joints: who stops at whom (data/structure/joint-display.json, tools/derive_joints.py – Avihai 22.12.2026 "חומר לא עובר חומר").
// An element that gives way to another one comes as pieces (plan ring + bottom / top) and its real edge lines; the element keeps its
// one component, material and quantities. No dimensions here.
export const jointOf = (data, key) => data.jointDisplay?.elements?.[key] || null;

// what stands beside the concrete and stops at it (tools/joint_fit.py): kind = flights | treads | blocks | lintels | boxes
export const fitOf = (data, kind, key) => data.jointDisplay?.fit?.[kind]?.[key] || null;

// one line object of the element's edges: the outlines at each level + the corners of the pieces
export function jointLines(j, coords, color) {
  const pos = [], v = ([E, N], rel) => { const [x, z] = coords.xz(E, N); pos.push(x, rel, z); };
  for (const [z, r] of j.lines) r.forEach((p, i) => { v(p, z); v(r[(i + 1) % r.length], z); });
  for (const p of j.pieces) for (const r of [p.ringITM, ...p.holesITM]) r.forEach((q, i) => {
    const a = r[(i + r.length - 1) % r.length], b = r[(i + 1) % r.length];
    const x1 = q[0] - a[0], y1 = q[1] - a[1], x2 = b[0] - q[0], y2 = b[1] - q[1];
    if ((x1 * x2 + y1 * y2) / (Math.hypot(x1, y1) * Math.hypot(x2, y2) || 1) > Math.cos(Math.PI / 6)) return;   // same 30° as the other edge lines
    v(q, p.bottomRel); v(q, p.topRel);
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color }));
}
