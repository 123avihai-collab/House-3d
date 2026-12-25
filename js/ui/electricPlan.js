// The plan of the house from above (Avihai 24.12.2026: "שיהיה לי תוכניות אדריכליות, עם המפסקים וכל מה שצריך"): walls, windows, the doors, the stairs and
// the furniture as the architect drew them (data/plumbing/plan-background.json, read when the plan is first opened), widths of the openings and room areas.
// "תוכנית חשמל" (Avihai 24.12.2026: "תיקח את התוכנית מבט על של הבית … אל תרשום קודים, תסמן לי אם זה מתג להדלקת אור, ואיך הוא שייך אליו"):
// the floor from above with a sign for every electrical point, and a line from every light switch to the lamps it lights. Plain names, no codes.
// Data: data/electrical/points.json; the walls: the plans of the small map (js/tools/navigation.js); sizes of the signs: data/config/display.json (electricPlan).
import { LinePlan } from './linePlan.js';
const NS = 'http://www.w3.org/2000/svg', el = (t, a = {}, ...kids) => { const e = document.createElementNS(NS, t); for (const [k, v] of Object.entries(a)) if (v != null) e.setAttribute(k, v); for (const c of kids.flat()) if (c != null) e.append(c); return e; };
const KINDS = [['light', 'תאורה ומפסקים'], ['socket', 'שקעים'], ['power', 'מכשירים'], ['shutter', 'תריסים'], ['comm', 'תקשורת']];
const SHAPE = { מ: 'light', switch: 'light', ש: 'socket', כ: 'power', ת: 'power', ר: 'shutter', נ: 'comm' };
const kindOf = (p) => p.role === 'boilerSwitch' ? 'power' : p.role === 'fan' ? 'light' : SHAPE[p.type];
const NAME = { switch: 'מפסק אור', bedSwitch: 'מפסק אור ליד המיטה', gateButton: 'לחצן לשער', boilerSwitch: 'מתג דוד עם Wi-Fi', ceilingLight: 'גוף תאורה בתקרה', wallLight: 'גוף תאורה על הקיר', mirrorLight: 'תאורת מראה', ribLight: 'תאורה בצלע הפרגולה', fan: 'מאוורר עם תאורה', shutter: 'מתג תריס' };
const SHORT = { boilerSwitch: 'דוד', ac: 'מזגן', boiler: 'דוד', bathHeater: 'חימום', threePhase: 'כיריים', charger: 'רכב', gate: 'שער', board: 'לוח', lock: 'מנעול', fridge: 'מקרר', fryer: 'צ׳יפס' };

