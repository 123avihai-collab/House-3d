// Names shown to Avihai (11.12.2026: "אני מעדיף שלא יהיה שמות שלא קשורים לתוכניות").
// An element is shown by its name on the constructor's sheet (wall W8, beam B-31, column C5). An element with no name on
// its sheet is shown by our name (data/structure/our-names.json, tools/our_names.py: sheet · type + section · location),
// always marked OURS. The model's internal ids (GW17, FS1, BW2, PF3 ...) stay inside the data and are never shown.
export const OURS = 'שם שלנו, לא בגיליון';
const INTERNAL = /^(GW|FW|RW|BW|PW|PF|GS|FS|RS|BS|BU-)\d+/;

const MAPS = new WeakMap();   // per data object (the plumbing editor may pass its own copy)
function build(data) {
  const m = new Map();
  for (const F of [data.floorGround, data.floorFirst, data.floorRoof]) for (const w of F?.walls || []) if (w.tag) m.set(w.id, { label: w.tag, ours: false });
  for (const [id, v] of Object.entries(data.ourNames?.names || {})) if (!m.has(id)) m.set(id, { label: v.name, ours: true, ...v });
  return m;
}
// the base element of an id with a suffix (owner-change pieces "BW2·OC-3-1", split slabs "BS1-south")
const base = (id) => { const s = String(id || ''); const x = s.match(INTERNAL); return x ? x[0] : s; };

// { label, ours } for a model id; an id that is already a sheet name (B-31, C5, a pile number) is returned as is
export function sheetName(data, id) {
  if (id == null || id === '') return { label: '', ours: false };
  if (!data || typeof data !== 'object') return { label: String(id), ours: false };
  if (!MAPS.has(data)) MAPS.set(data, build(data)); const MAP = MAPS.get(data);
  return MAP.get(String(id)) || MAP.get(base(id)) || { label: INTERNAL.test(String(id)) ? 'ללא שם בגיליון' : String(id), ours: false };
}
export const shown = (data, id) => sheetName(data, id).label;
// the label text with its mark, for an info row or a list
export const shownFull = (data, id) => { const n = sheetName(data, id); return n.ours ? `${n.label} (${OURS})` : n.label; };

// internal model id (GW15, BU-1, "קורה ללא מספר 30/70" …) – never shown to Avihai (11.12.2026: "שלא יהיה שמות שלא קשורים לתוכניות")
export const isInternal = (id) => INTERNAL.test(String(id || '')) || /^קורה ללא מספר/.test(String(id || ''));
// what to show in the bold "id" slot of a list for a registry meta: the sheet name (W8, B-44, C13), or '' when the element has
// only our name (it is already in meta.name)
export function idOf(m) {
  const id = String(m?.id || '');
  if (!isInternal(id)) return id;
  const l = String(m?.label || '');
  return l && !l.includes(' · ') && !isInternal(l) ? l : '';
}
