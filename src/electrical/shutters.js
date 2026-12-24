import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// The shutter circuits: the line from the panel to the shutter switches, and from every switch up to the motor end of its box (where the power of
// the motor belongs – Avihai 24.12.2026). Data: data/electrical/shutters.json (tools/electrical/propose_points.py). A proposal.
export function buildShutterCircuits(ctx, add) {
  const { data, coords } = ctx, S = data.electricalShutters, D = data.electricalDisplay?.shutters; if (!S || !D) return [];
  const L = (p) => coords.toLocal(...p), UP = new THREE.Vector3(0, 1, 0), items = [], std = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, emissive: new THREE.Color(color), emissiveIntensity: D.glow });
  const lineM = std(D.lineColor), motorM = std(D.motorColor), r = S.conduitD_mm / 2000;
  const pipe = (pts) => { const g = []; for (let i = 0; i + 1 < pts.length; i++) { const a = L(pts[i]), d = L(pts[i + 1]).sub(a), n = d.length(); if (n < 1e-3) continue; g.push(new THREE.CylinderGeometry(r, r, n + r, D.segments).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize())).translate(...a.addScaledVector(d, 0.5).toArray())); } return g; };
  const note = `${S.source}.`;
  for (const c of S.circuits) {
    const base = { floor: c.floor, system: 'electrical', stage: 'finishes', layer: 'elShutters', step: 'electricalRough' };
    const g = new THREE.Group(); g.add(new THREE.Mesh(mergeGeometries(c.runs3d.flatMap(pipe)), lineM));
    items.push(add(g, base, { name: `קו ${c.name} (${c.id})`, kind: 'elShutterLine', id: `SC-${c.id}`, status: 'provisional', source: 'data/electrical/shutters.json', note,
      rows: [['מהלוח', c.panel], ['הגנה', `${c.breaker}, פחת ${c.rcd_mA} מ"א`], ['כבל', `${c.supplyCable} בצינור ø${S.conduitD_mm}`], ['אורך הקו', `${c.lineLength_m.toFixed(1)} מ'`], ['תוואי', 'במילוי הרצפה, ממפסק למפסק, ועלייה בקיר לכל מפסק'], ['זרם כשכולם פועלים יחד', `כ-${c.amps} אמפר (המנועים בלי נתון יצרן לפי הנחה)`], ['תריסים', [...new Set(c.motors.map(m => m.window))].join(', ')]] }));
    for (const m of c.motors) {
      const q = new THREE.Group(), v = m.variant, end = L(m.boxITM); q.add(new THREE.Mesh(mergeGeometries(pipe(m.cable3d)), motorM));
      const b = new THREE.Mesh(new THREE.SphereGeometry(D.entryR_m, 16, 12), motorM); b.position.copy(end); q.add(b);
      const d = document.createElement('div'); d.className = 'lbl'; d.textContent = `חשמל למנוע ${m.window}`; const lb = new CSS2DObject(d); lb.position.copy(end); q.add(lb);
      items.push(add(q, base, { name: `חשמל למנוע התריס ${m.window}`, kind: 'elShutterMotor', id: `SM-${m.window}${v?.show === 'changed' ? '~' + v.change : ''}`, ...(v ? { variant: v } : {}), status: 'provisional', source: 'data/electrical/shutters.json', note,
        rows: [['מהמפסק', m.switch], ['כבל', `${c.motorCable} בצינור ø${S.conduitD_mm}`], ['אורך', `${m.length_m.toFixed(2)} מ'`], ['כניסה לארגז', `${coords.fmtH(m.boxITM[2])}, בקצה הקרוב למפסק. שם יושב ראש המנוע`], ['מנוע', `${m.motor_Nm} ניוטון-מטר, ${m.ampsKnown ? m.amps + ' אמפר' : `כ-${m.amps} אמפר (הנחה)`}`], ['מעגל', `${c.id} · ${c.breaker}`]] }));
    }
  }
  return items;
}
