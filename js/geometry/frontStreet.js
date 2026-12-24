import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { regionMesh } from './terrain.js';
import { makeStreetHeights, alongStreet, streetRibbon } from './streetHeights.js';
import { plantingIsland } from './plantingIsland.js';

// Street in front of lot 5187 (רחוב משולב 960) from data/site/front-street.json (tools/extract_front_street.py):
// one paving from lot line to lot line, the DWG drainage channel, planting islands, parking marks and wheel stops, the edge stone
// at the parking entrance, and – for comparison – the street line of the front-wall elevation with its written levels.
// Heights: js/geometry/streetHeights.js (the same surface as the streets around). No dimension is written here.
export function buildFrontStreet(ctx) {
  const { data, coords, registry, scene, display, materials, ground, lineMats } = ctx;
  const F = data.frontStreet; if (!F) return null;
  const D = display.frontStreet, T = display.terrain;
  const tags = (layer) => ({ floor: 'site', system: 'site', stage: 'existing', layer });
  const { hAt } = makeStreetHeights(data), OL = F.ownerLevels;
  const X = (E) => E - coords.E0, Z = (N) => -(N - coords.N0), Y = (H) => H - coords.H0;
  const top = (ring, lift = 0) => { const g = regionMesh(ring, hAt, coords, null, null, T, []).children[0].geometry; g.translate(0, lift, 0); return alongStreet(g, F.displayAngle_deg); };
  const add = (geos, mat, layer, meta, cast = false) => {
    const gs = geos.filter(Boolean); if (!gs.length) return null;
    const m = new THREE.Mesh(mergeGeometries(gs, false), mat); m.receiveShadow = true; m.castShadow = cast;
    registry.add(m, tags(layer), meta); scene.add(m); return m;
  };
  const sec = F.section, ch = sec.channel;
  const secRows = [
    ['חתך טיפוסי', `${sec.name}: ${sec.zones.map(z => `${z.label} ${z.width_m.toFixed(1)}`).join(' | ')} = ${sec.total_m.toFixed(1)} מ'`],
    ['רוחב מדוד מול 5187', `${sec.measuredWidth_m.toFixed(3)} מ' (DWG, קו מגרש ← קו מגרש)`],
    ['תעלת ניקוז', `${ch.inner_m.toFixed(2)}–${ch.outer_m.toFixed(2)} מ' מקו המגרש (מרכז ${ch.centre_m.toFixed(2)}; בחתך ${ch.sectionCentre_m.toFixed(2)})`],
    ['שיפוע רוחבי', `בחתך: ${sec.crossSlope}; במפה למשתכן (קו מגרש ← תעלה): ${Math.min(...sec.crossSlopeDWG.map(s => s.slope_pct)).toFixed(1)}–${Math.max(...sec.crossSlopeDWG.map(s => s.slope_pct)).toFixed(1)}%`],
  ];

  // ---------------- paving: one surface, wall to wall ----------------
  const zr = {}; for (const z of F.zones) { const q = (zr[z.label] ||= { from: z.from_m, to: z.to_m, area: 0 }); q.area += z.area_m2; }
  const est = F.zones.filter(z => z.heights === 'derived').reduce((s, z) => s + z.area_m2, 0);
  add([F.outline, ...(F.gapFill || [])].map(r => top(r, D.paveLift_m)), materials.get('envFsWalk'), 'frontStreet', {
    name: 'הרחוב המשולב מול הבית', kind: 'street', role: 'frontStreet', provisional: true,
    rows: [...Object.entries(zr).map(([l, z]) => [l, `${z.from.toFixed(2)}–${z.to.toFixed(2)} מ' מקו המגרש · ${z.area.toFixed(1)} מ"ר`]),
      ['גבהים', `המפה למשתכן – קווי גובה מתוכננים ו"גובה מתוכנן מדרכה"${OL ? `; מוגבה לפי קו האדריכל בחזית (עד ${Math.round(Math.max(...OL.points.map(p => p.delta)) * 100)} ס"מ בקו המגרש, יורד ל-0 בצד הנגדי)` : ''}`],
      ...(est ? [['גובה משוער', `${est.toFixed(0)} מ"ר בפינה הדרום-מזרחית, מחוץ למפה למשתכן – המשך רציף (E1)`]] : []),
      ...(OL ? [['החלטה', OL.decision]] : []),
      ['ריצוף', 'אבן "מלבן" אפור גרפיט 15/30/7, הנחה בהזזה של חצי אבן (נספח 003 פרט 14). גוון אחד לכל הרחוב – החלטת אביחי 24.12.2026'], ...secRows],
    note: 'אין תוכנית כביש מאושרת לביצוע. המפלסים לפי המפה למשתכן וקו האדריכל (FS1)', source: F.zones[0].source,
  });
  // ---------------- drainage channel ----------------
  add(F.gutter.map(g => top(g.ring, D.gutterLift_m)), materials.get('envFsGutter'), 'frontStreet', {
    name: 'תעלת ניקוז – אבן תעלה דו-שיפועית 30/10/50', kind: 'gutter',
    rows: [['מיקום', `${ch.inner_m.toFixed(2)}–${ch.outer_m.toFixed(2)} מ' מקו המגרש, רוחב ${ch.width_m.toFixed(2)}`], ['חומר', F.materials.gutter],
      ['צורה', 'מוצגת שטוחה – עומק ה-V לא כתוב במקורות']],
    source: ch.source,
  });
  // ---------------- planting islands ----------------
  const IC = data.envDetails.config.street.islandEdge, isl = F.islands.map(g => plantingIsland(g.ring, hAt, coords, IC, T));
  const im = {
    name: 'איי שתילה (מפה למשתכן)', kind: 'island', provisional: F.islands.some(g => g.completed),
    rows: [['שטח', `${F.islands.reduce((s, g) => s + Math.abs(area(g.ring)), 0).toFixed(1)} מ"ר`], ['מיקום וצורה', 'מהמפה למשתכן של חברת הפיתוח'],
      ...F.islands.filter(g => g.completed).map(g => ['האי המזרחי', `${g.completed.why} (${g.completed.area_m2.toFixed(1)} מ"ר, זמני)`]),
      ['אבן שפה', IC.why], ['עצים', 'המחשה – לא מופיעים במפה']],
    source: F.islands[0]?.source,
  };
  add(isl.map(i => i.soil), materials.get('envFsIsland'), 'frontStreet', im);
  add(isl.map(i => i.curb), materials.get('envFsCurb'), 'frontStreet', im, true);
  // ---------------- parking marks + wheel stops ----------------
  const PK = F.parking;
  const ribbon = (pts, w, lift) => streetRibbon(pts, w, lift, hAt, coords, T.boundaryDensify_m);
  if (PK) {
    add(PK.marks.map(m => ribbon(m.points, D.parkMarkWidth_m, D.parkMarkLift_m)), materials.get('envFsMark'), 'frontStreet', {
      name: 'סימון מקומות חניה (מפה למשתכן)', kind: 'marks', rows: [['מקור', 'שכבת TR-MARK-PARK במפה של חברת הפיתוח'], ['רוחב הקו והצבע', 'תצוגה בלבד']], source: PK.source });
    add(PK.extended.map(m => ribbon(m.points, D.parkMarkWidth_m, D.parkMarkLift_m)), materials.get('envFsMark'), 'frontStreet', {
      name: 'סימון חניה – המשך מחוץ למפה (לא מאומת)', kind: 'marks', provisional: true, rows: [['מה הושלם', PK.why]], note: 'השלמה, לא מופיע במקור', source: PK.source });
    add(PK.wheelStops.map(w => { const h = w.ring.map(p => hAt(...p)), sh = new THREE.Shape(w.ring.map(([e, n]) => new THREE.Vector2(X(e), -Z(n))));
      const g = new THREE.ExtrudeGeometry(sh, { depth: D.wheelStopHeight_m, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, Y(Math.min(...h)), 0); return g; }),
    materials.get('envFsCurb'), 'frontStreet', { name: 'מעצורי גלגלים (מפה למשתכן)', kind: 'wheelStop', rows: [['מיקום ומידות בתוכנית', 'מהמפה'], ['גובה', 'תצוגה בלבד – לא כתוב']], source: PK.source }, true);
  }
  // ---------------- edge stone at the parking entrance ----------------
  const E = F.edgeStone, eg = [];
  for (let i = 0; i < E.line.length - 1; i++) {
    const a = E.line[i], b = E.line[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
    const nx = -dy / L, ny = dx / L;                         // toward the lot
    const cx = (a[0] + b[0]) / 2 + nx * E.width_m / 2, cy = (a[1] + b[1]) / 2 + ny * E.width_m / 2;
    const zt = hAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) + E.reveal_m + D.paveLift_m + D.edgeAbovePave_m;
    const g = new THREE.BoxGeometry(L - D.edgeJoint_m, E.height_m, E.width_m);
    g.rotateY(Math.atan2(dy, dx)); g.translate(X(cx), Y(zt - E.height_m / 2), Z(cy)); eg.push(g);
  }
  add(eg, materials.get('envFsEdge'), 'frontStreet', {
    name: `אבן גן בפתח החניה – ${E.product}`, kind: 'edge', provisional: E.status === 'provisional',
    rows: [['מוצר', E.product], ['מיקום', `רק ברוחב פתח החניה, ${E.stones} אבנים, בין ריצוף הרחוב לריצוף המגרש`], ['בליטה מעל הריצוף', 'בלי בליטה – רכב עובר מעליה']],
    note: E.why, source: F.materials.source,
  }, true);
  // ---------------- skirt: the paving edge down to the ground below (strip outline) ----------------
  const sk = regionMesh(F.outline, hAt, coords, materials.get('envFsWalk'), materials.get('envFsBase'), T, []);
  sk.remove(sk.children[0]); sk.position.y -= D.underDrop_m;   // under the paving around it
  registry.add(sk, tags('frontStreet'), { name: 'רחוב בחזית – שולי הריצוף', kind: 'street', pickable: false });
  scene.add(sk);
  ground.add(F.outline, hAt, 'env', 'front-street');

  // ---------------- elevation street line + written levels (comparison) ----------------
  const fl = F.frontLine.points, s0 = F.frontLine.s2457_on_line;
  const cum = [0]; for (let i = 1; i < fl.length; i++) cum.push(cum[i - 1] + Math.hypot(fl[i][0] - fl[i - 1][0], fl[i][1] - fl[i - 1][1]));
  const at = (s) => { const t = s + s0; let i = 1; while (i < fl.length - 1 && cum[i] < t) i++; const f = (t - cum[i - 1]) / (cum[i] - cum[i - 1]); return [fl[i - 1][0] + (fl[i][0] - fl[i - 1][0]) * f, fl[i - 1][1] + (fl[i][1] - fl[i - 1][1]) * f]; };
  const fat = (pts, color, width, dashed) => {
    const g = new LineGeometry(); g.setPositions(pts.flatMap(v => [v.x, v.y, v.z]));
    const m = new LineMaterial({ color, linewidth: width, dashed, dashSize: 0.35, gapSize: 0.25, transparent: true, depthTest: true });
    m.resolution.copy(ctx.viewer.resolution); lineMats.push(m);
    const l = new Line2(g, m); l.computeLineDistances(); l.renderOrder = 5; return l;
  };
  const label = (text, cls, pos, title) => { const d = document.createElement('div'); d.className = `lbl ${cls}`; d.textContent = text; d.title = title; const o = new CSS2DObject(d); o.position.copy(pos); return o; };
  const pg = new THREE.Group();
  const P = F.profile.points;
  pg.add(fat(P.map(p => { const [e, n] = at(p.s); return coords.toLocal(e, n, p.H + D.profileLift_m); }), D.profileColor, D.profileWidth_px, true));
  const dot = new THREE.SphereGeometry(display.labels.pointMarkerRadius_m * 0.8, 12, 8), dm = new THREE.MeshStandardMaterial({ color: D.profileColor, roughness: 0.5 });
  for (const m of F.elevation.levelMarks) {
    const [e, n] = at(m.s), p = coords.toLocal(e, n, m.H + D.profileLift_m);
    const s = new THREE.Mesh(dot, dm); s.position.copy(p); pg.add(s);
    const cmp = m.dwg == null ? '' : m.kind === 'lotFront' ? `\nבמקום הזה הרחוב לפי המפה למשתכן: ${m.dwg.toFixed(2)}` : `\nהמפה למשתכן באותה נקודה: ${m.dwg.toFixed(2)} (הפרש ${m.diff >= 0 ? '+' : ''}${(m.diff * 100).toFixed(0)} ס"מ)`;
    pg.add(label(`${m.label}${m.kind === 'lotFront' ? ' (חניה)' : ''}`, 'h h-front', p.clone().add(new THREE.Vector3(0, D.labelLift_m, 0)),
      `חזית החומה הקדמית: ${m.label}${m.note ? ` – ${m.note}` : ''}\nשרשרת ${m.chain.toFixed(2)} מ' (s=${m.s.toFixed(2)} מ' מ-2457)${cmp}`));
  }
  registry.add(pg, tags('frontStreetProfile'), {
    name: OL ? 'קו הרחוב לפי חזית החומה הקדמית (הרחוב בנוי לפיו)' : 'קו הרחוב לפי חזית החומה הקדמית (להשוואה)', kind: 'lines', provisional: true,
    rows: [['קנ"מ', F.elevation.scaleCheck], ['ראשית השרשרת', `${F.elevation.chainOrigin.rule}; סוף השרשרת מול 2420: ${(F.elevation.chainOrigin.endCheck.deviation_m * 100).toFixed(1)} ס"מ`],
      ['מול המפה למשתכן', `סטייה מרבית ${(F.profile.maxDiff_m * 100).toFixed(0)} ס"מ, ממוצעת ${(F.profile.meanDiff_m * 100).toFixed(0)} ס"מ (החזית גבוהה יותר באמצע) – docs/open-issues.md FS1`],
      ...F.elevation.levelMarks.map(m => [m.label, m.kind === 'lotFront' ? 'רצפת החניה / מפלס המגרש בחזית' : `המפה למשתכן ${m.dwg.toFixed(2)} (${m.diff >= 0 ? '+' : ''}${(m.diff * 100).toFixed(0)} ס"מ)`])],
    note: F.profile.note, source: F.elevation.source,
  });
  scene.add(pg);
  return { interp: hAt, area: F.outlineArea_m2 };
}

function area(r) { let a = 0; for (let i = 0; i < r.length; i++) { const [x1, y1] = r[i], [x2, y2] = r[(i + 1) % r.length]; a += x1 * y2 - x2 * y1; } return a / 2; }
