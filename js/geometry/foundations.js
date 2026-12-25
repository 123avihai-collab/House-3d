import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { sheetName, OURS } from '../core/names.js';
import { jointOf, jointLines } from './joints.js';

// Stage 2b – basement walls, basement floor slabs and foundation beams from data/structure/framing.json.
// All sizes and levels come from the data (tools/extract_framing.py). Concrete is grey; provisional records get an orange edge.
export function buildFoundations(ctx) {
  const { data, coords, registry, scene, materials, display } = ctx;
  const F = data.framing; const D = display.framing;
  if (!F) return null;
  const H = (rel) => coords.H0 + rel;
  const shape = (ring, holes = []) => {
    const toV = ([E, N]) => { const [x, z] = coords.xz(E, N); return new THREE.Vector2(x, -z); };
    const s = new THREE.Shape(ring.map(toV));
    for (const h of holes) s.holes.push(new THREE.Path(h.map(toV)));
    return s;
  };
  // extrude a plan polygon between two absolute heights
  const prism = (ring, holes, zBot, zTop, mat) => {
    const g = new THREE.ExtrudeGeometry(shape(ring, holes), { depth: zTop - zBot, bevelEnabled: false });
    g.rotateX(-Math.PI / 2); g.translate(0, zBot - coords.H0, 0);
    // world-metre UVs on all faces (box projection)
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
      if (ay > 0.5) uv.setXY(i, p.getX(i), p.getZ(i)); else if (ax > 0.5) uv.setXY(i, p.getZ(i), p.getY(i)); else uv.setXY(i, p.getX(i), p.getY(i));
    }
    const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; return m;
  };
  const edges = (mesh, color) => new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 30), new THREE.LineBasicMaterial({ color }));
  const label = (text, E, N, Habs, cls = 'lbl beam') => {
    const d = document.createElement('div'); d.className = cls; d.textContent = text;
    const o = new CSS2DObject(d); o.position.copy(coords.toLocal(E, N, Habs)); return o;
  };
  const conc = materials.get('concrete');
  const concWall = materials.get('concreteWall'), concBeam = materials.get('concreteBeam'), concSlab = materials.get('concreteSlab');   // slabs lighter, walls / beams usual concrete (Avihai 11.12.2026)
  const stats = { walls_m3: 0, slabs_m3: 0, beams_m3: 0, beamsCount: 0, beamsMissing: [] };

  // basement walls (+ owner-change variants: a wall with an opening is replaced by its pieces while the change is on)
  const OCG = data.ownerChangesGeometry?.changes || {};
  const OC = data.ownerChanges?.changes || [];
  const wallList = [];
  for (const w of F.basementWalls) {
    const ch = OC.find(c => (OCG[c.id]?.wallsChanged || []).some(x => x.replaces === w.id));
    if (!ch) { wallList.push(w); continue; }
    wallList.push({ ...w, variant: { change: ch.id, show: 'original' } });
    const wc = OCG[ch.id].wallsChanged.find(x => x.replaces === w.id);
    wc.pieces.forEach((p, i) => wallList.push({ ...w, id: `${w.id}·${ch.id}-${i + 1}`, footprintITM: p.footprintITM, holesITM: p.holesITM,
      area_m2: null, variant: { change: ch.id, show: 'changed' }, note: `${w.note} | ${ch.id}: בלי קיר ${ch.openWall.piece} (פתח מעבר)` }));
  }
  // a window that becomes a door (owner-changes.json doorway, tools/derive_doorway.py): each wall version is drawn as in the plan / with the door
  // a new door in a solid wall (OC-1, the entrance of unit 2): the versions of the wall that the change shows, already open
  const newDoors = OC.filter(c => c.doorWall?.door && data.doorwayGeometry?.changes?.[c.id]).map(c => [c, data.doorwayGeometry.changes[c.id]]);
  for (const [, g] of newDoors) for (const w of wallList) if (g.walls[w.id]) { w.shape = w.id; w.doorPieces = g.walls[w.id].pieces; }
  const doorCh = OC.find(c => c.doorway && data.doorwayGeometry?.changes?.[c.id]), DW = doorCh && data.doorwayGeometry.changes[doorCh.id];
  for (const w of doorCh ? [...wallList] : []) {
    const dw = DW.walls[w.id]; if (!dw) continue;
    const both = (show) => ({ all: [...(w.variant ? [w.variant] : []), { change: doorCh.id, show }] });
    wallList[wallList.indexOf(w)] = { ...w, shape: w.id, variant: both('original') };
    wallList.push({ ...w, shape: w.id, doorPieces: dw.pieces, id: `${w.id}·${doorCh.id}`, area_m2: null, variant: both('changed'), note: `${w.note} | ${doorCh.id}: דלת במקום החלון ${doorCh.doorway.window}` });
  }
  const castWith = new Set(Object.values(data.jointDisplay?.bodies || {}).flatMap(b => b.with_ || []));   // short walls cast with the main wall (Avihai 23.12.2026)
  for (const w of wallList) {
    if (castWith.has(w.id)) continue;
    // windows / doors (tools/extract_openings.py): the wall around the openings + concrete sill / lintel in them
    const g = new THREE.Group();
    const v0 = w.variant?.all ? w.variant.all.find(v => v.change !== doorCh.id) : w.variant, own = !v0 || v0.show === 'original';
    const pieces = own && w.partsITM ? w.partsITM.map((p) => [p.ringITM, p.holesITM, w.bottomRel, w.topRel]) : [[w.footprintITM, w.holesITM, w.bottomRel, w.topRel]];
    if (own) for (const f of w.infill || []) pieces.push([f.ringITM, [], f.bottomRel, f.topRel]);
    const sk = `basement:${w.shape || w.id}`, body = data.jointDisplay?.bodies?.[sk], jw = w.doorPieces ? { pieces: w.doorPieces, lines: [] } : body || jointOf(data, sk);   // stops at the beams it carries
    if (jw) { for (const p of jw.pieces) g.add(prism(p.ringITM, p.holesITM, H(p.bottomRel), H(p.topRel), concWall)); g.add(jointLines(jw, coords, w.status === 'provisional' ? D.provisionalEdgeColor : D.elementEdgeColor)); }
    else for (const [r, h, b, t] of pieces) { const m = prism(r, h, H(b), H(t), concWall); g.add(m); g.add(edges(m, w.status === 'provisional' ? D.provisionalEdgeColor : (D.elementEdgeColor || '#7d848a'))); }
    const area = w.area_m2 == null ? null : w.area_m2 + F.basementWalls.filter(x => body?.with_?.includes(x.id)).reduce((s, x) => s + x.area_m2, 0);
    if (area != null && v0?.show !== 'changed') stats.walls_m3 += area * (w.topRel - w.bottomRel);
    registry.add(g, { floor: 'unit', system: 'structure', stage: 'walls', layer: 'basementWalls' }, {
      id: w.id, ...(body ? { bodyKind: body.kind } : {}), label: sheetName(data, w.id).label, name: `${sheetName(data, w.id).label} (${OURS})${v0?.show === 'original' && !w.doorPieces ? ' – לפי התוכניות' : ''}`, status: w.status, variant: w.variant,
      rows: [['שם בתוכנית', '— (אין שם בגיליון)'], [OURS, sheetName(data, w.id).label], ['תחתית / ראש', `${coords.fmtH(H(w.bottomRel))} / ${coords.fmtH(H(w.topRel))}`]].concat(area != null ? [['שטח חתך אופקי', `${area.toFixed(2)} מ"ר`],
        ['נפח בטון', `${(area * (w.topRel - w.bottomRel)).toFixed(2)} מ"ק`]] : []),
      note: w.note, source: w.source,
    });
    scene.add(g);
  }
  for (const [c, g] of newDoors) {   // its leaf: closed, or open as in the sketch
    const O = g.door, [ux, uy] = O.axisITM, [cx, cy] = O.centerITM, w = O.width_m, t = display.openings.doorLeaf_m, q = new THREE.Group(), hx = cx + ux * O.hinge * w / 2, hy = cy + uy * O.hinge * w / 2;
    const ring = [[0, 0], [-O.hinge * w, 0], [-O.hinge * w, t], [0, t]].map(([a, b]) => [hx + ux * a - uy * b, hy + uy * a + ux * b]), m = prism(ring, [], H(O.finishRel), H(O.headRel), materials.get('doorLeaf')); q.add(m, edges(m, D.ownerChangeColor));
    registry.add(q, { floor: 'unit', system: 'structure', stage: 'walls', layer: 'ownerChanges' }, { id: O.id, name: O.name, status: 'provisional', variant: { change: c.id, show: 'changed' },
      rows: [['רוחב × גובה', `${Math.round(w * 100)} × ${Math.round((O.headRel - O.finishRel) * 100)} ס"מ`], ['מעל הדלת', `קורה ${O.under}, תחתית ${coords.fmtRel(O.headRel)}. לא נשאר גובה לדלת רגילה`], ['סטטוס', '⚠ לא בתוכניות. צריך אישור אדריכל וקונסטרוקטור']], note: g.source, source: g.source });
    scene.add(q);
  }
  // what K-11 leaves open round the window of the yard: closed while the plan is shown
  if (DW?.close) {
    for (const [list, id, variant] of [[DW.close.pieces, '', { change: doorCh.id, show: 'original' }], [DW.close.head, '-H', null]]) {   // under the window: cast by the change itself (fill) when it is shown. Over it: in both
    const g = new THREE.Group(); for (const p of list) { const m = prism(p.ringITM, p.holesITM, H(p.bottomRel), H(p.topRel), concWall); g.add(m, edges(m, D.provisionalEdgeColor)); }
    registry.add(g, { floor: 'unit', system: 'structure', stage: 'walls', layer: 'basementWalls' }, { id: `CLOSE-${doorCh.doorway.closeWindow}${id}`, noPlan: true, name: DW.close.name, status: 'provisional', ...(variant ? { variant } : {}), note: DW.close.note, source: 'אביחי 25.12.2026. אין תוכנית' }); scene.add(g); }
  }
  // the cancelled beams (red ghosts) and what is cast in their place
  if (doorCh) {
    const on = { change: doorCh.id, show: 'changed' }, tags = { floor: 'unit', system: 'structure', stage: 'walls' };
    const g = new THREE.Group();
    for (const p of DW.fill) { const m = prism(p.ringITM, p.holesITM, H(p.bottomRel), H(p.topRel), concWall); g.add(m, edges(m, D.ownerChangeColor)); }
    registry.add(g, { ...tags, layer: 'basementWalls' }, { name: `${doorCh.id} – השלמת קיר במקום הקורות ${doorCh.doorway.beams.join(', ')}`, status: 'provisional', variant: on, note: doorCh.description, source: DW.source });
    scene.add(g);
    // the door itself, closed: width and head of the window it replaces, from the finished floor
    const dd = doorCh.doorway, o = data.openings?.openings?.find(x => x.id === dd.window);
    if (o) {
      const O = DW.door, [ux, uy] = O.axisITM, [cx, cy] = O.centerITM, hw = O.width_m / 2, ht = display.openings.doorLeaf_m / 2;
      const ringOf = [[-hw, -ht], [hw, -ht], [hw, ht], [-hw, ht]].map(([a, b]) => [cx + ux * a - uy * b, cy + uy * a + ux * b]);
      const q = new THREE.Group(), m = prism(ringOf, [], H(dd.finishRel), H(o.headRel), materials.get('doorLeaf')); q.add(m, edges(m, D.ownerChangeColor));
      registry.add(q, { ...tags, layer: 'ownerChanges' }, { id: dd.doorId, name: `${doorCh.id} – ${dd.name}`, status: 'provisional', variant: on,
        rows: [['רוחב × גובה', `${Math.round(O.width_m * 100)} × ${Math.round((o.headRel - dd.finishRel) * 100)} ס"מ (כולל משקוף)`], ['במקום', `חלון ${o.id}, רוחב ${Math.round(o.width_m * 100)} ס"מ`], ...(dd.carriedBy ? [['מעל הפתח', dd.carriedBy.text]] : [])], note: doorCh.description, source: DW.source });
      scene.add(q);
    }
    for (const [id, b] of Object.entries(DW.beams)) {
      const ghost = new THREE.MeshBasicMaterial({ color: D.ownerChangeRemovedColor, transparent: true, opacity: D.ownerChangeRemovedOpacity, depthWrite: false });
      const m = prism(b.ringITM, [], H(b.bottomRel), H(b.topRel), ghost); m.castShadow = false; m.renderOrder = 4;
      const ls = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 30), new THREE.LineDashedMaterial({ color: D.ownerChangeRemovedColor, dashSize: 0.15, gapSize: 0.1 })); ls.computeLineDistances();
      const q = new THREE.Group(); q.add(m, ls);
      registry.add(q, { ...tags, layer: 'ownerChanges' }, { name: `${doorCh.id} – מבוטל: קורה ${id}`, status: 'owner-change', variant: on, pickable: false, note: doorCh.description, source: DW.source });
      scene.add(q);
    }
  }
  // owner-change wall marks: opening (red ghost, dashed) and new door (purple frame) – only with the change on
  for (const ch of OC) {
    const G = OCG[ch.id]; if (!G) continue;
    const w0 = F.basementWalls[0];
    const mark = (key, kind) => {
      const piece = G.wallPieces[key]; if (!piece) return;
      const g = new THREE.Group();
      for (const o of piece.outlinesITM) {
        const mat = kind === 'open' ? new THREE.MeshBasicMaterial({ color: D.ownerChangeRemovedColor, transparent: true, opacity: D.ownerChangeRemovedOpacity, depthWrite: false })
          : new THREE.MeshBasicMaterial({ color: D.ownerChangeColor, transparent: true, opacity: D.ownerChangeZoneOpacity * 2, depthWrite: false });
        const m = prism(o, [], H(w0.bottomRel), H(w0.topRel) + (kind === 'door' ? 0.01 : 0), mat); m.castShadow = false; m.renderOrder = 5; g.add(m);
        const lm = kind === 'open' ? new THREE.LineDashedMaterial({ color: D.ownerChangeRemovedColor, dashSize: 0.15, gapSize: 0.1 }) : new THREE.LineBasicMaterial({ color: D.ownerChangeColor });
        const ls = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 30), lm); ls.computeLineDistances(); g.add(ls);
      }
      const c = piece.outlinesITM.flat().reduce((a, p, _, arr) => [a[0] + p[0] / arr.length, a[1] + p[1] / arr.length], [0, 0]);
      const note = kind === 'open' ? ch.openWall.note : ch.doorWall.note;
      g.add(label(`${ch.id} · קיר ${key}: ${note}`, c[0], c[1], H(w0.topRel) + 0.3, kind === 'open' ? 'lbl removed' : 'lbl change'));
      registry.add(g, { floor: 'unit', system: 'structure', stage: 'walls', layer: 'ownerChanges' }, {
        name: `${ch.id} – קיר ${key}: ${note}`, status: 'owner-change', variant: { change: ch.id, show: 'changed' },
        note: ch.description, source: piece.source,
      });
      scene.add(g);
    };
    if (ch.openWall) mark(ch.openWall.piece, 'open');
    if (ch.doorWall && !data.doorwayGeometry?.changes?.[ch.id]?.door) mark(ch.doorWall.piece, 'door');
  }
  // slabs
  // owner changes (data/changes/owner-changes.json): a slab may be replaced by another level/outline
  // both variants are built; the registry shows one of them by state.ownerChanges[id] (meta.variant)
  const slabs = [];
  for (const s0 of F.slabs) {
    // a whole slab moved to another level (OC-20): the slab of the plan / the lowered one + a ghost of what is cancelled
    const lw = OC.find(c => c.slabLower?.id === s0.id);
    if (lw) {
      const L = lw.slabLower, on = { change: lw.id, show: 'changed' };
      slabs.push({ ...s0, variant: { change: lw.id, show: 'original' } });
      slabs.push({ ...s0, id: `${s0.id}→${lw.id}`, top: L.top, thickness_m: L.thickness_m, status: 'owner-change', change: lw, replaced: s0, variant: on, source: L.source });
      slabs.push({ ...s0, id: `${s0.id} (מבוטל)`, removedBy: lw, variant: on });
      continue;
    }
    const c = OC.find(c => c.slab?.split === s0.id && OCG[c.id]?.slabSplit);
    if (!c) { slabs.push(s0); continue; }
    const sp = OCG[c.id].slabSplit, keep = sp.lowered === 'south' ? 'north' : 'south';
    slabs.push({ ...s0, variant: { change: c.id, show: 'original' } });
    slabs.push({ ...s0, id: `${s0.id}-${keep}`, outlineITM: sp[keep].outlineITM, holesITM: [], area_m2: sp[keep].area_m2, variant: { change: c.id, show: 'changed' } });
    const low = sp[sp.lowered];
    slabs.push({ ...s0, id: `${s0.id}-${sp.lowered}→${c.id}`, outlineITM: low.outlineITM, holesITM: [], area_m2: low.area_m2, top: sp.newTop, thickness_m: sp.newThickness_m,
      status: 'owner-change', change: c, replaced: s0, variant: { change: c.id, show: 'changed' }, source: sp.newSource });
    slabs.push({ ...s0, id: `${s0.id}-${sp.lowered} (מבוטל)`, outlineITM: low.outlineITM, holesITM: [], area_m2: low.area_m2, removedBy: c, variant: { change: c.id, show: 'changed' } });
  }
  for (const s of slabs) {
    if (s.top == null) { stats.beamsMissing.push(s.id); continue; }
    const c = s.outlineITM.reduce((a, p) => [a[0] + p[0] / s.outlineITM.length, a[1] + p[1] / s.outlineITM.length], [0, 0]);
    if (s.removedBy) {
      // what the change cancels: the original slab as a red translucent ghost with a dashed outline
      const ghost = new THREE.MeshBasicMaterial({ color: D.ownerChangeRemovedColor, transparent: true, opacity: D.ownerChangeRemovedOpacity, depthWrite: false });
      const m = prism(s.outlineITM, s.holesITM || [], H(s.top - s.thickness_m), H(s.top), ghost); m.castShadow = false; m.renderOrder = 4;
      const g = new THREE.Group(); g.add(m);
      const ls = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 30), new THREE.LineDashedMaterial({ color: D.ownerChangeRemovedColor, dashSize: 0.15, gapSize: 0.1 }));
      ls.computeLineDistances(); g.add(ls);
      g.add(label(`${s.removedBy.id} · מבוטל: רצפה ${s.top.toFixed(2)} D=${Math.round(s.thickness_m * 100)}`, c[0], c[1], H(s.top) + D.labelLift_m, 'lbl removed'));
      registry.add(g, { floor: 'unit', system: 'structure', stage: 'slab', layer: 'ownerChanges' }, {
        name: `${s.removedBy.id} – מבוטל: רצפה ${s.top.toFixed(2)} D=${Math.round(s.thickness_m * 100)}`, status: 'owner-change', variant: s.variant, pickable: false,
        note: s.removedBy.description, source: s.source,
      });
      scene.add(g); continue;
    }
    // display outline minus the basement walls / beams through its depth (data/structure/slab-display.json – Avihai 11.12.2026)
    const dp = s.variant?.show === 'changed' ? null : data.slabDisplay?.slabs?.[s.id];
    const piece = (p) => prism(p.ringITM, p.holesITM || [], H(p.bottomRel ?? s.top - s.thickness_m), H(p.topRel ?? s.top), concSlab);   // over a lower beam the piece starts at the beam top
    const m = dp?.length > 1 ? new THREE.Mesh(mergeGeometries(dp.map(p => piece(p).geometry), false), concSlab) : piece(dp?.[0] || { ringITM: s.outlineITM, holesITM: s.holesITM });
    m.castShadow = m.receiveShadow = true;
    const g = new THREE.Group(); g.add(m);
    if (s.change) {
      g.add(edges(m, D.ownerChangeColor));
      g.add(label(`${s.change.id} · שינוי אביחי: רצפה O.K=${s.top.toFixed(2)} D=${Math.round(s.thickness_m * 100)} (במקום ${s.replaced.top.toFixed(2)})`, c[0], c[1], H(s.top) + D.labelLift_m, 'lbl change'));
    } else g.add(label(`רצפה O.K=${s.top.toFixed(2)} D=${Math.round(s.thickness_m * 100)}`, c[0], c[1], H(s.top) + D.labelLift_m, 'lbl beam'));
    if (s.variant?.show !== 'original') stats.slabs_m3 += s.area_m2 * s.thickness_m;
    registry.add(g, { floor: 'unit', system: 'structure', stage: 'slab', layer: 'slabs' }, {
      id: s.id, name: s.change ? `רצפת מרתף – ${s.change.id}: ${s.change.title}` : `${sheetName(data, s.id).label} (${OURS}, תלויה)${s.variant ? ' – לפי התוכניות' : ''}`, status: s.status, variant: s.variant,
      rows: [['מפלס עליון (O.K)', coords.fmtH(H(s.top))], ['עובי', `${Math.round(s.thickness_m * 100)} ס"מ`], ['שטח', `${s.area_m2.toFixed(2)} מ"ר`],
        ['נפח בטון', `${(s.area_m2 * s.thickness_m).toFixed(2)} מ"ק`]],
      note: s.change ? `${s.change.description} ממתין לאישור: ${s.change.approvals.map(a => a.who).join(', ')}.` : (s.note || 'רצפה תלויה על ארגזי פוליביד 25 ס"מ (דוח קרקע 9.1)'), source: s.source,
    });
    scene.add(g);
  }
  // beams (provisional geometry from the K-400 stipple, section/level from the tags)
  for (const b of F.groundBeams) {
    if (!b.axisITM) { stats.beamsMissing.push(b.id); continue; }
    const [[E1, N1], [E2, N2]] = b.axisITM;
    const L = Math.hypot(E2 - E1, N2 - N1), ux = (E2 - E1) / L, uy = (N2 - N1) / L, hw = b.width_m / 2;
    const ring = [[E1 - uy * hw, N1 + ux * hw], [E2 - uy * hw, N2 + ux * hw], [E2 + uy * hw, N2 - ux * hw], [E1 + uy * hw, N1 - ux * hw]];
    const EB = D.beamInflate_m ?? 0.003, w2 = hw + EB;   // display only: a hair bigger than the slab around it – full section shown, no slab band through it
    const ringD = [[E1 - ux * EB - uy * w2, N1 - uy * EB + ux * w2], [E2 + ux * EB - uy * w2, N2 + uy * EB + ux * w2], [E2 + ux * EB + uy * w2, N2 + uy * EB - ux * w2], [E1 - ux * EB + uy * w2, N1 - uy * EB - ux * w2]];
    const mat = concBeam;   // an owner query (OC-n) paints it red with the one switch: js/tools/proposals.js
    const g = new THREE.Group(), jb = jointOf(data, `found:${b.id}`), ec = D.provisionalEdgeColor;
    if (jb) { for (const p of jb.pieces) g.add(prism(p.ringITM, p.holesITM, H(p.bottomRel), H(p.topRel), mat)); g.add(jointLines(jb, coords, ec)); }
    else { const m = prism(ringD, [], H(b.bottomRel) - EB, H(b.topRel) + EB, mat); g.add(m); g.add(edges(m, ec)); }
    const bn = /^BU-/.test(b.id) ? sheetName(data, b.id) : null;   // BU-x: our own id, no number on the sheet
    g.add(label(`${bn ? 'ללא מספר' : b.id} ${Math.round(b.width_m * 100)}/${Math.round(b.depth_m * 100)}`, (E1 + E2) / 2, (N1 + N2) / 2, H(b.topRel) + D.labelLift_m));
    // a K-21 beam under / in the ground slab: the part inside the slab (its thickness D) is counted with the slab
    const gD = Math.max(0, ...(data.floorGround?.slab || []).map(s => s.thickness_m));
    const ovl = b.sheet === 'K-21' ? Math.min(gD, b.depth_m) : 0;
    stats.beams_m3 += L * b.width_m * (b.depth_m - ovl); stats.beamsCount++;
    const outdoor = (data.tags.outdoorZones || []).includes(data.floorGround?.beamZones?.[b.id]);   // beam of an outdoor slab
    registry.add(g, { floor: b.sheet === 'K-11' ? 'unit' : 'ground', system: 'structure', stage: b.stage, layer: b.layer || 'groundBeams', ...(outdoor ? { step: 'outdoorBeams' } : {}) }, {
      grown: [2 * EB, 2 * EB], id: b.id, label: bn ? bn.label : b.id, name: bn ? `${bn.label} (${OURS})` : `קורה ${b.id} · ${Math.round(b.width_m * 100)}/${Math.round(b.depth_m * 100)}`, status: b.status, ...(DW?.beams[b.id] ? { variant: { change: doorCh.id, show: 'original' } } : {}),
      rows: [...(bn ? [['שם בתוכנית', '— (אין מספר קורה בגיליון)'], [OURS, bn.label]] : []), ['חתך (רוחב/גובה)', `${Math.round(b.width_m * 100)}/${Math.round(b.depth_m * 100)} ס"מ`], ['מפלס עליון (O.K)', coords.fmtH(H(b.topRel))],
        ['מפלס תחתון', coords.fmtH(H(b.bottomRel))], ['אורך (בקירוב)', `${L.toFixed(2)} מ'`], ['גיליון', b.sheet]],
      note: (b.layer === 'ceilingBeams' ? 'קורה של תקרת הקרקע מעל המרתף – יושבת על קיר המרתף. ' : b.layer === 'groundFloorBeams' ? 'קורת קומת הקרקע על כלונסאות – נוצקת אחרי קירות המרתף והמילוי, יחד עם רצפת הקרקע. ' : '') + 'חתך ומפלס – מדויקים, מתווית הקורה. מיקום ואורך – בקירוב, לפי פס הבטון בתכנית K-400 (PDF). יוחלף ב-IFC.', source: `${b.source}; ${b.geometrySource}`,
    });
    scene.add(g);
  }
  // double pile caps (K-400 "80/60; O.K=-0.15" over two piles): cast with the K-21 beams of the zone above
  const outRings = (data.floorGround?.slab || []).filter(s => (data.tags.outdoorZones || []).includes(s.zone)).map(s => s.footprintITM);
  const inR = (E, N, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > N) !== (yj > N) && E < (xj - xi) * (N - yi) / (yj - yi) + xi) c = !c; } return c; };
  const capMat = materials.get('concrete').clone(); capMat.name = 'concretePileCap'; capMat.polygonOffset = true; capMat.polygonOffsetFactor = 1; capMat.polygonOffsetUnits = 2;
  for (const c of F.pileCaps || []) {
    const jc = jointOf(data, `found:${c.id}`);
    const ms = (jc?.pieces || [{ ringITM: c.ringITM, holesITM: [], bottomRel: c.bottomRel, topRel: c.topRel }]).map(p => prism(p.ringITM, p.holesITM, H(p.bottomRel), H(p.topRel), capMat));   // pile cap: plain concrete, not a beam (beams blue). Behind the beams, in front of the slab
    const g = new THREE.Group(); for (const m of ms) { g.add(m); if (c.status !== 'source') g.add(edges(m, D.provisionalEdgeColor)); }
    const ce = c.ringITM.reduce((a, p) => [a[0] + p[0] / c.ringITM.length, a[1] + p[1] / c.ringITM.length], [0, 0]);
    g.add(label(`ראש כלונס ${c.piles.join('/')} · ${Math.round(c.width_m * 100)}/${Math.round(c.depth_m * 100)}`, ce[0], ce[1], H(c.topRel) + D.labelLift_m));
    stats.beams_m3 += c.size_m[0] * c.size_m[1] * c.depth_m;
    const outdoor = outRings.some(r => inR(ce[0], ce[1], r));
    registry.add(g, { floor: 'ground', system: 'structure', stage: 'slab', layer: 'pileCaps', ...(outdoor ? { step: 'outdoorBeams' } : {}) }, {
      id: c.id, name: `ראש כלונס כפול ${c.piles.join('/')} · ${Math.round(c.width_m * 100)}/${Math.round(c.depth_m * 100)}`, status: c.status,
      rows: [['מידות', `${c.size_m[0].toFixed(2)} × ${c.size_m[1].toFixed(2)} מ', עומק ${c.depth_m.toFixed(2)}`], ['ראש / תחתית', `${coords.fmtH(H(c.topRel))} / ${coords.fmtH(H(c.bottomRel))}`],
        ['כלונסאות', c.piles.join(', ')]], note: c.note, source: c.source,
    });
    scene.add(g);
  }
  return stats;
}

