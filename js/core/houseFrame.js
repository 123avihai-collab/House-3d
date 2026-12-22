import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { houseAxes } from '../tools/snap.js';

// The house coordinate system, like a UCS in AutoCAD (Avihai 22.12.2026): origin at a real corner of the structure
// (data/site/house-axes.json), X along the front, Y into the lot, Z = height above ±0.00. Used by the measuring tool, the element card and
// the position line; the national grid (ITM) stays in the data and is not shown.
export class HouseFrame {
  constructor(app) {
    const D = app.data.houseAxes, M = app.display.measure || {};
    this.app = app; this.axes = houseAxes(app.data, M.axisHistogramBinDeg ?? 0.5);
    this.origin = app.coords.toLocal(D.originITM[0], D.originITM[1], app.coords.H0 + D.originRel);
    this.icon = this.build(M.ucsIcon, M.colors || {});
    app.viewer.scene.add(this.icon);
    const sync = (s) => { this.icon.visible = s.quality.houseAxes !== false; app.viewer.invalidate(); };
    sync(app.store.get()); app.store.on(sync);
  }
  // scene point -> { X, Y, Z } in metres
  of(p) { const d = p.clone().sub(this.origin); return { X: d.dot(this.axes.u1), Y: d.dot(this.axes.u2), Z: d.y }; }
  text(p, dec = 2) { const c = this.of(p); return `X ${c.X.toFixed(dec)}  Y ${c.Y.toFixed(dec)}  Z ${c.Z >= 0 ? '+' : '−'}${Math.abs(c.Z).toFixed(dec)}`; }
  build(C, colors) {
    const g = new THREE.Group(); g.position.copy(this.origin);
    for (const [name, dir] of [['X', this.axes.u1], ['Y', this.axes.u2], ['Z', this.axes.up]]) {
      const color = colors[name.toLowerCase()];
      const a = new THREE.ArrowHelper(dir, new THREE.Vector3(), C.length_m, color, C.head_m, C.head_m * 0.5);
      for (const o of [a.line, a.cone]) { o.material.depthTest = false; o.material.transparent = true; o.renderOrder = 9; }
      const div = document.createElement('div'); div.className = `lbl ucs ax-${name.toLowerCase()}`; div.textContent = name;
      const l = new CSS2DObject(div); l.position.copy(dir).multiplyScalar(C.length_m + C.head_m);
      g.add(a, l);
    }
    return g;
  }
}
