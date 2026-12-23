import * as THREE from 'three';

// Windows and doors (data/architecture/openings.json, tools/extract_openings.py): the architect's Revit families placed on
// their walls. Position, width, sill / head from the data; the frame / leaf profiles are display constants (display.openings)
// until the window schedule / design document gives them. Built in the "finishes" step.
export function buildOpenings(ctx) {
  const { data, coords, registry, scene, materials, display } = ctx;
  const OP = data.openings?.openings; if (!OP) return null;
  const D = display.openings; const DF = display.framing;
  const frameM = materials.get('windowFrame'), glassM = materials.get('glass'), leafM = materials.get('doorLeaf');
  const FLOOR = { unit: 'יחידת דיור', ground: 'קומת קרקע', first: "קומה א'" };
  const KIND = { window: 'חלון', vitrine: 'ויטרינה', sliding: 'חלון הזזה', door: 'דלת' };
  const leaves = (name) => (/תלת/.test(name) ? 3 : /דו/.test(name) ? 2 : 1);
  const boxAt = (g, mat, w, h, d, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m); return m;
  };
  let n = 0;
  for (const o of OP) {
    const W = o.width_m, Hh = o.headRel - o.sillRel; if (!(W > 0 && Hh > 0)) continue;
    const depth = o.hostThickness_m || D.defaultWallDepth_m;
    const g = new THREE.Group();   // local: x along the wall, y up from the sill, z across the wall
    const f = D.frame_m, fd = Math.min(D.frameDepth_m, depth);
    if (o.kind === 'door') {
      boxAt(g, frameM, f, Hh, fd, -W / 2 + f / 2, Hh / 2, 0); boxAt(g, frameM, f, Hh, fd, W / 2 - f / 2, Hh / 2, 0); boxAt(g, frameM, W, f, fd, 0, Hh - f / 2, 0);
      boxAt(g, leafM, W - 2 * f, Hh - f, D.doorLeaf_m, 0, (Hh - f) / 2, 0);
    } else {
      boxAt(g, frameM, f, Hh, fd, -W / 2 + f / 2, Hh / 2, 0); boxAt(g, frameM, f, Hh, fd, W / 2 - f / 2, Hh / 2, 0);
      boxAt(g, frameM, W, f, fd, 0, f / 2, 0); boxAt(g, frameM, W, f, fd, 0, Hh - f / 2, 0);
      const k = leaves(o.name);
      for (let i = 1; i < k; i++) boxAt(g, frameM, D.mullion_m, Hh - 2 * f, fd, -W / 2 + (W * i) / k, Hh / 2, 0);
      boxAt(g, glassM, W - 2 * f, Hh - 2 * f, D.glass_m, 0, Hh / 2, 0);
    }
    // place: origin at the opening centre on the sill, x = wall axis, z = its normal (right-handed with y up)
    const [x0, z0] = coords.xz(...o.centerITM);
    const [x1, z1] = coords.xz(o.centerITM[0] + o.axisITM[0], o.centerITM[1] + o.axisITM[1]);
    const ax = new THREE.Vector3(x1 - x0, 0, z1 - z0).normalize(), up = new THREE.Vector3(0, 1, 0);
    const nz = new THREE.Vector3().crossVectors(ax, up);
    const M = new THREE.Matrix4().makeBasis(ax, up, nz); M.setPosition(x0, o.sillRel, z0);
    g.applyMatrix4(M);
    // no outline box: the axis-aligned BoxHelper drew a skewed yellow frame on the turned walls (Avihai 11.12.2026) – status stays in the panel
    const abs = (rel) => coords.fmtH(coords.H0 + rel);
    registry.add(g, { floor: o.floor, system: 'finishes', stage: 'finishes', layer: o.kind === 'door' ? 'doors' : 'windows' }, {
      name: `${KIND[o.kind] || o.kind} ${o.id} – ${o.name}`, status: o.status,
      rows: [['קומה', FLOOR[o.floor] || o.floor], ['רוחב × גובה', `${Math.round(W * 100)} × ${Math.round(Hh * 100)} ס"מ`],
        ['U.K / O.K (מהרצפה הגמורה)', `${o.UK_cm} / ${o.OK_cm} ס"מ`], ['אדן / משקוף (מוחלט)', `${abs(o.sillRel)} / ${abs(o.headRel)}`],
        ['קיר', o.host ? `${o.host} (בטון, ${Math.round(o.hostThickness_m * 100)} ס"מ) – אדן ומשקוף בטון` : 'קיר בלוקים / אחר (שלב 4)'], ['מזהה Revit', o.revitId]],
      note: [o.note, 'פרופיל המסגרת / הכנף – קבוע תצוגה עד שיגיע מפרט החלונות.'].filter(Boolean).join(' '), source: o.source,
    });
    scene.add(g); n++;
  }
  return { count: n };
}

