import { cabinet } from './cabinet.js';

// "שליטה": everything that works in the house, in one place. Logic: js/tools/control.js. The breakers: the same cabinet as in js/ui/cabinet.js, here the lever cuts the power.
const FL = [['ground', 'קומת קרקע'], ['first', "קומה א'"], ['unit', 'יחידות הדיור'], ['roof', 'גג']], mem = { tab: 'shutters' };

export function controlPanel(app, h) {
  const C = app.tools.control, ui = app.ui; if (!C?.rooms) return h('p', {}, 'אין נתוני חשמל'); const root = h('div', { class: 'ctl' }), marks = [];
  const pick = (id) => { mem.tab = id; ui.refreshPanel('operate'); };
  const b = (text, fn, o = {}) => h('button', { class: o.cls || 'small', title: o.title || text, 'data-act': o.act, disabled: !!o.off, onclick: fn }, text);
  const floors = (rows) => FL.map(([f, t]) => { const r = rows(f); return r.length ? h('div', { class: 'ctl-fl' }, h('h4', {}, t), r) : ''; });
  root.append(h('div', { class: 'seg ctl-tabs' }, [['shutters', 'תריסים'], ['lights', 'תאורה'], ['doors', 'דלתות'], ['power', 'לוח חשמל']].map(([id, t]) => h('button', { class: mem.tab === id ? 'on' : '', 'data-ctl': id, onclick: () => pick(id) }, t))));

  if (mem.tab === 'shutters') {
    root.append(h('div', { class: 'btns' }, b('סגור הכול', () => C.all(0), { cls: 'primary', act: 'closeAll' }), b('פתח הכול', () => C.all(1), { cls: '', act: 'openAll' }), b('עצור', () => C.shutters.forEach(o => C.halt(o)), { cls: '', act: 'stopAll' })));
    root.append(...floors(f => C.rooms.filter(r => r.z.floor === f).flatMap(r => r.shutters.map(s => {
      const W = s.windows, live = W.filter(w => w.drives.length), none = W.filter(w => !w.drives.length), st = h('small', { class: 'muted' }), bar = h('i', {}), go = (to) => { if (C.run(s, to) && to !== null && live[0]) C.lookWindow(live[0].id); };
      if (live.length) marks.push(() => { const q = C.stateOf(s), p = Math.round(q.t * 100); st.textContent = (q.moving ? 'זז, ' : '') + (p === 0 ? 'סגור' : p === 100 ? 'פתוח' : `פתוח ${p}%`); bar.style.height = `${100 - p}%`; });
      return h('div', { class: 'ctl-row' + (live.length ? '' : ' none'), 'data-sw': s.id }, h('span', { class: 'ctl-win' }, bar), h('button', { class: 'ctl-name', title: 'להראות בבית', onclick: () => C.lookWindow((live[0] || W[0]).id) }, h('b', {}, `${r.name}, ${(live[0] || W[0]).id}`), live.length ? st : h('small', { class: 'muted' }, 'אין תריס, רק ארגז והכנת חשמל'), live.length && none.length ? h('small', { class: 'muted' }, `חלון עליון ${none.map(w => w.id).join(', ')}: אין תריס, רק הכנה`) : ''),
        live.length ? h('span', { class: 'ctl-btn' }, b('▲', () => go(1), { title: 'פתיחה', act: 'up' }), b('■', () => go(null), { title: 'עצירה', act: 'stop' }), b('▼', () => go(0), { title: 'סגירה', act: 'down' })) : '');
    }))));
    root.append(h('small', { class: 'muted' }, 'גם במודל: לחיצה על המתג שבקיר מפעילה את התריס. לחיצה נוספת עוצרת.'));
  }
  if (mem.tab === 'lights') {
    root.append(h('div', { class: 'btns' }, b('הכול חלש', () => C.lights('w'), { cls: '', act: 'allWeak' }), b('הכול אור יום', () => C.lights('d'), { cls: 'primary', act: 'allOn' }), b('כבה הכול', () => C.lights(''), { cls: '', act: 'allOff' })));
    root.append(...floors(f => C.rooms.filter(r => r.z.floor === f && r.lamps.length).map(r => { const pw = C.hasPower(r), on = (k) => pw && C.isLit(r, k), go = (k) => () => { if (C.flip(r, k)) C.lookRoom(r); };
      return h('div', { class: 'ctl-row' + (on('d') ? ' lit day' : on('w') ? ' lit' : ''), 'data-room': r.z.id }, h('span', { class: 'ctl-bulb' }), h('button', { class: 'ctl-name', title: 'להראות בבית', onclick: () => C.lookRoom(r) }, h('b', {}, r.name), h('small', { class: 'muted' }, pw ? `מאז ${r.lines.join(', ')}` : `אין חשמל, מאז ${r.lines.join(', ')} מורד`)),
        h('span', { class: 'ctl-btn lamps' }, r.double ? b('חלשה', go('w'), { cls: on('w') ? 'on' : '', act: 'weak' }) : '', b(r.double ? 'אור יום' : 'תאורה', go('d'), { cls: on('d') ? 'on' : '', act: 'day' }))); })));
    root.append(h('small', { class: 'muted' }, 'גם במודל: לחיצה על המפסק שבקיר מדליקה את החדר שלו. מאז אחד מזין את החדר, והמפסק הכפול מפצל לחלשה ולאור יום.'));
  }
  if (mem.tab === 'doors') {
    const items = [], it = (id) => app.registry.items.find(i => i.meta.id === id), look = (o) => app.tools.search.show(o);
    for (const [id, t] of [['G09-leaves', 'חלון הממ"ד'], ['G21-leaf', 'דלת הממ"ד']]) { const o = it(id); if (o) items.push([id, t, () => o.meta.toggleState() ? 'פתוח' : 'סגור', () => o.meta.onClick(), () => look(o)]); }
    const H = app.modules.finishes?.hatches || app.modules.finishes?.F?.hatches; if (H) for (const id of Object.keys(H.lids)) items.push([id, `מכסה חדר המכונות ${id}`, () => H.lids[id].t > 0.5 ? 'פתוח' : 'סגור', () => H.toggle(id), null]);
    const p = it('MC'); if (p) items.push(['MC', 'ארון החשמל בפילר', () => 'פותח וסוגר', () => p.meta.onClick(), () => look(p)]);
    root.append(...items.map(([id, t, st, fn, go]) => { const s = h('small', { class: 'muted' }); marks.push(() => { s.textContent = st(); }); return h('div', { class: 'ctl-row', 'data-door': id }, h(go ? 'button' : 'span', { class: 'ctl-name', ...(go ? { onclick: go } : {}) }, h('b', {}, t), s), b('פתח / סגור', () => { fn(); app.viewer.invalidate(); }, { act: 'door' })); }), h('small', { class: 'muted' }, 'אלה נפתחים ביד, בלי מנוע. כאן רק רואים איך הם נפתחים.'));
  }
  if (mem.tab === 'power') root.append(cabinet(app, h, true));
  root.append(h('div', { class: 'btns' }, b('סיום, חזרה לבית הרגיל', () => { C.done(); ui.refreshPanel('operate'); }, { act: 'done' })));
  // positions change while a motor runs, without a change of the state
  const tick = () => { marks.forEach(f => f()); if (marks.length) setTimeout(() => root.isConnected && tick(), 200); }; tick();
  return root;
}
