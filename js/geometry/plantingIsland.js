import * as THREE from 'three';
import { regionMesh } from './terrain.js';
import { densifyRing, pointInRing, ringArea } from './tin.js';

// Planting island: a raised edge stone all around, following the street level, and soil inside it.
// ring = the outer line of the stone (ITM); C = { width_m, height_m, soilBelow_m, embed_m } from the data.
export function plantingIsland(ring, hAt, coords, C, T) {
  let r = ringArea(ring) > 0 ? ring : ring.slice().reverse();
  r = densifyRing(r, C.step_m).filter((p, i, a) => { const q = a[(i + 1) % a.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.02; });
  const n = r.length, inner = r.map((p, i) => {            // mitred offset to the inside
    const a = r[(i + n - 1) % n], b = r[(i + 1) % n];
    const u = [p[0] - a[0], p[1] - a[1]], v = [b[0] - p[0], b[1] - p[1]], lu = Math.hypot(...u), lv = Math.hypot(...v);
    const n1 = [-u[1] / lu, u[0] / lu], n2 = [-v[1] / lv, v[0] / lv], k = 1 + n1[0] * n2[0] + n1[1] * n2[1], w = C.width_m / Math.max(k, 0.5);
    return [p[0] + (n1[0] + n2[0]) * w, p[1] + (n1[1] + n2[1]) * w];
  });
  const pos = [], uv = [], P = ([E, N], h) => { const [x, z] = coords.xz(E, N); return [x, h - coords.H0, z]; };
  let s = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, L = Math.hypot(r[j][0] - r[i][0], r[j][1] - r[i][1]), top = (p) => hAt(...p) + C.height_m;
    const ti = top(r[i]), tj = top(r[j]), bi = ti - C.height_m - C.embed_m, bj = tj - C.height_m - C.embed_m;
    const quad = (a, b, c, d, w) => { pos.push(...a, ...b, ...c, ...a, ...c, ...d); uv.push(s, 0, s + L, 0, s + L, w, s, 0, s + L, w, s, w); };
    quad(P(r[i], bi), P(r[j], bj), P(r[j], tj), P(r[i], ti), C.height_m + C.embed_m);             // street face
    quad(P(r[i], ti), P(r[j], tj), P(inner[j], tj), P(inner[i], ti), C.width_m);                   // top
    quad(P(inner[i], ti), P(inner[j], tj), P(inner[j], bj), P(inner[i], bi), C.height_m + C.embed_m);   // soil face
    s += L;
  }
  const curb = new THREE.BufferGeometry();
  curb.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); curb.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); curb.computeVertexNormals();
  const mid = r.map((p, i) => [(p[0] + inner[i][0]) / 2, (p[1] + inner[i][1]) / 2]);
  const soil = regionMesh(mid, (E, N) => hAt(E, N) + C.height_m - C.soilBelow_m, coords, null, null, T, []).children[0].geometry;
  return { curb, soil, contains: (E, N) => pointInRing(E, N, ring) };
}
