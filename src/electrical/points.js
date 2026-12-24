import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ח4 – electrical points per room: lighting, sockets, power, 3-phase, shutters, comm, switch stations,
// and the LED cove in the drop ceilings. Before the plaster a wall point is its box in the wall, at the end its plate. The lines: src/electrical/circuits.js.
// Data: data/electrical/points.json (tools/electrical/propose_points.py), display constants: data/electrical/display.json (points).
// Everything here is a design proposal – tinted and marked in the info rows.
export function buildElectricalPoints(ctx, add) {
  const { data, coords, registry } = ctx;
  const P = data.electricalPoints, D = data.electricalDisplay?.points;
  if (!P || !D) return [];
  const H0 = coords.H0, fmtH = (H) => coords.fmtH(H);
  const L = (p) => coords.toLocal(p[0], p[1], p[2]);
  const items = [], fans = [], inGypsum = [];
  const mats = {};
  const mat = (key, color, emissive = 0) => mats[key] || (mats[key] = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.05,
    emissive: new THREE.Color(emissive ? color : D.tint), emissiveIntensity: emissive || 0.12 }));
  const stepRows = Object.fromEntries(P.steps.map(s => [s.step, `${s.n}. ${s.title}`]));
  const zoneOf = Object.fromEntries(P.zones.map(z => [z.id, z]));
  const heightNote = 'גובה מעל הריצוף הגמור – טבלה מקובלת (E6, זמני)';
  const lineOf = {}, boxOf = {}; for (const l of data.electricalCircuits?.lines || []) for (const id of l.points) lineOf[id] = l; for (const b of data.electricalCircuits?.boxes || []) boxOf[b.point] = b;
  const HOW = { block: 'בקיר בלוקים: חציבה מהרצפה עד הקופסה', concrete: 'בקיר בטון: הצינור והקופסה הונחו לפני היציקה, בלי חציבה', null: 'אין קיר בתוכניות מאחורי הנקודה' }, CB = data.electricalCircuits?.boxSize, two = [];

  // ---- points
  let shell = null; const plate = new THREE.BoxGeometry(D.plate_m, D.plate_m, D.plateDepth_m);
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
      if (p.role === 'coveFeed') m.position.y += D.ceilingH_m + D.downlight.body_m / 2;   // the power supply of the LED lies above the board, reached through the opening of the strip
      else if (p.inDrop && p.soffitRel != null) {   // set into the board: a rim on the gypsum, the lens inside it, the body above. No gypsum on the screen: the same lamp on the concrete, not in the air
        const rec = new THREE.Group(), q = L([p.ITM[0], p.ITM[1], p.H]), R = D.ceilingR_m, W = D.downlight, rim = new THREE.Mesh(new THREE.RingGeometry(R - W.rim_m / 2, R + W.rim_m, 28).rotateX(Math.PI / 2).translate(0, -W.proud_m, 0), mat('rim', W.rimColor)), lens = new THREE.Mesh(new THREE.CircleGeometry(R - W.rim_m / 2, 28).rotateX(Math.PI / 2).translate(0, W.deep_m, 0), m.material), can = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.002, R - 0.002, W.body_m, 24, 1, true).translate(0, W.body_m / 2, 0), mat('can', W.bodyColor)), cap = new THREE.Mesh(new THREE.CircleGeometry(R - 0.002, 24).rotateX(-Math.PI / 2).translate(0, W.body_m, 0), can.material);
        rim.material.side = can.material.side = THREE.DoubleSide; for (const x of [rim, can, cap]) x.userData.elBox = true; rec.add(rim, lens, can, cap); rec.position.copy(q); g.add(rec); m.position.y += H0 + p.soffitRel - p.H; inGypsum.push({ rec, m });
      }
    } else if (p.mount === 'plenum') {
      pos = L([p.ITM[0], p.ITM[1], p.H]);
      const m = new THREE.Mesh(new THREE.BoxGeometry(...(data.hvac?.units.some(u => u.point === p.id) ? D.acBox_m : D.plenumBox_m)), mat('pl', color)); m.position.copy(pos);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(P.frame.v[0], 0, -P.frame.v[1]).normalize()); g.add(m);
    } else if (p.mount === 'fan') {   // hangs from a light cross beam that is not in the plans
      const F = D.fan, top = L([...p.hangFrom[0], p.hangH]), end = L([...p.hangFrom[1], p.hangH]), d = end.clone().sub(top), len = d.length(); pos = L([p.ITM[0], p.ITM[1], p.H]);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(F.bar_m, F.bar_m, len), mat('fanBar', F.barColor)); bar.position.copy(top).addScaledVector(d, 0.5); bar.quaternion.setFromUnitVectors(Z, d.normalize()); g.add(bar);
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(F.rod_m, F.rod_m, top.y - pos.y, 10), mat('fanRod', F.color)); rod.position.copy(pos).setY((top.y + pos.y) / 2); g.add(rod);
      const rot = new THREE.Group(); rot.position.copy(pos); const parts = [new THREE.CylinderGeometry(F.hubR_m, F.hubR_m, F.hubH_m, 20).toNonIndexed()];
      for (let i = 0; i < F.blades; i++) parts.push(new THREE.BoxGeometry(F.blade_m, F.bladeT_m, F.bladeW_m).rotateX(F.pitch).translate(F.hubR_m + F.blade_m / 2, 0, 0).rotateY(i * 2 * Math.PI / F.blades).toNonIndexed());
      const m = new THREE.Mesh(mergeGeometries(parts), mat('fan', F.color)); m.userData.keep = true; rot.add(m); rot.userData.keep = true; g.add(rot); const lamp = new THREE.Mesh(new THREE.SphereGeometry(F.lampR_m, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat('cמ', D.colors['מ'], D.lightGlow)); lamp.position.copy(pos).y -= F.hubH_m / 2; g.add(lamp);   // the light is part of the fan
      fans.push({ rot, p });
    } else if (p.mount === 'floorBox') {
      pos = L([p.ITM[0], p.ITM[1], p.H + 0.005]);
      const m = new THREE.Mesh(new THREE.BoxGeometry(D.floorBox_m, p.H + 0.01 - (H0 + p.slabRel), D.floorBox_m), mat('fb' + p.type, color)); m.position.copy(L([p.ITM[0], p.ITM[1], (p.H + 0.01 + H0 + p.slabRel) / 2])); g.add(m);   // from the concrete up to the finished floor
    } else if (p.mount === 'island' || p.mount === 'post') {   // nothing to fix it to yet (the kitchen, a boiler): a low closed box on the floor where the conduit comes out
      const y0 = H0 + (p.slabRel ?? p.floorRel), h = H0 + p.floorRel + D.stub_m[1] - y0; pos = L([p.ITM[0], p.ITM[1], y0 + h / 2]); const m = new THREE.Mesh(new THREE.BoxGeometry(D.stub_m[0], h, D.stub_m[0]), mat('st' + p.type, color)); m.position.copy(pos); g.add(m);
    } else {
      const n = p.normalITM || [0, 1];
      const nv = new THREE.Vector3(n[0], 0, -n[1]).normalize();
      pos = L([p.ITM[0], p.ITM[1], p.H]).addScaledVector(nv, D.plateDepth_m / 2 + D.wallGap_m);
      if (CB && p.mount === 'wall') {   // the box: a square shell in the wall, open to the room
        const b = new THREE.Group(), T = D.boxWall_m, w = CB.w, dp = CB.d + D.wallGap_m + D.boxProud_m, bar = (sx, sy, x, y) => new THREE.BoxGeometry(sx, sy, dp).translate(x, y, -dp / 2);
        const back = new THREE.Mesh(new THREE.BoxGeometry(w, w, T), mat('bi', D.boxInside)); back.position.z = boxOf[p.id]?.host === 'block' ? -dp + T : -T; b.add(new THREE.Mesh(shell ||= mergeGeometries([bar(w, T, 0, (w - T) / 2), bar(w, T, 0, (T - w) / 2), bar(T, w, (w - T) / 2, 0), bar(T, w, (T - w) / 2, 0)]), mat('b' + p.type, color)), back);
        b.position.copy(L([p.ITM[0], p.ITM[1], p.H])).addScaledVector(nv, D.wallGap_m + D.boxProud_m); b.quaternion.setFromUnitVectors(Z, nv); b.traverse(o => { if (o.isMesh) { o.userData.keep = true; o.userData.elBox = true; } }); g.add(b); two.push(g);
      }
      const m = new THREE.Mesh(plate, mat('w' + p.type, color, p.type === 'מ' ? D.lightGlow : 0)); m.position.copy(pos); m.quaternion.setFromUnitVectors(Z, nv); g.add(m);
      if (p.outlets) { m.scale.x = p.outlets; for (let i = 0; i < p.outlets; i++) { const k = new THREE.Mesh(new THREE.CylinderGeometry(D.outletR_m, D.outletR_m, 0.004, 20).rotateX(Math.PI / 2), mat('ol', D.outletColor)); k.quaternion.copy(m.quaternion); k.position.copy(pos).addScaledVector(nv, D.plateDepth_m / 2 + 0.002).add(new THREE.Vector3((i - (p.outlets - 1) / 2) * D.plate_m, 0, 0).applyQuaternion(m.quaternion)); g.add(k); } }   // several sockets in one place
      if (p.type === 'switch' || p.type === 'ר') { const k = new THREE.Mesh(new THREE.BoxGeometry(D.plate_m * 0.35, D.plate_m * 0.55, 0.008), mat('rk', D.rockerColor)); k.quaternion.copy(m.quaternion); k.position.copy(pos).addScaledVector(nv, D.plateDepth_m / 2 + 0.003); g.add(k); }
    }
    g.traverse(o => { o.castShadow = false; });
    const rows = [['מעמד', D.statusLabel], ['סוג', `${p.typeName}${p.type !== 'switch' ? ` (${p.type})` : ''} – ${p.label}`], ['אזור', `${z ? z.name : p.zone} · שורה ${z ? z.excelRow : '—'} באקסל`],
      ['התקנה', p.mount === 'ceiling' ? `בתקרה – ${p.ceiling}` : p.mount === 'plenum' ? `בהנמכה – ${p.plenum}` : p.mount === 'island' ? `באי המטבח, ${Math.round(p.heightAboveFloor * 100)} ס"מ מעל הריצוף כשהמטבח ייבנה. בינתיים יציאה סגורה ברצפה. ${p.note}` : p.mount === 'post' ? 'יציאה סגורה על הגג ליד מקום הדוד' : p.mount === 'floorBox' ? 'קופסת רצפה' : `בקיר, ${Math.round(p.heightAboveFloor * 100)} ס"מ מעל הריצוף (${heightNote})`],
      ['רום', fmtH(p.H)], ['קו', lineOf[p.id] ? `${lineOf[p.id].id} (${lineOf[p.id].name}) מלוח ${p.panel}` : `—`], ...(boxOf[p.id] ? [['איך מגיע', HOW[boxOf[p.id].host]]] : [])];
    if (p.ask) rows.push(['לבירור', p.ask]);
    if (p.role === 'boilerSwitch') rows.push(['Wi-Fi', 'מתג דוד חכם: מדליקים מהטלפון, עם טיימר. צריך אפס בקופסה']);
    if (p.outlets) rows.push(['שקעים', `${p.outlets} שקעים במקום אחד`]);
    if (p.role === 'bedSwitch') rows.push(['מחליף', 'מדליק ומכבה את אור החדר, יחד עם המפסק שבכניסה']);
    if (p.window) rows.push(['חלון', `${p.window} – מנוע התריס בראש החלון`]);
    if (p.mamad) rows.push(['⚠ ממ"ד', p.mamad]);
    if (p.exteriorWall === false) rows.push(['הערה', 'קיר פנימי – צנרת גז / ניקוז ארוכה יותר למעבה']);
    items.push(add(g, { floor: p.floor, system: 'electrical', stage: 'finishes', layer: p.layer, step: 'electricalRough' },
      { name: `${p.id} · ${p.label}`, kind: 'elPoint', id: p.id, rows, source: P.source, note: 'הצעה בלבד – ממתין לאישור' }, `${p.typeName}: ${stepRows.electricalRough}`));
  }

  if (inGypsum.length) registry.onChange((s) => { const on = !!(s.layers.droppedCeiling || s.layers.droppedFrame) && s.stageIndex >= registry.stepById('finishes'); for (const x of inGypsum) { x.rec.visible = on; x.m.visible = !on; } });

  if (fans.length) {   // they turn while the light of their place is on ("שליטה")
    let on = false, t0 = 0; registry.onChange((s) => { on = !!(s.elLive?.on && s.elLit?.[fans[0].p.zone] && ctx.elNow?.().live.has(lineOf[fans[0].p.id]?.id)); if (on) ctx.viewer.invalidate(); });
    ctx.viewer.updaters.push(() => { const t = performance.now(); if (on) for (const f of fans) f.rot.rotation.y += D.fan.speed * Math.min(0.05, (t - t0) / 1000); t0 = t; return on; });
  }

  // before the plaster: the boxes. From the finishes on: the plates
  if (two.length) { for (const g of two) g.traverse(o => { if (o.isMesh) o.userData.keep = true; });
    const fin = registry.stepById('finishes'); registry.onChange((s) => { const done = s.stageIndex >= fin || !!s.elShow || !!s.elCircuit;   // a marked line: the switch and the socket themselves
      for (const g of two) g.traverse(o => { if (o.isMesh) o.visible = !!o.userData.elBox !== done; }); }); }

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
    const grp = new THREE.Group(), led = new THREE.Mesh(mergeGeometries(geos), coveM); led.userData.keep = true; grp.add(led); registry.onChange((s) => { led.visible = !!(s.layers.droppedCeiling || s.layers.droppedFrame); });   // the strip is part of the gypsum
    items.push(add(grp, { floor: z.floor, system: 'electrical', stage: 'finishes', layer: 'elCove', step: 'finishes' },
      { name: `קרניז LED היקפי – ${z.name}`, kind: 'elCove', id: `${z.id}-COVE`,
        rows: [['מעמד', D.statusLabel], ['אורך', `${c.length_m.toFixed(1)} מ'`], ['מיקום', `${Math.round(c.offset_m * 100)} ס"מ מהקיר, בשקע ${Math.round(c.recess_m * 100)} ס"מ בהנמכה ${fmtH(c.H)} (‎+${c.Hrel.toFixed(2)})`],
          ['הזנה', `ספק כוח: ${c.feed}`], ['החלטה', 'אביחי 07.12.2026 (E20): קרניז LED היקפי באזורים עם הנמכה']],
        source: c.source, note: 'הצעה בלבד – ההנמכה זמנית' }, stepRows.finishes));
  }

  return items;
}
