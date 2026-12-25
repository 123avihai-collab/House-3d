// Interactive structural plans – K-400 (foundations & piles).
// Data: data/plans/k400.json (tools/plans/build_k400.py) · display constants: data/config/plans.json
import { pileElevation, pileSection, beamSection, beamElevation, columnSection, role, col } from './sketch.js';
import { mount, disposeActive, beamSpec, pileSpec, columnSpec, wallSpec, slabSpec } from './rebar3d.js';

import { shell } from './shell.js';
import { openQuestions } from './questions.js';

// host: the element the plans are drawn in. model: set when they are open inside the 3D model – { show3D(kind, id, sheet), close() }
let host = document, model = null;
const $ = (s) => host.querySelector(s);
const NS = 'http://www.w3.org/2000/svg';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f2 = (v) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(2);
const n1 = (v) => (Math.round(v * 10) / 10).toLocaleString('he-IL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const n2 = (v) => v.toLocaleString('he-IL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const n0 = (v) => Math.round(v).toLocaleString('he-IL');

const ZONE = { basement: 'בתחתית המרתף', ground: 'מחוץ למרתף (קומת קרקע / חומות)' };
const LAYER_HE = { groundBeams: 'קורות יסוד – מרתף (K-11)', groundFloorBeams: 'קורות יסוד – קומת קרקע (K-21)', ceilingBeams: 'קורות מעל המרתף (K-21)' };
const ROLE_HE = {
  long: ['מוטות אורך', 'השלד הראשי. רצים לכל האורך ונושאים את הכוחות'],
  top: ['ברזל עליון', 'מוטות בחלק העליון של הקורה'],
  tie: ['חישוקים / ספירלה', '"טבעות" שעוטפות את המוטות ומחזיקות אותם במקום'],
  ring: ['טבעות חיזוק', 'שומרות על צורת כלוב הברזל בזמן ההרמה וההכנסה לקידוח'],
  start: ['קוצים', 'מוטות שבולטים מהבטון ונכנסים לאלמנט הבא (קורה / קיר)'],
  mesh: ['רשת', 'מוטות בשני כיוונים בפסיעה קבועה לכל השטח'],
};
const KIND_HE = { slab: 'רצפה / תקרה', beam: 'קורה', column: 'עמוד', wall: 'קיר בטון' };
const FL_COLOR = { slab: '#0d9488', beam: '#1d4ed8', column: '#7c3aed', wall: '#a8875a' };   // wall = reinforced concrete, sand/ochre like the 3D model
const DISCREP_COLOR = '#dc2626';
const volTxt = (e) => e.overlap_m3 > 0.0005 ? `${n2(e.netVolume_m3)} מ"ק נטו (ברוטו ${n2(e.volume_m3)}, ${n2(e.overlap_m3)} מ"ק כבר נספרו ב${(e.overlapWith || []).join(' / ')})` : `${n2(e.volume_m3)} מ"ק`;
const netVol = (e) => (e.netVolume_m3 != null ? e.netVolume_m3 : (e.volume_m3 || 0));

const state = { cfg: null, D: null, data: null, view: null, sel: null, layers: {}, colorMode: 'dia', measure: null, els: new Map(), sheetId: 'K-400', floors: null, floor: null, bgSel: {} };

/* ---------- geometry: ITM → K-400 sheet pt ---------- */
let G;
function toSheet(E, N) {
  const dE = E - G.tx, dN = N - G.ty, c = Math.cos(G.theta_rad), s = Math.sin(G.theta_rad);
  const X = dE * c + dN * s, Y = -dE * s + dN * c;
  return [X * G.ptPerM, -Y * G.ptPerM];
}
const ringPath = (r) => r.map(([E, N], i) => { const [x, y] = toSheet(E, N); return (i ? 'L' : 'M') + x.toFixed(2) + ',' + y.toFixed(2); }).join('') + 'Z';
function beamRing(b) {
  const [[E1, N1], [E2, N2]] = b.axisITM; const L = Math.hypot(E2 - E1, N2 - N1);
  const nx = -(N2 - N1) / L * b.width_m / 2, ny = (E2 - E1) / L * b.width_m / 2;
  return [[E1 + nx, N1 + ny], [E2 + nx, N2 + ny], [E2 - nx, N2 - ny], [E1 - nx, N1 - ny]];
}

/* ---------- names: only names from the sheets; elements with no name get a descriptive name of ours ---------- */
const OURS_TAG = 'שם שלנו, לא בגיליון';
const OURS_KIND = { slab: 'רצפה', beam: 'קורה', column: 'עמוד', wall: 'קיר' };
function ringC(r) { return [r.reduce((a, p) => a + p[0], 0) / r.length, r.reduce((a, p) => a + p[1], 0) / r.length]; }
function whereIn(E, N, bb) {
  const fx = (E - bb[0]) / Math.max(bb[2] - bb[0], 1e-6), fy = (N - bb[1]) / Math.max(bb[3] - bb[1], 1e-6);
  const ns = fy > 2 / 3 ? 'צפון' : fy < 1 / 3 ? 'דרום' : '', ew = fx > 2 / 3 ? 'מזרח' : fx < 1 / 3 ? 'מערב' : '';
  return ns && ew ? ns + '-' + ew : ns || ew || 'מרכז';
}
function bboxOf(pts) { const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; }
function uniq(list) {   // parts [head, where]: same name twice → head gets א', ב'…
  const n = {}, k = {}; const L = 'אבגדהוזחטיכלמנסעפצקרשת', full = (x) => x._p.filter(Boolean).join(', ');
  for (const x of list) n[full(x)] = (n[full(x)] || 0) + 1;
  for (const x of list) { const f = full(x); if (n[f] > 1) { k[f] = (k[f] || 0) + 1; x._p[0] += ` ${L[k[f] - 1]}'`; } }
  for (const x of list) { x.dname = full(x); delete x._p; }
}
function buildNames() {
  state.nameMap = {}; state.nameBySheet = {};
  for (const F of state.floors.floors) {
    const map = state.nameBySheet[F.id] = {};
    const cOf = (e) => e.kind === 'beam' ? [(e.axis[0][0] + e.axis[1][0]) / 2, (e.axis[0][1] + e.axis[1][1]) / 2] : ringC(e.kind === 'wall' ? e.rings[0] : e.ring);
    const bb = bboxOf(F.elements.map(cOf));
    const named = [];
    for (const e of F.elements) {
      let n = null;
      if (e.kind === 'column') n = e.label;
      else if (e.kind === 'beam' && /^B-\d+[A-Z]?$/.test(e.id)) n = e.id;
      else if (e.kind === 'wall') { const t = [...new Set((e.sections || []).filter((q) => /^W\d+$/.test(q)))]; if (t.length) n = t.join('/'); }
      e.dname = n; e.ours = !n; if (n) named.push([n, cOf(e)]);
      if (!n && e.ourName) { e.dname = e.ourName; e.fixedOurs = true; }
    }
    const ours = [];
    for (const e of F.elements) {
      if (!e.ours || e.fixedOurs) continue;
      const [E, N] = cOf(e);
      const size = e.kind === 'beam' ? `${Math.round(e.width_m * 100)}/${Math.round(e.depth_m * 100)}` : `${Math.round(e.thickness_m * 100)} ס"מ`;
      let near = ''; let best = 1e9;
      for (const [nn, [x, y]] of named) { const d = Math.hypot(x - E, y - N); if (d < best) { best = d; near = nn; } }
      const above = (e.name || '').match(/מעל (W\d+)/), kind = /^מעקה גג/.test(e.name || '') ? 'מעקה גג' : OURS_KIND[e.kind];
      e._p = [`${F.id} ${kind} ${size}`, whereIn(E, N, bb), above ? 'מעל ' + above[1] : near && best < 4 ? 'ליד ' + near : ''];
      ours.push(e);
    }
    uniq(ours);
    for (const e of F.elements) { map[e.id] = e.dname; if (!state.nameMap[e.id]) state.nameMap[e.id] = e.dname; }
  }
  // K-400: piles and beams are numbered on the sheet, the rest get names of ours
  const d = state.data, map = state.nameBySheet['K-400'] = {};
  const bb = bboxOf(d.plot.ringITM);
  const ours = [];
  const nm = (o, kind, ring, extra) => { if (o.ourName) { o.dname = o.ourName; o.ours = true; return; } const [E, N] = ringC(ring); o._p = [`K-400 ${kind}${extra ? ' ' + extra : ''}`, whereIn(E, N, bb)]; o.ours = true; ours.push(o); };
  for (const w of d.basementWalls) nm(w, 'קיר מרתף', w.footprintITM || w.parts[0].ringITM);
  for (const f of d.footings) nm(f, 'יסוד חומה', f.ringITM, `${Math.round(f.width_m * 100)} ס"מ`);
  for (const c of d.pileCaps) { c.dname = c.ourName || `K-400 ראש כלונס כפול לכלונסאות ${c.piles.join(' ו-')}`; c.ours = true; }
  for (const w of d.perimeterWalls || []) nm(w, 'חומה', w.ringITM, `${Math.round(w.thickness_m * 100)} ס"מ`);
  uniq(ours);
  for (const o of [...d.basementWalls, ...d.footings, ...d.pileCaps, ...(d.perimeterWalls || [])]) { map[o.id] = o.dname; if (!state.nameMap[o.id]) state.nameMap[o.id] = o.dname; }
  state.nameRe = new RegExp('(?<![A-Za-z0-9])(' + Object.keys(state.nameMap).filter((k) => /^(GW|GS|FW|FS|RW|RS|BW|BS|PF|PW|PC|BU-)/.test(k)).sort((a, b) => b.length - a.length).map((k) => k.replace(/[-]/g, '\\-')).join('|') + ')(?![A-Za-z0-9])', 'g');
}
function nameOf(id) { return (state.nameBySheet[state.sheetId] || {})[id] || state.nameMap[id] || id; }
function scrubText(t) { return state.nameRe ? t.replace(state.nameRe, (m) => nameOf(m)) : t; }
function scrubNode(root) {   // replace internal ids in visible text with sheet names / names of ours
  if (!state.nameRe) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.parentNode && /^(SCRIPT|STYLE|TEXTAREA)$/.test(n.parentNode.nodeName)) continue; const v = n.nodeValue; state.nameRe.lastIndex = 0; if (state.nameRe.test(v)) { state.nameRe.lastIndex = 0; n.nodeValue = scrubText(v); } }
  if (root.querySelectorAll) for (const a of root.querySelectorAll('[aria-label],[title]')) for (const at of ['aria-label', 'title']) { const v = a.getAttribute(at); if (v) { state.nameRe.lastIndex = 0; if (state.nameRe.test(v)) { state.nameRe.lastIndex = 0; a.setAttribute(at, scrubText(v)); } } }
}
function watchNames() {
  scrubNode(host);
  new MutationObserver((ms) => { for (const m of ms) { if (m.type === 'characterData') { const v = m.target.nodeValue; state.nameRe.lastIndex = 0; if (state.nameRe.test(v)) { state.nameRe.lastIndex = 0; m.target.nodeValue = scrubText(v); } } else for (const n of m.addedNodes) { if (n.nodeType === 3) { const v = n.nodeValue; state.nameRe.lastIndex = 0; if (state.nameRe.test(v)) { state.nameRe.lastIndex = 0; n.nodeValue = scrubText(v); } } else if (n.nodeType === 1) scrubNode(n); } } })
    .observe(host, { childList: true, subtree: true, characterData: true });
}
const oursChip = (o) => (o && o.ours ? `<span class="chip" title="לאלמנט הזה אין שם בגיליון הקונסטרוקציה">${OURS_TAG}</span>` : '');

/* ---------- boot ---------- */
async function boot() {
  host.innerHTML = shell(!!model);
  const cfg = await (await fetch('data/config/plans.json')).json();
  const sheet = cfg.sheets['K-400'];
  const data = await (await fetch(sheet.data)).json();
  Object.assign(state, { cfg, D: cfg.display, data, sheet });
  G = data.georeference;
  state.piles = Object.fromEntries(data.piles.map((p) => [p.id, p]));
  state.beams = Object.fromEntries(data.beams.map((b) => [b.id, b]));
  state.floors = await (await fetch(cfg.floors.data)).json();
  buildNames();
  const [ax, ay] = toSheet(G.tx, G.ty), [bx, by] = toSheet(G.tx, G.ty + 1);
  $('#pl-north i').style.transform = `rotate(${Math.atan2(bx - ax, -(by - ay)) * 180 / Math.PI}deg)`;
  bindUi();
  const hs = model ? { sheet: null, key: null } : parseHash();
  switchSheet(hs.sheet || 'K-400', true);
  if (hs.key) select(hs.key, true); else renderSummary();
  $('#pl-loading').hidden = true;
  watchNames();
  window.__plansReady = true;
}

