import * as THREE from 'three';
import { loadTexture } from '../core/texload.js';

// Another colour or material on the parts of a design, in place (the colour fan, js/ui/fan.js). The parts carry a role (facade.js: userData.role).
// Colours, textures and their sizes: data/config/tv-fan.json. Nothing is rebuilt: only the material of the role changes.
export function fanPainter(app) {
  const F = app.data.tvFan, maps = new Map(), slab = app.data.tvWall.slab.size_mm.map(v => v / 1000), items = () => app.registry.items.filter(i => i.tags.layer === F.layer);
  const map = (o, r, file, kind) => {
    const on = r === 'wall' ? (o.slab ? [1, 1] : slab.map(v => v / o.size_m)) : [1 / o.size_m, 1 / o.size_m], k = o.texture + file + on; if (maps.has(k)) return maps.get(k);
    const t = loadTexture(`./${o.texture}/${file}`, { kind, set: o.texture, onLoad: () => app.viewer.invalidate() }); t.wrapS = t.wrapT = o.slab ? THREE.MirroredRepeatWrapping : THREE.RepeatWrapping; t.repeat.set(...on); t.anisotropy = app.materials.maxAniso; maps.set(k, t); return t;
  };
  const each = (role, fn) => { const seen = new Set(); for (const it of items()) it.object.traverse(o => { for (const m of [o.material, o.userData.sharedMat].flat()) if (m?.userData?.role === role && !seen.has(m)) { seen.add(m); fn(m, o); } }); return seen.size; };
  return {
    each,
    set(role, id) {
      const o = F.roles.find(r => r.id === role)?.options.find(q => q.id === id); if (!o) return false;
      each(role, (m, mesh) => {
        if ('light' in o) { if (m.isMeshBasicMaterial) mesh.visible = !!o.light; else m.emissiveIntensity = o.light ? (m.userData.glow ??= m.emissiveIntensity) : 0; if (o.light) { m.color.set(o.light); m.emissive?.set(o.light); } m.needsUpdate = true; return; }
        m.color.set(o.tint || o.color).multiplyScalar(o.gain || 1); if (o.mean) m.color.setRGB(m.color.r / o.mean[0], m.color.g / o.mean[1], m.color.b / o.mean[2]); m.roughness = o.roughness; m.metalness = 0; m.normalMap = m.roughnessMap = m.aoMap = null; m.map = o.texture ? map(o, role, 'color.webp', 'color') : null; m.needsUpdate = true;
      });
      if (o.joint) each('joint', (m) => m.color.set(o.joint));   // what is seen in the joints between the sheets
      app.viewer.invalidate(); return true;
    },
  };
}
