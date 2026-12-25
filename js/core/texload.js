import * as THREE from 'three';

// Every texture of the model is loaded here. Avihai 25.12.2026: "הצבעים של המודל נעלמו. הטקסטורות ... הכל נעלם לי": an image that did not arrive
// (a weak phone connection) was never asked for again, and its material was drawn washed out. Now: until the image is here a flat stand-in keeps the right
// colour, a failed image is asked for again, and again when the network or the tab comes back.
const WAIT_ms = [800, 2500, 6000, 15000], images = new THREE.ImageLoader(), waiting = new Set();
export const textureAverages = {};   // texture folder -> the mean of its colour image, linear (data/materials/materials.json)
export const textureState = { pending: 0, failed: waiting, onChange: null };
const pixel = (rgb) => { const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'); x.fillStyle = `rgb(${rgb.map(v => Math.round(v * 255)).join(',')})`; x.fillRect(0, 0, 1, 1); return c; };
const srgb = (v) => v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
const FLAT = { normal: [0.5, 0.5, 1], data: [1, 1, 1] };

// kind: 'color' (set = its texture folder), 'normal' or 'data' (roughness, ao)
export function loadTexture(url, { kind = 'color', set, onLoad } = {}) {
  const average = textureAverages[set];
  const t = new THREE.Texture(pixel(kind === 'color' ? (average ? average.map(srgb) : [1, 1, 1]) : FLAT[kind]));
  if (kind === 'color') t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true; textureState.pending++;
  let n = 0;
  const ask = () => images.load(url, (img) => {
    t.dispose(); t.image = img; t.needsUpdate = true;   // another size: the stand-in's GPU copy goes first
    textureState.pending--; waiting.delete(again); textureState.onChange?.(); onLoad?.(t);
  }, undefined, () => {
    if (n < WAIT_ms.length) return void setTimeout(ask, WAIT_ms[n++]);
    waiting.add(again); textureState.onChange?.();
  });
  const again = () => { waiting.delete(again); n = 0; ask(); };
  ask(); return t;
}
export const retryTextures = () => { for (const f of [...waiting]) f(); textureState.onChange?.(); };
addEventListener('online', retryTextures);
document.addEventListener('visibilitychange', () => { if (!document.hidden) retryTextures(); });