// Plumbing items that belong to the foundations stage (data/systems/plumbing-foundations.json): chambers.
export function buildPlumbingFoundations(ctx) {
  const { data, coords, registry, scene, materials, display } = ctx;
  const P = data.plumbingFoundations; if (!P) return null;
  const D = display.plumbing;
  // "x-ray" copy drawn on top of the soil (chambers and pipes are underground) – same tags, not pickable
  const ghost = (g0, geos, pos, color, tags, to, quat) => {
    const gg = new THREE.Group();
    for (const geo of geos) {
      const gm = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: D.ghostOpacity, depthTest: false, depthWrite: false }));
      gm.position.copy(pos); if (quat) gm.quaternion.copy(quat); gm.renderOrder = 6; gm.raycast = () => {}; gg.add(gm);
    }
    scene.add(gg); registry.add(gg, { ...tags, stepTo: to }, { name: 'שיקוף', kind: 'ghost', pickable: false });
  };
  for (const c of P.chambers) {
    const r = c.diameter_m / 2, h = c.TL - c.IL;
    const sewer = c.kind === 'sewerManhole';
    // concrete chamber: closed cylinder of the drawn diameter from I.L to T.L, with a cover disk at T.L
    const geo = new THREE.CylinderGeometry(r, r, h, D.radialSegments, 1, false);
    const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 * Math.PI * r, uv.getY(i) * h);
    const m = new THREE.Mesh(geo, materials.get('concrete')); m.position.copy(coords.toLocal(c.E, c.N, (c.TL + c.IL) / 2)); m.castShadow = m.receiveShadow = true;
    const cover = new THREE.Mesh(new THREE.CylinderGeometry(r * D.coverRatio, r * D.coverRatio, D.coverThickness_m, D.radialSegments),
      new THREE.MeshStandardMaterial({ color: sewer ? D.sewerColor : D.chamberColor, roughness: 0.5, metalness: 0.3 }));
    cover.position.copy(coords.toLocal(c.E, c.N, c.TL + D.coverThickness_m / 2));
    const g = new THREE.Group(); g.add(m, cover);
    const ctags = sewer ? { floor: 'site', system: 'sewage', stage: 'walls', layer: 'sewageManholes', step: 'siteSewer' } : { floor: 'unit', system: 'drainage', stage: 'slab', layer: 'drainChambers', step: 'basementSlab' };
    ghost(g, [m.geometry], m.position, sewer ? D.sewerColor : D.chamberColor, ctags, sewer ? 'outdoorSlabs' : 'backfill');
    const d = document.createElement('div'); d.className = 'lbl beam';
    d.textContent = sewer ? `שוחה ${c.number} · ø${Math.round(c.diameter_m * 100)} · T.L ${c.TL.toFixed(2)} · I.L ${c.IL.toFixed(2)}` : `${c.id} תא שאיבה ø${Math.round(c.diameter_m * 100)} · I.L. ${c.IL.toFixed(2)}`;
    const o = new CSS2DObject(d); o.position.copy(coords.toLocal(c.E, c.N, c.TL + 0.4)); g.add(o);
    if (c.affectedBy) {
      const ga = new THREE.Group(); const da = document.createElement('div'); da.className = 'lbl change'; da.textContent = `מושפע מ-${c.affectedBy}`;
      const oa = new CSS2DObject(da); oa.position.copy(coords.toLocal(c.E, c.N, c.TL + 0.9)); ga.add(oa); scene.add(ga);
      registry.add(ga, { floor: 'unit', system: 'drainage', stage: 'slab', layer: 'drainChambers', step: 'basementSlab' }, { name: `${c.id} – מושפע מ-${c.affectedBy}`, variant: { change: c.affectedBy, show: 'changed' }, note: c.note });
    }
    registry.add(g, ctags, {
      name: `${c.id} – ${c.title}`, status: c.status,
      rows: [['קוטר', `${Math.round(c.diameter_m * 100)} ס"מ`], ['T.L. (מכסה)', coords.fmtH(c.TL)], ['I.L. (תחתית)', coords.fmtH(c.IL)], ['עומק', `${c.H_m.toFixed(2)} מ'`],
        ['ITM', `${c.E.toFixed(3)} / ${c.N.toFixed(3)}`]],
      note: c.note || null, source: c.source,
    });
    scene.add(g);
  }
  // sewer pipes (centre line from the plumbing PDF; levels from the chambers / slope labels – see each record's status)
  const sevC = new THREE.Color(D.sewerColor);
  // a pipe under the house (basement outline / the ground slabs of the house) is laid before the ground-floor pour; the rest
  // (manholes 1–5 and the lines between them) after the perimeter walls
  const houseRings = [data.basement?.outlineITM, ...(data.floorGround?.slab || []).filter(s => ['house', 'entry', 'mamad'].includes(s.zone)).map(s => s.footprintITM)].filter(Boolean);
  const inRing = (E, N, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > N) !== (yj > N) && E < (xj - xi) * (N - yi) / (yj - yi) + xi) c = !c; } return c; };
  const underHouse = (q) => houseRings.some(r => inRing((q.fromITM[0] + q.toITM[0]) / 2, (q.fromITM[1] + q.toITM[1]) / 2, r));
  // under the house: installed in its own step (after the void formers, before the rebar and the pour) and fully hidden from the
  // pour on – no shadow, no see-through copy; the "צנרת מוסתרת" switch shows it again (Avihai's note 4)
  const pipeTags = (q) => underHouse(q) ? { floor: 'ground', system: 'sewage', stage: 'walls', layer: 'sewagePipes', step: 'underSlabPlumbing', stepTo: 'underSlabPlumbing' } : { floor: 'site', system: 'sewage', stage: 'walls', layer: 'sewagePipes', step: 'siteSewer' };
  let pipeLen = 0;
  for (const q of P.pipes || []) {
    const r = (q.diameter_m || D.unknownDiameter_m) / 2;
    const z1 = q.ILfrom != null ? q.ILfrom + r : coords.H0 + q.displayLevelRel - r;
    const z2 = q.ILto != null ? q.ILto + r : z1;
    const a = coords.toLocal(q.fromITM[0], q.fromITM[1], z1), b = coords.toLocal(q.toITM[0], q.toITM[1], z2);
    const dir = b.clone().sub(a), L = dir.length();
    const geo = new THREE.CylinderGeometry(r, r, L, 16, 1); geo.translate(0, L / 2, 0); geo.rotateX(Math.PI / 2);
    const col = q.status === 'missing' ? D.unknownLevelColor : q.status === 'provisional' ? D.provisionalPipeColor : D.sewerColor;
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: col, roughness: 0.5 }));
    m.position.copy(a); m.lookAt(b); m.castShadow = true;
    const g = new THREE.Group(); g.add(m);
    const pt = pipeTags(q);
    ghost(g, [geo], a, col, pt, pt.step === 'underSlabPlumbing' ? 'underSlabPlumbing' : 'outdoorSlabs', m.quaternion);
    if (q.ILfrom != null) {   // flow arrow at mid-length, pointing downstream
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r * 1.8, r * 4, 12), new THREE.MeshBasicMaterial({ color: D.flowArrowColor }));
      cone.position.copy(a.clone().lerp(b, 0.5)); cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()); g.add(cone);
    }
    if (q.lengthM > D.labelMinLength_m && q.diameter_m) {
      const dl = document.createElement('div'); dl.className = 'lbl pipe';
      dl.textContent = `ø${Math.round(q.diameter_m * 1000)} · ${(q.slope * 100).toFixed(q.slope < 0.1 ? 2 : 1)}%${q.status !== 'source' ? ' *' : ''}`;
      const o = new CSS2DObject(dl); o.position.copy(a.clone().lerp(b, 0.5)); o.position.y += 0.25; g.add(o);
    }
    pipeLen += q.lengthM;
    const st = { source: 'מפלסים מהשוחות/תוויות', derived: 'מפלס נגזר (שיפוע כתוב)', provisional: 'מפלס זמני (שיפוע הונח 2%)', missing: 'מפלס לא ידוע – מיקום בלבד' }[q.status];
    registry.add(g, pt, {
      concealed: !!pt.stepTo,
      name: `צינור ביוב ${q.id}${q.diameter_m ? ` · ø${Math.round(q.diameter_m * 1000)} ${q.material || ''}` : ''}`, status: q.status === 'source' ? 'source' : 'provisional',
      rows: [['אורך', `${q.lengthM.toFixed(2)} מ'`], ['שיפוע', q.slope ? `${(q.slope * 100).toFixed(2)}%` : '—'],
        ['I.L התחלה → סוף', q.ILfrom != null ? `${coords.fmtH(q.ILfrom)} → ${coords.fmtH(q.ILto)}` : '—'], ['כיוון זרימה', q.between?.[1] ? `אל ${q.between[1]}` : '—'], ['מעמד', st]]
        .concat(q.dropAtEnd_m ? [['מפל בכניסה לשוחה', `${q.dropAtEnd_m.toFixed(2)} מ'`]] : []),
      note: q.note || null, source: q.source,
    });
    scene.add(g);
  }
  // crossings: pipe through a basement wall / foundation beam -> sleeve
  for (const x of P.pipeCrossings || []) {
    if (!x.pipe) continue;
    const q = (P.pipes || []).find(p => p.id === x.pipe); if (!q) continue;
    const r = (q.diameter_m || D.unknownDiameter_m) / 2;
    const t = Math.hypot(x.E - q.fromITM[0], x.N - q.fromITM[1]) / q.lengthM;
    const z = q.ILfrom != null ? q.ILfrom + (q.ILto - q.ILfrom) * t + r : coords.H0 + q.displayLevelRel - r;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 1.6, r * 0.35, 8, 24), new THREE.MeshBasicMaterial({ color: D.sleeveColor }));
    ring.position.copy(coords.toLocal(x.E, x.N, z)); ring.lookAt(coords.toLocal(q.toITM[0], q.toITM[1], z));
    const g = new THREE.Group(); g.add(ring);
    const dl = document.createElement('div'); dl.className = 'lbl removed'; dl.style.textDecoration = 'none'; dl.textContent = `שרוול · ${x.pipe} ↔ ${x.element}`;
    const o = new CSS2DObject(dl); o.position.copy(ring.position); o.position.y += 0.35; g.add(o);
    registry.add(g, pipeTags(q), {
      concealed: !!pipeTags(q).stepTo,
      name: `מעבר צנרת ${x.pipe} דרך ${x.kind === 'beam' ? 'קורה' : 'קיר מרתף'} ${x.element} – שרוול נדרש`, status: 'provisional',
      rows: [['ITM', `${x.E.toFixed(3)} / ${x.N.toFixed(3)}`], ['אורך מעבר', `${x.length_m.toFixed(2)} מ'`]],
      note: x.note || 'לתאם עם הקונסטרוקטור: שרוול/פתח באלמנט הבטון לפני היציקה.', source: q.source,
    });
    scene.add(g);
  }
  return { chambers: P.chambers.length, pipes: (P.pipes || []).length, pipeLength_m: pipeLen, sleeves: (P.pipeCrossings || []).filter(x => x.pipe).length };
}