function buildSheets() {
  const nav = $('#pl-sheets');
  const tabs = [['K-400', 'K-400 יסודות']].concat(state.floors.floors.map((f) => [f.id, f.id + ' ' + f.short]));
  nav.innerHTML = tabs.map(([id, t]) => `<button type="button" data-sheet="${id}" aria-pressed="${id === state.sheetId}" class="${id === state.sheetId ? 'on' : ''}">${esc(t)}</button>`).join('');
}
function switchSheet(id, quiet) {
  if (!(id === 'K-400' || state.floors.floors.some((f) => f.id === id))) id = 'K-400';
  disposeActive();
  if (state.measure) toggleMeasure();
  state.sheetId = id; state.floor = id === 'K-400' ? null : state.floors.floors.find((f) => f.id === id);
  state.els = new Map(); state.sel = null;
  $('#pl-svg').innerHTML = '';
  buildSheets();
  if (state.floor) buildFloorSvg(); else buildSvg();
  buildLayers(); legend();
  $('#pl-color').hidden = !!state.floor; $('#pl-bg').hidden = !state.floor;
  if (state.floor) {
    const sel = state.bgSel[id] || 'beams';
    $('#pl-bg').innerHTML = state.floor.backgrounds.map((b) => `<option value="${b.id}" ${b.id === sel ? 'selected' : ''}>${esc(b.label)}</option>`).join('') + '<option value="none">בלי רקע</option>';
    showBg(sel);
  }
  $('#pl-svg').setAttribute('aria-label', `תוכנית ${id} אינטראקטיבית`);
  $('#pl-status').textContent = state.floor ? 'לחיצה על רצפה, קורה, עמוד או קיר פותחת את כל המידע ואת הברזל בתלת-ממד · גלגלת / צביטה = זום · גרירה = הזזה'
    : 'לחיצה על כלונס, קורה או קיר פותחת את כל המידע עליו · גלגלת / צביטה = זום · גרירה = הזזה';
  measure();
  const b = (state.floor ? state.L.elements : state.L.piles).getBBox(); state.fitBox = b;
  const base = b.width + 280; state.wMin = base / state.D.maxZoom; state.wMax = base / state.D.minZoom;
  fit();
  if (!quiet) { renderSummary(); setHash(''); }
}
function showBg(id) {
  state.bgSel[state.sheetId] = id;
  for (const im of state.world.querySelectorAll('image.bg')) im.style.display = im.dataset.bg === id ? '' : 'none';
}

/* ---------- floor sheets (K-11 / K-21 / K-31 / K-41) ---------- */
const flKey = (e) => e.kind + ':' + (e.label || e.id);
function buildFloorSvg() {
  const svg = $('#pl-svg'), D = state.D, F = state.floor;
  state.world = el('g', { id: 'world' }, svg);
  const gBg = el('g', { 'data-layer': 'bg' }, state.world);
  for (const b of F.backgrounds) {
    const [x, y, w, h] = b.rect_pt;
    el('image', { href: b.image, x, y, width: w, height: h, class: 'bg', opacity: D.bgOpacity, preserveAspectRatio: 'none', 'data-bg': b.id }, gBg);
  }
  state.bgImg = gBg;
  const OV = floorOverlays(F.id);
  for (const o of OV.filter((q) => q.image)) {
    const [x, y, w, h] = o.rect_pt; const g = el('g', { 'data-layer': 'arch', 'pointer-events': 'none' }, state.world);
    el('image', { href: o.image, x, y, width: w, height: h, class: 'arch', opacity: o.opacity ?? 1, preserveAspectRatio: 'none' }, g);
  }
  const layer = (id, parent) => el('g', { 'data-layer': id }, parent || state.world);
  const elems = el('g', {}, state.world);
  const L = { piles: layer('piles'), elements: elems, slab: layer('slab', elems), beam: layer('beam', elems), wall: layer('wall', elems), column: layer('column', elems), zones: layer('zones'), extras: layer('extras'), labels: layer('labels') };
  state.L = L; state.fl = {};
  for (const p of F.piles) {
    const [x, y] = toSheet(p.E, p.N);
    el('circle', { cx: x, cy: y, r: p.diameter_m / 2 * G.ptPerM, fill: 'none', stroke: '#2f6fd6', 'stroke-width': 1, 'stroke-dasharray': '4 3', opacity: .7 }, L.piles);
  }
  const add = (e, build) => {
    const key = flKey(e); state.fl[key] = e;
    const a = el('g', { class: 'el', 'data-key': key, tabindex: 0, role: 'button', 'aria-label': `${KIND_HE[e.kind]} ${e.dname}` }, L[e.kind]);
    build(a, FL_COLOR[e.kind]); state.els.set(key, a);
  };
  const lbl = (x, y, t, kind, small) => { el('text', { x, y, class: small ? 'lbl' : 'lbl big', 'text-anchor': 'middle', 'data-for': kind }, L.labels).textContent = t; };
  const [cx0, cy0] = [(F.bbox_pt[0] + F.bbox_pt[2]) / 2, (F.bbox_pt[1] + F.bbox_pt[3]) / 2];
  // short title only on the drawing: the sheet name, or for an element without one just its type and size. Full name on click.
  const onPlan = (e) => (!e.ours ? e.dname : e.kind === 'beam' ? `קורה ${Math.round(e.width_m * 100)}/${Math.round(e.depth_m * 100)}` : e.kind === 'wall' ? `קיר ${Math.round(e.thickness_m * 100)}` : '');
  // label beside a beam or wall, horizontal, on the side away from the middle of the floor, so it never covers the drawing
  const lblBeside = (axisITM, half_m, t, kind, small) => {
    const [[x1, y1], [x2, y2]] = axisITM.map(([E, N]) => toSheet(E, N)); const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    const len = Math.hypot(x2 - x1, y2 - y1) || 1; let nx = -(y2 - y1) / len, ny = (x2 - x1) / len;
    if (nx * (mx - cx0) + ny * (my - cy0) < 0) { nx = -nx; ny = -ny; }
    const off = half_m * G.ptPerM + 5; const x = mx + nx * off, y = my + ny * off;
    const side = Math.abs(nx) > Math.abs(ny);
    el('text', { x, y: side ? y + 4 : ny > 0 ? y + 11 : y - 3, class: small ? 'lbl' : 'lbl big', 'text-anchor': side ? (nx < 0 ? 'end' : 'start') : 'middle', 'data-for': kind }, L.labels).textContent = t;
  };
  for (const e of F.elements) {
    if (e.kind === 'slab') add(e, (a, c) => {
      el('path', { d: ringPath(e.ring) + (e.holes || []).map(ringPath).join(''), class: 'shape', fill: c, 'fill-opacity': .1, stroke: c, 'stroke-width': 1.2, 'fill-rule': 'evenodd' }, a);
      /* no name labels on the drawing: names show on click */
    });
    if (e.kind === 'wall') add(e, (a, c) => {
      el('path', { d: e.rings.map(ringPath).join('') + (e.holesBy || []).flat().map(ringPath).join(''), class: 'shape', fill: c, 'fill-opacity': .85, stroke: '#1f2937', 'stroke-width': 1.5, 'fill-rule': 'evenodd' }, a);
      /* no name labels on the drawing: names show on click */
    });
    if (e.kind === 'beam') add(e, (a, c) => {
      el('path', { d: ringPath(beamRing({ axisITM: e.axis, width_m: e.width_m })), class: 'shape', fill: c, 'fill-opacity': .6, stroke: c, 'stroke-width': 2 }, a);
      /* no name labels on the drawing: names show on click */
    });
    if (e.kind === 'column') add(e, (a, c) => {
      el('path', { d: ringPath(e.ring), class: 'shape', fill: c, 'fill-opacity': .9, stroke: '#1f2937', 'stroke-width': 1.5 }, a);
      /* no name labels on the drawing: names show on click */
    });
    for (const z of e.zones || []) {
      const [x, y] = toSheet(...z.snapITM);
      el('circle', { cx: x, cy: y, r: 5, class: 'mk' }, L.zones);
      el('text', { x: x + 7, y: y + 14, class: 'lbl', 'data-for': 'zones' }, L.labels).textContent = `${z.count}ø${z.dia}`;
    }
    for (const x of e.extras || []) {
      const [px, py] = toSheet(...x.itm);
      el('circle', { cx: px, cy: py, r: 4, fill: x.pos === 'top' ? 'var(--steel-top)' : 'var(--steel-long)', 'data-pos': x.pos }, L.extras);
    }
  }
  if (OV.length) drawClashMarks(F, OV);
  state.mLayer = el('g', {}, state.world);
}
/* ---------- architect overlay (data/config/plans.json → overlays) ---------- */
const MARK_COLOR = { clash: '#dc2626', check: '#d97706', ok: '#16a34a' };
function floorOverlays(id) { return (state.cfg.overlays || {})[id] || []; }
function overlayMark(key) {
  for (const o of floorOverlays(state.sheetId)) { const m = (o.marks || []).find((q) => q.key === key); if (m) return { ...m, overlay: o }; }
  return null;
}
// מקום להערה הכתובה שלנו לסימון. questions.js ממלא אותו מהרשימה השמורה.
const qaSlot = (key, label) => `<div class="sec qa-slot" data-qa-key="${esc(key)}" data-qa-sheet="${esc(state.sheetId)}" data-qa-label="${esc(label || '')}"></div>`;
const isRaised = (e) => e && e.kind === 'beam' && e.topRel > -0.1 && floorOverlays(state.sheetId).length > 0;
function raisedSection(e) {
  return `<div class="sec"><h3>קורה עולה מעל הריצוף (סימון כתום)</h3><p class="note warn">הפנים העליונות של הקורה במפלס ${f2(e.topRel)}, מעל שכבת הריצוף, ולכן היא צבועה כתום על התוכנית.</p></div>` + qaSlot(flKey(e), e.dname);
}
function markSection(om) {
  if (!om) return '';
  return markSection0(om) + (om.level === 'ok' ? '' : qaSlot(om.key, om.name || om.short || (om.key || '').split(':')[1]));
}
function markSection0(om) {
  return `<div class="sec"><h3>${om.level === 'clash' ? '⚠ ' : ''}${esc(om.overlay.image ? 'מול תוכנית האדריכל' : 'בדיקה')}: ${esc(om.title)}</h3><p class="note${om.level === 'ok' ? '' : ' warn'}">${esc(om.text)}</p>` +
    (om.overlay.method ? `<p class="note">${esc(om.overlay.method)}</p>` : '') + '<p class="note">הסימונים בשכבה "תקלות ובדיקות" (כפתור שכבות).</p></div>';
}
/* footprint (sheet pt) of the element a mark points at: floors from floors.json, K-400 from k400.json */
function markShape(m) {
  const pp = (r) => r.map(([E, N]) => toSheet(E, N));
  if (state.floor) {
    const e = state.fl[m.key]; if (!e) return null;
    if (e.kind === 'beam') return { rings: [pp(beamRing({ axisITM: e.axis, width_m: e.width_m }))], name: e.dname };
    if (e.kind === 'wall') return { rings: e.rings.map(pp), name: e.dname };
    return { rings: [pp(e.ring)], name: e.dname };
  }
  const [t, id] = m.key.split(':');
  if (t === 'pile' && state.piles[id]) { const p = state.piles[id]; const [x, y] = toSheet(p.E, p.N); return { circle: [x, y, p.diameter_m / 2 * G.ptPerM], name: 'כלונס ' + id }; }
  if (t === 'beam' && state.beams[id]) return { rings: [pp(beamRing(state.beams[id]))], name: id };
  return null;
}
function drawClashMarks(F, OV) {
  const g = el('g', { 'data-layer': 'clash', 'pointer-events': 'none' }, state.world);
  // beam fills go under walls and columns: what stands on a beam stays visible on top of it
  let gU = g;
  if (F && state.L.wall) { gU = document.createElementNS(NS, 'g'); gU.setAttribute('data-layer', 'clash'); gU.setAttribute('pointer-events', 'none'); state.L.wall.parentNode.insertBefore(gU, state.L.wall); }
  for (const e of F ? F.elements : []) {
    if (e.kind !== 'beam' || !(e.topRel > -0.1)) continue;
    if (OV.some((o) => (o.marks || []).some((q) => q.key === flKey(e) && q.level !== 'ok'))) continue;
    el('path', { d: ringPath(beamRing({ axisITM: e.axis, width_m: e.width_m })), fill: '#ea580c', 'fill-opacity': .85, stroke: '#ea580c', 'stroke-width': 2.5 }, gU);
  }
  const all = [];
  for (const o of OV) for (const m of o.marks || []) {
    const sh = markShape(m); if (!sh && !m.at) continue;
    const c = MARK_COLOR[m.level] || MARK_COLOR.check;
    const pts = [];
    // the element itself, strong enough to read over the architect layer
    const under = F && m.key.startsWith('beam:');
    if (sh?.rings) { el('path', { d: sh.rings.map((r) => r.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(2) + ',' + y.toFixed(2)).join('') + 'Z').join(''), fill: c, 'fill-opacity': m.level === 'ok' ? .3 : .9, stroke: c, 'stroke-width': 3, 'fill-rule': 'evenodd' }, under ? gU : g); sh.rings.forEach((r) => pts.push(...r)); }
    if (sh?.circle) { const [x, y, r] = sh.circle; el('circle', { cx: x, cy: y, r, fill: c, 'fill-opacity': m.level === 'ok' ? .3 : .9, stroke: c, 'stroke-width': 3 }, g); pts.push([x - r, y - r], [x + r, y + r]); }
    let cx, cy, r;
    if (m.at) {
      const [x, y] = toSheet(...m.at), rr = (m.r_m || .25) * G.ptPerM;
      el('circle', { cx: x, cy: y, r: rr, fill: c, 'fill-opacity': .5, stroke: c, 'stroke-width': 3 }, g);
      cx = x; cy = y; r = rr + 22;
    } else {
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      cx = (Math.min(...xs) + Math.max(...xs)) / 2; cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      r = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2 + 14;
    }
    el('circle', { cx, cy, r, fill: 'none', stroke: c, 'stroke-width': m.level === 'clash' ? 4 : 2.5, 'stroke-dasharray': m.level === 'ok' ? '' : '10 6' }, g);
    const t = el('text', { x: cx, y: cy - r - 6, class: 'lbl big', 'text-anchor': 'middle', style: `fill:${c};font-weight:700` }, g);
    t.textContent = (m.level === 'clash' ? '⚠ ' : m.level === 'ok' ? '✓ ' : '? ') + (m.short || (sh?.name && !/^K-\d+ /.test(sh.name) ? sh.name : m.name) || '');
    all.push(m);
  }
  // sheet notes: problems that have no place on this sheet (missing elements)
  const notes = OV.flatMap((o) => o.notes || []);
  if (notes.length) {
    let bb; try { bb = (state.L.elements || state.L.piles).getBBox(); } catch { bb = null; }
    if (bb && bb.width) {
      const lines = notes.flatMap((n) => ['⚠ ' + n.title, ...wrapWords(n.text, 70)]);
      const x = bb.x, y = bb.y - 30 - lines.length * 16;
      el('rect', { x: x - 8, y: y - 18, width: 560, height: lines.length * 16 + 14, rx: 6, fill: '#fff', 'fill-opacity': .9, stroke: MARK_COLOR.clash, 'stroke-width': 2 }, g);
      const t = el('text', { x: x + 544, y, 'text-anchor': 'start', direction: 'rtl', style: `font:600 12px var(--font-num);fill:${MARK_COLOR.clash}` }, g);
      lines.forEach((l, i) => { const ts = el('tspan', { x: x + 544, dy: i ? 16 : 0 }, t); ts.textContent = l; });
    }
  }
}
function wrapWords(text, n) { const out = []; let cur = ''; for (const w of String(text).split(' ')) { if ((cur + ' ' + w).trim().length > n) { out.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); } if (cur) out.push(cur); return out; }
function marksSummary() {
  const OV = floorOverlays(state.sheetId); if (!OV.length) return '';
  const marks = OV.flatMap((o) => (o.marks || []).filter((m) => m.level !== 'ok')), notes = OV.flatMap((o) => o.notes || []);
  if (!marks.length && !notes.length) return '';
  return `<div class="sec"><h3>תקלות ובדיקות בגיליון הזה (${marks.length + notes.length})</h3>` +
    marks.map((m) => `<p class="note warn">${m.level === 'clash' ? '⚠' : '?'} ${state.els.has(m.key) ? `<button type="button" data-go="${esc(m.key)}">${esc(m.name || m.key.split(':')[1])}</button>` : `<b>${esc(m.name || m.key)}</b>`} ${esc(m.title)}: ${esc(m.text)}</p>`).join('') +
    notes.map((n) => `<p class="note warn">⚠ <b>${esc(n.title)}</b>: ${esc(n.text)}</p>`).join('') +
    '<p class="note">מסומנים על התוכנית בשכבה "תקלות ובדיקות".</p></div>';
}
function centroid(r) { const p = r.map(([E, N]) => toSheet(E, N)); return [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length]; }

