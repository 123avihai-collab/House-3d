import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { regionMesh } from '../../js/geometry/terrain.js';
import { pointInRing } from '../../js/geometry/tin.js';
import { streetRibbon } from '../../js/geometry/streetHeights.js';
import { plantingIsland } from '../../js/geometry/plantingIsland.js';
import { ENV_TAGS } from './common.js';
import { treeGeometry, shrubGeometry } from './vegetation.js';

// Detailed neighbourhood from data/environment/details.json: houses (sheet 04 massing, minimalist facades),
// fences with stone cladding and gates, yards (lawn, paths, driveways), street trees, lamps, curbs, parking bays.
// All positions/heights come from the data file; this file only turns them into meshes.
export function buildDetails(ctx, mats, lots) {
  const { data, coords, registry, scene, display, ground } = ctx;
  const D = data.envDetails;
  if (!D) return { houseMaterials: [] };
  const X = (E) => E - coords.E0, Z = (N) => -(N - coords.N0), Y = (H) => H - coords.H0;
  const interpOf = Object.fromEntries(lots.map(x => [x.lot.parcel, x.interp]));
  const gAt = (E, N) => ground.heightAt(E, N, 'env');
  const M = (n) => mats.get(n);
  // street in front of lot 5187: modelled in detail by js/geometry/frontStreet.js – lane / channel / islands are skipped inside it
  const fs = data.frontStreet?.outline, inFs = (p) => !!fs && pointInRing(p[0], p[1], fs);

  // box between two plan points a,b (ITM), from z0 to z1, thickness t, pushed out by `off` along the outward normal
  // UVs in metres (texture tile size from the material)
  function box(a, b, z0, z1, t, off = 0, out = null) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
    if (L < 1e-3 || z1 - z0 < 1e-3) return null;
    const g = new THREE.BoxGeometry(L, z1 - z0, t);
    const uv = g.attributes.uv, dims = [[t, z1 - z0], [t, z1 - z0], [L, t], [L, t], [L, z1 - z0], [L, z1 - z0]];
    for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]); }
    const nx = out ? out[0] : dy / L, ny = out ? out[1] : -dx / L; // outward (right of a->b for CCW rings)
    const cx = (a[0] + b[0]) / 2 + nx * off, cy = (a[1] + b[1]) / 2 + ny * off;
    g.rotateY(Math.atan2(dy, dx)); // local x along a->b in scene (z = -N)
    g.translate(X(cx), Y((z0 + z1) / 2), Z(cy));
    return g;
  }
  const merged = (geos, mat, layer, meta, cast = true) => {
    const gs = geos.filter(Boolean); if (!gs.length) return null;
    const mix = gs.some(g => g.index) && gs.some(g => !g.index);
    const m = new THREE.Mesh(mergeGeometries(mix ? gs.map(g => g.index ? g.toNonIndexed() : g) : gs, false), mat); m.castShadow = cast; m.receiveShadow = true;
    registry.add(m, ENV_TAGS(layer), meta); scene.add(m); return m;
  };
  const extrude = (ring, z0, z1) => {
    const sh = new THREE.Shape(ring.map(([E, N]) => new THREE.Vector2(X(E), -Z(N))));
    const g = new THREE.ExtrudeGeometry(sh, { depth: z1 - z0, bevelEnabled: false });
    g.rotateX(-Math.PI / 2); g.translate(0, Y(z0), 0); return g;
  };

  // ---------------- houses ----------------
  // plain masses only (Avihai 11.12.2026: "תעשה אותם יותר סטנדרטיים... חוץ מהגבהים"): the sheet-04 outline up to the slab and the
  // upper mass up to ±0.00+8.00, one neutral material, no windows / cladding / coping – the outline and the heights are what cast the shadow
  const H = { walls: [] };
  for (const h of D.houses) {
    H.walls.push(extrude(h.ring, h.base, h.slab));
    H.walls.push(extrude(h.upper, h.slab, h.top));
    // ground-floor part outside the upper mass: its roof terrace parapet height as before (slab + 0.9)
    H.walls.push(extrude(h.ring, h.slab, h.slab + 0.9));
  }
  const massMat = M('nbMass'), houseMats = [massMat];
  const hm = { name: 'בתי השכנים – גושים פשוטים (מתאר מגיליון 04, גובה ±0.00+8.00)', kind: 'houses', note: D.houses[0]?.note, source: 'data/environment/details.json',
    rows: D.houses.map(h => [`מגרש ${h.lot}`, `${h.area_m2.toFixed(0)} מ"ר · ±0.00 ${h.pm0.toFixed(2)} · גג ${h.top.toFixed(2)}`]) };
  merged(H.walls, massMat, 'neighborHouses', hm);

  // ---------------- parking structures ----------------
  // carports (נספח 009 'חניה קלה'): grey galvanised columns + perimeter beam + flat roof, open sides
  const CP = D.config.carport, P = { steel: [], roof: [] };
  for (const p of D.parking) {
    const r = p.ring, n = r.length, cIn = CP.column_m / 2 + 0.05;
    const cen = r.reduce((s, q) => [s[0] + q[0] / n, s[1] + q[1] / n], [0, 0]);
    const inset = (q) => { const dx = cen[0] - q[0], dy = cen[1] - q[1], L = Math.hypot(dx, dy); return [q[0] + dx / L * cIn * 1.4, q[1] + dy / L * cIn * 1.4]; };
    for (let i = 0; i < n; i++) {
      const a = inset(r[i]), b = inset(r[(i + 1) % n]), L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.ceil(L / CP.columnMaxSpacing_m));
      for (let j = 0; j < k; j++) { // columns along each side (corner + intermediate)
        const t = j / k, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
        const g = new THREE.BoxGeometry(CP.column_m, p.top - CP.beam_m - p.base, CP.column_m);
        g.translate(X(x), Y((p.base + p.top - CP.beam_m) / 2), Z(y)); P.steel.push(g);
      }
      P.steel.push(box(r[i], r[(i + 1) % n], p.top - CP.beam_m - CP.roof_m, p.top - CP.roof_m, CP.column_m, -CP.column_m / 2)); // edge beam
    }
    P.roof.push(extrude(r, p.top - CP.roof_m, p.top));
  }
  const pm = { name: 'חניה מקורה – עמודים, קורה וגג מתכת אפורה', kind: 'parking', note: 'מיקום וגודל מגיליון 04; מבנה לפי נספח 009 פרט "חניה קלה"; גובה 2.70', source: CP.source };
  merged([...P.steel, ...P.roof], massMat, 'neighborHouses', pm);

  // neighbours' fences, gates and yards are not built (Avihai 11.12.2026: "תסיר את הכל, תשאיר את החיבורים שלי") – the lot's own
  // walls are js/geometry/perimeter.js; data/environment/details.json keeps the fence data
  const T = { ...display.terrain, sampleSpacing_m: 1.0 };

  // ---------------- street: curbs, bays, islands, trees, lamps ----------------
  const S = { curb: [], lines: [], island: [] };
  for (const c of D.curbs) for (let i = 0; i < c.pts.length - 1; i++) {
    const a = c.pts[i], b = c.pts[i + 1], z = Math.max(gAt(...a), gAt(...b));
    S.curb.push(box(a, b, z - 0.25, z + c.height, c.width, 0, [0, 0]));
  }
  for (const b of D.bays) {
    if (b.kind === 'line') { const z = gAt(...b.pts[0]); S.lines.push(box(b.pts[0], b.pts[b.pts.length - 1], z + 0.005, z + 0.02, 0.1, 0, [0, 0])); }
    else if (inFs(centre(b.ring))) continue;
    else {
      // planting island: a raised edge stone all around it, soil a little lower (one builder for every island on the streets)
      const g = plantingIsland(b.ring, gAt, coords, D.config.street.islandEdge, T);
      S.island.push(g.soil); S.curb.push(g.curb);
    }
  }
  for (const m of D.marks || []) {
    if (m.ring) { const z = Math.max(...m.ring.map(p => gAt(...p))); S.lines.push(extrude(m.ring, z + 0.005, z + 0.02)); }
    else { const a = m.pts[0], b = m.pts[m.pts.length - 1], z = Math.max(gAt(...a), gAt(...b)); S.lines.push(box(a, b, z + 0.005, z + 0.02, m.w, 0, [0, 0])); }
  }
  // integrated street lane (dark 'מלבן' pavers), regular-road parking bays, driveway crossings, bollards
  const curbH = D.config.street.curbHeight_m, BayG = [], CrossG = [], BolG = [];
  const flat = (ring, lift, arr) => { const zs = ring.map(p => gAt(...p)); arr.push(extrude(ring, Math.min(...zs) + lift - 0.01, Math.max(...zs) + lift)); };
  // the integrated street is one paving, wall to wall: no dark lane and no other paving at the driveways (Avihai 24.12.2026) – D.lane stays in the data
  for (const b of D.bayPave || []) { const g = regionMesh(b.ring, (E, N) => gAt(E, N), coords, M('envBay'), null, T, []).children[0].geometry; g.translate(0, 0.01, 0); BayG.push(g); }
  for (const c of (D.crossings || []).filter(c => c.curbCut)) { const g = regionMesh(c.ring, (E, N) => gAt(E, N), coords, M('nbDriveway'), null, T, []).children[0].geometry; g.translate(0, (c.curbCut ? curbH : 0) + 0.02, 0); CrossG.push(g); }
  for (const b of (D.bollards || []).filter(b => !inFs(b.at))) {   // none are drawn in the buyer map in front of the lot
     const g = new THREE.CylinderGeometry(0.07, 0.08, 0.8, 10); g.translate(X(b.at[0]), Y(gAt(...b.at)) + 0.4, Z(b.at[1])); BolG.push(g); }
  merged(BayG, M('envBay'), 'streetFurniture', { name: 'מפרצי חניה', kind: 'street-bays', source: D.config.street.detail_source }, false);
  merged(CrossG, M('nbDriveway'), 'streetFurniture', { name: 'כניסה לחניה – ריצוף מלבן גרפיט במעבר המדרכה (נספח 003 פרט 10)', kind: 'crossing', source: D.config.street.detail_source }, false);
  merged(BolG, M('nbMetal'), 'streetFurniture', { name: 'עמודונים', kind: 'bollards', note: 'המחשה (נספח 003 פרט 14)' });
  const GutG = [];
  for (const gt of D.gutters || []) {
    const P = [];                      // short pieces, so that the channel stops exactly at the strip in front of the lot
    for (let i = 0; i < gt.pts.length - 1; i++) { const a = gt.pts[i], b = gt.pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / T.boundaryDensify_m)); for (let k = 0; k < n; k++) P.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }
    P.push(gt.pts[gt.pts.length - 1]);
    for (let i = 0, run = []; i <= P.length; i++) {
      if (i < P.length && !inFs(P[i])) { run.push(P[i]); continue; }
      if (run.length > 1) GutG.push(streetRibbon(run, gt.width, display.frontStreet.gutterLift_m, gAt, coords, T.boundaryDensify_m)); run = [];
    }
  }
  merged(GutG, ctx.materials.get('envFsGutter'), 'streetFurniture', { name: 'תעלת ניקוז – אבן תעלה דו-שיפועית 30/10/50', kind: 'gutter', source: D.config.street.gutter_why }, false);
  const sm = { name: 'פיתוח רחוב – אבני שפה, סימון כביש, מעברי חצייה, חניות, איי שתילה', kind: 'street-furniture', note: 'מקצב החניות והאיים – המחשה' };
  merged(S.curb, M('curb'), 'streetFurniture', sm);
  merged(S.lines, M('nbLine'), 'streetFurniture', sm, false);
  merged(S.island, M('nbGrass'), 'streetFurniture', sm);

  const fol = M('nbFoliage'); fol.vertexColors = true; fol.needsUpdate = true;
  const Tr = { wood: [], leaves: [] };
  for (const t of D.trees) {
    const z = t.kind === 'street' ? gAt(...t.at) : t.z;
    const g = treeGeometry(X(t.at[0]), Y(z), Z(t.at[1]), t.height, t.crown, t.species);
    Tr.wood.push(...g.wood); Tr.leaves.push(...g.leaves);
  }
  for (const sh of D.shrubs || []) {
    const g = shrubGeometry(X(sh.at[0]), Y(sh.z), Z(sh.at[1]), sh.r); Tr.leaves.push(...g.leaves);
  }
  const tm = { name: 'עצים ושיחים', kind: 'trees', note: 'עצי חצר: A_1 §12.2 (עץ כל 8 מ\' חזית) ו-§12.4 (עץ לכל 50 מ"ר פנויים). מיקומים, מינים ושיחים – המחשה', source: D.sources.tree };
  merged(Tr.wood, M('nbBark'), 'neighborTrees', tm);
  merged(Tr.leaves, M('nbFoliage'), 'neighborTrees', tm);

  const Lp = { pole: [], head: [] };
  const real = (data.frontStreet?.lamps || []);       // lamps drawn in the buyer map (js/geometry/frontStreet.js marks them as such)
  const near = (l) => real.some(r => Math.hypot(r.at[0] - l.at[0], r.at[1] - l.at[1]) < D.config.street.lampMinGap_m);
  const lamp = (l, h, Lp) => {
    const [E, N] = l.at, z = gAt(E, N);
    const p = new THREE.BoxGeometry(0.15, h, 0.15); p.translate(X(E), Y(z) + h / 2, Z(N)); Lp.pole.push(p);
    // arm points over the walkway (data: unit vector toward the lot side)
    const a = [E + l.arm[0] * 1.3, N + l.arm[1] * 1.3];
    Lp.pole.push(box([E, N], a, z + h - 0.1, z + h, 0.1, 0, [0, 0]));
    Lp.head.push(box([a[0] - l.arm[0] * 0.15, a[1] - l.arm[1] * 0.15], [a[0] + l.arm[0] * 0.45, a[1] + l.arm[1] * 0.45], z + h - 0.18, z + h - 0.06, 0.28, 0, [0, 0]));
  };
  for (const l of D.lamps) if (!near(l)) lamp(l, l.height, Lp);
  const LpR = { pole: [], head: [] };
  for (const l of real) lamp(l, D.config.street.lampHeight_m, LpR);
  const lm = { name: 'עמודי תאורה 15X15, 6 מ\' (גיליון 04 – מקרא)', kind: 'lamps', note: 'מיקום העמודים – המחשה', source: D.sources.lamp };
  merged(Lp.pole, M('nbMetal'), 'streetFurniture', lm);
  merged(Lp.head, M('nbLamp'), 'streetFurniture', lm);
  const lr = { ...lm, name: 'עמודי תאורה מול הבית – מיקום לפי המפה למשתכן', note: 'המיקום מהמפה של חברת הפיתוח; הגובה 6 מ\' לפי המקרא בגיליון 04', source: real[0]?.source };
  merged(LpR.pole, M('nbMetal'), 'streetFurniture', lr);
  merged(LpR.head, M('nbLamp'), 'streetFurniture', lr);
  return { houseMaterials: houseMats };
}

