import * as THREE from 'three';
import { cabinet } from './cabinet.js';
import { WAY } from '../../src/electrical/circuits.js';

// "חשמל" – the main board and the lines in the walls (Avihai 24.12.2026: how many breakers, main switch, secondary switches; where every line passes).
// A tap on a breaker shows its line alone in the model. Data: data/electrical/circuits.json. A proposal for a licensed electrician.
const iso = (t) => `\u2066${t}\u2069`;   // figures keep their direction inside Hebrew
const FL = { ground: 'קומת קרקע', first: "קומה א'", unit: 'יחידות הדיור', all: 'כל הבית' };

// the house before the plaster, open from above, with the lines and the chases. box = what to look at (default: the line, or the lines of the floor)
export function electricView(app) {
  const S = app.store;
  return (fl, id = null, fly = true, at = null, show = null) => {
    const cur = S.get(), on = { ground: ['ground'], first: ['ground', 'first'], unit: ['unit'], all: ['unit', 'ground', 'first', 'roof'] }[fl];
    const floors = Object.fromEntries(Object.entries(cur.floors).map(([k, f]) => [k, k === 'site' ? f : { ...f, visible: on.includes(k), ceiling: fl === 'all' || k !== on.at(-1), slab: true }]));
    S.set({ stageIndex: app.registry.stepById('electricalRough'), floors, systemFilter: null, elCircuit: id, elKeep: null, elShow: show?.ids ?? null, elShowFl: show?.fl || 'all', section: { ...cur.section, hOn: false, vOn: false }, showHidden: false,
      layers: { ...cur.layers, ...Object.fromEntries(['elLines', 'elSupply', 'elShutters', 'lighting', 'sockets', 'elPower', 'switches', 'comm', 'blockWalls'].map(l => [l, true])), plannedHeights: false, buildingLines: false }, ...(cur.plumbing ? { plumbing: { ...cur.plumbing, xray: false } } : {}) }, { label: 'elView' });
    app.tools.inspect.clear(); if (!fly) return;
    const box = at || new THREE.Box3(); if (!at) for (const it of app.registry.items) if (it.meta.line && it.object.visible && (id ? it.meta.line === id : fl === 'all' || it.tags.floor === fl)) box.expandByObject(it.object);
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() / 2, cam = app.viewer.camera, f = app.ui.freeArea(), t = Math.tan(cam.fov * Math.PI / 360);
    app.ui.flyCentred(c, new THREE.Vector3(0.45, 1, 0.75).normalize(), Math.max(4, r / t / Math.min(1, f.w / f.H, f.h / f.H) * app.data.electricalDisplay.circuits.viewFit)); app.viewer.invalidate();
  };
}
export const floorOf = (l) => { const f = new Set(l.segs.map(s => s.floor)); return f.has('roof') ? 'all' : f.has('first') ? 'first' : f.has('ground') ? 'ground' : 'unit'; };