function el(tag, attrs, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}

function buildSvg() {
  const svg = $('#pl-svg'), D = state.D, d = state.data, C = D.colors;
  const bg = state.sheet.background; const [bx, by, bw, bh] = bg.crop_pt;
  state.world = el('g', { id: 'world' }, svg);
  const gBg = el('g', { 'data-layer': 'bg' }, state.world);
  el('image', { href: bg.image, x: bx, y: by, width: bw, height: bh, class: 'bg', opacity: D.bgOpacity, preserveAspectRatio: 'none' }, gBg);
  state.bgImg = gBg.firstChild;
  const layer = (id) => el('g', { 'data-layer': id }, state.world);
  // draw order: what sits on something is drawn above it (caps under the beams on them), piles stay on top as the subject of K-400
  const L = { plot: layer('plot'), walls: layer('walls'), footings: layer('footings'), caps: layer('caps'), groundBeams: layer('groundBeams'),
    groundFloorBeams: layer('groundFloorBeams'), ceilingBeams: layer('ceilingBeams'), piles: layer('piles'), labels: layer('labels') };
  state.L = L;
  el('path', { d: ringPath(d.plot.ringITM), fill: 'none', stroke: C.plot, 'stroke-width': 2, 'stroke-dasharray': '10 6' }, L.plot);
  const add = (g, key, kind, id, build) => {
    const a = el('g', { class: 'el', 'data-key': key, tabindex: 0, role: 'button', 'aria-label': `${kind} ${nameOf(id)}` }, g);
    build(a); state.els.set(key, a); return a;
  };
  for (const w of d.basementWalls) {
    add(L.walls, 'wall:' + w.id, 'קיר מרתף', w.id, (a) => {
      const rings = (w.parts && w.parts.length ? w.parts.map((p) => p.ringITM) : [w.footprintITM]);
      el('path', { d: rings.map(ringPath).join(''), class: 'shape', fill: C.wall, 'fill-opacity': .45, stroke: C.wall, 'stroke-width': 1, 'fill-rule': 'evenodd' }, a);
    });
  }
  for (const f of d.footings) {
    add(L.footings, 'footing:' + f.id, 'יסוד חומה', f.id, (a) => {
      el('path', { d: ringPath(f.ringITM), class: 'shape', fill: C.wall, 'fill-opacity': .18, stroke: C.wall, 'stroke-width': 1 }, a);
    });
  }
  for (const b of d.beams) {
    const c = b.layer === 'groundBeams' ? C.beamK11 : b.layer === 'ceilingBeams' ? C.beamCeil : C.beamK21;
    add(L[b.layer] || L.groundFloorBeams, 'beam:' + b.id, 'קורה', b.id, (a) => {
      el('path', { d: ringPath(beamRing(b)), class: 'shape', fill: c, 'fill-opacity': D.beamOpacity, stroke: c, 'stroke-width': 1 }, a);
    });
    const [[E1, N1], [E2, N2]] = b.axisITM; const [x, y] = toSheet((E1 + E2) / 2, (N1 + N2) / 2);
    el('text', { x, y: y - 6, class: 'lbl', 'text-anchor': 'middle', 'data-for': b.layer }, L.labels).textContent = b.id;
  }
  for (const c of d.pileCaps) {
    add(L.caps, 'cap:' + c.id, 'ראש כלונס כפול', c.id, (a) => {
      el('path', { d: ringPath(c.ringITM), class: 'shape', fill: C.cap, 'fill-opacity': .35, stroke: C.cap, 'stroke-width': 1.2 }, a);
    });
  }
  for (const p of d.piles) {
    const [x, y] = toSheet(p.E, p.N); const r = p.diameter_m / 2 * G.ptPerM;
    p._xy = [x, y];
    add(L.piles, 'pile:' + p.id, 'כלונס', p.id, (a) => {
      el('circle', { cx: x, cy: y, r: Math.max(r, 12), fill: 'transparent' }, a);   // easier to hit on a phone
      el('circle', { cx: x, cy: y, r, class: 'shape', 'stroke-width': D.pileStroke_pt, 'fill-opacity': .55 }, a);
    });
    el('text', { x: x + r + 3, y: y - r - 2, class: 'lbl', 'data-for': 'piles' }, L.labels).textContent = p.id;
  }
  const OV = floorOverlays('K-400'); if (OV.length) drawClashMarks(null, OV);
  state.mLayer = el('g', {}, state.world);
  colorPiles();
}

