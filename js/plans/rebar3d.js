// 3D rebar viewer for the element card (plans.html).
// Builds the reinforcement cage of one element from its record (data/plans/k400.json · floors.json) at true size:
// bar diameters, cover, spacing, lengths and positions are the drawn values; anything the sheets leave open is
// listed in the card as "הערכה". Three.js is loaded only when the first viewer opens.
import { role, colBars, perLong } from './sketch.js';

let T = null, OC = null;
async function lib() {
  if (!T) {
    T = await import('three');
    OC = (await import('three/addons/controls/OrbitControls.js')).OrbitControls;
  }
  return T;
}

const css = (v) => getComputedStyle(document.querySelector('.pl-app') || document.documentElement).getPropertyValue(v).trim() || '#888';
const ROLE_CSS = { long: '--steel-long', top: '--steel-top', tie: '--steel-tie', ring: '--steel-ring', start: '--steel-start', mesh: '--steel-mesh', anchor: '--steel-top' };
const spOf = (s) => +((String(s).match(/@\s*(\d+)/) || [])[1] || 0) / 100;
const range = (a, b, s) => { const o = []; if (s <= 0) return o; const n = Math.floor((b - a) / s + 1e-9); const off = (b - a - n * s) / 2; for (let i = 0; i <= n; i++) o.push(a + off + i * s); return o; };

/* ------------------------------------------------------------------ specs (metres, local frame: x along, y up, z across) */
// spec = { concrete: [...], bars: [{a, b, d, role, label}], loops: [{pts, d, role, label, at: [[x,y,z]...]}], helix: [...], info }

export function beamSpec(b, cover) {
  const L = b.length_m, w = b.width_m, h = b.depth_m, c = cover;
  const S = { concrete: [{ box: [L, h, w], at: [L / 2, h / 2, 0] }], bars: [], loops: [], helix: [], notes: [], dims: `${Math.round(w * 100)}/${Math.round(h * 100)} · L=${L.toFixed(2)} מ'` };
  const ties = (b.rebar || []).filter((r) => r.dia && role(r.desc) === 'tie');
  const tie = ties[0]; const dt = tie ? tie.dia / 1000 : 0.008;
  // longitudinal bars: each group from end to end as its stroke is drawn on the rebar sheet (from_m / to_m, tools/plans/beam_bars.py), with
  // the bent ends. What goes past the end of the beam (into the beam / wall beside it) is drawn paler. Bars that lap lie side by side;
  // a second group over the same length goes to a second layer.
  const done = { top: [], bottom: [] };
  for (const g of b.bars || []) {
    const pos = g.position === 'top' ? 'top' : 'bottom', d = g.dia_mm / 1000, n = g.count, len = (g.length_cm || L * 100) / 100, known = g.from_m != null;
    let s0 = g.from_m, s1 = g.to_m;
    if (!known) { s0 = L / 2 - len / 2; s1 = s0 + len; S.notes.push(`${n}ø${g.dia_mm} L=${g.length_cm}: המקום לאורך הקורה לא נקרא מהגיליון, צויר במרכז (הערכה)`); }
    const lap = (q) => Math.max(0, Math.min(s1, q.s1) - Math.max(s0, q.s0)), over = done[pos].filter((q) => lap(q) > 0.05);
    const k = over.filter((q) => lap(q) > 0.5 * Math.min(s1 - s0, q.s1 - q.s0)).length, beside = over.find((q) => q.k === k);
    done[pos].push({ s0, s1, k, d });
    const y = pos === 'top' ? h - c - dt - d / 2 - k * (d + 0.025) : c + dt + d / 2 + k * (d + 0.025);
    const zMax = w / 2 - c - dt - d / 2, dz = beside ? (d + beside.d) / 2 : 0, up = pos === 'top' ? -1 : 1;
    const lab = `${n}ø${g.dia_mm} L=${g.length_cm} ${pos === 'top' ? 'ב.ע' : 'ב.ת'}`, r = pos === 'top' ? 'top' : 'long';
    if (s0 < -0.05 || s1 > L + 0.05) S.notes.push(`${lab}: ממשיך ${[s0 < -0.05 ? `${(-s0).toFixed(2)} מ'` : '', s1 > L + 0.05 ? `${(s1 - L).toFixed(2)} מ'` : ''].filter(Boolean).join(' ו-')} מעבר לקורה, כמו שמצויר בגיליון`);
    for (let i = 0; i < n; i++) {
      const z = n === 1 ? 0 : (zMax - dz) * (-1 + (2 * i) / (n - 1)), put = (p, q, ghost) => q - p > 0.005 && S.bars.push({ a: [p, y, z], b: [q, y, z], d, role: ghost ? 'anchor' : r, ghost, label: ghost ? `${lab}, המשך אל האלמנט הסמוך` : lab });
      put(Math.max(s0, 0), Math.min(s1, L), false); put(s0, Math.min(s1, 0), true); put(Math.max(s0, L), s1, true);
      (g.hook_cm || []).forEach((v, e) => { if (!v) return; const x = e ? s1 : s0, ghost = x < 0 || x > L; S.bars.push({ a: [x, y, z], b: [x, y + up * v / 100, z], d, role: ghost ? 'anchor' : r, ghost, label: `${lab}, כפוף ${v} ס"מ בקצה` }); });
    }
  }
  if (tie) {
    const xs = range(c, L - c, spOf(tie.desc) || 0.15), zw = w / 2 - c - dt / 2;   // stirrups along the whole beam, inside the end covers
    S.loops.push({ pts: rect([0, c + dt / 2, -zw], [0, h - c - dt / 2, zw]), d: dt, role: 'tie', label: tie.desc, at: xs.map((x) => [x, 0, 0]) });
  }
  const sb = b.section?.sideBars, rows = b.section?.sideRows || 0;
  if (sb && rows) {   // side bars: a pair in every row, spread between the bottom and the top layer
    const d = sb.dia / 1000, z = w / 2 - c - dt - d / 2;
    for (let i = 1; i <= rows; i++) for (const e of [-1, 1]) { const y = c + dt + (h - 2 * c - 2 * dt) * i / (rows + 1); S.bars.push({ a: [c, y, e * z], b: [L - c, y, e * z], d, role: 'ring', label: `ברזל צד 2ø${sb.dia}@${sb.spacing_cm}` }); }
  }
  const faces = new Set((b.bars || []).map((g) => (g.position === 'top' ? 'top' : 'bottom')));
  if (faces.size === 1) S.notes.push(`בגיליון זוהה ברזל ${faces.has('top') ? 'עליון' : 'תחתון'} בלבד לקורה הזו – קורה אמיתית נושאת ברזל למעלה ולמטה; כנראה המוט החסר רציף מקורה סמוכה או שלא שויך בחילוץ. פתוח לבדיקה (open-issues)`);
  S.notes = [...new Set(S.notes)]; S.dir = L > 3 ? [0.32, 0.3, 0.9] : null;
  if (L > 4) S.near = { c: [1.4, h / 2, 0], r: 1.7 };   // the whole beam first; "מקרוב" goes to one end
  return S;
}

