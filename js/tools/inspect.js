import * as THREE from 'three';
import { nearestOnSegment } from '../geometry/tin.js';
import { shown, idOf } from '../core/names.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { Snapper, elementAxes, elementBox, elementOf } from './snap.js';

// Dimensions tool: click a component -> its dimensions, reinforcement (rebar sheets), source, and distances from the clicked
// point to the nearest lot lines and to the nearest concrete walls at that level.
export class InspectTool {
  constructor(app) {
    this.app = app;
    this.group = new THREE.Group();
    app.viewer.scene.add(this.group);
    this.snap = new Snapper(app);
    app.registry.onChange(() => { if (this.group.children.length && !this.marked?.object.visible) this.clear(); });   // hidden element: its mark goes too
  }
  activate() {  }
  deactivate() { this.app.tools.inside?.close(); this.clear(); }
  clear() { for (const o of this.group.children) if (o.userData.own) o.geometry.dispose(); this.group.clear(); this.marked = null; this.app.viewer.invalidate(); }
  // the whole element that was clicked, over its full length / width / height (Avihai 22.12.2026): its edges, and in
  // the remote's mode also its own geometry in the mark colour – strong where it is seen, faint where it runs behind / inside others. No copy of the geometry.
  mark(comp) {
    const C = this.app.display.highlight, root = comp?.object; if (!root || C.skipLayers.includes(comp.tags.layer)) return;
    this.mats ||= { seen: new THREE.MeshBasicMaterial({ color: C.color, transparent: true, opacity: C.opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }),
      behind: new THREE.MeshBasicMaterial({ color: C.color, transparent: true, opacity: C.behindOpacity, depthWrite: false, depthTest: false }),
      edge: new LineMaterial({ color: C.edgeColor, linewidth: C.edgeWidth_px, transparent: true, depthTest: false }) };
    root.updateWorldMatrix(true, true); this.marked = comp;
    const put = (o, src, order) => { o.matrixAutoUpdate = false; o.matrix.copy(src.matrixWorld); o.renderOrder = order; o.raycast = () => {}; this.group.add(o); };
    const lines = []; root.traverse((o) => { if (o.isLineSegments && (o.visible || o.userData.behind) && !o.userData.annotation && !o.material.isLineDashedMaterial) lines.push(o); });
    // thick frame around the element: where it starts and where it ends
    const frame = (pos, src) => { const g = new LineSegmentsGeometry(); g.setPositions(pos); const l = new LineSegments2(g, this.mats.edge); l.userData.own = true; put(l, src, 10); };
    if (comp.meta.frameBox) {   // a thing of many small parts (kitchen): one frame around it, not the edges of every strip
      const inv = root.matrixWorld.clone().invert(), bx = new THREE.Box3(), one = new THREE.Box3(); root.traverse((o) => { if (o.isMesh && !o.userData.sectionCap) { o.geometry.computeBoundingBox(); bx.union(one.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld.clone().premultiply(inv))); } });
      const s = bx.getSize(new THREE.Vector3()), c = bx.getCenter(new THREE.Vector3()), q = new THREE.BoxGeometry(s.x, s.y, s.z).translate(c.x, c.y, c.z), e = new THREE.EdgesGeometry(q); frame(e.attributes.position.array, root); q.dispose(); e.dispose(); return;
    }
    for (const l of lines) { const g = l.geometry.index ? l.geometry.toNonIndexed() : l.geometry; frame(g.attributes.position.array, l); if (g !== l.geometry) g.dispose(); }
    // a frame only. The full colour stays for the screen that is run from the remote, seen from far (Avihai 24.12.2026: "מסגרת בלבד, בלי הקיר השקוף הכתום")
    const full = document.body.matches('.house-only, .remote');
    root.traverse((o) => {
      if (!o.isMesh || !o.visible || o.userData.sectionCap || !o.geometry?.attributes?.position) return;
      for (const [mat, order] of full ? [[this.mats.behind, 8], [this.mats.seen, 9]] : []) {
        const m = o.isInstancedMesh ? new THREE.InstancedMesh(o.geometry, mat, 0) : new THREE.Mesh(o.geometry, mat);
        if (o.isInstancedMesh) { m.instanceMatrix = o.instanceMatrix; m.count = o.count; m.frustumCulled = false; }
        put(m, o, order);
      }
      if (lines.length || (o.isInstancedMesh && full)) return;
      if (o.isInstancedMesh) { const bx = new THREE.Box3().setFromObject(o), s = bx.getSize(new THREE.Vector3()), c = bx.getCenter(new THREE.Vector3()), q = new THREE.BoxGeometry(s.x, s.y, s.z).translate(c.x, c.y, c.z), e = new THREE.EdgesGeometry(q); frame(e.attributes.position.array, { matrixWorld: new THREE.Matrix4() }); q.dispose(); e.dispose(); return; }
      const E = this.snap.edgesOf(o.geometry); if (!E) return;
      frame(E.pos, o);
    });
  }
  // the info card of a registry item without a clicked point (search results, rebar checklist)
  showFor(comp) {
    const box = new THREE.Box3().setFromObject(comp.object);
    this.handleClick({ object: comp.object, point: box.getCenter(new THREE.Vector3()) }, true);
  }
  // concrete walls at the level of a point: [{id, dist}] nearest first (plan distance to the wall outline, 0 = inside)
  wallsNear(E, N, Hrel) {
    const d = this.app.data, out = [];
    const W = [...(d.framing?.basementWalls || []).map(w => [w.id, w.footprintITM, w.bottomRel, w.topRel]),
      ...['floorGround', 'floorFirst', 'floorRoof'].flatMap(k => (d[k]?.walls || []).map(w => [w.id, w.footprintITM, w.bottomRel, w.topRel])),
      ...(d.perimeter?.walls || []).map(w => [w.id, w.ringITM, w.bottomRel, w.topRel])];
    for (const [id, ring, b, t] of W) {
      if (Hrel < b - 0.3 || Hrel > t + 0.3) continue;
      let inside = false, dm = Infinity;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i], [xj, yj] = ring[j];
        if ((yi > N) !== (yj > N) && E < (xj - xi) * (N - yi) / (yj - yi) + xi) inside = !inside;
        dm = Math.min(dm, nearestOnSegment(xj, yj, xi, yi, E, N).dist);
      }
      out.push({ id, dist: inside ? 0 : dm });
    }
    return out.sort((a, b) => a.dist - b.dist);
  }
  // length × width × height in the element's own direction (a wall at any angle); null for ground, large surfaces and lines
  size(hit) {
    const root = elementOf(hit), M = this.app.tools.measure; if (!root || !M) return null;
    const ax = elementAxes(M.snapper, hit, this.app.display.measure?.axisHistogramBinDeg ?? 0.5) || M.house;
    const b = elementBox(root, ax); const [g, gh] = hit.object.userData.component?.meta.grown || [0, 0];   // beams / columns are drawn a hair bigger (display.json beamInflate_m)
    return b && b.h > 0 ? [b.l - g, b.w - g, b.h - gh] : null;
  }
  handleClick(hit, noLines = false) {
    this.clear();
    if (!hit) { this.app.ui.showInfo(null); this.app.labels?.select(null); return; }
    const comp = hit.object.userData.component;
    this.app.labels?.select(comp); this.mark(comp);
    const { coords } = this.app;
    const P = coords.fromLocal(hit.point);
    const rows = [];
    const m = comp?.meta || {};
    rows.push(['גובה מוחלט (ומ-±0.00)', coords.fmtH(P.H)]);
    if (m.rows) rows.push(...m.rows);
    const rb = comp && this.app.tools.rebar?.info(comp);
    if (rb) rows.push(['— ברזל (גיליונות הקונסטרוקטור) —', ''], ...rb);
    if (m.area != null && !m.rows) rows.push(['שטח', `${Number(m.area).toFixed(2)} מ"ר`]);
    if (m.hMin != null) rows.push(['גובה מינ׳/מקס׳', `${coords.fmtH(m.hMin)} / ${coords.fmtH(m.hMax)}`]);
    if (m.height != null) rows.push(['גובה מעטפת', `${m.height} מ'${m.provisional ? ' (זמני)' : ''}`]);
    if (m.base != null) rows.push(['מפלס בסיס', coords.fmtH(m.base)]);
    if (m.edgeKinds) rows.push(['סיווג גבולות', Object.entries(m.edgeKinds).map(([k, v]) => `${({ front: 'קדמי', side: 'צידי', rear: 'אחורי' })[k]}: ${v.join(', ')}`).join(' · ')]);
    if (m.controlCount != null) rows.push(['נקודות בקרה לגובה', `${m.controlCount} (${m.interp})`]);
    // distances from the clicked point to the nearest edges of lot 5187 (and walls in later stages)
    const ring = this.app.data.plot.ring;
    const d = [];
    for (let i = 0; i < ring.length; i++) {
      const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length];
      d.push(nearestOnSegment(ax, ay, bx, by, P.E, P.N));
    }
    d.sort((a, b) => a.dist - b.dist);
    rows.push(['מרחק לגבולות מגרש 5187', d.slice(0, 2).map(x => `${x.dist.toFixed(3)} מ'`).join(' · ')]);
    const wn = this.wallsNear(P.E, P.N, P.H - coords.H0).filter(w => w.id !== m.id).slice(0, 2);
    if (wn.length) rows.push(['מרחק לקירות בטון (באותו גובה)', wn.map(w => `${shown(this.app.data, w.id)}: ${w.dist.toFixed(3)} מ'`).join(' · ')]);
    this.app.ui.showInfo({ title: m.name || 'רכיב', comp, point: hit.point.clone(), number: idOf(m), size: comp ? this.size(hit) : null, place: this.app.frame.text(hit.point), provisional: !!m.provisional, rows, tags: comp?.tags, source: m.source, note: m.note });
    if (!noLines) this.app.ui.keepVisible(hit.point);
    this.app.viewer.invalidate();
  }
}
