import * as THREE from 'three';
import { beamSpec, pileSpec, columnSpec, wallSpec, slabSpec, buildSteel, concreteGeo } from '../plans/rebar3d.js';

// "מבפנים" (Avihai 22.12.2026: "הייתי רוצה לראות איך הוא נראה מבפנים"): the clicked element alone in the middle of the screen, its concrete
// see-through and the steel of the constructor's sheets inside it, at its true place and size. The steel comes from the element records of
// plans.html (data/plans/*.json), loaded on first use; an element with no steel on its sheet says so – nothing is made up here.
const LAYERS = /^(piles|pileCaps|slabs|groundBeams|groundFloorBeams|ceilingBeams|groundCeilingBeams|roofCeilingBeams|basementWalls|groundWalls|firstWalls|roofWalls|groundColumns|firstColumns|groundSlab|groundOutdoorSlabs|groundMamad|groundCeiling|firstCeiling|perimeterFootings)$/;
const mean = (r) => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];

export class InsideTool {
  constructor(app) {
    this.app = app; this.on = false; this.C = app.display.inside;
    app.registry.onChange(() => { if (this.on) this.close(false); });   // a layer / floor / step was switched: back to the house
  }
  possible(comp) { return !!comp?.meta.id && LAYERS.test(comp.tags.layer) && comp.meta.kind !== 'ghost'; }
  async load() {
    const get = async (f) => { const r = await fetch(`data/plans/${f}.json`); if (!r.ok) throw new Error(f); return r.json(); };
    return (this.data ||= Promise.all([get('floors'), get('k400')]).catch((e) => { this.data = null; throw e; }));
  }
  // element record + its steel in the element's own frame + where that frame stands in the scene
  // walls cast as one body: the steel of every part, in the frame of the first
  async findParts(comp) {
    const rs = (await Promise.all(comp.meta.parts.map(id => this.find(comp, id)))).filter(r => r?.spec); if (!rs.length) return null;
    const o = rs[0].pos, up = (p, d) => [p[0] + d.x, p[1] + d.y, p[2] + d.z], S = { bars: [], loops: [], helix: [], notes: [] };
    for (const r of rs) {
      const d = r.pos.clone().sub(o);
      for (const b of r.spec.bars) S.bars.push({ ...b, a: up(b.a, d), b: up(b.b, d), H: r.clip + d.y });
      for (const l of r.spec.loops) S.loops.push({ ...l, at: l.at.map(p => up(p, d)) });
      S.notes.push(...(r.spec.notes || []));
    }
    return { rec: { rebar: rs.flatMap(r => r.rec.rebar || []) }, spec: { ...S, notes: [...new Set(S.notes)] }, pos: o, rotY: 0, src: rs[0].src, clip: rs[0].clip, dir: rs[0].dir };
  }
  async find(comp, part) {
    if (comp.meta.parts && !part) return this.findParts(comp);
    const [F, K] = await this.load(), id = String(part || comp.meta.id), { layer, floor } = comp.tags, { coords } = this.app;
    const all = F.floors.flatMap(f => f.elements), at = (E, N, rel, rotY = 0) => ({ pos: coords.toLocal(E, N, coords.H0 + rel), rotY });
    if (layer === 'piles') { const p = K.piles.find(x => x.id === id); return p && { rec: p, spec: pileSpec(p, K.pileDetail), ...at(p.E, p.N, p.headRel), src: 'K-400' }; }
    if (layer === 'pileCaps') { const c = K.pileCaps.find(x => x.id === id); return c && { rec: c, src: 'K-400' }; }
    if (layer === 'perimeterFootings') { const f = K.footings.find(x => x.id === id); return f && { rec: f, src: 'K-400' }; }
    const kind = /Beams$/.test(layer) ? 'beam' : /Columns$/.test(layer) ? 'column' : /Walls$/.test(layer) ? 'wall' : 'slab';
    const e = all.find(x => x.kind === kind && (kind === 'column' ? x.id === `${id}@${floor}` : x.id === id)); if (!e) return null;
    const src = e.rebarSheet;
    if (kind === 'beam') {
      const [a, b] = e.axis;
      return { rec: e, spec: beamSpec(e, F.cover_m.value), ...at(a[0], a[1], e.bottomRel, Math.atan2(b[1] - a[1], b[0] - a[0])), src, dir: [b[0] - a[0], -(b[1] - a[1])] };
    }
    if (kind === 'column') {
      // the long side of the section on the plan gives the turn of the column
      const r = e.ring, [cx, cy] = mean([...new Map(r.map(p => [p.join(), p])).values()]); let best = [0, 1, 0];
      for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L > best[2]) best = [q[0] - p[0], q[1] - p[1], L]; }
      const u = [best[0] / best[2], best[1] / best[2]], ext = (d) => { const v = r.map(p => p[0] * d[0] + p[1] * d[1]); return Math.max(...v) - Math.min(...v); };
      const [a] = e.size_cm.map(v => v / 100), eu = ext(u), ev = ext([-u[1], u[0]]), x = Math.abs(eu - a) <= Math.abs(ev - a) ? u : [-u[1], u[0]];
      const mid = (d) => { const v = r.map(p => p[0] * d[0] + p[1] * d[1]); return (Math.max(...v) + Math.min(...v)) / 2; }, y = [-x[1], x[0]], mx = mid(x), my = mid(y);
      return { rec: e, spec: columnSpec(e, F.lap_d.value), ...at(x[0] * mx + y[0] * my, x[1] * mx + y[1] * my, e.bottomRel, Math.atan2(x[1], x[0])), src, centre: [cx, cy] };
    }
    if (kind === 'wall') { const [E, N] = mean(e.rings[0]), [a, b] = e.axis; return { rec: e, spec: wallSpec(e, F.lap_d.value, E, N, (k, i) => all.find(x => x.kind === k && x.id === i)), ...at(E, N, e.bottomRel), src, clip: e.cage ? 0 : e.height_m, dir: [b[0] - a[0], -(b[1] - a[1])] }; }
    const [E, N] = mean(e.ring); return { rec: e, spec: slabSpec(e, F.cover_m.value, E, N), ...at(E, N, e.bottomRel), src, flat: true };
  }
  // -> { steel: true / false, lines: [text], notes: [text], src } ; the scene changes only when there is steel to show
  async open(comp) {
    const { app, C } = this, R = await this.find(comp); this.close(false);
    const rows = R?.rec.rebar || [], sheet = rows.filter(r => r.status !== 'provisional' && r.dia).map(r => r.desc), est = rows.filter(r => r.status === 'provisional' && r.dia).map(r => r.desc);
    const out = { steel: false, lines: [...new Set(sheet)], est: [...new Set(est)], notes: R?.spec?.notes || [], src: R?.src };
    if (!R?.spec || !(R.spec.bars.length || R.spec.loops.length || R.spec.helix.length)) return out;
    app.tools.inspect.clear(); if (app.nav.plan) app.nav.planView(false);
    const v = app.viewer, g = this.group = new THREE.Group(); this.own = [];
    const own = (x) => { this.own.push(x); return x; };
    // concrete: the element's own geometry (openings, joints), see-through
    const ghost = own(new THREE.MeshBasicMaterial({ color: '#dfe6ec', transparent: true, opacity: C.concreteOpacity, depthWrite: false, side: THREE.BackSide }));   // the far faces only: the steel in front of them stays sharp
    const line = own(new THREE.LineBasicMaterial({ color: C.edgeColor })), body = [];
    comp.object.updateWorldMatrix(true, true);
    comp.object.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || !o.visible || o.userData.sectionCap || o.userData.annotation || !o.geometry.attributes.position) return;
      const m = new THREE.Mesh(o.geometry, ghost); m.matrixAutoUpdate = false; m.matrix.copy(o.matrixWorld); g.add(m); body.push(m);
      const e = new THREE.LineSegments(own(new THREE.EdgesGeometry(o.geometry, 25)), line); e.matrixAutoUpdate = false; e.matrix.copy(o.matrixWorld); g.add(e);
    });
    g.updateMatrixWorld(true);
    const box = new THREE.Box3(); for (const m of body) box.expandByObject(m);
    const frame = new THREE.Group(); frame.position.copy(R.pos); frame.rotation.y = R.rotY; frame.updateMatrixWorld(true);
    if (R.clip) { ghost.side = THREE.DoubleSide; R.spec.bars = this.clip(R.spec.bars, body, frame, R.clip); ghost.side = THREE.BackSide; }   // the rays need both faces, near and far
    // what the wall is cast on, when the sheet gives its bars together with it (context); red = concrete that no sheet gives
    for (const c of R.spec.concrete || []) {
      if (!c.ctx && !c.est) continue;
      const geo = own(concreteGeo(THREE, c)), m = new THREE.Mesh(geo, c.est ? own(new THREE.MeshBasicMaterial({ color: C.estColor, transparent: true, opacity: C.estOpacity, depthWrite: false, side: THREE.DoubleSide })) : ghost), e = new THREE.LineSegments(own(new THREE.EdgesGeometry(geo, 25)), c.est ? own(new THREE.LineBasicMaterial({ color: C.estColor })) : line);
      frame.add(m, e); box.expandByObject(m);
    }
    const mats = {}, mat = (r) => (mats[r] ||= own(new THREE.MeshStandardMaterial({ color: C.colors[r] || C.colors.long, roughness: 0.5, metalness: 0.2 })));
    const S = buildSteel(THREE, R.spec, mat, mat); this.pick = S.pick; S.root.traverse(o => { if (o.geometry) own(o.geometry); }); frame.add(S.root); g.add(frame);
    // the element alone: everything else is hidden until the way back (registry.apply restores it)
    for (const it of app.registry.items) it.object.visible = false;
    document.body.classList.add('inside'); this.icon = app.frame.icon.visible; app.frame.icon.visible = false;
    this.ao = v.gtao.enabled; v.gtao.enabled = false; this.planes = v.renderer.clippingPlanes; v.renderer.clippingPlanes = [];
    v.scene.add(g); this.view = [v.controls.target.clone(), v.camera.position.clone()]; this.on = true; this.comp = comp;
    this.fit(box, R); out.steel = true; out.bars = R.spec.bars.length;
    return out;
  }
  // wall bars are laid out on the plan outline over the full height: only the parts inside the drawn concrete stay (door / window openings);
  // a bar that reaches the top of the wall keeps its lap above it
  clip(bars, body, frame, H0) {
    const ray = new THREE.Raycaster(), out = [], A = new THREE.Vector3(), B = new THREE.Vector3(), n = new THREE.Vector3(), PAD = 0.5;
    for (const b of bars) {
      const H = b.H ?? H0, top = Math.max(b.a[1], b.b[1]), lap = b.a[1] !== b.b[1] && top > H + 1e-6, end = lap ? [b.b[0], H, b.b[2]] : b.b;
      A.set(...b.a).applyMatrix4(frame.matrixWorld); B.set(...end).applyMatrix4(frame.matrixWorld);
      const d = B.clone().sub(A), L = d.length(); if (L < 1e-3) continue; d.normalize();
      ray.set(A.clone().addScaledVector(d, -PAD), d); ray.far = L + 2 * PAD;
      let k = 0, s = 0; const seg = [];
      for (const h of ray.intersectObjects(body, false)) {
        const inward = n.copy(h.face.normal).transformDirection(h.object.matrixWorld).dot(d) < 0, t = h.distance - PAD;
        if (inward) { if (!k++) s = t; } else if (k && !--k) { const p = seg.at(-1); if (p && s - p[1] < 0.02) p[1] = t; else seg.push([s, t]); }
      }
      const at = (t) => b.a.map((v, i) => v + (end[i] - v) * (t / L));
      for (const [s0, t0] of seg) {
        const p = Math.max(0, s0), q = Math.min(L, t0); if (q - p < 0.05) continue;
        out.push({ ...b, a: at(p), b: lap && q > L - 0.02 ? b.b : at(q) });
      }
    }
    return out;
  }
  fit(box, R) {
    const v = this.app.viewer, c = box.getCenter(new THREE.Vector3()), rad = box.getSize(new THREE.Vector3()).length() / 2;
    const now = v.camera.position.clone().sub(v.controls.target).setY(0).normalize(); let dir = now;
    if (R.dir) { const a = new THREE.Vector3(R.dir[0], 0, R.dir[1]).normalize(), p = new THREE.Vector3(-a.z, 0, a.x); if (p.dot(now) < 0) p.negate(); dir = p.addScaledVector(a, 0.45); }
    dir = dir.clone().normalize().setY(R.flat ? 1.1 : 0.35).normalize();
    const f = this.app.ui.freeArea(), fov = v.camera.fov * Math.PI / 360, k = Math.min(1, f.w / f.H, f.h / f.H);
    this.app.ui.flyCentred(c, dir, rad * this.C.fitMargin / Math.sin(fov) / k);
  }
  // a tap on a bar -> what it is
  click(ray) {
    const vis = this.pick.filter(o => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; });
    const h = ray.intersectObjects(vis, false)[0]; if (!h) return;
    const L = h.object.userData.labels; this.app.ui.insideTip(L[h.instanceId ?? 0] || L[0]);
  }
  close(back = true) {
    if (!this.on) return; this.on = false;
    const { app } = this, v = app.viewer, comp = this.comp;
    v.scene.remove(this.group); for (const o of this.own) o.dispose(); this.group = this.pick = this.own = null;
    document.body.classList.remove('inside'); app.frame.icon.visible = this.icon; v.gtao.enabled = this.ao; v.renderer.clippingPlanes = this.planes;
    app.ui.insideClosed();
    if (back) { app.registry.apply(app.store.get()); v.flyTo(...this.view); if (comp.object.visible) app.tools.inspect.mark(comp); }
    v.invalidate();
  }
}
