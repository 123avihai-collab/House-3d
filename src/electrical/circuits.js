import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ח7 – the lines from the panel to every point (Avihai 24.12.2026: "through the floor, a chase in the block, up to the height of the point"):
// conduits in the floor fill, chases (cut in js/geometry/blocks.js), the riser to the first floor, sleeves, and the devices inside the main panel.
// Data: data/electrical/circuits.json (tools/electrical/propose_circuits.py), display constants: data/electrical/display.json (circuits). A proposal.
export const WAY = { panel: 'ירידה מהלוח לרצפה', floor: 'ברצפה, על הבטון ומתחת לריצוף', wallPass: 'דרך תחתית הקיר', chase: 'חציבה בקיר בלוקים', cast: 'בתוך קיר בטון, הונח לפני היציקה', plenum: 'מעל הנמכת הגבס', slab: 'בתוך תקרת הבטון, הונח לפני היציקה',
  riser: "בעלייה לקומה א'", sleeve: 'שרוול דרך התקרה', roof: 'על הגג', island: 'עלייה באי המטבח', floorBox: 'קופסת רצפה', open: 'צמוד לקיר' };

export function buildCircuits(ctx, add) {
  const { data, coords, registry } = ctx, C = data.electricalCircuits, D = data.electricalDisplay?.circuits; if (!C || !D) return null;
  const L = (p) => coords.toLocal(p[0], p[1], p[2]), UP = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), src = 'data/electrical/circuits.json', note = 'הצעה, לאישור חשמלאי מוסמך. אין תוכנית של מתכנן חשמל.';
  const label = (parent, pos, text) => { const d = document.createElement('div'); d.className = 'lbl el'; d.textContent = text; const o = new CSS2DObject(d); o.position.copy(pos); o.userData.annotation = true; parent.add(o); };

  // corrugated conduit: rings along the pipe; the rigid pipe is smooth
  const cv = document.createElement('canvas'); cv.width = 4; cv.height = 16; const cx = cv.getContext('2d'), gr = cx.createLinearGradient(0, 0, 0, 16), k = Math.round(255 * D.ringDark);
  gr.addColorStop(0, '#fff'); gr.addColorStop(0.45, '#fff'); gr.addColorStop(0.75, `rgb(${k},${k},${k})`); gr.addColorStop(1, '#fff'); cx.fillStyle = gr; cx.fillRect(0, 0, 4, 16);
  const rings = new THREE.CanvasTexture(cv); rings.wrapS = rings.wrapT = THREE.RepeatWrapping; rings.colorSpace = THREE.SRGBColorSpace;
  const mats = {}, matOf = (cls, ring) => mats[cls + ring] ||= new THREE.MeshStandardMaterial({ color: C.classes[cls].color, map: ring ? rings : null, roughness: 0.55, emissive: new THREE.Color(C.classes[cls].color), emissiveMap: ring ? rings : null, emissiveIntensity: D.glow });
  const pipe = (pts, r) => {
    const g = []; for (let i = 0; i + 1 < pts.length; i++) {
      const a = L(pts[i]), d = L(pts[i + 1]).sub(a), n = d.length(); if (n < 1e-3) continue;
      const geo = new THREE.CylinderGeometry(r, r, n + r, D.segments, 1, true), uv = geo.attributes.uv; for (let j = 0; j < uv.count; j++) uv.setY(j, uv.getY(j) * (n + r) / D.ringPitch_m);
      g.push(geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize())).translate(...a.addScaledVector(d, 0.5).toArray()));
    } return g;
  };

  // which construction step a part belongs to: what is cast goes in before the pour
  const castWall = { unit: 'basementWalls', ground: 'groundWalls', first: 'firstWalls', roof: 'roofWalls' }, castSlab = { unit: 'groundSlab', ground: 'groundCeiling', first: 'firstCeiling', roof: 'firstCeiling' };
  const stepOf = (s) => s.kind === 'cast' ? castWall[s.floor] : s.kind === 'slab' ? castSlab[s.floor] : s.kind === 'sleeve' ? (s.floor === 'roof' ? 'firstCeiling' : 'groundCeiling') : 'electricalRough';
  const marksOf = {}; for (const m of C.marks) (marksOf[`${m.circuit}|${m.floor}`] ||= []).push(m);
  const dev = Object.fromEntries(C.boards.flatMap(b => [...(b.groups || []).flatMap(g => g.circuits), ...(b.circuits || [])]).map(d => [d.id, d]));
  for (const l of C.lines) {
    const parts = new Map(); for (const s of l.segs) { const st = stepOf(s), key = `${s.floor}|${st}`; if (!parts.has(key)) parts.set(key, { floor: s.floor, step: st, segs: [] }); parts.get(key).segs.push(s); }
    const d = dev[l.id], kinds = [...new Set(l.segs.map(s => s.kind))], types = [...new Set(l.segs.map(s => s.type))];
    const rows = [['מעמד', D.statusLabel], ['מהלוח', l.panel], ...(d ? [['מאמ"ת', d.text]] : []), ...(l.cable ? [['כבל', l.cable]] : [['כבל', 'ריק, להשחלה בעתיד']]), ['צינור', `ø${l.conduit_mm}. ${types.map(t => C.conduitTypes[t].label).join(' / ')}`],
      ['איפה עובר', kinds.map(x => `${WAY[x]} (${l.by[x].toFixed(1)} מ')`).join(' ← ')], ...(l.farthest ? [['הנקודה הרחוקה', `${l.farthest}, ${l.farthest_m.toFixed(1)} מ' מהלוח${l.voltDrop_pct != null ? `, מפל מתח ${l.voltDrop_pct.toFixed(1)}%` : ''}`]] : []),
      ...(l.points.length ? [['נקודות', l.points.join(', ')]] : []), ...(l.ask ? [['לבירור', l.ask]] : [])];
    for (const P of parts.values()) {
      const g = new THREE.Group(), by = new Map(); for (const s of P.segs) { const ring = C.conduitTypes[s.type].corrugated ? 1 : 0; by.set(ring, [...(by.get(ring) || []), ...pipe(s.pts, l.conduit_mm / 2000)]); }
      for (const [ring, geos] of by) if (geos.length) g.add(new THREE.Mesh(mergeGeometries(geos), matOf(l.cls, ring)));
      if (!g.children.length) continue;
      add(g, { floor: P.floor, system: 'electrical', stage: 'walls', layer: 'elLines', step: P.step }, { name: `קו ${l.id}: ${l.name}`, kind: 'elLine', id: `EL-${l.id}-${P.floor}-${P.step}`, line: l.id, concealed: P.step !== 'electricalRough', status: 'provisional', rows, source: src, note });
    }
    // in concrete there is no chase: a dashed line on the face shows where the conduit is inside
    for (const fl of ['unit', 'ground', 'first', 'roof']) {
      const geos = []; for (const m of marksOf[`${l.id}|${fl}`] || []) {
        const a = L(m.pts[0]), e = L(m.pts[1]).sub(a), n = e.length(); e.normalize();
        for (let x = 0; x < n; x += D.dash_m + D.gap_m) { const w = Math.min(D.dash_m, n - x); geos.push(new THREE.CylinderGeometry(D.markWidth_m / 2, D.markWidth_m / 2, w, 6).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, e)).translate(...a.clone().addScaledVector(e, x + w / 2).toArray())); }
      }
      if (!geos.length) continue;
      const g = new THREE.Group(); g.add(new THREE.Mesh(mergeGeometries(geos), matOf(l.cls, 0)));
      add(g, { floor: fl, system: 'electrical', stage: 'walls', layer: 'elLines', step: 'electricalRough', stepTo: 'electricalRough' }, { name: `בתוך הבטון: קו ${l.id}`, kind: 'elCastMark', id: `EM-${l.id}-${fl}`, line: l.id, status: 'provisional', rows: [['מה זה', 'סימון על פני הבטון. הצינור עצמו בתוך הקיר, הונח לפני היציקה. לא חוצבים בבטון'], ...rows], source: src, note });
    }
  }

  // the riser to the first floor: a boxed shaft against the wall, and its sleeves
  const R = C.riser, sleeveM = new THREE.MeshStandardMaterial({ color: D.sleeveColor, roughness: 0.7, side: THREE.DoubleSide });
  {
    const g = new THREE.Group(), q = R.ringITM.map(p => L([...p, R.bottom])), h = R.top - R.bottom, sh = new THREE.Shape(q.map(p => new THREE.Vector2(p.x, -p.z)));
    const geo = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, q[0].y, 0);
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: D.riserColor, transparent: true, opacity: D.riserOpacity, depthWrite: false, side: THREE.DoubleSide })); m.renderOrder = 2; g.add(m, new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: D.riserEdge })));
    label(g, L([...R.ITM, (R.bottom + R.top) / 2]), `העלייה לקומה א': ${R.conduits} צינורות`);
    add(g, { floor: 'ground', system: 'electrical', stage: 'walls', layer: 'elLines', step: 'electricalRough' }, { name: `${R.name} (${R.id})`, kind: 'elRiser', id: R.id, status: 'provisional', source: R.source, note,
      rows: [['מעמד', D.statusLabel], ['צינורות', `${R.conduits}, כולל 2 שמורים לקומה א' והכנה לסולארי`], ['צינור', C.conduitTypes.riser.label], ['על קיר', R.wall], ['סגירה', R.boxTop], ['איך', R.note]] });
  }
  for (const [key, name, floor, step, at, text] of [['FS1', "שרוולים בתקרה, לקומה א'", 'first', 'groundCeiling', R.ITM, `יציאה מהרצפה בקומה א': ${C.sleeves.FS1.length} שרוולים`], ['RS', 'שרוולים בגג', 'roof', 'firstCeiling', C.roofRiser.ITM, `העלייה לגג: ${C.sleeves.RS.length} צינורות`]]) {
    const S = C.sleeves[key], g = new THREE.Group(), geos = S.map(s => { const r = s.D_mm / 2000 + D.sleeveExtra_m, a = L([...s.ITM, s.bottom]), h = s.top - s.bottom; return new THREE.CylinderGeometry(r, r, h, 12, 1, true).translate(a.x, a.y + h / 2, a.z); });
    g.add(new THREE.Mesh(mergeGeometries(geos), sleeveM));
    add(g, { floor, system: 'electrical', stage: 'ceiling', layer: 'elLines', step }, { name, kind: 'elSleeves', id: `SL-${key}`, concealed: true, status: 'provisional', source: src, note, rows: [['מעמד', D.statusLabel], ['כמות', String(S.length)], ['מתי', 'מניחים לפני יציקת התקרה. המיקום לאישור הקונסטרוקטור'], ['קווים', S.map(s => s.circuit).join(', ')]] });
    const t = new THREE.Group(); label(t, L([...at, S[0].top]), text);
    add(t, { floor, system: 'electrical', stage: 'walls', layer: 'elLines', step: 'electricalRough', stepTo: 'electricalRough' }, { name: text, kind: 'elNote', id: `SLT-${key}`, pickable: false, status: 'provisional', source: src });
  }

  // the devices inside the main panel, row by row
  const B = C.boards.find(b => b.id === 'MDB'), P = data.electricalSupply?.mainPanel, V = D.device;
  if (B && P) {
    const g = new THREE.Group(), n = new THREE.Vector3(P.normalITM[0], 0, -P.normalITM[1]).normalize(), ax = new THREE.Vector3().crossVectors(UP, n), q = new THREE.Quaternion().setFromUnitVectors(Z, n);
    const mid = L([P.faceITM[0] + P.normalITM[0] * (P.depth_m - V.recess_m), P.faceITM[1] + P.normalITM[1] * (P.depth_m - V.recess_m), coords.H0 + (P.bottomRel + P.topRel) / 2]), W = B.rowModules * B.module_m, H = B.rows * B.rowPitch_m;
    const by = new Map(), put = (color, w, h, t, x, y, z) => by.set(color, [...(by.get(color) || []), new THREE.BoxGeometry(w, h, t).translate(x, y, z)]);
    for (const e of B.layout) {
      const w = e.n * B.module_m - V.gap_m, x = -W / 2 + e.m * B.module_m + w / 2, y = H / 2 - (e.row + 0.5) * B.rowPitch_m;
      put(e.kind === 'rcd' ? V.rcd : e.kind === 'head' ? V.head : V.body, w, V.height_m, V.depth_m, x, y, V.depth_m / 2); put(V.lever, Math.min(w * 0.7, B.module_m * 1.6), V.leverH_m, V.depth_m * 0.3, x, y, V.depth_m * 1.15);
      if (e.cls) put(C.classes[e.cls].color, w, V.stripeH_m, V.depth_m * 0.1, x, y - V.height_m / 2 + V.stripeH_m, V.depth_m * 1.05);
    }
    for (const [color, geos] of by) { const m = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshStandardMaterial({ color, roughness: 0.5 })); m.position.copy(mid); m.quaternion.copy(q); g.add(m); }
    add(g, { floor: 'ground', system: 'electrical', stage: 'walls', layer: 'elSupply', step: 'electricalRough' }, { name: 'הלוח הראשי מבפנים', kind: 'elBoard', id: 'MDB-IN', status: 'provisional', source: src, note,
      rows: [['מעמד', D.statusLabel], ['מפסק ראשי', B.head[0].text], ['מפסקי פחת', String(B.rcds)], ['מאזים', String(B.breakers)], ['מקום', `${B.used} מודולים בשימוש, ${B.spare} פנויים, ${B.rows} שורות`], ['פירוט', 'בלשונית "חשמל", תחת "הלוח הראשי"']] });
  }

  // one line alone (the board in the panel "חשמל"): the others are hidden while state.elCircuit is set
  // and it is drawn thick, over the walls, with a dot at every point, so the whole way is seen at once
  let over = null, overId = null; const overM = {}, PTS = Object.fromEntries((data.electricalPoints?.points || []).map(p => [p.id, p]));
  const focus = (id) => {
    if (id === overId) return; overId = id; if (over) { over.removeFromParent(); over.geometry.dispose(); over = null; }
    const l = C.lines.find(x => x.id === id); if (!l) return;
    const geos = l.segs.flatMap(x => pipe(x.pts, D.focusR_m)).concat(l.points.map(i => PTS[i]).filter(Boolean).map(p => { const q = L([...p.ITM, p.H]); return new THREE.CylinderGeometry(D.focusDot_m, D.focusDot_m, D.focusDot_m * 1.6, 14).translate(q.x, q.y, q.z); }));
    over = new THREE.Mesh(mergeGeometries(geos), overM[l.cls] ||= new THREE.MeshBasicMaterial({ color: C.classes[l.cls].color, depthTest: false, transparent: true, opacity: D.focusOpacity })); over.renderOrder = 12; over.raycast = () => {}; over.name = 'elFocus'; ctx.scene.add(over);
  };
  registry.onChange((s) => { const id = s.elCircuit; focus(id && s.layers.elLines !== false ? id : null); if (!id) return; const on = new Set(C.lines.find(l => l.id === id)?.points || []);
    for (const it of registry.items) if (it.meta.line ? it.meta.line !== id : it.meta.kind === 'elPoint' ? !on.has(it.meta.id) : it.meta.kind === 'elShutterMotor' && !on.has(it.meta.switch)) it.object.visible = false; });
  return { C, dev };
}
