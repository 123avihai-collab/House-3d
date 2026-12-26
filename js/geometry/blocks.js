import * as THREE from 'three';
import { orientedBox } from './orientedBox.js';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { fitOf } from './joints.js';
import { shutterBoxShell, localFrame } from './windows.js';

// Stage 4a – block walls (data/architecture/blocks.json, tools/extract_blocks.py): every run laid course by course in the
// owner's block (blocks.json block: Ytong 60×25), half-block bond on every other course, blocks cut at the openings and at
// the run ends; the roller-shutter boxes sit inside the top of their openings (box height from the family in the permit
// sheet). Step "blockWalls" (after the skeleton). No dimensions here – block size, run geometry and levels come from the data.
export function buildBlocks(ctx) {
  const { data, coords, registry, scene, display } = ctx;
  const B = data.blocks; if (!B) return null;
  const DB = display.blocks, DF = display.framing;
  const BL = B.block.length_m, BH = B.block.height_m;
  const fullM = new THREE.MeshStandardMaterial({ color: DB.blockColor, roughness: 0.9 });
  const cutM = new THREE.MeshStandardMaterial({ color: DB.cutBlockColor, roughness: 0.9 });
  // the side of a block is a sliver seen from its edge: rounding brought it in front of the plaster, 6 mm away, as white dashes (Avihai 25.12.2026). Pushed back by its slope
  for (const m of [fullM, cutM]) { m.polygonOffset = true; m.polygonOffsetFactor = 1; m.polygonOffsetUnits = 0; }
  const boxM = new THREE.MeshStandardMaterial({ color: DB.shutterBoxColor, roughness: 0.6 });
  // owner changes (OC-n, data/changes): the changed element is red in both variants – as drawn: red outline; with the
  // change: red, half transparent, with a red OC-n tag
  const ocM = new THREE.MeshStandardMaterial({ color: DF.ownerChangeColor, roughness: 0.7, transparent: true, opacity: 0.55, depthWrite: false });
  const clashM = new THREE.MeshStandardMaterial({ color: DF.ownerChangeColor, roughness: 0.6 });
  registry.onChange((s) => boxM.color.set(s.finished || registry.covered ? display.finishedLook.box : DB.shutterBoxColor));   // the ochre only marks the box: in the finished house it is plastered
  const ocTag = (text, pos) => { const d = document.createElement('div'); d.className = 'lbl oc-tag'; d.textContent = text; const o = new CSS2DObject(d); o.position.copy(pos); return o; };
  const vmeta = (x) => (x.variant ? { variant: x.variant } : {});
  const lintM = new THREE.MeshStandardMaterial({ color: DB.lintelColor, roughness: 0.85 });
  // bonding (data/config/blocks.json bonding, Avihai 09.11): the adhesive shows grey in the joints (a grey body just inside
  // the block faces), the cement-mortar bed of the first course as a darker band at the foot of the wall
  const BD = data.blocksCfg?.bonding; const mortM = new THREE.MeshStandardMaterial({ color: DB.mortarColor, roughness: 1, polygonOffset: true, polygonOffsetFactor: 1 });
  const bedM = new THREE.MeshStandardMaterial({ color: DB.bedColor, roughness: 1 });
  const LT = data.blocksCfg?.lintel; const SIDE = { L: 'שמאל', R: 'ימין' };
  const unit = new THREE.BoxGeometry(1, 1, 1);
  // a lintel is one block bought ready and laid over the opening (Avihai 23.12.2026). In the data it comes in parts where the wall used to be split
  // into runs – also over two walls in one line (OC-5): the parts of an opening are drawn as one, on the wall of the first part
  const lintelsOf = (w) => {
    const out = [], [a, b] = w.axisITM, L = w.length_m, u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const same = B.walls.filter(v => v.floor === w.floor && v.variant?.change === w.variant?.change && v.variant?.show === w.variant?.show);
    for (const op of new Set((w.lintels || []).map(l => l.opening))) {
      const parts = same.flatMap(v => (v.lintels || []).filter(l => l.opening === op).map(l => {
        const [c, d] = v.axisITM, on = (s) => { const k = s / v.length_m, e = c[0] + (d[0] - c[0]) * k - a[0], n = c[1] + (d[1] - c[1]) * k - a[1]; return e * u[0] + n * u[1]; };
        const S = (fitOf(data, 'lintels', l.id) || [l.s0, l.s1]).map(on), hole = v.openings.filter(o => o.id === op).flatMap(o => [on(o.s0), on(o.s1)]);
        return { l, v, s0: Math.min(...S), s1: Math.max(...S), hole };
      }));
      if (parts[0].v !== w) continue;   // drawn with the wall of its first part
      const main = parts.find(p => !p.l.stubOf).l, s0 = Math.min(...parts.map(p => p.s0)), s1 = Math.max(...parts.map(p => p.s1)), hole = parts.flatMap(p => p.hole);
      if (parts.length === 1) { out.push({ ...main, s0, s1 }); continue; }
      const any = (k) => [...new Set(parts.flatMap(p => p.l[k] || []))];
      out.push({ ...main, s0, s1, length_m: s1 - s0, bearL_m: hole.length ? Math.max(0, Math.min(...hole) - s0) : main.bearL_m, bearR_m: hole.length ? Math.max(0, s1 - Math.max(...hole)) : main.bearR_m,
        continues: [], onConcrete: any('onConcrete'), intoCrossWall: any('intoCrossWall'), pier: any('pier'), shortBearing: any('shortBearing') });
    }
    return out;
  };
  const FLOOR = { unit: 'יחידת דיור', ground: 'קומת קרקע', first: "קומה א'" };
  const stats = { full: 0, cut: 0, area_m2: 0, byThickness: {}, boxes: 0 };
  // owner changes that cancel a block wall (owner-changes-geometry.json blocks.removeWalls, e.g. OC-10): the wall is the
  // "as drawn" variant – shown with a red outline while the change is off, gone with it on
  const removedBy = {};
  for (const [id, g] of Object.entries(data.ownerChangesGeometry?.changes || {})) for (const wid of g.blocks?.removeWalls || []) if (typeof wid === 'string') removedBy[wid] = id;
  // the chases and boxes of the electrical proposal (data/electrical/circuits.json) are really cut out of the blocks – from the step of the
  // electrical preparation on; before it the wall is whole. Two sets of blocks per wall, one shown at a time
  const EC = data.electricalCircuits, carve = {}, sets = [];   // and the niches of the concealed toilet frames (data/plumbing/fixtures.json)
  for (const c of [...(EC?.chases || []), ...(EC?.boxes || []).filter(b => b.host === 'block'), ...(data.fixtures?.niches || [])]) (carve[c.wall] ||= []).push([...c.s, ...c.z, ...(c.side > 0 ? [c.thickness_m / 2 - c.depth_m, c.thickness_m / 2 + 0.01] : [-c.thickness_m / 2 - 0.01, -c.thickness_m / 2 + c.depth_m])]);
  for (const w0 of B.walls) {   // the partitions of the units are gypsum: js/geometry/unitLayout.js
    const rb = w0.removedBy || removedBy[w0.id];   // blocks.json removedBy (resolved by a point in tools/extract_blocks.py) or an id in the change
    const w = rb && !w0.variant ? { ...w0, ownerChange: rb, variant: { change: rb, show: 'original' } } : w0;
    const [[E0, N0], [E1, N1]] = w.axisITM, L = w.length_m, t = w.thickness_m;
    const p0 = coords.toLocal(E0, N0, coords.H0), p1 = coords.toLocal(E1, N1, coords.H0);
    const dir = new THREE.Vector3().subVectors(p1, p0).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
    const full = [], cut = [];
    let k = 0, z = w.bottomRel;
    const D = w.courseDatum, bond = w.bond, mod = (a, m) => ((a % m) + m) % m;
    // same layout as tools/extract_blocks.py layout(): every block position is one block – full, or cut around the
    // openings / lintels / run ends / partial courses (its pieces drawn); the grid of the run is shifted by bond.g
    const holes = [...w.openings, ...(w.lintels || []), ...(w.voids || [])];   // voids: a merged run whose parts stand on / reach different levels
    const sub = (rects, o) => rects.flatMap(([xa, xb, za, zb]) => {
      if (o.s0 >= xb - 0.005 || o.s1 <= xa + 0.005 || o.z0 >= zb - 0.005 || o.z1 <= za + 0.005) return [[xa, xb, za, zb]];
      const out = [], a = Math.max(xa, o.s0), b = Math.min(xb, o.s1);
      if (o.s0 > xa + 0.005) out.push([xa, o.s0, za, zb]);
      if (o.s1 < xb - 0.005) out.push([o.s1, xb, za, zb]);
      if (o.z0 > za + 0.005) out.push([a, b, za, o.z0]);
      if (o.z1 < zb - 0.005) out.push([a, b, o.z1, zb]);
      return out.filter(r => r[1] - r[0] > 0.005 && r[3] - r[2] > 0.005);
    });
    let nFull = 0, nCut = 0; const glue = [], bed = [];
    const baseAt = (x) => (w.segments || []).find(sg => sg.s0 - 0.005 <= x && x <= sg.s1 + 0.005)?.bottomRel ?? w.bottomRel;
    while (z < w.topRel - 0.005) {
      const kk = D != null ? Math.round((z - D) / BH) : k;
      let nxt = D != null ? D + (kk + 1) * BH : z + BH; if (nxt - z < 0.005) nxt += BH;
      const h = Math.min(nxt - z, w.topRel - z), off = (BL / 2) * (mod(kk, 2));
      const r3 = (v) => Math.round(v * 1000) / 1000, TB = 0.008;   // same tolerance as tools/extract_blocks.py TOLB
      const x0 = bond ? r3(mod(bond.sign * (off + (bond.g || 0) - bond.p0), BL) - BL) : -off;
      for (let x = x0; x < L - TB; x += BL) {
        const xa = r3(Math.max(x, 0)), xb = r3(Math.min(x + BL, L)); if (xb - xa <= TB) continue;
        let pcs = [[xa, xb, z, z + h]]; for (const o of holes) pcs = sub(pcs, o);
        if (!pcs.length) continue;
        const isFull = pcs.length === 1 && xb - xa >= BL - TB && h >= BH - TB && pcs[0][0] === xa && pcs[0][1] === xb && pcs[0][2] === z && pcs[0][3] === z + h;
        if (isFull) { nFull++; full.push([xa, xb, z, h]); } else { nCut++; for (const [a, b, za, zb] of pcs) cut.push([a, b, za, zb - za]); }
        for (const [a, b, za, zb] of pcs) { glue.push([a, b, za, zb - za]); if (BD && za <= baseAt((a + b) / 2) + 0.005) bed.push([a, b, za, BD.firstCourse.calc_m]); }
      }
      k++; z += h;
    }
    // blocks beside concrete stop at its face (joints): the part inside is left out, the rest of the thickness stays. Counts unchanged
    const fits = fitOf(data, 'blocks', w.id) || [];
    const cuts = carve[String(w.id).split('~')[0]], fit = (list, more = []) => {
      let out = list;
      for (const [s0, s1, z0, z1, t0, t1] of [...fits, ...more]) out = out.flatMap((r) => {
        const [xa, xb, zz, h, ta = -t / 2, tb = t / 2] = r, a = Math.max(xa, s0), b = Math.min(xb, s1), c = Math.max(zz, z0), d = Math.min(zz + h, z1);
        if (b <= a || d <= c || t1 <= ta || t0 >= tb) return [r];
        return [[xa, a, zz, h, ta, tb], [b, xb, zz, h, ta, tb], [a, b, zz, c - zz, ta, tb], [a, b, d, zz + h - d, ta, tb], [a, b, c, d - c, ta, t0], [a, b, c, d - c, t1, tb]].filter(p => p[1] - p[0] > 0.005 && p[3] > 0.005 && p[5] - p[4] > 0.005);
      });
      return out;
    };
    const side = new THREE.Vector3(dir.z, 0, -dir.x);   // across the wall, same sense as the data (left of the axis)
    const mid = ([xa, xb, zz, h, ta = 0, tb = 0]) => { const c = p0.clone().addScaledVector(dir, (xa + xb) / 2).addScaledVector(side, (ta + tb) / 2); c.y = zz + h / 2; return c; };
    const g = new THREE.Group();
    for (const rough of cuts ? [0, 1] : [0]) for (const [list0, mat] of [[full, fullM], [cut, cutM]]) {
      const J = DB.joint_m / 2, ends = (r, p) => { const [xa, xb, z0, hh, ta = -t / 2, tb = t / 2] = p, a = xa + (xa === r[0] ? J : 0), c = z0 + (z0 === r[2] ? J : 0); return [a, xb - (xb === r[1] ? J : 0), c, z0 + hh - (z0 + hh > r[2] + r[3] - 1e-6 ? J : 0) - c, ta, tb]; };
      const list = rough ? list0.flatMap(r => fit([r], cuts).map(p => ends(r, p))) : fit(list0);   // a cut block stays one block: joints only round it, not round its pieces
      if (!list.length) continue;
      const im = new THREE.InstancedMesh(unit, mat, list.length), M = new THREE.Matrix4(), S = new THREE.Vector3(), jt = rough ? 0 : DB.joint_m;
      list.forEach((r, i) => {
        const [xa, xb, , h, ta = -t / 2, tb = t / 2] = r;
        S.set((xb - xa) - jt, h - jt, tb - ta); M.compose(mid(r), q, S); im.setMatrixAt(i, M);
      });
      im.castShadow = im.receiveShadow = true; g.add(im); if (cuts) { sets.push([im, rough]); im.visible = !rough; }
    }
    if (BD) for (const rough of cuts ? [0, 1] : [0]) for (const [list0, mat, tk, jt] of [[glue, mortM, t * DB.mortarInset, 0], [bed, bedM, t + DB.bedProud_m, 0]]) {
      const list = fit(list0, rough ? cuts : []);
      if (!list.length) continue;
      const im = new THREE.InstancedMesh(unit, mat, list.length), M = new THREE.Matrix4(), S = new THREE.Vector3();
      list.forEach((r, i) => { const [xa, xb, , h, ta = -t / 2, tb = t / 2] = r; S.set(xb - xa - jt, h, tk - t + tb - ta); M.compose(mid(r), q, S); im.setMatrixAt(i, M); });
      im.receiveShadow = true; im.userData.noSnap = true; g.add(im); if (cuts) { sets.push([im, rough]); im.visible = !rough; }
    }
    // with the change: the new / changed opening is filled red, half transparent (as the removed beam of OC-2) – Avihai 09.11
    if (w.ownerChange && w.variant?.show === 'changed') for (const o of w.openings) {
      const c = p0.clone().addScaledVector(dir, (o.s0 + o.s1) / 2); c.y = (o.z0 + o.z1) / 2;
      const m = new THREE.Mesh(unit, ocM); m.position.copy(c); m.quaternion.copy(q); m.scale.set(o.s1 - o.s0, o.z1 - o.z0, t * 1.02); m.renderOrder = 3; m.userData.ocZone = true; g.add(m);
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(unit), new THREE.LineBasicMaterial({ color: DF.ownerChangeColor })); e.position.copy(c); e.quaternion.copy(q); e.scale.copy(m.scale); g.add(e);
    }
    if (w.ownerChange) {
      g.add(orientedBox(g, DF.ownerChangeColor));
      if (w.variant?.show === 'changed') { const bb = new THREE.Box3().setFromObject(g); g.add(ocTag(w.ownerChange, new THREE.Vector3((bb.min.x + bb.max.x) / 2, bb.max.y + DB.labelLift_m, (bb.min.z + bb.max.z) / 2))); }
    } else if (w.status !== 'source') g.add(orientedBox(g, DF.provisionalEdgeColor));
    const asDrawn = w.variant?.show !== 'changed' && !w.sketch;
    const tc = Math.round(t * 100);
    if (asDrawn) { stats.full += nFull; stats.cut += nCut; stats.area_m2 += w.area_m2; if (w.bonding) { stats.mortar_l = (stats.mortar_l || 0) + w.bonding.mortar_l; stats.adhesive_l = (stats.adhesive_l || 0) + w.bonding.adhesive_l; } }
    if (asDrawn) { const bt = (stats.byThickness[tc] ||= { full: 0, cut: 0, area_m2: 0 }); bt.full += nFull; bt.cut += nCut; bt.area_m2 += w.area_m2; }
    registry.add(g, { floor: w.floor, system: 'walls', stage: 'walls', layer: w.sketch ? 'unitPartitions' : 'blockWalls', step: 'blockWalls' }, {
      id: w.id, name: w.sketch ? `מחיצה ${tc} ס"מ: ${w.name}` : `קיר בלוקים ${tc} ס"מ – ${FLOOR[w.floor] || w.floor}${w.ownerChange ? ` · ${w.ownerChange} ${w.variant?.show === 'changed' ? '(עם השינוי)' : '(לפי התוכניות)'}` : ''}`, status: w.status, ...vmeta(w),
      rows: [['בלוק', `${B.block.type} ${Math.round(BL * 100)}×${Math.round(BH * 100)}, עובי ${tc}`], ['אורך × גובה', `${L.toFixed(2)} × ${(w.topRel - w.bottomRel).toFixed(2)} מ'`],
        ['נדבכים', `${w.courses}`], ['בלוקים', `${nFull} שלמים + ${nCut} חתוכים (בלוק חתוך = בלוק אחד, גם כשנחתך לכמה חלקים)`], ['שטח נטו', `${w.area_m2.toFixed(2)} מ"ר`],
        ...(w.bonding && BD ? [['נדבך ראשון על טיט', `${w.bonding.firstCourse_m.toFixed(2)} מ' · ${w.bonding.mortar_l.toFixed(1)} ליטר טיט מלט (${Math.round(BD.firstCourse.calc_m * 100)} ס"מ)`],
          ['דבק בלוקים', `${w.bonding.adhesive_l.toFixed(1)} ליטר (${Math.round(BD.adhesive.calc_m * 1000)} מ"מ; אופקי ${w.bonding.bedJoints_m2.toFixed(2)} + אנכי ${w.bonding.headJoints_m2.toFixed(2)} מ"ר)`]] : []),
        ['פתחים', w.openings.map(o => o.id + (o.shutter ? ' (תריס)' : '')).join(', ') || '—'], ['תחתית / ראש', `${coords.fmtH(coords.H0 + w.bottomRel)} / ${coords.fmtH(coords.H0 + w.topRel)}`]],
      note: [w.note, 'הדבקה בשכבה דקה: נדבך ראשון על טיט מלט מפולס (הפס הכהה), מהנדבך השני דבק בלוקים 2–3 מ"מ (האפור במישקים). פריסת הנדבכים: חצי בלוק בדילוג בכל נדבך שני; נדבך עליון חתוך לגובה התקרה / הקורה.'].filter(Boolean).join(' '), source: w.source,
    });
    scene.add(g);
    // lintels (doors and windows): lintel block, one course on the head, bearing into the blocks (tools/extract_blocks.py)
    for (const lt of lintelsOf(w)) {
      const { s0: ls0, s1: ls1 } = lt, c = p0.clone().addScaledVector(dir, (ls0 + ls1) / 2); c.y = (lt.z0 + lt.z1) / 2;
      const m = new THREE.Mesh(unit, lintM); m.scale.set(ls1 - ls0 - DB.joint_m, lt.z1 - lt.z0 - DB.joint_m, t); m.position.copy(c); m.quaternion.copy(q);
      m.castShadow = m.receiveShadow = true;
      const lg = new THREE.Group(); lg.add(m);   // no outline (Avihai 09.11: the yellow lines around lintels / boxes)
      const bear = [...lt.onConcrete.map(x => `${SIDE[x]} – על הבטון`), ...(lt.continues || []).map(x => `${SIDE[x]} – המשך בקטע הסמוך`), ...(lt.intoCrossWall || []).map(x => `${SIDE[x]} – נכנס לקיר הבלוקים הניצב`), ...(lt.pier || []).map(x => `${SIDE[x]} – עד אמצע הפילר בין שני פתחים`), ...(lt.shortBearing || []).map(x => `${SIDE[x]} – בלי הישענות, לבדיקה`)];
      registry.add(lg, { floor: w.floor, system: 'walls', stage: 'walls', layer: 'lintels', step: 'blockWalls' }, {
        ...vmeta(w), id: lt.id, name: lt.closure ? `סגירה מעל ${lt.opening} – בין הארגז לבטון (לא משקוף)` : `משקוף ${lt.opening} – ${t >= (LT?.thinBelow_m ?? 0) ? LT?.type : LT?.typeThin}`, status: lt.status,
        ...(lt.closure ? { bodyKind: 'closure' } : {}),
        rows: lt.closure ? [['אורך', `${Math.round(lt.length_m * 100)} ס"מ`], ['חתך', `${Math.round(t * 100)} × ${Math.round((lt.z1 - lt.z0) * 100)} ס"מ`], ['תחתית', coords.fmtH(coords.H0 + lt.z0)], ['קיר', w.id]] : [['אורך משקוף', `${Math.round(lt.length_m * 100)} ס"מ (פתח ${Math.round((lt.length_m - lt.bearL_m - lt.bearR_m) * 100)} + הישענות ${Math.round(lt.bearL_m * 100)} / ${Math.round(lt.bearR_m * 100)})`],
          ['חתך', `${Math.round(t * 100)} × ${Math.round((lt.z1 - lt.z0) * 100)} ס"מ (עובי הקיר × נדבך)`], ['תחתית', coords.fmtH(coords.H0 + lt.z0)], ['קיר', w.id],
          ['הישענות', bear.join('; ') || (Math.min(lt.bearL_m, lt.bearR_m) < 0.05 ? 'בלי הישענות על בלוקים, לבדיקה' : `${Math.round(lt.bearL_m * 100)} / ${Math.round(lt.bearR_m * 100)} ס"מ`)]],
        note: lt.closure ? 'הבטון שמעל הפתח נושא את העומס. נשאר רווח קטן מנדבך אחד, ובלוק משקוף לא נכנס בו. חומר הסגירה לא מופיע בתוכניות.' : `בחירת אביחי: בלוק משקוף כמקובל. הישענות ${Math.round((LT?.bearing_m?.value ?? 0) * 100)} ס"מ – ${LT?.bearing_m?.source || ''}. זיון ויציקה לפי פרט יצרן / מהנדס.`, source: w.source,
      });
      scene.add(lg); if (asDrawn && !lt.closure) { stats.lintels = (stats.lintels || 0) + 1; stats.lintel_m = (stats.lintel_m || 0) + lt.length_m; }
    }
  }
  if (sets.length) { const from = registry.stepById('electricalRough'); registry.onChange((s) => { const on = s.stageIndex >= from ? 1 : 0; for (const [m, r] of sets) m.visible = r === on; }); }
  // roller-shutter boxes: inside the top of the opening; depth = the host wall (blocks.json depth_m – built-in box, Avihai 08.11)
  const covers = new Map(), coverOf = (mat) => covers.get(mat) || covers.set(mat, Object.assign(mat.clone(), { transparent: true, opacity: display.windows.coverOpacity, depthWrite: false })).get(mat);
  for (const b of B.shutterBoxes) {
    const o = data.openings?.openings?.find(x => x.id === b.opening); if (!o || b.box_m == null) continue;
    const w = B.walls.find(x => x.openings.some(y => y.id === b.opening)); const t = b.depth_m ?? (w ? w.thickness_m : display.openings.defaultWallDepth_m);
    // hollow, with the slot of the curtain (data/architecture/windows.json) – the mechanism inside is js/geometry/windows.js
    const wi = data.windows.items.find(x => x.id === b.opening && x.box && x.variant?.show === b.variant?.show); if (!wi) continue;
    const c = localFrame(coords, wi).at(0, (wi.box.v[0] + wi.box.v[1]) / 2, (wi.box.z[0] + wi.box.z[1]) / 2), mat = b.clash ? clashM : boxM;
    const g = shutterBoxShell(coords, wi, data.windowsCfg, fitOf(data, 'boxes', `SB-${b.opening}`) || [-o.width_m / 2, o.width_m / 2], mat, coverOf(mat)); if (b.ownerChange) g.add(orientedBox(g, DF.ownerChangeColor));
    const d = document.createElement('div'); d.className = 'lbl ' + (b.ownerChange ? 'oc-tag' : 'beam'); d.textContent = b.clash ? `התנגשות: ארגז ${b.opening} חודר ${Math.round(b.clash.into_m * 100)} ס"מ ל-B-27 · ${b.ownerChange}` : `ארגז תריס ${b.opening} · ${Math.round(b.box_m * 100)}${b.variant?.show === 'changed' ? ' · ' + b.ownerChange : ''}`;
    const lo = new CSS2DObject(d); lo.position.copy(c).add(new THREE.Vector3(0, b.box_m / 2 + DB.labelLift_m, 0)); g.add(lo);
    registry.add(g, { floor: b.floor, system: 'finishes', stage: 'walls', layer: 'shutterBoxes', step: 'blockWalls' }, {
      id: `SB-${b.opening}${b.variant?.show === 'changed' ? '~' + b.ownerChange : ''}`, name: `ארגז תריס גלילה – ${b.opening}${b.ownerChange ? ` · ${b.ownerChange} ${b.variant?.show === 'changed' ? '(עם השינוי)' : '(לפי התוכניות)'}` : ''}`, status: b.status, ...vmeta(b),
      rows: [['רוחב', `${Math.round(o.width_m * 100)} ס"מ`], ['גובה הארגז', `${Math.round(b.box_m * 100)} ס"מ (בתוך גובה הפתח, מתחת ל-O.K)`], ['עומק', `${Math.round(t * 100)} ס"מ – ארגז מובנה בעובי הקיר ${b.hostWall ?? ''}`]],
      note: [b.clash?.note, `גובה: ${b.status === 'source' ? 'מהתוכניות / הגרמושקה' : 'משוער'}. עומק: ${b.depthSource ?? 'עובי הקיר'}. רוחב: רוחב הפתח.`].filter(Boolean).join(' '), source: b.source,
    });
    scene.add(g); if (b.variant?.show !== 'changed') stats.boxes++;
  }
  // owner-change additions (blocks.json ownerAdditions – e.g. the OC-5 inner step): red, half transparent, 'changed' variant
  for (const a of B.ownerAdditions || []) {
    const shape = new THREE.Shape(a.ringITM.map(([E, N]) => { const p = coords.toLocal(E, N, coords.H0); return new THREE.Vector2(p.x, -p.z); }));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: a.topRel - a.bottomRel, bevelEnabled: false }); geo.rotateX(-Math.PI / 2); geo.translate(0, a.bottomRel, 0);
    const m = new THREE.Mesh(geo, ocM); const g = new THREE.Group(); g.add(m); g.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: DF.ownerChangeColor })));
    const bb = new THREE.Box3().setFromObject(m); g.add(ocTag(`${a.change} · מדרגה`, new THREE.Vector3((bb.min.x + bb.max.x) / 2, bb.max.y + DB.labelLift_m, (bb.min.z + bb.max.z) / 2)));
    registry.add(g, { floor: a.floor, system: 'finishes', stage: 'walls', layer: 'blockWalls', step: 'blockWalls' }, {
      id: a.id, name: `${a.kind === 'step' ? 'מדרגה פנימית' : 'תוספת'} – ${a.change} (עם השינוי)`, status: 'provisional', variant: { change: a.change, show: 'changed' },
      rows: [['רוחב', `${a.width_m?.toFixed(2)} מ'`], ['מפלסים', `${coords.fmtH(coords.H0 + a.bottomRel)} → ${coords.fmtH(coords.H0 + a.topRel)}`]], note: a.note, source: a.source,
    });
    scene.add(g);
  }
  return stats;
}
