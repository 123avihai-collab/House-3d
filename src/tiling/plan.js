// The tile design of the house (pure – no THREE, no DOM): which tile lies in which space, its layout and its quantities.
// Used by the 3D (src/tiling/design.js), the tile plans (js/ui/tilePlans.js), the pre-calculated layouts (tools/finishes/lay_tiles.mjs) and the tests.
// Data: data/finishes/tiling/ – design.json (the spaces and their tile), catalog.json (materials, sizes, patterns, consumption), layout.json (the best
// start of every layout, calculated once), surfaces.json + exterior.json + unit-rooms.json (the floors), data/finishes/wall-tiling.json (wall slabs),
// data/structure/stairs.json. What Avihai changes = patch: { sets: { id: {...} }, shift: { zone or grid: [du, dv] } }, over design.json. No dimension is written here.
import { layoutZone, optimize, quantities, frameOf, area, stockOf } from './layout.js';
import { wallRuns, countSlabs, wallPieces } from './walls.js';

const FLOOR_KEYS = ['size', 'finish', 'pattern', 'direction', 'joint_mm', 'grout', 'goal', 'spare_pct'];
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const inRing = (R, [x, y]) => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) if ((R[i][1] > y) !== (R[j][1] > y) && x < (R[j][0] - R[i][0]) * (y - R[i][1]) / (R[j][1] - R[i][1]) + R[i][0]) c = !c; return c; };

export class TilePlan {
  constructor(data) {
    this.data = data; const C0 = data.tilingCatalog; this.design = data.tilingDesign; this.auto = data.tilingLayout?.auto || {};
    // a real product (catalog.products, a supplier's SKU) adds its own size and its own look under its id
    this.products = C0.products || []; const P = this.products;
    this.C = { ...C0, sizes: [...P.map(p => ({ id: p.id, label: `${Math.round(p.w_m * 100)}×${Math.round(p.l_m * 100)}`, w_m: p.w_m, l_m: p.l_m, thick_m: p.thick_m, perBox: p.perBox, product: p.id, status: 'product' })), ...C0.sizes],
      finishes: [...P.map(p => ({ id: p.id, label: `${p.series} ${p.color_name}`, product: p.id, ...p.look })), ...C0.finishes] };
    const by = (L) => Object.fromEntries(L.map(x => [x.id, x]));
    this.sizeBy = by(this.C.sizes); this.finBy = by(this.C.finishes); this.patBy = by(this.C.patterns); this.dirBy = by(this.C.directions); this.wallSizeBy = by(this.C.wallSizes);
    // zones: the room floors, the exterior paving (a sloped finish surface) and the rooms of the housing units (cut out of the basement floor)
    const ex = new Set(this.C.excludeRoomTypes || []), units = data.tilingUnitRooms?.rooms || [], parents = new Set(units.map(u => u.parent)), names = data.layers?.tileNames || {};
    const rooms = [...data.tiling.rooms, ...(data.tilingExterior?.rooms || [])].filter(r => r.layers?.length && r.area > 0.05 && r.parts?.length && !ex.has(r.roomType));
    this.zones = [];
    for (const r of rooms) {
      const mine = parents.has(r.room) ? units.filter(u => u.parent === r.room) : [null], tileLayer = r.layers.find(l => l.id === 'floorTile' || l.id === 'extTile');
      for (const u of mine) this.zones.push({ key: u?.room || r.room, r: u ? { ...r, room: u.room, parts: u.parts, area: u.area, skirting_m: u.skirting_m, roomType: u.kind === 'bath' ? 'wet' : 'dry' } : r, floor: r.floor, tileLayer, unitRoom: u,
        name: u?.name || (r.outdoor ? r.roomName : names[r.room] || r.zoneName || r.roomName) || 'ללא שם',
        // the zone with its doorway strips as one polygon (door-strips.json zones): a tile across the threshold is one tile
        parts: (u ? u.parts : data.tilingDoorStrips?.zones?.[r.room] || r.parts).map(p => [p.ringITM, ...(p.holesITM || [])]),
        zTop: r.zAt ? (E, N) => r.zAt(E, N) + tileLayer.dz1 : () => tileLayer.z1 });
    }
    this.zoneBy = Object.fromEntries(this.zones.map(z => [z.key, z])); this.parents = parents;
    // followers: the floor on an owner-change element (the OC-13 walkway): the tile, joint and grid of the zone it opens from
    this.followers = (data.tiling.proposalRooms || []).filter(r => r.follow && r.parts?.length && r.layers?.length).map(r => {
      const tileLayer = r.layers.find(l => l.id === 'floorTile' || l.id === 'extTile');
      return { key: r.room, r, floor: r.floor, follow: r.follow, name: r.zoneName || r.roomName, parts: r.parts.map(p => [p.ringITM, ...(p.holesITM || [])]), tileLayer, zTop: () => tileLayer.z1 };
    });
    this.sets = this.design.sets; this.setBy = by(this.sets); this.setOf = Object.fromEntries(this.sets.flatMap(s => s.zones.map(z => [z, s])));
    this.patch = { sets: {}, shift: {} }; this.cache = new Map();
  }

