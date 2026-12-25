import * as THREE from 'three';
import { curtain, buildMech, ventShare } from './shutterMech.js';
import { buildShutterLight } from './shutterLight.js';
import { sectionCard } from '../ui/shutterCard.js';

// Windows, stone sills (coping), door frames and roller shutters – data/architecture/windows.json (tools/derive_windows.py) and
// the profiles of data/config/windows.json. Layer subject "חלונות". No dimensions here. The mechanism: js/geometry/shutterMech.js.
// Shutter: every slat follows one path – up the rails to the slot of the box, straight to the roll, then an Archimedes
// spiral around the axle (radius after a length l of curtain = sqrt(r0² + t·l/π)) – so the roll grows as it is really wound.
// It runs from its switch (js/tools/control.js), and for now also from a click on the shutter or its box (Avihai 24.12.2026); the info card shows the section through the box, live.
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
export function shutterBoxShell(coords, it, cfg, u, mat, coverMat, openEnd = -1) {   // openEnd: 0 / 1 – leave that end open (the cut in js/tools/shutterView.js)
  const f = localFrame(coords, it), B = it.box, s = cfg.box.shell_m, g = new THREE.Group(), [v0, v1] = B.v, [z0, z1] = B.z, a = B.slotV - cfg.box.slot_m / 2, b = B.slotV + cfg.box.slot_m / 2;
  g.add(localBox(f, u, [v0, v1], [z1 - s, z1], mat));
  if (openEnd !== 0) g.add(localBox(f, [u[0], u[0] + s], [v0, v1], [z0, z1 - s], mat));
  if (openEnd !== 1) g.add(localBox(f, [u[1] - s, u[1]], [v0, v1], [z0, z1 - s], mat));
  const w = [u[0] + s, u[1] - s];
  g.add(localBox(f, w, [v1 - s, v1], [z0, z1 - s], mat), localBox(f, w, [b, v1 - s], [z0, z0 + s], mat), localBox(f, w, [v0 + s, a], [z0, z0 + s], mat));
  const c = localBox(f, w, [v0, v0 + s], [z0, z1 - s], coverMat); c.castShadow = false; g.add(c);
  return g;
}

