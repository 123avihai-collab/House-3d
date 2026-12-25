// Large porcelain slabs on the bathroom walls (src/tiling/walls.js) and the falling floors of the showers (data/plumbing/fixtures.json) – pure data, no browser.
// Prints the tables of docs/verification/wall-slabs.md with --table.
import fs from 'fs'; import { wallRuns, countSlabs } from '../src/tiling/walls.js'; import { fallAt } from '../src/tiling/layout.js';
const J = (f) => JSON.parse(fs.readFileSync(new URL('../' + f, import.meta.url))), P = J('data/finishes/plaster/surfaces.json'), T = J('data/finishes/wall-tiling.json'), X = J('data/plumbing/fixtures.json'), DC = J('data/finishes/dropped-ceiling.json').floors, TL = J('data/finishes/tiling/surfaces.json').rooms, bad = [], table = process.argv.includes('--table');
const inside = (R, [x, y]) => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) if ((R[i][1] > y) !== (R[j][1] > y) && x < (R[j][0] - R[i][0]) * (y - R[i][1]) / (R[j][1] - R[i][1]) + R[i][0]) c = !c; return c; };
const area = (R) => Math.abs(R.reduce((a, p, i) => { const q = R[(i + 1) % R.length], o = R[0]; return a + (p[0] - o[0]) * (q[1] - o[1]) - (q[0] - o[0]) * (p[1] - o[1]); }, 0) / 2);
let all = 0; for (const r of X.rooms) {
  const key = P.ceilings.find(s => s.floor === r.floor && inside(s.ringITM, r.eyeITM))?.room, z0 = r.finishRel, z1 = DC[r.floor].height_rel, runs = wallRuns(P.walls.filter(s => s.floor === r.floor && s.side === 'in' && s.room === key), z0, z1, T), q = countSlabs(runs, z1 - z0, T); all += q.order;
  if (runs.length < 4) bad.push(`${r.id}: ${runs.length} walls`); if (T.slab.h_m < z1 - z0) bad.push(`${r.id}: the slab is lower than the room`); if (q.narrow < T.minCut_m) bad.push(`${r.id}: a piece of ${q.narrow.toFixed(3)} m`);
  for (const w of runs) { const sum = w.slabs.reduce((a, s) => a + s.u1 - s.u0, 0) + (w.slabs.length - 1) * T.joint_m; if (Math.abs(sum - (w.u1 - w.u0)) > 0.003) bad.push(`${r.id} ${w.owners}: slabs ${sum.toFixed(3)}, wall ${(w.u1 - w.u0).toFixed(3)}`); }
  if (table) console.log(`| ${r.label} | ${(z1 - z0).toFixed(2)} | ${runs.map(w => w.slabs.map(s => Math.round((s.u1 - s.u0) * 100)).join('+')).join(' · ')} | ${q.whole} | ${q.cut} | ${q.order} | ${q.area.toFixed(1)} | ${Math.round(q.narrow * 100)} |`);
}
for (const s of X.showers) {
  const F = s.fall, W = X.wetFloors[F.room], R = TL.find(r => r.room === F.room), low = Math.max(...F.holeITM.map(p => -fallAt(F, ...p))), near = Math.min(...F.holeITM.map(p => -fallAt(F, ...p))), sum = W.reduce((a, p) => a + area(p.ringITM) - p.holesITM.reduce((b, h) => b + area(h), 0), 0) + area(F.holeITM);
  if (Math.abs(sum - R.area) > 0.01) bad.push(`${s.id}: floor ${sum.toFixed(3)}, room ${R.area}`); if (Math.abs(near - F.drop_m) > 0.001) bad.push(`${s.id}: the floor meets the channel at ${near}, not ${F.drop_m}`); if (F.fillLeft_m < 0.05 || F.concrete.length) bad.push(`${s.id}: no room for the channel ${F.fillLeft_m} ${F.concrete}`);
  if (table) console.log(`| ${s.label} | ${F.slope * 100}% | ${(F.run_m * 100).toFixed(1)} | ${(F.drop_m * 100).toFixed(1)} | ${F.length_m * 100} | ${(F.fillLeft_m * 100).toFixed(1)} | ${s.drain} |`);
}
if (bad.length) { console.error('walls: FAILED', bad); process.exit(1); } console.log(`walls: OK, ${all} slabs`);