  // ---- the choices
  // the set whose tile this one takes (the corridors and the stairs take the tile of the central space)
  root(id) { let s = this.setBy[id]; while (s.follow) s = this.setBy[s.follow]; return s; }
  choiceOf(id) {
    const own = this.setBy[id], s = this.root(id), mine = own === s ? {} : pick(this.patch.sets[own.id], ['pattern', 'direction', 'goal']);
    return { ...this.C.defaults, ...(s.outdoor ? this.C.outdoorDefaults : {}), ...s.choice, ...pick(this.patch.sets[s.id], FLOOR_KEYS), ...mine };
  }
  wallOf(id) { const s = this.setBy[id]; return s.walls ? { joint_mm: 2, grout: '', ...s.wall, ...(this.patch.sets[id]?.wall || {}) } : null; }
  get choice() { return this._choice ||= Object.fromEntries(this.zones.filter(z => this.setOf[z.key]).map(z => [z.key, this.choiceOf(this.setOf[z.key].id)])); }
  // a change of one space. The size and the pattern stay possible together (a herringbone needs a long tile); a change of the tile starts the layout anew
  set(id, p) {
    const target = Object.keys(p).some(k => !['pattern', 'direction', 'goal'].includes(k)) ? this.root(id).id : id, S = this.patch.sets, now = this.choiceOf(id), q = { ...p };
    if (q.finish && this.finBy[q.finish]?.grout && !q.grout) q.grout = this.finBy[q.finish].grout;
    const next = { ...now, ...q }; if (!this.fits(next.pattern, next.size)) { if (q.pattern) q.size = this.C.sizes.find(z => this.fits(q.pattern, z.id) && (z.id === '60x120' || !this.C.sizes.some(y => y.id === '60x120'))).id; else q.pattern = 'grid'; }
    if (q.size && target === id) S[this.root(id).id] = { ...S[this.root(id).id], ...q }; else S[target] = { ...S[target], ...q };
    if (['size', 'pattern', 'direction', 'goal', 'joint_mm'].some(k => k in q)) for (const s of this.sets) if (this.root(s.id) === this.root(id)) for (const z of s.zones) delete this.patch.shift[this.shiftKey(z)];
    this.clear();
  }
  setWall(id, p) { const S = this.patch.sets, q = { ...p }; if (q.finish && this.finBy[q.finish]?.grout && !q.grout) q.grout = this.finBy[q.finish].grout; S[id] = { ...S[id], wall: { ...(S[id]?.wall || {}), ...q } }; this.clear(); }
  shift(zone, v) { const k = this.shiftKey(zone); if (v) this.patch.shift[k] = v; else delete this.patch.shift[k]; this.clear(); }
  shiftKey(zone) { const c = this.choice[zone]; return c?.grid ? 'grid:' + c.grid : zone; }
  reset(id) { if (id) { delete this.patch.sets[id]; for (const z of this.setBy[id].zones) delete this.patch.shift[this.shiftKey(z)]; } else this.patch = { sets: {}, shift: {} }; this.clear(); }
  clear() { this._choice = null; this.cache.clear(); }
  fits(pattern, size) { const p = this.patBy[pattern], s = this.sizeBy[size]; if (!p || !s) return false; const r = s.l_m / s.w_m; return (!p.minRatio || r >= p.minRatio - 1e-6) && (!p.maxRatio || r <= p.maxRatio + 1e-6); }
  has(room) { const f = this.followers.find(z => z.key === room); return this.parents.has(room) || !!this.choice[f ? f.follow : room]; }
  sizeOf(c) { return this.sizeBy[c?.size] || this.sizeBy[this.C.defaults.size]; }
  groutOf(c, fin) { return this.C.grouts.find(x => x.id === c?.grout) || this.C.grouts.find(x => x.id === fin?.grout) || this.C.grouts[0]; }
  finOf(key) { return this.finBy[this.choice[key]?.finish] || this.C.finishes[0]; }

