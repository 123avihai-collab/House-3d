import * as THREE from 'three';

// Putty (שפכטל) before the paint (Avihai 25.12.2026): over the interior plaster of walls, ceilings, reveals and beams, and over the gypsum
// of the dropped ceilings with its taped joints. Two layers: "puttyWalls", "puttyGypsum". Nothing is measured here: the sheets are the
// surfaces of the plaster (data/finishes/plaster/surfaces.json) down from the gypsum, and the boards of dropped-ceiling-build.json.
// Not in the wet rooms (their walls get slabs). Look and rules: data/finishes/putty.json.
const inRing = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
const area = (p) => { let a = 0; for (let i = 0; i < p.length; i += 3) { const u = p[i + 1].map((v, k) => v - p[i][k]), w = p[i + 2].map((v, k) => v - p[i][k]); a += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2; } return a; };
const FL = { unit: 'יחידת דיור', ground: 'קרקע', first: "קומה א'", roof: 'גג' };

export class Putty {
  constructor(F) { this.F = F; this.C = F.ctx.data.putty; this.boards = Object.values(F.ctx.data.droppedBuild?.areas || {}).flatMap(a => a.boards); this.over = []; this.gyp = []; this.items = []; this.m2 = {}; }
  mat(glow) {
    const F = this.F, C = this.C, lib = F.ctx.materials;
    if (glow) return F.mat(C.color, { emissive: new THREE.Color(C.color), emissiveIntensity: C.gypsumGlow, polygonOffsetUnits: C.pull });
    const m = F.plasterMat({ id: 'putty', material: C.material, color: C.color }); m.polygonOffsetUnits = C.pull; return m;
  }
  // what is left of a vertical face under the gypsum in front of it: the strips that the gypsum hides, as holes
  hidden(s) {
    const [ax, ay] = s.a, dx = s.b[0] - ax, dy = s.b[1] - ay, L = Math.hypot(dx, dy), n = Math.max(1, Math.ceil(L / this.C.sample_m)), out = [];
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, h = this.under(ax + dx * t + s.normal[0] * this.C.probe_m, ay + dy * t + s.normal[1] * this.C.probe_m, s.z0, s.z1);
      if (h == null) continue;
      const u0 = i ? L * i / n : -1, u1 = i < n - 1 ? L * (i + 1) / n : L + 1, q = out.at(-1);
      if (q && q.z0 === h && Math.abs(q.s1 - u0) < 1e-6) q.s1 = u1; else out.push({ s0: u0, s1: u1, z0: h, z1: s.z1 + 1 });
    }
    return out;
  }
  // the level of the gypsum over a point, when it hides something between z0 and z1 (board.h: its underside, board.z: the concrete above it)
  under(x, y, z0, z1) { let h = null; for (const b of this.boards) if (b.h < z1 && z0 < b.z - this.C.slabTol_m && inRing(b.ringITM, x, y) && !(b.holesITM || []).some(r => inRing(r, x, y)) && (h == null || b.h < h)) h = b.h; return h; }
  face(s) { return this.F.wallTris(s, this.off, s.z0, s.z1, [...(s.openings || []), ...(s.cuts || []), ...this.hidden(s)]); }
  flat(ring, holes, z, up) { const c = ring.reduce((a, p) => [a[0] + p[0] / ring.length, a[1] + p[1] / ring.length], [0, 0]); return this.under(...c, z, z + 0.001) != null ? [] : this.F.ringTris(ring, holes || [], up ? z + this.off : z - this.off); }
  tris(s) {
    if (s.hidden) return [];
    if (s.cat === 'reveal') return s.quads.flatMap(q => this.F.quadTris(q.q));
    if (s.cat === 'beam') return [...s.sides.filter(x => !x.hidden).flatMap(x => this.face(x)), ...s.flats.flatMap(x => this.flat(x.ringITM, x.holesITM, x.z, x.part !== 'soffit'))];
    if (s.cat === 'ceiling') return this.F.ringTris(s.ringITM, s.holesITM, s.z - this.off);
    if (s.cat === 'wall' || s.cat === 'filler' || (s.cat === 'patch' && s.vertical)) return this.face(s);
    if (s.cat === 'patch') return this.flat(s.ringITM, s.holesITM, s.z, s.up);
    return [];
  }
  build() {
    const F = this.F, groups = {}; this.off = F.D.offset_m + this.C.drawOffset_m;
    for (const s of F.surf) {
      if (!this.C.over.includes(F.typeOf(s))) continue;
      const g = groups[s.floor + (s.variant ? `|${s.variant.change}:${s.variant.show}` : '')] ||= { fl: s.floor, variant: s.variant, pts: [], over: {} }, o = F.overheadOf(s), t = this.tris(s);
      (o ? (g.over[o.key] ||= { ...o, pts: [] }) : g).pts.push(...t);
      if (s.cat !== 'filler' && !s.variant && !s.partition) { const all = area(F.surfTris(s, this.off)); if (all) this.m2[s.floor] = (this.m2[s.floor] || 0) + (s.net ?? s.amount) * Math.min(1, area(t) / all); }   // the amount of the plaster, less what is over the gypsum
    }
    for (const g of Object.values(groups)) {
      const m = F.mesh(g.pts, null, this.mat());
      for (const o of Object.values(g.over)) if (o.pts.length) { const c = F.mesh(o.pts, null, m.material); c.userData.overhead = o; m.add(c); this.over.push(c); }
      this.items.push(F.add(m, { floor: g.fl, step: 'finishes', layer: 'puttyWalls' }, { name: `שפכטל על טיח: ${FL[g.fl] || g.fl}`, kind: 'putty', id: 'PT-' + g.fl + (g.variant ? '-' + g.variant.change + '-' + g.variant.show : ''), status: 'provisional', pickable: true, ...(g.variant ? { variant: g.variant } : {}),
        rows: [['שטח', `כ-${Math.round(this.m2[g.fl] || 0)} מ"ר, קירות ותקרות`], ['הסדר', this.C.order], ['איפה לא', this.C.notIn]], source: this.C.source, note: this.C.note }));
    }
  }
  buildGypsum() {
    const F = this.F, d = this.C.gypsumOffset_m;
    for (const [k, A] of Object.entries(F.ctx.data.droppedBuild.areas)) {
      const p = []; for (const x of A.boards) p.push(...F.ringTris(x.ringITM, x.holesITM, x.h - d));
      for (const s of A.skirts) { const q = [F.V(...s.a, s.z0 - d), F.V(...s.b, s.z0 - d), F.V(...s.b, s.z1), F.V(...s.a, s.z1)]; p.push(q[0], q[1], q[2], q[0], q[2], q[3]); }
      const m = F.mesh(p, null, this.mat(true)), g = new THREE.Group(); m.userData.dropZ = true; g.add(m);
      this.gyp.push({ z: Math.min(...A.boards.map(x => x.z)), m });
      this.items.push(F.add(g, { floor: A.floor, step: 'finishes', layer: 'puttyGypsum' }, { name: `שפכטל על גבס: ${A.name}`, kind: 'putty', id: 'PTG-' + k, status: 'provisional', pickable: true,
        rows: [['שטח', `${area(p).toFixed(1)} מ"ר`], ['חיבורי לוחות', `${A.seams.reduce((a, s) => a + Math.hypot(s[2] - s[0], s[3] - s[1]), 0).toFixed(0)} מ' סרט, ועוד המפגש עם הקירות`], ['הסדר', this.C.gypsumOrder]], source: this.C.source, note: this.C.note }));
    }
  }
  // the gypsum putty goes with its boards
  sync(cut, slabOn, boardsOn) { for (const s of this.gyp) s.m.visible = boardsOn && cut > s.z + 0.003 && slabOn(s.z); }
  rebuild() { const reg = this.F.ctx.registry, old = this.items.filter(i => i.tags.layer === 'puttyWalls'); if (!old.length) return; reg.remove(old); this.items = this.items.filter(i => !old.includes(i)); this.F.items = this.F.items.filter(i => !old.includes(i)); this.over = []; this.m2 = {}; this.build(); }
}