function rect(p0, p1) {   // closed rectangle in the y–z plane (x = 0)
  return [[0, p0[1], p0[2]], [0, p1[1], p0[2]], [0, p1[1], p1[2]], [0, p0[1], p1[2]]];
}

export function pileSpec(p, det, lapAbove) {
  const L = p.length_m, R = p.diameter_m / 2, c = det.cover_m.value;
  const n = det.longBars[String(p.diameter_m)] || 7, d = 0.016, ds = det.spiral.dia_mm / 1000;
  const anc = det.anchor_m.value, em = det.starterEmbed_m.value;
  const hook = det.starterHook_m.ids.includes(p.id) ? det.starterHook_m.value : 0;
  const S = { concrete: [{ cyl: [R, L], at: [0, -L / 2, 0] }], bars: [], loops: [], helix: [], notes: [], dims: `ø${Math.round(p.diameter_m * 100)} · L=${L} מ'` };
  const rs = R - c - ds / 2, rb = rs - ds / 2 - d / 2;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    S.bars.push({ a: [rb * Math.cos(a), -L + c, rb * Math.sin(a)], b: [rb * Math.cos(a), anc, rb * Math.sin(a)], d, role: 'long', label: `${n}ø16 – מוטות אורך` });
  }
  const dense = det.denseZone_m.value;
  S.helix.push({ r: rs, y0: -dense, y1: -0.05, pitch: det.spiral.pitchDense_m, d: ds, role: 'tie', label: `ספירלה ø${det.spiral.dia_mm}@${det.spiral.pitchDense_m * 100} – קטע עליון ${dense} מ' ` });
  const st = p.rebar.find((r) => /קוצי חיבור/.test(r.desc));
  if (st) {   // separate starters inside the cage: embedded below the head, the rest rises into the beam / wall
    const m = Math.round(st.count), dk = st.dia / 1000, rk = rb - d / 2 - dk;
    for (let i = 0; i < m; i++) {
      const a = ((i + 0.5) / m) * Math.PI * 2;
      S.bars.push({ a: [rk * Math.cos(a), -em, rk * Math.sin(a)], b: [rk * Math.cos(a), st.length_m - em - hook, rk * Math.sin(a)], d: dk, role: 'start', label: `${st.desc}, ${em} מ' בתוך הכלונס` });
    }
  }
  S.helix.push({ r: rs, y0: -L + c, y1: -dense, pitch: det.spiral.pitch_m, d: ds, role: 'tie', label: `ספירלה ø${det.spiral.dia_mm}@${det.spiral.pitch_m * 100}` });
  const dr = det.ring.dia_mm / 1000, rr = rb - d / 2 - dr / 2;
  const ys = []; for (let y = -det.ring.spacing_m; y > -L + 0.3; y -= det.ring.spacing_m) ys.push([0, y, 0]);
  const circ = []; for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; circ.push([rr * Math.cos(a), 0, rr * Math.sin(a)]); }
  if (ys.length) S.loops.push({ pts: circ, d: dr, role: 'ring', label: det.ring.text, at: ys });
  S.focus = { c: [0, -0.9, 0], r: 1.9 };   // the head: projecting bars, dense spiral, first ring
  return S;
}

