// "ריצוף" in the display tab (Avihai 24.12.2026: "אתה עושה קטגוריה של ריצוף, ואתה עושה אזורים, פנים, חוץ, חדרים … יש לו את כל השכבות, לא לפספס"):
// which area, and which layers of the floor, from the concrete up. Layers and names: data/config/layers.json "tileKinds"; areas: src/tiling zones.
// State: layers (as every other layer) and tileZones – the areas shown, null = all (js/core/registry.js).
const FL = [['ground', 'קומת קרקע'], ['first', "קומה א'"], ['unit', 'יחידות דיור']];
export const areasOf = (app) => (app.modules.finishes?.tiling?.zones || []).map(z => ({ key: z.key, name: app.data.layers.tileNames[z.key] || z.name.replace(/ \([^)]*\)/g, ''), kind: z.r.outdoor || z.tileLayer?.id === 'extTile' ? 'out' : 'in', floor: z.floor }));

export function tilePanel(app, h, { isOn, row }) {
  const K = app.data.layers.tileKinds, S = app.store, A = areasOf(app), pick = S.get().tileZones, has = (k) => !pick || pick.includes(k);
  const kindOn = (k) => (k === 'pool' ? !pick || pick.includes('pool') : A.some(a => a.kind === k && has(a.key)));
  const all = [...A.map(a => a.key), 'pool'], ids = K.flatMap(k => k.layers.map(l => l[0]));
  const show = (zones, extra = {}) => { const s = S.get(), any = ids.some(isOn), z = zones && all.every(k => zones.includes(k)) ? null : zones;
    S.set({ tileZones: z, ...(any ? {} : { layers: { ...s.layers, ...Object.fromEntries(ids.map(i => [i, true])) }, ...app.ui.unblock(ids, s) }), ...extra }, { label: 'tileZones' }); };
  const toggle = (keys) => { const now = pick || all, on = keys.some(k => now.includes(k)) && !(!pick && keys.length < all.length); show(!pick ? keys : on ? now.filter(k => !keys.includes(k)) : [...now, ...keys]); };
  const b = (text, on, fn, k) => h('button', { class: 'small' + (on ? ' on' : ''), 'aria-pressed': String(!!on), 'data-tile': k, onclick: fn }, text);
  const of = (k) => k === 'pool' ? ['pool'] : A.filter(a => a.kind === k).map(a => a.key);
  // up to one layer: the floor as it is built, step after step. The layers above it are off, indoors and outdoors together
  const upTo = (n) => { const s = S.get(), use = K.filter(k => k.id !== 'more'), L = Object.fromEntries(use.flatMap(k => k.layers.map((l, i) => [l[0], i <= Math.min(n, k.layers.length - 1) && (k.layers.length > 2 || n >= 3)]))); S.set({ layers: { ...s.layers, ...L }, ...app.ui.unblock(Object.keys(L), s) }, { label: 'layer' }); };
  const F = app.modules.finishes, rooms = h('details', { class: 'cc-more', 'data-tile-rooms': '1' }, h('summary', {}, pick ? `חדרים (${A.filter(a => pick.includes(a.key)).length} מתוך ${A.length})` : 'חדר אחד או כמה'),
    ...FL.map(([f, t]) => { const R = A.filter(a => a.floor === f); return R.length ? h('div', {}, h('small', { class: 'muted' }, t), h('div', { class: 'btns' }, R.map(a => b(a.name, pick?.includes(a.key), () => toggle([a.key]), a.key)))) : ''; }));
  rooms.open = !!tilePanel.open; rooms.addEventListener('toggle', () => { tilePanel.open = rooms.open; });
  return [
    h('div', { class: 'btns', 'data-tile-areas': '1' }, b('הכול', !pick, () => show(null), 'all'), ...K.filter(k => k.area).map(k => b(k.area, pick && of(k.id).every(has) && kindOn(k.id), () => toggle(of(k.id)), k.id))), rooms,
    h('small', { class: 'muted' }, 'עד איזו שכבה'), h('div', { class: 'btns', 'data-tile-steps': '1' }, app.data.layers.tileSteps.map((t, i) => b(`${i + 1}. ${t}`, false, () => upTo(i), 'step' + i))),
    ...K.filter(k => !pick || kindOn(k.id) || (k.id === 'more' && kindOn('out'))).map(k => h('div', { class: 'tile-kind' }, h('h5', {}, k.label), ...k.layers.map(([id, t], i) => row({ label: k.layers.length > 2 ? `${i + 1}. ${t}` : t, layers: [id] })))),
    F ? h('label', { class: 'row lrow' + (F.explode ? ' on' : '') }, h('span', {}, 'להרחיק את השכבות זו מזו'), h('input', { type: 'checkbox', checked: !!F.explode, 'data-tile': 'explode', onchange: (e) => F.setExplode(e.target.checked) })) : '',
    h('small', { class: 'muted' }, 'השכבות מכסות את צנרת החשמל והאינסטלציה שעל הבטון. העוביים זמניים, אין פרט רצפה בתוכניות.'),
    h('button', { class: 'small', 'data-tile': 'workshop', onclick: () => app.ui.openTab('tiling') }, 'סדנת ריצוף: בחירת אריח לכל אזור'),
  ];
}
