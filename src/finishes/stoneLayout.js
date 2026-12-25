// Course layout of the stone cladding on the street wall – pure, no three.js (tests/stone.mjs).
// u runs along the wall from its low (west) end; a whole stone starts at u = -sOff (mod stone + joint). Levels are absolute, one
// set for all the walls. street(u) = the paving at the wall face.
const EPS = 1e-6;

// courses of level tops T0 + k·(h + J); a stone is laid when keep(top, low street under it) says so
function lay({ L, sOff, street, tile, joint, bond, embed, tops, keep }) {
  const out = [], P = tile.length_m + joint;
  for (const { k, zt } of tops) {
    const off = bond === 'half' && ((k % 2) + 2) % 2 ? P / 2 : 0;
    for (let i = Math.floor((sOff - off) / P) - 1; ; i++) {
      const s0 = off + i * P - sOff; if (s0 > L - EPS) break;
      const u0 = Math.max(0, s0), u1 = Math.min(L, s0 + tile.length_m); if (u1 - u0 < 0.005) continue;
      const g0 = street(u0), g1 = street(u1);
      if (!keep(zt, Math.min(g0, g1)) || zt <= Math.min(g0, g1) + 0.005) continue;
      const z = (g) => Math.min(zt, Math.max(zt - tile.height_m, g - embed));
      out.push({ k, u0, u1, zt, zb0: z(g0), zb1: z(g1), g0, g1, whole: u1 - u0 > tile.length_m - EPS });
    }
  }
  return out;
}

// neighbourhood detail 5.1 / 3.3: at most maxH above the paving, level courses, a new course as soon as its top fits
export function layoutRule(o) {
  const M = o.tile.height_m + o.joint, tops = [];
  for (let k = -3; k < 12; k++) tops.push({ k, zt: o.datum + k * M });
  return lay({ ...o, tops, keep: (zt, g) => zt <= g + o.maxH + EPS });
}

// stone over the whole wall: courses from under the coping down
export function layoutFull(o) {
  const M = o.tile.height_m + o.joint, tops = [];
  for (let k = 0; k < 12; k++) tops.push({ k, zt: o.top - k * M });
  return lay({ ...o, tops, keep: () => true });
}

// top line of the stones along the wall: [{u0, u1, z}], for the plaster above them
export function skyline(pieces, L) {
  const cuts = [...new Set([0, L, ...pieces.flatMap(p => [p.u0, p.u1])].map(u => +u.toFixed(5)))].sort((a, b) => a - b), out = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const m = (cuts[i] + cuts[i + 1]) / 2, near = pieces.filter(p => p.u0 - 0.006 <= m && p.u1 + 0.006 >= m);
    const z = near.length ? Math.max(...near.filter(p => p.u0 <= m && p.u1 >= m).map(p => p.zt), Math.min(...near.map(p => p.zt))) : null;
    const l = out.at(-1); if (l && l.z === z) l.u1 = cuts[i + 1]; else out.push({ u0: cuts[i], u1: cuts[i + 1], z });
  }
  return out;
}

export const stoneWeight = (t) => t.length_m * t.height_m * t.thickness_m * t.density_kg_m3;

// one anchor in the centre of a stone; none in a sliver
export function anchorOf(p, A) {
  const hs = [p.zt - p.zb0, p.zt - p.zb1], hm = (hs[0] + hs[1]) / 2;
  if (p.u1 - p.u0 < A.minPiece_m || Math.min(...hs) < A.minPiece_m) return null;
  return { u: (p.u0 + p.u1) / 2, z: p.zt - hm / 2, required: p.zt - Math.min(p.g0, p.g1) > A.adhesiveOnlyBelow_m };
}
