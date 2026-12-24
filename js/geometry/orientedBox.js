import * as THREE from 'three';

// An outline box that follows the element's own plan direction (the house is turned about 22° to the screen axes, so an
// axis-aligned THREE.BoxHelper drew skewed yellow frames around rotated walls and openings – Avihai 11.12.2026).
// Minimum-area rectangle of the meshes' points in plan (rotating calipers on the convex hull), full height in y.
// The group must sit at the scene origin (as all geometry groups here do).
export function orientedBox(obj, color) {
  obj.updateMatrixWorld(true);
  const P = [], v = new THREE.Vector3(); let y0 = Infinity, y1 = -Infinity;
  obj.traverse(m => {
    if (!m.isMesh || !m.geometry?.attributes?.position) return;
    const a = m.geometry.attributes.position;
    const M = new THREE.Matrix4();   // blocks: every instance of the unit cube, not the cube itself (a frame that reached the model origin – Avihai 24.12.2026)
    if (m.isInstancedMesh) for (let k = 0; k < m.count; k++) { m.getMatrixAt(k, M); M.premultiply(m.matrixWorld);
      for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(M); P.push([v.x, v.z]); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); } }
    else for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld); P.push([v.x, v.z]); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
  });
  if (P.length < 3) return new THREE.Group();
  P.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of P) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  const H = lo.slice(0, -1).concat(up.slice(0, -1));
  let best = null;
  for (let i = 0; i < H.length; i++) {
    const a = H[i], b = H[(i + 1) % H.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1e-9) continue;
    const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], w = [-u[1], u[0]];
    let u0 = Infinity, u1 = -Infinity, w0 = Infinity, w1 = -Infinity;
    for (const p of H) { const s = p[0] * u[0] + p[1] * u[1], t = p[0] * w[0] + p[1] * w[1]; u0 = Math.min(u0, s); u1 = Math.max(u1, s); w0 = Math.min(w0, t); w1 = Math.max(w1, t); }
    const A = (u1 - u0) * (w1 - w0); if (!best || A < best.A) best = { A, u, w, u0, u1, w0, w1 };
  }
  const { u, w, u0, u1, w0, w1 } = best;
  const c = [[u0, w0], [u1, w0], [u1, w1], [u0, w1]].map(([s, t]) => [u[0] * s + w[0] * t, u[1] * s + w[1] * t]);
  const pts = [];
  for (let i = 0; i < 4; i++) {
    const a = c[i], b = c[(i + 1) % 4];
    pts.push(a[0], y0, a[1], b[0], y0, b[1], a[0], y1, a[1], b[0], y1, b[1], a[0], y0, a[1], a[0], y1, a[1]);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const L = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color })); L.userData.keep = true; return L;
}