/* ---------- pile colouring ---------- */
function scaleColor(t) {   // 0..1 → blue → amber → red (sequential, readable in both themes)
  const stops = [[37, 99, 235], [217, 119, 6], [185, 28, 28]];
  const i = Math.min(1, Math.floor(t * 2)), u = t * 2 - i; const a = stops[i], b = stops[i + 1];
  return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * u)).join(',')})`;
}
function colorPiles() {
  const C = state.D.colors, m = state.colorMode, ps = state.data.piles;
  const val = { head: (p) => p.headRel, load: (p) => p.designLoad_t, length: (p) => p.length_m }[m];
  let lo = 0, hi = 1;
  if (val) { lo = Math.min(...ps.map(val)); hi = Math.max(...ps.map(val)); }
  state.colorRange = [lo, hi];
  for (const p of ps) {
    const c = m === 'dia' ? (p.diameter_m >= 0.6 ? C.pile60 : C.pile50) : scaleColor(hi > lo ? (val(p) - lo) / (hi - lo) : 0);
    const s = state.els.get('pile:' + p.id).querySelector('.shape');
    s.setAttribute('fill', c); s.setAttribute('stroke', p.overAllowed ? C.sel : c);
  }
  legend();
}
function legend() {
  const C = state.D.colors, m = state.colorMode, box = $('#pl-legend');
  if (!state.data) return;
  if (state.floor) {
    const LG = { slab: 'רצפות / תקרות', beam: 'קורות', column: 'עמודים', wall: 'קירות בטון מזוין' };
    box.innerHTML = '<div class="row"><b>כל האלמנטים בגיליון הם בטון מזוין</b></div>' +
      ['slab', 'beam', 'column', 'wall'].map((k) => { const n = state.floor.elements.filter((e) => e.kind === k).length; return n ? `<div class="row"><span class="dot" style="background:${FL_COLOR[k]}"></span>${LG[k]} <b>(${n})</b></div>` : ''; }).join('') +
      `<div class="row"><span class="dot" style="background:${DISCREP_COLOR}"></span>פער: מופיע אצל האדריכל ולא אצל הקונסטרוקטור, או מתנגש בו</div>` +
      (floorOverlays(state.floor.id).length ?
        `<div class="row"><span class="dot" style="background:#ea580c"></span>קורה עולה מעל הריצוף</div>` +
        `<div class="row"><span class="dot" style="background:${MARK_COLOR.check}"></span>לבדיקה</div>` +
        `<div class="row"><span class="dot" style="background:${MARK_COLOR.ok}"></span>נבדק ותקין</div>` : '');
    return;
  }
  if (m === 'dia') {
    const c = (d) => state.data.piles.filter((p) => p.diameter_m === d).length;
    box.innerHTML = `<div class="row"><span class="dot" style="background:${C.pile50}"></span>כלונס ø50 <b>(${c(0.5)})</b></div>` +
      `<div class="row"><span class="dot" style="background:${C.pile60}"></span>כלונס ø60 <b>(${c(0.6)})</b></div>`;
  } else {
    const [lo, hi] = state.colorRange; const u = { head: "מ'", load: 'טון', length: "מ'" }[m];
    const fmt = (v) => (m === 'head' ? f2(v) : String(v));
    box.innerHTML = `<div class="row"><b>${{ head: 'מפלס ראש', load: 'עומס תכנון', length: 'אורך' }[m]}</b></div>` +
      `<div class="row"><span class="dot" style="background:${scaleColor(0)}"></span>${fmt(lo)} ${u}</div>` +
      `<div class="row"><span class="dot" style="background:${scaleColor(.5)}"></span>${fmt((lo + hi) / 2)} ${u}</div>` +
      `<div class="row"><span class="dot" style="background:${scaleColor(1)}"></span>${fmt(hi)} ${u}</div>`;
  }
  const over = state.data.piles.filter((p) => p.overAllowed).length;
  if (over) box.innerHTML += `<div class="row"><span class="dot" style="background:transparent;border:2px solid ${C.sel}"></span>מעל העומס המותר <b>(${over})</b></div>`;
  box.innerHTML += [[C.beamK11, 'קורות יסוד מרתף (K-11)'], [C.beamK21, 'קורות יסוד קומת קרקע (K-21)'], [C.beamCeil, 'קורות מעל המרתף'], [C.cap, 'ראש כלונס כפול'], [C.wall, 'קירות מרתף ויסודות חומה']]
    .map(([c, t]) => `<div class="row"><span class="dot" style="background:${c}"></span>${t}</div>`).join('') +
    (floorOverlays('K-400').length ? `<div class="row"><span class="dot" style="background:${MARK_COLOR.clash}"></span>תקלה</div>` : '');
}

/* ---------- layers panel ---------- */
function buildLayers() {
  const C = state.D.colors;
  const defs = state.floor ? [
    ['bg', 'הגיליון המקורי (רקע)', '#999'], ['slab', 'רצפות / תקרות', FL_COLOR.slab], ['beam', 'קורות', FL_COLOR.beam], ['column', 'עמודים', FL_COLOR.column],
    ['wall', 'קירות בטון מזוין', FL_COLOR.wall], ['zones', 'ריכוזי מוטות בקירות', 'var(--steel-tie)'], ['extras', 'תוספות ברזל ברצפה (נקודת התווית)', 'var(--steel-long)'],
    ['piles', 'כלונסאות מתחת (K-400)', C.pile50], ['labels', 'מספרים ותוויות', '#888'],
    ...floorOverlays(state.floor.id).filter((o) => o.image).map((o) => ['arch', o.label + ' (שכבת-על, מסתירה את הגיליון)', '#94a3b8']),
    ...(floorOverlays(state.floor.id).length ? [['clash', 'תקלות ובדיקות (גם על גיליון הקונסטרוקטור)', '#dc2626']] : []),
  ] : [
    ['bg', 'הגיליון המקורי (רקע)', '#999'], ['piles', 'כלונסאות', C.pile50], ['groundBeams', LAYER_HE.groundBeams, C.beamK11],
    ['groundFloorBeams', LAYER_HE.groundFloorBeams, C.beamK21], ['ceilingBeams', LAYER_HE.ceilingBeams, C.beamCeil], ['caps', 'ראש כלונס כפול', C.cap],
    ['walls', 'קירות מרתף', C.wall], ['footings', 'יסודות חומות', C.wall], ['plot', 'גבול המגרש', C.plot], ['labels', 'מספרים ותוויות', '#888'],
    ...(floorOverlays('K-400').length ? [['clash', 'תקלות ובדיקות', '#dc2626']] : []),
  ];
  let saved = {}; try { saved = JSON.parse(localStorage.getItem('plans.layers') || '{}'); } catch { /* storage blocked */ }
  const box = $('#pl-layers'); state.layers = {};
  box.innerHTML = '<h4>שכבות</h4>' + defs.map(([id, he, c]) =>
    `<label><input type="checkbox" id="ly-${id}" data-ly="${id}" ${layerOn(id, saved) ? 'checked' : ''}><span class="sw" style="background:${c}"></span>${he}</label>`).join('') +
    `<h4>שקיפות הגיליון</h4><input type="range" id="ly-bg-op" min="0" max="1" step="0.05" value="${state.D.bgOpacity}" aria-label="שקיפות הגיליון">`;
  if (!box.dataset.bound) {
    box.dataset.bound = '1';
    box.addEventListener('change', (e) => {
      const ly = e.target.dataset.ly;
      if (ly) { state.layers[ly] = e.target.checked; applyLayers(); try { localStorage.setItem('plans.layers', JSON.stringify({ ...JSON.parse(localStorage.getItem('plans.layers') || '{}'), ...state.layers })); } catch { /* ignore */ } }
    });
    box.addEventListener('input', (e) => {
      if (e.target.id !== 'ly-bg-op') return;
      for (const im of state.world.querySelectorAll('image.bg')) im.setAttribute('opacity', e.target.value);
    });
  }
  for (const [id] of defs) state.layers[id] = layerOn(id, saved);
  applyLayers();
}
const OFF_BY_DEFAULT = new Set(['arch', 'labels']);
function layerOn(id, saved) { return OFF_BY_DEFAULT.has(id) ? saved[id] === true : saved[id] !== false; }
function applyLayers() {
  for (const g of state.world.querySelectorAll('[data-layer]')) g.style.display = state.layers[g.dataset.layer] === false ? 'none' : '';
  if (state.layers.arch === true && state.bgImg) state.bgImg.style.display = 'none';
  for (const t of state.L.labels.querySelectorAll('[data-for]')) t.style.display = (state.layers[t.dataset.for] === false || state.layers.labels === false) ? 'none' : '';
}

/* ---------- view (pan / zoom on the viewBox) ----------
   One view {x, y, w} in sheet pt; applied once per animation frame. Pinch keeps the sheet point that was under
   the fingers' midpoint at the start under the current midpoint (zoom + pan together, no drift). */
let rect = null, rafId = 0, pendingView = null, anim = null;
// closed inside the model the drawing has no size: the last one stays, so the view is where it was when it opens again
function measure() { const r = $('#pl-svg').getBoundingClientRect(); if (r.width > 0 || !rect) rect = r; }
function clampW(w) { return Math.min(Math.max(w, state.wMin), state.wMax); }
function applyView() {
  rafId = 0; const v = pendingView; if (!v) return; pendingView = null;
  const h = v.w * (rect.height / Math.max(rect.width, 1));
  $('#pl-svg').setAttribute('viewBox', `${v.x.toFixed(2)} ${v.y.toFixed(2)} ${v.w.toFixed(2)} ${h.toFixed(2)}`);
  const ptPerPx = v.w / Math.max(rect.width, 1); const m = 110 * ptPerPx / G.ptPerM;   // scale bar ≈ 110 px
  const nice = [0.5, 1, 2, 5, 10, 20].find((x) => x >= m * 0.6) || 20;
  const sb = $('#pl-scale'); sb.style.width = (nice * G.ptPerM / ptPerPx) + 'px'; sb.textContent = nice + " מ'";
}
function setView(v, now) {
  state.view = v; pendingView = v;
  if (now) { if (rafId) cancelAnimationFrame(rafId); applyView(); } else if (!rafId) rafId = requestAnimationFrame(applyView);
}
const toWorld = (px, py, v = state.view) => [v.x + (px - rect.left) / rect.width * v.w, v.y + (py - rect.top) / rect.width * v.w];
function viewKeeping(wx, wy, px, py, w) {   // view of width w that puts sheet point (wx, wy) under screen point (px, py)
  return { x: wx - (px - rect.left) / rect.width * w, y: wy - (py - rect.top) / rect.width * w, w };
}
function stopAnim() { if (anim) { cancelAnimationFrame(anim); anim = null; } }
function animateTo(target, ms = 260) {
  stopAnim();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { setView(target); return; }
  const from = { ...state.view }, t0 = performance.now();
  const step = (t) => {
    const u = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - u, 3);
    // interpolate the zoom geometrically so the motion looks even
    const w = from.w * Math.pow(target.w / from.w, e);
    const k = (from.w === target.w) ? e : (w - from.w) / (target.w - from.w);
    setView({ x: from.x + (target.x - from.x) * k, y: from.y + (target.y - from.y) * k, w }, true);
    anim = u < 1 ? requestAnimationFrame(step) : null;
  };
  anim = requestAnimationFrame(step);
}
function fit(animated) {
  measure();
  const b = state.fitBox; const pad = 140;
  const w = Math.max(b.width + 2 * pad, (b.height + 2 * pad) * rect.width / Math.max(rect.height, 1));
  const h = w * rect.height / Math.max(rect.width, 1);
  const v = { x: b.x + b.width / 2 - w / 2, y: b.y + b.height / 2 - h / 2, w };
  if (animated === true) animateTo(v); else setView(v, true);
}
function zoomAt(px, py, k, animated) {
  const [wx, wy] = toWorld(px, py); const v = viewKeeping(wx, wy, px, py, clampW(state.view.w / k));
  if (animated) animateTo(v); else setView(v);
}
function svgPoint(ev) { measure(); return toWorld(ev.clientX, ev.clientY); }
function centerOn(x, y) {
  measure(); const v = state.view; const h = v.w * rect.height / rect.width;
  animateTo({ x: x - v.w / 2, y: y - h / 2, w: v.w });
}

/* ---------- UI ---------- */
function bindUi() {
  const svg = $('#pl-svg'); const ptrs = new Map();
  let drag = null, moved = false, pinch = null, lastTap = 0, vel = [0, 0], lastMove = null, fling = 0;
  measure();
  new ResizeObserver(() => { measure(); if (state.view) setView(state.view, true); }).observe(svg);

  // wheel / trackpad: accumulate per frame; ctrl+wheel = trackpad pinch (small deltas)
  let wheelAcc = 0, wheelAt = null, wheelRaf = 0;
  svg.addEventListener('wheel', (e) => {
    e.preventDefault(); stopAnim(); cancelAnimationFrame(fling);
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? rect.height : 1;
    wheelAcc += e.deltaY * unit * (e.ctrlKey ? 4 : 1); wheelAt = [e.clientX, e.clientY];
    if (!wheelRaf) wheelRaf = requestAnimationFrame(() => {
      wheelRaf = 0; const k = Math.exp(-Math.max(-300, Math.min(300, wheelAcc)) * 0.0022); wheelAcc = 0;
      zoomAt(wheelAt[0], wheelAt[1], k);
    });
  }, { passive: false });

  const startPinch = () => {
    const [a, c] = [...ptrs.values()]; const mx = (a[0] + c[0]) / 2, my = (a[1] + c[1]) / 2;
    pinch = { d: Math.max(Math.hypot(a[0] - c[0], a[1] - c[1]), 1), w: state.view.w, world: toWorld(mx, my) };
  };
  svg.addEventListener('pointerdown', (e) => {
    stopAnim(); cancelAnimationFrame(fling); measure(); if (e.pointerType !== 'mouse') $('#pl-tip').hidden = true;
    ptrs.set(e.pointerId, [e.clientX, e.clientY]); try { svg.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    if (ptrs.size === 1) { moved = false; drag = { x: e.clientX, y: e.clientY, v: { ...state.view }, target: e.target }; vel = [0, 0]; lastMove = [e.clientX, e.clientY, performance.now()]; }
    if (ptrs.size === 2) { startPinch(); drag = null; moved = true; }
  });
  svg.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) { if (e.pointerType === 'mouse') hover(e); return; }
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch && ptrs.size >= 2) {
      const [a, c] = [...ptrs.values()]; const d = Math.max(Math.hypot(a[0] - c[0], a[1] - c[1]), 1);
      const mx = (a[0] + c[0]) / 2, my = (a[1] + c[1]) / 2;
      setView(viewKeeping(pinch.world[0], pinch.world[1], mx, my, clampW(pinch.w * pinch.d / d)));
      return;
    }
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!moved && Math.hypot(dx, dy) > 6) { moved = true; svg.classList.add('drag'); }
      if (moved) {
        const k = drag.v.w / rect.width; setView({ x: drag.v.x - dx * k, y: drag.v.y - dy * k, w: drag.v.w });
        const t = performance.now(), dt = Math.max(t - lastMove[2], 1);
        vel = [0.8 * vel[0] + 0.2 * (e.clientX - lastMove[0]) / dt, 0.8 * vel[1] + 0.2 * (e.clientY - lastMove[1]) / dt];
        lastMove = [e.clientX, e.clientY, t];
      }
    }
  });
  const up = (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId); svg.classList.remove('drag');
    if (ptrs.size === 1) {          // pinch → one finger left: continue as a pan from here, no jump
      pinch = null; const [p] = [...ptrs.values()];
      drag = { x: p[0], y: p[1], v: { ...state.view }, target: null }; lastMove = [p[0], p[1], performance.now()]; vel = [0, 0];
      return;
    }
    if (ptrs.size === 0) {
      pinch = null;
      if (drag && !moved) {
        const now = performance.now();
        if (e.pointerType === 'touch' && now - lastTap < 300 && !state.measure) { zoomAt(e.clientX, e.clientY, 2, true); lastTap = 0; }
        else { lastTap = now; click(e, drag.target); }
      } else if (drag && moved && performance.now() - lastMove[2] < 80 && Math.hypot(...vel) > 0.25
        && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        let [vx, vy] = vel; let t0 = performance.now();      // inertia (px per ms, decaying)
        const glide = (t) => {
          const dt = t - t0; t0 = t; const k = state.view.w / rect.width;
          setView({ x: state.view.x - vx * dt * k, y: state.view.y - vy * dt * k, w: state.view.w }, true);
          const f = Math.pow(0.94, dt / 16); vx *= f; vy *= f;
          fling = Math.hypot(vx, vy) > 0.02 ? requestAnimationFrame(glide) : 0;
        };
        fling = requestAnimationFrame(glide);
      }
      drag = null;
    }
  };
  svg.addEventListener('pointerup', up);
  svg.addEventListener('pointercancel', (e) => { ptrs.delete(e.pointerId); if (!ptrs.size) { drag = null; pinch = null; } });
  // Safari: stop the page-level pinch gesture from zooming the whole page
  for (const ev of ['gesturestart', 'gesturechange']) svg.addEventListener(ev, (e) => e.preventDefault());
  $('#pl-zin').addEventListener('click', () => { measure(); zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, 1.8, true); });
  $('#pl-zout').addEventListener('click', () => { measure(); zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, 1 / 1.8, true); });
  svg.addEventListener('pointerleave', () => { $('#pl-tip').hidden = true; });
  svg.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset?.key) select(e.target.dataset.key); });
  $('#pl-fit').addEventListener('click', () => fit(true));
  $('#pl-layers-btn').addEventListener('click', () => {
    const p = $('#pl-layers'); p.hidden = !p.hidden; $('#pl-layers-btn').classList.toggle('on', !p.hidden); $('#pl-layers-btn').setAttribute('aria-expanded', String(!p.hidden));
  });
  $('#pl-measure').addEventListener('click', toggleMeasure);
  $('#pl-color').addEventListener('change', (e) => { state.colorMode = e.target.value; colorPiles(); });
  $('#pl-bg').addEventListener('change', (e) => showBg(e.target.value));
  $('#pl-sheets').addEventListener('click', (e) => { const id = e.target.closest('[data-sheet]')?.dataset.sheet; if (id && id !== state.sheetId) switchSheet(id); });
  $('#pl-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') search(e.target.value); });
  $('#pl-q').addEventListener('search', (e) => search(e.target.value));
  $('#pl-grip').addEventListener('click', () => $('#pl-panel').classList.toggle('big'));
  $('#pl-card').addEventListener('click', (e) => {
    const sh = e.target.closest('[data-sheet-go]')?.dataset.sheetGo; if (sh) { const [s2, k2] = sh.split('|'); switchSheet(s2, true); if (k2) select(k2, true); else renderSummary(); return; }
    const k = e.target.closest('[data-go]')?.dataset.go; if (k) { select(k, true); return; }
    if (e.target.closest('[data-close]')) select(null);
  });
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || !host.offsetParent && !host.clientWidth) return;
    if (e.key === 'Escape') { if (state.measure) toggleMeasure(); else if (state.sel) select(null); else model?.close(); }
    if (e.key === 'f' || e.key === 'F') fit(true);
    if (e.key === '+' || e.key === '=') $('#pl-zin').click();
    if (e.key === '-') $('#pl-zout').click();
    if (e.key === 'm' || e.key === 'M') toggleMeasure();
  });
  if (!model) window.addEventListener('hashchange', fromHash);
  host.addEventListener('click', (e) => { if (e.target.closest('[data-model]')) model?.close(); const g = e.target.closest('[data-3d]')?.dataset['3d']; if (g) model?.show3D(...g.split(':'), state.sheetId); });
  window.__plans = { switchSheet, select, state };
}

function keyOf(target) { return target?.closest?.('.el')?.dataset.key || null; }
function hover(e) {
  const k = keyOf(e.target), tip = $('#pl-tip');
  if (!k || state.measure) { tip.hidden = true; return; }
  const r = $('#pl-main').getBoundingClientRect();
  tip.textContent = shortLabel(k); tip.hidden = false;
  tip.style.left = (e.clientX - r.left) + 'px'; tip.style.top = (e.clientY - r.top) + 'px';
  tip.style.transform = `translate(${e.clientX - r.left > r.width / 2 ? '0' : '-100%'}, -130%)`;
}
function shortLabel(k) {
  const [t, id] = k.split(':');
  if (state.floor) {
    const e = state.fl[k]; if (!e) return k;
    const kg = kgSum(e.rebar);
    if (e.kind === 'beam') return `${e.ours ? e.dname : 'קורה ' + e.dname} · ${Math.round(e.width_m * 100)}/${Math.round(e.depth_m * 100)} · ${n2(e.length_m)} מ' · ${n1(kg)} ק"ג`;
    if (e.kind === 'column') return `עמוד ${e.label} · ${e.size_cm.join('/')} · ${e.nBars || '?'} מוטות`;
    if (e.kind === 'wall') return `${e.ours ? e.dname : 'קיר ' + e.dname} · עובי ${Math.round(e.thickness_m * 100)} · ${f2(e.bottomRel)}…${f2(e.topRel)}`;
    return `${e.dname} · ${n1(e.area_m2)} מ"ר · עובי ${Math.round(e.thickness_m * 100)}`;
  }
  if (t === 'pile') { const p = state.piles[id]; return `כלונס ${id} · ø${Math.round(p.diameter_m * 100)} · L=${p.length_m} · ראש ${f2(p.headRel)}`; }
  if (t === 'beam') { const b = state.beams[id]; return `קורה ${id} · ${Math.round(b.width_m * 100)}/${Math.round(b.depth_m * 100)} · ${n2(b.length_m)} מ'`; }
  if (t === 'wall') return `קיר מרתף ${id}`;
  if (t === 'footing') return `יסוד חומה ${id}`;
  return `ראש כלונס כפול ${id}`;
}
function click(e, target) {
  if (state.measure) { measureClick(svgPoint(e)); return; }
  select(keyOf(target));
}
function search(q) {
  q = (q || '').trim().toUpperCase(); if (!q) return;
  // current sheet first, then the other sheets
  const find = () => [...state.els.keys()].find((x) => { const id = x.split(':')[1].toUpperCase(); return id === q || id === 'B-' + q || (state.floor && id === 'C' + q); });
  let k = find();
  if (!k) {
    for (const s of ['K-400', ...state.floors.floors.map((f) => f.id)]) {
      if (s === state.sheetId) continue;
      const hit = s === 'K-400' ? (state.piles[q] || state.beams[q] || state.beams['B-' + q]) : state.floors.floors.find((f) => f.id === s).elements.some((e) => [e.id, e.label].filter(Boolean).map((v) => v.toUpperCase()).some((v) => v === q || v === 'B-' + q || v === 'C' + q));
      if (hit) { switchSheet(s, true); k = find(); break; }
    }
  }
  if (!k) {   // sheet names (W8) and names of ours ("צפון-מערב")
    const raw = q.toLowerCase();
    for (const s of [state.sheetId, 'K-400', ...state.floors.floors.map((f) => f.id)]) {
      const m = state.nameBySheet[s] || {}; const id = Object.keys(m).find((i) => m[i].toUpperCase() === q || (raw.length > 2 && m[i].toLowerCase().includes(raw)));
      if (!id) continue;
      if (s !== state.sheetId) switchSheet(s, true);
      k = [...state.els.keys()].find((x) => x.split(':').slice(1).join(':') === id || (state.fl && state.fl[x] && state.fl[x].id === id)); if (k) break;
    }
  }
  if (k) { select(k, true); return; }
  $('#pl-status').textContent = `לא נמצא "${q}" – אפשר לחפש כלונס (12, 6A), קורה (B-39), עמוד (C5), קיר (W8) או מילה מהשם, למשל צפון-מערב`;
}

