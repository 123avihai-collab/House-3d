import * as THREE from 'three';

// Corrugated conduit that looks like one (Avihai 25.12.2026: "תסדר את קווי ההזנה לשרשורי כמו שצריך"): one tube with real bends, ribs in the shape itself where the
// conduit is seen (in a cabinet, under a board), and the same ribs by a normal map along the rest. Also: a cable, a gland at an open end, a name tag.
// Sizes: D from the electrical data; the look: data/electrical/display.json -> conduit. Points are local (THREE.Vector3).
let maps = null;
function ribMaps(K) {
  if (maps) return maps; const n = 32, cv = () => { const c = document.createElement('canvas'); c.width = 4; c.height = n; return c; }, N = cv(), C = cv(), nx = N.getContext('2d'), cx = C.getContext('2d');
  for (let i = 0; i < n; i++) { const p = i / n * 2 * Math.PI, s = Math.sin(p) * K.ribNormal, l = Math.hypot(s, 1), d = Math.round(255 * (1 - K.ribDark * (0.5 - 0.5 * Math.cos(p)))); nx.fillStyle = `rgb(128,${Math.round(128 + 127 * s / l)},${Math.round(128 + 127 / l)})`; nx.fillRect(0, n - 1 - i, 4, 1); cx.fillStyle = `rgb(${d},${d},${d})`; cx.fillRect(0, n - 1 - i, 4, 1); }
  maps = [N, C].map((c, i) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (i) t.colorSpace = THREE.SRGBColorSpace; return t; }); return maps;
}
export const conduitMat = (K, color, more = {}) => { const [normalMap, map] = ribMaps(K); return new THREE.MeshStandardMaterial({ color, normalMap, map, roughness: 0.48, metalness: 0, side: THREE.DoubleSide, ...more }); };

// the way with rounded corners: [{ p, t, s }], s = the length up to the point
export function bendPath(pts, R, step = 0.6) {
  const q = pts.filter((p, i) => !i || p.distanceTo(pts[i - 1]) > 1e-4), out = [], push = (p) => { const l = out[out.length - 1]; if (!l || l.p.distanceTo(p) > 1e-5) out.push({ p }); };
  push(q[0]);
  for (let i = 1; i < q.length - 1; i++) {
    const a = q[i - 1].clone().sub(q[i]), b = q[i + 1].clone().sub(q[i]), la = a.length(), lb = b.length(); a.normalize(); b.normalize(); const ang = Math.acos(THREE.MathUtils.clamp(a.dot(b), -1, 1)), turn = Math.PI - ang; if (turn < 0.02) { push(q[i]); continue; }
    const cut = Math.min(R / Math.tan(ang / 2), la * 0.48, lb * 0.48), r = cut * Math.tan(ang / 2), mid = a.clone().add(b).normalize(), c = q[i].clone().addScaledVector(mid, r / Math.sin(ang / 2)), u = q[i].clone().addScaledVector(a, cut).sub(c), w = q[i].clone().addScaledVector(b, cut).sub(c), n = Math.max(4, Math.ceil(turn / 0.13)), ax = new THREE.Vector3().crossVectors(u, w).normalize();
    for (let k = 0; k <= n; k++) push(c.clone().add(u.clone().applyAxisAngle(ax, turn * k / n)));
  }
  push(q[q.length - 1]);
  const full = [out[0]]; for (let i = 1; i < out.length; i++) { const a = out[i - 1].p, b = out[i].p, n = Math.ceil(a.distanceTo(b) / step); for (let k = 1; k <= n; k++) full.push({ p: a.clone().lerp(b, k / n) }); }
  let s = 0; full.forEach((o, i) => { if (i) s += o.p.distanceTo(full[i - 1].p); o.s = s; const a = full[Math.max(0, i - 1)].p, b = full[Math.min(full.length - 1, i + 1)].p; o.t = b.clone().sub(a).normalize(); });
  return full;
}