// Steel frames of the mamad window / door (Avihai's edit-mode note ק15): set in the formwork and cast with the walls, so they
// are part of the skeleton (step of the walls). The opening = the gap between the walls of the structural sheet
// (openings.json castFrame, tools/extract_openings.py); the frame profile is a display constant (display.openings.frame_m)
// until the approved shelter plan gives it. The leaves stay with the windows / doors (finishes – on hold).
export function buildMamadFrames(ctx) {
  const { data, coords, registry, scene, materials, display } = ctx;
  const OP = (data.openings?.openings || []).filter(o => o.castFrame); if (!OP.length) return null;
  const f = display.openings.frame_m, steel = materials.get('steelFrame'), DF = display.framing;
  const toV = ([E, N]) => { const [x, z] = coords.xz(E, N); return new THREE.Vector2(x, -z); };
  const prism = (ring, zBot, zTop) => {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(ring.map(toV)), { depth: zTop - zBot, bevelEnabled: false });
    g.rotateX(-Math.PI / 2); g.translate(0, zBot, 0);
    const m = new THREE.Mesh(g, steel); m.castShadow = m.receiveShadow = true; return m;
  };
  const lerp = (p, q, k) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
  for (const o of OP) {
    const C = o.castFrame, [P0, P1, P2, P3] = C.ringITM, W = Math.hypot(P1[0] - P0[0], P1[1] - P0[1]), k = f / W;
    const g = new THREE.Group();
    // jambs – slotted where a steel leaf slides through them into its niche in the wall (data/architecture/mamad.json, 23.12.2026)
    const N = data.mamad?.window?.id === o.id ? data.mamad.window : null;
    const across = (n) => {   // the niche mouth as a range across the frame (0 at the P0-P1 face, 1 at P3-P2) and in level
      const w = [P3[0] - P0[0], P3[1] - P0[1]], L2 = w[0] ** 2 + w[1] ** 2;
      const r = n.v.map(v => ((N.originITM[0] + N.vITM[0] * v - P0[0]) * w[0] + (N.originITM[1] + N.vITM[1] * v - P0[1]) * w[1]) / L2).sort((x, y) => x - y);
      return { r, z: n.zRel };
    };
    const jamb = (a, b, c, d, n) => {   // a-b inner face … d-c outer face
      if (!n) { g.add(prism([a, b, c, d], C.bottomRel, C.topRel)); return; }
      const { r: [t0, t1], z } = across(n), z0 = Math.max(z[0], C.bottomRel), z1 = Math.min(z[1], C.topRel - f);
      const part = (s0, s1, lo, hi) => { if (s1 - s0 > 1e-4 && hi - lo > 1e-4) g.add(prism([lerp(a, d, s0), lerp(b, c, s0), lerp(b, c, s1), lerp(a, d, s1)], lo, hi)); };
      part(0, t0, C.bottomRel, C.topRel); part(t1, 1, C.bottomRel, C.topRel); part(t0, t1, C.bottomRel, z0); part(t0, t1, z1, C.topRel);
    };
    // the niche on each side of the opening: by its distance to the jamb
    const uAt = (p) => (p[0] - (N?.originITM[0] ?? 0)) * (N?.uITM[0] ?? 0) + (p[1] - (N?.originITM[1] ?? 0)) * (N?.uITM[1] ?? 0);
    const side = (p) => N?.niches.reduce((m, n) => { const e = Math.min(...n.u.map(u => Math.abs(u - uAt(p)))); return !m || e < m.e ? { e, n } : m; }, null)?.n;
    jamb(P0, lerp(P0, P1, k), lerp(P3, P2, k), P3, side(P0));
    jamb(lerp(P0, P1, 1 - k), P1, P2, lerp(P3, P2, 1 - k), side(P1));
    g.add(prism(C.ringITM, C.topRel - f, C.topRel));                                                  // head
    if (o.kind !== 'door') g.add(prism(C.ringITM, C.bottomRel, C.bottomRel + f));                    // sill
    if (C.pocketITM) g.add(prism(C.pocketITM, C.bottomRel, C.topRel));                               // shutter pocket (steel box)
    const abs = (rel) => coords.fmtH(coords.H0 + rel);
    if (C.leafParkITM) {   // the stretch of wall the sliding leaf parks on: continuous concrete, no electrical / plumbing
      const pz = prism(C.leafParkITM, C.bottomRel, C.topRel); pz.material = new THREE.MeshBasicMaterial({ color: display.openings.leafParkColor, transparent: true, opacity: 0.35, depthWrite: false });
      pz.castShadow = pz.receiveShadow = false; pz.renderOrder = 5; pz.scale.set(1, 1, 1); g.add(pz);
    }
    const hostW = (data.floorGround?.walls || []).find(w => w.id === o.host);
    registry.add(g, { floor: o.floor, system: 'structure', stage: 'walls', layer: 'mamadFrames', ...(hostW?.mamad ? { step: 'groundCeiling' } : {}) }, {
      id: o.id, name: `משקוף ${o.kind === 'door' ? 'דלת' : 'חלון'} ממ"ד ${o.id} (נוצק בקיר ${o.host})`, status: 'approx',
      rows: [['פתח בבטון (K-21)', `${Math.round(C.width_m * 100)} ס"מ`], ...(C.pocketWidth_m ? [['מזה כיס תריס ההדף', `${Math.round(C.pocketWidth_m * 100)} ס"מ`]] : []),
        ['תחתית / ראש', `${abs(C.bottomRel)} / ${abs(C.topRel)}`], ['משפחת Revit', `${o.name} – ${Math.round(o.width_m * 100)} ס"מ`], ['קיר', `${o.host} (${Math.round(o.hostThickness_m * 100)} ס"מ)`],
        ...(C.leafParkITM ? [['חניית הכנף', `${Math.round(C.leafPark_m * 100)} ס"מ קיר רציף ${C.leafParkWallOk ? '✓' : '✗'} – בלי חשמל וצנרת`]] : [])],
      note: C.note, source: o.source,
    });
    scene.add(g);
  }
  // the sleeves, the leaves and the niches: js/geometry/mamad.js (data/architecture/mamad.json)
  return { count: OP.length };
}
