import * as THREE from 'three';

// The mechanism inside a roller-shutter box, at true size: profiled slats, bottom bar, steel straps, octagonal axle, tube motor (body in
// the axle, crown, drive wheel, limit head), end brackets and the motor cable. Everything is placed on the path of curtain().
// Sizes: data/config/windows.json (shutter) and the type of data/architecture/windows.json. Display constants: display.json windows.

// the share of the travel in which only the gaps between the slats open: the curtain hangs on its hooks and is longer by one gap for every slat,
// so the bar leaves the sill only after that much curtain is on the roll
export function ventShare(it, cfg, k = it.shutter) { const S = cfg.shutter, p = S.slats.find(x => x.id === k.slat).pitch_m, H = it.zRel[1] - it.zRel[0], e = (H - S.bottomBar_m) * S.vent.gap_m / (p + S.vent.gap_m); return e / (H + e); }

// the curtain at t (0 closed, ventShare – down with open gaps, 1 open) in the section plane: v outward, z up. k = the row of the chosen slat type (tools/derive_windows.py)
export function curtain(it, cfg, t, k = it.shutter) {
  const S = cfg.shutter, sl = S.slats.find(x => x.id === k.slat), B = it.box, th = sl.roll_m, r0 = k.axle_m / 2, T = k.length_m;
  const sv = ventShare(it, cfg, k), air = Math.min(1, t / sv), q0 = air * S.vent.gap_m / sl.pitch_m, lift = Math.max(0, (t - sv) / (1 - sv)), H = it.zRel[1] - it.zRel[0], zb = it.zRel[0] + lift * H, slot = [B.slotV, B.z[0]], ax = [(B.v[0] + B.v[1]) / 2, (B.z[0] + B.z[1]) / 2];
  const dx = ax[0] - slot[0], dz = ax[1] - slot[1], D = Math.hypot(dx, dz), up = slot[1] - zb, bar = S.bottomBar_m, lu = up > bar ? bar + (up - bar) / (1 + q0) : up;   // lu – the curtain below the slot
  let r = r0, line = 0;
  for (let i = 0; i < 12; i++) { line = Math.sqrt(Math.max(0, D * D - r * r)); r = Math.sqrt(r0 * r0 + th * Math.max(0, T - lu - line) / Math.PI); }
  // tangent point on the outer side of the roll, then over the top towards the inside
  const dir = Math.atan2(dz, dx) - Math.asin(Math.min(1, r / D)), dv = Math.cos(dir), dw = Math.sin(dir);
  const P = [slot[0] + dv * line, slot[1] + dw * line], a0 = Math.atan2(P[1] - ax[1], P[0] - ax[0]);
  const at = (l) => {     // l = length from the bottom edge -> [v, z, direction]
    if (l <= lu) return [slot[0], zb + (l > bar ? bar + (l - bar) * (1 + q0) : l), Math.PI / 2];
    if (l <= lu + line) return [slot[0] + dv * (l - lu), slot[1] + dw * (l - lu), dir];
    const q = Math.sqrt(Math.max(r0 * r0, r * r - th * (l - lu - line) / Math.PI)), a = a0 + 2 * Math.PI / th * (r - q);
    return [ax[0] + Math.cos(a) * q, ax[1] + Math.sin(a) * q, a + Math.PI / 2];
  };
  return { at, T, r, ax, r0, th, pitch: sl.pitch_m, bar, air, lift, zb, gap: air * S.vent.gap_m, vent: sv, strap: S.strap_m, angle: a0 + 2 * Math.PI / th * (r - r0), up, turns: (r - r0) / th, env: r > r0 ? 2 * r + th / 2 : 2 * r0 };
}

// a unit-length slat: hollow-looking curved profile, extruded along x; y up the curtain, z to the street side
function slatGeometry(p, th, D) {
  const P = D.profile, out = [], inn = [];
  for (const [y, k] of P.stations) { const bow = P.bow * th * (1 - (2 * Math.min(1, y) - 1) ** 2), b = P.body * th * k, c = -th / 2 + bow + P.body * th; out.push([y * p, c + b]); inn.push([y * p, c - b]); }
  const s = new THREE.Shape([...inn, ...out.reverse()].map(q => new THREE.Vector2(...q))), g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false });
  g.translate(0, 0, -0.5); g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0))); return g;
}
const ngon = (r, n, a0 = 0) => Array.from({ length: n }, (_, i) => new THREE.Vector2(Math.cos(a0 + 2 * Math.PI * i / n) * r, Math.sin(a0 + 2 * Math.PI * i / n) * r));
// a prism along the local x axis (the axle)
function tubeX(outer, inner, len) {
  const s = new THREE.Shape(outer); if (inner) s.holes.push(new THREE.Path(inner));
  const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false, curveSegments: 1 }); g.translate(0, 0, -len / 2); g.rotateY(Math.PI / 2); return g;
}