// ribs: [[from, to], ...] along the length, where the ribs are in the shape
export function tube(path, r, K = null, ribs = [], seg = 16) {
  const total = path[path.length - 1].s, S = [], inRib = (s) => ribs.some(([a, b]) => s >= a && s <= b), pitch = K ? K.pitch_m : 1;
  const at = (s) => { let i = 1; while (i < path.length - 1 && path[i].s < s) i++; const a = path[i - 1], b = path[i], k = b.s - a.s > 1e-9 ? (s - a.s) / (b.s - a.s) : 0; return { p: a.p.clone().lerp(b.p, k), t: a.t.clone().lerp(b.t, k).normalize(), s }; };
  for (const o of path) S.push(o); if (K) for (const [a, b] of ribs) for (let s = Math.max(0, a); s <= Math.min(total, b); s += pitch / 6) S.push(at(s)); S.sort((a, b) => a.s - b.s);
  const pos = [], nor = [], uv = [], idx = []; let side = null;
  S.forEach((o, i) => {
    if (!side) side = new THREE.Vector3(Math.abs(o.t.y) > 0.9 ? 1 : 0, Math.abs(o.t.y) > 0.9 ? 0 : 1, 0); side.addScaledVector(o.t, -side.dot(o.t)).normalize(); const up = new THREE.Vector3().crossVectors(o.t, side), rr = K && inRib(o.s) ? r - K.rib_m * (0.5 - 0.5 * Math.cos(o.s / pitch * 2 * Math.PI)) : r;
    for (let j = 0; j <= seg; j++) { const a = j / seg * 2 * Math.PI, n = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a)); pos.push(o.p.x + n.x * rr, o.p.y + n.y * rr, o.p.z + n.z * rr); nor.push(n.x, n.y, n.z); uv.push(j / seg, o.s / pitch); }
    if (i) for (let j = 0; j < seg; j++) { const a = (i - 1) * (seg + 1) + j, b = a + seg + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
export function conduit(pts, D_m, K, mat, { ends = [K.ribbed_m, K.ribbed_m], seg = 18, bend = K.bendR_D } = {}) {
  const path = bendPath(pts, D_m * bend), T = path[path.length - 1].s, m = new THREE.Mesh(tube(path, D_m / 2, K, [[0, ends[0]], [T - ends[1], T]].filter(([a, b]) => b > a), seg), mat); m.castShadow = m.receiveShadow = true; return m;
}
export function cable(pts, D_m, mat, R = 4) { const m = new THREE.Mesh(tube(bendPath(pts, D_m * R), D_m / 2, null, [], 12), mat); m.castShadow = true; return m; }

// an open end: the threaded body, the nut, and the seal that holds the cable (or a cap on a spare one)
export function gland(p, dir, D_m, mats, cap = false) {
  const g = new THREE.Group(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()), r = D_m / 2;
  const put = (geo, m, y) => { const o = new THREE.Mesh(geo, m); o.position.copy(p).addScaledVector(dir, y); o.quaternion.copy(q); o.castShadow = true; g.add(o); };
  put(new THREE.CylinderGeometry(r * 1.16, r * 1.16, D_m * 0.42, 24), mats.body, 0); put(new THREE.CylinderGeometry(r * 1.34, r * 1.34, D_m * 0.2, 6), mats.nut, D_m * 0.16);
  put(new THREE.CylinderGeometry(r * (cap ? 1.02 : 0.72), r * (cap ? 1.1 : 1.0), D_m * 0.16, 24), cap ? mats.cap : mats.seal, D_m * 0.3); return g;
}
// a small plate with a name, facing n
export function tag(p, n, text, w, h, color) {
  const cv = document.createElement('canvas'); cv.width = 384; cv.height = Math.round(384 * h / w); const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.fillStyle = color; c.fillRect(0, 0, 18, cv.height); c.fillStyle = '#1c2329'; c.direction = 'rtl'; c.textAlign = 'center'; c.textBaseline = 'middle';
  let f = cv.height * 0.62; do { c.font = `700 ${f}px "Segoe UI", Arial, sans-serif`; f -= 2; } while (c.measureText(text).width > cv.width - 44 && f > 12); c.fillText(text, cv.width / 2 + 9, cv.height / 2 + 2);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.003), [0, 1, 2, 3, 4, 5].map(i => new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.6, map: i === 4 ? t : null }))); m.position.copy(p); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n); return m;
}
