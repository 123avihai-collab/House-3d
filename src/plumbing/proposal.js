import * as THREE from 'three';
import { cylBetween, collar, hexNut, sphere, box, seal, disk } from './geom.js';

// Design proposal of the plumbing layer (data/plumbing/proposal.json, tools/plumbing/propose.py) – for approval.
// Shaft, manifolds with a ball valve per outlet, PEX in sleeves to every point, insulated hot supply + recirculation,
// moved stacks with connector pieces, and a marker at every wall / slab crossing (sleeve type, diameter, material).
// Every item: layer plProposal, meta.plProposal = true (hidden unless "with proposal" is on).
export function buildProposal(h) {
  const { data, coords, C, D, H0, mat, std, pipeMat, pipe, label, add, odOf, brass, steel, iron, rubber } = h;
  const P = data.plumbingProposal;
  const L = (p) => coords.toLocal(p[0], p[1], p[2]);
  const TAG = { cold: 'water', hot: 'water', return: 'water', sewage: 'sewage' };
  const SYSLBL = { cold: 'מים קרים', hot: 'מים חמים', return: 'מים חמים – קו סחרור (חזרה)', sewage: 'ביוב' };
  const floorTag = (f) => (f === 'roof' ? 'roof' : f === 'unit' ? 'unit' : f === 'first' ? 'first' : 'ground');
  const stageOf = (f) => (f === 'first' ? 'ceiling' : f === 'roof' ? 'finishes' : 'walls');
  const sleeveMat = (sys) => mat(`sleeve:${sys}`, () => std(sys === 'cold' ? '#3d7be0' : '#d8463a', 0.7, 0, { transparent: true, opacity: 0.38, depthWrite: false }));
  const foam = mat('foam', () => std('#26282b', 0.95));
  const white = mat('cabinet', () => std('#e9ecef', 0.5, 0.1));
  const chrome = mat('chrome', () => std('#dfe3e7', 0.15, 1.0));
  const glassM = mat('shaftGlass', () => std('#ffd54f', 0.6, 0, { transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
  const propTag = (it) => { it.meta.plProposal = true; return it; };
  const fmtH = (H) => coords.fmtH(H);
  const supersededSet = [...P.superseded, ...(P.site?.superseded || [])];

  // ---- runs (PEX in sleeves / insulated hot + return; site runs buried at the cover depth of the consultant's lines)
  const runsById = {};
  const groundAt = (E, N_) => h.ground.heightAt(E, N_);
  function drawRun(r) {
    runsById[r.id] = r;
    const OD = (C.pipes.PEX.sizes[String(r.D_mm)]?.OD) || r.D_mm / 1000;
    const p3 = r.pts3d.map(p => [p[0], p[1], p[2] != null ? p[2] : groundAt(p[0], p[1]) - (r.cover_m ?? 0.5) - OD / 2]);
    if (r.riserTo_m != null) { const q = p3[p3.length - 1]; p3.push([q[0], q[1], groundAt(q[0], q[1]) + r.riserTo_m]); }
    r._p3 = p3;
    const pts = p3.map(L);
    const g = new THREE.Group();
    const sys = r.system === 'return' ? 'hot' : r.system;
    const tally = pipe(g, pts, OD, 'PEX', sys, 'source');
    const outerR = r.insulation_mm ? OD / 2 + r.insulation_mm / 1000 : (r.conduitD_mm ? r.conduitD_mm / 2000 : null);
    if (outerR) {
      const m = r.insulation_mm ? foam : sleeveMat(sys);
      for (let i = 1; i < pts.length; i++) { const c = cylBetween(pts[i - 1], pts[i], outerR, m, 14, !r.insulation_mm); if (c) { c.castShadow = false; g.add(c); } }
      for (let i = 1; i < pts.length - 1; i++) g.add(sphere(pts[i], outerR, m, 10));
    }
    if (r.length_m > 2.5 && r.system !== 'cold') label(g, pts[Math.floor(pts.length / 2)].clone().add(new THREE.Vector3(0, 0.15, 0)), `ø${r.D_mm}${r.system === 'return' ? ' חזרה' : ''}`, `sys-${sys}`);
    const rows = [['מעמד', 'הצעה לאישור – לא מתוכנית היועץ'], ['מערכת', SYSLBL[r.system]], ['צינור', `PEX ø${r.D_mm}`],
      r.insulation_mm ? ['בידוד', `גומי מוקצף ${r.insulation_mm} מ"מ (עובי זמני – PD1/PL)`] : r.conduitD_mm ? ['שרוול', `שרוול מריכף ø${r.conduitD_mm} לכל האורך (הערה 10 – לשליפה)`] : ['הנחה', `בקרקע, כיסוי ${(r.cover_m ?? 0.5).toFixed(2)} מ' כמו קווי היועץ (זמני)`],
      ['אורך', `${r.length_m.toFixed(2)} מ'`], ['מאיפה → לאן', `${r.from} → ${r.to}`],
      ['מפלסים', `${fmtH(p3[0][2])} → ${fmtH(p3[p3.length - 1][2])}`],
      ['אביזרים', Object.entries(tally).map(([k, v]) => `${v}× ${k}`).join(' · ') || 'קטע רציף (PEX גמיש)']];
    if (r.note) rows.push(['הערה', r.note]);
    const fl = r.floor === 'site' ? 'site' : floorTag(r.floor);
    propTag(add(g, { floor: fl, system: TAG[r.system], stage: r.floor === 'site' ? 'finishes' : stageOf(r.floor), layer: 'plProposal' },
      { name: `הצעה · ${r.id} · ${SYSLBL[r.system]} ø${r.D_mm}`, kind: 'plPropRun', plFloor: r.floor, rows, source: 'tools/plumbing/propose.py – הצעת תכנון', note: 'הצעה בלבד – דורשת את אישורך ואת אישור היועץ' }));
  }
  // a fixture that was dropped (data/plumbing/fixtures.json omitted) needs no water line and no point
  const gone = Object.keys(data.fixtures?.omitted || {}), dropped = (id) => gone.some(k => id.endsWith(k));
  for (const r of P.runs) if (!dropped(r.id)) drawRun(r);
  for (const r of P.site?.runs || []) drawRun(r);

  // ---- manifolds: cabinet, brass bars, ball valve per outlet, main valve at the inlet
  for (const m of P.manifolds) {
    const g = new THREE.Group();
    const ax = new THREE.Vector3(m.axis[0], 0, -m.axis[1]).normalize(), face = new THREE.Vector3(m.face[0], 0, -m.face[1]).normalize();
    const base = coords.toLocal(m.E, m.N, m.H_floor);
    const n = Math.max(m.outlets.cold.length, m.outlets.hot.length, 2);
    const len = n * 0.05 + 0.16;
    // cabinet (back panel + frame), recessed in the wall
    const cab = box(base.clone().add(new THREE.Vector3(0, (m.coldH + m.hotH) / 2, 0)).addScaledVector(face, -0.03), len + 0.12, 0.42, 0.015, white, Math.atan2(-ax.z, ax.x));
    cab.rotation.y = Math.atan2(-ax.z, ax.x); g.add(cab);
    for (const [sys, H, list] of [['cold', m.coldH, m.outlets.cold], ['hot', m.hotH, m.outlets.hot]]) {
      if (!list.length && !(sys === 'hot' && m.hotPending)) continue;
      const c0 = base.clone().add(new THREE.Vector3(0, H, 0)).addScaledVector(face, 0.05);
      const a = c0.clone().addScaledVector(ax, -len / 2), b = c0.clone().addScaledVector(ax, len / 2);
      g.add(cylBetween(a, b, 0.016, brass, 16));
      g.add(hexNut(a, ax, 0.04, 0.03, brass));      // inlet nut (main valve below)
      g.add(collar(a.clone().addScaledVector(ax, -0.05), ax, 0.02, 0.06, mat(`h:${sys}`, () => std(sys === 'cold' ? '#1e63c8' : '#c62828', 0.45))));
      g.add(hexNut(b, ax, 0.034, 0.02, brass));      // end plug / return connection
      if (sys === 'hot' && m.hotPending) { label(g, c0.clone().add(new THREE.Vector3(0, 0.12, 0)), 'חמים – ממתין להחלטה PD1', 'end'); continue; }
      list.forEach((o, i) => {
        const p = c0.clone().addScaledVector(ax, (i - (list.length - 1) / 2) * 0.05);
        g.add(cylBetween(p, p.clone().addScaledVector(face, 0.07), 0.009, brass, 10));
        g.add(sphere(p.clone().addScaledVector(face, 0.045), 0.014, brass, 10));                              // ball valve body
        const lev = box(p.clone().addScaledVector(face, 0.045).add(new THREE.Vector3(0, 0.022, 0)), 0.05, 0.006, 0.012, mat(`lev:${sys}`, () => std(sys === 'cold' ? '#1565c0' : '#c62828', 0.5)));
        lev.rotation.y = Math.atan2(-ax.z, ax.x); g.add(lev);
      });
    }
    label(g, base.clone().add(new THREE.Vector3(0, m.hotH + 0.35, 0)), m.title, 'chamber');
    const rows = [['מעמד', 'הצעה לאישור'], ['ITM', coords.fmtEN(m.E, m.N)], ['גובה', `קרים ${m.coldH.toFixed(2)} · חמים ${m.hotH.toFixed(2)} מעל הריצוף`],
      ['יציאות מים קרים', m.outlets.cold.map(o => `${o.to} ø${o.D_mm}`).join(' · ')],
      ['יציאות מים חמים', m.hotPending ? 'ממתין להחלטה PD1 (דודים ליחידות)' : m.outlets.hot.map(o => `${o.to} ø${o.D_mm}`).join(' · ')],
      ['אביזרים', 'ארון מחלקים · מחלקי פליז ø32 · ברז כדורי לכל יציאה (הערה 11) · ברז ראשי בכניסה · פקק / חיבור חזרה בקצה']];
    propTag(add(g, { floor: floorTag(m.floor), system: 'water', stage: 'finishes', layer: 'plProposal' }, { name: `הצעה · ${m.title}`, kind: 'plPropManifold', plFloor: m.floor, rows, source: 'tools/plumbing/propose.py', note: 'הצעה בלבד' }));
  }

  // ---- points: wall elbow + angle valve at the typical height
  for (const p of P.points) {
    if (dropped(p.id)) continue;
    const g = new THREE.Group();
    const dir = p.face ? new THREE.Vector3(p.face[0], 0, -p.face[1]).normalize() : new THREE.Vector3(1, 0, 0);
    const along = p.wallDir ? new THREE.Vector3(p.wallDir[0], 0, -p.wallDir[1]).normalize() : new THREE.Vector3(0, 0, 1);
    const sides = [];
    if (p.cold) sides.push(['cold', p.hot || p.hotPending ? -1 : 0]);
    if (p.hot || p.hotPending) sides.push(['hot', 1]);
    for (const [sys, sgn] of sides) {
      const c = coords.toLocal(p.E, p.N, p.H).addScaledVector(along, sgn * 0.075);
      if (sys === 'hot' && p.hotPending) { g.add(sphere(c, 0.02, h.redCap, 10)); continue; }
      g.add(box(c, 0.035, 0.035, 0.035, brass));                                         // wall-plate elbow
      g.add(cylBetween(c, c.clone().addScaledVector(dir, 0.05), 0.008, chrome, 10));      // stub
      g.add(sphere(c.clone().addScaledVector(dir, 0.055), 0.013, chrome, 10));             // angle valve body
      g.add(collar(c.clone().addScaledVector(dir, 0.055).add(new THREE.Vector3(0, 0.02, 0)), new THREE.Vector3(0, 1, 0), 0.011, 0.012, mat(`cap:${sys}`, () => std(sys === 'cold' ? '#1565c0' : '#c62828', 0.4))));
    }
    label(g, coords.toLocal(p.E, p.N, p.H + 0.22), `${p.title} · ${p.H_rel.toFixed(2)}`, 'pt');
    const rows = [['מעמד', 'הצעה לאישור'], ['קבועה', `${p.title} (${p.fixture})`], ['גובה הנקודה', `${p.H_rel.toFixed(2)} מעל הריצוף – ${fmtH(p.H)} (ערך טיפוסי, לאישור)`],
      ['צינור', `PEX ø${p.D_mm} מהמחלק, בשרוול`], ['מים', [p.cold ? 'קרים' : null, p.hot ? 'חמים' : null, p.hotPending ? 'חמים – ממתין להחלטה PD1' : null].filter(Boolean).join(' + ')],
      ['אביזרים', 'זווית קיר (פליז) + ברז זווית לכל צד'], ['מקור הקבועה', p.source]];
    propTag(add(g, { floor: floorTag(p.floor), system: 'water', stage: 'finishes', layer: 'plProposal' }, { name: `הצעה · נקודת מים – ${p.title}`, kind: 'plPropPoint', plFloor: p.floor, rows, source: 'tools/plumbing/propose.py', note: 'הצעה בלבד' }));
  }

  // ---- moved stacks (ø110 HDPE) + connector pieces
  for (const s of P.stackMoves) {
    if (!s.pts3d) continue;
    const g = new THREE.Group();
    const pts = s.pts3d.map(L), OD = 0.110;
    const tally = pipe(g, pts, OD, 'HDPE', 'sewage', 'source');
    const top = pts[pts.length - 1];
    g.add(cylBetween(top, top.clone().add(new THREE.Vector3(0, 0.12, 0)), OD / 2 * 1.6, pipeMat('HDPE', 'sewage', 'source')));
    label(g, top.clone().add(new THREE.Vector3(0, 0.4, 0)), `צ.א ${s.stack} – הוזז ${Math.round(s.displacement_m * 100)} ס"מ`, 'stack');
    for (const c of s.connectors) pipe(g, c.pts3d.map(L), c.D_mm / 1000, c.material || 'HDPE', 'sewage', 'provisional');
    const rows = [['מעמד', 'הצעה לאישור'], ['הזזה', `${(s.displacement_m * 100).toFixed(0)} ס"מ (בצירי הבית: ${s.local_dxdy_m.map(v => (v * 100).toFixed(0)).join(' / ')})`],
      ['במיקום שבתוכנית חוצה', s.clashesBefore.join(' · ') || '—'], ['במיקום המוצע', s.clashesAfter.length ? s.clashesAfter.join(' · ') : 'אין חציה של בטון'],
      ['מרחק לקו קיר אדריכלי', `${(s.distToWall_m * 100).toFixed(0)} ס"מ (להלבשה / קיר)`], ['חיבורי ענפים', s.connectors.map(c => `${c.run} ø${c.D_mm}`).join(' · ') || '—'],
      ['אביזרים', Object.entries(tally).map(([k, v]) => `${v}× ${k}`).join(' · ') || '—'], ['נימוק', s.why]];
    propTag(add(g, { floor: 'ground', system: 'sewage', stage: 'walls', layer: 'plProposal' }, { name: `הצעה · צ.א ${s.stack} – מיקום חדש`, kind: 'plPropStack', plFloor: 'ground', rows, source: 'tools/plumbing/propose.py', note: 'הצעה בלבד – תיאום אדריכל (הלבשה) וקונסטרוקטור' }));
  }

  // ---- shaft: translucent volume + slab-opening frames
  {
    const g = new THREE.Group(); const fp = P.shaft.footprintITM;
    const bot = P.shaft.bottom, top = P.shaft.top;
    const shape = new THREE.Shape(fp.map(p => { const v = coords.toLocal(p[0], p[1], 0); return new THREE.Vector2(v.x, -v.z); }));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: top - bot, bevelEnabled: false }); geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, glassM); m.position.y = bot - H0; m.renderOrder = 4; g.add(m);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: '#c49000' })); edges.position.y = bot - H0; g.add(edges);
    for (const s of P.sleeves.filter(x => x.pipe === 'SHAFT')) {
      const ring = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(fp.map(p => coords.toLocal(p[0], p[1], s.at[2]))), new THREE.LineBasicMaterial({ color: '#ff6f00' }));
      g.add(ring);
    }
    label(g, coords.toLocal(fp[0][0], fp[0][1], top + 0.3), 'פיר אינסטלציה (הצעה)', 'chamber');
    const rows = [['מעמד', 'הצעה – החלטה D2 (חלופה א\')'], ['מידות נטו', `${(P.shaft.local[2] * 100).toFixed(0)}×${(P.shaft.local[3] * 100).toFixed(0)} ס"מ`],
      ['גובה', `${fmtH(P.shaft.bottom)} → ${fmtH(P.shaft.top)}`], ['מיקום', 'צמוד לפאה הצפונית של הממ"ד, מחוץ לו; בקרקע – בחדר הרחצה של ההורים; בקומה א\' – בחדר שמצפון לחדרי הרחצה; במרתף – ביחידה 2'],
      ['בפיר', 'מים קרים (ראשי + עולה לקומה א\'), ירידה למוני היחידות, אספקה חמה + חזרה (מבודדים)'], ['בדיקת שלד', P.shaft.clashes.length ? P.shaft.clashes.join(', ') : 'לא חוצה קירות, עמודים או קורות במודל (תקרת הגג K-41 – טרם במודל)'],
      ['פתחים בתקרות', P.sleeves.filter(x => x.pipe === 'SHAFT').map(x => x.through).join(' · ')]];
    propTag(add(g, { floor: 'ground', system: 'water', stage: 'walls', layer: 'plProposal' }, { name: 'הצעה · פיר אינסטלציה מצפון לממ"ד', kind: 'plPropShaft', plFloor: 'ground', rows, source: 'tools/plumbing/propose.py', note: 'הצעה בלבד – דורש אישור אדריכל, קונסטרוקטור ויועץ' }));
  }

  // ---- sleeves at wall crossings (collar along the pipe) and the entry sleeve
  for (const s of [...P.sleeves, ...(P.site?.sleeves || [])]) {
    if (s.pipe === 'SHAFT') continue;
    const r = runsById[s.pipe]; if (!r) continue;
    let best = null;
    const R3 = r._p3 || r.pts3d;
    for (let i = 1; i < R3.length; i++) {
      const a = R3[i - 1], b = R3[i];
      const v = [0, 1, 2].map(k => b[k] - a[k]), w = [0, 1, 2].map(k => s.at[k] - a[k]);
      const t = Math.max(0, Math.min(1, (v[0] * w[0] + v[1] * w[1] + v[2] * w[2]) / ((v[0] ** 2 + v[1] ** 2 + v[2] ** 2) || 1)));
      const d = Math.hypot(...[0, 1, 2].map(k => a[k] + t * v[k] - s.at[k]));
      if (!best || d < best.d) best = { d, dir: new THREE.Vector3(b[0] - a[0], b[2] - a[2], -(b[1] - a[1])).normalize() };
    }
    const g = new THREE.Group();
    const R = (s.sleeveD_mm || 40) / 2000;
    g.add(collar(L(s.at), best.dir, R, Math.max(0.12, s.length_m || 0.2), mat(`slv:${s.through}`, () => std(s.through.includes('בטון') || s.through.includes('חוץ') ? '#8d8d8d' : '#f39c12', 0.6, 0, { transparent: true, opacity: 0.75 }))));
    if (s.through.includes('חוץ')) g.add(collar(L(s.at), best.dir, R + 0.05, 0.012, iron));    // puddle flange
    const rows = [['מעבר', s.through], ['צינור', s.pipe], ['שרוול', s.sleeve], ['קוטר / חומר', `${s.sleeveD_mm ? 'ø' + s.sleeveD_mm : '—'} · ${s.material}`], ['ITM / רום', `${coords.fmtEN(s.at[0], s.at[1])} · ${fmtH(s.at[2])}`]];
    propTag(add(g, { floor: s.floor === 'site' ? 'site' : floorTag(s.floor), system: 'water', stage: stageOf(s.floor), layer: 'plProposal' }, { name: `הצעה · שרוול – ${s.through}`, kind: 'plPropSleeve', plFloor: s.floor, rows, source: 'tools/plumbing/propose.py', note: 'הצעה בלבד' }));
  }

  // ---- main valve, sub-meters, recirculation pump
  for (const [o, kind] of [[P.mainValve, 'valve'], [P.submeters, 'meters'], [P.recircPump, 'pump']]) {
    const g = new THREE.Group(); const c = coords.toLocal(o.E, o.N, o.H);
    if (kind === 'valve') { g.add(sphere(c, 0.025, brass, 12)); g.add(box(c.clone().add(new THREE.Vector3(0, 0.035, 0)), 0.09, 0.008, 0.016, mat('lev:main', () => std('#d32f2f', 0.5)))); }
    if (kind === 'meters') for (const dx of [-0.08, 0.08]) { const q = c.clone().add(new THREE.Vector3(dx, 0, 0)); g.add(box(q, 0.11, 0.08, 0.08, mat('meter', () => std('#2c5aa0', 0.4, 0.2)))); g.add(sphere(q.clone().add(new THREE.Vector3(0, 0.07, 0)), 0.015, brass, 10)); }
    if (kind === 'pump') { g.add(cylBetween(c.clone().add(new THREE.Vector3(-0.06, 0, 0)), c.clone().add(new THREE.Vector3(0.06, 0, 0)), 0.035, mat('pumpBody', () => std('#b71c1c', 0.4, 0.3)))); g.add(box(c.clone().add(new THREE.Vector3(0, 0.07, 0)), 0.08, 0.06, 0.06, mat('pumpMotor', () => std('#37474f', 0.5, 0.3)))); }
    label(g, c.clone().add(new THREE.Vector3(0, 0.25, 0)), o.title, 'pt');
    propTag(add(g, { floor: kind === 'pump' ? 'roof' : kind === 'meters' ? 'unit' : 'ground', system: 'water', stage: 'finishes', layer: 'plProposal' },
      { name: `הצעה · ${o.title}`, kind: 'plPropDevice', plFloor: kind === 'pump' ? 'roof' : kind === 'meters' ? 'unit' : 'ground', rows: [['מעמד', 'הצעה לאישור'], ['רכיב', o.title], ['רום', fmtH(o.H)]], source: 'tools/plumbing/propose.py', note: 'הצעה בלבד' }));
  }
  // ---- PD1: electric heater per basement unit on the roof + recirculation pump where the loop is needed
  if (P.unitHot) {
    for (const t of P.unitHot.heaters) {
      const g = new THREE.Group(), f = C.fixtures.heater, p = coords.toLocal(t.E, t.N, t.H + 0.6);
      g.add(cylBetween(p.clone().add(new THREE.Vector3(-f.L_m / 2 * 0.75, 0, 0)), p.clone().add(new THREE.Vector3(f.L_m / 2 * 0.75, 0, 0)), f.D_m / 2 * 0.9, mat('heater', () => std('#e8e8e8', 0.4, 0.3))));
      for (const dx of [-0.35, 0.35]) g.add(box(coords.toLocal(t.E, t.N, t.H + 0.2).add(new THREE.Vector3(dx, 0, 0)), 0.06, 0.4, 0.45, steel));
      label(g, p.clone().add(new THREE.Vector3(0, 0.55, 0)), t.title, 'pt');
      const lp = P.unitHot.loops.find(x => x.unit === t.unit);
      const rows = [['מעמד', 'הצעה – החלטה PD1 לפי ההמלצה (אושר 07.11)'], ['דוד', `חשמלי ${t.volume_l} ל' (נפח טיפוסי – זמני)`], ['ITM', coords.fmtEN(t.E, t.N)],
        ['אורך אספקה עד המחלק', `${lp.supply_m.toFixed(1)} מ' + ענף ארוך ${lp.farthestBranch_m.toFixed(1)} = ${lp.total_m.toFixed(1)} מ'`],
        ['סחרור', lp.loop ? 'כן – מעל 25 מ\' (הערה 12 של היועץ): קו חזרה + משאבה עם טיימר' : 'לא נדרש – עד 25 מ\' (הערה 12 של היועץ)'], ['בידוד', `${P.unitHot.insulation_mm ?? 19} מ"מ על האספקה והחזרה (זמני)`]];
      propTag(add(g, { floor: 'roof', system: 'water', stage: 'finishes', layer: 'plProposal' }, { name: `הצעה · ${t.title}`, kind: 'plPropHeater', plFloor: 'roof', rows, source: 'tools/plumbing/propose.py – PD1', note: 'הצעה – אישור היועץ' }));
    }
    for (const o of P.unitHot.pumps) {
      const g = new THREE.Group(), c = coords.toLocal(o.E, o.N, o.H);
      g.add(cylBetween(c.clone().add(new THREE.Vector3(-0.06, 0, 0)), c.clone().add(new THREE.Vector3(0.06, 0, 0)), 0.035, mat('pumpBody', () => std('#b71c1c', 0.4, 0.3))));
      g.add(box(c.clone().add(new THREE.Vector3(0, 0.07, 0)), 0.08, 0.06, 0.06, mat('pumpMotor', () => std('#37474f', 0.5, 0.3))));
      label(g, c.clone().add(new THREE.Vector3(0, 0.25, 0)), o.title, 'pt');
      propTag(add(g, { floor: 'roof', system: 'water', stage: 'finishes', layer: 'plProposal' }, { name: `הצעה · ${o.title}`, kind: 'plPropDevice', plFloor: 'roof', rows: [['מעמד', 'הצעה – PD1'], ['רכיב', o.title], ['רום', fmtH(o.H)]], source: 'tools/plumbing/propose.py', note: 'הצעה בלבד' }));
    }
  }
  if (P.site) buildSite(h, { L, propTag, chrome, fmtH, groundAt });
  return { superseded: supersededSet, summary: P.summary };
}