export function columnSpec(el, lapD) {
  const [a, b] = el.size_cm.map((v) => v / 100), H = el.height_m, c = 0.025;
  const S = { concrete: [{ box: [a, H, b], at: [0, H / 2, 0] }], bars: [], loops: [], helix: [], notes: [], dims: `${el.size_cm.join('/')} · H=${H.toFixed(2)} מ'` };
  const long = el.rebar.find((r) => r.dia && /אורך/.test(r.desc));
  const st = el.rebar.find((r) => /חישוק/.test(r.desc) && r.dia), lk = el.rebar.find((r) => /סיכ/.test(r.desc) && r.dia);
  const dt = st ? st.dia / 1000 : 0.008;
  if (long) {
    const n = Math.round(long.count), d = long.dia / 1000, up = lapD * d;
    const xm = a / 2 - c - dt - d / 2, zm = b / 2 - c - dt - d / 2;
    const pts = colBars(n, xm, zm), longX = a >= b, per = perLong(n, a, b);
    for (const [x, z] of pts.slice(0, n)) S.bars.push({ a: [x, 0.0, z], b: [x, H + up, z], d, role: 'long', label: `${n}ø${long.dia} + חפייה ${lapD}d = ${Math.round(up * 100)} ס"מ מעל הראש` });
    if (st) {
      const s = spOf(st.desc) || 0.2;
      const ys = range(0.05, H - 0.05, s).map((y) => [0, y, 0]);
      const xi = a / 2 - c - dt / 2, zi = b / 2 - c - dt / 2;
      S.loops.push({ pts: [[-xi, 0, -zi], [xi, 0, -zi], [xi, 0, zi], [-xi, 0, zi]], d: dt, role: 'tie', label: st.desc, at: ys });
      if (lk && per > 2) {
        const sl = spOf(lk.desc) || s; const ysl = range(0.05, H - 0.05, sl);
        for (let i = 1; i < per - 1; i += 2) {
          const t = -1 + (2 * i) / (per - 1);
          if (!pts.length) break;
          for (const y of ysl) {
            const p0 = longX ? [t * xm, y, -zi] : [-xi, y, t * zm], p1 = longX ? [t * xm, y, zi] : [xi, y, t * zm];
            S.bars.push({ a: p0, b: p1, d: lk.dia / 1000, role: 'tie', label: lk.desc });
          }
        }
      }
    }
  }
  return S;
}

