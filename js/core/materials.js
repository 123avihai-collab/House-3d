import * as THREE from 'three';

// Builds PBR materials from data/materials/materials.json. Texture tiles are mapped in world metres
// (geometry UVs are in metres; each material's texture repeat = 1/size_m).
export class MaterialLibrary {
  constructor(def, renderer, base = './') {
    this.def = def.materials;
    this.cache = new Map();
    this.loader = new THREE.TextureLoader();
    this.maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), matchMedia('(pointer: coarse)').matches ? 4 : 16);   // less texture memory on tablets / phones
    this.base = base;
  }
  get(name) {
    if (this.cache.has(name)) return this.cache.get(name);
    const d = this.def[name];
    if (!d) throw new Error(`material ${name} not defined`);
    const m = new THREE.MeshStandardMaterial({
      color: new THREE.Color(d.tint || d.color || '#ffffff'),
      roughness: d.roughness ?? 1,
      metalness: 0,
      transparent: !!d.transparent,
      opacity: d.opacity ?? 1,
      envMapIntensity: d.envMapIntensity ?? 1,
      side: d.transparent ? THREE.DoubleSide : THREE.FrontSide,
    });
    if (d.texture) {
      const rep = 1 / d.size_m;
      const tex = (file, srgb) => {
        // WebP q92 – tools/optimize_textures.py; a texture that arrives after the first frame (layers built later) redraws the view
        const t = this.loader.load(`${this.base}${d.texture}/${file}.${file === "normal" ? "jpg" : "webp"}`, () => MaterialLibrary.onTexture?.());
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(rep, rep);
        t.anisotropy = this.maxAniso;
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        return t;
      };
      m.map = tex('color', true);
      m.normalMap = tex('normal', false);
      m.roughnessMap = tex('roughness', false);
      m.aoMap = tex('ao', false);
      m.aoMapIntensity = 1;
    }
    if (d.polygonOffset) { m.polygonOffset = true; [m.polygonOffsetFactor, m.polygonOffsetUnits] = d.polygonOffset; }   // faces coplanar with a slab: the slab wins (no flicker)
    m.name = name;
    if (this.uniform?.names.includes(name) && !this.uniform.on) m.color.set(this.uniform.tint);
    this.cache.set(name, m);
    return m;
  }
  // colour by element kind (Avihai 11.12.2026): lighter slabs, burgundy columns, blue beams – or all one plain concrete (display.json kindColors)
  setKindColors(cfg, on) {
    this.uniform = { names: cfg.materials || [], tint: cfg.uniformTint, on };
    for (const n of this.uniform.names) { const m = this.cache.get(n); if (m) m.color.set(on ? (this.def[n].tint || '#ffffff') : cfg.uniformTint); }
  }
}