// Owner-change zones (data/changes/owner-changes.json → zone): a translucent purple box over the changed area.
export function buildOwnerChangeZones(ctx) {
  const { data, coords, registry, scene, display } = ctx;
  const D = display.framing;
  for (const c of (data.ownerChanges?.changes || [])) {
    if (!c.zone) continue;
    const sp = data.ownerChangesGeometry?.changes?.[c.id]?.slabSplit; if (!sp) continue;
    const s = sp[c.zone.slabPart];
    const toV = ([E, N]) => { const [x, z] = coords.xz(E, N); return new THREE.Vector2(x, -z); };
    const g0 = new THREE.ExtrudeGeometry(new THREE.Shape(s.outlineITM.map(toV)), { depth: c.zone.toRel - c.zone.fromRel, bevelEnabled: false });
    g0.rotateX(-Math.PI / 2); g0.translate(0, c.zone.fromRel, 0);
    const mat = new THREE.MeshBasicMaterial({ color: D.ownerChangeColor, transparent: true, opacity: D.ownerChangeZoneOpacity, depthWrite: false });
    const m = new THREE.Mesh(g0, mat); m.renderOrder = 4;
    const g = new THREE.Group(); g.add(m);
    g.add(new THREE.LineSegments(new THREE.EdgesGeometry(g0), new THREE.LineBasicMaterial({ color: D.ownerChangeColor })));
    const d = document.createElement('div'); d.className = 'lbl change'; d.textContent = `${c.id} · אזור משתנה (שינוי אביחי)`;
    const cen = s.outlineITM.reduce((a, p) => [a[0] + p[0] / s.outlineITM.length, a[1] + p[1] / s.outlineITM.length], [0, 0]);
    const o = new CSS2DObject(d); o.position.copy(coords.toLocal(cen[0], cen[1], coords.H0 + c.zone.toRel + 0.3)); g.add(o);
    registry.add(g, { floor: 'unit', system: 'structure', stage: 'excavation', layer: 'ownerChanges' }, {
      name: `${c.id} – ${c.title}`, status: 'owner-change', variant: { change: c.id, show: 'changed' }, note: `${c.description} ${c.zone.note}`, source: c.source,
    });
    scene.add(g);
  }
}