// A wall whose bars are drawn one by one on the sheet (cage, tools/plans/wall_cage.py), with what it is cast on: the beam under it whose
// bars run on below it, the wall it continues, the ends of the beams it meets. What no sheet gives is a concrete of its own colour (est).
function cageSpec(el, cover, E0, N0, find) {
  const C = el.cage, y0 = el.bottomRel, P = ([E, N], rel) => [E - E0, rel - y0, -(N - N0)], S = { concrete: [], bars: [], loops: [], helix: [], notes: [], cage: true };
  const flat = (r) => r.map(([E, N]) => [E - E0, -(N - N0)]), solid = (ring, a, b, o) => S.concrete.push({ shape: flat(ring), holes: [], y0: a - y0, y1: b - y0, ...o });
  const put = (K, name) => {
    const d = K.est.dia_mm / 1000, lab = (t) => `${name}: ${t} (ø${K.est.dia_mm} – הערכה, הקוטר לא כתוב)`;
    K.tiers.forEach((t, i) => {
      const top = t.topRel - (i === K.tiers.length - 1 ? cover : 0), lo = i ? 0 : 0.05, rows = (k, o) => { const r = []; for (let y = t.bottomRel + lo + o; y < t.topRel - 0.04; y += k / 100) r.push(y); return r; };
      for (const p of t.verticals) S.bars.push({ a: P(p, t.bottomRel), b: P(p, top), d, role: 'mesh', label: lab(`מוט אנכי, כל ${K.pitchDrawn_cm} ס"מ כמו שמצויר ב-K-32`) });
      for (const y of rows(K.est.pitchV_cm, 0)) for (const [a, b] of t.horizontals) S.bars.push({ a: P(a, y), b: P(b, y), d, role: 'long', label: lab(`מוט אופקי, כל ${K.est.pitchV_cm} ס"מ (הערכה)`) });
      for (const y of rows(K.est.clampV_cm, 0.15)) for (const [a, b] of t.clamps) S.bars.push({ a: P(a, y + d), b: P(b, y + d), d, role: 'tie', label: 'קלמרה שקושרת את הרשת הנוספת לקיר (K-32)' });
    });
  };
  put(C, el.id === 'RW21' ? 'קיר 60' : 'קיר 30');
  S.notes.push(C.est.why);
  const X = el.context;
  if (!X || !find) return S;
  const [wy0, wy1] = [C.tiers[0].bottomRel, C.tiers.at(-1).topRel];
  for (const r of el.rings) solid(r, wy0, wy1);
  for (const id of X.walls) { const w = find('wall', id); if (!w) continue; for (const r of w.rings) solid(r, w.bottomRel, w.topRel, { ctx: true }); if (w.cage) put(w.cage, 'קיר 30 (ממשיך)'); }
  // a beam in the wall's frame, only the piece [s0, s1] along it
  const beam = (e, s0, s1) => {
    const [A, B] = e.axis, L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], at = ([x, y, z]) => [A[0] - E0 + u[0] * x + u[1] * z, e.bottomRel - y0 + y, -(A[1] - N0) - u[1] * x + u[0] * z];
    const ring = (a, b) => [[a, -1], [b, -1], [b, 1], [a, 1]].map(([s, q]) => [A[0] + u[0] * s - u[1] * q * e.width_m / 2, A[1] + u[1] * s + u[0] * q * e.width_m / 2]);
    const q = beamSpec(e, cover), name = `קורה ${e.id}: `; solid(ring(Math.max(0, s0), Math.min(L, s1)), e.bottomRel, e.topRel, { ctx: true });
    for (const b of q.bars) { const x0 = Math.max(Math.min(b.a[0], b.b[0]), s0), x1 = Math.min(Math.max(b.a[0], b.b[0]), s1); if (x1 < x0) continue; S.bars.push({ ...b, ghost: false, role: b.role === 'anchor' ? (b.a[1] > e.depth_m / 2 ? 'top' : 'long') : b.role, a: at([x0, b.a[1], b.a[2]]), b: at([x1, b.b[1], b.b[2]]), label: name + b.label }); }
    for (const l of q.loops) for (const p of l.at) if (p[0] >= s0 && p[0] <= s1) S.loops.push({ ...l, label: name + l.label, pts: l.pts.map((v) => at([v[0] + p[0], v[1], v[2]])), at: [[0, 0, 0]] });
    return { ring, at };
  };
  const m = find('beam', X.along), g = X.gap, rb = X.roofBars, reach = Math.max(rb.to_m, ...m.bars.filter((b) => b.from_m < 0).map((b) => b.to_m)) + 0.9, B = beam(m, g.from_m, reach);
  for (const id of X.ends) { const e = find('beam', id); if (e) beam(e, e.length_m - 1.2, e.length_m + 0.3); }
  for (const id of X.supports) { const w = find('wall', id); if (w) for (const r of w.rings) solid(r, w.topRel - 1, w.topRel, { ctx: true }); }
  solid(B.ring(g.from_m, g.to_m), g.fromRel, g.toRel, { est: true });
  // the bars along the top of the wall (K-42), one by one over the 30 wall, bent down at the free end
  const d = rb.dia_mm / 1000, w = m.width_m / 2 - cover - d / 2, yT = wy1 - m.bottomRel - cover - d / 2, lab = `${rb.count}ø${rb.dia_mm} L=${rb.length_cm} ב.ע (K-42), בראש הקיר`;
  for (let i = 0; i < rb.count; i++) { const z = w * (-1 + (2 * i) / (rb.count - 1)); S.bars.push({ a: B.at([rb.from_m, yT, z]), b: B.at([rb.to_m, yT, z]), d, role: 'top', label: lab }); rb.hook_cm.forEach((v, e) => v && S.bars.push({ a: B.at([e ? rb.to_m : rb.from_m, yT, z]), b: B.at([e ? rb.to_m : rb.from_m, yT - v / 100, z]), d, role: 'top', label: lab })); }
  S.notes.unshift(g.text); S.dims = `קיר ${Math.round(el.thickness_m * 100)} · L=${el.length_m.toFixed(2)} · מ-+${wy0.toFixed(2)} עד +${wy1.toFixed(2)}`;
  S.near = { c: P([(el.axis[0][0] + el.axis[1][0]) / 2, (el.axis[0][1] + el.axis[1][1]) / 2], (wy0 + wy1) / 2 - 0.3), r: 2.5 };
  const a = el.axis[0], b = el.axis[1], t = Math.hypot(b[0] - a[0], b[1] - a[1]); S.dir = [-(b[1] - a[1]) / t * 0.8 - (b[0] - a[0]) / t * 0.15, 0.3, -(b[0] - a[0]) / t * 0.8 + (b[1] - a[1]) / t * 0.15];
  return S;
}

