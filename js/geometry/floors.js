import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sheetName, OURS } from '../core/names.js';
import { jointOf, jointLines } from './joints.js';

// Stage 3 – floor skeleton (data/structure/floor-<floor>.json, tools/extract_floor.py): the floor slab, the walls and columns
// that rise from it, and its ceiling (slab + beams of the sheet above). No dimensions here – all come from the data.
// Tags: slab = {floor, stage 'slab'}; walls/columns = {floor, stage 'walls'}; ceiling slab/beams = {floor, stage 'ceiling'}.
export function buildFloorSkeleton(ctx, F) {
  const { data, coords, registry, scene, materials, display } = ctx;
  if (!F) return null;
  const D = display.framing; const floor = F.floor;
  const H = (rel) => coords.H0 + rel;
  const toV = ([E, N]) => { const [x, z] = coords.xz(E, N); return new THREE.Vector2(x, -z); };
  const prism = (ring, holes, zBot, zTop, mat) => {
    const s = new THREE.Shape(ring.map(toV)); for (const h of holes || []) s.holes.push(new THREE.Path(h.map(toV)));
    const g = new THREE.ExtrudeGeometry(s, { depth: zTop - zBot, bevelEnabled: false });
    g.rotateX(-Math.PI / 2); g.translate(0, zBot - coords.H0, 0);
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
      if (ay > 0.5) uv.setXY(i, p.getX(i), p.getZ(i)); else if (ax > 0.5) uv.setXY(i, p.getZ(i), p.getY(i)); else uv.setXY(i, p.getX(i), p.getY(i));
    }
    const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; return m;
  };
  // a cast slab's mesh: its outline minus the beams / walls / columns through its depth (data/structure/slab-display.json,
  // tools/derive_slab_display.py) – the beam shows its full section and no slab band shows inside it (Avihai 11.12.2026)
  const slabPrism = (s, zBot, zTop, mat) => {
    const j = data.jointDisplay?.bodies?.[`${floor}:${s.id}`] || jointOf(data, `${floor}:${s.id}`), parts = j ? j.pieces : data.slabDisplay?.slabs?.[s.id];   // j: also stops at a perimeter footing
    if (!parts?.length) return prism(s.footprintITM, s.holesITM, zBot, zTop, mat);
    const ms = parts.map(p => prism(p.ringITM, p.holesITM, j ? H(p.bottomRel) : zBot, j ? H(p.topRel) : zTop, mat));
    if (ms.length === 1) return ms[0];
    const m = new THREE.Mesh(mergeGeometries(ms.map(x => x.geometry), false), mat); m.castShadow = m.receiveShadow = true; return m;
  };
  // the slab piece where a wall / column below meets one on top, in the wall / column material – no grey slab band across a
  // wall face (Avihai 11.12.2026, model 7 screenshot). Added to the slab's group, display only.
  const slabBands = (g, s, zBot, zTop) => {
    const bs = data.slabDisplay?.bands?.[s.id]; if (!bs?.length) return;
    for (const kind of ['wall', 'column']) {
      const ps = bs.filter(b => b.kind === kind); if (!ps.length) continue;
      const mat = kind === 'column' ? concCol : concWall;
      const ms = ps.map(p => prism(p.ringITM, p.holesITM, zBot, zTop, mat));
      const m = ms.length === 1 ? ms[0] : new THREE.Mesh(mergeGeometries(ms.map(x => x.geometry), false), mat);
      m.castShadow = m.receiveShadow = true; g.add(m);
    }
  };
  const edges = (mesh, color) => new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 30), new THREE.LineBasicMaterial({ color }));
  const centroid = (ring) => ring.reduce((a, p) => [a[0] + p[0] / ring.length, a[1] + p[1] / ring.length], [0, 0]);
  const label = (text, ring, Habs, cls = 'lbl beam') => {
    const c = centroid(ring); const d = document.createElement('div'); d.className = cls; d.textContent = text;
    const o = new CSS2DObject(d); o.position.copy(coords.toLocal(c[0], c[1], Habs)); return o;
  };
  const conc = materials.get('concrete');
  // cast slabs lighter concrete, walls / columns / beams the usual concrete with a dark outline, so a wall on a beam reads as two elements (Avihai 11.12.2026)
  const concWall = materials.get('concreteWall'), concParapet = materials.get('concreteParapet'), changeHeld = materials.get('ownerChangeHeld'), concBeam = materials.get('concreteBeam'), concSlab = materials.get('concreteSlab'), concCol = materials.get('concreteColumn');   // columns muted burgundy concrete (Avihai 11.12.2026)
  const outline = (m) => edges(m, D.elementEdgeColor || '#7d848a');
  // display only: beams a hair bigger than the slab, columns a hair bigger than the beams, so where faces meet in one plane the
  // beam shows its full section and the slab never cuts through it (Avihai 11.12.2026). Quantities / labels use the sheet sizes.
  const EB = D.beamInflate_m ?? 0.003, EC = D.columnInflate_m ?? 0.005;
  const grow = (ring, e) => ring.map((p, i) => {   // offset a convex ring outward by e
    const a = ring[(i + ring.length - 1) % ring.length], b = ring[(i + 1) % ring.length];
    const n = (q, r) => { const dx = r[0] - q[0], dy = r[1] - q[1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l]; };
    const c = centroid(ring); let n1 = n(a, p), n2 = n(p, b);
    if ((p[0] - c[0]) * (n1[0] + n2[0]) + (p[1] - c[1]) * (n1[1] + n2[1]) < 0) { n1 = [-n1[0], -n1[1]]; n2 = [-n2[0], -n2[1]]; }
    const k = e / (1 + n1[0] * n2[0] + n1[1] * n2[1] || 1); return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k];
  });
  const flagged = (st) => st === 'provisional' || st === 'approx';
  const stats = { slab_m3: 0, walls_m3: 0, columns_m3: 0, ceiling_m3: 0, beams_m3: 0, beamsMissing: [] };
  const L = (k) => `${floor}${k}`;   // layer ids: groundSlab, groundWalls, groundColumns, groundCeiling, groundCeilingBeams

  // floor slab – one panel per drawn face of K-21, each in its zone (house / entry / mamad / terraces / yards / parking)
  const OUTDOOR = new Set(ctx.data.tags.outdoorZones || []);   // cast after the house shell (step outdoorSlabs)
  for (const s of F.slab) {
    const mamad = s.zone === 'mamad';   // concrete like the house slab; purple edge = per the (missing) shelter plan
    const m = slabPrism(s, H(s.bottomRel), H(s.topRel), concSlab);
    const g = new THREE.Group(); g.add(m); if (flagged(s.status)) g.add(edges(m, mamad ? D.ownerChangeColor : D.provisionalEdgeColor)); else g.add(outline(m));
    slabBands(g, s, H(s.bottomRel), H(s.topRel));
    const ghost = false;
    g.add(label(`${s.zoneLabel} · O.K=${s.topRel.toFixed(2)} D=${Math.round(s.thickness_m * 100)}`, s.footprintITM, H(s.topRel) + D.labelLift_m));
    if (!ghost) stats.slab_m3 += s.area_m2 * s.thickness_m;
    const bs = data.jointDisplay?.bodies?.[`${floor}:${s.id}`], ext = bs && data.ownerChangesGeometry?.changes?.[bs.change]?.slab;   // a strip added by Avihai's decision, cast with this slab
    if (ext) stats.slab_m3 += ext.area_m2 * ext.thickness_m;
    const area = s.area_m2 + (ext?.area_m2 || 0);
    const layer = s.zone === 'mamad' ? L('Mamad') : OUTDOOR.has(s.zone) ? L('OutdoorSlabs') : L('Slab');
    registry.add(g, { floor, system: 'structure', stage: 'slab', layer, ...(OUTDOOR.has(s.zone) ? { step: 'outdoorSlabs' } : {}) }, {
      id: s.id, label: sheetName(data, s.id).label, name: `${sheetName(data, s.id).label} (${OURS})`, status: s.status,
      rows: [['שם בתוכנית', '— (אין שם בגיליון)'], [OURS, sheetName(data, s.id).label], ['אזור', s.zoneLabel], ['מפלס עליון (O.K)', coords.fmtH(H(s.topRel))], ['עובי', `${Math.round(s.thickness_m * 100)} ס"מ`], ['שטח', `${area.toFixed(2)} מ"ר`],
        ['נפח בטון', `${(area * s.thickness_m).toFixed(2)} מ"ק`], ...(ext ? [['כולל רצועה', `מאחורי הבריכה עד החומה (${bs.change}), ${ext.area_m2.toFixed(2)} מ"ר – עובי וזיון זמניים, ממתין לקונסטרוקטור`]] : [])],
      note: s.note || '', source: ext ? `${s.source}; ${ext.source}` : s.source,
    });
    scene.add(g);
  }
  // zones without a slab: English courtyards (open down to the basement), stairs down, garden – dashed outline + label
  for (const o of F.openZones || []) {
    const ring = o.footprintITM.concat([o.footprintITM[0]]);
    const pts = ring.map(([E, N]) => coords.toLocal(E, N, H(F.slab[0]?.topRel ?? 0)));
    const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: D.ownerChangeRemovedColor, dashSize: 0.2, gapSize: 0.12 }));
    ln.computeLineDistances(); ln.userData.annotation = true;
    const g = new THREE.Group(); g.add(ln); g.add(label(`${o.label} – בלי רצפה`, o.footprintITM, H(F.slab[0]?.topRel ?? 0) + D.labelLift_m, 'lbl removed'));
    registry.add(g, { floor, system: 'structure', stage: 'slab', layer: L('OpenZones') }, { name: `${o.label} (${o.area_m2.toFixed(1)} מ"ר)`, pickable: false, note: o.note, source: o.source });
    scene.add(g);
  }
  // tops of the basement / light-well walls that stop at the ground level (grey fill in K-21): cast with the basement walls
  for (const c of F.basementWallCaps || []) {
    const m = prism(c.footprintITM, c.holesITM, H(c.bottomRel), H(c.topRel), concWall);
    const g = new THREE.Group(); g.add(m); g.add(edges(m, D.provisionalEdgeColor));
    registry.add(g, { floor: 'ground', system: 'structure', stage: 'slab', layer: 'groundSlab' }, {   // cast with the ground slab (ק9/ק10)
      name: `ראש קיר מרתף (${c.wall}) עד מפלס הקרקע`, status: c.status,
      rows: [['תחתית / ראש', `${coords.fmtH(H(c.bottomRel))} / ${coords.fmtH(H(c.topRel))}`]], note: c.note, source: c.source,
    });
    scene.add(g);
  }
  // lean concrete + void formers under the suspended ground slab and the K-21 beams outside the basement (ק14): laid before
  // the pour – under the house in step "underSlab", under the outdoor slabs / beams with them
  if (F.underSlab?.pieces?.length) {
    const U = F.underSlab, total = U.buildUp.reduce((a, b) => a + b.thickness_m, 0);
    const formerM = materials.get('voidFormer'), boardM = materials.get('formerBoard'), leanM = materials.get('leanConcrete');
    const mats = U.buildUp.map(b => (/פוליביד|הפרדה/.test(b.item) ? formerM : leanM));
    // the lean concrete (no reinforcement) and the void formers are two elements, each with its own layer and colour (Avihai 23.12.2026)
    for (const outdoor of [false, true]) for (const lean of [true, false]) {
      const ps = U.pieces.filter(p => OUTDOOR.has(p.zone) === outdoor); if (!ps.length) continue;
      const g = new THREE.Group(); let area = 0;
      for (const p of ps) {
        let z = p.topRel - total; area += p.area_m2;
        // the outer face of the void formers is closed by vertical concrete boards (K-400 – "לוחות בטון אנכיים") – side faces in
        // concrete, so no box shows where the slab steps down to a lower one (Avihai's note 1 / ק19)
        U.buildUp.forEach((b, i) => {   // what is left around the piles, footings and beams (joints)
          if ((mats[i] === leanM) !== lean) { z += b.thickness_m; return; }
          const n = U.pieces.indexOf(p), js = jointOf(data, `lean:${n}:${i}`)?.pieces || [{ ringITM: p.footprintITM, holesITM: p.holesITM, bottomRel: z, topRel: z + b.thickness_m }];
          for (const q of js) { const m = prism(q.ringITM, q.holesITM, H(q.bottomRel), H(q.topRel), mats[i]); if (mats[i] === formerM) m.material = [formerM, boardM]; g.add(m); }
          z += b.thickness_m; });
      }
      registry.add(g, { floor: 'ground', system: 'structure', stage: 'slab', layer: lean ? 'leanConcrete' : 'underSlabFormers', step: outdoor ? 'outdoorBeams' : 'underSlab' }, {
        name: `${lean ? 'בטון רזה (בלי זיון)' : 'ארגזי פוליביד'} – ${outdoor ? 'מתחת לרצפות ולקורות החוץ' : 'מתחת לרצפת הבית ולקורות K-21'}`,
        rows: [...U.buildUp.filter((b, i) => (mats[i] === leanM) === lean).map(b => [b.item, `${Math.round(b.thickness_m * 100)} ס"מ`]), ['שטח', `${area.toFixed(1)} מ"ר`],
          ['מתחת ל-', [...new Set(ps.map(p => p.on))].join(', ')]],
        note: U.note, source: [...new Set(U.buildUp.filter((b, i) => (mats[i] === leanM) === lean).map(b => b.source))].join('; '),
      });
      scene.add(g);
    }
  }
  // joints between columns, beams and walls: the element that gives way comes in pieces from data/structure/joint-display.json
  // (tools/derive_joints.py). A column under ceiling beams runs through the node up to the slab (columnTops), the beam stops at its faces.
  const joint = (id) => jointOf(data, `${floor}:${id}`);
  const inJoint = (g, j, mat, color) => { for (const p of j.pieces) g.add(prism(p.ringITM, p.holesITM, H(p.bottomRel), H(p.topRel), mat)); if (color) g.add(jointLines(j, coords, color)); };
  // walls rising from the floor
  const wg = new THREE.Group(); const wNotes = new Set();
  const onHold = new Set((data.ownerChanges?.changes || []).filter(o => o.onHold).map(o => o.id));   // a change put on hold: its wall is shown as a normal wall (Avihai 11.12.2026, OC-2)
  // what the sheet draws as one continuous concrete of one pour is one element (joint-display.json bodies – Avihai 23.12.2026):
  // touching walls, the mamad walls, the roof parapets. The parts stay in the data (rebar, openings, quantities)
  const bodies = Object.entries(data.jointDisplay?.bodies || {}).filter(([k, b]) => k.startsWith(`${floor}:`) && b.walls);
  const inBody = new Set(bodies.flatMap(([, b]) => b.walls)), wallById = new Map(F.walls.map(w => [w.id, w]));
  for (const [, b] of bodies) {
    const g = new THREE.Group(), ws = b.walls.map(id => wallById.get(id)), one = (f) => [...new Set(ws.map(f))], sum = (f) => ws.reduce((s, w) => s + f(w), 0);
    const flag = ws.some(w => flagged(w.status)), tags = ws.filter(w => w.tag), main = ws.find(w => !w.tag);
    inJoint(g, b, b.kind === 'parapet' ? concParapet : concWall, D.elementEdgeColor);
    for (const w of tags) g.add(label(w.tag, w.footprintITM, H(w.topRel) + D.labelLift_m));
    const vol = sum(w => w.area_m2 * (w.topRel - w.bottomRel)); stats.walls_m3 += vol;
    const ours = main ? sheetName(data, main.id).label : '', sheet = ours.split(' · ')[0];
    const name = b.kind === 'mamad' ? `${sheet} · קירות הממ"ד – יציקה אחת` : b.kind === 'parapet' ? `${sheet} · מעקות הגג – יציקה אחת` : `${tags.map(w => `קיר ${w.tag} + `).join('')}${ours} (${OURS})`;
    const range = (f) => { const v = ws.map(f), a = Math.min(...v).toFixed(2), z = Math.max(...v).toFixed(2); return a === z ? a : `${a}–${z}`; };   // the box of an L or a ring says nothing about the wall itself
    registry.add(g, { floor, system: 'structure', stage: 'walls', layer: L('Walls'), ...(b.kind === 'mamad' ? { step: 'groundCeiling' } : {}) }, {
      id: b.walls[0], parts: b.walls, bodyKind: b.kind, label: tags.length ? tags.map(w => w.tag).join(' + ') : name, name, status: flag ? 'approx' : ws[0].status,
      size: [['אורך כולל', sum(w => w.area_m2 / w.thickness_m).toFixed(2)], ['עובי', range(w => w.thickness_m)], ['גובה', range(w => w.topRel - w.bottomRel)]],
      rows: [['יציקה', 'אלמנט אחד – כך הוא מצויר ברצף בגיליון'], ['תחתית / ראש', `${one(w => coords.fmtH(H(w.bottomRel))).join(' · ')} / ${one(w => coords.fmtH(H(w.topRel))).join(' · ')}`], ['יושב על', one(w => (w.standsOn || '').replace(/ \(מפלסי הנקודה.*$/, '').replace(/^רצפה \w+$/, 'רצפת הקרקע')).filter(Boolean).join(' · ') || '— (חסר במקורות)'],
        ...(ws.some(w => w.openings?.length) ? [['פתחים', ws.flatMap(w => w.openings || []).join(', ')]] : []), ['נפח בטון', `${vol.toFixed(2)} מ"ק`]],
      note: b.kind === 'mamad' ? 'כל קירות הממ"ד נוצקים יחד עם התקרה והקורות שמעליהם כגוף אחד (שלב תקרת הקרקע).'
        : b.kind === 'parapet' ? 'מעקה מעל קיר מתחיל בראש התקרה (+6.90). מעל פתח הוא יורד ל-+6.65 ותופס את שפת התקרה כמו קורה – לפי המפלסים "+8.00 / +6.65" ב-K-41. מפלס הפסקת היציקה לא כתוב בגיליונות.' : one(w => w.note).filter(Boolean).join(' '),
      source: one(w => w.source).join('; '),
    });
    scene.add(g);
  }
  for (const w of F.walls) {
    if (inBody.has(w.id)) continue;
    const cancelledBy = w.cancelledBy && !onHold.has(w.cancelledBy) ? w.cancelledBy : null;
    const heldBy = w.cancelledBy && onHold.has(w.cancelledBy) ? w.cancelledBy : null;   // Avihai's change on hold: the wall as in the plans, in bright red (Avihai 11.12.2026)
    // a wall with windows / doors (tools/extract_openings.py): its pieces around the openings + concrete sill / lintel in them
    const g = new THREE.Group();
    const pieces = w.partsITM ? w.partsITM.map((p) => [p.ringITM, p.holesITM, w.bottomRel, w.topRel]) : [[w.footprintITM, w.holesITM, w.bottomRel, w.topRel]];
    for (const f of w.infill || []) pieces.push([f.ringITM, [], f.bottomRel, f.topRel]);
    for (const f of w.raisedITM || []) pieces.push([f.ringITM, f.holesITM, f.bottomRel, f.topRel]);   // part with no beam above: up to the slab (ק17)
    const jw = joint(w.id), wmat = heldBy ? changeHeld : w.displayKind === 'parapet' ? concParapet : concWall;   // display colour only: roof parapets teal (Avihai 11.12.2026)
    if (jw) inJoint(g, jw, wmat, cancelledBy || heldBy ? D.ownerChangeRemovedColor : flagged(w.status) ? D.provisionalEdgeColor : D.elementEdgeColor);
    else for (const [r, h, b, t] of pieces) {
      const m = prism(r, h, H(b), H(t), wmat); g.add(m);
      if (cancelledBy || heldBy) g.add(edges(m, D.ownerChangeRemovedColor)); else if (flagged(w.status)) g.add(edges(m, D.provisionalEdgeColor)); else g.add(outline(m));
    }
    if (w.tag) g.add(label(w.tag, w.footprintITM, H(w.topRel) + D.labelLift_m));
    const wn = sheetName(data, w.id);   // W8 from the sheet, or our name (no name on the sheet)
    if (heldBy) g.add(label(`${wn.label} – השינוי שלך בהמתנה לקונסטרוקטור`, w.footprintITM, H(w.topRel) + 2 * D.labelLift_m, 'lbl removed'));
    if (cancelledBy) g.add(label(`מבוטל בהצעה ${cancelledBy} – ${w.tag ? `קיר ${w.tag}` : wn.label}`, w.footprintITM, H(w.topRel) + 2 * D.labelLift_m, 'lbl removed'));
    stats.walls_m3 += w.area_m2 * (w.topRel - w.bottomRel);
    // mamad walls: cast with the ceiling as one body (Avihai's note 10)
    registry.add(g, { floor, system: 'structure', stage: 'walls', layer: L('Walls'), ...(floor === 'roof' && w.bottomRel < (data.tags.floors.find(f => f.id === 'roof')?.level ?? 99) - 0.5 ? { step: 'firstWalls' } : {}), ...(w.mamad ? { step: 'groundCeiling' } : {}) }, {
      ...(cancelledBy ? { variant: { change: cancelledBy, show: 'original' } } : {}),
      // names only from the plans (Avihai's note 2.7, 11.12.2026): the sheet's wall tag, else our name from the plan
      // (data/structure/our-names.json) marked OURS; the model id is internal and never shown
      id: w.id, label: wn.label, name: w.tag ? `קיר ${w.tag} – ${({ ground: 'קומת קרקע', first: "קומה א'", roof: 'מעל הגג' })[floor] || floor}` : `${wn.label} (${OURS})`, status: w.status,
      rows: [['שם בתוכנית', w.tag ? `${w.tag}${w.tagK41 ? ` (K-31 ו-K-41: ${w.tagK41})` : ''}` : '— (אין שם בגיליון)'], ...(w.tag ? [] : [[OURS, wn.label]]),
        ['תחתית / ראש', `${coords.fmtH(H(w.bottomRel))} / ${coords.fmtH(H(w.topRel))}`], ['יושב על', w.standsOn || '— (חסר במקורות)'], ['עובי (מהשרטוט)', `${Math.round(w.thickness_m * 100)} ס"מ`],
        ...(w.noRebar ? [['זיון', 'אין פרט – לא נבנה במודל']] : []),
        ...(w.openings?.length ? [['פתחים', `${w.openings.join(', ')} (אדן / משקוף בטון)`]] : []),
        ['נפח בטון', `${(w.area_m2 * (w.topRel - w.bottomRel)).toFixed(2)} מ"ק`]],
      note: [w.mamad ? 'קיר ממ"ד – נוצק יחד עם התקרה והקורות שמעליו כגוף אחד (שלב תקרת הקרקע).' : '', cancelledBy ? `מבוטל בהצעה ${cancelledBy} (כפתור "שינויים") – מוצג כאן לפי התוכניות.` : '', heldBy ? 'באדום: השינוי שלך מ-7.11 (ביטול הקיר וקורת זיז מהפינה) בהמתנה לקונסטרוקטור. הקיר מוצג לפי התוכניות.' : '',
        w.note || 'תחתית = ראש האלמנט שמתחתיו (רצפה / קורה); ראש = תחתית תקרת K-31.', w.noRebar ? w.noRebarNote : ''].filter(Boolean).join(' '), source: w.source,
    });
    if (w.note) wNotes.add(w.note);
    scene.add(g);
  }
  for (const c of F.columns) {
    const g = new THREE.Group(), jc = joint(c.id), top = data.jointDisplay?.columnTops?.[`${floor}:${c.id}`] ?? c.topRel;
    if (jc) inJoint(g, jc, concCol, flagged(c.status) ? D.provisionalEdgeColor : D.elementEdgeColor);
    else {
      const m = prism(c.footprintITM.length === 4 ? grow(c.footprintITM, EC) : c.footprintITM, [], H(c.bottomRel), H(top) + (top > c.topRel ? EC : 0), concCol);
      g.add(m); g.add(flagged(c.status) ? edges(m, D.provisionalEdgeColor) : outline(m));
    }
    for (const q of c.foot?.pieces || []) { const m = prism(q.ringITM, [], H(q.bottomRel), H(c.bottomRel), concCol); g.add(m); g.add(outline(m)); }   // a column longer than the upstand beam it stands on: closed down to the slab
    g.add(label(`${c.id} ${c.size_cm[0]}/${c.size_cm[1]}`, c.footprintITM, H(c.topRel) + D.labelLift_m));
    stats.columns_m3 += (c.topRel - c.bottomRel) * c.size_cm[0] * c.size_cm[1] / 1e4;   // quantities as on the sheet (the node above is counted with the beam, as before)
    registry.add(g, { floor, system: 'structure', stage: 'walls', layer: L('Columns') }, {
      grown: [jc || c.footprintITM.length === 4 ? 2 * EC : 0, jc ? 2 * EC : top > c.topRel ? EC : 0], id: c.id, name: `עמוד ${c.id}${c.tagK41 && `C${c.tagK41}` !== c.id ? ` (ב-K-41: "${c.tagK41}")` : ''} ${c.size_cm[0]}/${c.size_cm[1]}${floor === 'first' ? " – קומה א'" : ''}`, status: c.status,
      rows: [...(c.ledge ? [['מדרגה מול ' + c.ledge.beam, `רצועה ${Math.round(c.ledge.width_m * 100)} ס"מ נעצרת ${Math.round(c.ledge.stepHeight_m * 100)} ס"מ מתחת לראש הקורה (כמו ב-K-41)`]] : []), ['חתך', `${c.size_cm[0]}/${c.size_cm[1]} ס"מ (תווית: ${c.tagSize_cm.join('/') || '—'})`], ['תחתית / ראש', `${coords.fmtH(H(c.bottomRel))} / ${coords.fmtH(H(c.topRel))}`], ['יושב על', c.standsOn || '— (חסר במקורות)']],
      note: [c.note, c.foot?.note].filter(Boolean).join(' '), source: c.source,
    });
    scene.add(g);
  }
  // ceiling = slab + beams of the sheet above
  const C = F.ceiling;
  if (C) {
    for (const s of C.slab) {
      const m = slabPrism(s, H(s.bottomRel), H(s.topRel), concSlab);
      const g = new THREE.Group(); g.add(m); if (flagged(s.status)) g.add(edges(m, D.provisionalEdgeColor)); else g.add(outline(m));
      slabBands(g, s, H(s.bottomRel), H(s.topRel));
      if (s.area_m2 > 2) g.add(label(`${F.ceilingLabel || 'תקרה'} O.K=${s.topRel.toFixed(2)} D=${Math.round(s.thickness_m * 100)}`, s.footprintITM, H(s.topRel) + D.labelLift_m));
      stats.ceiling_m3 += s.area_m2 * s.thickness_m;
      registry.add(g, { floor, system: 'structure', stage: 'ceiling', layer: L('Ceiling') }, {
        id: s.id, label: sheetName(data, s.id).label, name: `${F.ceilingLabel || 'תקרת קומת הקרקע'} – ${sheetName(data, s.id).label} (${OURS})`, status: s.status,
        rows: [['שם בתוכנית', '— (אין שם בגיליון)'], [OURS, sheetName(data, s.id).label], ['מפלס עליון (O.K)', coords.fmtH(H(s.topRel))], ['עובי', `${Math.round(s.thickness_m * 100)} ס"מ`], ['שטח', `${s.area_m2.toFixed(2)} מ"ר`]],
        note: (C.mamad?.length ? `כולל תקרת הממ"ד (${C.mamad.map(o => o.area_m2.toFixed(1)).join(', ')} מ"ר) – עובי ומפלס לפי תוכנית הג"א (חסרה). ` : '') + 'האזור המזרחי בלי תקרה ב-+3.70 – חלל כפול (סימון אלכסונים ב-K-31).', source: s.source,
      });
      scene.add(g);
    }
    for (const b of C.beams) {
      if (!b.axisITM) { stats.beamsMissing.push(b.id); continue; }
      const [[E1, N1], [E2, N2]] = b.axisITM;
      const len = Math.hypot(E2 - E1, N2 - N1), ux = (E2 - E1) / len, uy = (N2 - N1) / len, hw = b.width_m / 2;
      const ring = [[E1 - uy * hw, N1 + ux * hw], [E2 - uy * hw, N2 + ux * hw], [E2 + uy * hw, N2 - ux * hw], [E1 + uy * hw, N1 - ux * hw]];
      const g = new THREE.Group(), jb = joint(b.id);
      if (jb) inJoint(g, jb, concBeam, flagged(b.status) ? D.provisionalEdgeColor : D.elementEdgeColor);
      else {
        const A = [E1 - ux * EB, N1 - uy * EB], B = [E2 + ux * EB, N2 + uy * EB], w2 = hw + EB;
        const m = prism([[A[0] - uy * w2, A[1] + ux * w2], [B[0] - uy * w2, B[1] + ux * w2], [B[0] + uy * w2, B[1] - ux * w2], [A[0] + uy * w2, A[1] - ux * w2]], [], H(b.bottomRel) - EB, H(b.topRel) + EB, concBeam);
        g.add(m); g.add(flagged(b.status) ? edges(m, D.provisionalEdgeColor) : outline(m));
      }
      const bn = b.numbered === false ? sheetName(data, b.id) : null;   // no number on the sheet: our name
      g.add(label(`${b.pergola ? 'פרגולה · ' : ''}${bn ? 'ללא מספר' : b.id} ${Math.round(b.width_m * 100)}/${Math.round(b.depth_m * 100)}`, ring, H(b.topRel) + D.labelLift_m));
      // volume below / above the slab only (the part inside the slab is counted with the slab)
      const sl = C.slab[0]; const ov = sl && !b.pergola ? Math.max(0, Math.min(b.topRel, sl.topRel) - Math.max(b.bottomRel, sl.bottomRel)) : 0;
      stats.beams_m3 += len * b.width_m * (b.depth_m - ov);
      // perimeter beams of the roof: cast with the parapets as one ring (Avihai's notes 2.4 / 2.5 – step roofWalls)
      registry.add(g, { floor, system: 'structure', stage: 'ceiling', layer: L('CeilingBeams'), ...(b.castWith ? { step: b.castWith } : {}) }, {
        ceilTopRel: C.slab.length ? Math.max(...C.slab.map(x => x.topRel)) : b.topRel,
        grown: [2 * EB, 2 * EB], id: b.id, label: bn ? bn.label : b.id, name: bn ? `${bn.label} (${OURS}) – ${F.ceilingLabel || 'תקרת הקרקע'}` : `${b.pergola ? 'קורת פרגולה' : 'קורה'} ${b.id} · ${Math.round(b.width_m * 100)}/${Math.round(b.depth_m * 100)} – ${F.ceilingLabel || 'תקרת הקרקע'}`, status: b.status,
        rows: [...(bn ? [['שם בתוכנית', '— (רק חתך, בלי מספר קורה)'], [OURS, bn.label]] : []), ['חתך (רוחב/גובה)', `${Math.round(b.width_m * 100)}/${Math.round(b.depth_m * 100)} ס"מ`], ['מפלס עליון (O.K)', coords.fmtH(H(b.topRel))],
          ['מפלס תחתון', coords.fmtH(H(b.bottomRel))], ['אורך', `${len.toFixed(2)} מ'`]],
        note: [b.pergola ? 'פרגולה: אין תקרה משני צידי הקורה – מסגרת פתוחה.' : '', C.slab.length && b.topRel > C.slab[0].topRel + 0.01 ? 'קורה הפוכה – בולטת מעל פני התקרה.' : '', b.note || ''].filter(Boolean).join(' '), source: b.source,
      });
      scene.add(g);
    }
  }
  return stats;
}
