import * as THREE from 'three';
import { shutterBoxShell } from '../geometry/windows.js';

// "מבט לתוך הארגז" (Avihai 24.12.2026): one shutter alone – window, rails, curtain, the mechanism in the box and its power line – with a look at
// the whole shutter, at the motor inside the axle, and at a cut that shows the slats rolled up. Display constants: display.json windows.view.
export class ShutterView {
  constructor(app) {
    this.app = app; this.on = false; this.W = app.modules.windows; this.D = app.display.windows; if (this.W) this.W.view = this;
    app.registry.onChange(() => { if (this.on && !this.busy) this.close(false); });
  }
  items(o) {
    const v = o.it.variant?.show === 'changed' ? '~' + o.it.variant.change : '', id = o.it.id + v;
    return this.app.registry.items.filter(i => i.meta.id === o.power?.switch || ['WF-', 'WL-', 'SR-', 'SH-', 'SB-', 'CP-', 'SM-'].some(p => i.meta.id === p + id || (p !== 'SH-' && p !== 'SR-' && p !== 'SM-' && v && i.meta.id === p + id)));
  }
  open(o, mode = 'all') {
    const { app } = this, v = app.viewer;
    if (!this.on) {
      this.others = new Set(this.W.shutters.filter(s => s.item.object.visible));
      app.tools.inside.close(); app.tools.inspect.clear(); if (app.nav.plan) app.nav.planView(false);
      this.back = [v.controls.target.clone(), v.camera.position.clone()]; document.body.classList.add('inside'); this.icon = app.frame.icon.visible; app.frame.icon.visible = false; this.planes = v.renderer.clippingPlanes; v.renderer.clippingPlanes = [];
    } else this.leave();
    this.on = true; this.o = o;
    for (const it of app.registry.items) it.object.visible = false;
    this.set = this.items(o); for (const it of this.set) { it.object.visible = true; for (const m of [...(it._oc?.basic || []), ...(it._oc?.labels || [])]) m.visible = false; }
    this.look(mode);
  }
  look(mode) {
    const { o, app, D } = this, V = D.view, it = o.it, h = it.width_m / 2, side = o.power?.side || 1, cut = mode === 'cut'; this.mode = mode;
    this.shell?.removeFromParent(); this.shell?.traverse(m => m.geometry?.dispose()); this.shell = null;
    const u = side * (h - V.cutWidth_m), range = cut ? (side > 0 ? [u, h] : [-h, u]) : null;
    o.build({ xray: true, range, bare: mode === 'motor' ? Math.min(V.bare_m, it.width_m * V.bareShare) : 0 });
    for (const i of this.set) if (/^(SB|WL|WF|CP)-/.test(i.meta.id)) i.object.visible = !cut;
    if (cut) {   // half a box, open at the cut
      const m = (op) => Object.assign(o.mats.view.strap.clone(), { transparent: op < 1, opacity: op, depthWrite: op === 1 }), full = m(1), see = m(D.coverOpacity);
      this.shell = shutterBoxShell(app.coords, it, o.cfg, range, full, see, side > 0 ? 0 : 1); app.viewer.scene.add(this.shell);
    }
    const f = o.f, U = f.U.clone().normalize().multiplyScalar(side), inn = f.V.clone().normalize().negate(), upv = new THREE.Vector3(0, 1, 0), at = (a, v, z) => f.at(a, v, z), B = it.box, zc = (B.z[0] + B.z[1]) / 2;
    const cam = app.viewer.camera, fr = app.ui.freeArea(), tan = Math.tan(cam.fov * Math.PI / 360), asp = fr.w / fr.H, k = fr.h / fr.H;
    let c, dir, d;
    if (mode === 'motor') { c = o.mech.motorAt.clone(); dir = inn.clone().addScaledVector(U, -0.35).addScaledVector(upv, 0.15); d = V.motorDist_m / 2 / tan / Math.min(1, asp, k) * 0.8; }
    else if (cut) { c = at(u, (B.v[0] + B.v[1]) / 2, zc - V.cutLift); dir = U.clone().negate().addScaledVector(inn, 0.45).addScaledVector(upv, 0.12); d = V.cutDist_m / 2 / tan / Math.min(1, asp, k); }
    else { const z0 = it.zRel[0], z1 = B.z[1]; c = at(0, 0, (z0 + z1) / 2); dir = inn.clone().addScaledVector(U, 0.35).addScaledVector(upv, V.allLift); d = V.fit * Math.max((z1 - z0) / 2 / tan / k, it.width_m / 2 / tan / asp); }
    app.ui.flyCentred(c, dir.normalize(), d); app.viewer.invalidate();
  }
  go(o) { this.open(o, this.mode); this.app.ui.showInfoFor(o.item, { view: true }); }
  click(ray) {
    const ms = []; for (const r of [this.o.mech.g]) r.traverse(m => { if (m.isMesh && m.userData.tip) ms.push(m); }); this.o.mech.g.updateMatrixWorld(true);
    const hits = ray.intersectObjects(ms, false), hit = hits.find(h => h.object.material !== this.o.mech.see) || hits[0];
    if (hit) for (const v of this.o.views) v._tip?.(hit.object.userData.tip);
  }
  leave() { this.shell?.removeFromParent(); this.shell = null; const o = this.o; if (o) { o.k = o.it.shutter; o.time(); o.build(); } this.o = null; }
  close(back = true) {
    if (!this.on) return; this.on = false; const { app } = this, v = app.viewer;
    this.leave(); document.body.classList.remove('inside'); app.frame.icon.visible = this.icon; v.renderer.clippingPlanes = this.planes;
    if (back) { app.registry.apply(app.store.get()); v.flyTo(...this.back); }
    for (const s of this.W.shutters) for (const c of s.views) c._draw();
    v.invalidate();
  }
}