  // ---- the layout of a zone
  bigPart(z) { return z.parts.reduce((a, p) => (Math.abs(area(p[0])) > Math.abs(area(a[0])) ? p : a), z.parts[0]); }
  members(zone) { const g = this.choice[zone]?.grid; return g ? this.zones.filter(z => this.choice[z.key]?.grid === g) : [this.zoneBy[zone]]; }
  frame(zone, c = this.choice[zone]) { const M = this.members(zone), m = M.find(z => z.key === this.C.gridGroups?.[c.grid]?.master) || M[0]; return frameOf(this.bigPart(m), {}, this.patBy[c.pattern], this.dirBy[c.direction]); }
  autoKey(zone, c) { const s = this.sizeOf(c); return [this.shiftKey(zone), `${s.w_m}x${s.l_m}`, c.pattern, c.direction, c.joint_mm, c.goal].join('|'); }
  optimum(zone, c = this.choice[zone]) {
    const s = this.sizeOf(c), F = this.frame(zone, c), locs = this.members(zone).flatMap(m => m.parts.map(p => p.map(r => r.map(F.toLocal))));
    const r = optimize(locs, F, { l_m: s.l_m, w_m: s.w_m }, { ...c, du_cm: 0, dv_cm: 0, grain: this.finBy[c.finish]?.grainAlongLength }, this.patBy[c.pattern], this.C.cuts, c.goal); return [r.du_cm, r.dv_cm];
  }
  // the start of the layout: moved by hand, else the best one (calculated once: layout.json, or here on a change)
  offset(zone, c = this.choice[zone]) { return this.patch.shift[this.shiftKey(zone)] || (this.auto[this.autoKey(zone, c)] ||= this.optimum(zone, c)); }
  layout(zone, over = null) {
    const f = this.followers.find(z => z.key === zone), z = this.zoneBy[zone] || f, lead = f ? f.follow : zone, c = over ? { ...this.choice[lead], ...over } : this.choice[lead]; if (!z || !c) return null;
    const off = over?.du_cm != null ? [over.du_cm, over.dv_cm] : this.offset(lead, c), k = zone + JSON.stringify([c, off]); if (this.cache.has(k)) return this.cache.get(k);
    const size = this.sizeOf(c), pat = this.patBy[c.pattern], dir = this.dirBy[c.direction], F = this.frame(lead, c), o = { ...c, origin: 'center', du_cm: off[0], dv_cm: off[1], grain: this.finBy[c.finish]?.grainAlongLength };
    const parts = z.parts.map(p => layoutZone(p, { l_m: size.l_m, w_m: size.w_m }, o, pat, dir, this.C.cuts, F));
    const lay = { frame: F, pieces: parts.flatMap(p => p.pieces), tile: parts[0].tile, start: parts[0].start, size, pat, dir, choice: c, off,
      stats: parts.reduce((a, p) => { for (const q of ['pieces', 'full', 'cut', 'slivers', 'narrow', 'tileArea_m2', 'zoneArea_m2', 'score']) a[q] = (a[q] || 0) + p.stats[q];
        a.minCut_m = p.stats.minCut_m == null ? a.minCut_m : a.minCut_m == null ? p.stats.minCut_m : Math.min(a.minCut_m, p.stats.minCut_m); return a; }, { minCut_m: null }) };
    lay.q = quantities(lay, size, o, this.C.consumption, f ? 0 : z.r.skirting_m || 0);
    if (this.cache.size > 300) this.cache.clear(); this.cache.set(k, lay); return lay;
  }
  // the tiles a zone takes with another choice, only when its layout was already calculated (null: not yet)
  quick(zone, over) { return this.auto[this.autoKey(zone, { ...this.choice[zone], ...over })] ? this.layout(zone, over).q.layTiles : null; }
  // the piece of a layout at a point (ITM), or null
  pieceAt(lay, E, N) { const [u, v] = lay.frame.toLocal([E, N]), h = lay.tile.j / 2 + 1e-6; const i = lay.pieces.findIndex(p => u >= p.x0 - h && u <= p.x0 + p.L + h && v >= p.y0 - h && v <= p.y0 + p.W + h); return i < 0 ? null : i; }