// ---- site proposals (tools/plumbing/propose_site.py): cover levels, external drops, fire hose reel, meter connection
function buildSite(h, { L, propTag, chrome, fmtH, groundAt }) {
  const { data, coords, C, mat, std, pipe, label, add, brass, steel, iron, rubber, concrete, buildChamber } = h;
  const S = data.plumbingProposal.site, N = data.plumbing;
  const byId = Object.fromEntries(N.nodes.map(n => [n.id, n]));
  const vecEN = (d) => new THREE.Vector3(d[0], 0, -d[1]).normalize();
  const encMat = mat('dropEncasement', () => std('#a9a59c', 0.85, 0, { transparent: true, opacity: 0.35, depthWrite: false }));
  const red = mat('fireRed', () => std('#c62828', 0.45, 0.2));

  // cover at the finished level: the same precast chamber, re-composed for the new T.L
  for (const c of S.chamberRaise) {
    const g = new THREE.Group();
    const info = buildChamber(g, { ...byId[c.id], TL: c.TLto });
    const comp = (x) => `חוליות ${x.rings_m.map(v => Math.round(v * 100)).join('+') || '—'} · טבעות הגבהה ${x.adjust_m.map(v => Math.round(v * 100)).join('+') || '—'}${x.mortar_m > 0.004 ? ` · מצע טיט ${Math.round(x.mortar_m * 100)}` : ''}`;
    const rows = [['מעמד', 'הצעה לאישור – מפלס זמני'], ['T.L', `${fmtH(c.TLfrom)} (יועץ) → ${fmtH(c.TLto)} (${c.delta_m >= 0 ? '+' : ''}${Math.round(c.delta_m * 100)} ס"מ)`],
      ['טווח מפלס הפיתוח', `${c.finish.lo.toFixed(2)}–${c.finish.hi.toFixed(2)} · ${c.finish.rule}`], ['הרכב לפי היועץ', comp(c.before)], ['הרכב מוצע', comp(c.after)],
      ['עומק', `${(c.TLfrom - c.IL).toFixed(2)} → ${c.depthTo_m.toFixed(2)} מ'`], ['נימוק', c.why], ...info.rows.slice(4)];
    propTag(add(g, { floor: 'site', system: 'sewage', stage: 'finishes', layer: 'plProposal' },
      { name: `הצעה · שוחה ${c.id.slice(2)} – מכסה במפלס הפיתוח`, kind: 'plPropChamber', plFloor: 'site', rows, source: 'tools/plumbing/propose_site.py', note: 'הצעה בלבד – גובה סופי לפי הריצוף בפועל' }));
  }

  // external drops: tee outside the chamber, vertical in concrete encasement, 2×45°, lower inlet with a seal; plug on the straight run
  for (const d of S.drops) {
    const g = new THREE.Group();
    const spec = C.pipes[d.material] || C.pipes.HDPE, OD = spec.sizes[String(d.D_mm)].OD;
    const st = d.levelStatus === 'provisional' ? 'provisional' : 'source';
    const tally = pipe(g, d.pts3d.map(L), OD, d.material, 'sewage', st);
    const dir = vecEN(d.dir);
    g.add(collar(L(d.pts3d[0]), new THREE.Vector3(0, 1, 0), OD / 2 * 1.18, OD * 1.6, h.pipeMat(d.material, 'sewage', st)));      // tee body
    g.add(disk(L(d.plugAt).addScaledVector(dir, -0.01).add(new THREE.Vector3(0, -OD / 2, 0)), OD / 2 * 1.05, OD, mat('plug', () => std('#e0e0e0', 0.5))));   // cleaning plug
    g.add(seal(L(d.wallAt), dir, OD / 2 + C.chambers.connector.OD_extra_m / 2, C.chambers.connector.width_m / 2, rubber));
    const a = d.encasement.from, b = d.encasement.to;
    const ctr = L([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
    g.add(box(ctr, Math.hypot(b[0] - a[0], b[1] - a[1]), b[2] - a[2], d.encasement.width_m, encMat, Math.atan2(d.dir[1], d.dir[0])));
    label(g, L(d.pts3d[0]).add(new THREE.Vector3(0, 0.3, 0)), `מפל חיצוני ${d.run.split('@')[0]} · ${d.drop_m.toFixed(2)} מ'`, 'chamber');
    const rows = [['מעמד', 'הצעה לאישור'], ['קו', `${d.run} · ${d.material} ø${d.D_mm}`], ['כניסה עליונה (הסתעפות)', fmtH(d.ILin)], ['כניסה תחתונה (I.L)', fmtH(d.ILlowInlet)],
      ['תחתית השוחה', fmtH(d.ILchamber)], ['גובה המפל', `${d.drop_m.toFixed(2)} מ'`], ['ציר האנכי', `${d.axisDist_m.toFixed(2)} מ' ממרכז השוחה`],
      ['אביזרים', `הסתעפות T · ${Object.entries(tally).map(([k, v]) => `${v}× ${k}`).join(' · ')} · פקק ביקורת בקו הישר · אטם שוחה בכניסה התחתונה · עטיפת בטון 10 ס"מ`], ['נימוק', d.why]];
    if (d.note) rows.push(['הערה', d.note]);
    propTag(add(g, { floor: 'site', system: 'sewage', stage: 'groundBeams', layer: 'plProposal' },
      { name: `הצעה · מפל חיצוני – ${d.run} ל-${d.chamber}`, kind: 'plPropDrop', plFloor: 'site', rows, source: 'tools/plumbing/propose_site.py', note: 'הצעה בלבד' }));
  }

  // fire hose reel: valves on the riser (ball – double check – ball), reel with hose on the boundary wall
  if (S.hoseReel) {
    const r = S.hoseReel, g = new THREE.Group();
    const back = vecEN(r.wall), along = vecEN(r.along);
    const g0 = groundAt(r.E, r.N), base = coords.toLocal(r.E, r.N, g0);
    const pv = base.clone().add(new THREE.Vector3(0, r.valveH_m, 0)), pr = base.clone().add(new THREE.Vector3(0, r.reelH_m, 0));
    const ODs = 0.0337;                                                                   // 1" steel
    const q1 = pv.clone().addScaledVector(along, 0.45), q2 = q1.clone().add(new THREE.Vector3(0, r.reelH_m - r.valveH_m, 0));
    for (const [a, b] of [[pv, q1], [q1, q2]]) g.add(cylBetween(a, b, ODs / 2, steel, 14));
    g.add(sphere(q1, ODs / 2 * 1.25, steel, 10));
    const v1 = pv.clone().addScaledVector(along, 0.09), dc = pv.clone().addScaledVector(along, 0.22), v2 = pv.clone().addScaledVector(along, 0.35);
    for (const v of [v1, v2]) { g.add(sphere(v, 0.026, brass, 12)); const lev = box(v.clone().add(new THREE.Vector3(0, 0.035, 0)), 0.1, 0.008, 0.016, red); lev.rotation.y = Math.atan2(-along.z, along.x); g.add(lev); }
    g.add(collar(dc, along, 0.034, 0.12, mat('dcv', () => std('#5c6b73', 0.4, 0.6)))); g.add(box(dc.clone().add(new THREE.Vector3(0, 0.045, 0)), 0.05, 0.03, 0.03, brass));
    const reelC = q2.clone().addScaledVector(back, -0.12);
    g.add(cylBetween(reelC.clone().addScaledVector(back, 0.06), reelC.clone().addScaledVector(back, -0.06), 0.30, red, 32));
    g.add(cylBetween(reelC.clone().addScaledVector(back, 0.065), reelC.clone().addScaledVector(back, -0.065), 0.21, mat('hose', () => std('#d84315', 0.7)), 32));
    g.add(cylBetween(q2, reelC.clone().addScaledVector(back, 0.07), 0.03, steel, 12));     // swivel arm + bracket
    g.add(box(q2.clone().addScaledVector(back, 0.02), 0.12, 0.16, 0.02, steel, Math.atan2(-along.z, along.x)));
    const nz = reelC.clone().add(new THREE.Vector3(0, -0.34, 0)).addScaledVector(along, 0.2);
    g.add(cylBetween(nz, nz.clone().add(new THREE.Vector3(0, -0.12, 0)), 0.018, mat('nozzle', () => std('#212121', 0.5))));
    label(g, pr.clone().add(new THREE.Vector3(0, 0.55, 0)), 'גלגלון כיבוי 3/4" · זרנוק 30 מ\' (הצעה)', 'pt');
    const rows = [['מעמד', 'הצעה לאישור – גבהים טיפוסיים (זמני)'], ['מיקום', `${coords.fmtEN(r.E, r.N)} · הוזז ${Math.round(r.shift_m * 100)} ס"מ לאורך החומה מנקודת החץ של היועץ`],
      ['הזנה', `הסתעפות T מ-${r.tee.run} (ø${r.tee.runD_mm}) · PEX ø${r.D_mm} (1")`], ['הרכב (פרט עמדת כיבוי אש)', r.components.join(' → ')],
      ['גבהים', `ברזים ${r.valveH_m.toFixed(2)} · מרכז הגלגלון ${r.reelH_m.toFixed(2)} מעל הפיתוח (טיפוסי, לאישור)`], ['מעבר', r.slab ? `עלייה דרך התקרה ${r.slab} – שרוול יצוק` : 'בקרקע'], ['נימוק', r.why]];
    propTag(add(g, { floor: 'site', system: 'water', stage: 'finishes', layer: 'plProposal' },
      { name: 'הצעה · גלגלון כיבוי אש והזנה', kind: 'plPropHose', plFloor: 'site', rows, source: 'tools/plumbing/propose_site.py + פרט עקרוני עמדת כיבוי אש', note: 'הצעה בלבד – אל-חוזר כפול ע"י מתקין מוסמך' }));
  }

  // meter connection: cap at the municipal stub end (UT-W); the pieces themselves are site runs
  if (S.meter) {
    const m = S.meter, g = new THREE.Group(), u = S.runs.find(x => x.id === 'CONN-UTW');
    const p = L(u._p3[0]), ax = vecEN(m.axis);
    g.add(collar(p, ax, 0.026, 0.07, brass)); g.add(hexNut(p.clone().addScaledVector(ax, -0.045), ax, 0.05, 0.02, brass));
    label(g, p.clone().add(new THREE.Vector3(0, 0.75, 0)), 'קצה הכנת התאגיד (UT-W)', 'pt');
    const rows = [['מעמד', 'הצעה – חיבור שלא משורטט בתוכנית'], ['UT-W', `${coords.fmtEN(m.utw[0], m.utw[1])} · ${m.utwToBoundary_m.toFixed(2)} מ' בתוך המגרש`], ['מקור', m.utwSource],
      ['קטעים', S.runs.filter(x => x.id.startsWith('CONN')).map(x => `${x.id} ${Math.round(x.length_m * 100)} ס"מ`).join(' · ')], ['נימוק', m.why]];
    propTag(add(g, { floor: 'site', system: 'water', stage: 'finishes', layer: 'plProposal' },
      { name: 'הצעה · חיבור מערכת המדידה לקצה ההכנה', kind: 'plPropMeter', plFloor: 'site', rows, source: 'tools/plumbing/propose_site.py', note: 'הצעה בלבד – עומק ומיקום הקצה לאמת עם התאגיד' }));
  }
}