export function buildWindows(ctx) {
  const { data, coords, registry, scene, materials, display, viewer } = ctx;
  const W = data.windows, C = data.windowsCfg; if (!W || !C) return null;
  const D = display.windows, M = (n) => materials.get(n), abs = (r) => coords.fmtH(coords.H0 + r), cm = (m) => `${+(m * 100).toFixed(1)} ס"מ`;
  const frameM = M('windowFrame'), glassM = M('glass'), stoneM = M('windowCoping'), doorM = M('doorFrame'), slatM = M('shutterSlat'), mechM = M('shutterMech');
  const see = mechM.clone(); Object.assign(see, { transparent: true, opacity: D.axleOpacity, depthWrite: false, side: THREE.DoubleSide });
  const mats = { slat: slatM, mech: mechM, axleSee: see, motor: M('shutterMotor'), motorBody: M('shutterMotorBody'), strap: M('shutterStrap'), cable: M('shutterCable') };
  // the look into the box: the same colours, lit a little from within – the box is in the shade
  mats.view = Object.fromEntries(Object.entries(mats).map(([n, m]) => [n, Object.assign(m.clone(), { emissive: m.color.clone(), emissiveIntensity: /^motor/.test(n) ? D.view.partGlow : D.view.glow })]));
  const motors = (data.electricalShutters?.circuits || []).flatMap(c => c.motors.map(m => ({ ...m, circuit: c, junction: data.electricalShutters.junction.insetFromInnerFace_m })));
  const KIND = { window: 'חלון', sliding: 'חלון הזזה', vitrine: 'ויטרינה', door: 'דלת' };
  const shutters = [], movers = [], hooks = {};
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
    const op = it.open, T = op?.track, Q = D.track;
    ring(gf, f, [-h, h], z, fv, p, frameM, !!T);
    add(gf, it, 'windowFrames', 'walls', `WF-${it.id}`, { name: `מסגרת ${name}`, status: it.status, rows: [['פתח בבלוק / בבטון (רוחב)', cm(it.width_m)], ['מסגרת (רוחב × גובה)', `${cm(it.width_m)} × ${cm(z[1] - z[0])}`], ['אדן / משקוף עליון', `${abs(it.sillRel)} / ${abs(it.headRel)}`], ['בקיר', it.wall ?? '—'], ...(it.fixed ? [['סוג', 'חלון קבוע']] : [])], note: [C.frame.source + '.', it.blockedSill?.note].filter(Boolean).join(' ') });
    // leaves: side by side on their own tracks (sliding), one pane when fixed
    const all = new THREE.Group(), a = -h + p, w = 2 * h - 2 * p, n = it.fixed ? 1 : it.leaves, zi = [T ? z[0] - Q.sink_m : z[0] + p, z[1] - p], lw = (w + (n - 1) * lp) / n, band = (fv[1] - fv[0]) / n;
    // the track of a vitrine, sunk in the floor build-up: its top is level with the tiles, one groove for every leaf, a bed down to the concrete
    if (T) {
      const g = new THREE.Group(), l = Q.lip_m; g.add(localBox(f, [-h, h], fv, [T.z[0], T.z[1] - Q.groove_m], frameM));
      for (let i = 0; i <= n; i++) { const c = Math.min(fv[1] - l, Math.max(fv[0], fv[0] + i * band - l / 2)); g.add(localBox(f, [-h, h], [c, c + l], [T.z[1] - Q.groove_m, T.z[1]], frameM)); }
      g.add(localBox(f, [-h, h], fv, T.bed, M('leanConcrete')));
      add(g, it, 'windowTracks', 'walls', `WT-${it.id}`, { name: `מסילה שקועה ברצפה ${it.id}`, status: 'provisional', rows: [['ראש המסילה', `${abs(T.z[1])}, בגובה הריצוף בפנים`], ['עומק × רוחב', `${cm(T.z[1] - T.z[0])} × ${cm(fv[1] - fv[0])}`], ['מקום עד הבטון', cm(T.z[1] - T.bed[0])], ['מרווח לריצוף בחוץ', cm(T.tileGap_m)], ['מסילות', String(n)]],
        note: `קודם המסילה, ואחריה הריצוף עד אליה משני הצדדים. האריחים לא עוברים מתחתיה. ${C.opening.slide.trackSource}. חסר: ניקוז מים מהמסילה החוצה.` });
    }
    const moving = [];
    for (let i = 0; i < n; i++) {
      const gl = new THREE.Group(); all.add(gl); gl.userData.keep = true;
      const u0 = a + i * (lw - lp), d = Math.min(C.frame.leafDepth_m, band), vc = n > 1 ? fv[0] + (i + 0.5) * band : (fv[0] + fv[1]) / 2, k = it.fixed ? 0 : lp;
      if (!it.fixed) ring(gl, f, [u0, u0 + lw], zi, [vc - d / 2, vc + d / 2], lp, frameM);
      const gm = localBox(f, [u0 + k, u0 + lw - k], [vc - C.frame.glass_m / 2, vc + C.frame.glass_m / 2], [zi[0] + k, zi[1] - k], glassM); gm.castShadow = false; gl.add(gm); if (op) for (const m of gl.children) m.userData.keep = true;   // the leaf moves as one: not merged (js/core/compact.js)
      if (op?.type === 'slide') { const s = (op.side > 0 ? n - 1 - i : -i) * (lw - lp); if (s) moving.push({ g: gl, shift: f.U.clone().multiplyScalar(s) }); }
      if (op?.type === 'hinge') { const at = f.at(op.side * (h - p), fv[0], 0); for (const m of gl.children) m.position.sub(at); gl.position.copy(at); const d = f.U.clone().multiplyScalar(-op.side); moving.push({ g: gl, turn: Math.sign(d.cross(f.V.clone().negate()).y) * THREE.MathUtils.degToRad(op.deg) }); }
    }
    const leafItem = add(all, it, 'windowLeaves', 'finishes', `WL-${it.id}`, { name: it.fixed ? `זכוכית ${name} (קבוע)` : `כנפיים וזכוכית ${name}`, status: it.ownerChange ? 'provisional' : it.status, rows: [['כנפיים', it.fixed ? 'אין, חלון קבוע' : String(n)], ...(op ? [['פתיחה', op.type === 'slide' ? 'נגררת על מסילה' : 'על ציר, לצד, פנימה'], ...(op.clear_m ? [['מעבר פתוח', cm(op.clear_m)]] : []), ['צד הפתיחה', 'לא מופיע בתוכניות, הנחה']] : [])], note: `${op ? 'לחיצה פותחת וסוגרת. ' : ''}${it.ownerChange ? op.source + '. ' : ''}${C.frame.source}` });
    if (moving.length) {
      const m = { it, item: leafItem, f, t: 0, target: 0, parts: moving.map(q => ({ ...q, home: q.g.position.clone() })), draw() { const k = this.t * this.t * (3 - 2 * this.t); for (const q of this.parts) if (q.shift) q.g.position.copy(q.home).addScaledVector(q.shift, k); else q.g.rotation.y = q.turn * k; } };
      m.toggle = () => { m.target = m.target ? 0 : 1; viewer.invalidate(); return m.target; }; m.set = (t) => { m.t = m.target = t; m.draw(); viewer.invalidate(); };
      movers.push(m); Object.assign(leafItem.meta, { onClick: m.toggle, toggleState: () => m.target, toggleSettled: () => m.t === m.target });
    }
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
    // motor side and cable entry: the end of the box nearest to its switch (data/electrical/shutters.json)
    const g = new THREE.Group(), power = motors.find(m => m.window === it.id && (!m.variant || m.variant.show === it.variant?.show)), side = power?.side || 1, entry = power && coords.toLocal(...power.boxITM);
    const o = { it, power, t: 0, target: 0, k: it.shutter, views: new Set(), cfg: C, D, f, H0: coords.H0, mats, group: g,
      build(opt = {}) { this.mech?.dispose(); this.opt = opt; this.mech = buildMech({ f, it, cfg: C, D, mats, k: this.k, side, entry, ...opt }); g.add(this.mech.g); g.traverse(m => { m.userData.component = this.item; }); this.draw(); },
      draw() { this.c = curtain(it, C, this.t, this.k); this.mech.draw(this.c); for (const v of this.views) if (v.isConnected || !v._seen) { v._seen ||= v.isConnected; v._draw(); } else this.views.delete(v); },
      setType(id) { this.k = it.shutter.types.find(x => x.slat === id) || it.shutter; this.time(); this.build(this.opt); viewer.invalidate(); },
      // one motor speed: seconds of a full run from the turns of the axle; the model runs speedUp times faster
      time() { this.real = Math.abs(curtain(it, C, 1, this.k).turns - curtain(it, C, 0, this.k).turns) / S.motorRpm * 60; this.seconds = Math.max(D.minSeconds, this.real / D.speedUp); } };
    // closed -> rays of light between the slats, a stop -> open -> closed
    o.vent = () => ventShare(it, C, o.k); o.next = () => (o.target < 1e-6 ? o.vent() : o.target < 1 ? 1 : 0); o.at = (x) => (x <= 0 ? 0 : o.vent() + (1 - o.vent()) * x);
    o.toggle = () => { o.target = o.next(); viewer.invalidate(); return o.target; }; o.set = (t) => { o.t = o.target = t; o.draw(); viewer.invalidate(); };
    o.time(); o.build(); shutters.push(o);
    const FIT = it.shutter, meta = { name: `תריס גלילה ${it.id}`, status: 'provisional',
      rows: [['שלב', sl.label], ['רוחב × גובה', `${cm(it.width_m)} × ${cm(z[1] - z[0])}`], ['קוטר הגליל כשהתריס פתוח', cm(FIT.roll_d_m)], ['ציר', `${cm(FIT.axle_m)}, מתומן`], ['משקל התריס', `${FIT.kg} ק"ג`], ['מנוע', `${FIT.motor_Nm} ניוטון-מטר`], ['ארגז (גובה × עומק)', `${cm(B.height_m)} × ${cm(B.depth_m)}`], ['מרווח מסביב לגליל', `${cm(FIT.clear_m)} – ${FIT.fits ? 'נכנס' : 'לא נכנס'}`], ['מרווח לפי סוג שלב', FIT.types.map(x => `${x.slat}: ${x.widthOk ? cm(x.clear_m) : 'רחב מדי לשלב'}`).join(' · ')]],
      note: `מופעל מהמתג שלו, מלשונית "שליטה", ובינתיים גם בלחיצה על הארגז. ${S.source}. חלון עם תריס: ${S.idsSource}.` };
    const item = add(g, it, 'shutters', 'finishes', `SH-${it.id}`, meta); o.item = item; hooks[`SB-${it.id}${it.variant?.show === 'changed' ? '~' + it.variant.change : ''}`] = o; hookUp(item, o);
  }
  function hookUp(item, o) {
    Object.assign(item.meta, { onClick: o.toggle, toggleState: () => o.target, toggleSettled: () => o.t === o.target, panel: () => sectionCard(o, api) });
  }
  for (const i of registry.items) if (i.tags.layer === 'shutterBoxes' && hooks[i.meta.id]) hookUp(i, hooks[i.meta.id]);
  viewer.updaters.push((dt) => {
    let active = false;
    for (const m of movers) { if (m.t === m.target) continue; const d = dt / D.leafSeconds; m.t = m.target > m.t ? Math.min(m.target, m.t + d) : Math.max(m.target, m.t - d); m.draw(); active = true; }
    for (const s of shutters) {
      if (s.t === s.target) continue;
      const d = dt / s.seconds; s.t = s.target > s.t ? Math.min(s.target, s.t + d) : Math.max(s.target, s.t - d); s.draw(); active = true;
    }
    return active;
  });
  const api = { shutters, movers, view: null, setAll: (t) => { for (const s of shutters) s.target = t; viewer.invalidate(); } };
  api.light = buildShutterLight(ctx, shutters);
  return api;
}