  // ---- the wall cladding of a bathroom
  wallRoom(id) {
    const s = this.setBy[id], X = s.walls; if (!X) return null; const D = this.data;
    if (X.unitRoom) { const u = this.zoneBy[X.unitRoom].unitRoom; return { id, label: s.label, floor: 'unit', z0: this.zoneBy[X.unitRoom].r.finishRel, z1: D.tilingUnitRooms.ceilingRel, walls: u.walls, ceilings: [], status: 'provisional' }; }
    const r = D.fixtures.rooms.find(q => q.id === X.fixture), z1 = D.droppedCeiling?.floors?.[r.floor]?.height_rel, key = D.plaster.ceilings.find(q => q.floor === r.floor && inRing(q.ringITM, r.eyeITM))?.room; if (key == null || z1 == null) return null;
    return { id, label: r.label, floor: r.floor, z0: r.finishRel, z1, walls: D.plaster.walls.filter(q => q.floor === r.floor && q.side === 'in' && q.room === key), ceilings: D.plaster.ceilings.filter(q => q.floor === r.floor && q.room === key) };
  }
  wallLayout(id, over = null) {
    const R = this.wallRoom(id), c = { ...this.wallOf(id), ...over }, k = 'wall:' + id + JSON.stringify(c); if (!R) return null; if (this.cache.has(k)) return this.cache.get(k);
    const W = this.data.wallTiling, s = this.wallSizeBy[c.size] || this.C.wallSizes[0], big = !!s.slab, slab = big ? W.slab : { ...W.slab, ...s }, j = big ? W.joint_m : c.joint_mm / 1000;
    const T = { ...W, slab, joint_m: j, minCut_m: big ? W.minCut_m : slab.w_m * this.C.cuts.softMinFrac }, runs = wallRuns(R.walls, R.z0, R.z1, T), fin = this.finBy[c.finish] || this.finBy.slab;
    for (const r of runs) r.pieces = wallPieces(r, R.z0, R.z1, T);
    const P = runs.flatMap(r => r.pieces), A = sum(P, p => sum(p.rects, q => (q[1] - q[0]) * (q[3] - q[2]))), L = Math.max(slab.w_m, slab.h_m), Wd = Math.min(slab.w_m, slab.h_m), turned = slab.h_m > slab.w_m;
    const q = big ? countSlabs(runs, R.z1 - R.z0, T) : (() => { const st = stockOf(P.map(p => ({ full: p.full, bw: p.bw, bh: p.bh, rot: turned })), L, Wd, { turn: !fin.grainAlongLength }); return { whole: P.filter(p => p.full).length, cut: P.filter(p => !p.full).length, order: st.tiles, narrow: Math.min(...P.map(p => Math.min(p.bw, p.bh))) }; })();
    const out = { ...R, c, size: s, slab, T, runs, fin, big, q: { ...q, area: A, use_pct: A / (q.order * L * Wd) * 100, perBox: s.perBox || 1, tileArea: L * Wd } }; this.cache.set(k, out); return out;
  }

