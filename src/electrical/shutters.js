import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// The shutters: from every shutter switch up to the motor end of its box (the line from the panel to the switches: src/electrical/circuits.js) (where the power of
// the motor belongs – Avihai 24.12.2026). Data: data/electrical/shutters.json (tools/electrical/propose_points.py). A proposal.
export function buildShutterCircuits(ctx, add) {
  const { data, coords } = ctx, S = data.electricalShutters, D = data.electricalDisplay?.shutters; if (!S || !D) return [];
  const L = (p) => coords.toLocal(...p), UP = new THREE.Vector3(0, 1, 0), items = [], std = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, emissive: new THREE.Color(color), emissiveIntensity: D.glow });
  const motorM = std(D.motorColor), r = S.conduitD_mm / 2000;
  const pipe = (pts) => { const g = []; for (let i = 0; i + 1 < pts.length; i++) { const a = L(pts[i]), d = L(pts[i + 1]).sub(a), n = d.length(); if (n < 1e-3) continue; g.push(new THREE.CylinderGeometry(r, r, n + r, D.segments).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize())).translate(...a.addScaledVector(d, 0.5).toArray())); } return g; };
  const note = `${S.source}.`;
  for (const c of S.circuits) {
    const base = { floor: c.floor, system: 'electrical', stage: 'finishes', layer: 'elShutters', step: 'electricalRough' };
    for (const m of c.motors) {
      const q = new THREE.Group(), v = m.variant, end = L(m.boxITM); q.add(new THREE.Mesh(mergeGeometries(pipe(m.cable3d)), motorM));
      const b = new THREE.Mesh(new THREE.SphereGeometry(D.entryR_m, 16, 12), motorM); b.position.copy(end); q.add(b);
      const d = document.createElement('div'); d.className = 'lbl sh-pow'; d.textContent = `${m.prepared ? 'הכנה לתריס' : 'חשמל למנוע'} ${m.window}`; const lb = new CSS2DObject(d); lb.position.copy(end); q.add(lb);
      items.push(add(q, base, { name: `${m.prepared ? 'הכנת חשמל לתריס' : 'חשמל למנוע התריס'} ${m.window}`, kind: 'elShutterMotor', switch: m.switch, id: `SM-${m.window}${v?.show === 'changed' ? '~' + v.change : ''}`, ...(v ? { variant: v } : {}), status: 'provisional', source: 'data/electrical/shutters.json', note,
        rows: [['מהמפסק', m.switch], ['כבל', `${c.motorCable} בצינור ø${S.conduitD_mm}`], ['אורך', `${m.length_m.toFixed(2)} מ'`], ['כניסה לארגז', `${coords.fmtH(m.boxITM[2])}, בקצה הקרוב למפסק. שם יושב ראש המנוע`], ['מנוע', m.prepared ? 'אין תריס בתוכניות. הקו מוכן, הקצה סגור בקופסה' : `${m.motor_Nm} ניוטון-מטר, ${m.ampsKnown ? m.amps + ' אמפר' : `כ-${m.amps} אמפר (הנחה)`}`], ['מעגל', `${c.id} · ${c.breaker}`]] }));
    }
  }
  return items;
}
