import * as THREE from 'three';
import { buildShutterCircuits } from './shutters.js';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { collar } from '../plumbing/geom.js';
import { buildElectricalPoints } from './points.js';
import { buildCircuits } from './circuits.js';
import { buildBoards } from './boards.js';
import { conduit, conduitMat, cable, gland } from './conduit.js';

// Electrical layer (separate module). Stage ח1: main supply – meter cabinet (pillar) -> pull pit -> feeder conduits -> main panel.
// Data: data/electrical/supply.json (tools/electrical/propose_supply.py), display constants: data/electrical/display.json.
// Each part carries the construction step it is built in (supply.steps), so the slider shows the connection being built.
// Everything here is a design proposal (status provisional) – marked in the rows and tinted.
export function buildElectrical(ctx) {
  const { data, coords, registry, scene } = ctx;
  const S = data.electricalSupply, D = data.electricalDisplay;
  if (!S) return null;
  const H0 = coords.H0, fmtH = (H) => coords.fmtH(H);
  const std = (color, rough = 0.5, metal = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
  const tint = (m) => { m.emissive = new THREE.Color(D.provisionalTint); m.emissiveIntensity = 0.12; return m; };
  const items = [];
  const label = (parent, pos, text) => {
    const d = document.createElement('div'); d.className = 'lbl el'; d.textContent = text;
    const o = new CSS2DObject(d); o.position.copy(pos); o.userData.annotation = true; parent.add(o); return o;
  };
  const stepOf = Object.fromEntries(S.steps.map(s => [s.step, s]));
  const stepRow = (id) => ['שלב ביצוע', stepOf[id] ? `${stepOf[id].n}. ${stepOf[id].title}` : id];
  const add = (grp, tags, meta) => {
    scene.add(grp); const it = registry.add(grp, tags, { ...meta, rows: [...(meta.rows || []), stepRow(tags.step)] }); it.meta.electrical = true; items.push(it); return it;
  };
  const st = (s) => (S.approval ? `אושר ${S.approval.date.split('-').reverse().join('.')} · ` : '') + (D.statusLabel[s] || s);
  const L = (p) => coords.toLocal(p[0], p[1], p[2]);
  const dirOf = (a, b) => new THREE.Vector3(b[0] - a[0], 0, -(b[1] - a[1])).normalize();
  const F = S.feeder, P = S.mainPanel, T = S.trench, PP = S.pullPit;
  const base = { floor: 'site', system: 'electrical', layer: 'elSupply' };

  // a horizontal box along a plan segment a->b (ITM), between levels z0..z1 (absolute)
  const slabAlong = (a, b, w, z0, z1, m) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(len + w, z1 - z0, w), m);
    mesh.position.copy(L([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (z0 + z1) / 2]));
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dirOf(a, b));
    return mesh;
  };

  // ---- step 1: trench (open only while it is dug)
  {
    const g = new THREE.Group();
    const m = std(D.trenchColor, 0.95, 0, { transparent: true, opacity: D.trenchOpacity, depthWrite: false });
    for (const s of T.segments) g.add(slabAlong(s.from, s.to, T.width_m, T.bottomAbs, s.topAbs, m));
    add(g, { ...base, stage: 'excavation', step: 'underSlab', stepTo: 'underSlab' }, {
      name: 'תעלה לקו ההזנה', kind: 'elTrench',
      rows: [['מעמד', st(T.status)], ['רוחב', `${Math.round(T.width_m * 100)} ס"מ`], ['תחתית', fmtH(T.bottomAbs)],
        ['עומק לפי קטע', T.segments.map(s => `${s.depth_m.toFixed(2)} מ' (${s.topRule})`).join(' · ')], ['הערה', T.note]],
      source: S.source, note: 'הצעה בלבד – ממתין לאישור' });
  }

  // ---- step 2: sand bed around the conduits (until the slab is poured over it)
  {
    const g = new THREE.Group();
    const m = std(D.sandColor, 0.95, 0, { transparent: true, opacity: D.sandOpacity, depthWrite: false });
    for (const s of T.segments) g.add(slabAlong(s.from, s.to, T.width_m, T.bottomAbs, T.sandTopAbs, m));
    add(g, { ...base, stage: 'groundBeams', step: 'underSlabPlumbing', stepTo: 'underSlabPlumbing' }, {
      name: 'מצע ועטיפת חול לצנרת', kind: 'elSand',
      rows: [['מעמד', st(T.status)], ['חול', `${fmtH(T.bottomAbs)} → ${fmtH(T.sandTopAbs)}`], ['סרט סימון', `${fmtH(T.warningTapeAbs)} – בחצר הפתוחה בלבד`]],
      source: S.source, note: 'הצעה בלבד – ממתין לאישור' });
  }

  // ---- step 2: conduits (main + spare), parallel along the route
  // Every conduit has its own way from the data (lanes3d). In the cabinet of the pillar it comes in at the back, turns up and ends under the board: the rows stand one behind the other
  const pts = F.pts3d.map(L), K = D.conduit, PB = data.electricalCircuits?.boards.find(b => b.id === 'PIL'), n = F.conduits.length;
  const inCabinet = (q, row) => { const a = q[0], back = a.clone().sub(q[1]).setY(0).normalize(), c = a.clone().addScaledVector(back, K.inCabinet_m[row]); return PB?.at ? [L([0, 0, PB.at.bottomAbs - K.cabinetEndBelow_m[row]]).setX(c.x).setZ(c.z), c, ...q.slice(1)] : q; };
  const lanes = F.lanes3d.map(l => inCabinet(l.map(L), 0)), mat = (c) => conduitMat(K, c, { emissive: new THREE.Color(c), emissiveIntensity: D.circuits.glow });
  const GM = { body: std(K.gland), nut: std(K.nut), seal: std(K.seal, 0.8), cap: std(K.cap) }, UPV = new THREE.Vector3(0, 1, 0);
  ctx.elLanes = F.conduits.map((c, k) => ({ q: lanes[k], D: c.D_mm / 1000, spare: k > 0, name: k ? 'שמור' : 'לבית', color: k ? D.spareConduitColor : D.conduitColor }));   // what comes up in the cabinet: src/electrical/boards.js ties it to the board
  {
    const g = new THREE.Group();
    F.conduits.forEach((c, k) => { const d = c.D_mm / 1000, q = lanes[k]; g.add(conduit(q, d, K, mat(k ? D.spareConduitColor : D.conduitColor)), gland(q[q.length - 1].clone().addScaledVector(UPV, -d * 0.35), UPV, d, GM, k > 0)); });
    const mid = pts[F.pitIndex + 1].clone().lerp(pts[F.pitIndex + 2], 0.5);
    label(g, mid.clone().add(new THREE.Vector3(0, D.labelOffset_m, 0)), `קו הזנה ${S.connection.size} · ${n}×ø${F.conduits[0].D_mm} · ${F.length_m.toFixed(1)} מ'`);
    const fails = S.checks.filter(c => !c.ok);
    add(g, { ...base, stage: 'groundBeams', step: 'underSlabPlumbing' }, {
      name: F.name, kind: 'elFeeder', id: F.id,
      rows: [['מעמד', st(F.status)], ['גודל חיבור', `${S.connection.size} (${S.connection.kVA} kVA) – ${S.connection.note}`],
        ['צנרת', F.conduits.map(c => `${c.role}: ø${c.D_mm} ${c.material}`).join(' · ')], ['חוט משיכה', F.pullWire], ['אורך תוואי', `${F.length_m.toFixed(2)} מ'`],
        ['קטעי משיכה', F.pulls.map(p => `${p.name}: ${p.length_m.toFixed(1)} מ', ${p.bends_deg}°`).join(' · ')],
        ['רום ציר הצינור', `${fmtH(H0 + F.centreRel)} – ${F.levelRule}`], ['עובר דרך רצפה', F.throughSlab || '—'],
        ['בדיקות', `${S.checks.length} בדיקות, ${fails.length} נכשלו${fails.length ? ': ' + fails.map(c => c.ref).join(', ') : ''}`], ['קצה הפילר', F.pillarEnd.note]],
      source: F.source, note: 'הצעה בלבד – ממתין לאישור' });
  }

  // ---- step 2 / 5: pull pit (precast chamber; cover with the development)
  {
    const g = new THREE.Group(), gc = new THREE.Group();
    const c = PP.centreITM, a = PP.alongITM, w = D.pitWall_m, o = PP.outer_m, h = PP.topAbs - PP.bottomAbs;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(a[0], 0, -a[1]).normalize());
    const wm = tint(std(D.pitColor, 0.85));
    for (const [dx, dz, sx, sz] of [[0, (o - w) / 2, o, w], [0, -(o - w) / 2, o, w], [(o - w) / 2, 0, w, o - 2 * w], [-(o - w) / 2, 0, w, o - 2 * w]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, h, sz), wm);
      m.position.copy(L([c[0], c[1], PP.bottomAbs + h / 2])).add(new THREE.Vector3(dx, 0, dz).applyQuaternion(q)); m.quaternion.copy(q); m.castShadow = true; g.add(m);
    }
    label(g, L([c[0], c[1], PP.topAbs + D.labelOffset_m]), `${PP.id} תא משיכה ${Math.round(PP.inner_m * 100)}×${Math.round(PP.inner_m * 100)} · עומק ${PP.depth_m.toFixed(2)}`);
    const rows = [['מעמד', st(PP.status)], ['מיקום', PP.location], ['מידות', `פנים ${PP.inner_m}×${PP.inner_m} מ', חוץ ${PP.outer_m}×${PP.outer_m} מ'`], ['ראש / תחתית', `${fmtH(PP.topAbs)} / ${fmtH(PP.bottomAbs)} (עומק ${PP.depth_m.toFixed(2)} מ')`],
      ['ראש – מקור', PP.topSource], ['חומר', PP.material], ['מכסה', PP.coverClass], ['למה', PP.note]];
    add(g, { ...base, stage: 'groundBeams', step: 'underSlabPlumbing' }, { name: PP.name, kind: 'elPit', id: PP.id, rows, source: S.source, note: 'הצעה בלבד – ממתין לאישור' });
    const cover = new THREE.Mesh(new THREE.BoxGeometry(o, D.pitCover_m, o), std(D.pitCoverColor, 0.6, 0.6));
    cover.position.copy(L([c[0], c[1], PP.topAbs - D.pitCover_m / 2])); cover.quaternion.copy(q); gc.add(cover);
    add(gc, { ...base, stage: 'finishes', step: 'development' }, { name: `מכסה ${PP.id} (${PP.coverClass})`, kind: 'elPitCover', id: PP.id + '-C', rows, source: S.source, note: 'הצעה בלבד – ממתין לאישור' });
  }

  // ---- step 4 / 3: sleeves
  const sleeveM = std(D.sleeveColor, 0.6, 0, { transparent: true, opacity: 0.75 });
  for (const s of S.sleeves) {
    const g = new THREE.Group(); const dir = s.axis === 'v' ? new THREE.Vector3(0, 1, 0) : pts[1].clone().sub(pts[0]).normalize();
    const at = L(s.at), ways = s.axis === 'v' ? F.lanes3d.map(l => L(l[l.length - 1])) : [...F.lanes3d, ...(data.electricalUnits?.units || []).map(u => u.feeder.ground3d)].map(l => L(l[0]));   // a sleeve round every conduit
    for (const w of ways) g.add(collar(w.addScaledVector(dir, at.clone().sub(w).dot(dir)), dir, s.sleeveD_mm / 2000, D.sleeveLength_m, sleeveM));
    add(g, { floor: s.id === 'ES-1' ? 'ground' : 'site', system: 'electrical', stage: s.id === 'ES-1' ? 'slab' : 'walls', layer: 'elSupply', step: s.step }, {
      name: `שרוול ${s.id} – ${s.through}`, kind: 'elSleeve', id: s.id,
      rows: [['מעמד', st(s.status)], ['מעבר', s.through], ['שרוולים', `${s.count} × ø${s.sleeveD_mm}`], ['ITM / רום', `${coords.fmtEN(s.at[0], s.at[1])} · ${fmtH(s.at[2])}`], ['הערה', s.note]],
      source: S.source, note: 'הצעה בלבד – ממתין לאישור' });
  }

  // ---- step 6: main panel (surface mounted in the niche) + the cable pulled through the main conduit
  {
    const g = new THREE.Group(), inset = data.electricalCircuits ? D.circuits.device.recess_m : 0;   // the devices stand in front of the back box, behind a see-through door
    const box = new THREE.Mesh(new THREE.BoxGeometry(P.width_m, P.height_m, P.depth_m - inset), tint(std(D.panelColor, 0.45, 0.3))); box.castShadow = true;
    box.position.copy(L([P.faceITM[0] + P.normalITM[0] * (P.depth_m - inset) / 2, P.faceITM[1] + P.normalITM[1] * (P.depth_m - inset) / 2, H0 + P.bottomRel + P.height_m / 2]));
    const nx = new THREE.Vector3(P.normalITM[0], 0, -P.normalITM[1]).normalize();
    box.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), nx); g.add(box);
    const door = new THREE.Mesh(new THREE.BoxGeometry(P.width_m * 0.9, P.height_m * 0.92, 0.012), std(D.panelDoorColor, 0.35, 0.2, inset ? { transparent: true, opacity: D.circuits.device.doorOpacity, depthWrite: false } : {}));
    door.position.copy(box.position).addScaledVector(nx, (P.depth_m + inset) / 2 + 0.006); door.quaternion.copy(box.quaternion); g.add(door);
    label(g, box.position.clone().add(new THREE.Vector3(0, P.height_m / 2 + D.labelOffset_m, 0)), `לוח ראשי (${st(P.status)})`);
    add(g, { floor: 'ground', system: 'electrical', stage: 'finishes', layer: 'elSupply', step: 'electricalRough' }, {
      name: P.name, kind: 'elPanel', id: P.id, board: 'MDB',
      rows: [['מעמד', st(P.status)], ['החלטה', P.decision], ['קיר', `${P.hostWall} · בלוקים ${Math.round(P.wallThickness_m * 100)} ס"מ · אורך ${P.wallClearLength_m.toFixed(2)} מ'`],
        ['מידות (ר×ג×ע)', `${P.width_m} × ${P.height_m} × ${P.depth_m} מ'`], ['מפלס תחתית / ראש', `${fmtH(H0 + P.bottomRel)} / ${fmtH(H0 + P.topRel)}`], ['הערה', P.note],
        ['מוזן מ', 'הפילר, מאז QH']],
      source: P.source, note: 'הצעה בלבד – ממתין לאישור' });
    const gk = new THREE.Group(), km = std(D.cableColor, 0.5), q = lanes[0];
    gk.add(cable(q, D.cableD_m, km));
    add(gk, { ...base, stage: 'finishes', step: 'finishes' }, {
      name: `כבל הזנה ${F.cable.type}`, kind: 'elCable',
      rows: [['מעמד', st(F.status)], ['כבל', `${F.cable.type} – ${F.cable.note}`], ['אורך משוער', `${F.cableLength_m.toFixed(1)} מ' (${F.cableLengthNote})`],
        ['משיכה', F.pulls.map(p => `${p.name}: ${p.length_m.toFixed(1)} מ', ${p.bends_deg}°`).join(' · ')]],
      source: F.source, note: 'הצעה בלבד – ממתין לאישור' });
  }
  // ---- ח1ב: a panel for every basement unit, fed straight from the pillar (Avihai 24.12.2026: a trip in the house must not touch them)
  const UN = data.electricalUnits;
  if (UN) {
    const stU = (s) => D.statusLabel[s] || s, note = 'הצעה בלבד, לאישור חשמלאי מוסמך';
    const ustep = Object.fromEntries(UN.steps.map(s => [s.step, s]));
    const addU = (grp, tags, meta) => { scene.add(grp); const it = registry.add(grp, tags, { ...meta, rows: [...(meta.rows || []), ['שלב ביצוע', ustep[tags.step] ? `${ustep[tags.step].n}. ${ustep[tags.step].title}` : tags.step]] }); it.meta.electrical = true; items.push(it); return it; };
    const X = UN.trench, gt = new THREE.Group(), tm = std(D.trenchUnitColor, 0.95, 0, { transparent: true, opacity: D.trenchOpacity, depthWrite: false });
    for (const s of X.segments) gt.add(slabAlong(s.from, s.to, X.width_m, X.bottomAbs, X.topAbs, tm));
    addU(gt, { ...base, stage: 'excavation', step: 'underSlab', stepTo: 'underSlab' }, { name: 'תעלה לקווים של יחידות הדיור', kind: 'elTrench', id: 'ET-U', rows: [['מעמד', stU('proposal')], ['רוחב', `${Math.round(X.width_m * 100)} ס"מ`], ['תחתית', fmtH(X.bottomAbs)], ['איפה', X.note]], source: UN.source, note });
    for (const u of UN.units) {
      const p = u.panel, f = u.feeder, r = f.conduitD_mm / 2000, inset = data.electricalCircuits ? D.circuits.device.recess_m : 0, nx = new THREE.Vector3(p.normalITM[0], 0, -p.normalITM[1]).normalize();
      const g = new THREE.Group(), box = new THREE.Mesh(new THREE.BoxGeometry(p.width_m, p.height_m, p.depth_m - inset), tint(std(D.unitPanelColor, 0.45, 0.3))); box.castShadow = true;
      box.position.copy(L([p.faceITM[0] + p.normalITM[0] * (p.depth_m - inset) / 2, p.faceITM[1] + p.normalITM[1] * (p.depth_m - inset) / 2, p.bottomAbs + p.height_m / 2])); box.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), nx); g.add(box);
      label(g, box.position.clone().add(new THREE.Vector3(0, p.height_m / 2 + D.labelOffset_m, 0)), `לוח ${u.name}`);
      const rows = [['מעמד', stU(p.status)], ['החלטה', UN.decision], ['מיקום', `${p.fromDoor_m.toFixed(2)} מ' ממרכז הפתח ${u.door}, בתוך היחידה`], ['מידות', `${p.width_m}×${p.height_m}×${p.depth_m} מ' · ${p.modules} מודולים`], ['תחתית / ראש', `${fmtH(p.bottomAbs)} / ${fmtH(p.topAbs)}`],
        ['הזנה', `ישירות מהפילר · ${f.protection} · ${f.cable} · ${f.conduit}`], ['מונה', `${u.meter.id} · ${u.meter.type} · ${u.meter.where}`], ['הערה', p.note]];
      if (u.warning) rows.push(['⚠ לבדיקה', u.warning]);
      addU(g, { floor: 'unit', system: 'electrical', stage: 'finishes', layer: 'elSupply', step: 'electricalRough' }, { name: p.name, kind: 'elUnitPanel', id: p.id, board: p.id, rows, source: p.source, note });
      const color = K[`unit${UN.units.indexOf(u) + 1}Color`], m = mat(color), ground = new THREE.Group(), wall = new THREE.Group(), gq = inCabinet(f.ground3d.map(L), 1), mid = f.ground3d[f.ground3d.length - 4];
      ground.add(conduit(gq, r * 2, K, m, { ends: [K.ribbed_m, 0] })); wall.add(conduit(f.wall3d.map(L), r * 2, K, m, { ends: [0, 0] })); ctx.elLanes.push({ q: gq, D: r * 2, name: `ל${u.name}`, color });
      label(ground, L([mid[0], mid[1], mid[2] + D.labelOffset_m]), `קו ל${u.name} · ø${f.conduitD_mm} · ${f.length_m.toFixed(1)} מ'`);
      const fr = [['מעמד', stU(f.status)], ['מ → אל', `הפילר → ${p.name}. לא עובר בלוח של הבית`], ['הגנה / כבל', `${f.protection} · ${f.cable}`], ['צנרת', f.conduit], ['באדמה', X.note], ['בתוך הקיר', `${f.wallLength_m.toFixed(2)} מ' ביציקת קיר המרתף, עד גב הלוח. ${UN.sleeve.note}`], ['אורך', `${f.length_m.toFixed(1)} מ' צינור, כ-${f.cableLength_m.toFixed(1)} מ' כבל`]];
      addU(ground, { ...base, stage: 'groundBeams', step: 'underSlabPlumbing' }, { name: `קו ההזנה ל${u.name}, באדמה`, kind: 'elUnitFeeder', id: f.id, concealed: true, rows: fr, source: f.source, note });
      addU(wall, { floor: 'unit', system: 'electrical', stage: 'walls', layer: 'elSupply', step: 'basementWalls' }, { name: `קו ההזנה ל${u.name}, בתוך קיר המרתף`, kind: 'elUnitFeeder', id: f.id + '-W', concealed: true, rows: fr, source: f.source, note });
    }
  }
  // ---- ח4: points per room, conduits, LED cove (src/electrical/points.js)
  const addP = (grp, tags, meta, stepLabel) => { scene.add(grp); const it = registry.add(grp, tags, { ...meta, rows: [...(meta.rows || []), ['שלב ביצוע', stepLabel || tags.step]] }); it.meta.electrical = true; items.push(it); return it; };
  buildElectricalPoints(ctx, addP);
  buildShutterCircuits(ctx, addP);
  const circuits = buildCircuits(ctx, addP);
  const boards = buildBoards(ctx, addP);
  return { items, boards, supply: S, units: UN, points: data.electricalPoints, circuits };
}