export class ElectricPlan {
  constructor(app, h) {
    this.app = app; this.h = h; this.K = app.data.display.electricPlan; const P = app.data.electricalPoints; this.P = P; this.C = app.data.electricalDisplay.points.colors; this.off = new Set(); this.ask = null;
    const dev = app.data.electricalCircuits.boards.flatMap(b => [...(b.groups || []).flatMap(g => g.circuits), ...(b.circuits || [])]); this.clock = new Set(app.data.electricalCircuits.lines.filter(l => /^שעון/.test(dev.find(d => d.id === l.id)?.extra?.name || '')).flatMap(l => l.points));
    const o = P.frame.origin; this.loc = ([E, N]) => [(E - o[0]) * P.frame.v[0] + (N - o[1]) * P.frame.v[1], -((E - o[0]) * P.frame.u[0] + (N - o[1]) * P.frame.u[1])];   // to the right along the house, up the page = away from the street
    this.tabs = [['ground', 'קומת קרקע'], ['first', "קומה א'"], ['unit', 'יחידות הדיור'], ['site', 'חוץ'], ['roof', 'גג']].filter(([f]) => P.points.some(p => p.floor === f)); this.floor = 'ground'; this.mode = 'points'; this.L = new LinePlan(this);
  }
  lamps(p) {   // what a switch lights: the lamps of its place, on every floor (the stairs)
    if (p.type !== 'switch' || !['switch', 'bedSwitch'].includes(p.role)) return []; return this.P.points.filter(q => q.zone === p.zone && (q.type === 'מ' || q.role === 'fan') && q.role !== 'coveFeed');
  }
  word(p) { return SHORT[p.role] || p.label.replace(/^(נק'|הכנה ל|נקודת)\s*/, '').split(/[ ,(]/)[0].slice(0, 7); }
  name(p) { return NAME[p.role] || (p.outlets ? `${p.outlets} שקעים` : p.type === 'ש' ? 'שקע' : p.label); }
  tell(p) {
    const z = this.P.zones.find(q => q.id === p.zone), out = [], hgt = p.heightAboveFloor != null ? `${Math.round(p.heightAboveFloor * 100)} ס"מ מהרצפה` : null, L = this.lamps(p);
    if (L.length) { const by = {}; for (const q of L) by[NAME[q.role] || q.label] = (by[NAME[q.role] || q.label] || 0) + 1; out.push('מדליק: ' + [...Object.entries(by).map(([n, c]) => c > 1 ? `${c} × ${n}` : n), ...(z.cove ? ['לד היקפי בהנמכה'] : [])].join(', ')); const two = this.P.points.filter(q => q !== p && q.zone === p.zone && this.lamps(q).length); if (two.length) out.push(`אותו אור גם מ-${two.length === 1 ? 'מפסק נוסף' : `${two.length} מפסקים נוספים`}`); }
    else if (p.type === 'מ' && p.role !== 'coveFeed') { const S = this.P.points.filter(q => q.zone === p.zone && this.lamps(q).length); out.push(S.length ? `נדלק מ: ${S.map(q => this.name(q) + (q.floor !== p.floor ? ` (${this.tabs.find(t => t[0] === q.floor)?.[1]})` : '')).join(', ')}` : this.clock.has(p.id) ? 'נדלק לבד: שעון ועין אור' : 'עוד לא נקבע מאיפה מדליקים'); }
    else if (p.role !== 'boilerSwitch' && p.label !== this.name(p)) out.push(p.label);
    if (p.role === 'boilerSwitch') out.push('מדליק את דוד הבית שעל הגג. גם מהטלפון, עם טיימר'); if (p.role === 'shutter' && p.window) out.push('תריס של החלון ' + p.window);
    if (hgt) out.push(hgt); return [`${this.name(p)}, ${z?.name || ''}`, out.join(' · ')];
  }
  // where the sign stands: on a wall – just inside the room; signs that would lie on one another move along their wall
  place(pts) {
    const K = this.K, S = pts.map(p => { const [x, y] = this.loc(p.ITM), n = p.normalLoc && p.mount === 'wall' ? [p.normalLoc[0], -p.normalLoc[1]] : null; return { p, x: x + (n ? n[0] * K.off_m : 0), y: y + (n ? n[1] * K.off_m : 0), n }; });
    for (let k = 0; k < 60; k++) { let moved = false; for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) { const a = S[i], b = S[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy); if (d >= K.gap_m) continue; const n = a.n || b.n, t = n ? [Math.abs(n[1]), Math.abs(n[0])] : [1, 0], s = (dx * t[0] + dy * t[1]) >= 0 ? 1 : -1, m = (K.gap_m - d) / 2 + 0.005; a.x -= s * t[0] * m; a.y -= s * t[1] * m; b.x += s * t[0] * m; b.y += s * t[1] * m; moved = true; } if (!moved) break; }
    return S;
  }
  sign(s) {
    const { p } = s, r = this.K.r_m * (this.floor === 'site' ? this.K.siteScale : 1), c = p.role === 'boilerSwitch' ? this.C['כ'] : this.C[p.type] || '#888', ink = '#1c2430', w = r * 0.16, g = el('g', { transform: `translate(${s.x} ${s.y})`, class: 'ep-sign', 'data-id': p.id }), turn = s.n ? Math.atan2(s.n[1], s.n[0]) * 180 / Math.PI + 90 : 0, G = el('g', { transform: `rotate(${turn})` });   // up = into the room
    const half = `M${-r} 0 A${r} ${r} 0 0 1 ${r} 0 Z`, t = (txt, size = 1, fill = ink, y = 0) => el('text', { x: 0, y, 'font-size': r * size, fill, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-weight': 700 }, txt);
    if (p.type === 'switch' && p.role !== 'boilerSwitch') { G.append(el('circle', { r: r * 0.62, fill: '#fff', stroke: ink, 'stroke-width': w * 1.4 }), el('path', { d: `M0 ${-r * 0.62} L${r * 0.55} ${-r * 1.5} M${r * 0.55} ${-r * 1.5} l${-r * 0.42} ${-r * 0.2}`, stroke: ink, 'stroke-width': w * 1.6, fill: 'none', 'stroke-linecap': 'round' })); }
    else if (p.role === 'fan') G.append(el('circle', { r, fill: c === this.C['כ'] ? this.C['מ'] : c, stroke: ink, 'stroke-width': w }), ...[0, 90, 180, 270].map(a => el('ellipse', { cx: 0, cy: -r * 1.35, rx: r * 0.3, ry: r * 0.75, fill: '#5b6570', transform: `rotate(${a + 45})` })));
    else if (p.type === 'מ' && p.mount === 'ceiling') G.append(el('circle', { r, fill: c, stroke: ink, 'stroke-width': w }), el('path', { d: `M${-r * 0.7} ${-r * 0.7}L${r * 0.7} ${r * 0.7}M${-r * 0.7} ${r * 0.7}L${r * 0.7} ${-r * 0.7}`, stroke: ink, 'stroke-width': w }));
    else if (p.type === 'מ') G.append(el('path', { d: half, fill: c, stroke: ink, 'stroke-width': w }), el('path', { d: `M0 0 L0 ${-r * 0.95}`, stroke: ink, 'stroke-width': w }));
    else if (p.type === 'ש') { G.append(el('path', { d: half, fill: c, stroke: ink, 'stroke-width': w }), el('path', { d: `M0 ${-r} L0 ${-r * 1.55}`, stroke: ink, 'stroke-width': w * 1.4 })); g.append(G); if (p.outlets) g.append(t(p.outlets, 1.25, ink, 0)); }
    else if (p.type === 'נ') G.append(el('path', { d: `M${-r} 0 L${r} 0 L0 ${-r * 1.5}Z`, fill: c, stroke: ink, 'stroke-width': w }));
    else if (p.type === 'ר') G.append(el('rect', { x: -r * 0.8, y: -r * 1.4, width: r * 1.6, height: r * 1.4, fill: c, stroke: ink, 'stroke-width': w }), el('path', { d: [0.35, 0.7, 1.05].map(k => `M${-r * 0.55} ${-r * k} h${r * 1.1}`).join(''), stroke: '#fff', 'stroke-width': w }));
    else { g.append(el('rect', { x: -r * 1.55, y: -r * 0.85, width: r * 3.1, height: r * 1.7, rx: r * 0.35, fill: c, stroke: ink, 'stroke-width': w }), t(this.word(p), 1.02, '#fff')); }
    if (!g.contains(G) && G.childNodes.length) g.append(G); g.prepend(el('circle', { r: r * 2, fill: 'transparent' })); g.addEventListener('click', (e) => { e.stopPropagation(); this.pick(p); }); return g;
  }
  draw() {
    const { app, K, P } = this, fl = this.floor, M = app.minimap, plan = M.plans.find(q => q.id === (fl === 'site' ? 'ground' : fl)), loc = this.loc, path = (r) => 'M' + r.map(q => loc(q).map(v => v.toFixed(3)).join(' ')).join('L') + 'Z', D = app.data, bg = el('g'), wires = el('g'), signs = el('g'), names = el('g');
    if (fl === 'site') bg.append(el('path', { d: path(D.plot.ring), fill: '#f3f7ee', stroke: '#8fa27c', 'stroke-width': 0.06 }));
    for (const s of plan.slabs) bg.append(el('path', { d: path(s.ring) + s.holes.map(path).join(''), fill: '#ffffff', 'fill-rule': 'evenodd', stroke: '#cdd5de', 'stroke-width': 0.02 }));
    for (const b of plan.blocks) { const [A, B] = b.axisITM.map(loc), L = Math.hypot(B[0] - A[0], B[1] - A[1]); if (!L) continue; const at = (t) => [A[0] + (B[0] - A[0]) * t / L, A[1] + (B[1] - A[1]) * t / L], cut = (b.openings || []).map(o => [Math.max(0, o.s0), Math.min(L, o.s1), o]).sort((p, q) => p[0] - q[0]); let s0 = 0; const run = (a, c, col, w) => { if (c - a > 0.005) bg.append(el('path', { d: `M${at(a)}L${at(c)}`, stroke: col, 'stroke-width': w })); }; for (const [a, c, o] of cut) { run(s0, a, '#9aa4b0', b.thickness_m); if (o.z0 > b.bottomRel + 0.15 || o.kind !== 'door') run(a, c, '#a9d4f0', b.thickness_m * 0.45); s0 = Math.max(s0, c); } run(s0, L, '#9aa4b0', b.thickness_m); }
    for (const w of [...plan.walls, ...plan.cols]) bg.append(el('path', { d: path(w.ring) + (w.holes || []).map(path).join(''), fill: '#4b5663', 'fill-rule': 'evenodd' }));
    this.drawArch(bg, fl, path);
    const lines = this.mode === 'lines', X = lines && this.L.cur, mine = X && new Set(X.l?.points || []);
    const Z = P.zones.filter(z => z.floor === fl), pts = P.points.filter(p => p.floor === fl && p.role !== 'coveFeed'), S = this.place(pts.filter(p => lines || !this.off.has(kindOf(p)))), by = new Map(S.map(s => [s.p.id, s])), on = !lines && this.on && P.points.find(p => p.id === this.on), rel = on && new Set([on.id, ...(this.lamps(on).length ? this.lamps(on) : P.points.filter(q => q.zone === on.zone && this.lamps(q).includes(on))).map(q => q.id)]);
    if (lines) this.L.draw(el, wires);
    else if (!this.off.has('light')) {
      for (const z of Z) if (z.cove) for (const l of z.cove.lines) wires.append(el('path', { d: 'M' + l.map(q => loc(q).join(' ')).join('L'), class: 'ep-cove' + (on && !(on.zone === z.id && this.lamps(on).length) ? ' dim' : ''), 'stroke-width': K.cove_m }));
      for (const s of S) { const L = this.lamps(s.p).map(q => by.get(q.id)).filter(Boolean); for (const t of L) { const dx = t.x - s.x, dy = t.y - s.y, d = Math.hypot(dx, dy), b = d * K.bend; wires.append(el('path', { d: `M${s.x} ${s.y}Q${(s.x + t.x) / 2 - dy / d * b} ${(s.y + t.y) / 2 + dx / d * b} ${t.x} ${t.y}`, class: 'ep-wire' + (on ? (rel.has(s.p.id) && rel.has(t.p.id) ? ' on' : ' dim') : ''), 'stroke-width': K.wire_m })); } }
    }
    for (const s of S) { const g = this.sign(s); if (on) g.classList.add(rel.has(s.p.id) ? 'on' : 'dim'); if (X) g.classList.add(mine.has(s.p.id) ? 'on' : 'dim'); signs.append(g); }
    if (fl !== 'site') for (const z of Z) { if (!z.polyITM) continue; const q = z.polyITM.map(loc), a = q.reduce((o, v) => [Math.min(o[0], v[0]), Math.max(o[1], v[0]), Math.min(o[2], v[1]), Math.max(o[3], v[1])], [9e9, -9e9, 9e9, -9e9]); const nm = z.name.replace(/\s*\(.*/, '').split(/[–/]/)[0].trim(), cx = (a[0] + a[1]) / 2, w = a[1] - a[0]; let cy = (a[2] + a[3]) / 2, best = -1; for (let i = 1; i < 12; i++) { const y = a[2] + (a[3] - a[2]) * i / 12, m = Math.min(9, ...S.map(s => Math.hypot((s.x - cx) * 0.6, s.y - y)), y - a[2], a[3] - y); if (m > best) { best = m; cy = y; } } const fs = Math.min(K.name_m, w / Math.max(4, nm.length) * 1.7); names.append(el('text', { x: cx, y: cy, 'font-size': fs, class: 'ep-room' }, nm)); if (!this.off.has('size')) { let A = 0; q.forEach((v, i) => { const u = q[(i + 1) % q.length]; A += v[0] * u[1] - u[0] * v[1]; }); names.append(el('text', { x: cx, y: cy + fs, 'font-size': fs * 0.72, class: 'ep-room' }, `${(Math.abs(A) / 2).toFixed(1)} מ"ר`)); } }
    if (!lines && !this.off.has('size')) this.drawSizes(names, fl);
    this.svg.replaceChildren(bg, names, wires, signs);
    if (!this.view || this.view.fl !== fl) { const wb = plan.walls.length || fl === 'roof' ? this.wallBox(plan, S, fl) : null, b = wb || this.svg.getBBox(), m = K.margin_m; this.view = { fl, x: b.x - m, y: b.y - m, w: b.width + 2 * m, h: b.height + 2 * m }; } this.fit();
    this.box.classList.toggle('lines', lines); this.box.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === this.mode));
    const T = on ? this.tell(on) : ['לחיצה על מפסק מראה מה הוא מדליק', 'לחיצה על מנורה מראה מאיפה מדליקים אותה. גלגלת או שתי אצבעות: הגדלה'];
    this.note.replaceChildren(...(lines ? this.L.card() : [this.h('b', {}, T[0]), this.h('small', {}, T[1])]));
    this.box.querySelectorAll('[data-fl]').forEach(b => b.classList.toggle('on', b.dataset.fl === fl)); this.box.querySelectorAll('[data-kind]').forEach(b => b.classList.toggle('on', !this.off.has(b.dataset.kind)));
  }
  // the architect's own lines: doors with their swing, stairs, sanitary ware and furniture. The first floor sheet shows the furniture of the living room through the void: only what stands in a room of the floor itself
  drawArch(bg, fl, path) {
    const B = this.arch; if (!B) { this.ask ||= fetch(this.app.data.manifest.editorFiles.planBackground).then(r => r.ok ? r.json() : null).then(j => { this.arch = j?.floors; if (this.box && j) this.draw(); }).catch(() => {}); return; }
    const F = B[fl === 'site' ? 'ground' : fl]; if (!F) return; const R = fl === 'first' && this.P.zones.filter(z => z.floor === fl && z.polyITM).map(z => { const q = z.polyITM.map(this.loc), X = q.map(v => v[0]), Y = q.map(v => v[1]); return [Math.min(...X), Math.max(...X), Math.min(...Y), Math.max(...Y)]; }), here = (l) => !R || l.every(p => { const [x, y] = this.loc(p); return R.some(r => x > r[0] - 0.05 && x < r[1] + 0.05 && y > r[2] - 0.05 && y < r[3] + 0.05); }), line = (r) => 'M' + r.map(q => this.loc(q).map(v => v.toFixed(3)).join(' ')).join('L');
    const put = (g, cls) => { const d = F.groups[g].filter(l => g !== 'fixtures' || here(l)).map(line).join(''); if (d) bg.append(el('path', { d, class: 'ep-arch ' + cls, 'stroke-width': this.K.arch_m })); };
    put('details', 'thin'); put('openings', ''); if (!this.off.has('furn')) put('fixtures', 'furn');
  }
  // the width of every door and window, as written in the architect's families (data/architecture/openings.json), and the clear house outside to outside
  drawSizes(to, fl) {
    for (const o of this.app.data.openings.openings) { if (o.floor !== fl) continue; const [x, y] = this.loc(o.centerITM), [x1, y1] = this.loc([o.centerITM[0] + o.axisITM[0], o.centerITM[1] + o.axisITM[1]]), up = Math.abs(y1 - y) > Math.abs(x1 - x), w = o.id === 'G21' ? 0.8 : o.width_m; to.append(el('text', { transform: `translate(${x} ${y})${up ? ' rotate(-90)' : ''}`, y: 0, 'font-size': this.K.size_m, class: 'ep-size' }, `${Math.round(w * 100)}`)); }
  }
  // the house itself fills the page, not the paving around it
  wallBox(plan, S, fl) { const q = [...(fl === 'site' ? this.app.data.plot.ring : [...plan.walls, ...plan.cols].flatMap(w => w.ring)).map(this.loc), ...S.map(s => [s.x, s.y])], X = q.map(v => v[0]), Y = q.map(v => v[1]), x = Math.min(...X), y = Math.min(...Y); return { x, y, width: Math.max(...X) - x, height: Math.max(...Y) - y }; }
  fit() { const v = this.view; this.svg.setAttribute('viewBox', `${v.x} ${v.y} ${v.w} ${v.h}`); }
  // a point in the line view opens the line that feeds it
  pick(p) { if (this.mode === 'lines') { if (p && this.L.byPoint.has(p.id)) { this.L.at = this.L.byPoint.get(p.id); this.draw(); } return; } this.on = p && this.on !== p.id ? p.id : null; this.draw(); }
  zoom(k, cx, cy) { const v = this.view, r = this.svg.getBoundingClientRect(), s = Math.max(v.w / r.width, v.h / r.height), X = v.x + v.w / 2 + (cx - r.left - r.width / 2) * s, Y = v.y + v.h / 2 + (cy - r.top - r.height / 2) * s; if (v.w * k < 2 || v.w * k > 80) return; v.x = X - (X - v.x) * k; v.y = Y - (Y - v.y) * k; v.w *= k; v.h *= k; this.fit(); }
  openLine(id) { this.mode = 'lines'; this.on = null; if (!this.box) this.open(); if (id) this.L.goId(id); else this.draw(); }
  open(floor) {
    if (floor) this.floor = floor; if (this.box) { this.draw(); return; } const { h } = this, close = () => { this.box.remove(); this.box = null; this.on = null; removeEventListener('keydown', key); }, key = (e) => { if (e.key === 'Escape') close(); else if (this.mode === 'lines' && /^Arrow(Left|Right)$/.test(e.key) && !/INPUT|SELECT/.test(e.target.tagName)) this.L.go(this.L.at + (e.key === 'ArrowLeft' ? 1 : -1)); }; addEventListener('keydown', key); this.close = close;
    this.svg = el('svg', { class: 'ep-svg', preserveAspectRatio: 'xMidYMid meet' }); this.note = h('div', { class: 'ep-note' });
    const mini = (k) => { const type = { light: 'מ', socket: 'ש', power: 'כ', shutter: 'ר', comm: 'נ' }[k]; return h('i', { style: `background:${this.C[type]}` }); };
    this.box = h('div', { class: 'ep', dir: 'rtl' }, h('div', { class: 'ep-head' }, h('b', {}, 'תוכנית הבית'), h('span', { class: 'ep-mode' }, [['points', 'מה מדליק מה'], ['lines', 'קו אחר קו']].map(([m, t]) => h('button', { 'data-mode': m, onclick: () => { this.mode = m; this.on = null; this.draw(); } }, t))), h('span', { class: 'ep-tabs' }, this.tabs.map(([f, t]) => h('button', { 'data-fl': f, onclick: () => { this.floor = f; this.on = null; this.draw(); } }, t))), h('button', { class: 'ep-x', title: 'סגירה', onclick: close }, '✕')),
      h('div', { class: 'ep-body' }, this.svg), h('div', { class: 'ep-foot' }, this.note, h('div', { class: 'ep-kinds' }, KINDS.map(([k, t]) => h('button', { 'data-kind': k, onclick: () => { this.off.has(k) ? this.off.delete(k) : this.off.add(k); this.draw(); } }, mini(k), t)), [['furn', 'ריהוט'], ['size', 'מידות']].map(([k, t]) => h('button', { 'data-kind': k, onclick: () => { this.off.has(k) ? this.off.delete(k) : this.off.add(k); this.draw(); } }, t))), h('small', { class: 'muted' }, 'קירות, דלתות וריהוט: תוכנית האדריכל. חשמל: הצעה, אין תוכנית מאושרת. קו מקווקו: מהמפסק למנורות שלו. מידות בס"מ.')));
    document.body.append(this.box); this.view = null; this.draw();
    const T = new Map(), g = this.svg; let far = 0, drag = false; g.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(e.deltaY > 0 ? 1.15 : 1 / 1.15, e.clientX, e.clientY); }, { passive: false });
    g.addEventListener('pointerdown', (e) => { T.set(e.pointerId, [e.clientX, e.clientY]); drag = false; far = 0; });
    const up = (e) => { T.delete(e.pointerId); far = 0; }; addEventListener('pointerup', up); addEventListener('pointercancel', up);
    g.addEventListener('pointermove', (e) => { const q = T.get(e.pointerId); if (!q) return; const d = [e.clientX - q[0], e.clientY - q[1]]; if (T.size === 1) { if (!drag && Math.hypot(...d) < 5) return; drag = true; const r = g.getBoundingClientRect(), v = this.view, s = Math.max(v.w / r.width, v.h / r.height); v.x -= d[0] * s; v.y -= d[1] * s; this.fit(); } T.set(e.pointerId, [e.clientX, e.clientY]); if (T.size === 2) { drag = true; const [a, b] = [...T.values()], n = Math.hypot(a[0] - b[0], a[1] - b[1]); if (far) this.zoom(far / n, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); far = n; } });
    g.addEventListener('click', (e) => { if (drag) { e.stopPropagation(); drag = false; } }, true); g.addEventListener('click', () => this.pick(null));
  }
}