// Pool + machine room / balance tank (data/structure/pool.json): cast with the basement (slab / walls stages). PROVISIONAL.
export function buildPool(ctx) {
  const { data, coords, registry, scene, materials, display } = ctx;
  const PL = data.pool; if (!PL) return null;
  const D = display.framing; const conc = materials.get('concrete');
  const toV = ([E, N]) => { const [x, z] = coords.xz(E, N); return new THREE.Vector2(x, -z); };
  const prism = (ring, z0, z1, ...holes) => {
    const sh = new THREE.Shape(ring.map(toV)); for (const h of holes) if (h) sh.holes.push(new THREE.Path(h.map(toV)));
    const g = new THREE.ExtrudeGeometry(sh, { depth: z1 - z0, bevelEnabled: false });
    g.rotateX(-Math.PI / 2); g.translate(0, z0 - coords.H0, 0);
    const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) + p.getY(i), p.getZ(i) + p.getY(i));
    const m = new THREE.Mesh(g, conc); m.castShadow = m.receiveShadow = true;
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(g, 30), new THREE.LineBasicMaterial({ color: D.provisionalEdgeColor }));
    const grp = new THREE.Group(); grp.add(m, e); return grp;
  };
  const lbl = (text, ring, z) => { const c = ring.reduce((a, p) => [a[0] + p[0] / ring.length, a[1] + p[1] / ring.length], [0, 0]);
    const d = document.createElement('div'); d.className = 'lbl beam'; d.textContent = text; const o = new CSS2DObject(d); o.position.copy(coords.toLocal(c[0], c[1], z)); return o; };
  // one concrete, one outline: the parts share no volume and there is no line between them (tools/derive_joints.py pool_parts)
  const B = data.jointDisplay.bodies;
  const body = (key, only) => { const j = B[key], g = new THREE.Group();
    for (const p of j.pieces) if (!only || only(p)) { const m = prism(p.ringITM, coords.H0 + p.bottomRel, coords.H0 + p.topRel, ...(p.holesITM || [])); if (j.lines.length) m.remove(m.children[1]); g.add(m); }
    if (j.lines.length) g.add(jointLines(j, coords, D.provisionalEdgeColor)); return g; };
  const P = PL.pool, T = PL.tank;
  // slabs
  const ps = body('pool:slabs', p => coords.H0 + p.topRel > T.floorFinish + 0.01); ps.add(lbl(`בריכה · רצפה ${P.floorFinish.toFixed(2)} · תחתית ${P.slabUndersideWest.toFixed(2)}/${P.slabUndersideEast.toFixed(2)}`, P.outerITM, P.floorFinish + 0.4));
  registry.add(ps, { floor: 'unit', system: 'structure', stage: 'slab', layer: 'pool' }, { id: 'pool-floor', name: 'רצפת הבריכה (זמני)', status: 'provisional',
    rows: [['מפלס רצפה (גמר)', coords.fmtH(P.floorFinish)], ['תחתית (ראשי כלונסאות)', `${coords.fmtH(P.slabUndersideWest)} מערב · ${coords.fmtH(P.slabUndersideEast)} מזרח`],
      ['מפלס סיפון', coords.fmtH(P.deck)], ['שטח חוץ', `${P.area_m2.toFixed(2)} מ"ר`]], note: P.note, source: P.source });
  scene.add(ps);
  const ts = body('pool:slabs', p => coords.H0 + p.topRel <= T.floorFinish + 0.01); ts.add(lbl(`חדר מכונות / בור איזון · רצפה ${T.floorFinish.toFixed(2)}`, T.outerITM, T.floorFinish + 0.4));
  registry.add(ts, { floor: 'unit', system: 'structure', stage: 'slab', layer: 'pool' }, { id: 'pool-tank', name: 'רצפת חדר מכונות / בור איזון (זמני)', status: 'provisional',
    rows: [['רצפה (גמר)', coords.fmtH(T.floorFinish)], ['עובי רצפה', `${Math.round(T.slabThickness_m * 100)} ס"מ`], ['ראש כלונס 32', coords.fmtH(T.pile32Head)]], note: T.note, source: T.source });
  scene.add(ts);
  // walls (from the slab underside up to the deck)
  const RF = data.hatches.roof;   // the machine-room roof slab rests on the walls: section A draws it in one line with the deck slab around
  const wg = body('pool:walls');
  if (PL.channel) buildPoolChannel(ctx, body, lbl);
  // entry steps + lounge platform at the west end (solid concrete on the pool floor)
  for (const st of P.steps || []) wg.add(prism(st.ringITM, P.floorFinish, st.top));
  if (P.platform) { wg.add(prism(P.platform.ringITM, P.floorFinish, P.platform.top)); wg.add(lbl(`משטח רביצה ${P.platform.top.toFixed(2)}`, P.platform.ringITM, P.platform.top + 0.3)); }
  if (P.steps?.length) wg.add(lbl(`מדרגות ${P.steps.length} × 28`, P.steps[2].ringITM, P.steps[2].top + 0.3));
  const G = PL.gutter;
  if (G) {   // label of the overflow gutter
    const o = G.ringOuterITM, mid = [[(o[0][0] + o[1][0]) / 2, (o[0][1] + o[1][1]) / 2]];
    wg.add(lbl('תעלת גלישה', mid, G.lipTop + 0.3));
  }
  registry.add(wg, { floor: 'unit', system: 'structure', stage: 'walls', layer: 'pool' }, { id: 'pool-walls', name: 'קירות הבריכה, תעלת הגלישה, תעלת הכיסוי וחדר המכונות (זמני)', status: 'provisional',
    rows: [['ראש קיר (סיפון)', coords.fmtH(P.deck)], ['תעלת גלישה – רוחב / רצפה', G ? `${Math.round(G.width_m * 100)} ס"מ · ${coords.fmtH(G.floor)}` : '—'],
      ['תעלת כיסוי – רצפה / תחתית', PL.channel ? `${coords.fmtH(PL.channel.floor)} · ${coords.fmtH(PL.channel.bottom)}` : '—'], ['חדר מכונות – תחתית', coords.fmtH(T.slabUnderside)]],
    note: `${P.note} ${P.stepsNote || ''} ${G?.note || ''} ${T.note} ${T.joinedToPool || ''} ${PL.channel?.note || ''}`, source: `${P.source}; ${T.source}` });
  scene.add(wg);
  {
    const rg = new THREE.Group(); for (const p of RF.pieces) rg.add(prism(p.ringITM, RF.bottom, RF.top, ...p.holesITM));
    registry.add(rg, { floor: 'ground', system: 'structure', stage: 'slab', step: 'outdoorSlabs', layer: 'pool' }, { id: 'pool-roof', name: 'תקרת חדר המכונות – עם 2 פתחים למכסים (זמני)', status: 'provisional',
      rows: [['תחתית / ראש', `${RF.bottom.toFixed(2)} / ${RF.top.toFixed(2)} (${Math.round(RF.thickness_m * 100)} ס"מ)`], ['פתחים', data.hatches.hatches.map(h => `${h.label} ${Math.round(h.clear_m[0] * 100)}×${Math.round(h.clear_m[1] * 100)}`).join(' · ')]],
      source: RF.source, note: 'בחתך א התקרה מצוירת ברצף עם רצפת המשטח ונוצקת איתה. עובי לפי "גובה פנים 180" – זמני (open-issues #216).' });
    scene.add(rg);
  }
  return { poolArea_m2: P.area_m2, tankArea_m2: T.area_m2 };
}

