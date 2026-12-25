import { electricView, floorOf } from './electricBoard.js';
import { WAY, roomName, roomInside } from '../../src/electrical/circuits.js';
export { roomInside };

// The electric cabinet inside the display tab (Avihai 24.12.2026: "איפה שאני מכבה ומדליק את השכבות, שם אתה פותח לי כמו ארון חשמל … כתוב גם כל מאז לאן הוא הולך").
// A lever here shows / hides the line in the model: state.elShow (src/electrical/circuits.js). Power on / off is the live board (js/ui/panelView.js).
// Data: data/electrical/circuits.json, rooms: data/electrical/points.json zones.
const FL = { ground: 'קרקע', first: "קומה א'", unit: 'יחידות דיור', roof: 'גג', site: 'חוץ' }, SEG = { here: 'איפה שאני', all: 'כל הבית', ground: 'קומת קרקע', first: "קומה א'", unit: 'יחידות הדיור', site: 'חוץ' };
const iso = (t) => `\u2066${t}\u2069`, esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const byUse = (boards) => [...boards].sort((a, b) => (a.id === 'PIL') - (b.id === 'PIL'));   // the house first, the street cabinet last
const many = (n, one, more) => n === 1 ? one : `${n} ${more}`;
const mem = { board: 'MDB', sel: null, open: false };
export const countOf = (ps) => {
  const n = (f) => ps.filter(f).length, a = n(p => p.layer === 'lighting'), b = n(p => p.role === 'switch'), c = n(p => p.layer === 'sockets'), d = ps.length - a - b - c;
  return [a && many(a, 'גוף תאורה אחד', 'גופי תאורה'), b && many(b, 'מתג אחד', 'מתגים'), c && many(c, 'שקע אחד', 'שקעים'), d && many(d, 'נקודה אחת', 'נקודות')].filter(Boolean).join(' · ');
};

export const showLayers = (app) => ({ layers: { ...app.store.get().layers, ...Object.fromEntries(['elLines', 'elSupply', 'elShutters', 'lighting', 'sockets', 'elPower', 'switches', 'comm'].map(l => [l, true])) } });
// where a breaker goes: the rooms, the floor, and a small plan with them coloured
export function whereOf(app, id) {
  const X = app.modules.electrical.circuits, D = app.data.electricalPoints, by = new Map(); for (const p of X.pointsOf(id)) { if (!by.has(p.zone)) by.set(p.zone, []); by.get(p.zone).push(p); }
  const to = X.dev[id]?.toBoard, rooms = [...by].map(([z, ps]) => ({ z: D.zones.find(q => q.id === z), ps })).filter(r => r.z);
  if (!rooms.length && to?.startsWith('DB-U')) for (const z of D.zones.filter(z => z.panel === to)) rooms.push({ z, ps: [] });
  return { rooms, floors: [...new Set(rooms.map(r => r.z.floor))], toBoard: to ? X.C.boards.find(b => b.id === to) : null };
}
export function whereBox(app, h, id, color) {
  const X = app.modules.electrical.circuits, D = app.data.electricalPoints, F = D.frame, W = whereOf(app, id); if (!W.rooms.length) return W.toBoard ? h('div', { class: 'elwhere' }, h('div', {}, h('b', {}, `הולך אל ${W.toBoard.name}`))) : null;
  const loc = ([e, n]) => { const a = e - F.origin[0], b = n - F.origin[1]; return [a * F.v[0] + b * F.v[1], -(a * F.u[0] + b * F.u[1])]; }, on = new Set(W.rooms.map(r => r.z.id));
  const plan = (fl) => {
    const Z = D.zones.filter(z => z.floor === fl && z.polyITM).map(z => ({ z, q: z.polyITM.map(loc) })); if (!Z.length) return ''; const all = Z.flatMap(z => z.q), x = all.map(p => p[0]), y = all.map(p => p[1]), m = 0.3, x0 = Math.min(...x) - m, y0 = Math.min(...y) - m, w = Math.max(...x) - x0 + m, t = Math.max(...y) - y0 + m;
    const pts = X.pointsOf(id).filter(p => p.floor === fl).map(p => { const [a, b] = loc(p.ITM); return `<circle cx="${a}" cy="${b}" r=".17" fill="${p.role === 'switch' ? '#fff' : p.layer === 'lighting' ? '#ffe45c' : '#fff'}" stroke="#1c2430" stroke-width=".07"/>`; }).join('');
    const d = h('figure', {}); d.innerHTML = `<svg viewBox="${x0} ${y0} ${w} ${t}" role="img" aria-label="${esc(SEG[fl] || FL[fl])}">${Z.map(({ z, q }) => `<polygon points="${q.map(p => p.join()).join(' ')}" fill="${on.has(z.id) ? color : '#eef1f3'}" fill-opacity="${on.has(z.id) ? .75 : 1}" stroke="#7c868d" stroke-width=".07"><title>${esc(roomName(z))}</title></polygon>`).join('')}${pts}</svg><figcaption>${esc(SEG[fl] || FL[fl])}</figcaption>`; return d;
  };
  return h('div', { class: 'elwhere' }, h('div', {}, h('b', {}, 'הולך אל'), h('ul', {}, W.rooms.map(r => h('li', {}, `${roomName(r.z)}, ${FL[r.z.floor]}`, r.ps.length ? h('small', { class: 'muted' }, countOf(r.ps)) : ''))), W.rooms.length > 1 && !W.toBoard ? h('small', { class: 'muted' }, `${W.rooms.length} אזורים על אותו מאז`) : ''), h('div', { class: 'elplans' }, W.floors.map(plan)));
}

