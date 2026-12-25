import * as THREE from 'three';
import { indoor } from '../../js/core/materials.js';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { TilingDesign, rnd } from '../tiling/design.js';
import { surfaceZ, gridPieces, fallAt } from '../tiling/layout.js';
import { Hatches } from '../tiling/hatches.js';
import { PoolFinish } from '../tiling/pool.js';
import { DroppedCeilings } from './dropped.js';
import { Putty } from './putty.js';
import { buildStoneCladding } from './stone.js';

// Finishes layer (separate module): cement plaster (one light grey – the plaster stage, not the finish), reveals and
// exposed beams, waterproofing of the wet rooms, the floor build-up (fill / screed / adhesive / tile placeholder),
// exterior cladding (own category, off) and room names.
// Data (derived from the model geometry – tools/finishes/derive_finishes.py): data/finishes/plaster/surfaces.json,
// data/finishes/tiling/surfaces.json (+ exterior.json – exterior paving on a sloped finish surface, tools/finishes/derive_exterior.py),
// data/architecture/rooms.json. Decisions: data/finishes/plaster/types.json
// (types, colours, parameters, prices), overrides.json (Avihai's type per surface). Changes made in the model are kept in
// the artifact database (collection "plaster", read by Claude with ArtifactData) – outside claude.ai in this browser.
// Display constants: data/config/display.json → finishes. No dimension is written here.

const LS = 'house3d.plaster';
const FLOOR_HE = { unit: 'יחידת דיור', ground: 'קרקע', first: "קומה א'", roof: 'גג', site: 'מגרש' };
const inRing = (ring, x, y) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
const FACADE_HE = { N: 'צפון', E: 'מזרח', S: 'דרום', W: 'מערב' };
const TYPE_ROOM_HE = { dry: 'יבש', wet: 'רטוב', kitchen: 'מטבח', mamad: 'ממ"ד', basement: 'מרתף', stairs: 'חדר מדרגות', court: 'חצר אנגלית', outdoor: 'חוץ', balcony: 'מרפסת', unknown: 'לא מסווג' };
const CAT_HE = { wall: 'פני קיר', ceiling: 'תקרה', top: 'ראש קיר / מעקה', reveal: 'גליף (צדי פתח / משקוף)', beam: 'קורה גלויה', patch: 'השלמה (אדן / שפה / קצה / תחתית)', filler: 'מילוי תצוגה (סדק מ"מ, לא בכמויות)' };
const f2 = (v) => (Math.round(v * 100) / 100).toLocaleString('he-IL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const hash = (s) => { let x = 2166136261; for (const c of s) { x ^= c.charCodeAt(0); x = Math.imul(x, 16777619); } return 'p' + (x >>> 0).toString(36); };
const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v; else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
};

export function buildFinishes(ctx) {
  const { data, coords, registry, scene } = ctx;
  const P = data.plaster, T = data.plasterTypes, TL = data.tiling, R = data.rooms; ctx.cladding = data.cladding;
  if (!P || !T) return null;
  const D = data.display.finishes;
  // doorway strips (floor in the wall thickness under the doors – tools/finishes/door_strips.py): each joins its zone as
  // one more part, so the floor build-up and the tiles continue through the door (Avihai 13.11.2026)
  for (const s of data.tilingDoorStrips?.strips || []) {
    const r = [...TL.rooms, ...(data.tilingExterior?.rooms || [])].find(x => x.room === s.room); if (!r || r.parts.some(p => p.doorStrip === s.id)) continue;   // an outside door – the exterior zone (Avihai 13.11)
    r.parts.push({ ringITM: s.ringITM, holesITM: [], doorStrip: s.id });
    r.doorStrips_m2 = +((r.doorStrips_m2 || 0) + s.area_m2).toFixed(3); r.area = +(r.area + s.area_m2).toFixed(3);
    if (r.outdoor) r.fillVolume_m3 = +(r.fillVolume_m3 + s.area_m2 * (r.layers.find(l => l.id === 'extFill' || l.id === 'floorFill')?.thickness_m || 0)).toFixed(3);
  }
  const F = new Finishes(ctx, P, T, TL, R, D);
  if (data.tilingCatalog) F.tiling = new TilingDesign(F);   // the tiles (src/tiling): the top layer of the floor build-up, the wall cladding, the interior stairs
  if (data.poolSurfaces && data.poolCatalog) F.pool = new PoolFinish(F);
  if (data.hatches && F.EX) F.hatches = new Hatches(F);   // tiled hatches over the pool machine room (src/tiling/hatches.js)   // pool tiling + coping (src/tiling/pool.js)
  F.build();
  return F;
}

class Finishes {
  constructor(ctx, P, T, TL, R, D) {
    Object.assign(this, { ctx, P, T, TL, R, D });
    this.types = T.types; this.typeBy = Object.fromEntries(T.types.map(t => [t.id, t]));
    this.drawn = T.types.filter(t => t.drawn !== false);   // plaster that is shown (no plaster on membrane / cladding / neighbour side)
    this.CL = ctx.cladding; this.BU = TL.buildUp;
    // exterior paving (ריצוף חוץ): own build-up (slope fill → waterproofing → adhesive → outdoor tile), the finish on a sloped surface
    this.EX = ctx.data.tilingExterior || null; this.EXL = this.EX?.buildUp.layers || [];
    for (const r of this.EX?.rooms || []) r.zAt = surfaceZ(r.surface);
    this.rooms = Object.fromEntries(R.rooms.map(r => [r.key, r]));
    this.surf = [
      ...P.walls.map(s => ({ ...s, cat: 'wall', amount: s.net })),
      ...P.ceilings.map(s => ({ ...s, cat: 'ceiling', amount: s.net })),
      ...P.tops.map(s => ({ ...s, cat: 'top', amount: s.area })),
      ...(P.reveals || []).map(s => ({ ...s, cat: 'reveal', amount: s.area })),
      ...(P.beams || []).map(s => ({ ...s, cat: 'beam', amount: s.area })),
      ...(P.proposalBeams || []).map(s => ({ ...s, cat: 'beam', amount: 0 })),   // ק76: a proposed beam (owner change) – shown with the change on, not in the quantities
      ...(P.proposalElements || []).map(s => ({ ...s, cat: 'beam', amount: 0 })),   // OC-12 fins / OC-13 walkway (14.11.2026): exterior plaster, with the proposal only
      ...(P.patches || []).map(s => ({ ...s, cat: 'patch', amount: s.area })),   // round 4: the exposed skin nothing else covers (tools/finishes/skin.py)
      ...(P.partitions || []).map(s => ({ ...s, cat: s.kind, amount: 0 })),      // the partitions of the housing units (owner's sketch): shown with them, not in the quantities
      ...(P.fillers || []).map(s => ({ ...s, cat: 'filler', amount: 0 })),       // display only: mm slits between pieces (tools/finishes/flatten.py)
    ];
    // a window that becomes a door in an owner change (owner-changes.json doorway): the plaster of what it cancels shows with the plan only
    for (const c of ctx.data.ownerChanges?.changes || []) {
      const d = c.doorway, o = d && ctx.data.openings?.openings?.find(x => x.id === d.window); if (!o) continue;
      const [ux, uy] = o.axisITM, [cx, cy] = o.centerITM, t = o.hostThickness_m;
      const inDoor = (s) => { if (!s.a || !(s.z1 <= o.sillRel + 0.001)) return false; const x = (s.a[0] + s.b[0]) / 2 - cx, y = (s.a[1] + s.b[1]) / 2 - cy; return Math.abs(x * ux + y * uy) < o.width_m / 2 && Math.abs(x * uy - y * ux) < t; };
      for (const s of this.surf) if (!s.variant && s.floor === o.floor && (d.plasterOwners.includes(s.owner) || inDoor(s))) s.variant = { change: c.id, show: 'original' };
    }
    // an owner change that opens a door in a wall, and what closes a gap of the plan (tools/derive_doorway.py): the plaster of both states
    for (const [id, d] of Object.entries(ctx.data.doorwayGeometry?.changes || {})) if (d.plaster) {
      for (const s of this.surf) if (d.plaster.replaces.includes(s.key)) s.variant = { change: id, show: 'original' };
      this.surf.push(...d.plaster.add.map(s => ({ ...s, cat: 'wall', amount: 0 })));
    }
    this.byKey = Object.fromEntries(this.surf.map(s => [s.key, s]));
    this.live = {};          // overrides made in the model (db / this browser): key -> type
    this.prices = {};        // type / extra id -> price per unit
    this.items = []; this.sel = new THREE.Group(); ctx.scene.add(this.sel);
    const W = T.waterproofing; this.wpDef = { wet: W.wetRoomHeight_m, shower: W.showerHeight_m };
    this.wpH = { ...this.wpDef };   // waterproofing heights – defaults from types.json (provisional), changed from the layers panel
    try { const l = JSON.parse(localStorage.getItem(LS) || '{}'); this.live = l.live || {}; this.prices = l.prices || {}; if (l.wp) this.wpH = { ...this.wpH, ...l.wp }; } catch {}
    this.state = 'local';
    this.mats = {};
    try { this.explode = localStorage.getItem('house3d.tilingExplode') === '1'; } catch { this.explode = false; }
  }
  typeOf(s) { return this.live[s.key] ?? s.type; }
  overridden(s) { return this.live[s.key] != null ? this.live[s.key] !== s.defaultType : s.overridden; }
  mat(color, extra = {}) {
    const k = color + JSON.stringify(extra);
    return this.mats[k] ||= new THREE.MeshStandardMaterial({ color, roughness: this.D.roughness, metalness: 0, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -2, ...extra });   // factor 0: a sheet seen edge-on (a sill, a wall top) is pulled forward by its slope and drew a dashed line through the wall in front
  }
  // the plaster itself: a photographed plaster in world metres (data/materials/materials.json), in the shade of its type
  plasterMat(t) {
    const lib = this.ctx.materials; if (!t.material || !lib) return this.mat(t.color);
    return this.mats['pl:' + t.id] ||= Object.assign(indoor(lib.paint(lib.get(t.material).clone(), t.color, 1), this.D.plasterShade), { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -2 });
  }
  // texture coordinates in metres on the plane of each triangle: along the wall and up, or the plan – neighbours continue each other
  uvs(pts) {
    const uv = new Float32Array(pts.length * 2);
    for (let i = 0; i < pts.length; i += 3) {
      const [a, b, c] = [pts[i], pts[i + 1], pts[i + 2]], nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      const l = Math.hypot(nx, nz), flat = Math.abs(ny) > l; let tx = -nz / (l || 1), tz = nx / (l || 1); if (tx < 0 || (tx === 0 && tz < 0)) { tx = -tx; tz = -tz; }
      for (let k = 0; k < 3; k++) { const p = pts[i + k]; uv[(i + k) * 2] = flat ? p[0] : p[0] * tx + p[2] * tz; uv[(i + k) * 2 + 1] = flat ? -p[2] : p[1]; }
    }
    return uv;
  }
  // ITM + relative height -> scene
  V(E, N, z) { const c = this.ctx.coords; return [E - c.E0, z, -(N - c.N0)]; }