/* ---------- selection ---------- */
function select(key, center) {
  for (const a of state.world.querySelectorAll('.el.sel, .el.hl')) a.classList.remove('sel', 'hl');
  state.world.querySelector('.halo')?.remove();
  state.sel = key;
  if (!key) { disposeActive(); renderSummary(); setHash(''); return; }
  const a = state.els.get(key); if (!a) return;
  a.classList.add('sel');
  const [t, id] = key.split(':');
  const rel = related(t, id);
  for (const k of rel) state.els.get(k)?.classList.add('hl');
  const bb = a.getBBox();
  el('rect', { x: bb.x - 8, y: bb.y - 8, width: bb.width + 16, height: bb.height + 16, rx: 6, class: 'halo' }, state.world);
  if (center) centerOn(bb.x + bb.width / 2, bb.y + bb.height / 2);
  if (state.floor) { const e = state.fl[key]; renderFloorCard(e); go3d(e.kind + ':' + e.id); }
  else { renderCard(t, id); const om = overlayMark(key); if (om) $('#pl-card').insertAdjacentHTML('beforeend', markSection(om)); }
  setHash(key.replace(':', '-'));
  $('#pl-panel').scrollTop = 0;
}
function related(t, id) {
  if (state.floor) return [];
  if (t === 'pile') { const p = state.piles[id]; return [...p.beams.map((b) => 'beam:' + b), ...p.walls.map((w) => 'wall:' + w), ...p.footings.map((f) => 'footing:' + f)]; }
  if (t === 'beam') return state.beams[id].piles.map((q) => 'pile:' + q.id);
  if (t === 'wall') return state.data.piles.filter((p) => p.walls.includes(id)).map((p) => 'pile:' + p.id);
  if (t === 'footing') return (state.data.footings.find((f) => f.id === id)?.piles || []).map((q) => 'pile:' + q);
  if (t === 'cap') return (state.data.pileCaps.find((c) => c.id === id)?.piles || []).map((q) => 'pile:' + q);
  return [];
}
function setHash(h) {
  if (h) h = (state.sheetId === 'K-400' ? '' : state.sheetId.replace('-', '') + '-') + h.replace(/@.*/, '');
  else if (state.sheetId !== 'K-400') h = state.sheetId.replace('-', '');
  const want = h ? '#' + h.replace(/[^A-Za-z0-9-]/g, '') : '';
  if (!model && location.hash !== want) history.replaceState(null, '', want || location.pathname + location.search);
}
function parseHash() {
  let h = decodeURIComponent(location.hash.slice(1)); let sheet = null;
  const ms = h.match(/^K(11|21|31|41)(?:-(.*))?$/); if (ms) { sheet = 'K-' + ms[1]; h = ms[2] || ''; }
  const m = h.match(/^(pile|beam|wall|footing|cap|slab|column)-(.+)$/);
  return { sheet, key: m ? m[1] + ':' + m[2] : null };
}
function fromHash() {
  const { sheet, key } = parseHash();
  if ((sheet || 'K-400') !== state.sheetId) switchSheet(sheet || 'K-400', true);
  if (key && key !== state.sel) select(key, true); else if (!key) renderSummary();
}

