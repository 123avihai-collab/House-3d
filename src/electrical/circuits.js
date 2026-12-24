import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ח7 – the lines from the panel to every point (Avihai 24.12.2026: "through the floor, a chase in the block, up to the height of the point"):
// conduits in the floor fill, chases (cut in js/geometry/blocks.js), the riser to the first floor, sleeves, and the devices inside the main panel.
// Data: data/electrical/circuits.json (tools/electrical/propose_circuits.py), display constants: data/electrical/display.json (circuits). A proposal.
export const WAY = { panel: 'ירידה מהלוח לרצפה', floor: 'ברצפה, על הבטון ומתחת לריצוף', wallPass: 'דרך תחתית הקיר', chase: 'חציבה בקיר בלוקים', cast: 'בתוך קיר בטון, הונח לפני היציקה', plenum: 'מעל הנמכת הגבס', slab: 'בתוך תקרת הבטון, הונח לפני היציקה',
  riser: "בעלייה לקומה א'", sleeve: 'שרוול דרך התקרה', roof: 'על הגג', island: 'עלייה באי המטבח', floorBox: 'קופסת רצפה', open: 'צמוד לקיר', unitCeil: 'על תקרת היחידה', paving: 'מתחת לריצוף בחוץ', garden: 'באדמה, בגינה', padCast: 'בתוך יציקת רצפת החניה', beam: 'בתוך יציקת הקורה', crossBeam: 'בתוך הקורה הדקה של המאווררים', underGutter: 'מתחת לתעלת הגלישה', poolWall: 'בתוך קיר הבריכה, הונח לפני היציקה' };
// the same in two or three words, for the signs on the line
const SHORT = { floor: 'מתחת לריצוף', chase: 'בתוך הקיר, בחציבה', cast: 'בתוך קיר הבטון', plenum: 'מעל הנמכת הגבס', slab: 'בתוך תקרת הבטון', riser: "עולה לקומה א'", roof: 'על הגג', island: 'עולה באי', unitCeil: 'על תקרת היחידה', paving: 'מתחת לריצוף בחוץ', garden: 'באדמה', padCast: 'ביציקת רצפת החניה', beam: 'בתוך הקורה', poolWall: 'בתוך קיר הבריכה', open: 'צמוד לקיר' };
export const roomName = (z) => { const t = z.name.replace(/^(חלל מרכזי|יחידת דיור) – /, '').replace(/ \((?!חדר )[^)]*\)/g, '').split(' – ')[0]; return z.floor === 'unit' ? `יחידת דיור: ${t}` : t; };

