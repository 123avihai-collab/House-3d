// Stone cladding layout (src/finishes/stoneLayout.js) on a street with a slope: never above 65 cm over the paving, level courses,
// half bond, joints kept, no stone laid twice, the anchor inside its stone and in the concrete. Run: node tests/stone.mjs
import fs from 'fs'; import path from 'path';
import { layoutRule, layoutFull, skyline, anchorOf, stoneWeight } from '../src/finishes/stoneLayout.js';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), S = JSON.parse(fs.readFileSync(path.join(root, 'data/finishes/cladding/stone.json')));
const { tile, joint_m: J, bond } = S.stone, A = S.anchor, HT = S.height; let bad = 0; const no = (...a) => { bad++; console.error('x', ...a); };
for (const slope of [0, 0.02, 0.036, 0.05]) for (const [L, sOff] of [[10.977, 0], [1.247, tile.length_m - 1.247]]) for (const mode of ['rule', 'full']) {
  const street = (u) => 279.39 + (L < 2 ? 12.18 + u : u) * slope, o = { L, sOff, street, tile, joint: J, bond, embed: HT.embed_m, datum: 279.39 + HT.rule_m, maxH: HT.rule_m, top: 281.145 };
  const ps = (mode === 'rule' ? layoutRule : layoutFull)(o), tag = `${mode} ${slope} ${L}`;
  if (!ps.length) no(tag, 'no stones');
  for (const p of ps) {
    if (p.u1 - p.u0 < 0.1) no(tag, 'sliver', p.u1 - p.u0);
    if (mode === 'rule' && p.zt > Math.min(p.g0, p.g1) + HT.rule_m + 1e-6) no(tag, 'above the limit', p);
    if (p.u0 < -1e-9 || p.u1 > L + 1e-9 || p.u1 - p.u0 > tile.length_m + 1e-9 || p.zt - Math.min(p.zb0, p.zb1) > tile.height_m + 1e-9) no(tag, 'size', p);
    const a = anchorOf(p, A); if (a && (a.u <= p.u0 || a.u >= p.u1 || a.z >= p.zt || a.z <= Math.min(p.zb0, p.zb1))) no(tag, 'anchor outside its stone');
    if (!a && p.zt - Math.min(p.g0, p.g1) > A.adhesiveOnlyBelow_m) no(tag, 'a stone above the adhesive-only height without an anchor', p);
  }
  const rows = Object.groupBy(ps, p => p.k);
  for (const r of Object.values(rows)) { r.sort((a, b) => a.u0 - b.u0); for (let i = 1; i < r.length; i++) if (Math.abs(r[i].u0 - r[i - 1].u1 - J) > 1e-6) no(tag, 'joint', r[i].u0 - r[i - 1].u1); }
  for (const [k, r] of Object.entries(rows)) for (const p of r) for (const q of rows[+k + 1] || []) if (Math.abs(p.u1 - q.u1) < 0.05 && q.u1 < L - 1e-6 && p.u1 < L - 1e-6) no(tag, 'joints one over the other');
  const sk = skyline(ps, L); if (Math.abs(sk.reduce((a, s) => a + s.u1 - s.u0, 0) - L) > 1e-3 || sk.some(s => s.z == null)) no(tag, 'top line', sk);
}
const back = S.backing.layers.reduce((a, l) => a + l.thickness_m, 0), embed = A.length_m - (tile.thickness_m - A.countersink_m) - back;
if (embed < A.minEmbed_m) no('anchor too short', embed);
if (stoneWeight(tile) > A.maxWeightOne_kg || tile.length_m > A.maxSideOne_m || tile.length_m * tile.height_m > A.maxStone_m2) no('one anchor is not enough');
console.log(bad ? `stone: FAILED (${bad})` : `stone: OK (anchor ${(embed * 100).toFixed(1)} cm in the concrete, stone ${stoneWeight(tile).toFixed(1)} kg)`); process.exit(bad ? 1 : 0);
