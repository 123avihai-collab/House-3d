// Component registry. Every model component is registered with tags
// {floor, system, stage, stageTo?, layer} and metadata (name, source, ...).
// Visibility = layer on  AND  floor visible  AND  stage reached  AND  system passes filter  AND  owner-change variant matches.
export class Registry {
  constructor(tagsConfig) {
    this.items = [];
    this.stages = tagsConfig.stages.map(s => s.id);
    this.steps = tagsConfig.sequence;            // construction-step slider (data/config/tags.json)
    this.listeners = [];
    this.notHouse = new Set(tagsConfig.skeletonNotHouse || []);   // the perimeter walls: not part of "רק שלד" (their footings are, with the beams – Avihai 23.12.2026)
    // "תקרה" / "רצפה" switches of the floors tab: layer -> [[floor, 'ceiling' | 'slab'], …]
    this.switchOf = {};
    for (const f of tagsConfig.floors) {
      for (const l of f.ceilingLayers || []) (this.switchOf[l] ||= []).push([f.id, 'ceiling']);
      for (const l of f.floorLayers || []) (this.switchOf[l] ||= []).push([f.id, 'slab']);
    }
    // parts of a floor (tags.json floors[].parts – "שכנים" / "אדמת המגרש" / "גינון" of מגרש וסביבה): layer -> part id,
    // each part has its own opacity (state.partOpacity[id]) on top of the floor's
    // layers of the floor above that belong to a floor's own frame (beams over the basement): layer -> floors that also show it
    this.aboveOf = {};
    for (const f of tagsConfig.floors) for (const l of f.aboveLayers || []) (this.aboveOf[l] ||= []).push(f.id);
    this.partOf = {};
    for (const f of tagsConfig.floors) for (const p of f.parts || []) if (p.opacity !== false) for (const l of p.layers) this.partOf[l] = p.id;
  }
  add(object3d, tags, meta = {}) {
    for (const k of ['floor', 'system', 'stage', 'layer']) {
      if (!tags[k]) throw new Error(`component "${meta.name}" missing tag ${k}`);
    }
    const item = { object: object3d, tags, meta };
    object3d.userData.component = item;
    object3d.traverse(o => { o.userData.component = item; });
    this.items.push(item);
    return item;
  }
  // remove components (a module that rebuilds its parts – e.g. the plaster layer after a type change)
  remove(items) {
    const set = new Set(items);
    this.items = this.items.filter(it => !set.has(it));
    for (const it of items) { it.object.parent?.remove(it.object); it.object.traverse(o => { o.geometry?.dispose?.(); }); }
  }
  // deferred builders: components of layers that are off on open are created only when one of their layers is first
  // switched on (lighter start, same model). onBuilt hooks get the new items (main.js compacts them, environment re-applies opacity)
  defer(layers, build) { (this.pending ||= []).push({ layers, build }); }
  onBuilt(f) { (this.builtHooks ||= []).push(f); }
  runDeferred(state) {
    const due = (this.pending || []).filter(p => p.layers.some(l => state.layers?.[l] !== false)); if (!due.length) return;
    this.pending = this.pending.filter(p => !due.includes(p));
    for (const p of due) {
      const n = this.items.length; p.build();
      const fresh = this.items.slice(n); (this.builtHooks || []).forEach(f => f(fresh)); this.compactor?.(fresh);   // compacted last – as on open, after the modules set up their materials
    }
    this._beamLevels = null;
  }
  buildAll() { this.runDeferred({ layers: {} }); }
  stageIndex(id) { return this.stages.indexOf(id); }
  stepById(id) {
    if (id === 'skeletonEnd') return this.steps.findIndex(s => s.id === 'finishes') - 1;
    return this.steps.findIndex(s => s.id === id);
  }
  // step of a {floor, stage} pair: an include naming the floor wins over a stage-only include
  stepIndex(stage, floor) {
    const exact = this.steps.findIndex(s => s.includes.some(x => x.stage === stage && x.floor === floor));
    return exact >= 0 ? exact : this.steps.findIndex(s => s.includes.some(x => x.stage === stage && !x.floor));
  }
  range(t) {
    const from = t.step ? this.stepById(t.step) : this.stepIndex(t.stage, t.floor);
    const to = t.stepTo ? this.stepById(t.stepTo) : t.stageTo ? this.stepIndex(t.stageTo, t.floor) : this.steps.length - 1;
    return [from, to];
  }
  apply(state) {
    this.runDeferred(state);
    const si = state.stageIndex;   // index into the step sequence
    const sec = state.section || {};
    const cutFloor = sec.hOn && sec.hideBeams === true ? this.cutFloor(sec.hLevel) : null;
    // plaster inside and outside = the finished house: the edge lines of the concrete and the blocks behind it are off, they flickered through round the windows (Avihai 25.12.2026)
    const pl = this.items.find(i => i.tags.layer === 'plaster_interior'), covered = !!pl && ['plaster_interior', 'plaster_exterior'].every(k => state.layers[k] !== false) && si >= this.range(pl.tags)[0] && !state.systemFilter && !state.showHidden;
    for (const it of this.items) {
      const t = it.tags;
      const [from, to] = this.range(t);
      const layerOn = state.layers[t.layer] !== false;
      const own = state.floors[t.floor] || { visible: true, opacity: 1 }, below = own.visible ? null : this.aboveOf[t.layer]?.map(f => state.floors[f]).find(f => f?.visible);
      const floor = below || own;
      const sysOn = !state.systemFilter || (state.systemFilter.includes(t.system) && !this.notHouse.has(t.layer)) || !!state.alsoLayers?.includes(t.layer);   // alsoLayers: switched on by hand on top of "רק שלד"
      // owner-change variants: "original" shows while the change is off, "changed" while it is on
      const v = it.meta.variant;
      // variant.all = several changes at once (a zone touched by two owner changes): every condition must match
      // which variant shows is decided by the proposals layer (js/tools/proposals.js: plan / proposals mode, status per change)
      const varOk = (c) => (this.ocChanged ? this.ocChanged(c.change, state) : false) === (c.show === 'changed');
      const varOn = !v || (v.all ? v.all.every(varOk) : varOk(v));
      let visible = layerOn && floor.visible && sysOn && varOn && si >= from && si <= to;
      if (visible && state.tileZones && it.meta.zone && ![it.meta.zone].flat().some(z => state.tileZones.includes(z))) visible = false;   // tiling of the chosen areas only (js/ui/tilePanel.js)
      if (visible && it.meta.yieldsTo && state.layers[it.meta.yieldsTo] !== false) visible = false;   // an alternative stands in the same place while its layer is on (bath instead of shower, js/geometry/fixtures.js)
      if (visible && it.meta.onlyWith && state.layers[it.meta.onlyWith] === false) visible = false;   // belongs to an alternative: shown only with it (src/finishes/stone.js)
      // "צנרת מוסתרת": pipes hidden by the pour (meta.concealed) are shown again from their own step on
      if (!visible && state.showHidden && it.meta.concealed && layerOn && floor.visible && sysOn && varOn && si >= from) visible = true;
      // horizontal floor section: the beams of the floor being cut (the ceiling beams under / on the slab you stand on) are hidden
      if (visible && cutFloor && /[cC]eilingBeams$/.test(t.layer) && t.floor === cutFloor) visible = false;
      // "תקרה" / "רצפה" switches of the floors tab (tags.json floors[].ceilingLayers / floorLayers)
      if (visible && this.switchOf[t.layer]?.some(([f, k]) => state.floors[f]?.[k] === false)) visible = false;
      it.object.visible = visible;
      // per-layer label switch: the marking lines (userData.annotation) here; the CSS labels are filtered every frame by
      // js/core/labels.js (step / distance / section / selection)
      if (visible) { const lo = !!state.labelsOff?.[t.layer]; it.object.traverse(o => { if (o.userData.annotation && !o.isCSS2DObject) o.visible = !lo; }); }
      if (visible && (t.system === 'structure' || t.system === 'walls') && !!it._bare !== covered) {
        it._bare = covered; it.object.traverse(o => { if (!o.isLineSegments || o.userData.annotation || o.material?.isLineDashedMaterial || this.markLines?.has(o.material?.color?.getHex())) return; if (covered) { if (o.visible) { o.visible = false; o.userData.behind = true; } } else if (o.userData.behind) { o.visible = true; o.userData.behind = false; } });
      }
      if (visible) this.applyOpacity(it, floor.opacity * (state.partOpacity?.[this.partOf[t.layer]] ?? 1));
    }
    this.listeners.forEach(f => f(state));
  }
  applyOpacity(it, opacity) {
    // materials are shared between components of all floors (one concrete for every wall/slab): a floor's transparency
    // must not leak to the others, so a component gets its own copy of a material the first time it is made transparent
    it.object.traverse(o => {
      if (!o.material || o.userData.sectionCap) return;   // section-fill stencil helpers (js/tools/section.js) keep their own state
      if (opacity < 0.999 && !o.userData.ownMat) {
        o.userData.sharedMat = o.material;
        o.material = Array.isArray(o.material) ? o.material.map(m => m.clone()) : o.material.clone();
        o.userData.ownMat = true;
      }
      if (!o.userData.ownMat) return;   // fully opaque and never changed: keep the shared material untouched
      const base = Array.isArray(o.userData.sharedMat) ? o.userData.sharedMat : [o.userData.sharedMat];
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m, i) => {
        const b = base[i] || base[0];
        m.opacity = b.opacity * opacity;
        m.transparent = b.transparent || m.opacity < 0.999;
        m.depthWrite = b.transparent ? b.depthWrite : !m.transparent;
        m.needsUpdate = true;
      });
    });
  }
  pickables() {
    const out = [];
    for (const it of this.items) {
      if (!it.object.visible || it.meta.pickable === false) continue;
      it.object.traverse(o => { if (o.isMesh && o.visible) out.push(o); });
    }
    return out;
  }
  // floor levels of the slabs that carry ceiling beams: { floorTag: slab top (rel) } – e.g. ground ceiling = floor A slab
  beamLevels() {
    if (!this._beamLevels) {
      this._beamLevels = {};
      for (const it of this.items) if (it.tags.layer.endsWith('CeilingBeams') && it.meta.ceilTopRel != null)
        this._beamLevels[it.tags.floor] = Math.max(this._beamLevels[it.tags.floor] ?? -Infinity, it.meta.ceilTopRel);
    }
    return this._beamLevels;
  }
  // the floor whose slab is the highest one at or below the cut level
  cutFloor(hLevel) {
    let best = null, bz = -Infinity;
    for (const [f, z] of Object.entries(this.beamLevels())) if (z <= hLevel + 0.01 && z > bz) { best = f; bz = z; }
    return best;
  }
  byKind(kind) { return this.items.filter(i => i.meta.kind === kind); }
  onChange(f) { this.listeners.push(f); }
}