// bare: length at the motor end left without curtain, so the axle and the motor show.  range: null – the whole width; [u0, u1] – only that part (the section view shows the true ends of the slats and of the roll)
export function buildMech({ f, it, cfg, D, mats, k, side, entry, range, xray, bare }) {
  const S = cfg.shutter, M = S.motor, HG = S.hanger, R = S.rail, B = it.box, sh = cfg.box.shell_m, h = it.width_m / 2, c0 = curtain(it, cfg, 0, k), g = new THREE.Group(), own = [];
  if (xray) mats = mats.view;
  const cl = (a, b) => range ? [Math.max(a, range[0]), Math.min(b, range[1])] : [a, b], keep = (x) => { own.push(x); return x; };
  const mesh = (geo, mat, tip, parent = g) => { const m = new THREE.Mesh(keep(geo), mat); m.castShadow = m.receiveShadow = true; m.userData.tip = tip; m.userData.keep = true; parent.add(m); return m; };
  // X, Y, N right-handed, N = the street side; a mirrored window runs X the other way
  const U = f.U.clone().normalize(), V = f.V.clone().normalize(), up = new THREE.Vector3(0, 1, 0), hand = Math.sign(new THREE.Vector3().crossVectors(U, up).dot(V)) || 1, X = U.clone().multiplyScalar(hand);
  const T = D.tips, gap = R.wall_m + D.slatPlay_m, [s0, s1] = cl(-h + (bare && side < 0 ? bare : gap), h - (bare && side > 0 ? bare : gap)), sw = s1 - s0, sc = (s0 + s1) / 2;
  const N = Math.ceil((c0.T - c0.strap - c0.bar) / c0.pitch - 1e-6), sg = keep(slatGeometry(c0.pitch, c0.th, D)), slats = new THREE.InstancedMesh(sg, mats.slat, N);
  slats.castShadow = slats.receiveShadow = true; slats.frustumCulled = false; slats.instanceMatrix.setUsage(THREE.DynamicDrawUsage); slats.userData.tip = T.slat; g.add(slats); own.push(slats);
  const bar = mesh(new THREE.BoxGeometry(sw, c0.bar, c0.th), mats.mech, T.bar);
  // straps between the top slat and the axle
  const n = Math.max(2, Math.round((2 * h - 2 * HG.edge_m) / HG.spacing_m) + 1), us = Array.from({ length: n }, (_, i) => -h + HG.edge_m + (2 * h - 2 * HG.edge_m) * i / (n - 1)).filter(u => (!bare || side * u < h - bare) && (!range || (u > range[0] && u < range[1])));
  const links = Math.ceil(c0.strap / HG.link_m), straps = new THREE.InstancedMesh(keep(new THREE.BoxGeometry(HG.width_m, 1, HG.thickness_m)), mats.strap, Math.max(1, us.length * links)); straps.count = us.length * links;
  straps.frustumCulled = false; straps.userData.tip = T.strap; straps.instanceMatrix.setUsage(THREE.DynamicDrawUsage); g.add(straps); own.push(straps);
  // the axle and what is in it: local x along the wall
  const uA = -h + sh, uB = h - sh, bk = D.bracket_m, r0 = c0.r0, oct = (r) => ngon(r / Math.cos(Math.PI / 8), 8, Math.PI / 8), frame = new THREE.Group(), spin = new THREE.Group();
  frame.position.copy(f.at(0, ...c0.ax)); frame.rotation.y = f.rotY; frame.add(spin); g.add(frame);
  const part = (a, b, geo, mat, tip, parent) => { const [p, q] = cl(Math.min(a, b), Math.max(a, b)); if (q - p < 1e-4) return null; const m = mesh(geo(q - p), mat, tip, parent); m.position.x = (p + q) / 2; return m; };
  const e = side * h - side * sh, mEnd = e - side * (bk + M.headLength_m), tA = side < 0 ? mEnd : uA + bk, tB = side < 0 ? uB - bk : mEnd;
  const tube = part(tA, tB, (L) => tubeX(oct(r0), oct(r0 - k.axleWall_m), L), xray ? mats.axleSee : mats.mech, T.axle, spin); if (tube && xray) { tube.castShadow = false; tube.renderOrder = 2; }
  const cyl = (r) => (L) => new THREE.CylinderGeometry(r, r, L, D.round).rotateZ(Math.PI / 2), rm = k.motorD_m / 2;
  part(e - side * bk, mEnd, cyl(Math.min(rm * D.motorHead, r0 * D.motorHead)), mats.motor, T.head, frame);
  part(mEnd, mEnd - side * M.length_m, cyl(rm), mats.motorBody, T.motor, frame);
  part(mEnd, mEnd - side * M.crownLength_m, (L) => tubeX(oct(r0 - k.axleWall_m), ngon(rm, D.round), L), mats.motor, T.crown, spin);
  part(mEnd - side * M.length_m, mEnd - side * (M.length_m + M.driveLength_m), (L) => tubeX(oct(r0 - k.axleWall_m), null, L), mats.motor, T.drive, spin);
  part(-e + side * bk, -e + side * (bk + M.crownLength_m), cyl(r0 * D.pin), mats.motor, T.pin, frame);
  for (const s of [-1, 1]) part(s * (h - sh), s * (h - sh - bk), (L) => new THREE.BoxGeometry(L, B.z[1] - sh - c0.ax[1] + r0, 2 * r0), mats.strap, T.bracket, frame)?.position.setY((B.z[1] - sh - c0.ax[1] - r0) / 2);
  // the cable from the head of the motor to where the conduit enters the end of the box
  if (entry && (!range || (side * h >= range[0] && side * h <= range[1]))) {
    const a = f.at(e - side * bk * 0.5, c0.ax[0], c0.ax[1] + rm), mid = a.clone().lerp(entry, 0.5).add(new THREE.Vector3(0, D.cableSlack_m, 0));
    mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([a, mid, entry]), 20, D.cableR_m, 8), mats.cable, T.cable);
  }
  const m4 = new THREE.Matrix4(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), sz = new THREE.Vector3();
  const place = (im, i, c, l0, l1, u, scale) => {
    const A = c.at(l0), E = c.at(l1), dv = E[0] - A[0], dz = E[1] - A[1], L = Math.hypot(dv, dz) || 1e-4;
    Y.copy(V).multiplyScalar(dv / L); Y.y += dz / L; Z.crossVectors(X, Y); im.setMatrixAt(i, scale(L, A, E, u));
  };
  const slatAt = (L, A) => m4.makeBasis(X, Y, Z).scale(sz.set(sw, 1, 1)).setPosition(f.at(sc, A[0], A[1]));
  const linkAt = (L, A, E, u) => m4.makeBasis(X, Y, Z).scale(sz.set(1, L, 1)).setPosition(f.at(u, (A[0] + E[0]) / 2, (A[1] + E[1]) / 2));
  const draw = (c) => {
    for (let i = 0; i < N; i++) { const l = c.bar + i * c.pitch; place(slats, i, c, l, Math.min(l + c.pitch, c.T), 0, slatAt); }
    let i = 0; const top = c.T - c.strap; for (const u of us) for (let j = 0; j < links; j++) place(straps, i++, c, top + c.strap * j / links, top + c.strap * (j + 1) / links, u, linkAt);
    for (const m of [slats, straps]) { m.instanceMatrix.needsUpdate = true; m.boundingSphere = m.boundingBox = null; }
    const b = c.at(0); bar.position.copy(f.at(sc, b[0], b[1] + c.bar / 2)); bar.rotation.y = f.rotY; spin.rotation.x = -hand * c.angle;
  };
  return { g, draw, dispose() { g.removeFromParent(); for (const x of own) x.dispose(); }, motorAt: f.at(mEnd - side * M.length_m / 2, ...c0.ax), inward: V.clone().negate(), along: U.clone().multiplyScalar(side) };
}
