import * as THREE from 'three';
import { indoor } from '../core/materials.js';
import { fallAt } from '../../src/tiling/layout.js';

// The sanitary fixtures at the architect's places – data/plumbing/fixtures.json (tools/plumbing/build_fixtures.py): the concealed toilet frame in its niche in
// the block wall, the toilet, the basins, the showers, the bath as an alternative in the long showers, and the pipes from them to the lines that exist. The niche is
// cut by js/geometry/blocks.js. The bodies: data/plumbing/fixture-bodies.json, made in 3D Builds. No dimensions here.
const bytes = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
// the bodies of 3D Builds as meshes at a place (also for the housing units, js/geometry/unitLayout.js): setOf({ group, originITM, alongDir, intoDir, finishRel, mirror, fit, low }, keep)
export function fixtureKit({ data, coords, display, materials }) {
  const W = data.fixtureBodies, D = display.fixtures, up = new THREE.Vector3(0, 1, 0);
  // vanities: x beyond the basin moves with the end of the counter, y at the front with its depth (display.json vanityFit: from where; the design is 2 × halfW long, depth deep)
  const stretch = (A, f, p) => { const F = D.vanityFit; if (!F.parts.includes(p.id.slice(3))) return; for (let i = 0; i < A.count; i++) { const x = A.getX(i), y = A.getY(i); if (Math.abs(x) > F.fromX_m) A.setX(i, x + (x < 0 ? f.x[0] + F.halfW_m : f.x[1] - F.halfW_m)); if (y < -F.fromY_m) A.setY(i, y - (f.depth_m - F.depth_m)); } };
  const boxUV = (g) => { const P = g.attributes.position, N = g.attributes.normal, uv = new Float32Array(P.count * 2); for (let i = 0; i < P.count; i++) { const n = [Math.abs(N.getX(i)), Math.abs(N.getY(i)), Math.abs(N.getZ(i))], q = n[0] > n[1] && n[0] > n[2] ? [P.getZ(i), P.getY(i)] : n[2] > n[1] ? [P.getY(i), P.getX(i)] : [P.getZ(i), P.getX(i)]; uv.set(q, i * 2); } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); };
  // a low room: what stands above low[0] is drawn in, so that its top meets the ceiling low[2] over the floor (made for low[1])
  const lower = (A, [from, top, ceil]) => { for (let i = 0; i < A.count; i++) { const z = A.getZ(i); if (z > from) A.setZ(i, from + (z - from) * (ceil - from) / (top - from)); } };
  // a body, also as its mirror image (turned faces, and hot / cold change sides with it)
  const made = new Map(), mats = new Map();
  const body3 = (p, mir, fit, low) => {   // fit: a vanity made as long and as deep as the counter of the architect – its ends and its front move, the basin and the tap stay
    const k = p.id + mir + (low || '') + (fit ? JSON.stringify(fit) : ''); if (made.has(k)) return made.get(k);
    const g = new THREE.BufferGeometry(), s = (i, v) => (mir && i % 3 === 0 ? -v : v), idx = new Uint16Array(bytes(p.idx)); if (mir) for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(new Int16Array(bytes(p.pos)), (v, i) => s(i, v * W.unit_m)), 3)); if (fit) stretch(g.attributes.position, fit, p); if (low) lower(g.attributes.position, low); g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(new Int8Array(bytes(p.nrm)), (v, i) => s(i, v / 127)), 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    const LK = D.look, ceramic = D.gloss.includes(p.id.replace(/^(vv|vi|gv|gi)_/, 'v_')), kind = p.glass ? 'glass' : p.metal ? 'metal' : p.id.endsWith('_mirror') ? 'mirror' : p.id.endsWith('_glow') ? 'glow' : /_(cab|front)$/.test(p.id) ? 'wood' : ceramic ? 'ceramic' : 'plain';
    if (kind === 'wood') boxUV(g); const mk = kind + p.color;
    if (!mats.has(mk)) mats.set(mk, kind === 'wood' ? indoor(materials.get('vanityOak'), LK.light) : kind === 'glow' ? new THREE.MeshStandardMaterial({ color: p.color, emissive: p.color, emissiveIntensity: LK.glow })
      : indoor(new THREE.MeshPhysicalMaterial({ color: LK[kind].color || p.color, ...LK[kind].m, ...(p.glass ? { transparent: true, depthWrite: false, side: THREE.DoubleSide } : {}) }), LK.light));
    const out = [g, mats.get(mk), p]; made.set(k, out); return out;
  };
  const dir = ([E, N]) => new THREE.Vector3(E, 0, -N).normalize();
  const glassEdge = new THREE.LineBasicMaterial({ color: D.look.glassEdge, transparent: true, opacity: D.look.glassEdgeOpacity });
  const setOf = (s, keep) => {
    const g = new THREE.Group(); for (const p of W.parts) { if (p.group !== s.group || !keep(p.id)) continue; const [geo, mat] = body3(p, s.mirror, s.fit, p.id.endsWith('_fittings') && s.low), m = new THREE.Mesh(geo, mat); m.castShadow = !p.glass; m.receiveShadow = true; g.add(m); if (p.glass) { const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 40), glassEdge); e.userData.keep = true; m.add(e); } }
    const x = dir(s.alongDir); if (s.mirror) x.negate();
    g.applyMatrix4(new THREE.Matrix4().makeBasis(x, dir(s.intoDir), up).setPosition(coords.toLocal(...s.originITM, coords.H0 + s.finishRel))); g.updateMatrixWorld(true); return g;
  };
  return { setOf, dir };
}
export function buildFixtures({ data, coords, registry, scene, display, materials }) {
  const X = data.fixtures, W = data.fixtureBodies; if (!X || !W) return;
  const D = display.fixtures, P = X.product, cm = (m) => `${+(m * 100).toFixed(1)} ס"מ`, up = new THREE.Vector3(0, 1, 0);
  const { setOf, dir } = fixtureKit({ data, coords, display, materials });
  const put = (o, floor, layer, meta) => { scene.add(o); registry.add(o, { floor, system: 'plumbing', stage: 'finishes', step: 'electricalRough', layer }, { status: X.status, ...meta }); };
  const sets = (id, group) => X.sets.find(s => s.id === id && s.group === group), PAN = D.pan, IN_WALL = D.inWall;
  const lines = (pairs, mat) => new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pairs), mat), arrowMat = new THREE.LineBasicMaterial({ color: D.slopeArrow }), closureMat = new THREE.MeshStandardMaterial({ color: D.closure, roughness: 0.95, side: THREE.DoubleSide });
  for (const w of X.wc) {
    const S0 = sets(w.id, 'wc'), CL = X.closure, g = setOf(S0, id => !PAN.includes(id)), pan = setOf(S0, id => PAN.includes(id));
    const T = P.typical, C = X.clashes.filter(c => c.fixture === w.id);
    put(g, w.floor, 'wcFrames', { id: `FR-${w.id}`, name: `מתקן אסלה סמויה: ${w.label}`, kind: 'wcFrame', source: `${w.source} · ${P.name}`,
      rows: [['מתקן', P.name], ['רוחב × גובה × עומק', `${P.width_m * 100} × ${P.height_m * 100} × ${cm(P.depth_m)}`], ['קיר', `${w.wall}, מתחת לחלון ${w.window}`], ['נשאר מאחור', `${cm(w.behind_m)} בלוק`], ['עד אדן החלון', cm(w.underSill_m)],
        ['יציאה לביוב', `${cm(T.drainCentre_m)} מהריצוף (מקובל)`], ['ברגים לאסלה', `${cm(T.bolts_m)} מהריצוף, מרווח ${cm(T.boltSpacing_m)} (מקובל)`], ['צינור הדחה', `${cm(T.flushPipe_m)} מהריצוף (מקובל)`], ...C.map(c => ['התנגשות', `קורה ${c.beam}, ${cm(c.z[1] - c.z[0])} מהריצוף`])],
      note: `המיקום לפי האדריכל. ${P.typicalNote}.` });
    // how the niche is closed before the slabs: plaster on a mesh, over the frame and onto the blocks, open where the parts of the frame come out
    { const n = X.niches.find(c => c.id === `NI-${w.id}`), h = (n.s[1] - n.s[0]) / 2 + CL.overlap_m, sh = new THREE.Shape([[-h, 0], [h, 0], [h, P.height_m + CL.overlap_m], [-h, P.height_m + CL.overlap_m]].map(p => new THREE.Vector2(...p)));
      for (const o of CL.holes) sh.holes.push(new THREE.Path([[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([a, b]) => new THREE.Vector2(o.x + a * o.w / 2, o.z + b * o.h / 2))));
      const e = new THREE.ExtrudeGeometry(sh, { depth: CL.thickness_m, bevelEnabled: false }), m = new THREE.Mesh(e, closureMat), c = new THREE.Group(); m.castShadow = m.receiveShadow = true; const net = []; for (let u = -h; u <= h + 1e-6; u += D.meshStep_m) net.push(new THREE.Vector3(u, 0, 0), new THREE.Vector3(u, P.height_m + CL.overlap_m, 0)); for (let v = 0; v <= P.height_m + CL.overlap_m; v += D.meshStep_m) net.push(new THREE.Vector3(-h, v, 0), new THREE.Vector3(h, v, 0));
      const nl = lines(net, new THREE.LineBasicMaterial({ color: D.meshColor, transparent: true, opacity: D.meshOpacity })); nl.position.z = CL.thickness_m + D.lift_m; c.add(m, nl); const x = dir(S0.alongDir); if (S0.mirror) x.negate(); const out = dir(S0.intoDir).negate();
      c.applyMatrix4(new THREE.Matrix4().makeBasis(x, up, out).setPosition(coords.toLocal(...S0.originITM, coords.H0 + S0.finishRel)));
      put(c, w.floor, 'wcClosure', { id: `CV-${w.id}`, name: `סגירת הגומחה לפני החיפוי: ${w.label}`, kind: 'wcClosure', source: CL.source, rows: [['איך סוגרים', CL.text], ['עובי הטיח', `${cm(CL.thickness_m)} (הנחה)`], ['חפיפה על הבלוקים', `${cm(CL.overlap_m)} (הנחה)`]], note: 'לאשר מול הוראות ההתקנה של Geberit.' }); }
    put(pan, w.floor, 'toilets', { id: `WC-${w.id}`, name: `אסלה תלויה: ${w.label}`, kind: 'toilet', source: w.source, rows: [['רוחב × בליטה מהקיר', `${cm(D.panCard[0])} × ${cm(D.panCard[1])}`], ['גובה המושב', `${cm(D.panCard[2])} מהריצוף (מקובל)`]], note: 'המתאר (36×56) לפי האדריכל. הדגם עוד לא נבחר, הצורה להמחשה.' });
  }
  const shape = (ring, hole) => { const pts = (r) => r.map(([E, N]) => { const [x, z] = coords.xz(E, N); return new THREE.Vector2(x, -z); }), s = new THREE.Shape(pts(ring)); if (hole) s.holes.push(new THREE.Path(pts(hole))); return s; };
  const body = (s, z0, z1) => { const g = new THREE.ExtrudeGeometry(s, { depth: z1 - z0, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, z0, 0); return g; };
  const line = new THREE.LineBasicMaterial({ color: D.edge }), white = new THREE.MeshStandardMaterial({ color: D.basin, roughness: 0.25 }), water = new THREE.MeshStandardMaterial({ color: D.shower, roughness: 0.6, transparent: true, opacity: D.showerOpacity, depthWrite: false }), steel = new THREE.MeshStandardMaterial({ color: D.drain, roughness: 0.4, metalness: 0.5 });
  for (const s of X.showers) {
    const g = new THREE.Group(), geo = body(shape(s.ringITM, s.fall.holeITM), s.z[0], s.z[1] + D.lift_m), F = s.fall, low = (E, N) => fallAt(F, E, N), at = ([E, N], up = 2) => { const [x, z] = coords.xz(E, N); return new THREE.Vector3(x, s.z[1] + low(E, N) + up * D.lift_m, z); };
    { const A = geo.attributes.position, [x0, z0] = coords.xz(0, 0); for (let i = 0; i < A.count; i++) if (A.getY(i) > s.z[1]) A.setY(i, A.getY(i) + low(A.getX(i) - x0, z0 - A.getZ(i))); geo.computeVertexNormals(); }   // the top follows the fall to the drain
    g.add(new THREE.Mesh(geo, water), new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), line));
    // the edge of the floor under the glass, where the shower lies lower than the room: a steel trim
    for (const [p, q] of F.edgesITM) { const top = [p, q].map(([E, N]) => { const [x, z] = coords.xz(E, N); return new THREE.Vector3(x, s.z[1], z); }), bot = [p, q].map(v => at(v, 0)), t = new THREE.BufferGeometry().setFromPoints([top[0], bot[0], bot[1], top[0], bot[1], top[1]]); t.computeVertexNormals(); g.add(new THREE.Mesh(t, new THREE.MeshStandardMaterial({ color: D.drain, roughness: 0.4, metalness: 0.5, side: THREE.DoubleSide }))); }
    const arrows = new THREE.Group(), H = D.slopeHead_m; for (const [p, q] of F.arrowsITM) { const L = Math.hypot(q[0] - p[0], q[1] - p[1]), d = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], w = (k) => at([q[0] - d[0] * H - d[1] * H * k, q[1] - d[1] * H + d[0] * H * k], 4); arrows.add(lines([at(p, 4), at(q, 4), at(q, 4), w(0.5), at(q, 4), w(-0.5)], arrowMat)); }
    const slope = [['שיפוע', `${+(F.slope * 100).toFixed(1)}% לתעלה, ${cm(F.drop_m)} על ${cm(F.run_m)} (הנחה)`], ['תעלה', `צרה, 4.3 ס"מ, אורך ${cm(F.length_m)}`]];
    put(arrows, s.floor, 'showerFalls', { ...(sets(s.id, 'bath') ? { yieldsTo: 'baths' } : {}), id: `SF-${s.id}`, name: `שיפוע הריצוף במקלחת: ${s.label}`, kind: 'showerFall', source: 'אביחי 25.12.2026. אין בתוכניות', rows: [...slope, ['נשאר למילוי בנקודה הנמוכה', cm(F.fillLeft_m)]], note: F.note });
    const kind = X.sets.find(q => q.id === s.id && q.group !== 'bath'), glass = setOf(kind, id => !IN_WALL.includes(id) && (kind.end || !id.startsWith('end_')));
    for (const c of [...glass.children]) g.attach(c);
    put(g, s.floor, 'showers', { ...(sets(s.id, 'bath') ? { yieldsTo: 'baths' } : {}), id: `FX-${s.id}`, name: `מקלחת: ${s.label}`, kind: 'shower', source: s.source, rows: [['מידות', `${Math.round(s.size_m[0] * 100)} × ${Math.round(s.size_m[1] * 100)} ס"מ`], ['זכוכית', kind.group === 'shower_long' ? 'קבועה 120 ס"מ וכניסה פתוחה, גובה 200' : 'פינתי, שתי דלתות הזזה, גובה 200'], ...D.mixerCard[kind.group], ...slope, ['נקודת הביוב', s.drain ? `${s.drain}, לפי יועץ האינסטלציה` : 'אין']], note: s.note });
  }
  for (const s of X.sets.filter(q => q.group === 'bath')) put(setOf(s, id => !IN_WALL.includes(id)), s.floor, 'baths', { id: `BT-${s.id}`, name: `אמבטיה (חלופה למקלחון): ${s.label}`, kind: 'bath', source: '3D Builds', rows: [['מידות', D.bathCard], ['גובה השפה', `${cm(D.bathRim_m)} מהריצוף`], ...D.mixerCard.bath], note: X.bathNote });
  // a basin on a cabinet, two ways in the same place: standing on the counter ("basins") or set into it ("basinsInset", an alternative)
  const vanity = (b, way) => ({ ...sets(b.id, 'basin'), group: `${b.counter ? 'vanity' : 'small'}_${way}`, fit: b.counter ? { x: b.counter.x, depth_m: b.counter.depth_m } : null });
  for (const b of X.basins) for (const [way, layer] of [['vessel', 'basins'], ['inset', 'basinsInset']]) {
    const V = D.vanityCard[way], c = b.counter, size = c ? [c.x[1] - c.x[0], c.depth_m] : D.vanityCard.small;
    put(setOf(vanity(b, way), id => !IN_WALL.includes(id)), b.floor, layer, { ...(way === 'vessel' ? { yieldsTo: 'basinsInset' } : {}), id: `${way === 'vessel' ? 'FX' : 'FI'}-${b.id}`, name: `${V.name}: ${b.label}`, kind: 'basin', source: c ? `${b.source} · ${c.source}` : b.source,
      rows: [['שידה (אורך × עומק)', `${cm(size[0])} × ${cm(size[1])}`], ['המידה לפי', c ? 'קו המשטח של האדריכל' : 'הנחה, האדריכל לא מצייר כאן שידה'], ...V.rows, ['מים', '55 ס"מ מהריצוף, לפי הצעת המים']], note: D.vanityCard.note });
  }
  // the pipes: what stands inside the wall and the floor, and the way to the lines of the water proposal and the points of the consultant
  const pipeMat = Object.fromEntries(Object.entries(D.pipe).map(([k, c]) => [k, new THREE.MeshStandardMaterial({ color: c, roughness: 0.55 })]));
  for (const s of X.sets) {
    const mine = X.pipes.filter(p => p.set === s.id && p.group === s.group), g = setOf(s.group === 'basin' ? vanity(X.basins.find(b => b.id === s.id), 'vessel') : s, id => IN_WALL.includes(id)), bath = s.group === 'bath', w = X.wc.find(q => q.id === s.id), chk = X.wallChecks.filter(c => c.sets.includes(s.id) && c.group === s.group); g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    for (const p of mine) { const Q = p.pts.map(([E, N, z]) => coords.toLocal(E, N, coords.H0 + z)); for (let i = 1; i < Q.length; i++) { const L = Q[i].distanceTo(Q[i - 1]), c = new THREE.Mesh(new THREE.CylinderGeometry(p.D_m / 2, p.D_m / 2, L, 20), pipeMat[p.system]); c.position.copy(Q[i]).add(Q[i - 1]).multiplyScalar(0.5); c.quaternion.setFromUnitVectors(up, Q[i].clone().sub(Q[i - 1]).normalize()); c.castShadow = true; g.attach(c); if (i < Q.length - 1) { const e = new THREE.Mesh(new THREE.SphereGeometry(p.D_m / 2 * D.elbow, 20, 14), pipeMat[p.system]); e.position.copy(Q[i]); g.attach(e); } } }
    const label = w?.label || s.label || X.basins.find(b => b.id === s.id)?.label, what = { wc: 'אסלה', basin: 'כיור', bath: 'אמבטיה' }[s.group] || 'מקלחת';
    put(g, s.floor, bath ? 'baths' : 'fixturePipes', { ...(!bath && sets(s.id, 'bath') ? { yieldsTo: 'baths' } : {}), id: `PI-${s.id}${bath ? '-bath' : ''}`, name: `צנרת ל${what}: ${label}`, kind: 'fixturePipe', source: '3D Builds · data/plumbing/proposal.json (מים) · יועץ האינסטלציה (נקודות הביוב)',
      rows: [...mine.map(p => [p.name, `ø${Math.round(p.D_m * 1000)}`]), ...(w ? [['מתחת למתקן', w.drain.concreteBelow.length ? `בטון (${w.drain.concreteBelow.join(', ')}): הביוב פונה ${cm(w.drain.turn_m)} לחדר בתוך המילוי` : 'רק רצפה']] : []), ...chk.map(c => c.kind === 'concrete' ? ['קיר בטון', `${c.wall}: לתכנן את הצנרת לפני היציקה`] : ['קיר משותף', `${c.wall}, ${cm(c.thickness_m)}. שתי המערכות צריכות ${cm(c.needs_m)}`])], note: X.pipeNote });
  }
  // the frame meets concrete that rises above the floor: solid red, nothing is moved
  for (const c of X.clashes) {
    const w = X.wc.find(q => q.id === c.fixture), n = c.ringITM.length, mid = [0, 1].map(k => c.ringITM.reduce((a, p) => a + p[k], 0) / n), pad = c.ringITM.map(p => { const l = Math.hypot(p[0] - mid[0], p[1] - mid[1]); return [0, 1].map(k => p[k] + (p[k] - mid[k]) / l * D.clashPad_m * 1.5); }), geo = body(shape(pad), c.z[0], c.z[1] + D.clashPad_m), g = new THREE.Group(); g.add(new THREE.Mesh(geo, materials.get('ownerChangeHeld')));
    scene.add(g);
    registry.add(g, { floor: c.floor, system: 'plumbing', stage: 'finishes', step: 'electricalRough', layer: 'wcFrames' }, { id: c.id, name: `מתקן האסלה נופל על קורה ${c.beam} (${w.label})`, kind: 'attention', status: 'attention',
      rows: [['החפיפה', `${cm(c.width_m)} רוחב, ${cm(c.z[1] - c.z[0])} גובה`], ['הקורה בולטת לחדר', cm(Math.max(0, c.intoRoom_m))], ['ראש הקורה', coords.fmtH(coords.H0 + c.beamZ[1])]], note: 'שום דבר לא הוזז. נדרשת החלטה של האדריכל והקונסטרוקטור לפני יציקת הקורה.', source: c.source });
  }
}
