import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildLive } from './live.js';
import { lightGroups } from './lights.js';
import { cable, gland, tag } from './conduit.js';
import { DH, picSize, picCell } from './boardPic.js';

// Every board in the model with its real devices: the cabinet in the pillar, the house, unit 1, unit 2, the pool. A lever moves when a breaker is
// switched, and in the live mode the lamps, the points and the lines show who has power. The logic: src/electrical/live.js, the big picture of a board: js/ui/panelView.js.
export function buildBoards(ctx, add) {
  const { data, coords, registry, scene, viewer } = ctx, C = data.electricalCircuits, D = data.electricalDisplay; if (!C || !D?.cabinet) return null;
  const V = D.circuits.device, K = D.cabinet, W = D.live, UP = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), src = 'data/electrical/circuits.json', note = 'הצעה, לאישור חשמלאי מוסמך. אין תוכנית של מתכנן חשמל.';
  const L = (p) => coords.toLocal(p[0], p[1], p[2]), dir = (n) => new THREE.Vector3(n[0], 0, -n[1]).normalize(), H0 = coords.H0;
  const label = (parent, pos, text) => { const d = document.createElement('div'); d.className = 'lbl el'; d.textContent = text; const o = new CSS2DObject(d); o.position.copy(pos); o.userData.annotation = true; parent.add(o); };
  const out = { live: null, open: null, levers: [], place: {}, spots: {} }; ctx.elSpots = out.spots; out.ways = ctx.elLanes?.length;   // open(boardId, deviceId): set by the board window

  // where a board stands: the middle of its device plane, and the way it faces
  const place = (b) => {
    const at = (face, n, off, z0, h) => ({ mid: L([face[0] + n[0] * off, face[1] + n[1] * off, z0 + h / 2]), n: dir(n), h });
    if (b.id === 'MDB') { const P = data.electricalSupply.mainPanel; return at(P.faceITM, P.normalITM, P.depth_m - V.recess_m, H0 + P.bottomRel, P.height_m); }
    const u = data.electricalUnits?.units.find(x => x.panel.id === b.id)?.panel; if (u) return at(u.faceITM, u.normalITM, u.depth_m - V.recess_m, u.bottomAbs, u.height_m);
    return b.at && at(b.at.faceITM, b.at.normalITM, b.id === 'PIL' ? 0 : b.box[2] - V.recess_m, b.at.bottomAbs, b.box[1]);
  };
  const where = { PIL: ['site', 'elSupply'], MDB: ['ground', 'elSupply'], 'DB-F': ['first', 'elSupply'], 'DB-U1': ['unit', 'elSupply'], 'DB-U2': ['unit', 'elSupply'], 'DB-P': ['site', 'elSupply'], 'DB-PL': ['site', 'elSupply'] };
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...o });

  // The front of a board is the same picture as in the board window (Avihai 25.12.2026: "הלוח בשטח לא נראה טוב"), on a body with depth: every device stands out of
  // the plate and its handle moves. The picture fills the front, so the devices are a little larger than real and easy to find
  const FR = D.boardFront, phone = matchMedia('(max-width: 900px)').matches, px = phone ? FR.pxPhone : FR.px, fronts = [];
  for (const b of C.boards) {
    const at = place(b); if (!at) continue; out.place[b.id] = at;
    const g = new THREE.Group(), q = new THREE.Quaternion().setFromUnitVectors(Z, at.n), u = data.electricalUnits?.units.find(x => x.panel.id === b.id)?.panel, MP = data.electricalSupply.mainPanel;
    const [bw, bh, bd] = b.id === 'MDB' ? [MP.width_m, MP.height_m, MP.depth_m] : u ? [u.width_m, u.height_m, u.depth_m] : b.box, [pw, ph] = picSize(b), k = Math.min(bw / pw, bh / ph) * FR.margin, X = (x) => (x - pw / 2) * k, Y = (y) => (ph / 2 - y) * k;
    const cells = b.layout.map(e => { const [x, y, w] = picCell(e); return { e, x: X(x + w / 2), y: Y(y + DH / 2), w: w * k, h: DH * k, px: [x, y, w] }; });
    const cv = document.createElement('canvas'); cv.width = Math.round(pw * px); cv.height = Math.round(ph * px); const cx = cv.getContext('2d'); cx.fillStyle = '#eceff1'; cx.fillRect(0, 0, cv.width, cv.height);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 }), geos = [];
    const uvBox = (w, h, t, x, y, z, [x0, y0, w1, h1]) => { const geo = new THREE.BoxGeometry(w, h, t).translate(x, y, z), uv = geo.attributes.uv, n = geo.attributes.normal, p = geo.attributes.position; for (let i = 0; i < uv.count; i++) { const fx = (p.getX(i) - x) / w + 0.5, fy = 0.5 - (p.getY(i) - y) / h; uv.setXY(i, (x0 + 2 + fx * (w1 - 4)) / pw, 1 - (y0 + 3 + fy * (h1 - 6)) / ph); } return geo; };
    geos.push(uvBox(pw * k, ph * k, 0.006, 0, 0, 0.004, [0, 0, pw, ph])); for (const c of cells) geos.push(uvBox(c.w - 0.001, c.h, FR.device_m, c.x, c.y, FR.device_m / 2, [c.px[0], c.px[1], c.px[2], DH]));
    const front = new THREE.Mesh(mergeGeometries(geos), face); front.castShadow = true; g.add(front); fronts.push({ b, tex, cx, svg: '' });
    const rim = [[bw, FR.rim_m, 0, (bh - FR.rim_m) / 2], [bw, FR.rim_m, 0, -(bh - FR.rim_m) / 2], [FR.rim_m, bh - 2 * FR.rim_m, (bw - FR.rim_m) / 2, 0], [FR.rim_m, bh - 2 * FR.rim_m, -(bw - FR.rim_m) / 2, 0]].map(([w, h, x, y]) => new THREE.BoxGeometry(w, h, FR.device_m).translate(x, y, FR.device_m / 2));
    const back = b.id === 'PIL' ? bd * FR.pillarDepth : b.at ? bd - V.recess_m : 0; if (back) { rim.push(new THREE.BoxGeometry(bw, bh, back).translate(0, 0, -back / 2 - 0.0062)); if (b.id !== 'PIL') label(g, at.mid.clone().addScaledVector(UP, bh / 2 + D.labelOffset_m / 2), b.name); }
    const shell = new THREE.Mesh(mergeGeometries(rim), std(back ? D.unitPanelColor : FR.rim, { metalness: 0.15 })); shell.castShadow = shell.receiveShadow = true; g.add(shell);
    for (const m of [front, shell]) { m.position.copy(at.mid); m.quaternion.copy(q); }
    // the handles: one instanced mesh, moved by the live state, on the handles of the picture
    const sw = cells.filter(c => ['breaker', 'rcd', 'main'].includes(c.e.kind)), lever = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 13 * k, 0.012), std('#fff'), sw.length);
    lever.position.copy(at.mid); lever.quaternion.copy(q); lever.userData.keep = true; lever.frustumCulled = false; g.add(lever);
    out.levers.push({ b, sw, lever, k, Y }); for (const c of cells) out.spots[c.e.id] = new THREE.Vector3(c.x, c.y, 0).applyQuaternion(q).add(at.mid);
    const [floor, layer] = where[b.id];
    const it = add(g, { floor, system: 'electrical', stage: 'walls', layer, step: 'electricalRough' }, { name: `${b.name}, מבפנים`, kind: 'elBoard', id: `${b.id}-IN`, board: b.id, status: 'provisional', source: src, note,
      rows: [['מעמד', D.circuits.statusLabel], ['מוזן מ', b.fedBy ? `מאז ${b.fedBy}` : 'חברת החשמל'], ...b.head.map(x => [x.name, x.text]), ['מאזים', String(b.breakers)], ['מקום', `${b.used} מודולים בשימוש, ${b.spare} פנויים`], ['הערה', b.note]] });
    it.meta.ownWindow = true; it.meta.onClick = (hit) => { const p = hit.point.clone().sub(at.mid).applyQuaternion(q.clone().invert()), c = cells.find(c => Math.abs(p.x - c.x) < c.w / 2 + 0.001 && Math.abs(p.y - c.y) < c.h * 0.7); out.open?.(b.id, c?.e.id); };
  }

  // the cabinet in the pillar: sheet-metal box, two doors that open to the street, a warning sign. A tap opens and closes
  const P = C.boards.find(b => b.id === 'PIL'), M = data.electricalSupply?.meterCabinet;
  if (P?.at && M) {
    const n = dir(P.at.normalITM), ax = new THREE.Vector3().crossVectors(UP, n), ring = M.ringITM.map(p => L([...p, H0 + M.bottomRel])), c = ring.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / ring.length);
    const ext = (d) => { const v = ring.map(p => p.clone().sub(c).dot(d)); return Math.max(...v) - Math.min(...v); }, w = ext(ax), dp = ext(n), h = M.topRel - M.bottomRel, t = K.sheet_m, steel = std(K.color, { metalness: 0.55, roughness: 0.42 }), q = new THREE.Quaternion().setFromUnitVectors(Z, n);
    const g = new THREE.Group(); g.position.copy(c).addScaledVector(UP, h / 2); g.quaternion.copy(q);
    const box = (sx, sy, sz, x, y, z, m = steel) => { const o = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); o.position.set(x, y, z); o.castShadow = true; return o; };
    
    g.add(box(w, h, t, 0, 0, -dp / 2 + t / 2), box(t, h, dp, -w / 2 + t / 2, 0, 0), box(t, h, dp, w / 2 - t / 2, 0, 0), box(w, t, dp, 0, h / 2 - t / 2, 0), box(w, t, dp, 0, -h / 2 + t / 2, 0));
    const doors = [-1, 1].map(s => { const d = new THREE.Group(); d.position.set(s * w / 2, 0, dp / 2 + t / 2); d.add(box(w / 2 - 0.003, h, t, -s * w / 4, 0, 0)); d.add(box(...K.handle_m, -s * (w / 2 - 0.05), 0, t, std(K.handleColor)));
      if (s > 0) { const tri = new THREE.Shape([new THREE.Vector2(-K.sign_m / 2, 0), new THREE.Vector2(K.sign_m / 2, 0), new THREE.Vector2(0, K.sign_m * 0.87)]), m = new THREE.Mesh(new THREE.ShapeGeometry(tri), std(K.signColor, { side: THREE.DoubleSide })); m.position.set(-s * w / 4, h * 0.22, t / 2 + 0.002); d.add(m); }
      d.traverse(o => { o.userData.keep = true; }); g.add(d); return d; });
    // what comes up from the street and the house: every conduit ends in its own gland under the board, its cable goes on into the board, and a tag says where it goes
    const rise = new THREE.Group(), KC = D.conduit, GM = { body: std(KC.gland), nut: std(KC.nut), seal: std(KC.seal), cap: std(KC.cap) }, mid = L([...P.at.faceITM, P.at.bottomAbs]), lim = P.box[0] / 2 - 0.05;
    for (const l of ctx.elLanes || []) {
      const e = l.q[0], x = THREE.MathUtils.clamp(e.clone().sub(mid).dot(ax), -lim, lim), z = Math.min(e.clone().sub(mid).dot(n), -0.045), to = mid.clone().addScaledVector(ax, x).addScaledVector(n, z);
      rise.add(gland(e, UP, l.D, GM, l.spare)); if (!l.spare) { rise.add(cable([e.clone(), e.clone().addScaledVector(UP, l.D * 0.9), to.clone().addScaledVector(UP, -0.05), to.clone().addScaledVector(UP, 0.02)], l.D * 0.4, std(D.cableColor)), gland(to.clone().addScaledVector(UP, -0.012), UP, l.D * 0.62, GM)); }
      rise.add(tag(e.clone().addScaledVector(UP, -0.09 - (l.D < 0.06 ? 0 : 0.05)).addScaledVector(n, l.D / 2 + 0.006).addScaledVector(ax, l.D < 0.06 ? -0.045 : 0), n, l.name, ...KC.tag_m, l.color));
    }
    add(rise, { floor: 'site', system: 'electrical', stage: 'finishes', layer: 'elSupply', step: 'electricalRough' }, { name: 'הקווים בתוך הארון, עד המאזים', kind: 'elRise', id: 'MC-R', status: 'provisional', source: M.source, note });
    label(g, new THREE.Vector3(0, h / 2 + D.labelOffset_m, 0), 'ארון החשמל בפילר');
    let k = 1, target = 1; const pose = () => { doors.forEach((d, i) => { d.rotation.y = (i ? 1 : -1) * k * K.openDeg * Math.PI / 180; }); viewer.invalidate(); }; pose();
    out.pillarDoors = (open = target < 0.5) => { target = open ? 1 : 0; let t0 = null; const step = (ts) => { t0 ??= ts; const d = (ts - t0) / 1000 / K.seconds; t0 = ts; k = target > k ? Math.min(target, k + d) : Math.max(target, k - d); pose(); if (k !== target) requestAnimationFrame(step); }; requestAnimationFrame(step); };
    const it = add(g, { floor: 'site', system: 'electrical', stage: 'finishes', layer: 'electricCabinet', step: 'electricalRough' }, { name: 'ארון החשמל בפילר', id: 'MC', kind: 'elCabinet', board: 'PIL', status: 'provisional', source: M.source,
      rows: [['מה יש בו', 'מונה של חברת החשמל, מפסק ראשי, ומשם 3 קווים נפרדים: לבית, ליחידה 1 וליחידה 2'], ['גובה', `${coords.fmtH(H0 + M.bottomRel)} עד ${coords.fmtH(H0 + M.topRel)}`], ['לחיצה', 'פותחת וסוגרת את הדלתות'], ['לא סופי', 'את הפילר והארון מתכננת חברת החשמל. מידות הארון מסימון בתוכנית הפיתוח']], note: M.note });
    it.meta.onClick = () => out.pillarDoors();
  }

  // ---- the live state in the model
  const litKey = data.electricalPoints ? lightGroups(data.electricalPoints).keyOf : {}, zoneLine = {}, PT = Object.fromEntries((data.electricalPoints?.points || []).map(p => [p.id, p])), lineOf = {};
  for (const l of C.lines) for (const id of l.points) { lineOf[id] = l.id; const p = PT[id]; if (p?.type === 'מ') zoneLine[p.zone] ||= l.id; }
  const dead = std(W.dead, { roughness: 0.8 }), lampOff = std(W.lampOff), lampOn = new THREE.MeshBasicMaterial({ color: W.lampOn }), lampDay = new THREE.MeshBasicMaterial({ color: W.lampDay }), haloC = Object.fromEntries(['halo', 'haloDay'].map(k => [k, new THREE.Color(W[k])]));
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const cx = cv.getContext('2d'), gr = cx.createRadialGradient(32, 32, 2, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); cx.fillStyle = gr; cx.fillRect(0, 0, 64, 64);
  const halo = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ map: new THREE.CanvasTexture(cv), vertexColors: true, size: W.halo_m, transparent: true, opacity: W.haloOpacity, depthWrite: false, blending: THREE.NormalBlending })); halo.name = 'elHalo'; halo.raycast = () => {}; halo.frustumCulled = false; scene.add(halo);
  // the light of a lit room lies on its floor (only in "שליטה")
  const pool = new THREE.Group(); pool.name = 'elLight'; scene.add(pool); const pools = (data.electricalPoints?.zones || []).filter(z => z.floor !== 'site' && z.polyITM?.length > 2).map(z => {
    const at = z.polyITM.map(q => L([...q, H0])), rel = data.electricalPoints.points.find(p => p.zone === z.id)?.floorRel ?? 0, g = new THREE.ShapeGeometry(new THREE.Shape(at.map(q => new THREE.Vector2(q.x, -q.z)))).rotateX(-Math.PI / 2).translate(0, rel + W.poolUp_m, 0);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })); m.raycast = () => {}; m.visible = false; pool.add(m); return { z, m };
  });
  const swap = (it, m) => it.object.traverse(o => { if (!o.isMesh || o.userData.elBox) return; if (m) { o.userData.liveM ??= o.material; o.material = m; } else if (o.userData.liveM) { o.material = o.userData.liveM; delete o.userData.liveM; } });
  let was = false, seen = ''; const mx = new THREE.Matrix4(), col = new THREE.Color();
  // the picture is drawn again only on a board that changed, and once for a row of quick switches
  let timer = 0; const redraw = () => { timer = 0; for (const f of fronts) { const t = out.draw(f.b); if (t === f.svg) continue; f.svg = t; const [w, h] = picSize(f.b), im = new Image(); im.onload = () => { if (f.svg !== t) return; f.cx.drawImage(im, 0, 0, f.cx.canvas.width, f.cx.canvas.height); f.tex.needsUpdate = true; f.ready = true; viewer.invalidate(); }; im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(t.replace('<svg ', `<svg width="${w * px}" height="${h * px}" font-family="Segoe UI, Arial, sans-serif" `)); } };
  out.refresh = () => { if (out.draw && !timer) timer = setTimeout(redraw, FR.redraw_ms); }; out.fronts = fronts;
  const paint = (s) => {
    const A = out.live; if (!A) return; out.refresh(); const St = A.state(), on = St.on, { live } = A.now(), k = JSON.stringify(St), lit = s.elLit;
    if (k !== seen) {
      seen = k;
      for (const { sw, lever, k, Y } of out.levers) {
        sw.forEach(({ e, x, px: [, y0, w0] }, i) => { const f = A.isOff(e.id), lw = Math.min(w0 - 9, e.kind === 'breaker' ? 99 : 46); mx.makeScale((lw - 3) * k, 1, 1).setPosition(x, Y(y0 + 38 + (f === 'trip' ? 16 : f ? 24 : 8)), FR.device_m + 0.006); lever.setMatrixAt(i, mx); lever.setColorAt(i, col.set(f === 'trip' ? W.ledTrip : e.kind === 'breaker' ? V.lever : FR.mainLever)); });
        lever.instanceMatrix.needsUpdate = true; if (lever.instanceColor) lever.instanceColor.needsUpdate = true;
      }
    }
    for (const { z, m } of pools) { const k = W.glow && on && s.elLit?.[z.id]; m.visible = !!k && !!s.floors?.[z.floor]?.visible && data.electricalPoints.points.some(p => p.zone === z.id && p.layer === 'lighting' && live.has(lineOf[p.id])); if (m.visible) { m.material.color.set(W.poolDay); m.material.opacity = W.poolDayOpacity; } }
    if (!on && !was) { halo.visible = false; return; } was = on; const glow = [], tint = [];
    for (const it of registry.items) {
      const m = it.meta, id = m.kind === 'elLine' ? m.line : m.kind === 'elPoint' ? lineOf[m.id] : m.kind === 'elShutterMotor' ? lineOf[m.switch] : m.kind === 'elCove' ? zoneLine[m.id.replace(/-COVE$/, '')] : null;
      if (!id || !A.N.has(id)) continue; const has = live.has(id), lamp = m.kind === 'elCove' || (m.kind === 'elPoint' && PT[m.id].type === 'מ');
      const z = m.kind === 'elCove' ? m.id.replace(/-COVE$/, '') : litKey[m.id] || PT[m.id]?.zone, lamp1 = lamp && has && (!lit || !!lit[z]);   // the cove with the lamps of its room
      swap(it, !on ? null : lamp ? (lamp1 ? (lit ? lampDay : lampOn) : lampOff) : has || m.kind === 'elLine' ? null : dead);   // a cable keeps its colour, with power and without (Avihai: "שינית להם את הצבעים")
      if (on && lamp1 && it.object.visible && m.kind === 'elPoint') { const p = PT[m.id]; glow.push(...L([...p.ITM, p.H - (p.mount === 'ceiling' ? 0.06 : 0)]).toArray()); tint.push(...haloC[lit ? 'haloDay' : 'halo'].toArray()); }
    }
    halo.visible = W.glow && glow.length > 0; if (halo.visible) { halo.geometry.dispose(); halo.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(glow, 3)).setAttribute('color', new THREE.Float32BufferAttribute(tint, 3)); }
  };
  out.attach = (app) => { out.live = buildLive(C, app.store); ctx.elNow = () => out.live.now(); if (out.live.state().on) app.store.set({ elLive: { ...out.live.state(), on: false } }, { record: false }); registry.onChange(paint); paint(app.store.get()); };
  return out;
}
