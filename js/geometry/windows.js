import * as THREE from 'three';

// Windows, stone sills (coping), door frames and roller shutters – data/architecture/windows.json (tools/derive_windows.py) and
// the profiles of data/config/windows.json. Layer subject "חלונות". No dimensions here.
// Shutter: every slat follows one path – up the rails to the slot of the box, straight to the roll, then an Archimedes
// spiral around the axle (radius after a length l of curtain = sqrt(r0² + t·l/π)) – so the roll grows as it is really wound.
// A click on a shutter or on its box opens / closes it; the info card shows the section through the box, live.
export function localFrame(coords, e) {
  const [ox, oz] = coords.xz(...e.originITM);
  const [ux, uz] = coords.xz(e.originITM[0] + e.uITM[0], e.originITM[1] + e.uITM[1]), [vx, vz] = coords.xz(e.originITM[0] + e.vITM[0], e.originITM[1] + e.vITM[1]);
  const U = new THREE.Vector3(ux - ox, 0, uz - oz), V = new THREE.Vector3(vx - ox, 0, vz - oz);
  return { U, V, at: (u, v, y) => new THREE.Vector3(ox, y, oz).addScaledVector(U, u).addScaledVector(V, v), rotY: Math.atan2(-U.z, U.x) };
}
export function localBox(f, u, v, z, mat) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(u[1] - u[0], z[1] - z[0], Math.abs(v[1] - v[0])), mat);
  m.position.copy(f.at((u[0] + u[1]) / 2, (v[0] + v[1]) / 2, (z[0] + z[1]) / 2)); m.rotation.y = f.rotY; m.castShadow = m.receiveShadow = true; return m;
}
// the hollow box of a window item: top, ends, outer face, bottom with the slot; the inner face (service cover) see-through
export function shutterBoxShell(coords, it, cfg, u, mat, coverMat) {
  const f = localFrame(coords, it), B = it.box, s = cfg.box.shell_m, g = new THREE.Group(), [v0, v1] = B.v, [z0, z1] = B.z, a = B.slotV - cfg.box.slot_m / 2, b = B.slotV + cfg.box.slot_m / 2;
  g.add(localBox(f, u, [v0, v1], [z1 - s, z1], mat), localBox(f, [u[0], u[0] + s], [v0, v1], [z0, z1 - s], mat), localBox(f, [u[1] - s, u[1]], [v0, v1], [z0, z1 - s], mat));
  const w = [u[0] + s, u[1] - s];
  g.add(localBox(f, w, [v1 - s, v1], [z0, z1 - s], mat), localBox(f, w, [b, v1 - s], [z0, z0 + s], mat), localBox(f, w, [v0 + s, a], [z0, z0 + s], mat));
  const c = localBox(f, w, [v0, v0 + s], [z0, z1 - s], coverMat); c.castShadow = false; g.add(c);
  return g;
}

// the curtain at t (0 closed … 1 open) in the section plane: v outward, z up
export function curtain(it, cfg, t) {
  const S = cfg.shutter, sl = S.slats.find(x => x.id === it.shutter.slat), B = it.box, th = sl.roll_m, r0 = sl.axle_m / 2;
  const H = it.zRel[1] - it.zRel[0], T = H + S.extra_m, zb = it.zRel[0] + t * H, slot = [B.slotV, B.z[0]], ax = [(B.v[0] + B.v[1]) / 2, (B.z[0] + B.z[1]) / 2];
  const dx = ax[0] - slot[0], dz = ax[1] - slot[1], D = Math.hypot(dx, dz);
  let r = r0, line = 0, wound = 0;
  for (let k = 0; k < 6; k++) { line = Math.sqrt(Math.max(0, D * D - r * r)); wound = Math.max(0, T - (slot[1] - zb) - line); r = Math.sqrt(r0 * r0 + th * wound / Math.PI); }
  // tangent point on the outer side of the roll, then over the top towards the inside
  const base = Math.atan2(dz, dx), g = Math.asin(Math.min(1, r / D)), dir = base - g, dv = Math.cos(dir), dw = Math.sin(dir);
  const P = [slot[0] + dv * line, slot[1] + dw * line], a0 = Math.atan2(P[1] - ax[1], P[0] - ax[0]);
  const up = slot[1] - zb;
  const at = (l) => {     // l = length from the bottom edge -> [v, z, direction]
    if (l <= up) return [slot[0], zb + l, Math.PI / 2];
    if (l <= up + line) return [slot[0] + dv * (l - up), slot[1] + dw * (l - up), dir];
    const w = Math.min(l - up - line, Math.PI * (r * r - r0 * r0) / th), q = Math.sqrt(Math.max(r0 * r0, r * r - th * w / Math.PI)), a = a0 + 2 * Math.PI / th * (r - q);
    return [ax[0] + Math.cos(a) * q, ax[1] + Math.sin(a) * q, a + Math.PI / 2];
  };
  return { at, T, r, ax, r0, th, pitch: sl.pitch_m, bar: S.bottomBar_m, angle: a0 + 2 * Math.PI / th * (r - r0), up, turns: (r - r0) / th };
}