// concrete of a spec entry -> geometry in the spec's frame
export function concreteGeo(THREE, c) {
  if (c.box) return new THREE.BoxGeometry(...c.box);
  if (c.cyl) return new THREE.CylinderGeometry(c.cyl[0], c.cyl[0], c.cyl[1], 48, 1, true);
  const sh = new THREE.Shape(c.shape.map(([x, z]) => new THREE.Vector2(x, -z)));
  for (const h of c.holes || []) sh.holes.push(new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, -z))));
  const g = new THREE.ExtrudeGeometry(sh, { depth: c.y1 - c.y0, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, c.y0, 0); return g;
}

export function wallSpec(el, lapD, E0, N0, find) {
  if (el.cage) { const S = cageSpec(el, 0.025, E0, N0, find); if (!S.concrete.length) { S.concrete = el.rings.map((r) => ({ shape: r.map(([E, N]) => [E - E0, -(N - N0)]), holes: [], y0: 0, y1: el.height_m })); S.dims = `עובי ${Math.round(el.thickness_m * 100)} · L≈${el.length_m.toFixed(2)} · H=${el.height_m.toFixed(2)} מ'`; } return S; }
  // true plan shape: every wall leg is reinforced along both of its faces (bars follow each footprint edge, inside the cover)
  const P = (r) => r.map(([E, N]) => [E - E0, -(N - N0)]);
  const rings = el.rings.map(P), holes = (el.holesBy || el.rings.map(() => [])).map((hs) => hs.map(P)), t = el.thickness_m, H = el.height_m, c = 0.025;
  const S = { concrete: rings.map((r, i) => ({ shape: r, holes: holes[i] || [], y0: 0, y1: H })), bars: [], loops: [], helix: [], notes: [], dims: `עובי ${Math.round(t * 100)} · L≈${el.length_m.toFixed(2)} · H=${H.toFixed(2)} מ'` };
  const edges = [];
  const loopsAll = rings.map((r) => [r, 1]).concat(holes.flat().map((h) => [h, -1]));   // holes: the material is outside the ring
  for (const [r, side] of loopsAll) {
    let A2 = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; A2 += p[0] * q[1] - q[0] * p[1]; }
    const sg = (A2 > 0 ? 1 : -1) * side;
    for (let i = 0; i < r.length; i++) {
      const p = r[i], q = r[(i + 1) % r.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (L < 0.35) continue;
      const u = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], n = [-u[1] * sg, u[0] * sg];   // inward normal
      edges.push({ p, u, n, L });
    }
  }
  const at = (e, s, off, y) => [e.p[0] + e.u[0] * s + e.n[0] * off, y, e.p[1] + e.u[1] * s + e.n[1] * off];
  const mesh = el.rebar.find((r) => r.mesh);
  if (mesh) {
    const [, dmm, s1, s2] = mesh.mesh, d = dmm / 1000;
    for (const e of edges) {
      for (const s of range(0.05, e.L - 0.05, s1 / 100)) S.bars.push({ a: at(e, s, c + d / 2, 0), b: at(e, s, c + d / 2, H + lapD * d), d, role: 'mesh', label: mesh.desc });
      for (const y of range(0.05, H - 0.05, s2 / 100)) S.bars.push({ a: at(e, 0.03, c + 1.5 * d, y), b: at(e, e.L - 0.03, c + 1.5 * d, y), d, role: 'mesh', label: mesh.desc });
    }
  }
  for (const z of el.zones || []) {
    if (!edges.length) break;
    const d = z.dia / 1000, st = z.stirrup, dt = st ? st.dia / 1000 : 0.008;
    const zp = z.snapITM || z.itm; const [px, pz] = zp ? [zp[0] - E0, -(zp[1] - N0)] : rings[0][0];
    // nearest long edge to the callout point = the face the zone sits on
    let best = null;
    for (const e of edges) {
      const s = Math.min(Math.max((px - e.p[0]) * e.u[0] + (pz - e.p[1]) * e.u[1], 0), e.L);
      const dd = Math.hypot(e.p[0] + e.u[0] * s - px, e.p[1] + e.u[1] * s - pz) + (e.L < 0.5 ? 0.3 : 0);
      if (!best || dd < best.dd) best = { e, s, dd };
    }
    const e = best.e, zl = Math.min(z.inner_cm ? (z.inner_cm[0] + 5) / 100 : Math.max(0.3, z.count * 0.05), e.L);
    const s0 = Math.min(Math.max(best.s - zl / 2, 0), e.L - zl), s1 = s0 + zl;
    const per = Math.ceil(z.count / 2), off0 = c + dt + d / 2, off1 = t - c - dt - d / 2;
    let k = 0;
    for (let i = 0; i < per; i++) for (const off of [off0, off1]) {
      if (k++ >= z.count) break;
      const s = per === 1 ? (s0 + s1) / 2 : s0 + c + dt + d / 2 + (i * (zl - 2 * (c + dt + d / 2))) / (per - 1);
      S.bars.push({ a: at(e, s, off, 0), b: at(e, s, off, H + lapD * d), d, role: 'long', label: `ריכוז ${z.count}ø${z.dia}${z.section ? ' – חתך ' + z.section : ' (רוחב הריכוז משוער)'}` });
    }
    if (st) {
      const ys = range(0.05, H - 0.05, st.spacing_cm / 100).map((y) => [0, y, 0]);
      const q = (s, off) => at(e, s, off, 0);
      S.loops.push({ pts: [q(s0 + c, c + dt / 2), q(s1 - c, c + dt / 2), q(s1 - c, t - c - dt / 2), q(s0 + c, t - c - dt / 2)], d: dt, role: 'tie', label: `חישוק ø${st.dia}@${st.spacing_cm} L=${st.L_cm} (${z.section})`, at: ys });
    }
  }
  return S;
}