  // ---- the interior stairs: every tread and riser as pieces of the tile (data/structure/stairs.json)
  stairs(set = 'stairs') {
    const c = this.choiceOf(set), k = 'stairs' + JSON.stringify(c); if (this.cache.has(k)) return this.cache.get(k);
    const S = this.data.stairs?.stairs || [], size = this.sizeOf(c), fin = this.finBy[c.finish], L = size.l_m, j = c.joint_mm / 1000, ad = this.data.tiling.buildUp.layers.find(l => l.id === 'floorAdhesive').thickness_m, t = size.thick_m + ad, out = [];
    const split = (w) => { const n = Math.ceil((w - 1e-6) / (L + j)); return Array.from({ length: n }, (_, i) => [w * i / n + (i ? j / 2 : 0), w * (i + 1) / n - (i < n - 1 ? j / 2 : 0)]); };
    for (const id of this.setBy[set].stairs) {
      const st = S.find(x => x.id === id), P = []; if (!st) continue;
      for (const f of st.flights || []) {
        const at = (s, r) => [f.originITM[0] + f.runDirITM[0] * s + f.rightDirITM[0] * r, f.originITM[1] + f.runDirITM[1] * s + f.rightDirITM[1] * r]; let n = 0;
        // the side profile goes up by turns: a riser (same s), a tread (same z); it ends where the underside starts back
        for (let i = 1; i < f.profile.length; i++) { const [s0, z0] = f.profile[i - 1], [s1, z1] = f.profile[i]; if (s1 < s0 - 1e-6 || z1 < z0 - 1e-6) break;
          if (Math.abs(s1 - s0) < 1e-6) { n++; if (n > f.risers) break; const lo = i === 1 ? Math.max(z0, z1 - st.rise_m) : z0;   // the first riser starts at the finished floor or landing under it, the concrete goes deeper
          for (const [a, b] of split(f.width_m)) P.push({ kind: 'riser', n, a: at(s0, a), b: at(s0, b), out: [-f.runDirITM[0], -f.runDirITM[1]], z0: lo, z1, l: b - a, w: z1 - lo }); }
          else if (Math.abs(z1 - z0) < 1e-6) for (const [a, b] of split(f.width_m)) P.push({ kind: 'tread', n, ring: [at(s0, a), at(s0, b), at(s1, b), at(s1, a)], z: z0, l: b - a, w: s1 - s0 }); }
      }
      for (const g of st.landings || []) if (g.topRel < -t) P.push({ kind: 'landing', label: g.label, z: g.topRel, ringITM: g.ringITM, skip: Math.abs(g.topRel - st.concreteLevels.ground) < 0.005 });
      for (const q of st.treads || []) {   // the light stair: ring[0]–ring[1] is the front edge
        const R = q.ringITM, d = [(R[1][0] - R[0][0]), (R[1][1] - R[0][1])], w = Math.hypot(...d), u = d.map(v => v / w), loc = (p) => [(p[0] - R[0][0]) * u[0] + (p[1] - R[0][1]) * u[1], (p[0] - R[0][0]) * -u[1] + (p[1] - R[0][1]) * u[0]];
        const X = R.map(loc), ex = [Math.min(...X.map(p => p[0])), Math.max(...X.map(p => p[0]))], ey = [Math.min(...X.map(p => p[1])), Math.max(...X.map(p => p[1]))], sg = ey[1] > -ey[0] ? 1 : -1;
        P.push({ kind: 'tread', n: q.n, ring: R, z: q.topRel, l: ex[1] - ex[0], w: ey[1] - ey[0], winder: R.length !== 4 });
        P.push({ kind: 'riser', n: q.n, a: R[0], b: R[1], out: [u[1] * sg, -u[0] * sg], z0: q.topRel - st.rise_m, z1: q.topRel, l: w, w: st.rise_m, change: st.concreteProposal?.change });
      }
      const pcs = P.filter(p => !p.skip).map(p => { if (p.kind !== 'landing') return p; const F = frameOf([p.ringITM], {}, this.patBy.grid, this.dirBy.along), lay = layoutZone([p.ringITM], { l_m: size.l_m, w_m: size.w_m }, { ...c, origin: 'corner' }, this.patBy.grid, null, this.C.cuts, F); return { ...p, lay }; });
      const cut = pcs.flatMap(p => p.lay ? p.lay.pieces : p.change ? [] : [{ full: false, bw: p.l, bh: p.w }]), A = (k2) => sum(pcs.filter(p => p.kind === k2 && !p.change), p => p.kind === 'landing' ? p.lay.stats.zoneArea_m2 : p.ring ? Math.abs(area(p.ring)) : p.l * p.w);
      const stk = stockOf(cut, size.l_m, size.w_m, { turn: !fin.grainAlongLength });
      out.push({ st, pieces: pcs, thick: t, tile_m: size.thick_m, adhesive_m: ad, q: { treads: A('tread'), risers: A('riser'), landings: A('landing'), area: A('tread') + A('riser') + A('landing'), tiles: stk.tiles, use_pct: (A('tread') + A('riser') + A('landing')) / (stk.tiles * size.l_m * size.w_m) * 100 } });
    }
    const r = { list: out, size, fin, c }; this.cache.set(k, r); return r;
  }