export function buildWindows(ctx) {
  const { data, coords, registry, scene, materials, display, viewer } = ctx;
  const W = data.windows, C = data.windowsCfg; if (!W || !C) return null;
  const D = display.windows, M = (n) => materials.get(n), abs = (r) => coords.fmtH(coords.H0 + r), cm = (m) => `${+(m * 100).toFixed(1)} ס"מ`;
  const frameM = M('windowFrame'), glassM = M('glass'), stoneM = M('windowCoping'), doorM = M('doorFrame'), slatM = M('shutterSlat'), mechM = M('shutterMech'), motorM = M('shutterMotor');
  const KIND = { window: 'חלון', sliding: 'חלון הזזה', vitrine: 'ויטרינה', door: 'דלת' };
  const shutters = [], hooks = {};
  const add = (g, it, layer, stage, id, meta) => {
    const r = registry.add(g, { floor: it.floor, system: 'finishes', stage, layer, step: 'blockWalls' }, { id: id + (it.variant?.show === 'changed' ? '~' + it.variant.change : ''), ...(it.variant ? { variant: it.variant } : {}), source: `${it.source} · ${C.permitSource}`, ...meta }); scene.add(g); return r;
  };
  // a rectangle of four bars
  const ring = (g, f, u, z, v, p, mat, open) => {
    g.add(localBox(f, [u[0], u[0] + p], v, z, mat), localBox(f, [u[1] - p, u[1]], v, z, mat), localBox(f, [u[0] + p, u[1] - p], v, [z[1] - p, z[1]], mat));
    if (!open) g.add(localBox(f, [u[0] + p, u[1] - p], v, [z[0], z[0] + p], mat));
  };
  for (const it of W.items) {
    const f = localFrame(coords, it), h = it.width_m / 2, z = it.zRel, name = `${KIND[it.kind]} ${it.id}`;
    if (it.kind === 'door') {
      const g = new THREE.Group(); ring(g, f, [-h, h], z, it.frameV, C.doorFrame.jamb_m, doorM, true);
      add(g, it, 'doorFrames', 'walls', `DF-${it.id}`, { name: `משקוף דלת ${it.id}`, status: it.status, rows: [['רוחב חיצוני × גובה', `${cm(it.width_m)} × ${cm(z[1] - z[0])}`], ['פתח נקי', cm(it.width_m - 2 * C.doorFrame.jamb_m)], ['בקיר', it.wall ?? '—']], note: `${C.doorFrame.source}. המשקוף בולט מפני הבלוק כדי להתיישר עם הטיח.` });
      continue;
    }
    if (it.coping) {
      const c = it.coping, g = new THREE.Group();
      g.add(localBox(f, [-h, h], [c.v[0], c.faceV], c.z, stoneM), localBox(f, [-h - c.side_m, h + c.side_m], [c.faceV, c.v[1]], c.z, stoneM));
      add(g, it, 'windowCopings', 'walls', `CP-${it.id}`, { name: `אדן (קופינג) ${it.id}`, status: 'source', rows: [['עובי', cm(c.z[1] - c.z[0])], ['אורך בחוץ', cm(it.width_m + 2 * c.side_m)], ['עומק', cm(c.v[1] - c.v[0])], ['בליטה מפני הבלוק', cm(c.v[1] - c.faceV)], ['ראש האדן', abs(c.z[1])]], note: `${C.coping.source}. ${C.coping.openPoints} ${C.coping.material.source}.` });
    }
    const p = C.frame.profile_m, lp = C.frame.leafProfile_m, fv = it.frameV, gf = new THREE.Group();
    ring(gf, f, [-h, h], z, fv, p, frameM);
    add(gf, it, 'windowFrames', 'walls', `WF-${it.id}`, { name: `מסגרת ${name}`, status: it.status, rows: [['פתח בבלוק / בבטון (רוחב)', cm(it.width_m)], ['מסגרת (רוחב × גובה)', `${cm(it.width_m)} × ${cm(z[1] - z[0])}`], ['אדן / משקוף עליון', `${abs(it.sillRel)} / ${abs(it.headRel)}`], ['בקיר', it.wall ?? '—'], ...(it.fixed ? [['סוג', 'חלון קבוע']] : [])], note: [C.frame.source + '.', it.blockedSill?.note].filter(Boolean).join(' ') });
    // leaves: side by side on their own tracks (sliding), one pane when fixed
    const gl = new THREE.Group(), a = -h + p, w = 2 * h - 2 * p, n = it.fixed ? 1 : it.leaves, zi = [z[0] + p, z[1] - p], lw = (w + (n - 1) * lp) / n, band = (fv[1] - fv[0]) / n;
    for (let i = 0; i < n; i++) {
      const u0 = a + i * (lw - lp), d = Math.min(C.frame.leafDepth_m, band), vc = n > 1 ? fv[0] + (i + 0.5) * band : (fv[0] + fv[1]) / 2, k = it.fixed ? 0 : lp;
      if (!it.fixed) ring(gl, f, [u0, u0 + lw], zi, [vc - d / 2, vc + d / 2], lp, frameM);
      const gm = localBox(f, [u0 + k, u0 + lw - k], [vc - C.frame.glass_m / 2, vc + C.frame.glass_m / 2], [zi[0] + k, zi[1] - k], glassM); gm.castShadow = false; gl.add(gm);
    }
    add(gl, it, 'windowLeaves', 'finishes', `WL-${it.id}`, { name: it.fixed ? `זכוכית ${name} (קבוע)` : `כנפיים וזכוכית ${name}`, status: it.status, rows: [['כנפיים', it.fixed ? 'אין, חלון קבוע' : String(n)]], note: C.frame.source });
    if (!it.shutter) continue;

    // ---------------- shutter ----------------
    const S = C.shutter, sl = S.slats.find(x => x.id === it.shutter.slat), R = S.rail, B = it.box, sh = C.box.shell_m, uA = -h + sh, uB = h - sh;
    const rg = new THREE.Group();
    for (const s of [-1, 1]) {
      const e = s * h, uu = (x, y) => (s < 0 ? [e + x, e + y] : [e - y, e - x]);
      rg.add(localBox(f, uu(0, R.wall_m), [B.slotV - R.depth_m / 2, B.slotV + R.depth_m / 2], z, frameM));
      for (const q of [-1, 1]) { const o = B.slotV + q * R.depth_m / 2; rg.add(localBox(f, uu(R.wall_m, R.width_m), q < 0 ? [o, o + R.wall_m] : [o - R.wall_m, o], z, frameM)); }
    }
    add(rg, it, 'shutters', 'finishes', `SR-${it.id}`, { name: `מסילות תריס ${it.id}`, status: 'provisional', rows: [['פרופיל', `${cm(R.width_m)} × ${cm(R.depth_m)}`]], note: R.source });
    const g = new THREE.Group(), st = curtain(it, C, 0), N = Math.ceil((st.T - st.bar) / st.pitch);
    // slats: one instanced mesh; a slat reaches into the rail
    const sw = 2 * h - 2 * R.wall_m - D.slatPlay_m, slats = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), slatM, N); slats.castShadow = slats.receiveShadow = true; slats.frustumCulled = false; slats.instanceMatrix.setUsage(THREE.DynamicDrawUsage); g.add(slats);
    const bar = localBox(f, [-sw / 2, sw / 2], [-st.th / 2, st.th / 2], [0, st.bar], mechM); bar.userData.keep = true; g.add(bar);
    // axle with the tube motor inside its end, end brackets
    const axle = new THREE.Group(); axle.userData.keep = true; axle.position.copy(f.at(0, st.ax[0], st.ax[1])); axle.rotation.y = f.rotY; g.add(axle);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(st.r0, st.r0, uB - uA - 2 * D.bracket_m, D.axleSides), mechM); tube.rotation.z = Math.PI / 2; tube.userData.keep = true; axle.add(tube);
    for (const s of [-1, 1]) g.add(localBox(f, s < 0 ? [uA, uA + D.bracket_m] : [uB - D.bracket_m, uB], [st.ax[0] - st.r0, st.ax[0] + st.r0], [st.ax[1] - st.r0, B.z[1] - sh], mechM));
    const head = new THREE.Mesh(new THREE.CylinderGeometry(st.r0 * D.motorHead, st.r0 * D.motorHead, D.bracket_m, D.axleSides), motorM); head.rotation.z = Math.PI / 2; head.rotation.y = 0; const hw = new THREE.Group(); hw.position.copy(f.at(uB - D.bracket_m * 1.5, st.ax[0], st.ax[1])); hw.rotation.y = f.rotY; hw.add(head); g.add(hw);
    const X = f.U.clone().normalize(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), m4 = new THREE.Matrix4(), Vn = f.V.clone().normalize();
    const o = { it, t: 0, target: 0, views: new Set(), draw() {
      const c = curtain(it, C, this.t); this.c = c;
      for (let i = 0; i < N; i++) {
        const l0 = c.bar + i * c.pitch, l1 = Math.min(l0 + c.pitch, c.T), A = c.at(l0), E = c.at(l1), dv = E[0] - A[0], dz = E[1] - A[1], L = Math.hypot(dv, dz) || 1e-4;
        Y.copy(Vn).multiplyScalar(dv / L); Y.y += dz / L; Z.crossVectors(X, Y);
        m4.makeBasis(X, Y, Z).scale(new THREE.Vector3(sw, L * D.slatFill, c.th * D.slatFill)).setPosition(f.at(0, (A[0] + E[0]) / 2, (A[1] + E[1]) / 2)); slats.setMatrixAt(i, m4);
      }
      slats.instanceMatrix.needsUpdate = true; slats.boundingSphere = null; slats.boundingBox = null;
      const b0 = c.at(0); bar.position.copy(f.at(0, b0[0], b0[1] + c.bar / 2)); tube.rotation.x = c.angle;
      for (const v of this.views) if (v.isConnected || !v._seen) { v._seen ||= v.isConnected; v._draw(); } else this.views.delete(v);
    } };
    // one motor speed: seconds of a full run from the turns of the axle
    o.seconds = Math.max(D.minSeconds, Math.abs(curtain(it, C, 1).turns - st.turns) / S.motorRpm * 60 / D.speedUp);
    o.toggle = () => { o.target = o.target ? 0 : 1; o.drag = false; viewer.invalidate(); return o.target; }; o.set = (t) => { o.t = o.target = t; o.draw(); viewer.invalidate(); };
    o.draw(); shutters.push(o);
    const FIT = it.shutter, meta = { name: `תריס גלילה ${it.id}`, status: 'provisional',
      rows: [['שלב', sl.label], ['רוחב × גובה', `${cm(it.width_m)} × ${cm(z[1] - z[0])}`], ['קוטר הגליל כשהתריס פתוח', cm(FIT.roll_d_m)], ['ארגז (גובה × עומק)', `${cm(B.height_m)} × ${cm(B.depth_m)}`], ['מרווח מסביב לגליל', `${cm(FIT.clear_m)} – ${FIT.fits ? 'נכנס' : 'לא נכנס'}`], ['כיסי בדיקה לכל שלב', FIT.types.map(x => `${x.slat}: ${x.widthOk ? cm(x.clear_m) : 'רחב מדי לשלב'}`).join(' · ')]],
      note: `לחיצה פותחת וסוגרת. ${S.source}. חלון עם תריס: ${S.idsSource}.` };
    meta.rows[5][0] = 'מרווח לפי סוג שלב';
    const item = add(g, it, 'shutters', 'finishes', `SH-${it.id}`, meta); hooks[`SB-${it.id}${it.variant?.show === 'changed' ? '~' + it.variant.change : ''}`] = o; hookUp(item, o);
  }
  function hookUp(item, o) {
    Object.assign(item.meta, { onClick: o.toggle, toggleState: () => o.target, toggleSettled: () => o.t === o.target, panel: () => sectionCard(o, C, D) });
  }
  for (const i of registry.items) if (i.tags.layer === 'shutterBoxes' && hooks[i.meta.id]) hookUp(i, hooks[i.meta.id]);
  viewer.updaters.push((dt) => {
    let active = false;
    for (const s of shutters) {
      if (s.t === s.target) continue;
      const d = dt / s.seconds; s.t = s.target > s.t ? Math.min(1, s.t + d) : Math.max(0, s.t - d); s.draw(); active = true;
    }
    return active;
  });
  const setAll = (t) => { for (const s of shutters) s.target = t; viewer.invalidate(); };
  return { shutters, setAll };
}

