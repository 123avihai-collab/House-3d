import { ic } from './icons.js';

// The "3D Builds" centre (Avihai 25.12.2026: "יהיה לי מרכז … שלוחץ עליו אני מקבל את כל החלונות של כל מה שעשינו עד עכשיו, ואם הוא בתוך המודל או לא … או שהוא בבנייה"):
// every topic of the house: finished or not, what is still missing, and how far it got on the way visualisation -> 3D Builds -> model. Everything that was made for it
// opens from its card: the 3D Builds design and the pages here, live, over the model; a screen of the model itself in its place; the chat it was built in.
// The list: data/config/systems.json. A design does not flow into the house by itself: it is rebuilt with the tool named there.
const WORK = { build: 'בבנייה', done: 'גמור', todo: 'עוד לא התחיל' };
const FILTERS = [['all', 'הכול', () => true], ['build', 'בבנייה', (s) => s.work === 'build'], ['todo', 'עוד לא התחיל', (s) => s.work === 'todo'], ['done', 'גמור', (s) => s.work === 'done'], ['out', 'לא במודל', (s) => s.state === 'none']];
export class SystemsView {
  constructor(app, h) { this.app = app; this.h = h; this.S = app.data.systems; this.all = [...this.S.systems, ...this.S.topics]; this.filter = 'all'; }
  get on() { return !!this.el; }
  of(comp) { const l = comp?.tags.layer; return l && this.S.systems.find(s => s.layers.includes(l)) || null; }
  item(s) { return this.app.registry.items.find(i => s.layers.includes(i.tags.layer) && (!s.first || i.meta.id === s.first)); }

  panel() {
    const { h } = this, box = h('div', { class: 'systems' }), draw = () => {
      const f = FILTERS.find(q => q[0] === this.filter)[2], list = this.all.filter(f);
      box.replaceChildren(h('div', { class: 'sy-f' }, FILTERS.map(([id, name, q]) => h('button', { 'data-f': id, class: id === this.filter ? 'on' : '', 'aria-pressed': String(id === this.filter), onclick: () => { this.filter = id; draw(); } }, name, h('b', {}, String(this.all.filter(q).length))))),
        ...this.S.areas.flatMap(a => { const L = list.filter(s => s.area === a.id); return L.length ? [h('h4', {}, a.name), ...L.map(s => this.card(s))] : []; }), h('p', { class: 'muted' }, `${this.S.note} נבדק ${this.S.date}.`));
    }; draw(); this.probe().then(() => { if (this.live === false && box.isConnected) draw(); }); return box;
  }
  // can a design open inside the model here? Some viewers (the phone app) show no embeds: there every design button is a plain link, so one tap opens the design itself
  // (Avihai 26.12.2026: "החיבור לממשק ב-3D לא עובד"). The try is made on a hidden element: it answers at once where embeds are off, and loads nothing where they are on.
  probe() {
    return this.probing ||= (async () => {
      const use = window.claude?.use; if (!use) return; const E = await use('embed').catch(() => null); if (!E?.render) { this.live = false; return; }
      const d = this.h('div', { hidden: true }, '3D Builds'); document.body.append(d);
      try { const r = await E.render(d, { server: 'Artifacts', tool: 'render_artifact', input: { slug: this.S.systems[0].link } }); if (r?.status === 'fallback') this.live = false; r?.remove?.(); } catch { this.live = false; } finally { d.remove(); }
    })();
  }
  opener(id, link, attrs, kids, page) {   // the button of a design or a page: over the model, or a link of its own where that cannot be
    return this.live === false ? this.h('a', { ...attrs, class: `sy-b ${attrs.class || ''}`, href: link, target: '_blank', rel: 'noopener' }, kids) : this.h('button', { ...attrs, onclick: () => this.open(id, page) }, kids);
  }
  steps(s) {   // the way of a topic: a visualisation, an exact design, the house
    const T = [['הדמיה', s.also?.length ? 'yes' : 'no'], ['3D Builds', s.link ? 'yes' : 'no'], [s.state === 'old' ? 'במודל, גרסה ישנה' : s.state === 'in' ? 'במודל' : 'לא במודל', { in: 'yes', old: 'half', none: 'no' }[s.state]]];
    return this.h('ol', { class: 'sy-w' }, T.map(([name, k]) => this.h('li', { class: k, title: { yes: 'יש', half: 'לא מעודכן', no: 'אין עדיין' }[k] }, name)));
  }
  card(s) {
    const { h } = this, B = [], on = s.layers?.length && this.shown(s);
    if (s.link) B.push(this.opener(s.id, s.link, { class: 'primary', 'data-sy': 'edit' }, [ic('edit'), '3D Builds']));
    if (s.go?.page) B.push(h('a', { class: 'sy-b', href: s.go.page, target: '_blank', rel: 'noopener' }, s.go.label)); else if (s.go) B.push(h('button', { 'data-sy': 'go', onclick: () => this.go(s.go) }, s.go.label));
    if (s.layers?.length) B.push(h('button', { 'data-sy': 'show', onclick: () => this.show(s) }, 'הצג בבית'));
    for (const p of s.also || []) B.push(this.opener(s.id, p.link, { 'data-sy': 'page' }, [p.label], p));
    return h('section', { class: 'sy-card', 'data-system': s.id }, h('div', { class: 'sy-h' }, h('b', {}, s.name), h('i', { class: 'sy-s ' + s.work }, WORK[s.work])), this.steps(s),
      s.layers?.length ? h('label', { class: 'row lrow sy-sw' + (on ? ' on' : '') }, h('span', {}, on ? 'מוצג בבית' : 'כבוי בבית'), h('input', { type: 'checkbox', 'data-sy': 'switch', 'aria-label': `${s.name}: הצגה / כיבוי בבית`, checked: on, onchange: (e) => this.flip(s, e.target.checked) })) : '',
      h('p', {}, s.inModel), s.missing ? h('p', { class: 'sy-m' }, h('b', {}, 'חסר: '), s.missing) : '', B.length ? h('div', { class: 'btns' }, B) : '', s.chat ? h('a', { class: 'sy-c', href: s.chat.link, target: '_blank', rel: 'noopener' }, `השיחה: ${s.chat.label}`) : '');
  }
  go(g) { const { ui } = this.app; if (g.tab) return ui.openTab(g.tab); if (ui.isMobile()) ui.setPanel(false, false, false); ({ plan: () => ui.openPlan(), plans: () => ui.hub.open('plans'), center: () => ui.center.open(), tiles: () => ui.openTiles('central') })[g.do](); }
  // shown or not in the house (Avihai 26.12.2026: "אין כיבוי"). The camera stays. On again = the layers that were on before (a bath or a sunk basin only if it was chosen)
  shown(s) { const { ui, store } = this.app, st = store.get(); return s.layers.some(l => { if (st.layers[l] === false) return false; const b = ui.blocked(l, st); return !b.sys && !b.stage && !b.floor; }); }
  flip(s, on) {
    const { store, ui } = this.app, st = store.get(), W = this.were ||= {}, set = s.layers.filter(l => st.layers[l] !== false), use = on ? (set.length ? set : W[s.id] || s.layers.filter(l => !(s.optional || []).includes(l))) : s.layers;
    if (!on) W[s.id] = set;
    store.set({ layers: { ...st.layers, ...Object.fromEntries(use.map(l => [l, on])) }, ...(on ? ui.unblock(use, st) : {}) }, { label: 'systems' });
  }
  show(s) {
    const { app } = this, st = app.store.get(), it = this.item(s); if (!it) return;
    app.store.set({ layers: { ...st.layers, ...Object.fromEntries(s.layers.filter(l => !(s.optional || []).includes(l)).map(l => [l, true])) } }, { label: 'systems' }); if (app.ui.isMobile()) app.ui.setPanel(false, false, false);
    app.tools.search.show(it); app.tools.search.highlight(null); app.tools.inspect.clear(); app.ui.showInfo(null);   // the system itself is what is looked at, without a frame and a card over it
    if (s.view) app.ui.flyTo3(app.ui.isMobile() && s.view.phone || s.view);
  }