// power: the cabinet of "שליטה" – a lever cuts the power of its line (live.js) instead of hiding it
export function cabinet(app, h, power = false) {
  const X = app.modules.electrical?.circuits; if (!X) return null; const C = X.C, S = app.store, A = power ? app.modules.electrical.boards.live : null, view = electricView(app), el = h('div', { class: 'elshow' });
  const ALL = X.KINDS.flatMap(k => k.ids), kindOf = Object.fromEntries(X.KINDS.flatMap(k => k.ids.map(i => [i, k]))), byId = Object.fromEntries(C.lines.map(l => [l.id, l]));
  // the panel is rebuilt when the display changes: the cabinet stays at the same place under the finger, and a chosen breaker is seen with its card
  // what is chosen is marked where he stands: no camera, no floor and no building stage changes (Avihai 24.12.2026: "לראות במקום שהייתי בו איפה השקעים").
  // Only "מבט מלמעלה" opens the house from above
  const here = (patch) => S.set({ elKeep: true, ...showLayers(app), ...patch }, { label: 'elShow' });
  const inside = () => roomInside(app)?.floor || null;   // null from outside
  const above = () => { const s = S.get(), i = s.elCircuit, l = byId[i], f0 = s.elShowFl || 'all', fl = f0 === 'here' ? inside() || 'all' : f0, on = (s.elShow || []).filter(x => X.onFloor(x, fl)), show = s.elShow && { ids: s.elShow, fl }; if (i) view(l ? floorOf(l) : i.startsWith('QU') ? 'unit' : 'ground', i, true, X.box([i]), show); else view(fl === 'site' ? 'all' : fl, null, true, on.length ? X.box(on) : null, show); draw(); };
  const steady = (sel) => {
    const c = app.ui.body, top = el.getBoundingClientRect().top; if (!el.isConnected) return;
    requestAnimationFrame(() => requestAnimationFrame(() => { const n = c.querySelector('.elshow'), g = n && sel && n.querySelector('.cb.sel'); if (n) c.scrollTop += g ? g.getBoundingClientRect().top - c.getBoundingClientRect().top - 8 : n.getBoundingClientRect().top - top; }));
  };
  // a tap on a breaker: its rooms, its place in the board and its whole line are marked in the house. A second tap lets go
  const choose = (i) => {
    const s = S.get(); mem.sel = mem.sel === i ? null : i;
    if (!mem.sel) { if (s.elShow) go(s.elShow, s.elShowFl || 'all'); else end(); return; }
    if (power) { S.set({ elCircuit: X.wayOf(i).length ? i : null, elKeep: true }, { record: false }); steady(true); draw(); return; }   // the camera stays
    steady(true); if (kindOf[i]) here({ elCircuit: i }); draw();
  };
  const end = () => { mem.sel = null; S.set({ elShow: null, elCircuit: null, elKeep: null }, { label: 'elShow' }); draw(); };
  const go = (ids, fl) => { mem.sel = null; steady(); if (!S.get().elShow && fl === 'all') fl = 'here'; here({ elCircuit: null, elShow: ids, elShowFl: fl }); draw(); };
  const cut = (id) => { const was = A.isOff(id), fell = A.toggle(id); app.ui.toast(fell.length ? `קפץ מעומס: ${fell.map(f => f.id).join(', ')}` : `${id} ${was ? 'הורם' : 'הורד'}`); draw(); };
  const lever = (id, name) => { const f = A.isOff(id); return h('button', { class: 'cb-main' + (f ? '' : ' up'), 'data-lev': id, 'aria-pressed': String(!f), onclick: () => cut(id) }, h('i', {}, h('span', {})), h('b', {}, name), h('small', {}, f === 'trip' ? 'קפץ' : f ? 'מורד' : A.now().live.has(id) ? 'מורם' : 'אין הזנה')); };
  // in the display tab: the kinds first, then the live board, and breaker by breaker only for who wants it
  const fold = (box) => power ? [box] : [h('button', { class: 'primary elopen', onclick: () => app.ui.panelView.open('MDB') }, 'פתח את לוח החשמל'), h('details', { class: 'cc-more', open: mem.open || !!mem.sel, ontoggle: (e) => { mem.open = e.target.open; } }, h('summary', {}, 'סינון לפי מאז'), box)];
  const draw = () => {
    const s = S.get(), ids = s.elShow || ALL, fl = s.elShow ? s.elShowFl || 'all' : 'all', any = !!s.elShow, B = C.boards.find(b => b.id === mem.board), flip = (i) => go(ids.includes(i) ? ids.filter(x => x !== i) : [...ids, i], fl);
    const full = (k) => any && k.ids.some(i => ids.includes(i)), pickKind = (k) => go(full(k) ? ids.filter(i => !k.ids.includes(i)) : [...(any ? ids : []), ...k.ids], fl);
    const brk = (d) => {
      const wired = !!kindOf[d.id], on = wired || (power && A.N.has(d.id) && !d.reserve), up = power ? on && !A.isOff(d.id) : wired && ids.includes(d.id), dead = power && up && !A.now().live.has(d.id), W = whereOf(app, d.id), rooms = W.rooms.map(r => roomName(r.z)), named = d.name.includes(':') || W.toBoard;
      return h('div', { class: 'cb' + (up ? ' up' : '') + (on ? '' : ' res') + (dead ? ' dead' : '') + (mem.sel === d.id ? ' sel' : ''), style: `--c:${kindOf[d.id]?.color || C.classes[d.cls]?.color || '#999'}`, 'data-cb': d.id },
        h('button', { class: 'cb-lev', disabled: !on, 'aria-pressed': String(up), title: !on ? 'מקום שמור' : power ? (up ? 'להוריד את המאז' : 'להרים את המאז') : up ? 'להסתיר את הקו במודל' : 'להציג את הקו במודל', onclick: () => power ? cut(d.id) : flip(d.id) }, h('small', {}, d.text ? iso(d.text.replace(/^(\d×)?(\d+)A ([A-Z])$/, '$1$3$2')) : ''), h('i', {}, h('span', {})), h('b', {}, d.id)),
        h('button', { class: 'cb-name', onclick: () => choose(d.id) }, h('span', {}, d.name), h('small', {}, [named ? '' : rooms.join(', '), wired ? W.floors.map(f => FL[f]).join(', ') : 'שמור'].filter(Boolean).join(' · '))));
    };
    const card = () => {
      const i = mem.sel, d = X.dev[i] || byId[i], l = byId[i]; if (!d) return ''; const R = X.C.boards.flatMap(b => b.groups.map(g => ({ b, g }))).find(({ g }) => g.circuits.some(c => c.id === i)), ps = X.pointsOf(i), sw = ps.filter(p => p.role === 'switch').length;
      return h('div', { class: 'cb-card', style: `--c:${kindOf[i]?.color || '#999'}` }, h('b', {}, `${i}: ${d.name}`), whereBox(app, h, i, kindOf[i]?.color || '#999') || (d.reserve ? h('p', { class: 'muted' }, `מקום שמור. ${d.reserve}`) : ''),
        h('table', { class: 'kv' }, ...(R ? [h('tr', {}, h('td', {}, 'מה מדליק אותו'), h('td', {}, `${R.b.name}${R.g.poles ? `, ${R.g.name}` : ''}, מאז ${i}`))] : []), ...(l ? [h('tr', {}, h('td', {}, 'איפה עובר'), h('td', {}, [...new Set(l.segs.map(x => x.kind))].map(k => `${WAY[k]} (${l.by[k].toFixed(1)} מ')`).join(' ← ')))] : []), ...(sw && l?.cls === 'light' ? [h('tr', {}, h('td', {}, 'בחדר'), h('td', {}, many(sw, 'מתג אחד', 'מתגים') + '. כל מתג מדליק את החדר שלו'))] : [])),
        h('div', { class: 'btns' }, X.dev[i] && R ? h('button', { class: 'small', onclick: () => app.ui.panelView.open(R.b.id, i) }, 'בלוח החי') : '', R?.b.id !== 'PIL' ? h('button', { class: 'small', onclick: () => app.ui.openLine(i) }, 'הקו בתוכנית') : ''),
        ps.length ? h('details', {}, h('summary', {}, 'כל הנקודות'), h('ul', {}, ps.map(p => h('li', {}, h('a', { href: '#', onclick: (e) => { e.preventDefault(); if (any && !ids.includes(i)) go([...ids, i], fl); const it = app.registry.items.find(x => x.meta.id === p.id); if (it) app.tools.search.show(it); } }, `${roomName(app.data.electricalPoints.zones.find(z => z.id === p.zone))}: ${p.label}`), p.heightAboveFloor ? h('small', { class: 'muted' }, `${iso(Math.round(p.heightAboveFloor * 100))} ס"מ מהריצוף`) : '')))) : '');
    };
    const grp = (name, list, g) => h('div', { class: 'cb-grp' }, power && g?.poles ? lever(g.id, name) : h('div', { class: 'cb-tag' }, name), h('div', { class: 'cb-rail' }, list.flatMap(d => d.id === mem.sel ? [brk(d), card()] : [brk(d)])));
    const comm = C.lines.filter(l => l.cls === 'comm' && l.panel === B.id);
    const main = power ? B.head.filter(x => ['main'].includes(A.N.get(x.id)?.kind)).map(x => lever(x.id, x.name)) : [];
    el.replaceChildren(...(power ? [] : [
      h('div', { class: 'elkinds' }, X.KINDS.map(k => h('button', { class: full(k) ? 'on' : '', style: `--c:${k.color}`, 'data-kind': k.id, onclick: () => pickKind(k) }, k.label))),
      h('div', { class: 'btns' }, Object.entries(SEG).map(([f, t]) => h('button', { class: 'small' + (any && fl === f ? ' on' : ''), 'data-fl': f, onclick: () => go(ids, f) }, t))),
      h('small', { class: 'muted' }, any ? 'בתוך חדר רואים רק את הכבלים שבקירות וברצפה שלו. לראות דרך קירות: מתג "שקיפות".' : 'בוחרים סוג ורואים רק אותו: מהלוח, בצינורות, עד כל נקודה. אפשר כמה סוגים יחד.'), (() => { const n = any && inside() ? X.passing(ids) : 0; return n ? h('button', { class: 'small' + (s.elPass ? ' on' : ''), 'aria-pressed': String(!!s.elPass), 'data-pass': n, onclick: () => { S.set({ elPass: !s.elPass }, { label: 'elShow' }); draw(); } }, s.elPass ? `להסתיר ${many(n, 'קו אחד שרק עובר', 'קווים שרק עוברים')} כאן` : `להוסיף ${many(n, 'קו אחד שרק עובר', 'קווים שרק עוברים')} כאן`) : ''; })()]),
      ...fold(h('div', { class: 'cabinet' }, h('div', { class: 'cb-head' }, byUse(C.boards).map(b => h('button', { class: b.id === B.id ? 'on' : '', 'data-board': b.id, onclick: () => { mem.board = b.id; mem.sel = null; draw(); } }, b.short))),
        h('div', { class: 'cb-all' }, h('span', {}, power ? 'ידית: מורידה או מרימה את החשמל. לחיצה על שם: איפה הוא בבית ובלוח' : 'לחיצה על שם: איפה הוא בבית ובלוח. ידית: להציג או להסתיר'), ...(power ? [h('button', { class: 'small', onclick: () => { A.act({ off: [], trip: [] }); draw(); } }, 'הרם הכול')] : [h('button', { class: 'small', onclick: () => go([...ALL], fl) }, 'הרם הכול'), h('button', { class: 'small', onclick: () => go([], fl) }, 'הורד הכול')]), any || S.get().elCircuit ? h('button', { class: 'small', 'data-above': '1', onclick: above }, 'מבט מלמעלה') : '', any || S.get().elCircuit ? h('button', { class: 'small', onclick: end }, power ? 'הסר סימון' : 'סיום') : ''), ...main,
        ...B.groups.map(g => grp(g.name, g.circuits, g)), comm.length && !power ? grp('תקשורת וצינורות שמורים', comm) : '')),
      h('small', { class: 'muted' }, 'הצעה, אין תוכנית חשמל. הצבעים הם סימון במודל, לא צבע הצינור באתר.'));
  };
  draw(); return el;
}
