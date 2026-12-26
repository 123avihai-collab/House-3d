import * as THREE from 'three';
import { loadTexture, textureAverages } from './texload.js';

// Inside a room the light is neutral: it comes back from the ceiling and the walls, not from the blue sky that lights the scene. k = how neutral, gain = how bright
// sky: the share of light taken from the open sky whatever way the face looks (a facade in the shade is lit by the sky and the ground too, not only by the dark side of the picture)
export const indoor = (m, { k, gain, sky = 0 }) => {
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
    { vec3 W = vec3(0.2126, 0.7152, 0.0722), irr = reflectedLight.indirectDiffuse / max(diffuseColor.rgb, vec3(1e-3));
      ${sky ? `#if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
        irr = mix(irr, getIBLIrradiance(normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz)) * RECIPROCAL_PI, ${sky.toFixed(3)}); reflectedLight.indirectDiffuse = irr * diffuseColor.rgb;
      #endif` : ''}
      reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, vec3(dot(irr, W)) * diffuseColor.rgb, ${k.toFixed(3)}) * ${gain.toFixed(3)};
      reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, vec3(dot(reflectedLight.indirectSpecular, W)), ${k.toFixed(3)}); }`); };
  m.customProgramCacheKey = () => `indoor${k}|${gain}|${sky}`; return m;
};

// Builds PBR materials from data/materials/materials.json. Texture tiles are mapped in world metres
// (geometry UVs are in metres; each material's texture repeat = 1/size_m).
export class MaterialLibrary {
  constructor(def, renderer, base = './') {
    this.def = def.materials; this.shade = def.textureShade ?? 1;
    this.cache = new Map();
    Object.assign(textureAverages, def.textureAverage);
    this.maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), matchMedia('(pointer: coarse)').matches ? 4 : 16);   // less texture memory on tablets / phones
    this.base = base;
  }
  // colour of a textured material: the tint divided by the texture's own mean (textureMean), so the surface reads as the tint and
  // the texture only adds the grain (Avihai 22.12.2026: the frame came out almost black)
  paint(m, tint, k = this.shade) {
    m.color.set(tint || '#ffffff'); const t = this.def[m.name]?.textureMean;
    if (t) m.color.setRGB(m.color.r * k / t[0], m.color.g * k / t[1], m.color.b * k / t[2]);
    return m;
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
        const t = loadTexture(`${this.base}${d.texture}/${file}.${file === "normal" ? "jpg" : "webp"}`, { kind: srgb ? 'color' : file === 'normal' ? 'normal' : 'data', set: d.texture, onLoad: () => MaterialLibrary.onTexture?.() });
        t.wrapS = t.wrapT = d.mirror ? THREE.MirroredRepeatWrapping : THREE.RepeatWrapping;   // mirror: slabs in a bookmatch
        t.repeat.set(rep, rep);
        t.anisotropy = this.maxAniso;
        return t;
      };
      m.map = tex('color', true);
      const has = (k) => !d.maps || d.mirror !== true || d.maps.includes(k);
      if (has('normal')) { m.normalMap = tex('normal', false); if (d.normalScale) m.normalScale.setScalar(d.normalScale); }
      if (has('roughness')) m.roughnessMap = tex('roughness', false);
      if (!d.maps || d.maps.includes('ao')) { m.aoMap = tex('ao', false); m.aoMapIntensity = 1; }
    }
    if (d.polygonOffset) { m.polygonOffset = true; [m.polygonOffsetFactor, m.polygonOffsetUnits] = d.polygonOffset; }   // faces coplanar with a slab: the slab wins (no flicker)
    m.name = name;
    this.paint(m, this.uniform?.names.includes(name) && !this.uniform.on ? this.uniform.tint : d.tint || d.color);
    this.cache.set(name, m);
    return m;
  }
  // colour by element kind (Avihai 11.12.2026): lighter slabs, burgundy columns, blue beams – or all one plain concrete (display.json kindColors)
  setKindColors(cfg, on) {
    this.uniform = { names: cfg.materials || [], tint: cfg.uniformTint, on };
    for (const n of this.uniform.names) { const m = this.cache.get(n); if (m) this.paint(m, on ? this.def[n].tint : cfg.uniformTint); }
  }
}
