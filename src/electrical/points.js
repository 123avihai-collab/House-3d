import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ח4 – electrical points per room: lighting, sockets, power, 3-phase, shutters, comm, switch stations,
// conduit routes (floor fill / wall / gypsum drop / cast in the slab) and the LED cove in the drop ceilings.
// Data: data/electrical/points.json (tools/electrical/propose_points.py), display constants: data/electrical/display.json (points).
// Everything here is a design proposal – tinted and marked in the info rows.
export function buildElectricalPoints(ctx, add) {
  const { data, coords } = ctx;
  const P = data.electricalPoints, D = data.electricalDisplay?.points;
  if (!P || !D) return [];
  const H0 = coords.H0, fmtH = (H) => coords.fmtH(H);
  const L = (p) => coords.toLocal(p[0], p[1], p[2]);
  const items = [];
  const mats = {};
  const mat = (key, color, emissive = 0) => mats[key] || (mats[key] = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.05,
    emissive: new THREE.Color(emissive ? color : D.tint), emissiveIntensity: emissive || 0.12 }));
  const stepRows = Object.fromEntries(P.steps.map(s => [s.step, `${s.n}. ${s.title}`]));
  const zoneOf = Object.fromEntries(P.zones.map(z => [z.id, z]));
  const heightNote = 'גובה מעל הריצוף הגמור – טבלה מקובלת (E6, זמני)';
  const routeName = { floor: 'ברצפה (מילוי מתחת לריצוף)', plenum: 'בהנמכת הגבס', slab: 'ביציקת התקרה', roof: 'בגג', wall: 'בקיר' };

  // ---- points
  const plate = new THREE.BoxGeometry(D.plate_m, D.plate_m, D.plateDepth_m);
  const disc = new THREE.CylinderGeometry(D.ceilingR_m, D.ceilingR_m, D.ceilingH_m, 20);
  const UPV = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
  for (const p of P.points) {
    const g = new THREE.Group();
    const color = D.colors[p.type] || '#999';
    const z = P.zones && zoneOf[p.zone];
    let pos;
    if (p.mount === 'ceiling') {
      pos = L([p.ITM[0], p.ITM[1], p.H - D.ceilingH_m / 2]);
      const m = new THREE.Mesh(disc, mat('c' + p.type, color, D.lightGlow)); m.position.copy(pos); g.add(m);
    } else if (p.mount === 'plenum') {
      pos = L([p.ITM[0], p.ITM[1], p.H]);
      const m = new THREE.Mesh(new THREE.BoxGeometry(...D.plenumBox_m), mat('pl', color)); m.position.copy(pos);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(P.frame.v[0], 0, -P.frame.v[1]).normalize()); g.add(m);
    } else if (p.mount === 'floorBox') {
      pos = L([p.ITM[0], p.ITM[1], p.H + 0.005]);
      const m = new THREE.Mesh(new THREE.BoxGeometry(D.floorBox_m, 0.01, D.floorBox_m), mat('fb' + p.type, color)); m.position.copy(pos); g.add(m);
    } else {
      const n = p.normalITM || [0, 1];
      const nv = new THREE.Vector3(n[0], 0, -n[1]).normalize();
      pos = L([p.ITM[0], p.ITM[1], p.H]).addScaledVector(nv, D.plateDepth_m / 2 + D.wallGap_m);
      const m = new THREE.Mesh(plate, mat('w' + p.type, color, p.type === 'מ' ? D.lightGlow : 0)); m.position.copy(pos); m.quaternion.setFromUnitVectors(Z, nv); g.add(m);
      if (p.type === 'switch' || p.type === 'ר') { const k = new THREE.Mesh(new THREE.BoxGeometry(D.plate_m * 0.35, D.plate_m * 0.55, 0.008), mat('rk', D.rockerColor)); k.position.copy(pos).addScaledVector(nv, D.plateDepth_m / 2 + 0.003); k.quaternion.copy(m.quaternion); g.add(k); }
    }
    g.traverse(o => { o.castShadow = false; });
    const rows = [['מעמד', D.statusLabel], ['סוג', `${p.typeName}${p.type !== 'switch' ? ` (${p.type})` : ''} – ${p.label}`], ['אזור', `${z ? z.name : p.zone} · שורה ${z ? z.excelRow : '—'} באקסל`],
      ['התקנה', p.mount === 'ceiling' ? `בתקרה – ${p.ceiling}` : p.mount === 'plenum' ? `בהנמכה – ${p.plenum}` : p.mount === 'island' ? `באי המטבח, ${Math.round(p.heightAboveFloor * 100)} ס"מ מעל הריצוף – ${p.note}` : p.mount === 'floorBox' ? 'קופסת רצפה' : `בקיר, ${Math.round(p.heightAboveFloor * 100)} ס"מ מעל הריצוף (${heightNote})`],
      ['רום', fmtH(p.H)], ['צנרת', `${routeName[p.route] || p.route || '—'} → ${p.panel}`]];
    if (p.window) rows.push(['חלון', `${p.window} – מנוע התריס בראש החלון`]);
    if (p.mamad) rows.push(['⚠ ממ"ד', p.mamad]);
    if (p.exteriorWall === false) rows.push(['הערה', 'קיר פנימי – צנרת גז / ניקוז ארוכה יותר למעבה']);
    items.push(add(g, { floor: p.floor === 'roof' ? 'roof' : p.floor, system: 'electrical', stage: 'finishes', layer: p.layer, step: 'electricalRough' },
      { name: `${p.id} · ${p.label}`, kind: 'elPoint', id: p.id, rows, source: P.source, note: 'הצעה בלבד – ממתין לאישור' }, `${p.typeName}: ${stepRows.electricalRough}`));
  }

  // ---- conduits: one merged mesh per zone / plane
  const groups = new Map();
  for (const r of P.routes) {
    const fl = r.zone === 'FEED' ? 'ground' : (zoneOf[r.zone]?.floor || 'ground');
    const k = `${r.zone}|${r.plane}`;
    if (!groups.has(k)) groups.set(k, { zone: r.zone, plane: r.plane, floor: fl, geos: [], len: 0, n: 0 });
    const G = groups.get(k);
    for (let i = 0; i < r.pts3d.length - 1; i++) {
      const a = L(r.pts3d[i]), b = L(r.pts3d[i + 1]), d = b.clone().sub(a), len = d.length();
      if (len < 1e-3) continue;
      const geo = new THREE.CylinderGeometry(r.D_mm / 2000, r.D_mm / 2000, len, 8, 1, true);
      geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UPV, d.normalize()));
      geo.translate(...a.clone().addScaledVector(d, len / 2).toArray());
      G.geos.push(geo);
    }
    G.len += r.length_m; G.n++;
  }
  const slabStep = (fl) => fl === 'unit' ? 'groundSlab' : fl === 'first' || fl === 'roof' ? 'firstCeiling' : 'groundCeiling';
  for (const G of groups.values()) {
    if (!G.geos.length) continue;
    const mesh = new THREE.Mesh(mergeGeometries(G.geos), mat('r' + G.plane, D.conduitColors[G.plane] || '#888'));
    const grp = new THREE.Group(); grp.add(mesh);
    const step = G.plane === 'slab' ? slabStep(G.floor) : 'electricalRough';
    const z = zoneOf[G.zone];
    items.push(add(grp, { floor: G.floor === 'roof' ? 'roof' : G.floor, system: 'electrical', stage: G.plane === 'slab' ? 'ceiling' : 'walls', layer: 'elConduits', step },
      { name: `צנרת ${routeName[G.plane] || (G.plane === 'feeder' ? 'הזנה לתת-לוח' : G.plane)} – ${z ? z.name : 'הזנת DB-1'}`, kind: 'elConduit', id: `${G.zone}-${G.plane}`,
        rows: [['מעמד', D.statusLabel], ['מישור', routeName[G.plane] || G.plane], ['אורך', `${G.len.toFixed(1)} מ' (${G.n} קטעים)`],
          ['כלל', 'נקודות נמוכות – ירידה בקיר ומילוי הרצפה; נקודות גבוהות ותאורה – עלייה בקיר ותקרה (בהנמכה או ביציקה). תוואי סכמטי במקביל לצירי הבית'],
          ['קוטר', `ø${P.rules.conduitD_mm} לנקודה, ø${P.rules.trunkD_mm} לקו הראשי ללוח`]],
        source: P.source, note: 'הצעה בלבד – ממתין לאישור' }, stepRows[step]));
  }

  // ---- LED cove (perimeter lighting in the gypsum drop)
  const coveM = mat('cove', D.coveColor, D.coveGlow);
  for (const z of P.zones) {
    const c = z.cove; if (!c) continue;
    const geos = [];
    for (const line of c.lines) for (let i = 0; i < line.length - 1; i++) {
      const a = L([line[i][0], line[i][1], c.H + c.recess_m / 2]), b = L([line[i + 1][0], line[i + 1][1], c.H + c.recess_m / 2]), d = b.clone().sub(a), len = d.length();
      if (len < 1e-3) continue;
      const geo = new THREE.BoxGeometry(len, D.coveH_m, D.coveW_m);
      geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize()));
      geo.translate(...a.clone().addScaledVector(d, len / 2).toArray()); geos.push(geo);
    }
    if (!geos.length) continue;
    const grp = new THREE.Group(); grp.add(new THREE.Mesh(mergeGeometries(geos), coveM));
    items.push(add(grp, { floor: z.floor, system: 'electrical', stage: 'finishes', layer: 'elCove', step: 'finishes' },
      { name: `קרניז LED היקפי – ${z.name}`, kind: 'elCove', id: `${z.id}-COVE`,
        rows: [['מעמד', D.statusLabel], ['אורך', `${c.length_m.toFixed(1)} מ'`], ['מיקום', `${Math.round(c.offset_m * 100)} ס"מ מהקיר, בשקע ${Math.round(c.recess_m * 100)} ס"מ בהנמכה ${fmtH(c.H)} (‎+${c.Hrel.toFixed(2)})`],
          ['הזנה', `ספק כוח: ${c.feed}`], ['החלטה', 'אביחי 07.12.2026 (E20): קרניז LED היקפי באזורים עם הנמכה']],
        source: c.source, note: 'הצעה בלבד – ההנמכה זמנית' }, stepRows.finishes));
  }

  // ---- first-floor sub panel
  for (const p of P.panels) {
    const g = new THREE.Group();
    const nx = new THREE.Vector3(p.normalITM[0], 0, -p.normalITM[1]).normalize();
    const box = new THREE.Mesh(new THREE.BoxGeometry(p.width_m, p.height_m, p.depth_m), mat('panel', D.panelColor));
    box.position.copy(L([p.faceITM[0] + p.normalITM[0] * p.depth_m / 2, p.faceITM[1] + p.normalITM[1] * p.depth_m / 2, p.bottomAbs + p.height_m / 2]));
    box.quaternion.setFromUnitVectors(Z, nx); g.add(box);
    items.push(add(g, { floor: p.floor, system: 'electrical', stage: 'finishes', layer: 'elConduits', step: 'electricalRough' },
      { name: p.name + ` (${p.id})`, kind: 'elPanel', id: p.id,
        rows: [['מעמד', D.statusLabel], ['מידות', `${p.width_m}×${p.height_m}×${p.depth_m} מ' · ${p.modules} מודולים`], ['תחתית / ראש', `${fmtH(p.bottomAbs)} / ${fmtH(p.topAbs)}`], ['הערה', p.note]],
        source: p.source, note: 'מיקום זמני' }, stepRows.electricalRough));
  }
  return items;
}