function centre(r) { return r.reduce((s, p) => [s[0] + p[0] / r.length, s[1] + p[1] / r.length], [0, 0]); }

// Neighbours' boundary walls (Avihai 12.12.2026: "בתוך השכנים אני צריך את המפלס גובה שלהם, פלוס החומות שלהם"): one plain mass per
// wall segment, from its base to its top as stored in data/environment/details.json fences (heights by the A_1 §14 rules, wall 25
// per נספח 009 פרט 5.1) – no cladding, coping or gates. Built the first time the layer is switched on.
export function buildFences(ctx, mats) {
  const { data, coords, registry, scene } = ctx;
  const D = data.envDetails; if (!D?.fences?.length) return null;
  const X = (E) => E - coords.E0, Z = (N) => -(N - coords.N0), Y = (H) => H - coords.H0;
  const t = D.config.fence.thickness_m, geos = [];
  for (const f of D.fences) {
    const dx = f.b[0] - f.a[0], dy = f.b[1] - f.a[1], L = Math.hypot(dx, dy);
    if (L < 1e-3 || f.top - f.base < 1e-3) continue;
    const g = new THREE.BoxGeometry(L, f.top - f.base, t);
    g.rotateY(Math.atan2(dy, dx));
    g.translate(X((f.a[0] + f.b[0]) / 2), Y((f.base + f.top) / 2), Z((f.a[1] + f.b[1]) / 2));
    geos.push(g);
  }
  if (!geos.length) return null;
  const m = new THREE.Mesh(mergeGeometries(geos, false), mats.get('nbMass')); m.castShadow = true; m.receiveShadow = true;
  registry.add(m, ENV_TAGS('neighborFences'), {
    name: 'חומות השכנים', kind: 'fence', source: D.sources.fence,
    note: 'גובה החומות לפי כללי התב"ע (A_1 §14), לא לפי מדידה', rows: [['עובי', `${t} מ' (נספח 009 פרט 5.1)`], ['קטעים', String(geos.length)]],
  });
  scene.add(m); return m;
}