/* ---------- cards ---------- */
const go = (k, txt) => `<button type="button" data-go="${esc(k)}">${esc(txt)}</button>`;
const kv = (rows) => `<dl class="kv">${rows.filter(Boolean).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
const head = (kind, title, chips) => `<div class="c-head"><div><div class="kind">${kind}</div><h2>${esc(title)}</h2></div><button class="x" type="button" data-close aria-label="סגירה">✕</button></div>` +
  (chips?.length ? `<div class="chips">${chips.join('')}</div>` : '');

function rebarTable(rows, note) {
  if (!rows?.length) return '<p class="note">אין נתוני ברזל לאלמנט הזה במקורות.</p>';
  let tot = 0, totM = 0; const byDia = {};
  const body = rows.map((r) => {
    if (r.kg == null) return `<tr><td colspan="6">${esc(r.desc)}<small>${esc(r.src)} · לא מפורט בגיליון – בכתב הכמויות לפי יחס ק"ג/מ"ק (הערכה)</small></td></tr>`;
    if (r.ratio) { tot += r.kg; return `<tr><td><b>לפי יחס</b><span class="est">הערכה</span><small>${esc(r.desc)} · ${r.ratioKgM3} ק"ג/מ"ק × ${n2(r.volume_m3)} מ"ק בטון · ${esc(r.src)}</small></td><td class="n">—</td><td class="n">—</td><td class="n">—</td><td class="n">—</td><td class="n">${n1(r.kg)}</td></tr>`; }
    if (r.mesh) { const ro = role(r.desc); tot += r.kg; totM += r.total_m; byDia[r.dia] = (byDia[r.dia] || 0) + r.kg;
      return `<tr><td><span class="swb" style="background:${col(ro)}"></span><b>${ROLE_HE[ro][0]}</b>${r.status === 'provisional' ? '<span class="est">הערכה</span>' : ''}<small>${esc(r.desc)} · ${esc(r.calc || '')}</small></td>` +
        `<td class="n">—</td><td class="n">${r.dia}</td><td class="n">—</td><td class="n">${n1(r.total_m)}</td><td class="n">${n1(r.kg)}</td></tr>`; }
    const ro = role(r.desc); tot += r.kg; totM += r.total_m; byDia[r.dia] = (byDia[r.dia] || 0) + r.kg;
    const est = r.status === 'provisional' ? '<span class="est" title="כולל הנחה שלא כתובה בגיליון">הערכה</span>' : '';
    return `<tr><td><span class="swb" style="background:${col(ro)}"></span><b>${ROLE_HE[ro][0]}</b>${est}<small>${esc(r.desc)}</small></td>` +
      `<td class="n">${n0(r.count)}</td><td class="n">${r.dia}</td><td class="n">${n2(r.length_m)}</td><td class="n">${n1(r.total_m)}</td><td class="n">${n1(r.kg)}</td></tr>`;
  }).join('');
  const dias = Object.entries(byDia).sort((a, b) => b[0] - a[0]).map(([d, kg]) => `ø${d}: ${n1(kg)} ק"ג`).join(' · ');
  return `<div class="tbl-wrap"><table class="rb"><thead><tr><th>סוג</th><th>כמות</th><th>קוטר מ"מ</th><th>אורך יח' מ'</th><th>סה"כ מ'</th><th>ק"ג</th></tr></thead><tbody>${body}` +
    `<tr class="tot"><td>סה"כ ברזל</td><td></td><td></td><td></td><td class="n">${n1(totM)}</td><td class="n">${n1(tot)}</td></tr></tbody></table></div>` +
    (dias ? `<p class="note">לפי קוטר: ${dias}</p>` : '') + (note ? `<p class="note">${note}</p>` : '');
}
function roleLegend(rows) {
  const used = [...new Set(rows.filter((r) => r.kg != null && !r.ratio).map((r) => role(r.desc)))];
  return `<dl class="kv">${used.map((ro) => `<dt><span class="swb" style="display:inline-block;width:14px;height:4px;border-radius:2px;background:${col(ro)}"></span> ${ROLE_HE[ro][0]}</dt><dd style="font-family:inherit">${ROLE_HE[ro][1]}</dd>`).join('')}</dl>`;
}
const kgSum = (rows) => rows.reduce((s, r) => s + (r.kg || 0), 0);
const srcLine = (s) => `<p class="src">מקור: ${esc(s)}</p>`;

const sec3d = () => `<div class="sec"><h3>הברזל בתלת-ממד</h3><div class="r3d" id="r3d"></div><p class="r3d-help">גרירה = סיבוב · גלגלת / צביטה = זום · לחיצה על מוט = מה הוא. מידות אמיתיות: קוטר, כיסוי, פסיעה ואורכים כמו בגיליון.</p></div>`;
function start3d(spec) {
  const box = $('#r3d'); if (!box || !spec) return;
  if (spec.notes?.length) box.insertAdjacentHTML('afterend', spec.notes.map((n) => `<p class="note warn">⚠ ${esc(n)}</p>`).join(''));
  mount(box, spec).catch((e) => { box.innerHTML = `<div class="r3d-load">לא ניתן להציג תלת-ממד בדפדפן הזה (${esc(e.message)})</div>`; console.warn(e); });
}
// in the model every card has its way to the element itself in 3D
const go3d = (key) => { if (model) $('#pl-card .c-head')?.insertAdjacentHTML('afterend', `<button type="button" class="go3d" data-3d="${esc(key)}">הצג במודל</button>`); };
function renderCard(t, id) { drawCard(t, id); go3d(t + ':' + id); }
function drawCard(t, id) {
  disposeActive();
  const box = $('#pl-card'), d = state.data, H0 = d.H0;
  if (t === 'pile') {
    const p = state.piles[id], det = d.pileDetail, beam = p.beams.length ? state.beams[p.beams[0]] : null;
    const chips = [`<span class="chip">${ZONE[p.zone] || p.zone}</span>`, `<span class="chip">ø${Math.round(p.diameter_m * 100)} · L=${p.length_m}</span>`];
    if (p.overAllowed) chips.push('<span class="chip warn">מעל העומס המותר – לבדיקה מול הקונסטרוקטור</span>');
    if (p.xlsxCheck?.match) chips.push('<span class="chip ok">תואם לטבלת הכלונסאות</span>');
    const tb = p.table || {};
    box.innerHTML = head('כלונס', 'כלונס ' + p.id, chips) +
      `<div class="plain">עמוד בטון עגול שיוצקים בתוך קידוח באדמה. <b>קוטר ${Math.round(p.diameter_m * 100)} ס"מ, אורך ${p.length_m} מ'</b>. ` +
      `הראש שלו במפלס <b class="num">${f2(p.headRel)}</b> (${(H0 + p.headRel).toFixed(2)} מעל פני הים) והתחתית במפלס <b class="num">${f2(p.tipRel)}</b>. ` +
      `הוא מתוכנן לשאת <b>${p.designLoad_t} טון</b>. בתוכו כלוב ברזל של ${det.longBars[String(p.diameter_m)]} מוטות ø16 שעטוף בספירלה ø8.</div>` +
      `<div class="sec"><h3>איך הוא נראה</h3><div class="sketches"><figure class="sk">${pileElevation(p, det, beam, H0)}<figcaption>מבט צד (הרוחב מוגדל לשם ההמחשה)</figcaption></figure>` +
      `<figure class="sk">${pileSection(p, det)}<figcaption>חתך רוחב A-A</figcaption></figure></div></div>` +
      sec3d() +
      `<div class="sec"><h3>מה הברזל בתוכו</h3>${roleLegend(p.rebar)}</div>` +
      `<div class="sec"><h3>כמויות ברזל</h3>${rebarTable(p.rebar, 'אותו חישוב של כתב הכמויות. "הערכה" = אורך העיגון בקורה והקטע הצפוף של הספירלה לא כתובים בגיליון.')}</div>` +
      `<div class="sec"><h3>מידות ומפלסים</h3>${kv([
        ['קוטר', `${Math.round(p.diameter_m * 100)} ס"מ`], ['אורך (בקרקע טבעית)', `${p.length_m.toFixed(2)} מ'`],
        ['מפלס ראש', `${f2(p.headRel)} · ${(H0 + p.headRel).toFixed(2)}`], ['מפלס תחתית', `${f2(p.tipRel)} · ${(H0 + p.tipRel).toFixed(2)}`],
        ['עומס תכנון', `${p.designLoad_t} טון`], p.xlsxCheck ? ['עומס מותר (xlsx)', `${p.xlsxCheck.allowed} טון`] : null,
        ['נפח בטון', `${volTxt(p)} (ב-30)`], ['מיקום ITM', `E ${p.E.toFixed(3)} · N ${p.N.toFixed(3)}`],
      ])}</div>` +
      `<div class="sec"><h3>מחובר אל</h3><div class="links">${[...p.beams.map((b) => go('beam:' + b, b)), ...p.walls.map((w) => go('wall:' + w, 'קיר ' + w)), ...p.footings.map((f) => go('footing:' + f, 'יסוד ' + f))].join('') || '<span class="note">לא שויך לקורה או לקיר בתוכנית הזו</span>'}</div></div>` +
      `<div class="sec"><h3>השורה בטבלת הכלונסאות (K-400)</h3>${kv(d.pileTableColumns.filter((c) => c.key !== 'id').map((c) => [esc(c.label), esc(tb[c.key] ?? '—')]))}` +
      `<p class="note warn">שימו לב: בטבלה הכותרות "זיון כלונס" ו"קוצים לעמודים" נראות מוחלפות. ${det.longBars[String(p.diameter_m)]}Φ16 תואם את חתך A-A (זיון הכלונס). לבירור מול הקונסטרוקטור.</p></div>` +
      `<p class="note">${esc(p.tipNote || '')}</p>` + (p.modelHeadRel != null ? `<p class="note warn">במודל הראש ב-${f2(p.modelHeadRel)}: ${esc(p.headNote || '')}</p>` : '') + srcLine(p.source);
  } else if (t === 'beam') {
    const b = state.beams[id];
    const tie = b.rebar.find((r) => role(r.desc) === 'tie');
    const sp = tie && (tie.desc.match(/@(\d+)/) || [])[1];
    const chips = [`<span class="chip">${LAYER_HE[b.layer] || b.sheet}</span>`, `<span class="chip">${Math.round(b.width_m * 100)}/${Math.round(b.depth_m * 100)}</span>`];
    if (b.status !== 'source') chips.push('<span class="chip warn">מיקום בקירוב</span>');
    box.innerHTML = head('קורה', 'קורה ' + b.id, chips) +
      `<div class="plain">"גשר" של בטון מזוין שמחבר בין ראשי הכלונסאות ונושא את הרצפה והקירות שמעליו. ` +
      `<b>רוחב ${Math.round(b.width_m * 100)} ס"מ, גובה ${Math.round(b.depth_m * 100)} ס"מ, אורך ${n2(b.length_m)} מ'</b>. ` +
      `הפנים העליונות במפלס <b class="num">${f2(b.topRel)}</b> והתחתונות במפלס <b class="num">${f2(b.bottomRel)}</b>. ` +
      (b.piles.length ? `יושבת על ${b.piles.length === 1 ? 'כלונס' : b.piles.length + ' כלונסאות'}: ${b.piles.map((q) => q.id).join(', ')}.` : 'לא נמצא כלונס ישירות מתחתיה בתוכנית.') + `</div>` +
      `<div class="sec"><h3>איך היא נראית</h3><div class="sketches wide"><figure class="sk">${beamSection(b, d.beamCover_m.value)}<figcaption>חתך רוחב (ס"מ)</figcaption></figure>` +
      `<figure class="sk">${beamElevation(b, state.piles, sp ? sp / 100 : null)}<figcaption>מבט צד + הכלונסאות שמתחת (סכמטי)</figcaption></figure></div></div>` +
      sec3d() +
      `<div class="sec"><h3>מה הברזל בתוכה</h3>${roleLegend(b.rebar)}</div>` +
      `<div class="sec"><h3>כמויות ברזל</h3>${rebarTable(b.rebar, b.rebarSheet ? `מתוך ${b.rebarSheet} (פריסת ברזל קורות). כמות החישוקים = אורך הקורה ÷ הפסיעה.` : '')}</div>` +
      `<div class="sec"><h3>מידות</h3>${kv([['רוחב × גובה', `${Math.round(b.width_m * 100)} × ${Math.round(b.depth_m * 100)} ס"מ`], ['אורך (ציר)', `${n2(b.length_m)} מ'`],
        ['מפלס עליון O.K', `${f2(b.topRel)} · ${(H0 + b.topRel).toFixed(2)}`], ['מפלס תחתון', `${f2(b.bottomRel)} · ${(H0 + b.bottomRel).toFixed(2)}`],
        ['נפח בטון', `${n2(b.volume_m3)} מ"ק`], ['כיסוי בטון', `${d.beamCover_m.value * 100} ס"מ`]])}</div>` +
      (b.section ? `<div class="sec"><h3>מה כתוב בחתך בגיליון</h3><p class="num note">${esc(b.section.texts.join(' · ')).replace(/ï/g, 'ø')}</p></div>` : '') +
      `<div class="sec"><h3>כלונסאות מתחת</h3><div class="links">${b.piles.map((q) => go('pile:' + q.id, q.id)).join('') || '<span class="note">—</span>'}</div></div>` +
      srcLine(b.source + ' · ' + (b.geometrySource || ''));
  } else if (t === 'wall') {
    const w = d.basementWalls.find((x) => x.id === id);
    const ps = d.piles.filter((p) => p.walls.includes(id));
    box.innerHTML = head('קיר בטון – מרתף', w.dname, [oursChip(w), `<span class="chip">${f2(w.bottomRel)} עד ${f2(w.topRel)}</span>`, w.status !== 'source' ? '<span class="chip warn">זמני</span>' : '']) +
      `<div class="plain">קיר בטון מזוין שעוטף את המרתף ומחזיק את האדמה מבחוץ. <b>גובה ${n2(w.topRel - w.bottomRel)} מ'</b> – מראשי הכלונסאות (${f2(w.bottomRel)}) עד תחתית תקרת הקרקע (${f2(w.topRel)}). ` +
      `שטח טביעת הרגל ${n2(w.area_m2)} מ"ר${w.openings?.length ? `, פתחים: ${w.openings.join(', ')}` : ''}.</div>` +
      `<div class="sec"><h3>כמויות ברזל</h3>${rebarTable(w.rebar)}</div>` +
      `<div class="sec"><h3>כלונסאות מתחת</h3><div class="links">${ps.map((p) => go('pile:' + p.id, p.id)).join('') || '<span class="note">—</span>'}</div></div>` +
      `<p class="note">${esc(w.note || '')}</p>` + srcLine(w.source);
  } else if (t === 'footing') {
    const f = d.footings.find((x) => x.id === id), s = d.perimeterSection;
    box.innerHTML = head('יסוד חומה היקפית', f.dname, [oursChip(f), `<span class="chip">רוחב ${Math.round(f.width_m * 100)} · עובי ${Math.round(f.thickness_m * 100)}</span>`]) +
      `<div class="plain">רצועת בטון לאורך גבול המגרש שעליה עומדת החומה. היא יושבת על הכלונסאות ${f.piles.join(', ')}. ` +
      `<b>רוחב ${Math.round(f.width_m * 100)} ס"מ, עובי ${Math.round(f.thickness_m * 100)} ס"מ</b>, תחתית ${f2(f.bottomRel)}, ראש ${f2(f.topRel)}.</div>` +
      `<div class="sec"><h3>כמויות ברזל</h3>${rebarTable(f.rebar)}</div>` +
      `<div class="sec"><h3>חתך החומה (K-400)</h3>${kv([['B', s.B_m], ['b', s.b_m], ['a', s.a_m], ['h', s.h_m], ['שורת הטבלה', esc(s.tableRow)]])}</div>` +
      `<div class="sec"><h3>כלונסאות</h3><div class="links">${f.piles.map((q) => go('pile:' + q, q)).join('')}</div></div>` + srcLine(f.source);
  } else if (t === 'cap') {
    const c = d.pileCaps.find((x) => x.id === id);
    box.innerHTML = head('ראש כלונס כפול', c.dname, [oursChip(c), `<span class="chip">${c.size_m.map((v) => n2(v)).join(' × ')} מ'</span>`]) +
      `<div class="plain">גוש בטון שמחבר שני כלונסאות צמודים (${c.piles.join(' + ')}) לנקודת סמך אחת. <b>${c.size_m.map((v) => Math.round(v * 100)).join('×')} ס"מ, גובה ${Math.round(c.depth_m * 100)} ס"מ</b>, ראש ${f2(c.topRel)}.</div>` +
      `<div class="sec"><h3>מה הברזל בתוכו</h3>${roleLegend(c.rebar)}</div>` +
      `<div class="sec"><h3>כמויות ברזל</h3>${rebarTable(c.rebar)}</div>` +
      `<div class="sec"><h3>כלונסאות</h3><div class="links">${c.piles.map((q) => go('pile:' + q, q)).join('')}</div></div>` + `<p class="note">${esc(c.note || '')}</p>` + srcLine(c.source);
  }
  if (t === 'pile') start3d(pileSpec(state.piles[id], d.pileDetail));
  if (t === 'beam') start3d(beamSpec(state.beams[id], d.beamCover_m.value));
}

