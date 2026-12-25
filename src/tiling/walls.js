// Large porcelain slabs on the walls of a bathroom (pure – no THREE, no DOM): the walls of a room in, the slabs out.
// Walls that go on in one plane are one run; a run is covered by slabs from floor to ceiling, one beside the other, with as many whole ones
// as possible and no narrow piece. Sizes: data/finishes/wall-tiling.json. Run: { a, d, n, len, holes, rects, slabs: [{ u0, u1, whole }] }.
const dot = (a, b) => a[0] * b[0] + a[1] * b[1], sub = (a, b) => [a[0] - b[0], a[1] - b[1]], dist = (a, b) => Math.hypot(...sub(a, b));

export function wallRuns(walls, z0, z1, T) {
  const left = walls.filter(w => w.z1 > z0 && w.z0 < z1 && dist(w.a, w.b) > 1e-3).map(w => { const L = dist(w.a, w.b); return { w, L, d: sub(w.b, w.a).map(v => v / L) }; }), runs = [];
  const NEAR = 0.06, PLANE = 0.03;   // the same corner / the same plane, as the plan was drawn
  const goesOn = (p, q) => dist(p.w.b, q.w.a) < NEAR && dot(p.w.normal, q.w.normal) > 0.999 && Math.abs(dot(sub(q.w.a, p.w.b), p.w.normal)) < PLANE;
  while (left.length) {
    const chain = [left.shift()];
    for (let more = true; more;) { more = false; for (let i = 0; i < left.length; i++) if (goesOn(chain.at(-1), left[i])) { chain.push(...left.splice(i, 1)); more = true; break; } else if (goesOn(left[i], chain[0])) { chain.unshift(...left.splice(i, 1)); more = true; break; } }
    const main = chain.reduce((a, b) => (b.L > a.L ? b : a)), d = main.d, a = chain[0].w.a, at = (p) => dot(sub(p, a), d);
    const n = main.w.normal, off = dot(sub(main.w.a, a), n), run = { d, n, a: [a[0] + n[0] * off, a[1] + n[1] * off], u0: 0, u1: at(chain.at(-1).w.b), holes: [], owners: chain.map(c => c.w.owner) };
    for (const c of chain) {
      const s = at(c.w.a), e = at(c.w.b); if (c.w.z0 > z0 + 0.01) run.holes.push({ u0: s, u1: e, z0, z1: c.w.z0 });
      for (const o of c.w.openings || []) if (o.z1 > z0 && o.z0 < z1) run.holes.push({ u0: s + o.s0, u1: s + o.s1, z0: Math.max(z0, o.z0), z1: Math.min(z1, o.z1) });
    }
    runs.push(run);
  }
  // the finish of the next wall: takes from the length in an inner corner, adds to it round an outer one
  const ends = runs.map(r => [[r.a[0], r.a[1]], [r.a[0] + r.d[0] * r.u1, r.a[1] + r.d[1] * r.u1]]);
  runs.forEach((r, i) => { for (const [k, s] of [[0, 1], [1, -1]]) {
    const q = runs.find((x, j) => j !== i && Math.abs(dot(x.n, r.d)) > 0.7 && dist(ends[j][1 - k], ends[i][k]) < 2 * NEAR); if (!q) continue;
    const g = T.build_m * Math.sign(dot(q.n, r.d) * s); if (k) r.u1 -= g; else r.u0 += g;
  } });
  return runs.filter(r => r.u1 - r.u0 > 0.01).map(r => ({ ...r, slabs: slabsOf(r, T) }));
}

