import { WAY, roomName } from '../../src/electrical/circuits.js';
import { byUse, countOf } from './cabinet.js';
// "קו אחר קו" in the plan of the house (Avihai 25.12.2026: "שנעבור כל קו בלוח החשמל ונחשוב ביחד על הפריסה שלו"): one line of the board at a time –
// where its conduit passes on every floor, its points, what stands behind it in the board, a point to think about, and his decision.
// Data: data/electrical/circuits.json; points to think about: data/electrical/review.json; decisions: the artifact's db (elReview), outside the viewer in this browser.
const LS = 'house3d.elReview', FL = { ground: 'קומת קרקע', first: "קומה א'", unit: 'יחידות הדיור', site: 'חוץ', roof: 'גג' }, UP = new Set(['slab', 'plenum', 'unitCeil', 'beam', 'crossBeam']);
const iso = (t) => `\u2066${t}\u2069`;

export class LinePlan {
  constructor(plan) {
    const D = plan.app.data, C = this.C = D.electricalCircuits, dev = (b) => (b.groups || []).flatMap(g => g.circuits.map(c => ({ id: c.id, name: c.name, d: c, g, b, l: C.lines.find(l => l.id === c.id) })));
    this.plan = plan; this.h = plan.h; const L = byUse(C.boards).filter(b => b.id !== 'PIL').flatMap(dev), known = new Set(L.map(x => x.id));
    this.list = [...L, ...C.lines.filter(l => !known.has(l.id)).map(l => ({ id: l.id, name: l.name, l, b: C.boards.find(b => b.id === l.panel), g: { name: l.cls === 'comm' ? 'תקשורת' : 'צינורות שמורים' } }))]; this.at = -1; this.done = {};   // -1 = all the lines together
    this.byPoint = new Map(C.lines.flatMap(l => l.points.map(p => [p, this.list.findIndex(x => x.id === l.id)]))); this.pts = new Map(D.electricalPoints.points.map(p => [p.id, p]));
    try { this.done = JSON.parse(localStorage.getItem(LS) || '{}'); } catch {} this.connect();
  }
  async connect() {
    const use = window.claude?.use, db = use ? await use('db').catch(() => null) : null; if (!db) return; this.col = db.collection('elReview');
    this.col.onSnapshot((s) => { this.done = Object.fromEntries(s.docs.map(d => [d.id, d.data()])); if (this.plan.box && this.plan.mode === 'lines' && document.activeElement?.className !== 'lp-text') this.plan.draw(); }, () => { this.col = null; });
  }
  async save(id, patch) {
    const x = this.list.find(q => q.id === id), rec = { state: '', text: '', ...this.done[id], ...patch, name: x.name, at: new Date().toISOString() }; this.done[id] = rec;
    if (this.col) { try { await this.col.doc(id).set(rec); } catch { this.plan.app.ui.toast('השמירה נכשלה'); } } else try { localStorage.setItem(LS, JSON.stringify(this.done)); } catch {}
  }
  get typing() { return document.activeElement?.className === 'lp-text'; }
  get cur() { return this.list[this.at] || null; }
  color(x) { return this.C.classes[x.d?.cls || x.l?.cls]?.color || '#888'; }
  floors(x) { const f = new Set(x.l ? [...x.l.segs.map(s => s.floor), ...x.l.points.map(p => this.pts.get(p)?.floor)] : []); return this.plan.tabs.map(t => t[0]).filter(q => f.has(q)); }
  // to a line: the floor where most of its points are
  go(i) {
    const n = this.list.length; this.at = i < -1 ? n - 1 : i >= n ? -1 : i; const x = this.cur, fs = x && this.floors(x);
    if (fs?.length) { const c = (f) => x.l.points.filter(p => this.pts.get(p)?.floor === f).length; this.plan.floor = [...fs].sort((a, b) => c(b) - c(a))[0]; } this.plan.draw();
  }
  goId(id) { const i = this.list.findIndex(x => x.id === id); if (i >= 0) this.go(i); }
  // a step from the board to the next room is a line on the page; a rise or a fall is a ring
  draw(el, to) {
    const { plan } = this, K = plan.K, fl = plan.floor, x = this.cur, big = fl === 'site' ? K.siteScale : 1, here = (s) => s.floor === fl || (fl === 'site' && s.floor === 'ground'), P = (q) => plan.loc(q).map(v => v.toFixed(3)).join(' ');
    for (const y of x ? [x] : this.list) {
      if (!y.l) continue; const c = this.color(y), flat = { floor: [], up: [] }, rise = new Map();
      for (const s of y.l.segs) { if (!here(s)) continue; let d = '', a = null; for (const q of s.pts) { const b = P(q); if (b !== a) d += (d ? 'L' : 'M') + b; a = b; } if (d.includes('L')) flat[UP.has(s.kind) ? 'up' : 'floor'].push(d); else if (x && ['riser', 'sleeve', 'chase', 'cast', 'roof'].includes(s.kind)) rise.set(a, s.kind); }
      for (const [k, d] of Object.entries(flat)) if (d.length) { if (x) to.append(el('path', { d: d.join(''), class: 'lp-way under', 'stroke-width': K.line_m * big * 2.2 })); to.append(el('path', { d: d.join(''), class: 'lp-way ' + k, stroke: c, 'stroke-width': K.line_m * big * (x ? 1 : 0.4) })); }
      for (const [q, k] of rise) if (k === 'riser' || k === 'sleeve') { const [cx, cy] = q.split(' '); to.append(el('circle', { cx, cy, r: K.line_m * big * 2.4, fill: '#fff', stroke: c, 'stroke-width': K.line_m * big })); }
    }
    // the board itself
    const seen = new Set(); for (const y of x ? [x] : this.list) { const s = y.l?.segs[0]; if (!s || !here(s) || seen.has(y.l.panel)) continue; seen.add(y.l.panel); const [cx, cy] = plan.loc(s.pts[0]), r = K.r_m * big; to.append(el('rect', { x: cx - r * 1.6, y: cy - r * 0.9, width: r * 3.2, height: r * 1.8, rx: r * 0.3, fill: '#17375e' }), el('text', { x: cx, y: cy, 'font-size': r * 1.2, fill: '#fff', class: 'lp-board' }, 'לוח')); }
  }
  card() {
    const { h, plan } = this, x = this.cur, n = this.list.length, D = plan.app.data, T = D.electricalReview?.lines || {}, go = (d) => () => this.go(this.at + d);
    const pick = h('select', { class: 'lp-pick', 'aria-label': 'בחירת קו', onchange: (e) => this.go(+e.target.value) }, h('option', { value: -1 }, 'כל הקווים יחד')); let g = null, og = null;
    this.list.forEach((y, i) => { if (y.g !== g && y.g.name !== og?.label) { og = h('optgroup', { label: `${y.b.id === 'MDB' ? '' : y.b.name + ', '}${y.g.name}` }); pick.append(og); } g = y.g; const s = this.done[y.id]?.state; og.append(h('option', { value: i }, `${s === 'ok' ? '✓ ' : s === 'change' ? '✎ ' : ''}${i + 1}. ${y.name}`)); }); pick.value = this.at;
    const seen = Object.values(this.done).filter(d => d.state).length, nav = h('div', { class: 'lp-nav' }, h('button', { 'data-lp': 'prev', title: 'הקו הקודם', onclick: go(-1) }, '›'), pick, h('button', { 'data-lp': 'next', title: 'הקו הבא', onclick: go(1) }, '‹'));
    if (!x) return [nav, h('small', {}, `${n} קווים. ‹ עובר לקו הבא, ולחיצה על נקודה בתוכנית פותחת את הקו שלה.${seen ? ` החלטת על ${seen}.` : ''}`)];
    const { l, d } = x, ps = l ? l.points.map(p => this.pts.get(p)) : [], by = new Map(); for (const p of ps) by.set(p.zone, [...(by.get(p.zone) || []), p]); const rooms = [...by].map(([z, q]) => `${roomName(D.electricalPoints.zones.find(v => v.id === z))}: ${countOf(q)}`), R = this.done[x.id] || {}, fs = this.floors(x), K = this.C.classes[d?.cls || l?.cls];
    const set = (s) => () => { this.save(x.id, { state: R.state === s ? '' : s }); plan.draw(); }, rest = d && x.g.poles ? x.g.circuits.length - 1 : 0;
    return [nav, h('div', { class: 'lp-info' }, h('b', {}, `קו ${this.at + 1}: ${x.name}`),
      T[x.id] ? h('p', { class: 'lp-think' }, h('b', {}, 'לחשוב: '), T[x.id]) : '',
      ...(rooms.length ? [h('p', {}, h('b', {}, 'משרת: '), rooms.join(' | '))] : []),
      l ? h('p', {}, h('b', {}, 'עובר: '), [...new Set(l.segs.map(s => s.kind))].map(k => WAY[k]).filter(Boolean).join(' ← ')) : h('p', { class: 'lp-none' }, `הקו עוד לא מצויר במודל${d?.reserve ? `: ${d.reserve}` : ''}`),
      h('p', { class: 'muted' }, [d?.amps && `מאז ${iso(d.amps + 'A')}`, rest > 0 && `${x.g.name}, עם עוד ${rest} קווים`, (d?.cable || l?.cable) && `כבל ${iso(d?.cable || l.cable)}`, l && `${l.length_m.toFixed(0)} מ' צינור`, l?.voltDrop_pct != null && `מפל מתח ${l.voltDrop_pct.toFixed(1)}%`].filter(Boolean).join(' · ')),
      fs.length > 1 ? h('p', {}, h('b', {}, 'קומות: '), fs.map(f => h('button', { class: 'lp-fl' + (f === plan.floor ? ' on' : ''), onclick: () => { plan.floor = f; plan.draw(); } }, FL[f]))) : ''),
    h('div', { class: 'lp-do', style: `--c:${K?.color || '#888'}` }, h('button', { 'data-lp': 'ok', class: R.state === 'ok' ? 'on' : '', 'aria-pressed': String(R.state === 'ok'), onclick: set('ok') }, '✓ בסדר'), h('button', { 'data-lp': 'change', class: R.state === 'change' ? 'on ch' : '', 'aria-pressed': String(R.state === 'change'), onclick: set('change') }, '✎ לשנות'),
      h('input', { class: 'lp-text', type: 'text', placeholder: 'מה לשנות? קלוד יקרא', value: R.text || '', onchange: (e) => this.save(x.id, { text: e.target.value.trim(), ...(e.target.value.trim() && !this.done[x.id]?.state ? { state: 'change' } : {}) }) }))];
  }
}