/* ---------- floor element card ---------- */
function renderFloorCard(e) {
  disposeActive();
  const box = $('#pl-card'), F = state.floor, H0 = state.data.H0, FD = state.floors, kg = kgSum(e.rebar);
  const est = e.rebar.some((r) => r.status === 'provisional');
  const chips = [`<span class="chip">${esc(F.id)} · ${esc(F.short)}</span>`, `<span class="chip">${n1(kg)} ק"ג ברזל</span>`];
  if (est) chips.push('<span class="chip warn">חלק מהברזל בהערכה</span>');
  if (e.status && e.status !== 'source') chips.push('<span class="chip warn">גיאומטריה זמנית</span>');
  const om = overlayMark(flKey(e));
  if (om && om.level !== 'ok') chips.push(`<span class="chip warn">${om.level === 'clash' ? 'התנגשות עם תוכנית האדריכל' : 'שונה מתוכנית האדריכל'}</span>`);
  let plain = '', dims = [], sk = '', extra = '', spec = null;
  const lv = (v) => `${f2(v)} · ${(H0 + v).toFixed(2)}`;
  if (e.kind === 'beam') {
    chips.splice(1, 0, `<span class="chip">${Math.round(e.width_m * 100)}/${Math.round(e.depth_m * 100)}</span>`);
    plain = `${e.pergola ? 'קורת פרגולה' : 'קורה'} מבטון מזוין. <b>רוחב ${Math.round(e.width_m * 100)} ס"מ, גובה ${Math.round(e.depth_m * 100)} ס"מ, אורך ${n2(e.length_m)} מ'</b>. הפנים העליונות במפלס <b class="num">${f2(e.topRel)}</b> והתחתונות ב-<b class="num">${f2(e.bottomRel)}</b>.` +
      (e.bars.length ? ` בגיליון ${e.rebarSheet}: ${e.bars.map((b) => `${b.count}ø${b.dia_mm} L=${b.length_cm} ${b.position === 'top' ? 'ב.ע' : 'ב.ת'}`).join(' · ')}.` : ' אין לה פריסת מוטות בגיליון.');
    const bb = { ...e, piles: [], axisITM: e.axis };
    const tie = e.rebar.find((r) => role(r.desc) === 'tie'); const sp = tie && (tie.desc.match(/@(\d+)/) || [])[1];
    sk = `<div class="sketches wide"><figure class="sk">${beamSection(bb, FD.cover_m.value)}<figcaption>חתך רוחב (ס"מ)</figcaption></figure><figure class="sk">${beamElevation(bb, {}, sp ? sp / 100 : null)}<figcaption>מבט צד (סכמטי)</figcaption></figure></div>`;
    dims = [['רוחב × גובה', `${Math.round(e.width_m * 100)} × ${Math.round(e.depth_m * 100)} ס"מ`], ['אורך (ציר)', `${n2(e.length_m)} מ'`], ['מפלס עליון O.K', lv(e.topRel)], ['מפלס תחתון', lv(e.bottomRel)], ['נפח בטון', volTxt(e)], ['כיסוי בטון', `${FD.cover_m.value * 100} ס"מ`]];
    if (e.section) extra += `<div class="sec"><h3>מה כתוב בחתך בגיליון</h3><p class="num note">${esc(e.section.texts.join(' · ')).replace(/ï/g, 'ø')}</p></div>`;
    if (e.bars.some((b) => b.from_m != null)) extra += `<p class="note">מיקום ואורך כל מוט, והכפופים בקצוות: מהקו שמצויר בגיליון ${e.rebarSheet}. כיוון הכפוף (לתוך הקורה) – הנחה.</p>`;
    if (e.id === 'B-27') extra += `<div class="sec"><h3>מחוברת אל</h3><div class="links">${go('wall:RW21', 'קיר 60 בפינת הפרגולה')}</div></div>`;
    spec = beamSpec({ ...e, bars: e.bars }, FD.cover_m.value);
  } else if (e.kind === 'column') {
    chips.splice(1, 0, `<span class="chip">${e.size_cm.join('/')}</span>`);
    plain = `עמוד בטון מזוין <b>${e.size_cm[0]}×${e.size_cm[1]} ס"מ</b>, מ-<b class="num">${f2(e.bottomRel)}</b> עד <b class="num">${f2(e.topRel)}</b> (גובה ${n2(e.height_m)} מ'). ` +
      (e.section ? `לפי חתך "${esc(e.section.title)}" בגיליון ${e.rebarSheet}: ${e.section.bars.map(([n, d]) => `${n}ø${d}`).join(' + ')} מוטות אורך, חישוק סגור${e.section.stirrup ? ` ø${e.section.stirrup.dia}@${e.section.stirrup.spacing_cm} L=${e.section.stirrup.L_cm}` : ''}${e.section.links.length ? ' וסיכות ' + e.section.links.map((l) => `ø${l.dia}@${l.spacing_cm} L=${l.L_cm}`).join(', ') : ''}.` : 'אין חתך לעמוד הזה בגיליון.');
    sk = e.section ? `<div class="sketches wide"><figure class="sk">${columnSection(e, FD.cover_m.value)}<figcaption>חתך רוחב (ס"מ) – פריסה לפי הגיליון</figcaption></figure></div>` : '';
    dims = [['מידות', `${e.size_cm.join(' × ')} ס"מ`], ['גובה', `${n2(e.height_m)} מ'`], ['תחתית', lv(e.bottomRel)], ['ראש', lv(e.topRel)], ['נפח בטון', volTxt(e)], ['חפייה לעמוד שמעל', `${FD.lap_d.value}ø`]];
    extra = `<p class="note">שיפור לעומת הגרסה הקודמת: החישוקים והסיכות נקראים עכשיו מחתך העמוד בגיליון (קודם – "יחס" משוער). ${esc(e.note || '')}</p>`;
    spec = columnSpec(e, FD.lap_d.value);
  } else if (e.kind === 'wall') {
    plain = `קיר בטון בעובי <b>${Math.round(e.thickness_m * 100)} ס"מ</b>, אורך כ-${n2(e.length_m)} מ', מ-<b class="num">${f2(e.bottomRel)}</b> עד <b class="num">${f2(e.topRel)}</b>. ${esc(e.standsOn ? 'עומד על: ' + e.standsOn + '.' : '')}` +
      (e.zones.length ? ` ריכוזי מוטות בגיליון: ${e.zones.map((z) => `${z.count}ø${z.dia}${z.section ? ' (חתך ' + z.section + ')' : ''}`).join(' · ')}.` : '');
    dims = [['עובי', `${Math.round(e.thickness_m * 100)} ס"מ`], ['אורך (ציר)', `${n2(e.length_m)} מ'`], ['גובה', `${n2(e.height_m)} מ'`], ['תחתית', lv(e.bottomRel)], ['ראש', lv(e.topRel)], ['נפח בטון', volTxt(e)]];
    if (e.zones.length) extra += `<div class="sec"><h3>ריכוזי מוטות</h3>${kv(e.zones.map((z) => [`${z.count}ø${z.dia}`, `${n2(z.along_m)} מ' מתחילת הקיר · ${z.section ? 'חתך ' + esc(z.section) + (z.stirrup ? ` · חישוק ø${z.stirrup.dia}@${z.stirrup.spacing_cm} L=${z.stirrup.L_cm}` : '') + (z.inner_cm ? ` · ${z.inner_cm.join('×')} ס"מ` : '') : 'אין חתך – בתלת-ממד רוחב משוער'}`]))}</div>`;
    if (e.note) extra += `<p class="note">${esc(e.note)}</p>`;
    const r0 = e.rings[0]; spec = wallSpec(e, FD.lap_d.value, r0.reduce((s, q) => s + q[0], 0) / r0.length, r0.reduce((s, q) => s + q[1], 0) / r0.length, (k, id) => FD.floors.flatMap((f) => f.elements).find((x) => x.kind === k && x.id === id));
  } else {
    plain = `${esc(e.dname)}. <b>עובי ${Math.round(e.thickness_m * 100)} ס"מ, שטח ${n1(e.area_m2)} מ"ר</b>, פני הבטון במפלס <b class="num">${f2(e.topRel)}</b>.` + (e.zone ? ` אזור: ${esc(e.zone)}.` : '');
    dims = [['עובי', `${Math.round(e.thickness_m * 100)} ס"מ`], ['שטח', `${n2(e.area_m2)} מ"ר`], ['מפלס עליון', lv(e.topRel)], ['מפלס תחתון', lv(e.bottomRel)], ['נפח בטון', volTxt(e)], ['כיסוי', `${FD.cover_m.value * 100} ס"מ`]];
    if (e.extras.length) extra += `<div class="sec"><h3>תוספות ברזל (${e.rebarSheet})</h3>${kv(e.extras.map((x) => [x.pos === 'top' ? 'ברזל עליון' : 'ברזל תחתון', esc(x.text)]))}<p class="note">התוספות מסומנות בתוכנית בנקודת התווית. בתלת-ממד מוצגות הרשתות בלבד – כיוון התוספות לא נקרא מהגיליון.</p></div>`;
    const [cx, cy] = [e.ring.reduce((s, p) => s + p[0], 0) / e.ring.length, e.ring.reduce((s, p) => s + p[1], 0) / e.ring.length];
    spec = slabSpec(e, FD.cover_m.value, cx, cy);
  }
  box.innerHTML = head(KIND_HE[e.kind], (e.ours ? e.dname : e.kind === 'column' ? 'עמוד ' + e.dname : e.kind === 'beam' ? 'קורה ' + e.dname : e.kind === 'wall' ? 'קיר ' + e.dname : e.dname), [oursChip(e), ...(chips || [])]) +
    `<div class="plain">${plain}</div>` + sec3d() +
    (sk ? `<div class="sec"><h3>סקיצה</h3>${sk}</div>` : '') +
    `<div class="sec"><h3>מה הברזל בתוכו</h3>${roleLegend(e.rebar)}</div>` +
    `<div class="sec"><h3>כמויות ברזל</h3>${rebarTable(e.rebar, 'אותו חישוב של כתב הכמויות. "הערכה" = לא כתוב בגיליון (יחס ק"ג/מ"ק או הנחה).')}</div>` +
    `<div class="sec"><h3>מידות ומפלסים</h3>${kv(dims)}</div>` +
    (om && om.level !== 'ok' ? markSection(om) : (om ? markSection(om) : '') + (isRaised(e) ? raisedSection(e) : '')) +
    extra + srcLine(e.source);
  start3d(spec);
}

