import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { shown } from '../core/names.js';
import { jointOf } from './joints.js';

// Piles from data/structure/piles.json: cylinders from head level down to head − L.
export function buildPiles(ctx) {
  const { data, coords, registry, scene, materials, display } = ctx;
  const P = display.piles;
  const mat = materials.get('concretePile');
  // load over the allowed (OC-6): red with the one switch of the red marks – js/tools/proposals.js, owner-changes.json marks
  // "x-ray" copy drawn on top of the soil, so piles hidden under the ground stay visible
  const ghost = new THREE.MeshBasicMaterial({ color: P.ghostColor, transparent: true, opacity: P.ghostOpacity, depthTest: false, depthWrite: false });
  // nothing bears on the head (tools/check_pile_bearing.py → data/structure/pile-bearing.json) – query to the engineer, red with the one switch (js/tools/proposals.js)
  const bearing = Object.fromEntries((data.pileBearing?.piles || []).map(b => [b.id, b]));
  const stats = { count: 0, drill_m: 0, concrete_m3: 0, byType: {} };
  for (const p of data.piles.piles) {
    const headAbs = coords.H0 + p.headRel, tipAbs = coords.H0 + p.tipRel;
    // the pile ends under the beam it carries (joints, K-400 pile head detail); the level of the sheet stays in the rows below
    const cut = jointOf(data, `pile:${p.id}`)?.pieces || [], shownTop = cut.length ? coords.H0 + cut[0].topRel : headAbs;
    const len = shownTop - tipAbs, r = p.diameter_m / 2;
    const geo = new THREE.CylinderGeometry(r, r, len, P.radialSegments, 1);
    // world-metre UVs: u around circumference, v along length
    const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 * Math.PI * r, uv.getY(i) * len);
    const bg = bearing[p.id], gap = bg?.status === 'gap';
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(coords.toLocal(p.E, p.N, (shownTop + tipAbs) / 2));
    m.castShadow = true; m.receiveShadow = true;
    const g = new THREE.Group(); g.add(m);
    for (const q of cut.slice(1)) {   // beside a beam that only touches its side
      const o = coords.toLocal(p.E, p.N, coords.H0 + q.bottomRel);
      const sh = new THREE.Shape(q.ringITM.map(([E, N]) => new THREE.Vector2(E - p.E, N - p.N)));
      const pg = new THREE.ExtrudeGeometry(sh, { depth: q.topRel - q.bottomRel, bevelEnabled: false }); pg.rotateX(-Math.PI / 2);
      const pm = new THREE.Mesh(pg, m.material); pm.position.copy(o); pm.castShadow = pm.receiveShadow = true; g.add(pm);
    }
    // x-ray copy only while looking at the piles stage (later stages show beams / slabs in front of the piles)
    const gm = new THREE.Mesh(geo, ghost); gm.position.copy(m.position); gm.renderOrder = 5; gm.raycast = () => {};
    const gg = new THREE.Group(); gg.add(gm); scene.add(gg);
    const step = p.zone === 'basement' ? 'pilesBasement' : 'pilesOutside';   // outside the pit: drilled from existing ground, before the excavation
    registry.add(gg, { floor: p.zone === 'basement' ? 'unit' : 'ground', system: 'structure', stage: 'piles', step, stepTo: step, layer: 'piles' }, { name: `כלונס ${p.id} (שיקוף)`, kind: 'ghost', pickable: false });
    const div = document.createElement('div');
    div.className = 'lbl pile';
    div.textContent = p.id;
    const l = new CSS2DObject(div); l.position.copy(coords.toLocal(p.E, p.N, headAbs + P.labelLift_m)); g.add(l);
    const x = p.xlsxCheck;
    const util = x ? (p.designLoad_t / x.allowed * 100) : null;
    registry.add(g, { floor: p.zone === 'basement' ? 'unit' : 'ground', system: 'structure', stage: 'piles', step, layer: 'piles' }, {
      name: `כלונס ${p.id} · ø${Math.round(p.diameter_m * 100)} · L=${p.length_m} מ'`, kind: 'pile', id: p.id,
      rows: [
        ['קוטר', `${Math.round(p.diameter_m * 100)} ס"מ`],
        ['אורך L', `${p.length_m} מ'`],
        [p.sheetHeadRel != null ? 'מפלס ראש' : 'מפלס ראש (K-400)', coords.fmtH(headAbs)], ...(p.sheetHeadRel != null ? [['מפלס ראש ב-K-400', coords.fmtH(coords.H0 + p.sheetHeadRel)]] : []),
        ...(cut.length ? [['סיתות עד תחתית הבטון שמעל – לאישור הקונסטרוקטור', coords.fmtH(shownTop)]] : []),
        ['מפלס תחתית (ראש − L)', coords.fmtH(tipAbs)],
        ['מיקום (ITM)', coords.fmtEN(p.E, p.N)],
        ['עומס תכנוני', `${p.designLoad_t} טון`],
        ['עומס מותר (דוח קרקע 6.4)', x ? `${x.allowed} טון · ניצול ${util.toFixed(0)}%` : '—'],
        ['הצלבה מול טבלת הכלונסאות', x ? (x.match ? '✔ תואם' : '✘ לא תואם') : 'לא בטבלה'],
        ['מה יושב על הראש', !bg ? '—' : bg.status === 'nothing' ? 'אין אלמנט בנתונים' : bg.above.map(a => `${shown(data, a.id)} (תחתית ${coords.fmtH(coords.H0 + a.bottomRel)})`).join(', ') + (gap ? ` · ✘ פער ${Math.round(bg.gap_m * 100)} ס"מ` : ' · ✔')],
      ],
      note: p.headNote || (gap ? `שום דבר לא יושב על ראש הכלונס: ראש ${coords.fmtH(headAbs)} (K-400 + טבלת הכלונסאות), תחתית ${bg.above.map(a => shown(data, a.id)).join(', ')} ${coords.fmtH(coords.H0 + Math.min(...bg.above.map(a => a.bottomRel)))} – פער ${Math.round(bg.gap_m * 100)} ס"מ בלי אלמנט בגיליונות. לבירור מול הקונסטרוקטור (open-issues #PB1)` : p.overAllowed ? `מבוצע כמו בתוכנית K-400 (N=${p.designLoad_t} ט'). עומס תכנוני מעל המותר בדוח הקרקע (${x?.allowed} ט') – לבדיקה מול הקונסטרוקטור (open-issues #17)` : p.tipNote),
      source: p.source,
    });
    scene.add(g);
    stats.count++; stats.drill_m += p.length_m; stats.concrete_m3 += Math.PI * r * r * p.length_m;
    const key = `ø${Math.round(p.diameter_m * 100)} L=${p.length_m}`;
    stats.byType[key] = (stats.byType[key] || 0) + 1;
  }
  return stats;
}
