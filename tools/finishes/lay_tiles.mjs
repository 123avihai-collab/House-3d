// The best start of every tile layout of the design, calculated once (the phone does not have to): data/finishes/tiling/layout.json.
// Both goals (clean look, least waste) for every space of data/finishes/tiling/design.json. Usage: node tools/finishes/lay_tiles.mjs [--check]
import fs from 'fs'; import path from 'path';
import { TilePlan } from '../../src/tiling/plan.js';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..'), OUT = 'data/finishes/tiling/layout.json';
export const load = () => { const M = JSON.parse(fs.readFileSync(path.join(root, 'data/manifest.json'))), get = (f) => JSON.parse(fs.readFileSync(path.join(root, f))), D = {};
  for (const k of ['tiling', 'tilingExterior', 'tilingCatalog', 'tilingDesign', 'tilingUnitRooms', 'tilingDoorStrips', 'tilingLayout', 'layers', 'stairs', 'fixtures', 'plaster', 'droppedCeiling', 'wallTiling']) D[k] = get(find(M, k)); return D; };
const find = (o, k) => { for (const [a, b] of Object.entries(o)) { if (a === k && typeof b === 'string') return b; if (b && typeof b === 'object') { const r = find(b, k); if (r) return r; } } return null; };
if (process.argv[1] === new URL(import.meta.url).pathname) {
  const P = new TilePlan({ ...load(), tilingLayout: null }), auto = {};
  for (const s of P.sets) for (const z of s.zones) for (const g of P.C.goals) { const c = { ...P.choice[z], goal: g.id }, k = P.autoKey(z, c); auto[k] ||= P.optimum(z, c); }
  const text = JSON.stringify({ _doc: 'נקודת ההתחלה הטובה ביותר של כל פריסה (הזזה בס"מ), מחושבת מראש. נוצר ע"י tools/finishes/lay_tiles.mjs, לא לערוך ידנית. שינוי בתוכניות הריצוף מחושב במקום.', source: 'src/tiling/plan.js; data/finishes/tiling/design.json', auto }, null, 1) + '\n';
  if (process.argv.includes('--check')) { if (fs.readFileSync(path.join(root, OUT), 'utf8') !== text) { console.error('layout.json is not up to date: node tools/finishes/lay_tiles.mjs'); process.exit(1); } console.log(`tile layouts: ${Object.keys(auto).length}, up to date`); }
  else { fs.writeFileSync(path.join(root, OUT), text); console.log(`${Object.keys(auto).length} layouts -> ${OUT}`); }
}