// the section through the box and the curtain – drawn from the same path as the model, with a slider
function sectionCard(o, C, D) {
  const el = document.createElement('div'); el.className = 'shcard';
  const cv = document.createElement('canvas'), rg = document.createElement('input'), tx = document.createElement('div'), bt = document.createElement('button');
  rg.type = 'range'; rg.min = 0; rg.max = 100; rg.setAttribute('aria-label', 'מצב התריס'); bt.className = 'primary'; tx.className = 'muted';
  el.append(bt, rg, cv, tx); const it = o.it, B = it.box, K = D.card;
  rg.addEventListener('input', () => o.set(rg.value / 100)); bt.addEventListener('click', () => { o.toggle(); el._draw(); });
  const margin = K.margin_m, v0 = Math.min(B.v[0], it.wallV[0]) - margin, v1 = B.v[1] + margin, z1 = B.z[1] + margin, z0 = B.z[0] - K.below_m, dpr = Math.min(2, window.devicePixelRatio || 1), s = K.width_px / (v1 - v0);
  cv.width = K.width_px * dpr; cv.height = (z1 - z0) * s * dpr; cv.style.width = '100%'; cv.style.maxWidth = `${K.width_px}px`;
  const x = cv.getContext('2d'), X = (v) => (v - v0) * s, Y = (z) => (z1 - z) * s;
  const rect = (a, b, c, d, col) => { x.fillStyle = col; x.fillRect(X(Math.min(a, b)), Y(Math.max(c, d)), Math.abs(b - a) * s, Math.abs(d - c) * s); };
  el._draw = () => {
    const c = o.c, sh = C.box.shell_m, a = B.slotV - C.box.slot_m / 2, b = B.slotV + C.box.slot_m / 2;
    x.setTransform(dpr, 0, 0, dpr, 0, 0); x.fillStyle = K.bg; x.fillRect(0, 0, cv.width, cv.height);
    rect(B.v[0], B.v[1], B.z[1], z1, K.wall);
    for (const r of [[B.v[0], B.v[1], B.z[1] - sh, B.z[1]], [B.v[0], B.v[0] + sh, ...B.z], [B.v[1] - sh, B.v[1], ...B.z], [B.v[0], a, B.z[0], B.z[0] + sh], [b, B.v[1], B.z[0], B.z[0] + sh]]) rect(...r, K.shell);
    rect(it.frameV[0], it.frameV[1], it.zRel[1] - C.frame.profile_m, it.zRel[1], K.frame); const vm = (it.frameV[0] + it.frameV[1]) / 2; rect(vm - 0.01, vm + 0.01, z0, it.zRel[1] - C.frame.profile_m, K.glass);
    x.strokeStyle = K.slat; x.lineWidth = Math.max(1, c.th * s * D.slatFill * 0.8); x.lineJoin = 'round'; x.setLineDash([c.pitch * s * 0.88, c.pitch * s * 0.12]); x.beginPath(); const n = 600; for (let i = 0; i <= n; i++) { const p = c.at(c.bar + (c.T - c.bar) * i / n); i ? x.lineTo(X(p[0]), Y(p[1])) : x.moveTo(X(p[0]), Y(p[1])); } x.stroke(); x.setLineDash([]);
    const q = c.at(0); rect(q[0] - c.th / 2, q[0] + c.th / 2, q[1], q[1] + c.bar, K.bar);
    x.fillStyle = K.axle; x.beginPath(); x.arc(X(c.ax[0]), Y(c.ax[1]), c.r0 * s, 0, 7); x.fill(); x.strokeStyle = K.bg; x.lineWidth = 2; x.beginPath(); x.moveTo(X(c.ax[0]), Y(c.ax[1])); x.lineTo(X(c.ax[0] + Math.cos(c.angle) * c.r0), Y(c.ax[1] + Math.sin(c.angle) * c.r0)); x.stroke();
    x.fillStyle = K.text; x.font = `${K.font_px}px sans-serif`; x.textBaseline = 'bottom'; x.textAlign = 'left'; x.fillText('פנים', X(B.v[0]) + 2, cv.height / dpr - 4); x.textAlign = 'right'; x.fillText('חוץ', X(B.v[1]) - 2, cv.height / dpr - 4);
    if (document.activeElement !== rg || o.t !== o.target) rg.value = Math.round(o.t * 100); bt.textContent = o.target ? 'סגירת התריס' : 'פתיחת התריס';
    tx.textContent = `קוטר הגליל עכשיו ${(c.r * 200).toFixed(1)} ס"מ · ${c.turns.toFixed(1)} סיבובים`;
  };
  o.views.add(el); el._draw(); return el;
}
