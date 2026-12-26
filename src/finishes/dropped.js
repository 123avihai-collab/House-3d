import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// The dropped ceilings as they are built (Avihai 24.12.2026): raw gypsum boards with the openings of the lamps, and above them the
// profiles, the wall tracks and the hangers up to the concrete. Layers – the boards ("droppedCeiling"), what holds them ("droppedFrame") and the division into boards ("droppedSeams").
// Data: data/finishes/dropped-ceiling-build.json (tools/finishes/build_dropped_ceiling.py); looks: data/config/display.json → finishes.gypsum.
export class DroppedCeilings {
  constructor(F) { this.F = F; this.B = F.ctx.data.droppedBuild; this.D = F.D.gypsum; this.items = []; }
  // one box per straight piece, the profiles of an area in one mesh
  bars(list, w, t, dy = 0) {
    const g = [], X = new THREE.Vector3(1, 0, 0);
    for (const [E0, N0, E1, N1, z] of list) {
      const a = new THREE.Vector3(...this.F.V(E0, N0, z + dy)), b = new THREE.Vector3(...this.F.V(E1, N1, z + dy)), d = b.clone().sub(a), L = d.length(); if (L < 0.01) continue;
      g.push(new THREE.BoxGeometry(L, t, w).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(X, d.normalize())).translate((a.x + b.x) / 2, a.y, (a.z + b.z) / 2));
    }
    return g;
  }
  build() {
    const { F, B, D } = this, c = F.ctx.coords, H0 = c.H0, b = B.build, steel = new THREE.MeshStandardMaterial({ color: D.steel, roughness: 0.38, metalness: 0.75 });
    const lit = (col) => F.mat(col, { emissive: new THREE.Color(col), emissiveIntensity: D.glow }), raw = lit(D.board), wet = lit(D.boardWet), joint = new THREE.MeshStandardMaterial({ color: D.joint, roughness: 1 }), edge = new THREE.LineBasicMaterial({ color: F.D.droppedCeilingEdge });
    for (const [k, A] of Object.entries(B.areas)) {
      const boards = new THREE.Group(), frame = new THREE.Group(), line = []; const tri = { r: [], w: [] };
      for (const x of A.boards) {
        const t = tri[x.wet ? 'w' : 'r']; t.push(...F.ringTris(x.ringITM, x.holesITM, x.h), ...F.ringTris(x.ringITM, x.holesITM, x.h + b.board_m));
        for (const r of [x.ringITM, ...x.holesITM]) r.forEach((q, i) => { const n = r[(i + 1) % r.length], A0 = F.V(...q, x.h), B0 = F.V(...n, x.h), A1 = F.V(...q, x.h + b.board_m), B1 = F.V(...n, x.h + b.board_m); t.push(A0, B0, B1, A0, B1, A1); });
        x.ringITM.forEach((q, i) => { const n = x.ringITM[(i + 1) % x.ringITM.length]; line.push(...F.V(q[0], q[1], x.h), ...F.V(n[0], n[1], x.h)); });
      }
      for (const s of A.skirts) { const p = [F.V(...s.a, s.z0), F.V(...s.b, s.z0), F.V(...s.b, s.z1), F.V(...s.a, s.z1)]; tri.r.push(p[0], p[1], p[2], p[0], p[2], p[3]); }
      for (const [q, m] of [['r', raw], ['w', wet]]) if (tri[q].length) boards.add(F.mesh(tri[q], tri[q].map(() => k), m));
      const seams = this.bars(A.seams, D.joint_m, 0.0012, -0.0004), cuts = new THREE.Group(); if (seams.length) cuts.add(new THREE.Mesh(mergeGeometries(seams), joint));   // the division into boards: a layer of its own, the putty covers it (Avihai 26.12.2026)
      const g = [...this.bars(A.mains, b.profile_m[0], b.profile_m[1]), ...this.bars(A.cross, b.profile_m[0], b.profile_m[1]), ...this.bars(A.tracks, D.trackDraw_m, b.track_m[1])];
      for (const [E, N, z0, z1] of A.hangers) { const p = F.V(E, N, (z0 + z1) / 2); g.push(new THREE.BoxGeometry(D.hanger_m, z1 - z0, D.hanger_m).translate(...p)); }
      if (g.length) frame.add(new THREE.Mesh(mergeGeometries(g), steel));
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(line, 3)); const ln = new THREE.LineSegments(lg, edge); ln.visible = false;
      const wb = new THREE.Group(), wf = new THREE.Group(); wb.add(boards, ln); wf.add(frame);
      const zs = [...new Set(A.boards.map(x => x.z))].sort((p, q) => p - q), hs = [...new Set(A.boards.map(x => x.h))].sort((p, q) => p - q), q = A.amounts;
      const rows = [['תחתית הגבס', hs.map(h => `${c.fmtRel(h)} (${(h + H0).toFixed(2)})`).join(' · ')], ['מקום עד הבטון', [...new Set(A.boards.map(x => Math.round((x.z - x.h) * 100)))].sort((p, r) => p - r).map(v => `${v} ס"מ`).join(' · ')], ['שטח', `${A.area_m2.toFixed(1)} מ"ר`],
        ['לוחות', `${q.boards_m2.toFixed(1)} מ"ר גבס ${(b.board_m * 1000).toFixed(1)} מ"מ${q.wet_m2 ? `, מתוכם ${q.wet_m2.toFixed(1)} מ"ר ירוק בחדרים רטובים` : ''}`], ['ניצבים', `ראשיים ${q.mains_m.toFixed(0)} מ' · משניים ${q.cross_m.toFixed(0)} מ' · מסילת קיר ${q.tracks_m.toFixed(0)} מ'`], ['מתלים', `${q.hangers}`],
        ['סטטוס', '⚠ זמני: אין תוכנית הנמכות. מרווחי הניצבים לפי מקובל, לאישור קבלן הגבס']];
      for (const [o, layer, what] of [[wb, 'droppedCeiling', 'לוחות גבס'], [wf, 'droppedFrame', 'ניצבים ומתלים']]) {
        o.traverse(m => { if (m.isMesh) m.userData.dropZ = true; });
        this.items.push(F.add(o, { floor: A.floor, step: 'finishes', layer }, { name: `הנמכת תקרה: ${A.name}, ${what} (זמני)`, kind: 'droppedCeiling', id: `DC-${k}-${layer === 'droppedCeiling' ? 'B' : 'F'}`, status: 'provisional', pickable: true, rows, source: `data/finishes/dropped-ceiling.json, ${B.source}` }));
      }
      if (seams.length) {
        const ws = new THREE.Group(); ws.add(cuts); ws.traverse(m => { if (m.isMesh) m.userData.dropZ = true; }); const [w, l] = b.boardSize_m;
        this.items.push(F.add(ws, { floor: A.floor, step: 'finishes', layer: 'droppedSeams' }, { name: `הנמכת תקרה: ${A.name}, חלוקה ללוחות (זמני)`, kind: 'droppedSeams', id: `DC-${k}-S`, status: 'provisional', pickable: true, onlyWith: 'droppedCeiling',
          rows: [['גודל לוח', `${w * 100}×${l * 100} ס"מ`], ['שטח גבס', `${q.boards_m2.toFixed(1)} מ"ר`], ['לוחות', `לפחות ${Math.ceil(q.boards_m2 / (w * l))}, לפי שטח בלי פחת`], ['חיבורים', `${A.seams.reduce((n, s) => n + Math.hypot(s[2] - s[0], s[3] - s[1]), 0).toFixed(0)} מ' סרט`], ['סטטוס', '⚠ זמני: חלוקה לפי מקובל, לאישור קבלן הגבס']], source: `data/finishes/dropped-ceiling.json, ${B.source}` }));
      }
      (this.show ||= []).push({ z: zs[0], floor: A.floor, on: [boards, frame, cuts], line: ln });
    }
  }
  // like the plaster of a ceiling: gone together with the concrete above it (a cut, the ceiling switch), its outline stays on a cut
  sync(cut, slabOn) {
    for (const s of this.show || []) { const on = cut > s.z + 0.003 && slabOn(s.z); for (const o of s.on) o.visible = on; s.line.visible = !on && cut !== Infinity; }
  }
}
