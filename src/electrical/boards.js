import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildLive } from './live.js';

// Every board in the model with its real devices: the cabinet in the pillar, the house, unit 1, unit 2, the pool. A lever moves when a breaker is
// switched, and in the live mode the lamps, the points and the lines show who has power. The logic: src/electrical/live.js, the big picture of a board: js/ui/panelView.js.
export function buildBoards(ctx, add) {
  const { data, coords, registry, scene, viewer } = ctx, C = data.electricalCircuits, D = data.electricalDisplay; if (!C || !D?.cabinet) return null;
  const V = D.circuits.device, K = D.cabinet, W = D.live, UP = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), src = 'data/electrical/circuits.json', note = 'הצעה, לאישור חשמלאי מוסמך. אין תוכנית של מתכנן חשמל.';
  const L = (p) => coords.toLocal(p[0], p[1], p[2]), dir = (n) => new THREE.Vector3(n[0], 0, -n[1]).normalize(), H0 = coords.H0;
  const label = (parent, pos, text) => { const d = document.createElement('div'); d.className = 'lbl el'; d.textContent = text; const o = new CSS2DObject(d); o.position.copy(pos); o.userData.annotation = true; parent.add(o); };
  const out = { live: null, open: null, levers: [], place: {}, spots: {} }; ctx.elSpots = out.spots;   // open(boardId, deviceId): set by the board window

  // where a board stands: the middle of its device plane, and the way it faces
  const place = (b) => {
    const at = (face, n, off, z0, h) => ({ mid: L([face[0] + n[0] * off, face[1] + n[1] * off, z0 + h / 2]), n: dir(n), h });
    if (b.id === 'MDB') { const P = data.electricalSupply.mainPanel; return at(P.faceITM, P.normalITM, P.depth_m - V.recess_m, H0 + P.bottomRel, P.height_m); }
    const u = data.electricalUnits?.units.find(x => x.panel.id === b.id)?.panel; if (u) return at(u.faceITM, u.normalITM, u.depth_m - V.recess_m, u.bottomAbs, u.height_m);
    return b.at && at(b.at.faceITM, b.at.normalITM, b.id === 'PIL' ? 0 : b.box[2] - V.recess_m, b.at.bottomAbs, b.box[1]);
  };
  const where = { PIL: ['site', 'elSupply'], MDB: ['ground', 'elSupply'], 'DB-U1': ['unit', 'elSupply'], 'DB-U2': ['unit', 'elSupply'], 'DB-P': ['site', 'elSupply'], 'DB-PL': ['site', 'elSupply'], 'DB-B': ['site', 'elSupply'] };
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...o });

  for (const b of C.boards) {
    const at = place(b); if (!at) continue; out.place[b.id] = at;
    const g = new THREE.Group(), q = new THREE.Quaternion().setFromUnitVectors(Z, at.n), w0 = b.rowModules * b.module_m, h0 = b.rows * b.rowPitch_m, by = new Map();
    const put = (color, w, h, t, x, y, z) => by.set(color, [...(by.get(color) || []), new THREE.BoxGeometry(w, h, t).translate(x, y, z)]);
    const cells = b.layout.map(e => ({ e, w: e.n * b.module_m - V.gap_m, x: -w0 / 2 + e.m * b.module_m + (e.n * b.module_m - V.gap_m) / 2, y: h0 / 2 - (e.row + 0.5) * b.rowPitch_m }));
    for (const { e, w, x, y } of cells) {
      put(e.kind === 'rcd' ? V.rcd : ['main', 'meter', 'head'].includes(e.kind) ? V.head : V.body, w, V.height_m, V.depth_m, x, y, V.depth_m / 2);
      if (e.cls) put(C.classes[e.cls].color, w, V.stripeH_m, V.depth_m * 0.1, x, y - V.height_m / 2 + V.stripeH_m, V.depth_m * 1.05);
    }
    for (let r = 0; r < b.rows; r++) put(K.backBoard, w0, 0.035, 0.007, 0, h0 / 2 - (r + 0.5) * b.rowPitch_m, 0.002);   // the DIN rail
    if (b.at && b.id !== 'PIL') { const m = new THREE.Mesh(new THREE.BoxGeometry(b.box[0], b.box[1], b.box[2] - V.recess_m), std(D.unitPanelColor)); m.position.copy(at.mid).addScaledVector(at.n, -(b.box[2] - V.recess_m) / 2); m.quaternion.copy(q); g.add(m); label(g, at.mid.clone().addScaledVector(UP, b.box[1] / 2 + D.labelOffset_m / 2), b.name); }
    for (const [color, geos] of by) { const m = new THREE.Mesh(mergeGeometries(geos), std(color)); m.position.copy(at.mid); m.quaternion.copy(q); g.add(m); }
    // the levers and the small lights: one instanced mesh each, moved by the live state
    const sw = cells.filter(c => ['breaker', 'rcd', 'main'].includes(c.e.kind)), lever = new THREE.InstancedMesh(new THREE.BoxGeometry(1, V.leverH_m, V.depth_m * 0.45), std(V.lever), sw.length), led = new THREE.InstancedMesh(new THREE.SphereGeometry(W.ledR_m, 8, 6), new THREE.MeshBasicMaterial({ color: '#fff' }), sw.length);
    for (const m of [lever, led]) { m.position.copy(at.mid); m.quaternion.copy(q); m.userData.keep = true; m.frustumCulled = false; g.add(m); }
    out.levers.push({ b, sw, lever, led }); for (const c of cells) out.spots[c.e.id] = new THREE.Vector3(c.x, c.y, 0).applyQuaternion(q).add(at.mid);
    const [floor, layer] = where[b.id];
    const it = add(g, { floor, system: 'electrical', stage: 'walls', layer, step: 'electricalRough' }, { name: `${b.name}, מבפנים`, kind: 'elBoard', id: `${b.id}-IN`, board: b.id, status: 'provisional', source: src, note,
      rows: [['מעמד', D.circuits.statusLabel], ['מוזן מ', b.fedBy ? `מאז ${b.fedBy}` : 'חברת החשמל'], ...b.head.map(x => [x.name, x.text]), ['מאזים', String(b.breakers)], ['מקום', `${b.used} מודולים בשימוש, ${b.spare} פנויים`], ['הערה', b.note]] });
    it.meta.ownWindow = true; it.meta.onClick = (hit) => { const p = hit.point.clone().sub(at.mid).applyQuaternion(q.clone().invert()), c = cells.find(c => Math.abs(p.x - c.x) < c.w / 2 + 0.002 && Math.abs(p.y - c.y) < b.rowPitch_m / 2); out.open?.(b.id, c?.e.id); };
  }

  // the cabinet in the pillar: sheet-metal box, two doors that open to the street, a warning sign. A tap opens and closes
  const P = C.boards.find(b => b.id === 'PIL'), M = data.electricalSupply?.meterCabinet;
  if (P?.at && M) {
    const n = dir(P.at.normalITM), ax = new THREE.Vector3().crossVectors(UP, n), ring = M.ringITM.map(p => L([...p, H0 + M.bottomRel])), c = ring.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / ring.length);
    const ext = (d) => { const v = ring.map(p => p.clone().sub(c).dot(d)); return Math.max(...v) - Math.min(...v); }, w = ext(ax), dp = ext(n), h = M.topRel - M.bottomRel, t = K.sheet_m, steel = std(K.color, { metalness: 0.55, roughness: 0.42 }), q = new THREE.Quaternion().setFromUnitVectors(Z, n);
    const g = new THREE.Group(); g.position.copy(c).addScaledVector(UP, h / 2); g.quaternion.copy(q);
    const box = (sx, sy, sz, x, y, z, m = steel) => { const o = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); o.position.set(x, y, z); o.castShadow = true; return o; };
    const back = P.at.behindDoor_m, zb = dp / 2 - back - 0.004;
    g.add(box(w, h, t, 0, 0, -dp / 2 + t / 2), box(t, h, dp, -w / 2 + t / 2, 0, 0), box(t, h, dp, w / 2 - t / 2, 0, 0), box(w, t, dp, 0, h / 2 - t / 2, 0), box(w, t, dp, 0, -h / 2 + t / 2, 0));
    g.add(box(w - 4 * t, h * 0.62, t / 2, 0, L([0, 0, P.at.bottomAbs + P.box[1] / 2]).y - g.position.y, zb, std(K.backBoard)));
    const doors = [-1, 1].map(s => { const d = new THREE.Group(); d.position.set(s * w / 2, 0, dp / 2 + t / 2); d.add(box(w / 2 - 0.003, h, t, -s * w / 4, 0, 0)); d.add(box(...K.handle_m, -s * (w / 2 - 0.05), 0, t, std(K.handleColor)));
      if (s > 0) { const tri = new THREE.Shape([new THREE.Vector2(-K.sign_m / 2, 0), new THREE.Vector2(K.sign_m / 2, 0), new THREE.Vector2(0, K.sign_m * 0.87)]), m = new THREE.Mesh(new THREE.ShapeGeometry(tri), std(K.signColor, { side: THREE.DoubleSide })); m.position.set(-s * w / 4, h * 0.22, t / 2 + 0.002); d.add(m); }
      d.traverse(o => { o.userData.keep = true; }); g.add(d); return d; });
    const rise = new THREE.Group(), top = P.at.bottomAbs;   // the three feeders, from where they enter the cabinet up to the board
    for (const [f, dmm] of [[data.electricalSupply.feeder.pts3d[0], data.electricalSupply.feeder.conduits[0].D_mm], ...(data.electricalUnits?.units || []).map(u => [u.feeder.ground3d[0], u.feeder.conduitD_mm])]) { const a = L(f), e = L([f[0], f[1], top]), m = new THREE.Mesh(new THREE.CylinderGeometry(dmm / 2000, dmm / 2000, e.y - a.y, D.radialSegments), std(D.conduitColor)); m.position.copy(a).lerp(e, 0.5); rise.add(m); }
    add(rise, { floor: 'site', system: 'electrical', stage: 'finishes', layer: 'elSupply', step: 'electricalRough' }, { name: 'הקווים בתוך הארון, עד המאזים', kind: 'elRise', id: 'MC-R', status: 'provisional', source: M.source, note });
    label(g, new THREE.Vector3(0, h / 2 + D.labelOffset_m, 0), 'ארון החשמל בפילר');
    let k = 1, target = 1; const pose = () => { doors.forEach((d, i) => { d.rotation.y = (i ? 1 : -1) * k * K.openDeg * Math.PI / 180; }); viewer.invalidate(); }; pose();
    out.pillarDoors = (open = target < 0.5) => { target = open ? 1 : 0; let t0 = null; const step = (ts) => { t0 ??= ts; const d = (ts - t0) / 1000 / K.seconds; t0 = ts; k = target > k ? Math.min(target, k + d) : Math.max(target, k - d); pose(); if (k !== target) requestAnimationFrame(step); }; requestAnimationFrame(step); };
    const it = add(g, { floor: 'site', system: 'electrical', stage: 'finishes', layer: 'electricCabinet', step: 'electricalRough' }, { name: 'ארון החשמל בפילר', id: 'MC', kind: 'elCabinet', board: 'PIL', status: 'provisional', source: M.source,
      rows: [['מה יש בו', 'מונה של חברת החשמל, מפסק ראשי, ומשם 3 קווים נפרדים: לבית, ליחידה 1 וליחידה 2'], ['גובה', `${coords.fmtH(H0 + M.bottomRel)} עד ${coords.fmtH(H0 + M.topRel)}`], ['לחיצה', 'פותחת וסוגרת את הדלתות'], ['לא סופי', 'את הפילר והארון מתכננת חברת החשמל. מידות הארון מסימון בתוכנית הפיתוח']], note: M.note });
    it.meta.onClick = () => out.pillarDoors();
  }

  // ---- the live state in the model
  const zoneLine = {}, PT = Object.fromEntries((data.electricalPoints?.points || []).map(p => [p.id, p])), lineOf = {};
  for (const l of C.lines) for (const id of l.points) { lineOf[id] = l.id; const p = PT[id]; if (p?.type === 'מ') zoneLine[p.zone] ||= l.id; }
  const dead = std(W.dead, { roughness: 0.8 }), lampOff = std(W.lampOff), lampOn = new THREE.MeshBasicMaterial({ color: W.lampOn }), lampWeak = new THREE.MeshBasicMaterial({ color: W.lampWeak }), lampDay = new THREE.MeshBasicMaterial({ color: W.lampDay }), haloC = Object.fromEntries(['halo', 'haloWeak', 'haloDay'].map(k => [k, new THREE.Color(W[k])])), coves = new Set((data.electricalPoints?.zones || []).filter(z => z.cove).map(z => z.id));
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const cx = cv.getContext('2d'), gr = cx.createRadialGradient(32, 32, 2, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); cx.fillStyle = gr; cx.fillRect(0, 0, 64, 64);
  const halo = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ map: new THREE.CanvasTexture(cv), vertexColors: true, size: W.halo_m, transparent: true, opacity: W.haloOpacity, depthWrite: false, blending: THREE.NormalBlending })); halo.name = 'elHalo'; halo.raycast = () => {}; halo.frustumCulled = false; scene.add(halo);
  // the light of a lit room lies on its floor (only in "שליטה")
  const pool = new THREE.Group(); pool.name = 'elLight'; scene.add(pool); const pools = (data.electricalPoints?.zones || []).filter(z => z.floor !== 'site' && z.polyITM?.length > 2).map(z => {
    const at = z.polyITM.map(q => L([...q, H0])), rel = data.electricalPoints.points.find(p => p.zone === z.id)?.floorRel ?? 0, g = new THREE.ShapeGeometry(new THREE.Shape(at.map(q => new THREE.Vector2(q.x, -q.z)))).rotateX(-Math.PI / 2).translate(0, rel + W.poolUp_m, 0);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })); m.raycast = () => {}; m.visible = false; pool.add(m); return { z, m };
  });
  const swap = (it, m) => it.object.traverse(o => { if (!o.isMesh || o.userData.elBox) return; if (m) { o.userData.liveM ??= o.material; o.material = m; } else if (o.userData.liveM) { o.material = o.userData.liveM; delete o.userData.liveM; } });
  let was = false, seen = ''; const mx = new THREE.Matrix4(), col = new THREE.Color();
  const paint = (s) => {
    const A = out.live; if (!A) return; const St = A.state(), on = St.on, { live } = A.now(), k = JSON.stringify(St), lit = s.elLit;
    if (k !== seen) {
      seen = k;
      for (const { sw, lever, led } of out.levers) {
        sw.forEach(({ e, w, x, y }, i) => { const f = A.isOff(e.id), dy = V.leverH_m * 0.62 * (f === 'trip' ? 0 : f ? -1 : 1); mx.makeScale(Math.min(w * 0.7, 0.03), 1, 1).setPosition(x, y + dy, V.depth_m * 1.15); lever.setMatrixAt(i, mx); mx.makeTranslation(x, y - V.height_m * 0.27, V.depth_m * 1.02); led.setMatrixAt(i, mx); led.setColorAt(i, col.set(f === 'trip' ? W.ledTrip : live.has(e.id) ? W.ledOn : W.ledOff)); });
        lever.instanceMatrix.needsUpdate = led.instanceMatrix.needsUpdate = true; if (led.instanceColor) led.instanceColor.needsUpdate = true;
      }
    }
    for (const { z, m } of pools) { const k = W.glow && on && s.elLit?.[z.id]; m.visible = !!k && !!s.floors?.[z.floor]?.visible && data.electricalPoints.points.some(p => p.zone === z.id && p.layer === 'lighting' && live.has(lineOf[p.id])); if (m.visible) { const day = k.includes('d'); m.material.color.set(day ? W.poolDay : W.poolWeak); m.material.opacity = day ? W.poolDayOpacity : W.poolWeakOpacity; } }
    if (!on && !was) { halo.visible = false; return; } was = on; const glow = [], tint = [];
    for (const it of registry.items) {
      const m = it.meta, id = m.kind === 'elLine' ? m.line : m.kind === 'elPoint' ? lineOf[m.id] : m.kind === 'elShutterMotor' ? lineOf[m.switch] : m.kind === 'elCove' ? zoneLine[m.id.replace(/-COVE$/, '')] : null;
      if (!id || !A.N.has(id)) continue; const has = live.has(id), lamp = m.kind === 'elCove' || (m.kind === 'elPoint' && PT[m.id].type === 'מ');
      const z = m.kind === 'elCove' ? m.id.replace(/-COVE$/, '') : PT[m.id]?.zone, mode = !lamp || !has ? '' : lit ? lit[z] || '' : 'wd', cove = m.kind === 'elCove' || PT[m.id]?.role === 'coveFeed';   // weak = the cove; a room without one yet: its lamps, dimmed
      const lamp1 = cove ? (mode.includes('w') ? 'weak' : '') : mode.includes('d') ? 'day' : mode === 'w' && !coves.has(z) ? 'weak' : '';
      swap(it, !on ? null : lamp ? (lamp1 ? (lit && lamp1 === 'day' ? lampDay : lit ? lampWeak : lampOn) : lampOff) : has || m.kind === 'elLine' ? null : dead);   // a cable keeps its colour, with power and without (Avihai: "שינית להם את הצבעים")
      if (on && lamp1 && it.object.visible && m.kind === 'elPoint') { const p = PT[m.id]; glow.push(...L([...p.ITM, p.H - (p.mount === 'ceiling' ? 0.06 : 0)]).toArray()); tint.push(...haloC[!lit ? 'halo' : lamp1 === 'day' ? 'haloDay' : 'haloWeak'].toArray()); }
    }
    halo.visible = W.glow && glow.length > 0; if (halo.visible) { halo.geometry.dispose(); halo.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(glow, 3)).setAttribute('color', new THREE.Float32BufferAttribute(tint, 3)); }
  };
  out.attach = (app) => { out.live = buildLive(C, app.store); ctx.elNow = () => out.live.now(); if (out.live.state().on) app.store.set({ elLive: { ...out.live.state(), on: false } }, { record: false }); registry.onChange(paint); paint(app.store.get()); };
  return out;
}
