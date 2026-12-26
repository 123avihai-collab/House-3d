import { cabinet } from './cabinet.js';
import { fmtMin } from '../tools/sun.js';
import { offNow, raiseAll } from './powerBar.js';

// "שליטה": everything that works in the house, in one place. Logic: js/tools/control.js. The breakers: the same cabinet as in js/ui/cabinet.js, here the lever cuts the power.
const FL = [['ground', 'קומת קרקע'], ['first', "קומה א'"], ['unit', 'יחידות הדיור'], ['roof', 'גג'], ['site', 'חוץ']], side = { tab: 'power' };

// o: the panel is in a window of the control centre (js/ui/center.js): { mem: its own tab, refresh, win: true }
export function controlPanel(app, h, o = {}) {
  const { mem = side, refresh = () => app.ui.refreshPanel('operate') } = o;
  const C = app.tools.control, ui = app.ui; if (!C?.rooms) return h('p', {}, 'אין נתוני חשמל'); const root = h('div', { class: 'ctl' }), marks = [];
  const pick = (id) => { mem.tab = id; refresh(); };
  const b = (text, fn, o = {}) => h('button', { class: o.cls || 'small', title: o.title || text, 'data-act': o.act, disabled: !!o.off, onclick: fn }, text);
  const floors = (rows) => FL.map(([f, t]) => { const r = rows(f); return r.length ? h('div', { class: 'ctl-fl' }, h('h4', {}, t), r) : ''; });
  if (!ui.panelView.remote && !o.win) root.append(h('div', { class: 'ctl-far' }, b('מרכז בקרה: כמה חלונות יחד', () => ui.center.open(), { cls: 'primary', act: 'center' }), h('small', { class: 'muted' }, 'לוחות, תוכנית ושליטה בחלונות מעל הבית, זה לצד זה.')),
    h('div', { class: 'ctl-far' }, b('הפוך את המסך הזה לשלט', () => ui.panelView.asRemote(true), { cls: '', act: 'remote' }), h('small', { class: 'muted' }, 'המודל פתוח גם במסך אחר? שם יישאר רק הבית, וכאן רק השלט.')));
  if (ui.panelView.remote && mem.tab === 'power') mem.tab = 'lights';   // on the remote the board has a place of its own
  root.append(h('div', { class: 'seg ctl-tabs' }, [['power', 'לוח חשמל'], ['lights', 'תאורה'], ['shutters', 'תריסים'], ['doors', 'חלונות']].filter(([id]) => id !== 'power' || !(ui.panelView.remote || o.win)).map(([id, t]) => h('button', { class: mem.tab === id ? 'on' : '', 'data-ctl': id, onclick: () => pick(id) }, t))));

  if (!o.win) root.append(b('תוכנית הבית עם המפסקים', () => ui.openPlan(), { cls: 'elopen', act: 'plan', title: 'איפה כל מפסק ושקע, ומה כל מפסק מדליק' }));
  const Q = offNow(null, C.live); if (!Q.none) root.append(h('div', { class: 'ctl-off' + (Q.cut ? ' cut' : '') }, h('span', {}, Q.text), b('הרם הכול', () => raiseAll(C.live), { cls: 'primary', act: 'raise' })));
  if (mem.tab === 'shutters') {
    root.append(h('div', { class: 'btns' }, b('סגור הכול', () => C.all(0), { cls: 'primary', act: 'closeAll' }), b('פתח הכול', () => C.all(1), { cls: '', act: 'openAll' }), b('עצור', () => C.shutters.forEach(o => C.halt(o)), { cls: '', act: 'stopAll' })));
    root.append(...floors(f => C.rooms.filter(r => r.z.floor === f).flatMap(r => r.shutters.map(s => {
      const W = s.windows, live = W.filter(w => w.drives.length), none = W.filter(w => !w.drives.length), st = h('small', { class: 'muted' }), bar = h('i', {}), go = (to) => C.run(s, to);   // a switch never moves the camera, a name does
      if (live.length) marks.push(() => { const q = C.stateOf(s), p = Math.round(q.lift * 100); st.textContent = (q.moving ? 'זז, ' : '') + (p === 0 ? (q.air > 0.5 ? 'קרני אור' : 'סגור') : p === 100 ? 'פתוח' : `פתוח ${p}%`); bar.style.height = `${100 - p}%`; bar.classList.toggle('air', q.air > 0.5); });
      const id = live[0]?.id, stopAt = (x) => () => C.stop(s, x), more = mem.open === s.id && live.length ? h('div', { class: 'ctl-more', 'data-more': id },
        h('div', { class: 'ctl-stops' }, b('סגור', stopAt(0), { act: 's0' }), b('קרני אור', stopAt('v'), { act: 'sv' }), b('רבע', stopAt(0.25), { act: 's25' }), b('חצי', stopAt(0.5), { act: 's50' }), b('פתוח', stopAt(1), { act: 's1' })),
        h('div', { class: 'ctl-stops' }, b('מבפנים', () => C.lookInside(id), { act: 'in', title: 'מבט מתוך החדר. החדר מחשיך כשהתריס יורד' }), b('מבחוץ', () => C.lookWindow(id), { act: 'out' }), b('שמש בחלון', () => { const q = C.sunTime(id); ui.toast(!q ? 'השמש לא מגיעה לחלון הזה' : `${q.today ? 'היום' : `היום השמש לא מגיעה לכאן. עברתי ל-${q.date.split('-').reverse().slice(0, 2).join('.')}`}, ${fmtMin(q.minutes)}`); }, { act: 'sun', title: 'מעביר את השעה לזמן שהשמש נכנסת בחלון הזה' }))) : '';
      return [h('div', { class: 'ctl-row' + (live.length ? '' : ' none'), 'data-sw': s.id }, h('span', { class: 'ctl-win' }, bar), h('button', { class: 'ctl-name', title: 'להראות בבית', onclick: () => { C.lookWindow((live[0] || W[0]).id); if (live.length) { mem.open = mem.open === s.id ? null : s.id; refresh(); } } }, h('b', {}, `${r.name}, ${(live[0] || W[0]).id}`), live.length ? st : h('small', { class: 'muted' }, 'אין תריס, רק ארגז והכנת חשמל'), live.length && none.length ? h('small', { class: 'muted' }, `חלון עליון ${none.map(w => w.id).join(', ')}: אין תריס, רק הכנה`) : ''),
        live.length ? h('span', { class: 'ctl-btn' }, b('▲', () => go(1), { title: 'פתיחה', act: 'up' }), b('■', () => go(null), { title: 'עצירה', act: 'stop' }), b('▼', () => go(0), { title: 'סגירה', act: 'down' })) : ''), more];
    }).flat())));
    root.append(h('small', { class: 'muted' }, 'לחיצה על השם פותחת עוד מצבים. גם במודל: לחיצה על המתג שבקיר או על התריס. סדר הלחיצות: קרני אור, פתוח, סגור. לחיצה בזמן תנועה עוצרת.'));
  }
  if (mem.tab === 'lights') {
    root.append(h('div', { class: 'btns' }, b('תאורת חוץ: הדלק', () => C.outside(true), { cls: 'primary', act: 'outOn' }), b('תאורת חוץ: כבה', () => C.outside(false), { cls: '', act: 'outOff' })));
    root.append(h('div', { class: 'btns' }, b('הדלק הכול', () => C.lights(true), { cls: 'primary', act: 'allOn' }), b('כבה הכול', () => C.lights(false), { cls: '', act: 'allOff' })));
    root.append(...floors(f => C.rooms.filter(r => r.z.floor === f && r.lamps.length).map(r => { const pw = C.hasPower(r), on = pw && C.isLit(r);
      return h('div', { class: 'ctl-row' + (on ? ' lit day' : ''), 'data-room': r.key }, h('span', { class: 'ctl-bulb' }), h('button', { class: 'ctl-name', title: 'להראות בבית', onclick: () => C.lookRoom(r) }, h('b', {}, r.name), h('small', { class: 'muted' }, pw ? (r.lamps.length === 1 ? 'גוף אחד' : `${r.lamps.length} גופים`) : C.dead(r.lines))),
        h('span', { class: 'ctl-btn lamps' }, b(on ? 'דלוק' : 'כבוי', () => C.flip(r), { cls: on ? 'on' : '', act: 'day', title: on ? 'לכבות' : 'להדליק' }))); })));
    root.append(h('small', { class: 'muted' }, 'גם במודל: לחיצה על המפסק שבקיר מדליקה ומכבה את החדר שלו, עם הלד ההיקפי.'));
  }
  if (mem.tab === 'doors') {
    const items = [], it = (id) => app.registry.items.find(i => i.meta.id === id), look = (o) => app.tools.search.show(o);
    for (const [id, t] of [['G09-leaves', 'חלון הממ"ד: כנפי הפלדה'], ['G09-glass', 'חלון הממ"ד: הזכוכית'], ['G21-leaf', 'דלת הממ"ד'], ['PC-SHEET', 'כיסוי הבריכה'], ['CP-CURTAIN', 'שער הגלילה בחניה'], ['CP-ENTRY', 'שער הכניסה'], ['CP-REFUSE', 'דלת חדר האשפה']]) { const o = it(id); if (o) items.push([id, t, () => o.meta.toggleState() ? 'פתוח' : 'סגור', () => o.meta.onClick(), () => look(o)]); }
    const N = it('G09-leaves')?.meta.niches; if (N) root.append(h('label', { class: 'row lrow' }, h('span', {}, 'לראות דרך קיר הממ"ד לאן הכנפיים נכנסות'), h('input', { type: 'checkbox', checked: N(), 'data-act': 'niches', onchange: (e) => N(e.target.checked) })));
    const H = app.modules.finishes?.hatches || app.modules.finishes?.F?.hatches; if (H) for (const id of Object.keys(H.lids)) items.push([id, `מכסה חדר המכונות ${id}`, () => H.lids[id].t > 0.5 ? 'פתוח' : 'סגור', () => H.toggle(id), null]);
    const p = it('MC'); if (p) items.push(['MC', 'ארון החשמל בפילר', () => 'פותח וסוגר', () => p.meta.onClick(), () => look(p)]);
    const V = C.leaves.filter(m => !m.it.variant || m.item.object.visible), row = (m) => [`WL-${m.it.id}`, `${m.it.kind === 'vitrine' ? 'ויטרינה' : 'חלון'} ${m.it.id}`, () => m.target ? 'פתוח' : 'סגור', m.toggle, () => C.lookWindow(m.it.id)];
    root.append(h('div', { class: 'btns' }, b('פתח חלונות', () => C.openAll(1), { cls: 'primary', act: 'openWin' }), b('סגור חלונות', () => C.openAll(0), { cls: '', act: 'closeWin' })), h('small', { class: 'muted' }, 'צד הפתיחה לא מופיע בתוכניות. זו הנחה.')); items.unshift(...[...V].sort((x, y) => (y.it.kind === 'vitrine') - (x.it.kind === 'vitrine')).map(row));
    root.append(...items.map(([id, t, st, fn, go]) => { const s = h('small', { class: 'muted' }); marks.push(() => { s.textContent = st(); }); return h('div', { class: 'ctl-row', 'data-door': id }, h(go ? 'button' : 'span', { class: 'ctl-name', ...(go ? { onclick: go } : {}) }, h('b', {}, t), s), b('פתח / סגור', () => { fn(); app.viewer.invalidate(); }, { act: 'door' })); }), h('small', { class: 'muted' }, 'אלה נפתחים ביד, בלי מנוע. כאן רק רואים איך הם נפתחים.'));
  }
  if (mem.tab === 'power') root.append(b('פתח את הלוח', () => ui.panelView.remote ? ui.panelView.link.go('board') : ui.panelView.open('MDB'), { cls: 'primary elopen', act: 'board' }), cabinet(app, h, true));
  if (!o.win) root.append(h('div', { class: 'btns' }, b('סיום, חזרה לבית הרגיל', () => { C.done(); refresh(); }, { act: 'done' })));
  // positions change while a motor runs, without a change of the state
  const tick = () => { marks.forEach(f => f()); if (marks.length) setTimeout(() => root.isConnected && tick(), 200); }; tick();
  return root;
}
