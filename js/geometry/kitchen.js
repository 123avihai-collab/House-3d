import * as THREE from 'three';
import { indoor, MaterialLibrary } from '../core/materials.js';
import { loadTexture } from '../core/texload.js';

// The kitchen of the ground floor – data/architecture/kitchen.json (tools/kitchen/pack_kitchen.py), from its 3D Builds design ("מטבח רקפות 5187"), standing on
// the walls of the model. Avihai 25.12.2026: "תכניס אותו, אבל אני יודע כבר מראש שהוא לא משהו": a first place and sizes, not a final kitchen. No dimensions here.
const bytes = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
export function buildKitchen({ data, coords, registry, scene, display, materials }) {
  const K = data.kitchen; if (!K) return;
  const D = display.kitchen, L = display.fixtures.look, mats = new Map(), cm = (m) => `${+(m * 100).toFixed(1)} ס"מ`;
  const mat = (p) => {
    const k = p.look === 'oak' ? 'oak' : p.look + p.color; if (mats.has(k)) return mats.get(k);
    const q = D.look[p.look], m = indoor(p.look === 'oak' ? materials.get(D.oak) : new THREE.MeshPhysicalMaterial({ color: p.color, ...q }), L.light);
    if (p.look === 'stone') { m.map = loadTexture(`${D.stone.texture}/color.webp`, { set: D.stone.texture, onLoad: () => MaterialLibrary.onTexture?.() }); m.map.wrapS = m.map.wrapT = THREE.RepeatWrapping; m.map.repeat.setScalar(1 / D.stone.size_m); m.map.anisotropy = 8; m.color.set('#ffffff'); }
    mats.set(k, m); return m;
  };
  const geo = (p) => {
    const g = new THREE.BufferGeometry(), P = Float32Array.from(new Uint16Array(bytes(p.pos)), (v, i) => (v + p.at[i % 3]) * K.unit_m), N = Float32Array.from(new Int8Array(bytes(p.nrm)), v => v / 127);
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(p.idx)), 1));
    if (p.look === 'oak' || p.look === 'stone') { const uv = new Float32Array(P.length / 3 * 2); for (let i = 0; i < uv.length / 2; i++) { const [x, y, z] = P.subarray(i * 3), flat = Math.abs(N[i * 3 + 2]) > 0.7; uv.set(flat ? [x, y] : [z, Math.abs(N[i * 3]) > 0.7 ? y : x], i * 2); } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }
    return g;
  };
  const dir = ([E, N]) => new THREE.Vector3(E, 0, -N).normalize(), place = new THREE.Matrix4().makeBasis(dir(K.xDir), dir(K.yDir), new THREE.Vector3(0, 1, 0)).setPosition(coords.toLocal(...K.originITM, coords.H0));
  for (const q of K.groups) {
    const g = new THREE.Group(); for (const p of K.parts) if (p.group === q.id) { const m = new THREE.Mesh(geo(p), mat(p)); m.castShadow = m.receiveShadow = !['glass', 'led'].includes(p.look); g.add(m); }
    g.applyMatrix4(place); g.updateMatrixWorld(true); scene.add(g);
    const [l, d, h] = q.size_m;
    registry.add(g, { floor: K.floor, system: 'finishes', stage: 'furniture', layer: q.layer || (q.id === 'KT-STOOLS' ? 'kitchenStools' : 'kitchen') }, { status: K.status, id: q.id, name: `מטבח: ${q.name}`, kind: 'kitchen', frameBox: true, source: K.source,
      size: [['אורך', l.toFixed(2)], ['עומק', d.toFixed(2)], ['גובה', h.toFixed(2)]], rows: [...q.rows, ['מהריצוף', `${cm(q.bottomRel)} עד ${cm(q.topRel)}`], ...K.findings.map((f, i) => [i ? '' : 'לבדוק', f.text])],
      note: 'עיצוב, לא סופי ולא לייצור. מידות המכשירים הן הנחה עד בחירת דגמים. פנים הארונות והמגירות נמצאים בעיצוב ב-3D Builds.' });
  }
}