export function electricBoard(app, h) {
  const C = app.data.electricalCircuits; if (!C) return null;
  const S = app.store, B = C.boards.find(b => b.id === 'MDB'), line = Object.fromEntries(C.lines.map(l => [l.id, l])), tr = (a, b) => h('tr', {}, h('td', {}, a), h('td', {}, b)), view = electricView(app);

  const info = h('div', { class: 'elinfo' }), tiles = new Map();
  const pick = (d, go = true) => {
    const l = line[d.id], K = C.classes[d.cls];
    for (const [id, t] of tiles) t.classList.toggle('on', id === d.id);
    info.replaceChildren(h('b', {}, `${d.id}: ${d.name}`), h('table', { class: 'kv' }, ...(d.text ? [tr('מאז', iso(d.text)), tr('כבל', `${iso(d.cable)}, צינור ø${l?.conduit_mm || K.conduit_mm}`)] : []), ...(d.phase ? [tr('פאזה', `L${d.phase}`)] : []),
      ...(l ? [tr('עובר', [...new Set(l.segs.map(s => WAY[s.kind]))].join(' ← ')), tr('אורך', `${l.length_m.toFixed(0)} מ' צינור${l.points.length ? `, ${l.points.length} נקודות` : ''}`), ...(l.voltDrop_pct != null ? [tr('מפל מתח', `${l.voltDrop_pct.toFixed(1)}% בנקודה הרחוקה`)] : [])] : []),
      ...(d.reserve ? [tr('מקום שמור', d.reserve)] : []), ...(d.drawn ? [tr('הקו', d.drawn)] : []), ...(d.ask ? [tr('לבירור', d.ask)] : [])),
      ...(l ? [h('button', { class: 'small', onclick: () => { view('all', null, false); view(floorOf(l)); for (const t of tiles.values()) t.classList.remove('on'); info.replaceChildren(); } }, 'חזרה לכל הקווים'), h('button', { class: 'small', onclick: () => view(floorOf(l), d.id) }, 'מבט מלמעלה')] : []));
    if (go && l) S.set({ elCircuit: d.id, elKeep: null, layers: { ...S.get().layers, elLines: true } }, { label: 'elView' });   // its line alone, where he stands
  };
  const tile = (d) => { const l = line[d.id], t = h('button', { class: 'elbr' + (d.reserve ? ' res' : ''), style: `--c:${C.classes[d.cls].color}`, title: d.name, onclick: () => pick(d) }, h('b', {}, d.id), h('span', {}, d.text || 'CAT6'), h('small', {}, d.name)); if (!l && !d.drawn && !d.reserve) t.classList.add('res'); tiles.set(d.id, t); return t; };
  const sum = (g) => g.circuits.length === 1 ? 'מאז אחד' : `${g.circuits.length} מאזים`;
  const group = (g) => h('div', { class: 'elgrp' }, h('div', { class: 'elrcd' }, h('b', {}, g.name), h('span', { class: 'muted' }, g.poles ? `מפסק פחת ${iso(`${g.poles}×${g.amps}A ${g.mA}mA`)} · ${sum(g)}` : sum(g)), g.why ? h('small', { class: 'muted' }, g.why) : ''), h('div', { class: 'elbrs' }, g.circuits.map(tile)));
  const comm = C.lines.filter(l => l.cls === 'comm').map(l => ({ id: l.id, name: l.name, cls: 'comm', text: '', cable: '' }));
  const sel = S.get().elCircuit, K = Object.values(C.classes);

  const el = h('div', { class: 'elboard' },
    h('p', { class: 'warn' }, 'הצעה, לא לביצוע: אין תוכנית של מתכנן חשמל. חשמלאי מוסמך צריך לאשר.'),
    h('button', { class: 'primary elopen', onclick: () => app.ui.panelView.open('MDB') }, 'פתח את לוח החשמל'),
    h('button', { class: 'elopen', onclick: () => app.ui.panelView.asRemote(true) }, 'הפוך את המסך הזה לשלט'),
    h('div', { class: 'btns' }, C.boards.map(b => h('button', { class: 'small', onclick: () => app.ui.panelView.open(b.id) }, b.short))),
    h('p', { class: 'muted' }, 'לוח חי: מרימים ומורידים מאזים, ורואים מה דולק ומה נופל.'),
    h('h4', {}, 'מה להציג'), cabinet(app, h),
    h('h4', {}, 'חשמל בקירות, לפני הטיח'),
    h('div', { class: 'btns' }, ['ground', 'first', 'unit', 'all'].map(f => h('button', { class: 'small', onclick: () => view(f) }, FL[f])), h('button', { class: 'small', onclick: () => { view('ground', null, false); const it = app.registry.items.find(i => i.meta.id === C.riser.id); app.tools.search.show(it); } }, "העלייה לקומה א'")),
    h('div', { class: 'ellegend' }, K.map(k => h('span', { style: `--c:${k.color}` }, k.label))),
    h('details', { class: 'elmore' }, h('summary', {}, 'שרשורי או לא, ואיפה חוצבים'), h('table', { class: 'kv' }, ...Object.values(C.conduitTypes).map(t => tr(t.corrugated ? 'שרשורי' : 'חלק', `${t.label}: ${t.where}`)), tr('בבלוק', C.chaseRule), tr('בבטון', 'אין חציבה. קו מקווקו על הקיר מראה איפה הצינור בפנים'))),
    h('h4', {}, 'הלוח הראשי'),
    h('table', { class: 'kv' }, tr('מפסק ראשי', `מנתק את כל הבית, ${iso(B.head[0].text)}`), tr('מפסקים משניים', `${B.rcds} מפסקי פחת. כל אחד מגן על קבוצה`), tr('מאזים', `${B.breakers}, מהם ${B.groups.flatMap(g => g.circuits).filter(c => c.reserve).length} שמורים למשהו שעוד לא נסגר`), tr('מקום בלוח', `${B.used} מודולים בשימוש, ${B.spare} פנויים. ${B.rows} שורות של ${B.rowModules}`), tr('מידות', `${iso(B.box[0] + '×' + B.box[1])} מ'. דרוש גובה ${B.needHeight_m} מ'`), tr('חלוקה לפאזות', 'קילוואט, לפני מקדם: ' + Object.entries(B.phases_kW).map(([k, v]) => iso(`${k} ${v}`)).join(' · ')), ...B.head.slice(1).map(x => tr(x.name, x.note))),
    h('p', { class: 'muted' }, 'לחיצה על מאז מציגה במודל רק את הקו שלו. אפור מקווקו = מקום שמור.'), info,
    ...B.groups.map(group), h('div', { class: 'elgrp' }, h('div', { class: 'elrcd' }, h('b', {}, 'תקשורת וצינורות שמורים'), h('small', { class: 'muted' }, C.commCabinet.note)), h('div', { class: 'elbrs' }, comm.map(tile))),
    ...C.boards.filter(b => b.id !== 'MDB').flatMap(b => b.groups.map(g => group({ ...g, name: `${b.name}: ${g.name}` }))));
  if (sel) { const d = [...C.boards.flatMap(b => [...b.groups.flatMap(g => g.circuits)]), ...comm].find(d => d.id === sel); if (d) pick(d, false); }
  return el;
}