export function slabSpec(el, cover, E0, N0) {
  const P = (r) => r.map(([E, N]) => [E - E0, -(N - N0)]);
  const ring = P(el.ring), holes = (el.holes || []).map(P), t = el.thickness_m;
  const S = { concrete: [{ shape: ring, holes, y0: 0, y1: t }], bars: [], loops: [], helix: [], notes: [], dims: `עובי ${Math.round(t * 100)} · ${el.area_m2.toFixed(1)} מ"ר` };
  const polys = [ring, ...holes];
  const cut = (fixed, axis) => {   // scanline: intervals inside the slab (even-odd over ring + holes)
    const xs = [];
    for (const poly of polys) for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      const a = axis === 'x' ? p[1] : p[0], b = axis === 'x' ? q[1] : q[0];
      if ((a <= fixed && b > fixed) || (b <= fixed && a > fixed)) {
        const u = (fixed - a) / (b - a);
        xs.push(axis === 'x' ? p[0] + u * (q[0] - p[0]) : p[1] + u * (q[1] - p[1]));
      }
    }
    xs.sort((m, n) => m - n); const o = [];
    for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > 0.12) o.push([xs[i] + cover, xs[i + 1] - cover]);
    return o;
  };
  const bx = ring.map((p) => p[0]), bz = ring.map((p) => p[1]);
  const [x0, x1, z0, z1] = [Math.min(...bx), Math.max(...bx), Math.min(...bz), Math.max(...bz)];
  for (const m of el.rebar.filter((r) => r.mesh)) {
    const [, dmm, s1, s2] = m.mesh, d = dmm / 1000, top = m.pos === 'top';
    const yA = top ? t - cover - d / 2 : cover + d / 2, yB = top ? yA - d : yA + d;
    for (const z of range(z0 + 0.05, z1 - 0.05, s1 / 100)) for (const [a, b] of cut(z, 'x')) S.bars.push({ a: [a, yA, z], b: [b, yA, z], d, role: top ? 'top' : 'mesh', label: m.desc });
    for (const x of range(x0 + 0.05, x1 - 0.05, s2 / 100)) for (const [a, b] of cut(x, 'z')) S.bars.push({ a: [x, yB, a], b: [x, yB, b], d, role: top ? 'top' : 'mesh', label: m.desc });
  }
  return S;
}

