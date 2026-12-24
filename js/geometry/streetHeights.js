import * as THREE from 'three';
import { makeInterpolator, nearestOnRing, pointInRing } from './tin.js';

// The one level surface of all the streets (front strip + the streets around it), so that no step or gap is left between them.
// Inside the buyer-map frame: the DWG levels. Outside: the estimated levels, corrected at the frame so that both meet, the correction fading
// over heightBlend.width_m. On top: the owner correction in front of the lot (front-street.json ownerLevels). All widths come from the data.
export function makeStreetHeights(data) {
  if (data._streetHeights) return data._streetHeights;
  const F = data.frontStreet, ctrl = [];
  for (const c of data.street.contours) for (const [x, y] of c.points) ctrl.push({ x, y, z: c.z });
  for (const s of data.heights.streetSpots) ctrl.push({ x: s.at[0], y: s.at[1], z: s.z });
  const interp = makeInterpolator(ctrl);
  const dCtrl = (data.envStreets?.derivedHeightControl?.points || []).map(p => ({ x: p.E, y: p.N, z: p.z })).concat(ctrl);
  const dInterp = makeInterpolator(dCtrl);
  const frame = data.envStreets.frameITM, inFrame = (E, N) => pointInRing(E, N, frame), B = F?.heightBlend;
  const base = (E, N) => {
    if (inFrame(E, N)) return interp(E, N);
    const h = dInterp(E, N); if (!B) return h;
    const q = nearestOnRing(E, N, frame); if (q.dist >= B.width_m) return h;
    return h + (interp(q.x, q.y) - dInterp(q.x, q.y)) * (1 - q.dist / B.width_m);
  };
  // owner decision (F.ownerLevels): + (architect line − DWG) on the lot line, fading linearly to 0 at the far lot line and past the strip ends
  const OL = F?.ownerLevels;
  let delta = () => 0;
  if (OL) {
    const fl = F.frontLine.points, sOff = F.frontLine.s2457_on_line, P = OL.points, cum = [0];
    for (let i = 1; i < fl.length; i++) cum.push(cum[i - 1] + Math.hypot(fl[i][0] - fl[i - 1][0], fl[i][1] - fl[i - 1][1]));
    const project = (E, N) => {   // -> [s from 2457, distance toward the street]
      let best = null;
      for (let i = 0; i < fl.length - 1; i++) {
        const [ax, ay] = fl[i], [bx, by] = fl[i + 1], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
        let t = ((E - ax) * dx + (N - ay) * dy) / L2;
        t = Math.max(i ? 0 : -Infinity, Math.min(i < fl.length - 2 ? 1 : Infinity, t));
        const d2 = (E - ax - dx * t) ** 2 + (N - ay - dy * t) ** 2;
        if (!best || d2 < best.d2) { const L = Math.sqrt(L2); best = { d2, s: cum[i] + t * L - sOff, side: ((E - ax) * dy - (N - ay) * dx) / L }; }
      }
      return [best.s, Math.max(0, best.side)];
    };
    const { s0, s1 } = F.extent, fade = B?.ownerFade_m ?? 0;
    delta = (E, N) => {
      const [s, d] = project(E, N), over = Math.max(0, s0 - s, s - s1);
      const across = Math.max(0, 1 - d / OL.taperWidth_m), along = over ? (fade ? Math.max(0, 1 - over / fade) : 0) : 1;
      if (!across || !along) return 0;
      let v = P[0].delta;
      if (s >= P[P.length - 1].s) v = P[P.length - 1].delta;
      else if (s > P[0].s) { let i = 1; while (P[i].s < s) i++; const f = (s - P[i - 1].s) / (P[i].s - P[i - 1].s); v = P[i - 1].delta + (P[i].delta - P[i - 1].delta) * f; }
      return v * across * along;
    };
  }
  const hAt = (E, N) => base(E, N) + delta(E, N);
  return (data._streetHeights = { hAt, interp, dInterp, inFrame });
}

// pavers laid along the street: rotate the metre UVs (E, N) by the street direction
export function alongStreet(geometry, angleDeg) {
  const a = -angleDeg * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) { const u = uv.getX(i), v = uv.getY(i); uv.setXY(i, u * ca - v * sa, u * sa + v * ca); }
  return geometry;
}

// a flat strip of width w along pts [[E,N],…], following the street surface (paint line, channel stones)
export function streetRibbon(pts, w, lift, hAt, coords, step) {
  const pos = [], uv = [], nr = [], P = [];
  pts.forEach((p, i) => {
    if (i === pts.length - 1) { P.push(p); return; }
    const q = pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / step));
    for (let k = 0; k < n; k++) P.push([p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n]);
  });
  P.forEach((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]); nr.push([-(b[1] - a[1]) / L * w / 2, (b[0] - a[0]) / L * w / 2]); });
  const v = (i, s) => { const e = P[i][0] + nr[i][0] * s, n = P[i][1] + nr[i][1] * s, [x, z] = coords.xz(e, n); uv.push(e - coords.E0, n - coords.N0); pos.push(x, hAt(e, n) + lift - coords.H0, z); };
  for (let i = 0; i < P.length - 1; i++) for (const [j, s] of [[i, -1], [i + 1, -1], [i + 1, 1], [i, -1], [i + 1, 1], [i, 1]]) v(j, s);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
  return g;
}
