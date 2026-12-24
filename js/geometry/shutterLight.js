import * as THREE from 'three';

// Rays of light through the gaps of a shutter that hangs with open slats (Avihai 24.12.2026). Every gap throws a thin sheet of light away from
// the real sun direction, up to the wall or the floor it meets, and a stripe there. A gap in the shade of a wall, a roof or a neighbour throws none.
// The direction and the places are true, the strength and the least width of a stripe are display constants (display.json windows.light).
export function buildShutterLight({ registry, viewer, scene, display }, shutters) {
  const K = display.windows.light, mk = (o) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, ...o })); m.frustumCulled = false; m.raycast = () => {}; Object.assign(m.userData, { annotation: true, noAO: true }); m.visible = false; m.renderOrder = 5; scene.add(m); return m; };
  const shafts = mk({}), stripes = mk({ polygonOffset: true, polygonOffsetFactor: -2 }), ray = Object.assign(new THREE.Raycaster(), { camera: viewer.camera }), S = new THREE.Vector3(); let key = '', since = 0, made = true;
  const solids = () => registry.items.filter(i => i.object.visible && ['walls', 'structure', 'site', 'finishes', 'environment'].includes(i.tags.system) && !/^(window|shutter|shape)/.test(i.tags.layer)).map(i => i.object);
  const first = (from, dir, far, list) => { ray.set(from, dir); ray.near = 0.02; ray.far = far; return ray.intersectObjects(list, true).find(h => h.face && h.object.isMesh && h.object.visible && !h.object.userData.annotation && !(h.object.material?.transparent && h.object.material.opacity < 0.5)); };
  const sunDir = () => S.copy(viewer.sun.position).sub(viewer.sun.target.position).normalize();
  // is the sun on this place, seen along dir
  const free = (p, dir, list = solids()) => !first(p.clone().addScaledVector(dir, 0.05), dir, 120, list);
  function make() {
    const A = [], Ac = [], B = [], Bc = [], dir = sunDir().clone(), back = dir.clone().negate(), on = shutters.filter(s => s.c.gap > 1e-4 && s.c.lift < 1 && s.item?.object.visible && dir.dot(s.f.V) > 0.02), c0 = viewer.sun.color, pow = viewer.sun.intensity / display.sun.intensity;
    if (on.length && dir.y > 0.01 && pow > 0.02) {
      const list = solids();
      for (const s of on) {
        const { c, it, f } = s, h = it.width_m / 2, v = it.box.slotV, step = c.pitch + c.gap, z0 = c.zb + c.bar, n = Math.floor((it.box.z[0] - z0) / step), cols = Math.max(2, Math.round(2 * h / K.col_m)), every = Math.max(1, Math.round(K.row_m / step));
        for (let j = 0; j < cols; j++) {
          const u0 = -h + 2 * h * j / cols, u1 = -h + 2 * h * (j + 1) / cols; let hit = null, lit = false;
          for (let i = 0; i < n; i++) {
            const z = z0 + i * step;
            if (i % every === 0) { const m = f.at((u0 + u1) / 2, v, z); lit = free(m, dir, list); const q = lit && first(m.clone().addScaledVector(back, 0.02), back, K.reach_m, list); hit = q ? { p: q.point, n: q.face.normal.clone().transformDirection(q.object.matrixWorld) } : null; if (hit && hit.n.dot(dir) < 0) hit.n.negate(); }
            if (!lit) continue;
            const to = (p) => { if (!hit) return p.clone().addScaledVector(back, K.reach_m); const d = hit.n.dot(back); return p.clone().addScaledVector(back, Math.abs(d) < 1e-3 ? K.reach_m : Math.min(K.reach_m, Math.max(0, hit.p.clone().sub(p).dot(hit.n) / d))); };
            const a = f.at(u0, v, z), b = f.at(u1, v, z), a1 = to(a), b1 = to(b), k = pow * K.shaft, e = hit ? 0.35 : 0;
            for (const [p, w] of [[a, 1], [b, 1], [b1, e], [a, 1], [b1, e], [a1, e]]) { A.push(p.x, p.y, p.z); Ac.push(c0.r * k * w, c0.g * k * w, c0.b * k * w); }
            if (!hit) continue;
            const g = c.gap, a2 = to(f.at(u0, v, z + g)), b2 = to(f.at(u1, v, z + g)), wide = a2.clone().sub(a1), l = wide.length() || 1e-6; if (l < K.minStripe_m) { const add = wide.multiplyScalar(K.minStripe_m / l - 1); a2.add(add); b2.add(add); }
            const o = hit.n.clone().multiplyScalar(K.lift_m), q = pow * K.patch * Math.min(1, Math.abs(hit.n.dot(dir)) + 0.2) * Math.min(1, l / K.minStripe_m + 0.35);
            for (const p of [a1, b1, b2, a1, b2, a2]) { B.push(p.x + o.x, p.y + o.y, p.z + o.z); Bc.push(c0.r * q, c0.g * q, c0.b * q); }
          }
        }
      }
    }
    for (const [m, p, c] of [[shafts, A, Ac], [stripes, B, Bc]]) { m.geometry.dispose(); m.geometry = new THREE.BufferGeometry(); m.geometry.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); m.geometry.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); m.visible = p.length > 0; }
    api.count = B.length / 18; viewer.invalidate();
  }
  // rebuilt when the shutters rest, after the sun or what is shown has changed
  viewer.updaters.push((dt) => {
    const any = shutters.some(s => s.c.gap > 1e-4 && s.c.lift < 1), d = sunDir(); let k = '-';
    if (any) { let n = 0; for (const i of registry.items) if (i.object.visible) n++; k = [n, d.x.toFixed(3), d.y.toFixed(3), d.z.toFixed(3), viewer.sun.intensity.toFixed(2), ...shutters.map(s => (s.item?.object.visible ? s.t.toFixed(3) : 'x'))].join(); }
    if (k !== key) { key = k; since = 0; made = false; if (!any) { shafts.visible = stripes.visible = false; api.count = 0; made = true; viewer.invalidate(); } return !made; }
    if (made) return false; since += dt * 1000; if (since < K.waitMs) return true; made = true; make(); return false;
  });
  const api = { make, free, solids, count: 0 }; return api;
}
