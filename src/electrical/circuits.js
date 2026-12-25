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

// the room the camera stands in, or null from outside
export function roomInside(app) {
  const c = app.viewer.camera.position, D = app.data.electricalPoints, K = app.data.electricalDisplay.circuits.show, p = app.coords.fromLocal(c), y = {}; for (const q of D.points) y[q.zone] ??= q.floorRel;
  const near = (q, m) => [[0, p.E], [1, p.N]].every(([i, x]) => { const a = q.map(v => v[i]); return x > Math.min(...a) - m && x < Math.max(...a) + m; }), hit = D.zones.filter(z => z.polyITM && z.floor !== 'site' && c.y > y[z.id] && c.y < y[z.id] + K.room_m);
  return hit.find(z => near(z.polyITM, 0)) || hit.find(z => near(z.polyITM, K.near_m)) || null;
}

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
  const PN = Object.fromEntries((data.electricalPoints?.points || []).map(p => [p.id, p.normalITM])), castM = new THREE.MeshStandardMaterial({ color: D.castColor, roughness: 0.95 });
  const marksOf = {}; for (const m of C.marks) (marksOf[`${m.circuit}|${m.floor}`] ||= []).push(m);
  const dev = Object.fromEntries(C.boards.flatMap(b => [...(b.groups || []).flatMap(g => g.circuits), ...(b.circuits || [])]).map(d => [d.id, d]));
  const leads = []; registry.onChange((s) => { for (const m of leads) m.visible = !!(s.layers.droppedCeiling || s.layers.droppedFrame); });   // from the concrete down to the lamp: only when the gypsum it hangs in is there
  for (const l of C.lines) {
    const parts = new Map(); for (const s of l.segs) { const st = stepOf(s), key = `${s.floor}|${st}`; if (!parts.has(key)) parts.set(key, { floor: s.floor, step: st, segs: [] }); parts.get(key).segs.push(s); }
    const d = dev[l.id], kinds = [...new Set(l.segs.map(s => s.kind))], types = [...new Set(l.segs.map(s => s.type))];
    const rows = [['מעמד', D.statusLabel], ['מהלוח', l.panel], ...(d ? [['מאמ"ת', d.text]] : []), ...(l.cable ? [['כבל', l.cable]] : [['כבל', 'ריק, להשחלה בעתיד']]), ['צינור', `ø${l.conduit_mm}. ${types.map(t => C.conduitTypes[t].label).join(' / ')}`],
      ['איפה עובר', kinds.map(x => `${WAY[x]} (${l.by[x].toFixed(1)} מ')`).join(' ← ')], ...(l.farthest ? [['הנקודה הרחוקה', `${l.farthest}, ${l.farthest_m.toFixed(1)} מ' מהלוח${l.voltDrop_pct != null ? `, מפל מתח ${l.voltDrop_pct.toFixed(1)}%` : ''}`]] : []),
      ...(l.points.length ? [['נקודות', l.points.join(', ')]] : []), ...(l.ask ? [['לבירור', l.ask]] : [])];
    for (const P of parts.values()) {
      const g = new THREE.Group(), by = new Map(); for (const s of P.segs) { if (s.lead) continue; const ring = C.conduitTypes[s.type].corrugated ? 1 : 0; by.set(ring, [...(by.get(ring) || []), ...pipe(s.pts, l.conduit_mm / 2000)]); }
      for (const [ring, geos] of by) if (geos.length) g.add(new THREE.Mesh(mergeGeometries(geos), matOf(l.cls, ring)));
      const down = P.segs.filter(s => s.lead).flatMap(s => pipe(s.pts, l.conduit_mm / 2000)); if (down.length) { const m = new THREE.Mesh(mergeGeometries(down), matOf(l.cls, 1)); m.userData.keep = true; g.add(m); leads.push(m); }
      if (!g.children.length) continue;
      add(g, { floor: P.floor, system: 'electrical', stage: 'walls', layer: 'elLines', step: P.step }, { name: `קו ${l.id}: ${l.name}`, kind: 'elLine', id: `EL-${l.id}-${P.floor}-${P.step}`, line: l.id, concealed: P.step !== 'electricalRough', status: 'provisional', rows, source: src, note });
    }
    // in concrete there is no chase, the conduit is cast in. It is shown on the face like a chase in a block wall (Avihai 24.12.2026: "גם בבטון תראה לי חציבות"): a dark channel and the conduit in it
    for (const fl of ['site', 'unit', 'ground', 'first', 'roof']) {
      const tubes = [], beds = []; for (const m of marksOf[`${l.id}|${fl}`] || []) {
        const n = PN[m.point], a = L(m.pts[0]), e = L(m.pts[1]).sub(a), len = e.length(); if (len < 1e-3) continue; tubes.push(...pipe(m.pts, l.conduit_mm / 2000)); if (!n) continue;
        const N = new THREE.Vector3(n[0], 0, -n[1]).normalize(), U = e.clone().normalize(), S = new THREE.Vector3().crossVectors(U, N), w = l.conduit_mm / 1000 + 2 * D.castSide_m;
        beds.push(new THREE.BoxGeometry(w, len + w, D.castDepth_m).applyMatrix4(new THREE.Matrix4().makeBasis(S, U, N)).translate(...a.addScaledVector(e, 0.5).toArray()));
      }
      if (!tubes.length) continue;
      const g = new THREE.Group(); g.add(new THREE.Mesh(mergeGeometries(tubes), matOf(l.cls, 1))); if (beds.length) g.add(new THREE.Mesh(mergeGeometries(beds), castM));
      add(g, { floor: fl, system: 'electrical', stage: 'walls', layer: 'elLines', step: 'electricalRough' }, { name: `בתוך הבטון: קו ${l.id}`, kind: 'elCastMark', id: `EM-${l.id}-${fl}`, line: l.id, status: 'provisional', rows: [['מה זה', 'כך זה נראה מבחוץ, כדי לראות את הדרך. בפועל לא חוצבים בבטון: הצינור מונח בתבנית לפני היציקה'], ...rows], source: src, note });
    }
  }

  // the way to the board of the first floor: a gypsum box on the gallery wall, and the sleeves in the slab over the entrance
  const R = C.riser, sleeveM = new THREE.MeshStandardMaterial({ color: D.sleeveColor, roughness: 0.7, side: THREE.DoubleSide });
  {
    const g = new THREE.Group();   // the gypsum box under the board and over it
    for (const [b, t] of R.parts) {
      const q = R.ringITM.map(p => L([...p, b])), sh = new THREE.Shape(q.map(p => new THREE.Vector2(p.x, -p.z))), geo = new THREE.ExtrudeGeometry(sh, { depth: t - b, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, q[0].y, 0);
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: D.riserColor, transparent: true, opacity: D.riserOpacity, depthWrite: false, side: THREE.DoubleSide })); m.renderOrder = 2; g.add(m, new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: D.riserEdge })));
    }
    label(g, L([...R.ITM, R.parts[1][1]]), `מהלוח הראשי, מלמעלה: ${R.conduits} צינורות`);
    add(g, { floor: 'first', system: 'electrical', stage: 'walls', layer: 'elLines', step: 'electricalRough' }, { name: `${R.name} (${R.id})`, kind: 'elRiser', id: R.id, status: 'provisional', source: R.source, note,
      rows: [['מעמד', D.statusLabel], ['צינורות', `${R.conduits}: הקו ללוח ועוד 2 שמורים`], ['צינור', C.conduitTypes.riser.label], ['על קיר', R.wall], ['איך', R.note]] });
  }
  for (const [key, name, floor, step, at, text] of [['RF', 'שרוולים בתקרה שמעל הכניסה, מראש הלוח הראשי', 'first', 'groundCeiling', null, ''], ['FS1', 'שרוולים בתקרה, קווי הדודים', 'first', 'groundCeiling', C.boilerRiser.ITM, `קווי הדודים: ${C.sleeves.FS1.length} שרוולים`], ['RS', 'שרוולים בגג', 'roof', 'firstCeiling', C.roofRiser.ITM, `העלייה לגג: ${C.sleeves.RS.length} צינורות`],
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
  // Avihai 24.12.2026: "אם אני לא עשיתי מצב שקוף, אני לא מעוניין לראות דרך קירות", "רק את החלל שאני נמצא בו, איפה הכבלים רצים".
  // here = the room he stands in: only the pieces in its own walls, floor and ceiling, drawn on their face. through = the see-through switch is on: over everything, the whole way.
  let app = null, through = false, here = null; const boxes = new Map(), ray = new THREE.Raycaster();
  const OPEN = 'חלל מרכזי', open = (z) => z.id === 'G-KIT' || z.name.startsWith(OPEN);   // the living room and the kitchen are one space
  const roomNow = () => { const z = app && roomInside(app); return !z ? null : open(z) ? data.electricalPoints.zones.filter(q => open(q) && q.floor === z.floor && q.polyITM) : [z]; };
  const seen = (s) => !!(s.showHidden || s.plumbing?.xray || Object.values(s.floors).some(f => (f.opacity ?? 1) < 0.999) || Object.values(s.partOpacity || {}).some(v => v < 0.999));
  // the face seen above / below a place: of the house itself, not of furniture
  const face = (x, z, y, up) => {
    const T = []; for (const it of registry.items) { if (!it.object.visible || it.tags.stage === 'furniture' || !['structure', 'finishes', 'walls'].includes(it.tags.system)) continue; let b = boxes.get(it); if (!b) boxes.set(it, b = new THREE.Box3().setFromObject(it.object)); if (x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z && (up ? b.max.y > y : b.min.y < y)) T.push(it.object); }
    ray.set(new THREE.Vector3(x, y, z), new THREE.Vector3(0, up ? 1 : -1, 0)); return ray.intersectObjects(T, true).find(h => h.object.visible && !h.object.isLine)?.point.y ?? null;
  };
  const inPoly = (q, x, y) => { let r = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > y) !== (q[j][1] > y) && x < (q[j][0] - q[i][0]) * (y - q[i][1]) / (q[j][1] - q[i][1]) + q[i][0]) r = !r; return r; };
  const near = (q, x, y) => { let best = null; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length], dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy); if (n < 1e-6) continue; const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / n / n)), px = a[0] + t * dx, py = a[1] + t * dy, d = Math.hypot(x - px, y - py); if (!best || d < best.d - 1e-6) { let nx = -dy / n, ny = dx / n; if (!inPoly(q, (a[0] + b[0]) / 2 + nx * 0.02, (a[1] + b[1]) / 2 + ny * 0.02)) { nx = -nx; ny = -ny; } best = { d, i, nx, ny, a }; } } return best; };
  const IN_WALL = new Set(['chase', 'cast', 'panel', 'riser', 'poolWall']), IN_FLOOR = new Set(['floor', 'wallPass', 'paving', 'garden', 'padCast', 'underGutter']);
  const y0of = {}; for (const p of data.electricalPoints?.points || []) y0of[p.zone] ??= p.floorRel;
  const inRoom = (id) => {
    const R = [], H0 = coords.toLocal(0, 0, 0).y, segs = FEED[id] ? FEED[id].pts.map(pts => ({ kind: 'feed', pts })) : C.lines.find(l => l.id === id)?.segs || [];
    for (const z of here) {
      const q = z.polyITM, y = y0of[z.id], mid = q.reduce((a, p) => [a[0] + p[0] / q.length, a[1] + p[1] / q.length], [0, 0]); let fy;
      for (const s of segs) {
        if (s.floor ? s.floor !== z.floor : s.pts.every(p => p[2] + H0 < y - W.fill_m || p[2] + H0 > y + W.room_m)) continue;
        const wall = IN_WALL.has(s.kind), ground = IN_FLOOR.has(s.kind), top = s.kind === 'slab';
        for (let i = 0; i + 1 < s.pts.length; i++) {
          const a = s.pts[i], b = s.pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / W.step_m)), at = (t) => [0, 1, 2].map(k => a[k] + (b[k] - a[k]) * t); let run = null; const end = () => { if (run) R.push(run.pts); run = null; };
          for (let k = 0; k < n; k++) {
            const m = at((k + 0.5) / n), e = near(q, m[0], m[1]), inside = inPoly(q, m[0], m[1]); if (!inside && e.d > W.edge_m) { end(); continue; }
            const key = wall && e.d < W.edge_m ? e.i : -1, put = (p) => { p = [...p]; if (key >= 0) { const d = (p[0] - e.a[0]) * e.nx + (p[1] - e.a[1]) * e.ny; p[0] += e.nx * (W.out_m - d); p[1] += e.ny * (W.out_m - d); if (fy != null && p[2] + H0 < fy) p[2] = fy - H0; } else if (ground) { if (fy === undefined) { const l = L([...mid, 0]); fy = face(l.x, l.z, y + W.over_m, false); } if (fy != null) p[2] = Math.max(p[2], fy - H0); } else if (top) p[2] = run?.cy ?? p[2]; return p; };
            if (!run || run.key !== key) { end(); run = { key, pts: [] }; if (top) { const l = L([m[0], m[1], 0]), c = face(l.x, l.z, y + 1, true); if (c != null && c < m[2] + H0) run.cy = c - H0; } run.pts.push(put(at(k / n))); }
            run.pts[1] = put(at((k + 1) / n));
          } end();
        }
      }
    }
    return R;
  };
  let over = null, overId = null; const overM = {}, W = D.show, PTS = Object.fromEntries((data.electricalPoints?.points || []).map(p => [p.id, p]));
  // a sign for every kind of point, with a dark edge (no depth test: what comes later in the mesh is drawn on top): a lamp is a yellow ball where it hangs, a switch a white square, the rest a square in the colour of the line
  // without see-through the thing itself is seen (Avihai: "אתה שם את המתג עצמו, לראות אותו"): only a frame in the colour of the line behind it
  const sign = (p, color, put) => {
    if (!through && p.layer !== 'lighting') { if (!p.normalITM) return; const q = L([...p.ITM, p.H]), n = new THREE.Vector3(p.normalITM[0], 0, -p.normalITM[1]).normalize(), g = new THREE.BoxGeometry(W.frame_m, W.frame_m, W.frameDeep_m); put([g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Z, n)).translate(q.x, q.y, q.z)], color); return; }
    const q = L([...p.ITM, p.H]), lamp = p.layer === 'lighting', at = (g) => g.translate(q.x, q.y, q.z), geo = (k) => at(lamp ? new THREE.SphereGeometry(W.lamp_m * k, 14, 10) : new THREE.BoxGeometry(W.mark_m * k, W.mark_m * k, W.mark_m * k));
    put([geo(W.edge)], W.edgeColor); put([geo(1)], lamp ? W.lampColor : p.role === 'switch' ? W.switchColor : color);
  };
  const colorOf = (id) => { const l = C.lines.find(x => x.id === id); return l ? C.classes[l.cls].color : V.feedColor; };
  // one chosen breaker (Avihai 24.12.2026: "קודם כל הוא מסמן אותו בבית, איפה הוא נמצא בלוח, וגם את הקו, איפה הוא עובר"): its rooms coloured, its place in the board, and signs on the line
  const signs = new THREE.Group(); signs.name = 'elSigns'; ctx.scene.add(signs);
  const mark = (id) => {
    for (const o of [...signs.children]) { signs.remove(o); o.geometry?.dispose(); o.material?.dispose?.(); } if (!id) return;
    const l = C.lines.find(x => x.id === id), say = (pos, text, cls = 'elway') => { label(signs, pos, text); signs.children.at(-1).element.className = `lbl ${cls}`; }, over = (geo, o) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ transparent: true, depthTest: !through, side: THREE.DoubleSide, ...o })); m.renderOrder = o.order; m.raycast = () => {}; signs.add(m); };
    const ps = pointsOf(id), zones = new Set(ps.map(p => p.zone));
    for (const z of (data.electricalPoints?.zones || []).filter(z => zones.has(z.id) && z.polyITM && (!here || here.includes(z)))) {
      const y = ps.find(p => p.zone === z.id), q = z.polyITM.map(p => L([p[0], p[1], 0])), sh = new THREE.Shape(q.map(p => new THREE.Vector2(p.x, -p.z))), g = new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2).translate(0, y.floorRel + W.lift_m, 0);
      over(g, { color: colorOf(id), opacity: W.roomOpacity, order: 11 }); const c = q.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(q.length); say(new THREE.Vector3(c.x, y.floorRel, c.z), roomName(z), 'elroom');
    }
    const best = {}; for (const s of l?.segs || []) if (SHORT[s.kind] && through) for (let i = 0; i + 1 < s.pts.length; i++) { const a = L(s.pts[i]), b = L(s.pts[i + 1]), n = a.distanceTo(b); if (n > (best[s.kind]?.n || W.signMin_m)) best[s.kind] = { n, at: a.lerp(b, 0.5) }; }
    for (const [k, b] of Object.entries(best)) say(b.at, SHORT[k], 'elway');
    const sp = ctx.elSpots?.[id]; if (sp && (through || !here)) { over(new THREE.SphereGeometry(W.spot_m, 16, 12).translate(sp.x, sp.y, sp.z), { color: W.spotColor, opacity: 0.95, order: 13 }); say(sp, dev[id]?.name || l?.name || id, 'elspot'); }
  };
  const draw = (key, ways, points, one = null) => {
    if (key === overId) return; overId = key; mark(one); if (over) { over.removeFromParent(); over.geometry.dispose(); over = null; }
    const geos = [], mat = [], put = (list, m) => { for (const g of list) { geos.push(g.index ? g.toNonIndexed() : g); mat.push(m); } };
    for (const [pts, r, c] of ways) put(pipe(pts, r), c); for (const [p, c] of points) sign(p, c, put);
    if (!geos.length) return; geos.forEach((g, i) => { const c = new THREE.Color(mat[i]), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let k = 0; k < n; k++) c.toArray(a, k * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); });
    over = new THREE.Mesh(mergeGeometries(geos), overM.m ||= new THREE.MeshBasicMaterial({ vertexColors: true, depthTest: false, depthWrite: false, transparent: true, opacity: D.focusOpacity })); overM.m.depthTest = !through; over.renderOrder = 12; over.raycast = () => {}; over.name = 'elFocus'; ctx.scene.add(over);
  };
  const pointsOf = (id) => (C.lines.find(l => l.id === id)?.points || []).map(i => PTS[i]).filter(Boolean);
  const part = (id, r, c, s) => (here ? inRoom(id) : FEED[id] || !s ? wayOf(id) : (C.lines.find(l => l.id === id)?.segs || []).filter(q => s.floors[q.floor]?.visible !== false).map(q => q.pts)).map(p => [p, r, c]), herePts = (ps) => here ? ps.filter(p => here.some(z => z.id === p.zone)) : ps;
  const focus = (id, dead, k, s) => draw(id + dead + k, [...upOf(id).flatMap(i => part(i, V.feedR_m, V.feedColor, s)), ...part(id, D.focusR_m, colorOf(id), s)], herePts(pointsOf(id)).map(p => [p, colorOf(id)]), id);

  // by kind (Avihai 24.12.2026: "אם אני מסמן תאורה, אתה מציג לי רק תאורה"): the lamps, the switches and the cables from the board, and nothing else. state.elShow = ids of lines and feeders, state.elShowFl = floor
  const FEEDS = ['QH', 'QU1', 'QU2', 'Y6', 'Y4', 'P-3'], ids = (...cls) => C.lines.filter(l => cls.includes(l.cls) && !FEEDS.includes(l.id)).map(l => l.id);
  const KINDS = [{ id: 'feed', label: 'הזנה', color: V.feedColor, ids: FEEDS }, { id: 'light', label: 'תאורה', ids: ids('light', 'lv') }, { id: 'socket', label: 'שקעים', ids: ids('socket') }, { id: 'power', label: 'מכשירים', ids: ids('power', 'power3') }, { id: 'shutter', label: 'תריסים', ids: ids('shutter') }, { id: 'comm', label: 'תקשורת', ids: ids('comm') }].map(k => ({ color: C.classes[k.id]?.color, ...k }));
  const onFloor = (id, fl) => { if (fl === 'all' || fl === 'here') return true; if (id === 'Y6') return fl === 'ground' || fl === 'first'; if (FEEDS.includes(id)) return fl === 'unit' ? id.startsWith('QU') : (id === 'QH' ? fl === 'ground' : fl === 'site'); const p = pointsOf(id); return p.length ? p.some(q => q.floor === fl) : C.lines.find(l => l.id === id).segs.at(-1).floor === fl; };
  const FEED_ITEMS = new Set(['elFeeder', 'elUnitFeeder', 'elTrench', 'elSand', 'elPit', 'elPitCover', 'elCable', 'elSleeve', 'elRise']);
  // what is marked, by the state and by where he stands
  const paint = (s) => {
    const id = s.elCircuit, fl = s.elShowFl || 'all', lines = s.layers.elLines !== false; if (!lines || (!id && !s.elShow)) { here = null; return draw(null, [], []); }
    const Q = seen(s) ? null : roomNow(); through = seen(s); here = Q && (id || fl === 'here' || fl === Q[0].floor) ? Q : null;
    const vis = Object.entries(s.floors).filter(([, f]) => f.visible !== false).map(([k]) => k), k = `|${through}|${here?.map(z => z.id)}|${vis}|${s.stageIndex}|${here ? ['floorTile', 'plaster', 'droppedCeiling'].map(l => s.layers[l]) : ''}`;
    if (id) return focus(id, !!s.elLive?.on && !!ctx.elNow && !ctx.elNow().live.has(id), k, s); const show = s.elShow.filter(x => onFloor(x, fl) && (!here || s.elPass || herePts(pointsOf(x)).length));   // in a room: what serves this room. What only passes under its floor – elPass
    draw(show.join() + fl + k + !!s.elPass, show.flatMap(i => part(i, FEED[i] ? V.feedR_m : W.lineR_m, FEEDS.includes(i) ? V.feedColor : colorOf(i), s)), show.flatMap(i => herePts(pointsOf(i)).filter(p => vis.includes(p.floor) && (fl === 'all' || fl === 'here' || p.floor === fl)).map(p => [p, colorOf(i)])));
  };
  registry.onChange((s) => {
    document.body.classList.toggle('el-only', !!((s.elCircuit && !s.elKeep) || s.elShow));
    const id = s.elCircuit, fl = s.elShowFl || 'all', show = !id && s.elShow ? s.elShow.filter(x => onFloor(x, fl)) : null; paint(s);
    if ((!id && !show) || (id && s.elKeep)) return;   // elKeep: the line lies over the house as it is
    const set = new Set(id ? [id] : show), on = new Set([...set].flatMap(i => pointsOf(i).map(p => p.id))), feed = !show || show.some(i => FEEDS.includes(i));
    for (const it of registry.items) { const k = it.meta.kind; if (it.meta.line ? !set.has(it.meta.line) : k === 'elPoint' ? !on.has(it.meta.id) : k === 'elShutterMotor' ? !on.has(it.meta.switch) : show && (FEED_ITEMS.has(k) ? !feed : k === 'elCove' ? !show.some(i => KINDS[1].ids.includes(i)) : k === 'elSleeves' || k === 'elNote' || k === 'elRiser')) it.object.visible = false; }
  });
  // walking from room to room changes what is marked
  const attach = (a) => { app = a; let t = 0, was = ''; a.viewer.updaters.push((dt) => { const s = a.store.get(); if ((t += dt) < W.every_s || (!s.elShow && !s.elCircuit)) return false; t = 0; const r = roomInside(a)?.id || ''; if (r === was) return false; was = r; paint(s); a.viewer.invalidate(); return false; }); paint(a.store.get()); };
  const passing = (ids) => here ? ids.filter(x => !herePts(pointsOf(x)).length && inRoom(x).length).length : 0;   // lines that only pass under the floor of this room
  return { attach, passing, C, dev, KINDS, onFloor, pointsOf, wayOf, upOf, boardOf, box: (ids) => { const b = new THREE.Box3(); for (const id of ids) for (const q of wayOf(id)) for (const p of q) b.expandByPoint(L(p)); return b; } };
}