// Pool-cover pit (data/structure/pool.json channel). An owner change with a poolChannel block (owner-changes.json, OC-18 –
// deeper pit) gives two variants: 'original' = as the plans (concrete + red outline of the pit void), 'changed' = the
// deepened pit in red, with its floor drain and the line to the balance tank. No dimensions here – all from the data.
function buildPoolChannel(ctx, body, lbl) {
  const { data, coords, registry, scene, display } = ctx;
  const C = data.pool.channel, D = display.framing;
  const oc = (data.ownerChanges?.changes || []).find(c => c.poolChannel);
  const H0 = coords.H0;
  const tags = { floor: 'unit', system: 'structure', stage: 'walls', layer: 'pool' };
  const rowsOf = (floor, bottom) => [['מידות פנים', `${Math.round(C.innerWidth_m * 100)} × ${Math.round(C.innerLength_m * 100)} ס"מ (k-21)`], ['רצפת הפיר', coords.fmtH(floor)], ['תחתית', coords.fmtH(bottom)], ['ראש הבטון', coords.fmtH(data.pool.pool.deckSlabTop)], ['סיפון (ריצוף)', coords.fmtH(C.top)], ['עומק מהסיפון', `${Math.round((C.top - floor) * 100)} ס"מ`]];
  // as the plans
  const g0 = body('pool:pit:orig');
  g0.add(lbl(`פיר כיסוי הבריכה · רצפה ${C.floor.toFixed(2)}`, C.outerITM, C.top + 0.4));
  if (oc) {   // red outline of the pit void (inside the walls) (shown in proposals mode only – js/tools/proposals.js)
    const v = (C.innerITM || C.outerITM).map(([E, N]) => { const [x, z] = coords.xz(E, N); return new THREE.Vector2(x, -z); });
    const inner = new THREE.Shape(v); const geo = new THREE.ExtrudeGeometry(inner, { depth: C.top - C.floor, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2); geo.translate(0, C.floor - H0, 0);
    g0.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: D.ownerChangeColor })));
  }
  registry.add(g0, tags, { id: 'pool-cover-pit', name: `פיר כיסוי הבריכה${oc ? ` – לפי התוכניות (${oc.id})` : ''}`, status: C.status,
    ...(oc ? { variant: { change: oc.id, show: 'original' } } : {}), rows: rowsOf(C.floor, C.bottom), note: C.note, source: C.source });
  scene.add(g0);
  if (!oc) return;
  // with the change: the deepened pit, in red
  const X = oc.poolChannel, floor = C.top - X.lidThickness_m - X.clearUnderLid_m, bottom = floor - X.slabThickness_m;
  const red = new THREE.MeshStandardMaterial({ color: D.ownerChangeColor, roughness: 0.6, transparent: true, opacity: 0.75, depthWrite: false });
  const g1 = body(`pool:pit:${oc.id}`);
  g1.traverse(o => { if (o.isMesh) { o.material = red; o.renderOrder = 3; } if (o.isLineSegments) o.material = new THREE.LineBasicMaterial({ color: D.ownerChangeColor }); });
  const tag = (text, pos) => { const d = document.createElement('div'); d.className = 'lbl oc-tag'; d.textContent = text; const o = new CSS2DObject(d); o.position.copy(pos); return o; };
  const c = C.outerITM.reduce((a, p) => [a[0] + p[0] / C.outerITM.length, a[1] + p[1] / C.outerITM.length], [0, 0]);
  g1.add(tag(`${oc.id} · פיר מועמק · רצפה ${floor.toFixed(2)} (${Math.round((C.top - floor) * 100)} מתחת לסיפון) · ${Math.round(X.clearUnderLid_m * 100)} נטו מתחת למכסה`, coords.toLocal(c[0], c[1], C.top + 0.45)));
  if (X.drain) {   // floor drain + line to the balance tank (schematic)
    const a = coords.toLocal(X.drain.pointITM[0], X.drain.pointITM[1], floor), b = coords.toLocal(X.drain.toTankITM[0], X.drain.toTankITM[1], floor);
    const dm = new THREE.Mesh(new THREE.CylinderGeometry(D.ownerDrainRadius_m, D.ownerDrainRadius_m, 0.01, 16), red); dm.position.copy(a).add(new THREE.Vector3(0, 0.006, 0));
    g1.add(dm, new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), new THREE.LineBasicMaterial({ color: D.ownerChangeColor })));
    g1.add(tag(`${oc.id} · ניקוז לבור האיזון (סכמטי)`, a.clone().add(new THREE.Vector3(0, 0.25, 0))));
  }
  registry.add(g1, tags, { id: `pool-cover-pit~${oc.id}`, name: `פיר כיסוי הבריכה – ${oc.id} (עם השינוי)`, status: 'owner-change', variant: { change: oc.id, show: 'changed' },
    rows: [...rowsOf(floor, bottom), ['נטו מתחת למכסה', `${Math.round(X.clearUnderLid_m * 100)} ס"מ (מכסה ${Math.round(X.lidThickness_m * 100)} ס"מ)`], ['לפי התכנית', `${coords.fmtH(C.floor)} · העמקה ${Math.round((C.floor - floor) * 100)} ס"מ`]],
    note: oc.description, source: oc.source });
  scene.add(g1);
}