  // ---- quantities of a set (floor), and of the whole house: one line for every tile that is bought
  setTotals(id) {
    const s = this.setBy[id], c = this.choiceOf(id), size = this.sizeOf(c), Q = s.zones.map(z => this.layout(z)?.q).filter(Boolean), st = s.stairs ? this.stairs(id).list.map(x => x.q) : [];
    const n = (k) => sum(Q, q => q[k] || 0), T = { area: n('area_m2') + sum(st, q => q.area), full: n('full'), cut: n('cut'), slivers: n('slivers'), narrow: n('narrow'), tiles: n('layTiles') + sum(st, q => q.tiles), noReuse: n('noReuse'), skirting: n('skirtingTiles'), adhesive_kg: n('adhesive_kg'), grout_kg: n('grout_kg'), minCut_m: Q.reduce((m, q) => q.minCut_m == null ? m : Math.min(m, q.minCut_m), Infinity) };
    T.use_pct = T.tiles ? (n('tileArea_m2') + sum(st, q => q.area)) / (T.tiles * size.l_m * size.w_m) * 100 : 0; T.order = Math.ceil((T.tiles + T.skirting) * (1 + c.spare_pct / 100)); T.boxes = Math.ceil(T.order / size.perBox); T.order_m2 = T.order * size.l_m * size.w_m; return { ...T, c, size, fin: this.finBy[c.finish] };
  }
  totals() {
    const rows = [], by = {}; const add = (k, o) => { const r = by[k] ||= { ...o, area: 0, tiles: 0, order: 0, adhesive_kg: 0, grout_kg: 0, where: [] }; if (!rows.includes(r)) rows.push(r); return r; };
    for (const s of this.sets) { const T = this.setTotals(s.id), r = add('f' + T.size.w_m + T.size.l_m + T.fin.id, { kind: 'floor', size: T.size.label, finish: T.fin.label, fin: T.fin, perBox: T.size.perBox }); for (const k of ['area', 'tiles', 'order', 'adhesive_kg', 'grout_kg']) r[k] += T[k]; r.where.push(s.label);
      if (s.walls) { const w = this.wallLayout(s.id); if (!w) continue; const q = add('w' + w.size.id + w.fin.id, { kind: 'wall', size: w.size.label, finish: w.fin.label, fin: w.fin, perBox: w.q.perBox }), n = Math.ceil(w.q.order * (1 + (w.big ? 0 : this.choiceOf(s.id).spare_pct) / 100)); q.area += w.q.area; q.tiles += w.q.order; q.order += n; q.where.push(s.label); } }
    for (const r of rows) r.boxes = Math.ceil(r.order / r.perBox); return rows;
  }
}
const pick = (o, ks) => Object.fromEntries(ks.filter(k => o?.[k] !== undefined).map(k => [k, o[k]]));