export function buildCircuits(ctx, add) {
  const { data, coords, registry } = ctx, C = data.electricalCircuits, D = data.electricalDisplay?.circuits; if (!C || !D) return null;
  const L = (p) => coords.toLocal(p[0], p[1], p[2]), UP = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), src = 'data/electrical/circuits.json', note = 'הצעה, לאישור חשמלאי מוסמך. אין תוכנית של מתכנן חשמל.';
  const label = (parent, pos, text) => { const d = document.createElement('div'); d.className = 'lbl el'; d.textContent = text; const o = new CSS2DObject(d); o.position.copy(pos); o.userData.annotation = true; parent.add(o); };

  // corrugated conduit: rings along the pipe; the rigid pipe is smooth
  const cv = document.createElement('canvas'); cv.width = 4; cv.height = 16; const cx = cv.getContext('2d'), gr = cx.createLinearGradient(0, 0, 0, 16), k = Math.round(255 * D.ringDark);
  gr.addColorStop(0, '#fff'); gr.addColorStop(0.45, '#fff'); gr.addColorStop(0.75, `rgb(${k},${k},${k})`); gr.addColorStop(1, '#fff'); cx.fillStyle = gr; cx.fillRect(0, 0, 4, 16);
  const rings = new THREE.CanvasTexture(cv); rings.wrapS = rings.wrapT = THREE.RepeatWrapping; rings.colorSpace = THREE.SRGBColorSpace;
  const mats = {}, matOf = (cls, ring) => mats[cls + ring] ||= new THREE.MeshStandardMaterial({ color: C.classes[cls].color, map: ring ? rings : null, roughness: 0.55, emissive: new THREE.Color(C.classes[cls].color), emissiveMap: ring ? rings : null, emissiveIntensity: D.glow });
  const pipe = (pts, r) => {
    const g = []; for (let i = 0; i + 1 < pts.length; i++) {
      const a = L(pts[i]), d = L(pts[i + 1]).sub(a), n = d.length(); if (n < 1e-3) continue;
      const geo = new THREE.CylinderGeometry(r, r, n + r, D.segments, 1, true), uv = geo.attributes.uv; for (let j = 0; j < uv.count; j++) uv.setY(j, uv.getY(j) * (n + r) / D.ringPitch_m);
      g.push(geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize())).translate(...a.addScaledVector(d, 0.5).toArray()));
    } return g;
  };

  // which construction step a part belongs to: what is cast goes in before the pour
  const pour = { padCast: 'outdoorSlabs', beam: 'groundCeiling', poolWall: 'basementWalls' }, castWall = { site: 'perimeterWalls', unit: 'basementWalls', ground: 'groundWalls', first: 'firstWalls', roof: 'roofWalls' }, castSlab = { unit: 'groundSlab', ground: 'groundCeiling', first: 'firstCeiling', roof: 'firstCeiling' };
  const stepOf = (s) => pour[s.kind] || (s.kind === 'cast' ? castWall[s.floor] : s.kind === 'slab' ? castSlab[s.floor] : s.kind === 'sleeve' ? (s.floor === 'roof' ? 'firstCeiling' : s.floor === 'ground' || s.floor === 'site' ? 'groundSlab' : 'groundCeiling') : 'electricalRough');
  const marksOf = {}; for (const m of C.marks) (marksOf[`${m.circuit}|${m.floor}`] ||= []).push(m);
  const dev = Object.fromEntries(C.boards.flatMap(b => [...(b.groups || []).flatMap(g => g.circuits), ...(b.circuits || [])]).map(d => [d.id, d]));
  for (const l of C.lines) {
    const parts = new Map(); for (const s of l.segs) { const st = stepOf(s), key = `${s.floor}|${st}`; if (!parts.has(key)) parts.set(key, { floor: s.floor, step: st, segs: [] }); parts.get(key).segs.push(s); }
    const d = dev[l.id], kinds = [...new Set(l.segs.map(s => s.kind))], types = [...new Set(l.segs.map(s => s.type))];
    const rows = [['מעמד', D.statusLabel], ['מהלוח', l.panel], ...(d ? [['מאמ"ת', d.text]] : []), ...(l.cable ? [['כבל', l.cable]] : [['כבל', 'ריק, להשחלה בעתיד']]), ['צינור', `ø${l.conduit_mm}. ${types.map(t => C.conduitTypes[t].label).join(' / ')}`],
      ['איפה עובר', kinds.map(x => `${WAY[x]} (${l.by[x].toFixed(1)} מ')`).join(' ← ')], ...(l.farthest ? [['הנקודה הרחוקה', `${l.farthest}, ${l.farthest_m.toFixed(1)} מ' מהלוח${l.voltDrop_pct != null ? `, מפל מתח ${l.voltDrop_pct.toFixed(1)}%` : ''}`]] : []),
      ...(l.points.length ? [['נקודות', l.points.join(', ')]] : []), ...(l.ask ? [['לבירור', l.ask]] : [])];
    for (const P of parts.values()) {
      const g = new THREE.Group(), by = new Map(); for (const s of P.segs) { const ring = C.conduitTypes[s.type].corrugated ? 1 : 0; by.set(ring, [...(by.get(ring) || []), ...pipe(s.pts, l.conduit_mm / 2000)]); }
      for (const [ring, geos] of by) if (geos.length) g.add(new THREE.Mesh(mergeGeometries(geos), matOf(l.cls, ring)));
      if (!g.children.length) continue;
      add(g, { floor: P.floor, system: 'electrical', stage: 'walls', layer: 'elLines', step: P.step }, { name: `קו ${l.id}: ${l.name}`, kind: 'elLine', id: `EL-${l.id}-${P.floor}-${P.step}`, line: l.id, concealed: P.step !== 'electricalRough', status: 'provisional', rows, source: src, note });
    }
    // in concrete there is no chase: a dashed line on the face shows where the conduit is inside
    for (const fl of ['site', 'unit', 'ground', 'first', 'roof']) {
      const geos = []; for (const m of marksOf[`${l.id}|${fl}`] || []) {
        const a = L(m.pts[0]), e = L(m.pts[1]).sub(a), n = e.length(); e.normalize();
        for (let x = 0; x < n; x += D.dash_m + D.gap_m) { const w = Math.min(D.dash_m, n - x); geos.push(new THREE.CylinderGeometry(D.markWidth_m / 2, D.markWidth_m / 2, w, 6).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, e)).translate(...a.clone().addScaledVector(e, x + w / 2).toArray())); }
      }
      if (!geos.length) continue;
      const g = new THREE.Group(); g.add(new THREE.Mesh(mergeGeometries(geos), matOf(l.cls, 0)));
      add(g, { floor: fl, system: 'electrical', stage: 'walls', layer: 'elLines', step: 'electricalRough', stepTo: 'electricalRough' }, { name: `בתוך הבטון: קו ${l.id}`, kind: 'elCastMark', id: `EM-${l.id}-${fl}`, line: l.id, status: 'provisional', rows: [['מה זה', 'סימון על פני הבטון. הצינור עצמו בתוך הקיר, הונח לפני היציקה. לא חוצבים בבטון'], ...rows], source: src, note });
    }
  }

  // the riser to the first floor: a boxed shaft against the wall, and its sleeves
  const R = C.riser, sleeveM = new THREE.MeshStandardMaterial({ color: D.sleeveColor, roughness: 0.7, side: THREE.DoubleSide });
  {
    const g = new THREE.Group(), q = R.ringITM.map(p => L([...p, R.bottom])), h = R.top - R.bottom, sh = new THREE.Shape(q.map(p => new THREE.Vector2(p.x, -p.z)));
    const geo = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, q[0].y, 0);
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: D.riserColor, transparent: true, opacity: D.riserOpacity, depthWrite: false, side: THREE.DoubleSide })); m.renderOrder = 2; g.add(m, new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: D.riserEdge })));
    label(g, L([...R.ITM, (R.bottom + R.top) / 2]), `העלייה לקומה א': ${R.conduits} צינורות`);
    add(g, { floor: 'ground', system: 'electrical', stage: 'walls', layer: 'elLines', step: 'electricalRough' }, { name: `${R.name} (${R.id})`, kind: 'elRiser', id: R.id, status: 'provisional', source: R.source, note,
      rows: [['מעמד', D.statusLabel], ['צינורות', `${R.conduits}, כולל 2 שמורים לקומה א' והכנה לסולארי`], ['צינור', C.conduitTypes.riser.label], ['על קיר', R.wall], ['סגירה', R.boxTop], ['איך', R.note]] });
  }
  for (const [key, name, floor, step, at, text] of [['FS1', "שרוולים בתקרה, לקומה א'", 'first', 'groundCeiling', R.ITM, `יציאה מהרצפה בקומה א': ${C.sleeves.FS1.length} שרוולים`], ['RS', 'שרוולים בגג', 'roof', 'firstCeiling', C.roofRiser.ITM, `העלייה לגג: ${C.sleeves.RS.length} צינורות`],
    ['GS1', 'שרוולים ברצפת הקרקע, לדודים של היחידות', 'ground', 'groundSlab', null, ''], ['POOL', 'שרוול בתקרת חדר המכונות', 'site', 'groundSlab', null, '']]) {
    const S = C.sleeves[key]; if (!S?.length) continue; const g = new THREE.Group(), geos = S.map(s => { const r = s.D_mm / 2000 + D.sleeveExtra_m, a = L([...s.ITM, s.bottom]), h = s.top - s.bottom; return new THREE.CylinderGeometry(r, r, h, 12, 1, true).translate(a.x, a.y + h / 2, a.z); });
    g.add(new THREE.Mesh(mergeGeometries(geos), sleeveM));
    add(g, { floor, system: 'electrical', stage: 'ceiling', layer: 'elLines', step }, { name, kind: 'elSleeves', id: `SL-${key}`, concealed: true, status: 'provisional', source: src, note, rows: [['מעמד', D.statusLabel], ['כמות', String(S.length)], ['מתי', 'מניחים לפני יציקת התקרה. המיקום לאישור הקונסטרוקטור'], ['קווים', S.map(s => s.circuit).join(', ')]] });
    if (!at) continue; const t = new THREE.Group(); label(t, L([...at, S[0].top]), text);
    add(t, { floor, system: 'electrical', stage: 'walls', layer: 'elLines', step: 'electricalRough', stepTo: 'electricalRough' }, { name: text, kind: 'elNote', id: `SLT-${key}`, pickable: false, status: 'provisional', source: src });
  }

  // one line alone (the board in the panel "חשמל"): the others are hidden while state.elCircuit is set
  // and it is drawn thick, over the walls, with a dot at every point, so the whole way is seen at once
  // upstream of it the feeders are drawn too, in one colour: pillar -> board
  const UN = data.electricalUnits?.units || [], FEED = { QH: { pts: [data.electricalSupply?.feeder.pts3d || []] }, ...Object.fromEntries(UN.map((u, i) => [`QU${i + 1}`, { pts: [u.feeder.ground3d, u.feeder.wall3d] }])) }, V = data.electricalDisplay.live;
  const boardOf = Object.fromEntries(C.boards.flatMap(b => [...b.head, ...b.groups, ...b.groups.flatMap(g => g.circuits)].map(d => [d.id, b])));
  const upOf = (id) => { const r = [], seen = new Set(); for (let b = boardOf[id]; b?.fedBy && !seen.has(b.id); b = boardOf[b.fedBy]) { seen.add(b.id); r.push(b.fedBy); } return r; };
  const wayOf = (id) => FEED[id]?.pts || C.lines.find(l => l.id === id)?.segs.map(s => s.pts) || [];
  let over = null, overId = null; const overM = {}, W = D.show, PTS = Object.fromEntries((data.electricalPoints?.points || []).map(p => [p.id, p]));
  // a sign for every kind of point, with a dark edge (no depth test: what comes later in the mesh is drawn on top): a lamp is a yellow ball where it hangs, a switch a white square, the rest a square in the colour of the line
  const sign = (p, color, put) => {
    const q = L([...p.ITM, p.H]), lamp = p.layer === 'lighting', at = (g) => g.translate(q.x, q.y, q.z), geo = (k) => at(lamp ? new THREE.SphereGeometry(W.lamp_m * k, 14, 10) : new THREE.BoxGeometry(W.mark_m * k, W.mark_m * k, W.mark_m * k));
    put([geo(W.edge)], W.edgeColor); put([geo(1)], lamp ? W.lampColor : p.role === 'switch' ? W.switchColor : color);
  };
  const colorOf = (id) => { const l = C.lines.find(x => x.id === id); return l ? C.classes[l.cls].color : V.feedColor; };
  // one chosen breaker (Avihai 24.12.2026: "קודם כל הוא מסמן אותו בבית, איפה הוא נמצא בלוח, וגם את הקו, איפה הוא עובר"): its rooms coloured, its place in the board, and signs on the line
  const signs = new THREE.Group(); signs.name = 'elSigns'; ctx.scene.add(signs);
  const mark = (id) => {
    for (const o of [...signs.children]) { signs.remove(o); o.geometry?.dispose(); o.material?.dispose?.(); } if (!id) return;
    const l = C.lines.find(x => x.id === id), say = (pos, text, cls = 'elway') => { label(signs, pos, text); signs.children.at(-1).element.className = `lbl ${cls}`; }, over = (geo, o) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, side: THREE.DoubleSide, ...o })); m.renderOrder = o.order; m.raycast = () => {}; signs.add(m); };
    const ps = pointsOf(id), zones = new Set(ps.map(p => p.zone));
    for (const z of (data.electricalPoints?.zones || []).filter(z => zones.has(z.id) && z.polyITM)) {
      const y = ps.find(p => p.zone === z.id), q = z.polyITM.map(p => L([p[0], p[1], 0])), sh = new THREE.Shape(q.map(p => new THREE.Vector2(p.x, -p.z))), g = new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2).translate(0, y.floorRel, 0);
      over(g, { color: colorOf(id), opacity: W.roomOpacity, order: 11 }); const c = q.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(q.length); say(new THREE.Vector3(c.x, y.floorRel, c.z), roomName(z), 'elroom');
    }
    const best = {}; for (const s of l?.segs || []) if (SHORT[s.kind]) for (let i = 0; i + 1 < s.pts.length; i++) { const a = L(s.pts[i]), b = L(s.pts[i + 1]), n = a.distanceTo(b); if (n > (best[s.kind]?.n || W.signMin_m)) best[s.kind] = { n, at: a.lerp(b, 0.5) }; }
    for (const [k, b] of Object.entries(best)) say(b.at, SHORT[k], 'elway');
    const sp = ctx.elSpots?.[id]; if (sp) { over(new THREE.SphereGeometry(W.spot_m, 16, 12).translate(sp.x, sp.y, sp.z), { color: W.spotColor, opacity: 0.95, order: 13 }); say(sp, `מאז ${id}, ${boardOf[id]?.short || ''}`, 'elspot'); }
  };
  const draw = (key, ways, points, one = null) => {
    if (key === overId) return; overId = key; mark(one); if (over) { over.removeFromParent(); over.geometry.dispose(); over = null; }
    const geos = [], mat = [], put = (list, m) => { for (const g of list) { geos.push(g.index ? g.toNonIndexed() : g); mat.push(m); } };
    for (const [pts, r, c] of ways) put(pipe(pts, r), c); for (const [p, c] of points) sign(p, c, put);
    if (!geos.length) return; geos.forEach((g, i) => { const c = new THREE.Color(mat[i]), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let k = 0; k < n; k++) c.toArray(a, k * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); });
    over = new THREE.Mesh(mergeGeometries(geos), overM.m ||= new THREE.MeshBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: D.focusOpacity })); over.renderOrder = 12; over.raycast = () => {}; over.name = 'elFocus'; ctx.scene.add(over);
  };
  const pointsOf = (id) => (C.lines.find(l => l.id === id)?.points || []).map(i => PTS[i]).filter(Boolean);
  const focus = (id, dead) => draw(id + dead, [...upOf(id).flatMap(wayOf).map(p => [p, V.feedR_m, dead ? V.dead : V.feedColor]), ...wayOf(id).map(p => [p, D.focusR_m, dead ? V.dead : colorOf(id)])], pointsOf(id).map(p => [p, dead ? V.dead : colorOf(id)]), id);

  // by kind (Avihai 24.12.2026: "אם אני מסמן תאורה, אתה מציג לי רק תאורה"): the lamps, the switches and the cables from the board, and nothing else. state.elShow = ids of lines and feeders, state.elShowFl = floor
  const FEEDS = ['QH', 'QU1', 'QU2', 'Y4', 'Y6', 'P-3'], ids = (...cls) => C.lines.filter(l => cls.includes(l.cls) && !FEEDS.includes(l.id)).map(l => l.id);
  const KINDS = [{ id: 'feed', label: 'הזנה', color: V.feedColor, ids: FEEDS }, { id: 'light', label: 'תאורה', ids: ids('light', 'lv') }, { id: 'socket', label: 'שקעים', ids: ids('socket') }, { id: 'power', label: 'מכשירים', ids: ids('power', 'power3') }, { id: 'shutter', label: 'תריסים', ids: ids('shutter') }, { id: 'comm', label: 'תקשורת', ids: ids('comm') }].map(k => ({ color: C.classes[k.id]?.color, ...k }));
  const onFloor = (id, fl) => { if (fl === 'all') return true; if (FEEDS.includes(id)) return fl === 'unit' ? id.startsWith('QU') : (id === 'QH' ? fl === 'ground' : fl === 'site'); const p = pointsOf(id); return p.length ? p.some(q => q.floor === fl) : C.lines.find(l => l.id === id).segs.at(-1).floor === fl; };
  const FEED_ITEMS = new Set(['elFeeder', 'elUnitFeeder', 'elTrench', 'elSand', 'elPit', 'elPitCover', 'elCable', 'elSleeve', 'elRise']);
  registry.onChange((s) => {
    document.body.classList.toggle('el-only', !!((s.elCircuit && !s.elKeep) || s.elShow));
    const id = s.elCircuit, fl = s.elShowFl || 'all', show = !id && s.elShow ? s.elShow.filter(x => onFloor(x, fl)) : null, lines = s.layers.elLines !== false;
    if (id && lines) focus(id, !!s.elLive?.on && !!ctx.elNow && !ctx.elNow().live.has(id));
    else if (show && lines) draw(show.join() + fl, show.flatMap(i => wayOf(i).map(p => [p, FEED[i] ? V.feedR_m : W.lineR_m, FEEDS.includes(i) ? V.feedColor : colorOf(i)])), show.flatMap(i => pointsOf(i).filter(p => fl === 'all' || p.floor === fl).map(p => [p, colorOf(i)])));
    else draw(null, [], []);
    if ((!id && !show) || (id && s.elKeep)) return;   // elKeep: the line lies over the house as it is
    const set = new Set(id ? [id] : show), on = new Set([...set].flatMap(i => pointsOf(i).map(p => p.id))), feed = !show || show.some(i => FEEDS.includes(i));
    for (const it of registry.items) { const k = it.meta.kind; if (it.meta.line ? !set.has(it.meta.line) : k === 'elPoint' ? !on.has(it.meta.id) : k === 'elShutterMotor' ? !on.has(it.meta.switch) : show && (FEED_ITEMS.has(k) ? !feed : k === 'elCove' ? !show.some(i => KINDS[1].ids.includes(i)) : k === 'elSleeves' || k === 'elNote' || k === 'elRiser')) it.object.visible = false; }
  });
  return { C, dev, KINDS, onFloor, pointsOf, wayOf, upOf, boardOf, box: (ids) => { const b = new THREE.Box3(); for (const id of ids) for (const q of wayOf(id)) for (const p of q) b.expandByPoint(L(p)); return b; } };
}