  // ---------------------------------------------------------------- geometry builders (positions + triangle -> surface map)
  // s.shift: the plaster brought forward to the plane of its wall surface (tools/finishes/flatten.py – one plane, varying
  // thickness); s.ext: [at a, at b] – the face extended to meet the next one at an outer corner (no slit)
  // the wall round a concealed toilet frame stays open in the drawing, so the frame is seen at every step (display only, quantities unchanged)
  wcHoles(s, L, ux, uy) {
    const X = this.ctx.data.fixtures, out = [];
    for (const w of X?.wc || []) {
      const n = X.niches.find(c => c.id === `NI-${w.id}`), dx = w.faceITM[0] - s.a[0], dy = w.faceITM[1] - s.a[1], u = dx * ux + dy * uy, h = (n.s[1] - n.s[0]) / 2;
      if (s.normal[0] * w.intoDir[0] + s.normal[1] * w.intoDir[1] > -0.95 || Math.abs(dx * s.normal[0] + dy * s.normal[1]) > n.depth_m / 2 || u + h < 0 || u - h > L) continue;
      out.push({ s0: u - h, s1: u + h, z0: n.z[0], z1: n.z[1] });
    }
    return out;
  }
  wallTris(s, off, z0 = s.z0, z1 = s.z1, holes = s.cuts ? [...(s.openings || []), ...s.cuts] : s.openings, wc = true) {   // cuts: no plaster there (under the ground, behind an element, or another sheet covers it – tools/finishes/trim.py)
    const [ax, ay] = s.a, [bx, by] = s.b, L = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / L, uy = (by - ay) / L;
    const [nx, ny] = s.normal; off += s.shift || 0;
    // + a hair of overlap at every edge (display.json seamOverlap_m): neighbouring sheets do not share vertices – without it
    // the joint rasterises with pin-holes (a dotted dark line)
    const ov = this.D.seamOverlap_m || 0, sm = (z0 === s.z0 && z1 === s.z1 && s.seam) || [0, 0, 0, 0], ea = Math.max(ov, s.ext?.[0] || 0, sm[0]), eb = Math.max(ov, s.ext?.[1] || 0, sm[1]), lo = Math.max(ov, sm[2]), hi = Math.max(ov, sm[3]);   // seam: tools/finishes/sides.py close_seams
    // grid of cells cut by the openings (robust where an opening reaches the face edge – doors)
    const us = [-ea, L + eb], vs = [z0 - lo, z1 + hi];
    const hs = [...(holes || []), ...(wc ? this.wcHoles(s, L, ux, uy) : [])].filter(o => o.z1 > z0 && o.z0 < z1);
    for (const o of hs) { us.push(Math.max(-ea, o.s0), Math.min(L + eb, o.s1)); vs.push(Math.max(z0 - lo, o.z0), Math.min(z1 + hi, o.z1)); }
    const U = [...new Set(us.map(v => +v.toFixed(4)))].sort((a, b) => a - b), Z = [...new Set(vs.map(v => +v.toFixed(4)))].sort((a, b) => a - b);
    const out = [];
    const pt = (u, v) => this.V(ax + ux * u + nx * off, ay + uy * u + ny * off, v);
    for (let i = 0; i < U.length - 1; i++) for (let j = 0; j < Z.length - 1; j++) {
      const um = (U[i] + U[i + 1]) / 2, vm = (Z[j] + Z[j + 1]) / 2;
      if (hs.some(o => um > o.s0 && um < o.s1 && vm > o.z0 && vm < o.z1)) continue;
      const p00 = pt(U[i], Z[j]), p10 = pt(U[i + 1], Z[j]), p11 = pt(U[i + 1], Z[j + 1]), p01 = pt(U[i], Z[j + 1]);
      out.push(p00, p10, p11, p00, p11, p01);
    }
    return out;
  }
  ringTris(ring, holes, z) {   // z: a level, or z(E, N) (a sloped exterior surface)
    const v2 = (r) => r.map(([x, y]) => new THREE.Vector2(x, y));
    const C = v2(ring), Hs = (holes || []).map(v2);
    if (THREE.ShapeUtils.isClockWise(C)) C.reverse();
    Hs.forEach(hh => { if (!THREE.ShapeUtils.isClockWise(hh)) hh.reverse(); });
    const all = [...C, ...Hs.flat()];
    const tri = THREE.ShapeUtils.triangulateShape(C, Hs);
    const out = [];
    for (const t of tri) for (const i of t) out.push(this.V(all[i].x, all[i].y, typeof z === 'function' ? z(all[i].x, all[i].y) : z));
    return out;
  }
  // a layer of a sloped (exterior) zone: cut into grid cells so its faces follow the surface
  slopedTris(ring, holes, z) { return gridPieces(ring, holes, this.ctx.data.display.tiling?.exteriorGrid_m ?? 0.5).flatMap(([o, hs]) => this.ringTris(o, hs, z)); }
  // the bottom / top of a floor layer: a level (inside), or the finish surface + offset / flat on the slab (exterior)
  layerZ(r, l, end) {
    if (!r.zAt) return l[end];
    const dz = end === 'z0' ? l.dz0 : l.dz1;
    // the bottom of the slope fill: the slab – a part with its own concrete level (the pool deck, exterior.json slabParts)
    if (dz == null) return r.slabParts?.length ? (E, N) => r.slabParts.find(sp => inRing(sp.ringITM, E, N))?.slabTop ?? r.slabTop : r.slabTop;
    return (E, N) => r.zAt(E, N) + dz;
  }
  quadTris(q, off = 0, n = null) {   // q: 4 corners [E, N, z]; optional offset along a plan normal
    const P = q.map(([E, N, z]) => this.V(E + (n ? n[0] * off : 0), N + (n ? n[1] * off : 0), z));
    return [P[0], P[1], P[2], P[0], P[2], P[3]];
  }
  // the strip a head / sill / ledge gains up to the plane of a wall face brought forward (tools/finishes/flatten.py)
  growTris(s, z) { return (s.grow || []).flatMap(r => this.ringTris(r, [], z)); }
  surfTris(s, off) {
    if (s.hidden) return [];   // a step face inside the thickened plaster (one plane – tools/finishes/flatten.py): in the quantities, not drawn
    if (s.cat === 'wall') return this.wallTris(s, off);
    if (s.cat === 'ceiling') return this.ringTris(s.ringITM, s.holesITM, s.z - off);
    if (s.cat === 'top') return [...this.ringTris(s.ringITM, s.holesITM || [], s.z + off), ...this.growTris(s, s.z + off)];
    if (s.cat === 'reveal') return s.quads.flatMap(q => this.quadTris(q.q));
    if (s.cat === 'filler') return this.wallTris(s, off);
    if (s.cat === 'patch') return s.vertical ? this.wallTris(s, off) : [...this.ringTris(s.ringITM, s.holesITM, s.up ? s.z + off : s.z - off), ...this.growTris(s, s.up ? s.z + off : s.z - off)];
    if (s.cat === 'beam') return [...s.sides.filter(x => !x.hidden).flatMap(x => this.wallTris(x, off)),
      ...s.flats.flatMap(x => { const z = x.part === 'soffit' ? x.z - off : x.z + off; return [...this.ringTris(x.ringITM, x.holesITM || [], z), ...this.growTris(x, z)]; })];
    return [];
  }
  mesh(triPts, map, material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(triPts.flat(), 3));
    g.computeVertexNormals(); if (material.map) g.setAttribute('uv', new THREE.BufferAttribute(this.uvs(triPts), 2));
    // casts too: the sheets close the mm slits between the skeleton pieces in the shadow map (else sun lines on a shaded facade)
    const m = new THREE.Mesh(g, material); m.receiveShadow = true; m.castShadow = true; m.userData.keep = true; m.userData.faceMap = map;
    return m;
  }

  build() {
    const { registry, scene } = this.ctx;
    const plasterLayers = this.drawn.map(t => 'plaster_' + t.id);
    registry.defer([...plasterLayers], () => this.buildPlaster());
    registry.defer(['wetProofing'], () => this.buildWaterproofing());
    registry.defer([...this.BU.layers, ...this.EXL].map(l => l.id), () => this.buildFloors());
    if (this.hatches) registry.defer(['poolHatches', 'pool'], () => this.hatches.build());
    if (this.pool) registry.defer(['poolTile', 'poolCoping'], () => this.pool.build3D());
    registry.defer([...(this.CL?.kinds || []).map(k => k.id).filter(k => k !== 'claddingAluminium'), 'claddingStoneFull', 'claddingAnchors', 'claddingDetail'], () => this.buildCladding());
    registry.defer(['roomLabels'], () => this.buildLabels());
    registry.defer(['wetTile'], () => this.buildWetTile());
    if (this.ctx.data.droppedBuild) registry.defer(['droppedCeiling', 'droppedFrame'], () => { this.dropped = new DroppedCeilings(this); this.dropped.build(); });
    if (this.ctx.data.putty) { this.putty = new Putty(this); registry.defer(['puttyWalls'], () => this.putty.build()); if (this.ctx.data.droppedBuild) registry.defer(['puttyGypsum'], () => this.putty.buildGypsum()); }
  }
  add(obj, tags, meta) {
    this.ctx.scene.add(obj);
    const it = this.ctx.registry.add(obj, { system: 'finishes', stage: 'finishes', ...tags }, meta);
    this.items.push(it); return it;
  }
  buildPlaster() {
    const off = this.D.offset_m;
    const groups = {};
    for (const s of this.surf) {
      const ty = this.typeOf(s), fl = s.floor;
      if (this.typeBy[ty]?.drawn === false) continue;   // no plaster there (membrane, cladding, neighbour side, "ללא")
      const vk = s.variant ? `|${s.variant.change}:${s.variant.show}` : '';
      const g = groups[ty + '|' + fl + vk] ||= { ty, fl, variant: s.variant, pts: [], map: [], over: {} };
      // overhead plaster (ceiling, soffit, exposed beam) hangs a few mm under its slab / beam: a horizontal cut just under the
      // slab removed the concrete but left the plaster sheet over the whole room (Avihai 13.11.2026). It is kept as separate
      // pieces that are hidden together with the concrete above them (syncOverhead)
      const o = this.overheadOf(s);
      const dst = o ? (g.over[o.key] ||= { ...o, pts: [], map: [] }) : g;
      const tris = this.surfTris(s, off);
      for (let i = 0; i < tris.length; i += 3) { dst.pts.push(tris[i], tris[i + 1], tris[i + 2]); dst.map.push(s.key); }
    }
    this.plasterItems = []; this.overhead = [];
    for (const g of Object.values(groups)) {
      const over = Object.values(g.over).filter(o => o.pts.length);
      if (!g.pts.length && !over.length) continue;
      const t = this.typeBy[g.ty];
      const m = this.mesh(g.pts, g.map, this.plasterMat(t));
      for (const o of over) {
        const c = this.mesh(o.pts, o.map, m.material); c.userData.overhead = o; m.add(c); this.overhead.push(c);
      }
      const it = this.add(m, { floor: g.fl, step: 'plaster', layer: 'plaster_' + g.ty }, {
        name: `${t.label} – ${FLOOR_HE[g.fl]}${g.variant ? (g.variant.show === 'original' ? ` (מבוטל בהצעה ${g.variant.change})` : ` (הצעה ${g.variant.change})`) : ''}`, kind: 'plaster',
        id: 'PL-' + g.ty + '-' + g.fl + (g.variant ? '-' + g.variant.change : ''), pickable: true, ...(g.variant ? { variant: g.variant, status: 'provisional' } : {}),
        rows: [], source: 'data/finishes/plaster/surfaces.json (נגזר מהגיאומטריה – tools/finishes/derive_finishes.py)', note: this.T.scratchNote,
        onClick: (hit) => this.pick(hit) });
      this.plasterItems.push(it);
    }
  }
  // the concrete a downward-facing plaster surface hangs from: { key, z } (slab bottom – ceilings, soffit patches) or
  // { key, beam, bottom, top } (an exposed beam: follows that beam's concrete)
  overheadOf(s) {
    if (s.rib) return { key: 'ribs', follow: 'pergolaRibs', z: Infinity };
    if (s.partition) return { key: 'partitions', follow: 'unitPartitions', z: Infinity };   // follows the partitions themselves
    if (s.cat === 'ceiling') return { key: 'z' + s.z.toFixed(3), z: s.z };
    if (s.cat === 'patch' && !s.vertical && !s.up && s.part === 'soffit') return { key: 'z' + s.z.toFixed(3), z: s.z };
    if (s.cat === 'beam' && s.element) return null;   // an owner-change element (OC-12 / OC-13): its own concrete, shown with it
    if (s.cat === 'beam') return { key: 'b' + s.beam + '@' + s.bottom.toFixed(3), beam: s.beam, bottom: s.bottom, top: s.top, z: s.bottom };
    return null;
  }
  // the grey outlines of the concrete under the plaster: they lie 6 mm behind the sheet and showed at the corners and joints as dashed lines
  // (Avihai 25.12.2026: "שום דבר שלא צריך להיות"). Off on a floor whose plaster is shown; the orange outline of an unverified element stays.
  syncEdges() {
    const reg = this.ctx.registry;
    if (!this._edgeIdx) {
      const hex = new THREE.Color(this.ctx.display.framing.elementEdgeColor).getHex(); this._edgeIdx = [];
      for (const it of reg.items) if (it.tags.system === 'structure') it.object.traverse(o => { if (o.isLineSegments && o.material?.color?.getHex() === hex) this._edgeIdx.push([it.tags.floor, o]); });
    }
    const on = new Set((this.plasterItems || []).filter(i => i.object.visible).map(i => i.tags.floor));
    for (const [f, o] of this._edgeIdx) o.visible = !on.has(f);
  }
  // after every visibility change: overhead plaster shows only while the concrete above it does
  //  · a horizontal cut at or under the slab bottom / beam bottom removes the slab / beam – and its plaster
  //  · an exposed beam follows its concrete beam (hidden with "הסתר את הקורות של הקומה החתוכה", the floors tab switches, steps)
  //  · a ceiling follows the "תקרה" switch of the floors tab (the slab layer whose underside is at that level)
  syncOverhead() {
    const app = this.app; if (!app) return;
    this.syncEdges();
    if (!this.overhead?.length && !this.dropped && !this.putty?.items.length) return;
    const st = app.store.get(), sec = st.section || {}, cut = sec.hOn ? sec.hLevel : Infinity, eps = 0.003;
    const reg = this.ctx.registry;
    if (!this._beamIdx) {   // concrete beams by name, with their height range (built once – beams are not deferred)
      this._beamIdx = {}; const b = new THREE.Box3();
      for (const it of reg.items) {
        if (!/Beams$/.test(it.tags.layer) || it.tags.system !== 'structure') continue;
        const id = String(it.meta.name || '').split(/[ ·]/)[0]; if (!id) continue;
        b.setFromObject(it.object); if (b.isEmpty()) continue;
        (this._beamIdx[id] ||= []).push({ it, y0: b.min.y, y1: b.max.y });
      }
    }
    if (!this._slabAt) {   // slab underside level -> the slab items there (the "תקרה" switch hides them)
      this._slabAt = []; const b = new THREE.Box3();
      const L = new Set(app.data.display.sectionCut?.wallCut?.ceilingSlabLayers || []);
      for (const it of reg.items) if (L.has(it.tags.layer)) { b.setFromObject(it.object); if (!b.isEmpty()) this._slabAt.push({ it, y0: b.min.y, y1: b.max.y }); }
    }
    const slabOn = z => { const sl = this._slabAt.filter(x => Math.abs(x.y0 - z) < 0.02); return !sl.length || sl.some(x => x.it.object.visible); };
    this.dropped?.sync(cut, slabOn); this.putty?.sync(cut, slabOn, st.layers.droppedCeiling !== false);
    // the cladding of the units stands on their partitions: without them it is not shown
    { const on = reg.items.some(i => i.tags.layer === 'unitPartitions' && i.object.visible); for (const i of this.wetItems || []) if (/^WT-unit/.test(i.meta.id)) for (const c of i.object.children) c.visible = on; }
    for (const c of [...(this.overhead || []), ...(this.putty?.over || [])]) {
      const o = c.userData.overhead;
      if (o.follow) { c.visible = reg.items.some(i => i.tags.layer === o.follow && i.object.visible); continue; }
      let on = cut > o.z + eps;
      if (on && o.beam) {
        const cand = (this._beamIdx[o.beam] || []).filter(x => x.y0 < o.top - 0.01 && x.y1 > o.bottom + 0.01);
        if (cand.length) on = cand.some(x => x.it.object.visible);
      } else if (on) {
        const sl = this._slabAt.filter(x => Math.abs(x.y0 - o.z) < 0.02);
        if (sl.length) on = sl.some(x => x.it.object.visible);
      }
      c.visible = on;
    }
  }
  dropHeight(fl) { return this.ctx.data.droppedCeiling?.floors[fl]?.height_rel; }   // the gypsum of a floor (src/finishes/dropped.js)
  rebuildPlaster() {
    if (!this.plasterItems) return;   // never shown yet: built with the current types when first switched on
    this.ctx.registry.remove(this.plasterItems); this.items = this.items.filter(i => !this.plasterItems.includes(i));
    this.buildPlaster(); this.putty?.rebuild();
    this.app?.store && this.ctx.registry.apply(this.app.store.get());
    this.app?.viewer.invalidate();
  }
  buildWaterproofing() {
    const W = this.T.waterproofing, off = this.D.waterproofOffset_m, byFl = {};
    const lineMat = new THREE.LineBasicMaterial({ color: W.colorFloor });
    const all = this.wpAll(); this.wpItems = [];
    for (const w of all) {
      const g = byFl[w.floor] ||= { wall: [], wmap: [], floor: [], fmap: [], lines: [], labels: [] };
      if (w.kind === 'floor') {
        const tris = this.ringTris(w.ringITM, w.holesITM, w.z + 0.002);
        for (let i = 0; i < tris.length; i += 3) { g.floor.push(tris[i], tris[i + 1], tris[i + 2]); g.fmap.push('wpf:' + w.room); }
        continue;
      }
      const tris = this.wallTris(w, off, w.z0, w.z1, w.openings || []);
      for (let i = 0; i < tris.length; i += 3) { g.wall.push(tris[i], tris[i + 1], tris[i + 2]); g.wmap.push('wp:' + w.owner); }
      // the top edge of the waterproofing on the wall + its height
      const o2 = off * 1.4 + (w.shift || 0), [nx, ny] = w.normal;
      const A = this.V(w.a[0] + nx * o2, w.a[1] + ny * o2, w.z1), B = this.V(w.b[0] + nx * o2, w.b[1] + ny * o2, w.z1);
      g.lines.push(...A, ...B);
      if (Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) > 0.35) g.labels.push({ p: A.map((v, i) => (v + B[i]) / 2), t: w.label });
    }
    for (const [fl, g] of Object.entries(byFl)) {
      const grp = new THREE.Group();
      // a bold colour (data: types.json waterproofing) with a little glow, so it reads over the plaster / blocks
      if (g.wall.length) { const m = this.mesh(g.wall, g.wmap, this.mat(W.colorWall, { emissive: W.colorWall, emissiveIntensity: this.D.waterproofGlow })); grp.add(m); }
      if (g.floor.length) { const m = this.mesh(g.floor, g.fmap, this.mat(W.colorFloor, { emissive: W.colorFloor, emissiveIntensity: this.D.waterproofGlow })); grp.add(m); }
      if (g.lines.length) {
        const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(g.lines, 3));
        const ls = new THREE.LineSegments(lg, lineMat); ls.userData.keep = true; grp.add(ls);
      }
      for (const L of g.labels) { const d = h('div', { class: 'lbl wp' }, L.t); const o = new CSS2DObject(d); o.position.set(L.p[0], L.p[1] + 0.03, L.p[2]); grp.add(o); }
      const a = all.filter(w => w.floor === fl);
      const it = this.add(grp, { floor: fl, step: 'wetProofing', layer: 'wetProofing' }, {
        name: `איטום חדרים רטובים – ${FLOOR_HE[fl]}`, kind: 'waterproofing', id: 'WP-' + fl,
        rows: [['חומר', W.label], ['קירות', `${f2(a.filter(w => w.kind === 'wall').reduce((s, w) => s + w.area, 0))} מ"ר – ${Math.round(this.wpH.wet * 100)} ס"מ מפני הריצוף, אזור המקלחת עד ${f2(this.wpH.shower)} מ'`],
          ['גבהים', `זמני – ברירת מחדל ${Math.round(this.wpDef.wet * 100)} ס"מ / ${f2(this.wpDef.shower)} מ'; שינוי: שכבות ← איטום`],
          ['רצפות', `${f2(a.filter(w => w.kind === 'floor').reduce((s, w) => s + w.area, 0))} מ"ר – כל רצפת החדר`], ['כלל', W.note]],
        source: 'data/finishes/plaster/surfaces.json → waterproofing', status: 'provisional', note: 'גבהים זמניים (open-issues #166). אזור המקלחת – ±0.9 מ\' לאורך הקיר מנקודת המקלחת בתוכנית האינסטלציה (זמני, #156)' });
      this.wpItems.push(it);
    }
  }
  // how the bathrooms look when they are done: large porcelain slabs from floor to ceiling (src/tiling/walls.js, data/finishes/wall-tiling.json) and a painted ceiling
  buildWetTile() {
    const T = this.D.wetTile, W = this.ctx.data.wallTiling, X = this.tiling; if (!W || !X) return; this.wetItems = [];
    const L = this.ctx.display.fixtures.look.light, slabMap = X.slab(), tile = this.slabMat ||= indoor(new THREE.MeshStandardMaterial({ map: slabMap, roughness: T.roughness, envMapIntensity: T.env, side: THREE.DoubleSide }), L), grout = this.slabJoint ||= new THREE.LineBasicMaterial({ color: T.grout, transparent: true, opacity: T.groutOpacity });
    const paint = this.wetPaint ||= indoor(new THREE.MeshStandardMaterial({ color: T.ceiling, emissive: T.ceiling, emissiveIntensity: T.ceilingGlow, roughness: 1, side: THREE.DoubleSide }), L);
    for (const set of X.sets) {
      const w = set.walls && X.wallLayout(set.id); if (!w) continue;
      const { z0, z1, fin, slab, q } = w, grp = new THREE.Group(), top = [], pos = [], uv = [], jnt = [], V = [], j = w.T.joint_m, book = w.big && fin.slab; let k = 0;
      for (const r of w.runs) {
        const P = (u, z, off = W.build_m) => this.V(r.a[0] + r.d[0] * u + r.n[0] * off, r.a[1] + r.d[1] * u + r.n[1] * off, z); let col = null, m = 0;
        for (const p of r.pieces) {
          if (book) {   // book-matched: every second slab is the mirror image of the one before
            if (p.x !== col) { col = p.x; m = k++ % 2; } const at = (u, z) => { const x = (u - p.x) / slab.w_m; return [m ? 1 - x : x, (z - z0) / slab.h_m]; };
            for (const [a, b, c, d] of p.rects) for (const [u, z] of [[a, c], [b, c], [b, d], [a, c], [b, d], [a, d]]) { pos.push(...P(u, z)); uv.push(...at(u, z)); }
            continue;
          }
          const n = k++, f = X.uvOf(fin, n, 7, slab.w_m, slab.h_m), kk = 1 + (rnd(n, 3) - 0.5) * 2 * (fin.vary || 0), at = (u, z) => ({ p: P(u, z), uv: f(u - p.x, z - p.z), xy: [u - p.x, z - p.z, slab.w_m, slab.h_m], k: kk }), g = j / 2;
          for (const [a, b, c, d] of p.rects) { const a1 = a > r.u0 + 1e-4 && a === p.u0 ? a - g : a, b1 = b < r.u1 - 1e-4 && b === p.u1 ? b + g : b, c1 = c > z0 + 1e-4 && c === p.z0 ? c - g : c, d1 = d < z1 - 1e-4 && d === p.z1 ? d + g : d, A = at(a1, c1), B = at(b1, c1), C = at(b1, d1), D = at(a1, d1); V.push(A, B, C, A, C, D); }
        }
        if (book) for (const s of r.slabs.slice(1)) for (const p of r.pieces) if (p.u0 === s.u0) for (const [a, , c, d] of p.rects) if (a === s.u0) jnt.push(P(a - j / 2, c, W.build_m + T.jointLift_m), P(a - j / 2, d, W.build_m + T.jointLift_m));   // a joint of 2 mm is thinner than a pixel: a line
      }
      if (book) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
        const m = new THREE.Mesh(g, tile); m.receiveShadow = m.castShadow = true; m.userData.keep = true; grp.add(m); if (jnt.length) { const o = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(jnt.flat(), 3)), grout); o.userData.keep = true; grp.add(o); } }
      else grp.add(X.tileMesh(V, fin, X.groutOf(w.c, fin), j));
      for (const s of w.ceilings) top.push(...this.ringTris(s.ringITM, s.holesITM, z1 - T.ceilingLift_m));
      if (top.length) grp.add(this.mesh(top, null, paint));
      const mm = (v) => `${Math.round(v * 1000)} מ"מ`;
      this.wetItems.push(this.add(grp, { floor: w.floor, step: 'finishes', layer: 'wetTile' }, { name: `חיפוי קירות: ${w.label}`, kind: 'wetTile', id: 'WT-' + set.id, status: 'provisional', onClick: () => this.app?.ui.openTiles(set.id, 'wall'),
        rows: [['אריח', `${w.size.label} ס"מ, ${fin.label}`], ['גובה החיפוי', `${f2(z1 - z0)} מ'${w.big ? ', בלי פוגה אופקית' : ''}`], ['אריחים', `${q.whole} שלמים, ${q.cut} חתוכים`], ['להזמנה', `${q.order}, בלי רזרבה`], ['שטח', `${f2(q.area)} מ"ר, בלי פתחים`], ['החתיכה הצרה', `${Math.round(q.narrow * 100)} ס"מ`], ['פוגה', mm(j)], ['מהבלוק עד פני החיפוי', W.layers.map(([n, t]) => `${n} ${Math.round(t * 1000)}`).join(' + ') + ' מ"מ'],
          ...(w.big ? [['משקל לוח', `כ-${Math.round(slab.w_m * slab.h_m * slab.thick_m * slab.kg_m3)} ק"ג`]] : [])],
        source: W.source, note: w.big ? W.note : 'מידה מסחרית, אין מוצר. עד התקרה.' }));
    }
  }
  rebuildWetTile() { if (!this.wetItems) return; const old = this.wetItems; this.ctx.registry.remove(old); this.items = this.items.filter(i => !old.includes(i)); this.buildWetTile(); this.app?.store && this.ctx.registry.apply(this.app.store.get()); }
  // one porcelain slab: clouds and long veins, drawn once
  slabTexture(T, W) {
    const c = document.createElement('canvas'), x = c.getContext('2d'), P = T.px, H = Math.round(P * W.slab.h_m / W.slab.w_m); c.width = P; c.height = H; let seed = T.seed; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    x.fillStyle = T.colors[0]; x.fillRect(0, 0, P, H);
    for (let i = 0; i < T.clouds; i++) { const r = P * (0.15 + rnd() * 0.45), u = rnd() * P, v = rnd() * H, g = x.createRadialGradient(u, v, 0, u, v, r); g.addColorStop(0, T.colors[1 + i % (T.colors.length - 1)]); g.addColorStop(1, 'rgba(255,255,255,0)'); x.globalAlpha = 0.1 + rnd() * 0.16; x.fillStyle = g; x.fillRect(u - r, v - r, 2 * r, 2 * r); }
    const vein = (u, v, a, len, w, al) => { x.lineWidth = w; x.globalAlpha = al; x.beginPath(); x.moveTo(u, v); const step = P * 0.03; for (let s = 0; s < len; s += step) { a += (rnd() - 0.5) * T.veinTurn; a += (T.veinDir - a) * 0.06; u += Math.cos(a) * step; v += Math.sin(a) * step; x.lineTo(u, v); } x.stroke(); };
    x.lineCap = x.lineJoin = 'round';
    for (let i = 0; i < T.veins; i++) { x.strokeStyle = T.vein[i % T.vein.length]; const u = rnd() * P * 1.6 - P * 0.5, v = rnd() * H - H * 0.15, w = 0.8 + rnd() * rnd() * 5; const s0 = seed; for (const [k, al] of T.veinCoats) { seed = s0; vein(u, v, T.veinDir, H * (0.8 + 0.6 * (i % 3) / 2), w * k, al); } }
    x.globalAlpha = 1; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  }
  // the floor parts of a room; a bathroom: the flat part and the falling floor of its shower (data/plumbing/fixtures.json wetFloors)
  showerParts(r) { const W = this.ctx.data.fixtures?.wetFloors?.[r.room]; return W ? [...W, ...r.parts.filter(p => p.doorStrip)] : r.parts; }
  // the floor build-up over the slab: fill / screed / adhesive / tile placeholder – one layer each (no plaster on floors)
  buildFloors() {
    const byLayer = {}; const n0 = this.items.length;
    const step = this.ctx.data.display.tiling?.exteriorGrid_m ?? 0.5;
    // + the floor on an owner-change element (OC-13 walkway – surfaces.json proposalRooms): its own items, shown with the proposal
    for (const r of [...this.TL.rooms, ...(this.EX?.rooms || []), ...(this.TL.proposalRooms || [])]) for (const l of r.layers || []) for (const p of this.showerParts(r)) {
      if (r.hatch) continue;   // a hatch lid: its tray is drawn by src/tiling/hatches.js, its tiles by src/tiling/design.js
      if ((l.id === 'floorTile' || l.id === 'extTile') && this.tiling?.has(r.room)) continue;   // drawn by src/tiling instead of the placeholder
      const vk = '|' + r.room + (r.variant ? `|${r.variant.change}:${r.variant.show}` : '');   // one item per area, so one room can be shown alone
      const g = byLayer[l.id + '|' + r.floor + vk] ||= { l, fl: r.floor, zone: r.follow || r.room, name: this.ctx.data.layers.tileNames?.[r.room] || this.tiling?.zoneBy[r.room]?.name || r.zoneName || r.roomName || this.rooms?.[r.room]?.name, pts: [], map: [], rooms: new Set(), outdoor: !!r.outdoor, variant: r.variant };
      // the floor of a shower falls to its drain: everything above the fill goes down with it, the fill gets thinner
      const fall = (z, on) => (p.fall && on ? (E, N) => z + fallAt(p.fall, E, N) : z), z0 = fall(this.layerZ(r, l, 'z0'), l.id !== 'floorFill'), z1 = fall(this.layerZ(r, l, 'z1'), true);
      const at = (z, E, N) => typeof z === 'function' ? z(E, N) : z;
      const tris = (z) => r.zAt ? this.slopedTris(p.ringITM, p.holesITM, z) : this.ringTris(p.ringITM, p.holesITM, z);
      const top = tris(z1), bot = tris(typeof z0 === 'function' ? (E, N) => z0(E, N) + 0.0005 : z0 + 0.0005);
      const sides = [];
      for (const ring of [p.ringITM, ...(p.holesITM || [])]) for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length], n = r.zAt ? Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)) : 1;
        for (let k = 0; k < n; k++) {   // exterior: the edge in short pieces so the sides follow the slope
          const A = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n], B = [a[0] + (b[0] - a[0]) * (k + 1) / n, a[1] + (b[1] - a[1]) * (k + 1) / n];
          sides.push(...this.quadTris([[A[0], A[1], at(z0, ...A)], [B[0], B[1], at(z0, ...B)], [B[0], B[1], at(z1, ...B)], [A[0], A[1], at(z1, ...A)]]));
        }
      }
      for (const t of [top, bot, sides]) for (let i = 0; i < t.length; i += 3) { g.pts.push(t[i], t[i + 1], t[i + 2]); g.map.push('floor:' + r.room); }
      g.rooms.add(r.room);
    }
    const def = Object.fromEntries([...this.BU.layers, ...this.EXL].map(l => [l.id, l]));
    for (const g of Object.values(byLayer)) {
      const d = def[g.l.id];
      // a textured layer (the sumsum + sand fill: small stones – data/materials/materials.json) gets UVs in metres:
      // top / bottom faces from plan, sides along the edge – so the layer is recognisable in a section / interior view
      const tex = d.material ? this.ctx.materials.get(d.material) : null; if (tex) tex.side = THREE.DoubleSide;
      // no polygon offset on the floor layers: stacked 0.5–4 cm apart, an offset made the lower layer (adhesive / screed) win over the tile from a distance
      const mat = tex || (d.color ? this.mat(d.color, { polygonOffset: false }) : this.mat(this.D.tilePlaceholderColor || '#ffffff', { transparent: true, opacity: this.D.tilePlaceholderOpacity ?? 0.12, depthWrite: false, polygonOffset: false }));
      const m = this.mesh(g.pts, g.map, mat);
      if (tex) {
        const P = m.geometry.attributes.position.array, N = m.geometry.attributes.normal.array, uv = new Float32Array(P.length / 3 * 2);
        for (let i = 0, k = 0; i < P.length; i += 3, k += 2) {
          if (Math.abs(N[i + 1]) > 0.5) { uv[k] = P[i]; uv[k + 1] = P[i + 2]; } else { uv[k] = Math.abs(N[i]) > Math.abs(N[i + 2]) ? P[i + 2] : P[i]; uv[k + 1] = P[i + 1]; }
        }
        m.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      }
      const grp = new THREE.Group(); grp.add(m);
      if (!d.color) { const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 30), new THREE.LineBasicMaterial({ color: '#90a4ae' })); e.userData.keep = true; grp.add(e); }
      const rs = [...this.TL.rooms, ...(this.EX?.rooms || []), ...(this.TL.proposalRooms || [])].filter(r => g.rooms.has(r.room) && !!r.variant === !!g.variant), area = rs.reduce((a, r) => a + r.area, 0);
      const ls = rs.map(r => r.layers.find(x => x.id === g.l.id)), vol = rs.reduce((a, r, i) => a + r.area * ls[i].thickness_m, 0);
      const thick = g.outdoor && d.thickness_m == null ? `${f2(Math.min(...ls.map(x => x.min_m)) * 100)}–${f2(Math.max(...ls.map(x => x.max_m)) * 100)} ס"מ, ממוצע ${f2(vol / area * 100)} (משתנה לאורך השיפוע – זמני)`
        : `${f2(g.l.thickness_m * 100)} ס"מ (${d.status === 'placeholder' ? 'מקום שמור' : 'זמני'})`;
      this.add(grp, { floor: g.fl, step: 'tiling', layer: g.l.id }, {
        name: `${d.label} – ${g.name || (g.outdoor ? 'חוץ' : FLOOR_HE[g.fl])}`, kind: 'floorLayer', zone: g.zone,
        id: g.l.id + '-' + [...g.rooms][0] + (g.variant ? '-' + g.variant.change : ''), ...(g.variant ? { variant: g.variant, status: 'provisional' } : {}),
        rows: [['שכבה', d.label], ...(g.variant ? [['הצעה', `${g.variant.change} – לא בכמויות; ${rs[0]?.source || ''}`]] : []), ['שטח', `${f2(area)} מ"ר`], ['עובי', thick],
          ['נפח', `${f2(vol)} מ"ק`], ['סדר', g.outdoor || /^ext/.test(g.l.id) ? 'רצפת בטון → בטון שיפועים → איטום → דבק → אריח חוץ' : 'יציקה → סומסום → טיט / מדה → דבק → אריח'],
          ...(g.outdoor ? [['אזורים', rs.map(r => `${r.roomName} (${r.slab})`).join(' · ')], ['מצב', '⚠ זמני – אין פרט ריצוף / איטום חוץ במקורות (open-issues #170, #200)'],
            ...rs.filter(r => r.change).map(r => [`🔴 ${r.change}`, `${r.roomName} (${r.slab}): ${r.changeReason}`]),
            ...rs.filter(r => !r.check.ok).map(r => ['⛔ סתירה', `${r.roomName} (${r.slab}): בטון השיפועים ${f2(r.check.fillMin_m * 100)} ס"מ – פני הריצוף בהיתר נמוכים מפני הבטון + השכבות (open-issues #201)`])] : [])],
        source: g.outdoor ? 'data/finishes/floors/exterior-buildup.json; data/finishes/tiling/exterior.json (tools/finishes/derive_exterior.py)' : 'data/finishes/floors/buildup.json; data/finishes/tiling/surfaces.json',
        note: g.outdoor ? this.EX.buildUp._doc : this.BU._doc });
    }
    // the tiled outdoor stairs (exterior.json stairs – ST3): a tile + adhesive piece on every tread and riser, in the colour of
    // the exterior paving's shared grid (catalog.gridGroups.ext master) – the cut pieces of the tile, joints at their edges
    for (const S of this.EX?.stairs || []) {
      const W = this.tiling, mc = W?.choice[W?.C.gridGroups?.ext?.master] || W?.C.outdoorDefaults || {}, fin = W?.finBy[mc.finish] || { color: '#a9a8a3', label: 'חוץ' };
      const pts = [], map = [];
      for (const p of S.pieces) { const r = p.ringITM; for (const t of [...this.ringTris(r, [], p.z1), ...this.ringTris(r, [], p.z0)]) { pts.push(t); }
        for (let i = 0; i < 4; i++) { const a = r[i], b = r[(i + 1) % 4]; for (const t of this.quadTris([[a[0], a[1], p.z0], [b[0], b[1], p.z0], [b[0], b[1], p.z1], [a[0], a[1], p.z1]])) pts.push(t); } }
      for (let i = 0; i < pts.length; i += 3) map.push('stair:' + S.id);
      const m = this.mesh(pts, map, new THREE.MeshStandardMaterial({ color: fin.swatch || fin.color, roughness: fin.roughness ?? 0.85, metalness: 0 }));
      const grp = new THREE.Group(); grp.add(m);
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 30), new THREE.LineBasicMaterial({ color: W?.groutOf(mc, fin)?.color || '#9b9891' })); e.userData.keep = true; grp.add(e);
      const sz = W?.sizeOf(mc) || { l_m: 1.2, w_m: 0.6, perBox: 2, label: '60×120' };
      const strips = (h_) => Math.max(1, Math.floor((sz.w_m + 1e-9) / h_)) * Math.max(1, Math.floor((sz.l_m + 1e-9) / S.pieces[0].width_m));
      const tr = S.pieces.filter(p => p.kind === 'tread'), rs = S.pieces.filter(p => p.kind === 'riser');
      const tiles = Math.ceil(tr.length / strips(Math.max(...tr.map(p => p.depth_m)))) + Math.ceil(rs.length / strips(Math.max(...rs.map(p => p.height_m))));
      this.add(grp, { floor: S.floor, step: 'tiling', layer: 'extTile' }, { name: `ריצוף מדרגות ${S.id} – מדרכים ורומים`, kind: 'stairTiles', zone: 'ext:ST3L', id: 'stairTiles-' + S.id, status: 'provisional',
        rows: [['אריח', `${sz.label} · ${fin.label} (כמו רשת ריצוף החוץ)`], ['מדרכים', `${S.treads} · ${f2(S.treadArea_m2)} מ"ר`], ['רומים', `${S.risers} · ${f2(S.riserArea_m2)} מ"ר`],
          ['שכבות', `דבק ${Math.round(S.adhesive_m * 1000)} מ"מ + אריח ${Math.round(S.tile_m * 1000)} מ"מ – זמני`], ['אריחים', `${tiles} (חיתוך רצועות מאריח ${sz.label}, בלי רזרבה)`],
          ['מפלסים', 'הגמר לפי המקור (‎−2.62 ← 280.31); הבטון זז פנימה בעובי האריח + הדבק'], ['מצב', '⚠ זמני – פרט מדרגה (אף / פנל צד) לא במקורות (open-issues #215)']],
        source: S.source, note: 'הרום העליון = קצה הגרם מול רצפת השביל: האריח שלו בצד המדרגות.' });
    }
    // step fronts (exterior.json risers): cladding on the face of the higher zone, from the lower finish up to the higher one,
    // tile + adhesive thick, cut where the joint lines of the higher zone's tiles cross the edge (the joints run down the step)
    if (this.EX?.risers?.length) {
      const W = this.tiling, t = this.EXL.filter(l => l.id === 'extAdhesive' || l.id === 'extTile').reduce((a, l) => a + l.thickness_m, 0);
      const byMat = {}; let area = 0, pieces = 0;
      for (const R of this.EX.risers) {
        const c = W?.choice[R.hi] || W?.C.outdoorDefaults || {}, fin = W?.finBy[c.finish] || { color: '#a9a8a3' };
        const lay = W?.choice[R.hi] ? W.layout(R.hi) : null;
        const idAt = (E, N) => (lay ? W.pieceAt(lay, E, N) : null);   // the tile just inside the higher zone
        const P = R.pts, n = R.normal, inside = 0.01;
        const g = byMat[fin.color + '|' + (W?.groutOf(c, fin)?.color || '#9b9891')] ||= { fin, grout: W?.groutOf(c, fin)?.color || '#9b9891', pts: [], map: [], lines: [] };
        // cut stations: the sample points + where the tile id changes (bisected to 1 mm)
        let cuts = [0], prev = idAt(P[0][0] - n[0] * inside, P[0][1] - n[1] * inside);
        const at = (k, f) => P[k].map((v, i) => v + (P[k + 1][i] - v) * f);
        for (let k = 0; k < P.length - 1; k++) {
          const nid = idAt(P[k + 1][0] - n[0] * inside, P[k + 1][1] - n[1] * inside);
          if (lay && nid !== prev) { let a0 = 0, a1 = 1; for (let it = 0; it < 12; it++) { const m = (a0 + a1) / 2, q = at(k, m); (idAt(q[0] - n[0] * inside, q[1] - n[1] * inside) === prev ? (a0 = m) : (a1 = m)); } cuts.push(k + (a0 + a1) / 2); prev = nid; }
        }
        cuts.push(P.length - 1); if (!lay) { cuts = [0]; let acc = 0; const Lt = (W?.sizeOf(c)?.l_m || 1.2); for (let k = 1; k < P.length; k++) { acc += Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]); if (acc >= Lt) { cuts.push(k); acc = 0; } } cuts.push(P.length - 1); }
        const pt = (x) => { const k = Math.min(P.length - 2, Math.floor(x)), f = x - k; return at(k, f); };
        for (let c0 = 0; c0 < cuts.length - 1; c0++) {
          const xs = [cuts[c0]]; for (let k = Math.ceil(cuts[c0] + 1e-9); k < cuts[c0 + 1]; k++) xs.push(k); xs.push(cuts[c0 + 1]);
          if (xs.length < 2 || cuts[c0 + 1] - cuts[c0] < 1e-6) continue;
          pieces++;
          for (let q = 0; q < xs.length - 1; q++) {
            const A = pt(xs[q]), B = pt(xs[q + 1]), lo = (a) => a[2], hi = (a) => a[3];
            if (hi(A) - lo(A) < 0.005 && hi(B) - lo(B) < 0.005) continue;
            const Ao = [A[0] + n[0] * t, A[1] + n[1] * t], Bo = [B[0] + n[0] * t, B[1] + n[1] * t];
            for (const tri of [...this.quadTris([[Ao[0], Ao[1], lo(A)], [Bo[0], Bo[1], lo(B)], [Bo[0], Bo[1], hi(B)], [Ao[0], Ao[1], hi(A)]]),   // the face
              ...this.quadTris([[A[0], A[1], hi(A)], [B[0], B[1], hi(B)], [Bo[0], Bo[1], hi(B)], [Ao[0], Ao[1], hi(A)]])]) g.pts.push(tri);       // the top edge
            area += Math.hypot(B[0] - A[0], B[1] - A[1]) * ((hi(A) - lo(A)) + (hi(B) - lo(B))) / 2;
          }
          for (let i = 0; i < 6; i++) g.map.push('riser:' + R.hi);
          // the joints: the vertical edges of the piece + the top line
          const A = pt(cuts[c0]), B = pt(cuts[c0 + 1]), o = (a) => this.V(a[0] + n[0] * (t + 0.0005), a[1] + n[1] * (t + 0.0005), 0);
          for (const a of [A, B]) { const v0 = this.V(a[0] + n[0] * (t + 0.0005), a[1] + n[1] * (t + 0.0005), a[2]), v1 = this.V(a[0] + n[0] * (t + 0.0005), a[1] + n[1] * (t + 0.0005), a[3]); g.lines.push(...v0, ...v1); }
        }
      }
      for (const g of Object.values(byMat)) {
        const map = []; for (let i = 0; i < g.pts.length / 3; i++) map.push('riser');
        const m = this.mesh(g.pts, map, new THREE.MeshStandardMaterial({ color: g.fin.swatch || g.fin.color, roughness: g.fin.roughness ?? 0.85, metalness: 0 }));
        const grp = new THREE.Group(); grp.add(m);
        const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(g.lines, 3));
        const ln = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: new THREE.Color(g.grout).multiplyScalar(this.ctx.data.display.tiling?.riserJointShade ?? 0.75) })); ln.userData.keep = true; grp.add(ln);
        this.add(grp, { floor: 'ground', step: 'tiling', layer: 'extTile' }, { name: 'חיפוי פרונט מדרגות – ריצוף חוץ', kind: 'riserTiles', zone: this.EX.risers.map(R => R.hi), id: 'risers-' + g.fin.color, status: 'provisional',
          rows: [['קצוות', this.EX.risers.map(R => `${this.EX.rooms.find(r => r.room === R.hi)?.roomName} ← ${this.EX.rooms.find(r => r.room === R.lo)?.roomName}: ${f2(R.length_m)} מ' · עד ${Math.round(R.maxStep_m * 100)} ס"מ`).join(' | ')],
            ['שטח', `${f2(area)} מ"ר · ${pieces} חלקים`], ['פוגות', 'בהמשך קווי הפוגה של האריחים באזור הגבוה (הרשת המשותפת)'], ['שכבות', `דבק + אריח (${f2(t * 100)} ס"מ) – זמני`]],
          source: 'data/finishes/tiling/exterior.json risers (tools/finishes/derive_exterior.py)', note: 'פרונט המדרגה מכוסה מפני הריצוף הנמוך עד הגבוה (אביחי 14.11.2026). פרט אף / פינה – לא במקורות (open-issues #217).' });
        this.riserStats = { area, pieces };
      }
    }
    // an exterior zone marked for change (owner-changes.json – e.g. OC-16, the parking kept to K-21): red outline + tag
    for (const r of (this.EX?.rooms || []).filter(x => x.change)) {
      const col = this.ctx.data.display.ownerChangeColor || '#e53935', grp = new THREE.Group(), pts = [];
      for (const p of r.parts) { const ring = p.ringITM;
        for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
          for (let k = 0; k < n; k++) { const A = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n], B = [a[0] + (b[0] - a[0]) * (k + 1) / n, a[1] + (b[1] - a[1]) * (k + 1) / n];
            pts.push(...this.V(A[0], A[1], r.zAt(...A) + 0.02), ...this.V(B[0], B[1], r.zAt(...B) + 0.02)); } } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const ln = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: col, depthTest: false })); ln.renderOrder = 9; ln.userData.keep = true; grp.add(ln);
      let cx = 0, cy = 0; const ring = r.parts[0].ringITM; ring.forEach(([x, y]) => { cx += x; cy += y; }); cx /= ring.length; cy /= ring.length;
      const d = h('div', { class: 'lbl oc-tag' }, `${r.change} – לשינוי: ${r.roomName}`);
      const o = new CSS2DObject(d); o.position.set(...this.V(cx, cy, r.zAt(cx, cy) + 0.3)); o.userData.annotation = true; grp.add(o);
      this.add(grp, { floor: r.floor, step: 'tiling', layer: 'extTile' }, { name: `${r.change} – ${r.roomName} (לשינוי)`, kind: 'changeMark', zone: r.room, id: 'chg-' + r.slab, pickable: false });
    }
    this.tiling?.build3D();
    this.floorItems = this.items.slice(n0);
    this.applyExplode();
  }
  // "הרחקת שכבות" (Avihai 14.11.2026 – the 3–10 mm layers could not be told apart): display only – every floor layer is lifted
  // by its index × display.json finishes.explodeGap_m above the layer under it, so each one and its thickness is seen.
  // Interior: fill → screed → adhesive → tile; exterior: slope fill → waterproofing → adhesive → tile. The tiles of a hatch
  // lid stay with the lid (they rotate with it – src/tiling/hatches.js).
  applyExplode() {
    const order = { floorFill: 0, floorScreed: 1, floorAdhesive: 2, floorTile: 3, extFill: 0, extProofing: 1, extAdhesive: 2, extTile: 3 };
    const gap = this.explode ? (this.D.explodeGap_m ?? 0.12) : 0;
    const lids = Object.values(this.hatches?.lids || {});
    for (const it of this.items) {
      const i = order[it.tags.layer]; if (i == null || it.tags.step !== 'tiling') continue;
      if (lids.some(L => L.objs.has(it.object))) continue;
      it.object.position.y = i * gap; it.object.updateMatrixWorld(true);
    }
    this.app?.viewer?.invalidate();
  }
  setExplode(on) { this.explode = !!on; try { localStorage.setItem('house3d.tilingExplode', on ? '1' : ''); } catch {} this.applyExplode(); this.app?.ui.refreshPanel?.('layers'); }
  // the floor layers again (a tile changed in the plans): placeholder + tiles
  rebuildFloors() {
    if (!this.floorItems) return;
    this.ctx.registry.remove(this.floorItems); this.items = this.items.filter(i => !this.floorItems.includes(i));
    if (this.tiling) this.tiling.items = [];
    this.hatches?.detachAll();
    this.buildFloors();
    this.app?.store && this.ctx.registry.apply(this.app.store.get());
    this.app?.viewer.invalidate();
  }
  // exterior cladding – own category (off): known items only (the street side of the street wall – stone)
  buildCladding() {
    for (const k of this.CL?.kinds || []) {
      const it = this.CL.items.filter(x => x.kind === k.id); if (!it.length) continue;
      if (k.id === 'claddingStone' && this.ctx.data.claddingStone) {   // real stones (src/finishes/stone.js, data/finishes/cladding/stone.json)
        for (const [m, meta, tags] of buildStoneCladding(this, it)) this.add(m, tags, meta);
        continue;
      }
      const pts = [], map = [];
      for (const x of it) { const t = this.wallTris(x, this.D.offset_m * 2, x.z0, x.z1, []); for (const p of t) pts.push(p); for (let i = 0; i < t.length; i += 3) map.push('clad:' + x.owner); }
      const m = this.mesh(pts, map, this.mat(k.color || '#b9ad9a'));
      this.add(m, { floor: 'site', step: 'cladding', layer: k.id }, { name: `${k.label} (חיפויי חוץ)`, kind: 'cladding', id: k.id,
        rows: [['משטחים', it.map(x => x.owner).join(', ')], ['שטח', `${f2(it.reduce((a, x) => a + x.area, 0))} מ"ר`], ['צבע / דגם', 'טרם נקבע – לפי האדריכל']],
        source: it[0].source, note: 'אזורי החיפוי של הבית – לפי האדריכל (data/finishes/cladding/zones.json)' });
    }
  }
  buildLabels() {
    for (const r of this.R.rooms) {
      const ring = r.ringITM; let cx = 0, cy = 0; ring.forEach(([x, y]) => { cx += x; cy += y; }); cx /= ring.length; cy /= ring.length;
      const tl = this.TL.rooms.find(t => t.room === r.key);
      const z = (tl?.finishRel ?? Math.min(...this.P.walls.filter(s => s.room === r.key).map(s => s.z0).concat([0]))) + this.D.roomLabelHeight_m;
      const d = h('div', { class: 'lbl room' + (r.type === 'unknown' ? ' unk' : '') }, `${r.name || 'חדר ללא שם'} · ${TYPE_ROOM_HE[r.type] || r.type} · ${f2(r.area_m2)} מ"ר`);
      const o = new CSS2DObject(d); o.position.set(...this.V(cx, cy, z)); o.userData.annotation = true;
      const g = new THREE.Group(); g.add(o);
      this.add(g, { floor: r.floor, step: 'plaster', layer: 'roomLabels' }, { name: r.name || 'חדר', kind: 'room', pickable: false });
    }
  }

  // ---------------------------------------------------------------- selection
  surfaceAt(hit) { return this.byKey[hit.object.userData.faceMap?.[hit.faceIndex]]; }
  highlight(s) {
    this.sel.clear();
    if (s) {
      const tris = s.cat === 'wall' ? this.wallTris(s, this.D.offset_m * 1.6, s.z0, s.z1, []) : this.surfTris(s, this.D.offset_m * 1.6);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(g, 1), new THREE.LineBasicMaterial({ color: this.D.selectColor, depthTest: false }));
      e.renderOrder = 30; this.sel.add(e);
    }
    this.app?.viewer.invalidate();
  }
  rowsOf(s) {
    const room = this.rooms[s.room], c = this.ctx.coords, ty = this.typeBy[this.typeOf(s)];
    const rows = [['משטח', `${CAT_HE[s.cat]}${s.cat === 'wall' ? (s.side === 'in' ? ' (פנים)' : ` (חוץ – חזית ${FACADE_HE[s.facade] || ''})`) : ''}`],
      ['קומה', FLOOR_HE[s.floor]], ['חדר', room ? `${room.name || 'ללא שם'} (${TYPE_ROOM_HE[room.type]})` : '—'],
      ['סוג טיח', `${ty.label}${this.overridden(s) ? ' · דריסה ידנית' : ' · ברירת מחדל'}`], ['כלל ברירת המחדל', `${this.typeBy[s.defaultType].label} – ${s.typeReason}`]];
    if (s.cat === 'wall') {
      rows.push(['רכיב', `${s.owner} (${({ block: 'בלוקים', concrete: 'בטון', column: 'עמוד' })[s.ownerKind] || s.ownerKind}${s.thickness ? `, ${Math.round(s.thickness * 100)} ס"מ` : ''})`],
        ['אורך × גובה', `${f2(s.length)} × ${f2(s.z1 - s.z0)} מ' (${c.fmtRel(s.z0)} עד ${c.fmtRel(s.z1)})`],
        ['ברוטו / פתחים / נטו', `${f2(s.gross)} / ${f2(s.openingsArea)} / ${f2(s.net)} מ"ר`]);
      if (s.openings.length) rows.push(['פתחים', s.openings.map(o => o.id).join(', ')]);
      if (s.meshV_m || s.meshH_m) rows.push(['רשת פיברגלס', `${f2((s.meshV_m || 0) + (s.meshH_m || 0))} מ"א`]);
      if (s.beads_m) rows.push(['זוויתנים', `${f2(s.beads_m)} מ"א`]);
      if (s.ownerKind === 'concrete' || s.ownerKind === 'column') rows.push(['הכנה', this.T.scratchNote]);
    } else if (s.cat === 'reveal') rows.push(['פתח', `${s.opening} (${s.openingKind}) · רוחב ${f2(s.width)} · גובה ${f2(s.height)} · עומק ${f2(s.depth)} מ'`], ['חלקים', s.quads.map(q => q.part === 'jamb' ? 'צד' : 'משקוף').join(' + ') + ' (בלי אדן)'], ['שטח', `${f2(s.amount)} מ"ר`]);
    else if (s.cat === 'beam' && s.edge) rows.push(['שפת תקרה', `${s.beam} · ${c.fmtRel(s.bottom)} עד ${c.fmtRel(s.top)}`], ['שטח', `${f2(s.amount)} מ"ר`], ['הכנה', this.T.scratchNote]);
    else if (s.cat === 'beam') rows.push(['קורה', `${s.beam}${s.pergola ? ' (פרגולה)' : ''} · ${c.fmtRel(s.bottom)} עד ${c.fmtRel(s.top)}`], ['דפנות / תחתית / ראש', `${f2(s.sides.reduce((a, x) => a + x.area, 0))} / ${f2(s.flats.filter(x => x.part === 'soffit').reduce((a, x) => a + x.area, 0))} / ${f2(s.flats.filter(x => x.part === 'top').reduce((a, x) => a + x.area, 0))} מ"ר`], ['הכנה', this.T.scratchNote]);
    else if (s.cat === 'patch') rows.push(['חלק', ({ side: 'פן אנכי', sill: 'אדן', top: 'ראש / מדף', soffit: 'תחתית' })[s.part] || s.part], ['רכיב', s.owner || '—'], ['שטח', `${f2(s.amount)} מ"ר`],
      ['מפלס', s.vertical ? `${c.fmtRel(s.z0)} עד ${c.fmtRel(s.z1)}` : c.fmtRel(s.z)], ['למה', 'פן חשוף של השלד שאף משטח טיח אחר לא כיסה (בדיקת כיסוי 2 ס"מ – docs/verification/finishes-coverage.md)']);
    else if (s.cat === 'filler') rows.push(['למה', s.typeReason], ['מפלס', `${c.fmtRel(s.z0)} עד ${c.fmtRel(s.z1)}`]);
    else rows.push(['שטח', `${f2(s.amount)} מ"ר`], ['מפלס', c.fmtRel(s.z)]);
    if (s.shift > 0.0005) rows.push(['מישור אחד', `הטיח מוקדם ב-${f2(s.shift * 100)} ס"מ למישור הקיר (טיח עבה במקום המדרגה – ${s.shift > 0.02 ? 'עם רשת' : 'בלי רשת'}; השלד לא שונה)`]);
    rows.push(['פיגום', s.scaffold ? `דורש פיגום (מעל ${this.T.params.scaffoldAbove_m} מ') – ${f2(s.scaffoldArea || 0)} מ"ר מעל הגובה` : 'לא']);
    if (s.status === 'provisional') rows.push(['מעמד', 'זמני – ' + (s.zSource || '')]);
    rows.push(['מפתח', s.key]);
    return rows;
  }
  pick(hit) { const s = this.surfaceAt(hit); if (s) this.showSurface(s); }
  showSurface(s) {
    this.selected = s; this.highlight(s);
    const sel = h('select', { onchange: (e) => this.setType(s, e.target.value) }, [...this.drawn, this.typeBy.none].map(t => { const o = h('option', { value: t.id }, t.label); if (t.id === this.typeOf(s)) o.selected = true; return o; }));
    const extra = h('div', { class: 'plaster-edit' }, h('b', {}, 'שינוי סוג: '), sel,
      this.overridden(s) ? h('button', { class: 'small', onclick: () => this.setType(s, s.defaultType) }, 'חזרה לברירת המחדל') : '',
      h('div', { class: 'muted' }, this.state === 'online' ? 'נשמר במסד הנתונים של הארטיפקט – קלוד יסנכרן לקובץ overrides.json' : 'נשמר בדפדפן הזה'));
    this.app.ui.showInfo({ title: `טיח · ${s.edge ? 'שפת תקרה' : CAT_HE[s.cat]} · ${f2(s.amount)} מ"ר`, rows: this.rowsOf(s), source: s.source, extra });
  }
  // ---------------------------------------------------------------- persistence (artifact db, else this browser)
  saveLocal() { try { localStorage.setItem(LS, JSON.stringify({ live: this.live, prices: this.prices, wp: this.wpH })); } catch {} }
  async connect() {
    const use = window.claude?.use; const db = use ? await use('db').catch(() => null) : null;
    if (!db) return;
    this.col = db.collection('plaster'); this.state = 'online';
    this.col.onSnapshot((snap) => {
      const live = {}; let prices = null, wp = null;
      for (const d of snap.docs) { const x = d.data(); if (x.kind === 'prices') prices = x.prices; else if (x.kind === 'wpHeights') wp = { wet: x.wet, shower: x.shower }; else if (x.key && x.type) live[x.key] = x.type; }
      const changed = JSON.stringify(live) !== JSON.stringify(this.live);
      const wpChanged = wp && JSON.stringify(wp) !== JSON.stringify(this.wpH);
      this.live = live; if (prices) this.prices = prices; if (wp) this.wpH = wp; this.saveLocal();
      if (changed) this.rebuildPlaster();
      if (wpChanged) this.rebuildWaterproofing();
      this.app.ui.refreshPanel('finishes');
    }, () => { this.state = 'local'; });
  }
  async setType(s, ty) {
    if (ty === s.type && this.live[s.key] == null) return;
    this.live[s.key] = ty; this.saveLocal();
    if (this.col) { try { await this.col.doc(hash(s.key)).set({ key: s.key, type: ty, defaultType: s.defaultType, at: new Date().toISOString() }); } catch { this.app.ui.toast('השמירה במסד נכשלה – נשמר בדפדפן'); } }
    this.rebuildPlaster(); this.showSurface(s); this.app.ui.refreshPanel('finishes');
  }
  async setPrice(id, v) {
    if (v === '' || v == null) delete this.prices[id]; else this.prices[id] = +v;
    this.saveLocal();
    if (this.col) { try { await this.col.doc('prices').set({ kind: 'prices', prices: this.prices, at: new Date().toISOString() }); } catch {} }
  }

  async setWp(patch) {   // waterproofing heights (m): { wet, shower } – null = back to the default
    for (const [k, v] of Object.entries(patch)) this.wpH[k] = v == null || v === '' || !(+v >= 0) ? this.wpDef[k] : +(+v).toFixed(3);
    this.saveLocal(); this.rebuildWaterproofing();
    if (this.col) { try { await this.col.doc('wpHeights').set({ kind: 'wpHeights', ...this.wpH, defaults: this.wpDef, at: new Date().toISOString() }); } catch {} }
    this.app?.ui.refreshPanel('finishes'); this.app?.ui.refreshPanel('layers');
  }
  // the waterproofing faces at the current heights: up to finish + height (shower zone / rest), never above the wall face
  wpWalls() {
    return this.P.waterproofing.filter(w => w.kind === 'wall').map(w => {
      const H = w.shower ? this.wpH.shower : this.wpH.wet, z1 = +Math.min(w.faceTop ?? w.z1, (w.finish ?? (w.z1 - w.height_m)) + H).toFixed(3);
      const doors = (w.openings || []).reduce((a, o) => a + Math.max(0, o.s1 - o.s0), 0);
      return { ...w, z1, height_m: H, area: Math.max(0, (w.s1 - w.s0 - doors) * (z1 - w.z0)), label: `איטום ${Math.round(H * 100)} ס"מ`,
        rule: w.shower ? `אזור מקלחת – עד ${H.toFixed(2)} מ' מפני הריצוף` : `${H.toFixed(2)} מ' מפני הריצוף` };
    }).filter(w => w.z1 > w.z0 + 0.001);
  }
  wpAll() { return [...this.wpWalls(), ...this.P.waterproofing.filter(w => w.kind === 'floor')]; }
  rebuildWaterproofing() {
    if (!this.wpItems) return;   // never shown yet: built with the current heights when first switched on
    this.ctx.registry.remove(this.wpItems); this.items = this.items.filter(i => !this.wpItems.includes(i));
    this.buildWaterproofing();
    this.app?.store && this.ctx.registry.apply(this.app.store.get());
    this.app?.viewer.invalidate();
  }

  // ---------------------------------------------------------------- quantities
  totals() {
    const T = { byType: {}, byFloor: {}, byRoom: {}, byFacade: {}, scaffold: {} };
    const add = (o, k, ty, v) => { const x = (o[k] ||= {}); x[ty] = (x[ty] || 0) + v; };
    for (const s of this.surf) {
      const ty = this.typeOf(s);
      T.byType[ty] = (T.byType[ty] || 0) + s.amount;
      add(T.byFloor, s.floor, ty, s.amount);
      if (s.room) add(T.byRoom, s.room, ty, s.amount);
      if (s.cat === 'wall' && s.side === 'out' && s.facade) add(T.byFacade, s.facade, ty, s.amount);
      if (s.scaffoldArea) add(T.scaffold, s.floor, ty, s.scaffoldArea);
    }
    const rev = this.surf.filter(s => s.cat === 'reveal').reduce((a, r) => a + r.amount, 0), beam = this.surf.filter(s => s.cat === 'beam').reduce((a, r) => a + r.amount, 0);
    const mesh = this.P.walls.reduce((a, s) => a + (s.meshV_m || 0) + (s.meshH_m || 0), 0);
    const beads = this.P.walls.reduce((a, s) => a + (s.beads_m || 0), 0) + (this.P.reveals || []).reduce((a, r) => a + (r.beads || 0), 0);
    const wpW = this.wpWalls().reduce((a, w) => a + w.area, 0), wpF = this.P.waterproofing.filter(w => w.kind === 'floor').reduce((a, w) => a + w.area, 0);
    T.extras = { reveals: rev, beams: beam, mesh, beads, waterproofing: wpW + wpF, waterproofWalls: wpW, waterproofFloors: wpF };
    T.floors = Object.fromEntries(this.BU.layers.map(l => [l.id, this.TL.rooms.reduce((a, r) => a + ((r.layers || []).some(x => x.id === l.id) ? r.area : 0), 0)]));
    T.tiling = { area: this.TL.rooms.filter(r => !['court', 'outdoor'].includes(r.roomType)).reduce((a, r) => a + r.area, 0), skirting: this.TL.rooms.reduce((a, r) => a + r.skirting_m, 0) };
    const price = (id) => this.prices[id];
    T.cost = { byType: {}, byFloor: {}, total: 0, missing: [] };
    for (const [ty, v] of Object.entries(T.byType)) { if (price(ty) == null) { if (this.typeBy[ty]?.drawn !== false) T.cost.missing.push(this.typeBy[ty].label); continue; } T.cost.byType[ty] = v * price(ty); T.cost.total += v * price(ty); }
    for (const [fl, o] of Object.entries(T.byFloor)) T.cost.byFloor[fl] = Object.entries(o).reduce((a, [ty, v]) => a + (price(ty) != null ? v * price(ty) : 0), 0);
    for (const [id, v] of [['mesh', mesh], ['beads', beads], ['wetProofing', wpW + wpF]]) { if (price(id) != null) T.cost.total += v * price(id); }
    return T;
  }

  // ---------------------------------------------------------------- layer controls (layers panel: plaster / tiling domains)
  // display only – no quantities or prices here (Avihai 11.11: those are data, tab "נתונים ← טיח, איטום וריצוף")
  controls(groupId) {
    const app = this.app;
    const wrap = h('div', { class: 'finishes ctl' });
    if (groupId === 'plaster') wrap.append(h('p', { class: 'muted' }, 'טיח צמנטי באפור אחד – על כל פני הקירות (בלוק ובטון, פנים וחוץ), קורות ועמודים גלויים, גליפים ותקרות; בלי טיח על רצפות. ' + this.T.scratchNote + '. דריסה: לחיצה על משטח במצב "מידות".'));
    if (groupId === 'tilingInterior' || groupId === 'tilingExterior') {
      const ext = groupId === 'tilingExterior', ids = ext ? ['extFill', 'extProofing', 'extAdhesive', 'extTile'] : ['floorFill', 'floorScreed', 'floorAdhesive', 'floorTile'];
      const defs = Object.fromEntries([...this.BU.layers, ...this.EXL].map(l => [l.id, l]));
      const thk = (id) => { const l = defs[id]; if (l?.thickness_m != null) return `${f2(l.thickness_m * 100)} ס"מ`;
        const rs = ext ? (this.EX?.rooms || []).map(r => r.layers.find(x => x.id === id)).filter(Boolean) : this.TL.rooms.map(r => r.layers?.find(x => x.id === id)).filter(Boolean);
        if (!rs.length) return ''; const mn = Math.min(...rs.map(x => x.min_m ?? x.thickness_m)), mx = Math.max(...rs.map(x => x.max_m ?? x.thickness_m));
        return mn === mx ? `${f2(mn * 100)} ס"מ` : `${f2(mn * 100)} עד ${f2(mx * 100)} ס"מ`; };
      const lay = (on) => { const st = app.store.get(); app.store.set({ layers: { ...st.layers, ...Object.fromEntries(ids.map(i => [i, on])) }, stageIndex: app.data.tags.sequence.length - 1 }, { label: 'layers' }); };
      wrap.append(h('p', { class: 'muted' }, (ext ? 'מעל רצפת הבטון החיצונית: בטון שיפועים → איטום צמנטי → דבק → אריח חוץ. ' : 'מעל היציקה: מילוי סומסום וחול → טיט / מדה → דבק → אריח. ')
          + 'האריח נבחר בתוכניות הריצוף. העוביים זמניים – ' + (ext ? 'open-issues #170, #200' : 'open-issues #163') + '.'),
        h('table', { class: 'kv' }, ids.map(id => h('tr', {}, h('td', {}, h('span', { class: 'sw', style: `display:inline-block;width:12px;height:12px;border:1px solid #888;margin-inline-end:6px;background:${defs[id]?.color || this.D.tilePlaceholderColor || '#fff'}` }), defs[id]?.label || id), h('td', {}, thk(id))))),
        h('div', { class: 'btns' },
          h('button', { class: 'small' + (this.explode ? ' on' : ''), 'data-act': 'explode', title: 'תצוגה בלבד: כל שכבה מוגבהת מעל השכבה שמתחתיה', onclick: () => { if (!this.explode) lay(true); this.setExplode(!this.explode); } }, this.explode ? '↧ להחזיר את השכבות למקום' : '↥ הרחקת שכבות (לראות כל שכבה)'),
          h('button', { class: 'small', onclick: () => lay(true) }, 'כל שכבות ה' + (ext ? 'חוץ' : 'פנים') + ' דלוקות'),
          this.tiling ? h('button', { class: 'small primary', onclick: () => app.ui.openTiles(ext ? 'outdoor' : 'central') }, 'תוכניות ריצוף') : null),
        this.explode ? h('div', { class: 'warn' }, `⚠ הרחקת שכבות פעילה – תצוגה בלבד: כל שכבה מוגבהת ${Math.round((this.D.explodeGap_m ?? 0.12) * 100)} ס"מ מעל השכבה שמתחתיה (פנים וחוץ). המיקום האמיתי – בכיבוי.`) : null);
    }
    if (groupId === 'waterproofingGroup') {   // the wet-room waterproofing heights (defaults – provisional)
      const inp = (k, unit, step) => h('input', { type: 'number', min: 0, step, class: 'price wp-h', 'data-k': k,
        value: unit === 'cm' ? Math.round(this.wpH[k] * 100) : this.wpH[k], onchange: (e) => this.setWp({ [k]: e.target.value === '' ? null : unit === 'cm' ? +e.target.value / 100 : +e.target.value }) });
      const dflt = this.wpH.wet === this.wpDef.wet && this.wpH.shower === this.wpDef.shower;
      wrap.append(h('div', { class: 'wp-ctl' }, h('b', {}, 'גובה האיטום בחדרים הרטובים'),
        h('div', { class: 'row' }, h('span', {}, 'הגבהה על הקירות (ס"מ):'), inp('wet', 'cm', 1)),
        h('div', { class: 'row' }, h('span', {}, "קירות המקלחת (מ'):"), inp('shower', 'm', 0.05)),
        h('div', { class: 'btns' }, h('button', { class: 'small', disabled: dflt, onclick: () => this.setWp({ wet: null, shower: null }) }, `ברירת מחדל (${Math.round(this.wpDef.wet * 100)} ס"מ / ${f2(this.wpDef.shower)} מ')`)),
        h('div', { class: 'warn' }, '⚠ ברירות מחדל זמניות – לא נסגרו סופית (open-issues #166). אזור המקלחת – ±0.9 מ\' סביב נקודת המקלחת (#156).'),
        h('div', { class: 'muted' }, `רצפה: כל רצפת החדר. ${this.state === 'online' ? 'נשמר במסד הארטיפקט.' : 'נשמר בדפדפן הזה.'}`)));
    }
    // interior view: one floor, horizontal cut above its floor, no ceilings above
    const fls = ['unit', 'ground', 'first', 'roof'];
    const lvl = { unit: -2.6, ground: 0, first: 3.85, roof: 6.9 };
    wrap.append(h('div', { class: 'btns' }, h('span', { class: 'muted' }, 'מבט פנימי:'),
      fls.map(fl => h('button', { class: 'small', onclick: () => {
        const floors = Object.fromEntries(Object.entries(app.store.get().floors).map(([k, v]) => [k, { ...v, visible: k === fl }]));
        app.store.set({ floors, section: { ...app.store.get().section, hOn: true, hideBeams: true, hLevel: +(lvl[fl] + this.D.interiorCutAbove_m).toFixed(2) } }, { label: 'interior' });
      } }, FLOOR_HE[fl])),
      h('button', { class: 'small', onclick: () => {
        const floors = Object.fromEntries(Object.entries(app.store.get().floors).map(([k, v]) => [k, { ...v, visible: true }]));
        app.store.set({ floors, section: { ...app.store.get().section, hOn: false } }, { label: 'interior' });
      } }, 'הכול')));
    return wrap;
  }

  // ---------------------------------------------------------------- panel (tab "נתונים ← טיח, איטום וריצוף"): quantities, prices, rooms, Excel
  panel(ui) {
    const app = this.app, s = app.store.get(), T = this.totals();
    const setLayers = (patch) => app.store.set({ layers: { ...app.store.get().layers, ...patch } }, { label: 'layers' });
    const wrap = h('div', { class: 'finishes' });
    wrap.append(h('p', { class: 'muted' }, 'כמויות נגזרות מהגיאומטריה של המודל (קירות, פתחים, תקרות, קורות). הצגה / הסתרה של הטיח, האיטום והריצוף – ב"תצוגה".'));
    // legend + quantities + prices
    const priceIn = (id) => h('input', { type: 'number', min: 0, step: 1, class: 'price', placeholder: '₪', value: this.prices[id] ?? '', onchange: (e) => { this.setPrice(id, e.target.value); ui.refreshPanel('finishes'); } });
    const scaf = (ty) => Object.values(T.scaffold).reduce((a, o) => a + (o[ty] || 0), 0);
    // the wet-room waterproofing heights: their panel (old layers tab) is gone since 12.12.2026, so they are set here
    wrap.append(h('details', { class: 'grp' }, h('summary', {}, 'גובה איטום בחדרים רטובים'), this.controls('waterproofingGroup').querySelector('.wp-ctl')));
    wrap.append(h('h4', {}, 'מקרא וכמויות'), h('table', { class: 'qty' },
      h('tr', {}, h('th', {}, ''), h('th', {}, 'סוג'), h('th', {}, 'נטו מ"ר'), h('th', {}, 'מזה בפיגום'), h('th', {}, 'מחיר ליח\''), h('th', {}, 'עלות')),
      this.types.map(t => {
        const lid = 'plaster_' + t.id, on = s.layers[lid] !== false;
        return h('tr', {}, h('td', {}, t.drawn === false ? h('i', { class: 'swc off', title: 'לא מוצג כטיח' }) : h('i', { class: 'swc', style: `background:${t.color}`, title: on ? 'מוצג (לשונית שכבות)' : 'כבוי (לשונית שכבות)' })),
          h('td', { title: `${t.applies} · שכבות: ${t.layers.join(' + ') || '—'}` }, t.label), h('td', {}, f2(T.byType[t.id] || 0)), h('td', {}, f2(scaf(t.id))),
          h('td', {}, priceIn(t.id)), h('td', {}, T.cost.byType[t.id] != null ? f2(T.cost.byType[t.id]) : '—'));
      }),
      [['wetProofing', this.T.waterproofing.label, T.extras.waterproofing, 'מ"ר'], ['mesh', 'רשת פיברגלס (בלוק / בטון)', T.extras.mesh, 'מ"א'], ['beads', 'פינות מגן (זוויתנים)', T.extras.beads, 'מ"א']]
        .map(([id, label, v, u]) => h('tr', {}, h('td', {}, id === 'wetProofing' ? h('i', { class: 'swc', style: `background:${this.T.waterproofing.colorWall}` }) : ''), h('td', {}, label), h('td', {}, `${f2(v)} ${u === 'מ"א' ? 'מ"א' : ''}`), h('td', {}, ''),
          h('td', {}, priceIn(id)), h('td', {}, this.prices[id] != null ? f2(v * this.prices[id]) : '—'))),
      h('tr', { class: 'tot' }, h('td', {}, ''), h('td', {}, 'סה"כ עלות'), h('td', {}, ''), h('td', {}, ''), h('td', {}, ''), h('td', {}, T.cost.total ? f2(T.cost.total) + ' ₪' : '—'))));
    wrap.append(h('div', { class: 'muted' }, `כולל גליפים ${f2(T.extras.reveals)} מ"ר וקורות גלויות ${f2(T.extras.beams)} מ"ר.`));
    if (T.cost.missing.length) wrap.append(h('div', { class: 'muted' }, 'חסר מחיר: ' + T.cost.missing.join(', ')));
    // by floor
    wrap.append(h('h4', {}, 'לפי קומה (מ"ר)'), h('table', { class: 'qty' },
      h('tr', {}, h('th', {}, 'קומה'), this.types.filter(t => T.byType[t.id]).map(t => h('th', {}, t.label)), h('th', {}, 'עלות')),
      Object.entries(T.byFloor).map(([fl, o]) => h('tr', {}, h('td', {}, FLOOR_HE[fl]), this.types.filter(t => T.byType[t.id]).map(t => h('td', {}, o[t.id] ? f2(o[t.id]) : '')), h('td', {}, T.cost.byFloor[fl] ? f2(T.cost.byFloor[fl]) : '—')))));
    wrap.append(h('h4', {}, 'טיח חוץ לפי חזית (מ"ר)'), h('table', { class: 'qty' },
      Object.entries(T.byFacade).sort().map(([fc, o]) => h('tr', {}, h('td', {}, FACADE_HE[fc]), h('td', {}, Object.entries(o).map(([ty, v]) => `${this.typeBy[ty].label}: ${f2(v)}`).join(' · '))))));
    wrap.append(h('h4', {}, 'שכבות רצפה'), h('table', { class: 'qty' }, this.BU.layers.map(l => h('tr', {}, h('td', {}, l.color ? h('i', { class: 'swc', style: `background:${l.color}` }) : h('i', { class: 'swc off' })),
        h('td', {}, l.label), h('td', {}, `${f2(T.floors[l.id] || 0)} מ"ר`), h('td', {}, l.thickness_m != null ? `${f2(l.thickness_m * 100)} ס"מ` : 'השארית'), h('td', { class: 'muted' }, l.status === 'placeholder' ? 'מקום שמור' : 'עובי זמני')))),
      h('div', { class: 'muted' }, `פנלים: ${f2(T.tiling.skirting)} מ"א · סוג אריח וגובה חיפוי – טרם הוחלטו · ${this.BU._wetProofingOn}`));
    // rooms
    wrap.append(h('h4', {}, 'לפי חדר'), h('table', { class: 'qty' },
      h('tr', {}, h('th', {}, 'קומה'), h('th', {}, 'חדר'), h('th', {}, 'סוג'), h('th', {}, 'רצפה מ"ר'), h('th', {}, 'טיח מ"ר')),
      this.R.rooms.map(r => { const o = T.byRoom[r.key] || {}; const tl = this.TL.rooms.find(x => x.room === r.key);
        return h('tr', {}, h('td', {}, FLOOR_HE[r.floor]), h('td', { title: r.key }, r.name || 'ללא שם'), h('td', { class: r.type === 'unknown' ? 'warn' : '' }, TYPE_ROOM_HE[r.type]),
          h('td', {}, f2(tl?.area || 0)), h('td', {}, Object.entries(o).map(([ty, v]) => `${this.typeBy[ty].label} ${f2(v)}`).join(' · '))); })));
    const nOv = this.surf.filter(x => this.overridden(x)).length;
    wrap.append(h('div', { class: 'btns' }, h('button', { onclick: () => this.exportXlsx() }, '⬇ ייצוא ל-Excel (xlsx)'),
      h('span', { class: 'muted' }, `${this.surf.length} משטחים · ${nOv} דריסות · ${this.state === 'online' ? 'השינויים נשמרים במסד הארטיפקט' : 'השינויים נשמרים בדפדפן הזה'}`)));
    return wrap;
  }

  // ---------------------------------------------------------------- Excel export (SheetJS, vendor/xlsx)
  async loadXlsx() {
    if (window.XLSX) return window.XLSX;
    await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'vendor/xlsx/xlsx.mini.min.js'; sc.onload = res; sc.onerror = rej; document.head.append(sc); });
    return window.XLSX;
  }
  async exportXlsx() {
    let X; try { X = await this.loadXlsx(); } catch { this.app.ui.toast('טעינת ספריית האקסל נכשלה'); return; }
    const T = this.totals(), wb = X.utils.book_new();
    const sheet = (name, rows) => { const ws = X.utils.aoa_to_sheet(rows); ws['!cols'] = rows[0].map(() => ({ wch: 16 })); ws['!views'] = [{ RTL: true }]; X.utils.book_append_sheet(wb, ws, name); };
    const tl = (id) => this.typeBy[id]?.label || id;
    sheet('סיכום', [['סוג', 'כמות', 'יחידה', 'מזה בפיגום', 'מחיר ליחידה', 'עלות'],
      ...this.types.map(t => [t.label, +(T.byType[t.id] || 0).toFixed(2), 'מ"ר', +Object.values(T.scaffold).reduce((a, o) => a + (o[t.id] || 0), 0).toFixed(2), this.prices[t.id] ?? '', T.cost.byType[t.id] != null ? +T.cost.byType[t.id].toFixed(2) : '']),
      [this.T.waterproofing.label, +T.extras.waterproofing.toFixed(2), 'מ"ר', '', this.prices.wetProofing ?? '', this.prices.wetProofing != null ? +(T.extras.waterproofing * this.prices.wetProofing).toFixed(2) : ''],
      ['מזה גליפים (כלול בסוגים)', +T.extras.reveals.toFixed(2), 'מ"ר'], ['מזה קורות גלויות (כלול בסוגים)', +T.extras.beams.toFixed(2), 'מ"ר'],
      ['רשת פיברגלס', +T.extras.mesh.toFixed(2), 'מ"א', '', this.prices.mesh ?? '', this.prices.mesh != null ? +(T.extras.mesh * this.prices.mesh).toFixed(2) : ''],
      ['פינות מגן', +T.extras.beads.toFixed(2), 'מ"א', '', this.prices.beads ?? '', this.prices.beads != null ? +(T.extras.beads * this.prices.beads).toFixed(2) : ''],
      ['סה"כ', '', '', '', '', +T.cost.total.toFixed(2)],
      [], ...this.BU.layers.map(l => [l.label, +(T.floors[l.id] || 0).toFixed(2), 'מ"ר', l.thickness_m != null ? `${l.thickness_m * 100} ס"מ – ${l.status === 'placeholder' ? 'מקום שמור' : 'זמני'}` : 'השארית – זמני']),
      ['פנלים', +T.tiling.skirting.toFixed(2), 'מ"א'], [], [this.T.scratchNote]]);
    sheet('לפי קומה', [['קומה', ...this.types.map(t => t.label), 'עלות'], ...Object.entries(T.byFloor).map(([fl, o]) => [FLOOR_HE[fl], ...this.types.map(t => +(o[t.id] || 0).toFixed(2)), +(T.cost.byFloor[fl] || 0).toFixed(2)])]);
    sheet('חוץ לפי חזית', [['חזית', ...this.types.map(t => t.label)], ...Object.entries(T.byFacade).map(([fc, o]) => [FACADE_HE[fc], ...this.types.map(t => +(o[t.id] || 0).toFixed(2))])]);
    sheet('לפי חדר', [['קומה', 'חדר', 'סוג חדר', 'רצפה מ"ר', ...this.types.map(t => t.label)], ...this.R.rooms.map(r => { const o = T.byRoom[r.key] || {}; return [FLOOR_HE[r.floor], r.name || r.key, TYPE_ROOM_HE[r.type], +(this.TL.rooms.find(x => x.room === r.key)?.area || 0).toFixed(2), ...this.types.map(t => +(o[t.id] || 0).toFixed(2))]; })]);
    sheet('משטחים', [['מפתח', 'קומה', 'משטח', 'צד', 'חזית', 'חדר', 'רכיב', 'סוג', 'ברירת מחדל', 'דריסה', 'אורך', 'מגובה', 'עד גובה', 'ברוטו', 'פתחים', 'נטו', 'פיגום', 'שטח בפיגום', 'רשת מ"א', 'זוויתנים מ"א'],
      ...this.surf.map(s => [s.key, FLOOR_HE[s.floor], CAT_HE[s.cat], s.side === 'in' ? 'פנים' : s.side === 'out' ? 'חוץ' : '', FACADE_HE[s.facade] || '', this.rooms[s.room]?.name || '', s.owner || s.slab || s.opening || s.beam || '', tl(this.typeOf(s)), tl(s.defaultType), this.overridden(s) ? 'כן' : '',
        s.length ?? s.width ?? '', s.z0 ?? s.z ?? s.bottom, s.z1 ?? s.top ?? '', s.gross ?? s.amount, s.openingsArea ?? 0, +s.amount.toFixed(3), s.scaffold ? 'כן' : '', s.scaffoldArea || 0, +((s.meshV_m || 0) + (s.meshH_m || 0)).toFixed(3), s.beads_m || 0])]);
    sheet('גליפים', [['פתח', 'סוג', 'קומה', 'רוחב', 'גובה', 'עומק', 'חלקים', 'שטח', 'זוויתנים'], ...(this.P.reveals || []).map(r => [r.opening, r.openingKind, FLOOR_HE[r.floor], r.width, r.height, r.depth, r.quads.map(q => q.part).join('+'), r.area, r.beads])]);
    sheet('קורות', [['קורה', 'קומה', 'תחתית', 'ראש', 'פרגולה', 'שטח', 'סוג'], ...(this.P.beams || []).map(b => [b.beam, FLOOR_HE[b.floor], b.bottom, b.top, b.pergola ? 'כן' : '', b.area, tl(this.typeOf(b))])]);
    sheet('איטום', [['קומה', 'חדר', 'רכיב', 'כלל', 'מגובה', 'עד גובה', 'שטח'], ...this.wpAll().map(w => [FLOOR_HE[w.floor], this.rooms[w.room]?.name || w.room, w.owner || 'רצפה', w.rule, w.z0 ?? w.z, w.z1 ?? '', w.area])]);
    sheet('רצפות', [['קומה', 'חדר', 'סוג חדר', 'שטח מ"ר', 'פנלים מ"א', 'פני בטון', 'פני ריצוף', ...this.BU.layers.map(l => l.label + " (מ')"), 'סוג אריח'],
      ...this.TL.rooms.map(r => [FLOOR_HE[r.floor], r.zoneName || this.rooms[r.room]?.name || r.roomName || r.room, TYPE_ROOM_HE[r.roomType], r.area, r.skirting_m, r.slabTop ?? '', r.finishRel ?? '', ...this.BU.layers.map(l => (r.layers || []).find(x => x.id === l.id)?.thickness_m ?? ''), this.tiling?.choice[r.room] ? `${this.tiling.sizeOf(this.tiling.choice[r.room]).label} ${this.tiling.finBy[this.tiling.choice[r.room].finish]?.label || ''}` : 'טרם הוחלט'])]);
    const name = 'plaster-tiling-5187.xlsx';
    const buf = X.write(wb, { type: 'array', bookType: 'xlsx' });
    const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    // inside claude.ai the frame cannot download directly: the downloads capability asks the viewer to save
    const dl = window.claude?.use ? await window.claude.use('downloads').catch(() => null) : null;
    if (dl) { try { await dl.save({ filename: name, data: blob }); } catch (e) { this.app.ui.toast(e?.code === 'declined' ? 'הייצוא בוטל' : 'הייצוא נכשל'); } return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  attach(app) { this.app = app; this.connect(); this.tiling?.connect(app); this.pool?.connect(app); app.registry.onChange(() => this.syncOverhead());
  }
}
