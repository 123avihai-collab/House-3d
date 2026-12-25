// "ריצוף" in the display tab (Avihai 25.12.2026: "במודל רק מדליקים ומכבים ריצוף"): on and off, indoors, outdoors, pool, walls. The layers under the
// tile are folded below. Which tile, its layout and its quantities: only in the tile plans (js/ui/tilePlans.js). Layers and names: data/config/layers.json "tileKinds".
export function tilePanel(app, h, { isOn, row }) {
  const K = app.data.layers.tileKinds, S = app.store, F = app.modules.finishes, top = K.flatMap(k => k.top || []), set = (o) => { const s = S.get(), on = Object.keys(o).filter(k => o[k]); S.set({ layers: { ...s.layers, ...o }, ...(on.length ? app.ui.unblock(on, s) : {}) }, { label: 'layer' }); };
  // up to one layer: the floor as it is built, step after step. The layers above it are off, indoors and outdoors together
  const upTo = (n) => set(Object.fromEntries(K.filter(k => k.layers.length > 2).flatMap(k => k.layers.map((l, i) => [l[0], i <= n]))));
  const any = top.some(isOn), all = Object.fromEntries(K.flatMap(k => k.layers.map(l => [l[0], false])));
  const under = h('details', { class: 'cc-more', 'data-tile-under': '1' }, h('summary', {}, 'השכבות שמתחת לאריח'), h('div', { class: 'btns', 'data-tile-steps': '1' }, app.data.layers.tileSteps.map((t, i) => h('button', { class: 'small', 'data-tile': 'step' + i, onclick: () => upTo(i) }, `${i + 1}. ${t}`))),
    ...K.filter(k => k.layers.length > 2).map(k => h('div', { class: 'tile-kind' }, h('h5', {}, k.label), ...k.layers.filter(l => !k.top.includes(l[0])).map(([id, t]) => row({ label: t, layers: [id] })))),
    F ? h('label', { class: 'row lrow' + (F.explode ? ' on' : '') }, h('span', {}, 'להרחיק את השכבות זו מזו'), h('input', { type: 'checkbox', checked: !!F.explode, 'data-tile': 'explode', onchange: (e) => F.setExplode(e.target.checked) })) : '');
  under.open = !!tilePanel.open; under.addEventListener('toggle', () => { tilePanel.open = under.open; });
  return [h('div', { class: 'btns' }, h('button', { class: 'small' + (any ? ' on' : ''), 'aria-pressed': String(any), 'data-tile': 'all', onclick: () => set(any ? all : Object.fromEntries(top.map(i => [i, true]))) }, any ? 'כיבוי כל הריצוף' : 'הדלקת כל הריצוף'), h('button', { class: 'small', 'data-tile': 'plans', onclick: () => app.ui.openTiles() }, 'תוכניות ריצוף')),
    ...K.map(k => row({ label: k.area, layers: k.top })), under];
}