/* ------------------------------------------------------------------ steel meshes of a spec (shared by plans.html and js/tools/inside.js) */
// mat(role) / ghostMat(role) -> material. ghosts = the parts that continue into the neighbouring element (hidden until asked for)
export function buildSteel(THREE, spec, mat, ghostMat) {
  const root = new THREE.Group(), ghosts = new THREE.Group(), pick = []; root.add(ghosts);
  // straight bars → one instanced cylinder per (role, diameter)
  const groups = {};
  for (const b of spec.bars) (groups[(b.ghost ? 'g' : '') + b.role + '|' + b.d] ||= []).push(b);
  const up = new THREE.Vector3(0, 1, 0), tmp = new THREE.Object3D();
  for (const [k, list] of Object.entries(groups)) {
    const d = list[0].d; const geo = new THREE.CylinderGeometry(d / 2, d / 2, 1, 8, 1);
    const gh = !!list[0].ghost;
    const im = new THREE.InstancedMesh(geo, gh ? ghostMat(list[0].role) : mat(list[0].role), list.length);
    list.forEach((b, i) => {
      const A = new THREE.Vector3(...b.a), B = new THREE.Vector3(...b.b), v = B.clone().sub(A), len = v.length();
      tmp.position.copy(A).addScaledVector(v, 0.5); tmp.quaternion.setFromUnitVectors(up, v.normalize()); tmp.scale.set(1, len, 1); tmp.updateMatrix();
      im.setMatrixAt(i, tmp.matrix);
    });
    im.userData.labels = list.map((b) => b.label); (gh ? ghosts : root).add(im); pick.push(im);
  }
  // closed loops (stirrups, rings) → one tube, instanced at every position
  for (const L of spec.loops) {
    const curve = new THREE.CatmullRomCurve3(roundCorners(THREE, L.pts, Math.max(L.d * 2, 0.012)), true, 'centripetal', 0);
    const geo = new THREE.TubeGeometry(curve, Math.max(24, L.pts.length * 8), L.d / 2, 6, true);
    const im = new THREE.InstancedMesh(geo, mat(L.role), L.at.length);
    L.at.forEach((p, i) => { tmp.position.set(...p); tmp.quaternion.identity(); tmp.scale.set(1, 1, 1); tmp.updateMatrix(); im.setMatrixAt(i, tmp.matrix); });
    im.userData.labels = L.at.map(() => L.label); root.add(im); pick.push(im);
  }
  for (const h of spec.helix) {
    const turns = (h.y1 - h.y0) / h.pitch, n = Math.max(16, Math.round(turns * 20)), pts = [];
    for (let i = 0; i <= n; i++) { const u = i / n, a = u * turns * Math.PI * 2; pts.push(new THREE.Vector3(h.r * Math.cos(a), h.y0 + u * (h.y1 - h.y0), h.r * Math.sin(a))); }
    const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, h.d / 2, 5, false), mat(h.role));
    m.userData.labels = [h.label]; root.add(m); pick.push(m);
  }
  return { root, ghosts, pick };
}

/* ------------------------------------------------------------------ viewer */
let active = null;
export function disposeActive() { if (active) { active.dispose(); active = null; } }