export function slabsOf(r, T) {
  const w = T.slab.w_m, j = T.joint_m, m = w + j, L = r.u1 - r.u0; if (L <= w + 1e-6) return [{ u0: r.u0, u1: r.u1, whole: L > w - 1e-3 }];
  const from = (s) => { const out = []; for (let u = s - Math.ceil((s - r.u0) / m) * m; u < r.u1 - 1e-6; u += m) { const a = Math.max(u, r.u0), b = Math.min(u + w, r.u1); if (b - a > 1e-3) out.push({ u0: a, u1: b, whole: b - a > w - 1e-3 }); } return out; };
  const cost = (S) => S.reduce((c, p) => c + 1 - (p.whole ? 1.2 : 0) + (p.u1 - p.u0 < T.minCut_m ? 3 : 0), 0)
    + S.slice(1).filter(p => r.holes.some(h => p.u0 > h.u0 + 0.02 && p.u0 < h.u1 - 0.02)).length * 0.1;
  const mid = (r.u0 + r.u1) / 2; return [r.u0, r.u1 - w, mid + j / 2, mid - w / 2].map(from).reduce((a, b) => (cost(b) < cost(a) - 1e-9 ? b : a));
}

export function countSlabs(runs, height, T) {
  const all = runs.flatMap(r => r.slabs), holes = runs.flatMap(r => r.holes.map(h => (h.u1 - h.u0) * (h.z1 - h.z0))).reduce((a, b) => a + b, 0);
  // pieces of one cut slab: two narrow pieces may come from the same slab
  const cuts = all.filter(p => !p.whole).map(p => p.u1 - p.u0).sort((a, b) => b - a), bins = [];
  for (const c of cuts) { const k = bins.findIndex(b => b + c + T.joint_m <= T.slab.w_m); if (k < 0) bins.push(c); else bins[k] += c + T.joint_m; }
  return { whole: all.length - cuts.length, cut: cuts.length, order: all.length - cuts.length + bins.length, narrow: Math.min(...all.map(p => p.u1 - p.u0)), area: runs.reduce((s, r) => s + (r.u1 - r.u0) * height, 0) - holes };
}

// the tiles of a run as they are laid: columns from slabsOf, rows from the floor up. The last row is cut at the ceiling; when less than a third of a
// tile would be left there, the rows start lower so that the first and the last are equal. A tile is cut round doors and windows:
// { x, z: its lower-left corner, u0, u1, z0, z1, rects: [[u0, u1, z0, z1]] what is left of it, bw, bh, full }
export function wallPieces(r, z0, z1, T) {
  const w = T.slab.w_m, hh = T.slab.h_m, j = T.joint_m, H = z1 - z0, out = []; let from = z0;
  if (hh < H) { const rest = H % (hh + j); if (rest > j && rest - j < hh / 3) from = z0 - (hh - (rest + hh - j) / 2); }
  for (const s of r.slabs) for (let row = 0, z = from; z < z1 - 1e-4; row++, z = from + row * (hh + j)) {
    const a = s.u0, b = s.u1, c = Math.max(z, z0), d = Math.min(z + hh, z1); if (d - c < 1e-3) continue;
    const H0 = r.holes.filter(h => h.u0 < b && h.u1 > a && h.z0 < d && h.z1 > c), cl = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    const U = [...new Set([a, b, ...H0.flatMap(h => [cl(h.u0, a, b), cl(h.u1, a, b)])])].sort((x, y) => x - y), Z = [...new Set([c, d, ...H0.flatMap(h => [cl(h.z0, c, d), cl(h.z1, c, d)])])].sort((x, y) => x - y), R = [];
    for (let i = 1; i < U.length; i++) for (let k = 1; k < Z.length; k++) { const u = (U[i] + U[i - 1]) / 2, v = (Z[k] + Z[k - 1]) / 2; if (!H0.some(h => u > h.u0 && u < h.u1 && v > h.z0 && v < h.z1)) R.push([U[i - 1], U[i], Z[k - 1], Z[k]]); }
    if (!R.length) continue; const m = (k, f) => f(...R.map(q => q[k])), bw = m(1, Math.max) - m(0, Math.min), bh = m(3, Math.max) - m(2, Math.min);
    out.push({ x: s.whole || s !== r.slabs[0] ? a : a - (w - (b - a)), z, u0: a, u1: b, z0: c, z1: d, rects: R, bw, bh, full: R.length === 1 && bw > w - 1e-3 && bh > hh - 1e-3 });
  }
  return out;
}