function renderSummary() {
  disposeActive();
  if (state.floor) return renderFloorSummary();
  const d = state.data, ps = d.piles, bs = d.beams;
  const pk = ps.reduce((s, p) => s + kgSum(p.rebar), 0), bk = bs.reduce((s, b) => s + kgSum(b.rebar), 0);
  const ck = d.pileCaps.reduce((s, c) => s + kgSum(c.rebar), 0);
  const pl = ps.reduce((s, p) => s + p.length_m, 0), pv = ps.reduce((s, p) => s + p.volume_m3, 0), bv = bs.reduce((s, b) => s + b.volume_m3, 0);
  const byDia = (dd) => ps.filter((p) => p.diameter_m === dd);
  $('#pl-card').innerHTML =
    `<div class="c-head"><div><div class="kind">גיליון</div><h2>K-400 · תכנית יסודות וכלונסאות</h2></div></div>` +
    `<div class="plain">התוכנית <b>חיה</b>: לוחצים על כלונס, קורה, קיר או יסוד ומקבלים את כל המידע עליו – מידות, מפלסים, סקיצה ופירוט הברזל. החיפוש למעלה מוצא לפי מספר.</div>` +
    marksSummary() + (state.data.overlaps ? `<div class="sec"><h3>בטון ביסודות</h3><div class="plain">${esc(state.data.overlaps.text)}</div></div>` : '') +
    `<div class="tiles"><div class="tile"><div class="v">${ps.length}</div><div class="l">כלונסאות (ø50: ${byDia(0.5).length} · ø60: ${byDia(0.6).length})</div></div>` +
    `<div class="tile"><div class="v">${n0(pl)} מ'</div><div class="l">אורך קידוח כולל</div></div>` +
    `<div class="tile"><div class="v">${n1(pv)} מ"ק</div><div class="l">בטון כלונסאות</div></div>` +
    `<div class="tile"><div class="v">${n0(pk)} ק"ג</div><div class="l">ברזל כלונסאות</div></div>` +
    `<div class="tile"><div class="v">${bs.length}</div><div class="l">קורות (${n1(bs.reduce((s, b) => s + b.length_m, 0))} מ')</div></div>` +
    `<div class="tile"><div class="v">${n0(bk + ck)} ק"ג</div><div class="l">ברזל קורות + ראש כפול · ${n1(bv)} מ"ק בטון</div></div></div>` +
    `<div class="sec"><h3>כלונסאות</h3><div class="list">${ps.map((p) => go('pile:' + p.id, p.id)).join('')}</div></div>` +
    `<div class="sec"><h3>קורות</h3><div class="list">${bs.map((b) => go('beam:' + b.id, b.id)).join('')}</div></div>` +
    `<div class="sec"><h3>דרישות הגיליון</h3><p class="note">${esc(d.requirements)}</p></div>` +
    `<details class="glossary"><summary>מילון מונחים לשרטוט</summary><dl>` +
    `<dt>ø12</dt><dd>מוט ברזל בקוטר 12 מ"מ</dd><dt>@15</dt><dd>כל 15 ס"מ (מרווח בין מוטות / חישוקים)</dd>` +
    `<dt>L=310</dt><dd>אורך המוט: 310 ס"מ</dd><dt>ב.ת / ב.ע</dt><dd>ברזל תחתון / ברזל עליון</dd>` +
    `<dt>O.K</dt><dd>מפלס עליון (פני הבטון העליונים)</dd><dt>±0.00</dt><dd>מפלס הכניסה של הבית = ${d.H0.toFixed(2)} מעל פני הים</dd>` +
    `<dt>25/60</dt><dd>רוחב 25 ס"מ, גובה 60 ס"מ</dd><dt>N= 22 ton</dt><dd>העומס שהכלונס מתוכנן לשאת</dd>` +
    `<dt>חישוק לוליני</dt><dd>ספירלה – "קפיץ" ברזל שעוטף את מוטות הכלונס</dd><dt>כיסוי</dt><dd>שכבת הבטון שמגינה על הברזל מבחוץ</dd></dl></details>` +
    floorLinks() + srcLine(state.sheet.source + ' · ' + d._doc);
}
const pairsTxt = (P, t) => P && P.length ? `<div class="plain"><b>חפיפות לפי זוג, ${t}:</b> ${P.map(([k, v]) => `${esc(k)} ${n2(v)}`).join(' · ')} מ"ק</div>` : '';
function concreteNote(E) {
  const g = E.reduce((s, e) => s + (e.volume_m3 || 0), 0), n = E.reduce((s, e) => s + netVol(e), 0), R = state.floors.concreteRule;
  if (!R) return '';
  return `<div class="sec"><h3>בטון בגיליון</h3><div class="plain"><b>${n1(n)} מ"ק נטו</b> (סכום כל האלמנטים ${n1(g)} מ"ק, מתוכם ${n1(g - n)} מ"ק חפיפות שנספרו פעם אחת). ${esc(R.text)}</div>${pairsTxt(state.floor && state.floor.overlapPairs, 'בגיליון הזה')}${pairsTxt(R.pairs, 'בכל הקומות יחד')}${R.pairsNote ? `<div class="plain">${esc(R.pairsNote)}</div>` : ''}</div>`;
}
const floorLinks = () => `<div class="sec"><h3>שאר התוכניות</h3><div class="links">${state.floors.floors.filter((f) => f.id !== state.sheetId).map((f) => `<button type="button" data-sheet-go="${f.id}">${esc(f.title)}</button>`).join('')}${state.sheetId !== 'K-400' ? '<button type="button" data-sheet-go="K-400">K-400 · יסודות וכלונסאות</button>' : ''}</div></div>`;
function renderFloorSummary() {
  const F = state.floor, E = F.elements;
  const by = (k) => E.filter((e) => e.kind === k);
  const kg = (k) => by(k).reduce((s, e) => s + kgSum(e.rebar), 0), vol = (k) => by(k).reduce((s, e) => s + netVol(e), 0), volG = (k) => by(k).reduce((s, e) => s + (e.volume_m3 || 0), 0);
  const estKg = E.reduce((s, e) => s + e.rebar.filter((r) => r.status === 'provisional').reduce((a, r) => a + (r.kg || 0), 0), 0);
  const list = (k) => by(k).length ? `<div class="sec"><h3>${{ slab: 'רצפות / תקרות', beam: 'קורות', column: 'עמודים', wall: 'קירות בטון' }[k]} (${by(k).length})</h3><div class="el-list">${by(k).map((e) => `<button type="button" data-go="${esc(flKey(e))}" class="${e.rebar.some((r) => r.status === 'provisional') ? 'est' : ''}">${esc(e.dname)}</button>`).join('')}</div></div>` : '';
  $('#pl-card').innerHTML =
    `<div class="c-head"><div><div class="kind">גיליון</div><h2>${esc(F.title)}</h2></div></div>` +
    `<div class="plain">${esc(F.what)}. לוחצים על אלמנט בתוכנית (או ברשימה) ומקבלים מידות, מפלסים, טבלת ברזל ו<b>מודל תלת-ממדי של הברזל</b>. הרקע מתחלף למעלה: גיאומטריה ${F.sheets.geometry}, ברזל קורות ${F.sheets.beams}, ברזל רצפה ${F.sheets.slabs}.</div>` +
    `<div class="tiles">` + ['slab', 'beam', 'column', 'wall'].filter((k) => by(k).length).map((k) => `<div class="tile"><div class="v">${by(k).length}</div><div class="l">${KIND_HE[k]} · ${n0(kg(k))} ק"ג · ${n1(vol(k))} מ"ק בטון נטו</div></div>`).join('') +
    `<div class="tile"><div class="v">${n0(F.rebarKg)} ק"ג</div><div class="l">ברזל בגיליון (מתוכם ${n0(estKg)} ק"ג בהערכה)</div></div></div>` +
    concreteNote(E) + marksSummary() + ['beam', 'column', 'wall', 'slab'].map(list).join('') +
    `<p class="note">כפתור עם מסגרת מקווקוות = חלק מהברזל בהערכה (יחס ק"ג/מ"ק) – אין לו פריסה בגיליון.</p>` +
    (F.notes?.length ? `<div class="sec"><h3>הערות הגיליון ${F.sheets.slabs}</h3><p class="note">${F.notes.map(esc).join(' · ')}</p></div>` : '') +
    floorLinks() + srcLine(F.backgrounds.map((b) => b.source).filter((v, i, a) => a.indexOf(v) === i).join(' · ') + ' · ' + state.floors._doc);
}

/* ---------- measuring ---------- */
function toggleMeasure() {
  state.measure = state.measure ? null : { pts: [] };
  $('#pl-measure').classList.toggle('on', !!state.measure); $('#pl-svg').classList.toggle('measure', !!state.measure);
  state.mLayer.innerHTML = ''; $('#pl-measure-out').hidden = !state.measure;
  $('#pl-measure-out').textContent = 'לחיצה על נקודה ראשונה…';
}
function measureClick(pt) {
  const m = state.measure; if (m.pts.length === 2) { m.pts = []; state.mLayer.innerHTML = ''; }
  m.pts.push(pt); el('circle', { cx: pt[0], cy: pt[1], r: 4, class: 'mdot' }, state.mLayer);
  if (m.pts.length === 2) {
    const [a, b] = m.pts; const dist = Math.hypot(b[0] - a[0], b[1] - a[1]) / G.ptPerM;
    el('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: 'mline' }, state.mLayer);
    el('text', { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 - 6, class: 'mtxt', 'text-anchor': 'middle' }, state.mLayer).textContent = dist.toFixed(3) + " מ'";
    $('#pl-measure-out').textContent = `מרחק: ${dist.toFixed(3)} מ'`;
  } else $('#pl-measure-out').textContent = 'לחיצה על נקודה שנייה…';
}

export async function openPlans(el, inModel = null) {
  host = el; model = inModel;
  if (model) host.dataset.theme = 'light';
  let qa = null;
  try { await boot(); qa = openQuestions(host, !!model); } catch (e) { const l = $('#pl-loading'); if (l) { l.hidden = false; l.textContent = 'שגיאה בטעינת התוכנית: ' + e.message; } console.error(e); }
  // one element of one sheet (kind:id); no key: the sheet itself
  return { questions: () => qa?.open(), go(sheet, key) { if (sheet && sheet !== state.sheetId) switchSheet(sheet, true); if (key && state.els.has(key)) select(key, true); else { select(null); renderSummary(); } }, has: (sheet, key) => sheet === 'K-400' ? [['pile', 'piles'], ['footing', 'footings'], ['cap', 'pileCaps']].some(([k, l]) => state.data[l].some((x) => `${k}:${x.id}` === key)) : !!state.floors.floors.find(f => f.id === sheet)?.elements.some(e => flKey(e) === key) };
}