export async function mount(box, spec) {
  disposeActive();
  box.innerHTML = '<div class="r3d-load">טוען תלת-ממד…</div>';
  const THREE = await lib();
  if (!box.isConnected) return;
  box.innerHTML = '';
  const W = () => box.clientWidth || 320, Hh = () => box.clientHeight || 300;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(W(), Hh());
  box.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x667788, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(3, 6, 4); scene.add(sun);
  const cam = new THREE.PerspectiveCamera(40, W() / Hh(), 0.01, 500);
  const ctl = new OC(cam, renderer.domElement); ctl.enableDamping = true;
  const root = new THREE.Group(); scene.add(root);

  // concrete
  const cMat = new THREE.MeshStandardMaterial({ color: css('--concrete'), transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, roughness: 0.95 });
  const eMat = new THREE.LineBasicMaterial({ color: css('--concrete-edge'), transparent: true, opacity: 0.8 });
  const qMat = new THREE.MeshBasicMaterial({ color: css('--bad'), transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide }), qeMat = new THREE.LineBasicMaterial({ color: css('--bad') });   // concrete that no sheet gives
  const conc = new THREE.Group(); root.add(conc);
  for (const c of spec.concrete) {
    const g = concreteGeo(THREE, c);
    const m = new THREE.Mesh(g, c.est ? qMat : cMat); if (c.at) m.position.set(...c.at); conc.add(m);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(g, 25), c.est ? qeMat : eMat); e.position.copy(m.position); conc.add(e);
  }

  const mats = {};
  const mat = (r) => mats[r] || (mats[r] = new THREE.MeshStandardMaterial({ color: css(ROLE_CSS[r] || '--steel-long'), roughness: 0.45, metalness: 0.35 }));
  const ghostMat = (r) => mats['g' + r] || (mats['g' + r] = new THREE.MeshStandardMaterial({ color: css(ROLE_CSS[r] || '--steel-long'), transparent: true, opacity: 0.28, depthWrite: false, roughness: 0.6 }));
  const { root: steel, ghosts, pick } = buildSteel(THREE, spec, mat, ghostMat); root.add(steel);

  // frame the camera
  const bb = new THREE.Box3().setFromObject(root); const ctr = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3());
  const R = Math.max(sz.length() / 2, 0.3);
  ctl.target.copy(ctr);
  // the whole element in the frame, whatever the shape of the window; near = one end close up
  const home = (near) => {
    const f = spec.focus && !near ? spec.focus : near && spec.near, c0 = f ? new THREE.Vector3(...f.c) : ctr, dir = new THREE.Vector3(...(spec.dir || [0.55, 0.42, 0.72])).normalize(), t = Math.tan((cam.fov * Math.PI) / 360);
    let dist = f ? f.r / Math.sin((cam.fov * Math.PI) / 360) * 1.05 : 0;
    if (!f) {
      const rt = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize(), up = new THREE.Vector3().crossVectors(dir, rt);
      for (let i = 0; i < 8; i++) { const v = new THREE.Vector3(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).sub(ctr); dist = Math.max(dist, v.dot(dir) + 1.12 * Math.max(Math.abs(v.dot(up)) / t, Math.abs(v.dot(rt)) / (t * cam.aspect))); }
    }
    ctl.target.copy(c0); cam.position.copy(c0).addScaledVector(dir, dist); cam.near = Math.min(dist, R) / 200; cam.far = (dist + R) * 20; cam.updateProjectionMatrix(); ctl.update(); };
  home();

  // UI overlay
  const ui = document.createElement('div'); ui.className = 'r3d-ui';
  ui.innerHTML = `<span class="r3d-dims">${spec.dims || ''}</span><span class="r3d-btns">` +
    `<button type="button" data-a="conc" aria-pressed="true">בטון</button>${spec.bars.some((b) => b.ghost) ? '<button type="button" data-a="anch" aria-pressed="true">המשך בשכן</button>' : ''}<button type="button" data-a="home">מבט התחלתי</button>${spec.near ? '<button type="button" data-a="near">מקרוב</button>' : spec.focus ? '<button type="button" data-a="near">כל האלמנט</button>' : ''}<button type="button" data-a="full">הגדלה</button></span>` +
    `<span class="r3d-tip" hidden></span>`;
  box.appendChild(ui);
  const tip = ui.querySelector('.r3d-tip');
  ui.addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    if (a === 'conc') { conc.visible = !conc.visible; e.target.setAttribute('aria-pressed', String(conc.visible)); }
    if (a === 'anch') { ghosts.visible = !ghosts.visible; e.target.setAttribute('aria-pressed', String(ghosts.visible)); }
    if (a === 'home') home();
    if (a === 'near') home(true);
    if (a === 'full') { box.classList.toggle('full'); e.target.textContent = box.classList.contains('full') ? 'הקטנה' : 'הגדלה'; resize(); home(); }
  });
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
  let down = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
    const r = renderer.domElement.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, cam); ray.params.Line = { threshold: 0.01 };
    const hit = ray.intersectObjects(pick.filter((o) => o.parent.visible), false)[0];
    if (hit) { const lb = hit.object.userData.labels; tip.textContent = lb[hit.instanceId ?? 0] || lb[0]; tip.hidden = false; } else tip.hidden = true;
  });
  const resize = () => { renderer.setSize(W(), Hh()); cam.aspect = W() / Hh(); cam.updateProjectionMatrix(); };
  const ro = new ResizeObserver(resize); ro.observe(box);
  let raf = 0; const loop = () => { raf = requestAnimationFrame(loop); ctl.update(); renderer.render(scene, cam); }; loop();
  active = {
    dispose() {
      cancelAnimationFrame(raf); ro.disconnect(); ctl.dispose();
      scene.traverse((o) => { o.geometry?.dispose?.(); });
      Object.values(mats).forEach((m) => m.dispose()); for (const m of [cMat, eMat, qMat, qeMat]) m.dispose();
      renderer.dispose(); renderer.forceContextLoss?.();
    },
  };
  window.__r3d = { bars: spec.bars.length, loops: spec.loops.reduce((s, l) => s + l.at.length, 0), helix: spec.helix.length };
}

function roundCorners(THREE, pts, r) {   // polygon → points with small rounded bends (rebar bend radius look)
  if (pts.length > 8) return pts.map((p) => new THREE.Vector3(...p));
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const P = new THREE.Vector3(...pts[i]), A = new THREE.Vector3(...pts[(i - 1 + pts.length) % pts.length]), B = new THREE.Vector3(...pts[(i + 1) % pts.length]);
    const u = A.clone().sub(P), v = B.clone().sub(P); const k = Math.min(r, u.length() / 3, v.length() / 3);
    out.push(P.clone().add(u.normalize().multiplyScalar(k)), P.clone(), P.clone().add(v.normalize().multiplyScalar(k)));
  }
  return out;
}

