import { ic } from './icons.js';

// "עריכת מערכות" (Avihai 25.12.2026: "אני ארצה תמיד את הגישה ל-3D builds … להשאיר לי איזה מתג מעבר לעריכת המודל, לעריכת המזגן … כל דבר חייב את הקישור אליו"):
// every system of the house that has a 3D Builds design opens here, live, over the model – from the list and from the card of an element.
// The list, what of each design is in the model and which version of it: data/config/systems.json. A design does not flow into the house by itself: it is rebuilt with the tool named there.
const STATE = { in: 'במודל', part: 'חלק במודל', apart: 'המודל מצויר מהתוכנית', trial: 'בניסוי', none: 'עוד לא במודל' };
export class SystemsView {
  constructor(app, h) { this.app = app; this.h = h; this.S = app.data.systems; }
  get on() { return !!this.el; }
  of(comp) { const l = comp?.tags.layer; return l && this.S.systems.find(s => s.layers.includes(l)) || null; }
  item(s) { return this.app.registry.items.find(i => s.layers.includes(i.tags.layer) && (!s.first || i.meta.id === s.first)); }

  panel() {
    const { h } = this, card = (s) => h('section', { class: 'sy-card', 'data-system': s.id }, h('div', { class: 'sy-h' }, h('b', {}, s.name), h('i', { class: 'sy-s ' + s.state }, STATE[s.state])), h('p', {}, s.inModel),
      h('div', { class: 'btns' }, h('button', { class: 'primary', 'data-sy': 'edit', onclick: () => this.open(s.id) }, ic('edit'), 'עריכה'), s.layers.length ? h('button', { 'data-sy': 'show', onclick: () => this.show(s) }, 'הצג בבית') : ''));
    return h('div', { class: 'systems' }, h('p', { class: 'muted' }, 'כל מערכת נפתחת לעריכה ב-3D Builds, מעל המודל.'), ...this.S.systems.map(card), h('p', { class: 'muted' }, this.S.note), h('p', { class: 'muted' }, this.S.later));
  }
  show(s) {
    const { app } = this, st = app.store.get(), it = this.item(s); if (!it) return;
    app.store.set({ layers: { ...st.layers, ...Object.fromEntries(s.layers.filter(l => !(s.optional || []).includes(l)).map(l => [l, true])) } }, { label: 'systems' }); if (app.ui.isMobile()) app.ui.setPanel(false, false, false);
    app.tools.search.show(it); app.tools.search.highlight(null); app.tools.inspect.clear(); app.ui.showInfo(null);   // the system itself is what is looked at, without a frame and a card over it
    if (s.view) app.ui.flyTo3(app.ui.isMobile() && s.view.phone || s.view);
  }

  async open(id) {
    const s = this.S.systems.find(q => q.id === id), { h, app } = this; if (!s) return; this.close();
    const say = this.msg = h('span', { class: 'sy-msg' }, 'פותח את העיצוב…'), pane = h('section', { class: 'sy-embed', title: s.design }, h('div', { class: 'sy-fall' }, h('p', {}, s.design), h('a', { href: s.link, target: '_blank', rel: 'noopener' }, 'פתח את העיצוב')));
    const pick = h('select', { 'aria-label': 'מערכת', onchange: (e) => this.open(e.target.value) }, this.S.systems.map(q => h('option', { value: q.id }, q.name))); pick.value = id;
    const el = this.el = h('div', { class: 'sy', role: 'dialog', 'aria-label': 'עריכת מערכות' }, h('div', { class: 'sy-top' }, pick, say, h('a', { class: 'sy-a', href: s.link, target: '_blank', rel: 'noopener' }, 'חלון מלא'), h('button', { class: 'sy-x', title: 'חזרה לבית', onclick: () => this.close() }, 'חזרה לבית')),
      h('p', { class: 'sy-how' }, `אחרי שינוי כותבים לי בצ'אט: `, h('b', {}, `עדכן ${s.word}`), ', והוא נכנס לבית.'), pane);
    document.body.append(el); this.esc = (e) => { if (e.key === 'Escape') this.close(); }; addEventListener('keydown', this.esc);
    this.was = app.viewer.paused; app.viewer.paused = true;   // the house rests while a design is open: two 3D pages at once are heavy on a phone
    const E = await window.claude?.use?.('embed').catch(() => null), live = this.el === el; if (!live) return;
    const fail = () => { if (this.el === el) say.textContent = 'לא נפתח כאן. לחץ "חלון מלא"'; };
    if (!E?.render) return fail();
    try {
      const r = await E.render(pane, { server: 'Artifacts', tool: 'render_artifact', input: { slug: s.link }, theme: 'light' }); if (this.el !== el) { r?.remove?.(); return; }
      this.r = r; const st = (x) => { if (this.el !== el) return; if (x === 'live') say.textContent = ''; else if (x === 'blocked' || x === 'fallback') fail(); }; st(r?.status); r?.onStatus?.(q => st(q.status));
    } catch { fail(); }
  }
  close() { if (!this.el) return; try { this.r?.remove?.(); } catch {} this.r = null; this.el.remove(); this.el = null; removeEventListener('keydown', this.esc); this.app.viewer.paused = this.was; this.app.viewer.invalidate(); }
}