  // page: another page of the same topic (a visualisation), not its 3D Builds design
  async open(id, page) {
    const s = this.all.find(q => q.id === id), { h, app } = this, link = page?.link || s?.link, title = page?.label || s?.design; if (!link) return; this.close();
    const say = this.msg = h('span', { class: 'sy-msg' }, 'פותח את העיצוב…'), pane = h('section', { class: 'sy-embed', title }, h('div', { class: 'sy-fall' }, h('p', {}, title), h('a', { href: link, target: '_blank', rel: 'noopener' }, 'פתח את העיצוב')));
    const pick = h('select', { 'aria-label': 'מערכת', onchange: (e) => e.target.value && this.open(e.target.value) }, this.S.systems.map(q => h('option', { value: q.id }, q.name)), page ? h('option', { value: '' }, title) : ''); pick.value = page ? '' : id;
    const el = this.el = h('div', { class: 'sy', role: 'dialog', 'aria-label': '3D Builds' }, h('div', { class: 'sy-top' }, pick, say, h('a', { class: 'sy-a', href: link, target: '_blank', rel: 'noopener' }, 'חלון מלא'), h('button', { class: 'sy-x', title: 'חזרה לבית', onclick: () => this.close() }, 'חזרה לבית')),
      page ? '' : h('p', { class: 'sy-how' }, `אחרי שינוי כותבים לי בצ'אט: `, h('b', {}, `עדכן ${s.word}`), ', והוא נכנס לבית.'), pane);
    document.body.append(el); this.esc = (e) => { if (e.key === 'Escape') this.close(); }; addEventListener('keydown', this.esc);
    this.was = app.viewer.paused; app.viewer.paused = true;   // the house rests while a design is open: two 3D pages at once are heavy on a phone
    const E = await window.claude?.use?.('embed').catch(() => null), live = this.el === el; if (!live) return;
    const fail = (why) => { if (this.el !== el) return; say.textContent = `לא נפתח בתוך המודל${why ? ` (${why})` : ''}. לחץ "פתח את העיצוב"`; el.classList.add('off'); };
    if (!E?.render) { if (window.claude?.use) this.live = false; return fail(); }
    try {
      const r = await E.render(pane, { server: 'Artifacts', tool: 'render_artifact', input: { slug: link }, theme: 'light' }); if (this.el !== el) { r?.remove?.(); return; }
      this.r = r; const st = (x, why) => {   // blocked = the frame itself asks for a permission, so it stays in view
        if (this.el !== el) return; if (x === 'live') { say.textContent = ''; el.classList.remove('off'); } else if (x === 'blocked') say.textContent = 'צריך לאשר בתוך החלון, או "חלון מלא"'; else if (x === 'fallback') { if (why === 'unsupported') this.live = false; fail(why); }
      }; st(r?.status); r?.onStatus?.(q => st(q.status, q.reason));
    } catch { fail(); }
  }
  close() { if (!this.el) return; try { this.r?.remove?.(); } catch {} this.r = null; this.el.remove(); this.el = null; removeEventListener('keydown', this.esc); this.app.viewer.paused = this.was; this.app.viewer.invalidate(); }
}
