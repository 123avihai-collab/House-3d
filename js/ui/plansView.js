import { idOf, sheetName } from '../core/names.js';
import { openHvacPlan } from '../../src/hvac/index.js';

// "תוכניות" (Avihai 24.12.2026): the live structural plans inside the model itself – no second window. A click on an element of a plan
// goes to it in 3D, and the card of an element in 3D goes to its place on the plan. The same page stands alone as plans.html.
// Also the list of what does not add up in the skeleton (data/verification/skeleton-findings.json).
const LAYER = { pile: /^piles$/, cap: /^pileCaps$/, footing: /^perimeterFootings$/, beam: /Beams$/, column: /Columns$/, wall: /^(basementWalls|groundWalls|firstWalls|roofWalls|groundMamad)$/, slab: /^(slabs|groundSlab|groundOutdoorSlabs|groundMamad|groundCeiling|firstCeiling)$/ };
export class PlansView {
  constructor(app, h) { this.app = app; this.h = h; }
  get on() { return !!this.el && !this.el.classList.contains('hidden'); }
  async open(sheet, key) {
    if (!this.el) {
      const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'css/plans.css'; const ready = new Promise(r => { css.onload = css.onerror = r; }); document.head.append(css);
      this.el = this.h('div', { class: 'pl-host' }, this.root = this.h('div', { class: 'pl-app' })); document.body.append(this.el);
      this.api = Promise.all([import('../plans/main.js'), ready]).then(([m]) => m.openPlans(this.root, { close: () => this.close(), show3D: (k, id, sh) => this.show3D(k, id, sh) }));
    }
    this.el.classList.remove('hidden'); const P = await this.api; if (sheet) P.go(sheet, key);
  }
  close() { this.el?.classList.add('hidden'); this.app.viewer.invalidate(); }
  item(kind, id, sheet) {
    const [name, floor] = String(id).split('@'), fl = floor || ((kind === 'wall' || kind === 'column') && { 'K-21': 'ground', 'K-31': 'first', 'K-41': 'roof' }[sheet]);
    const L = this.app.registry.items.filter(i => LAYER[kind]?.test(i.tags.layer) && i.meta.kind !== 'ghost' && (i.meta.id === name || i.meta.parts?.includes(name) || String(i.meta.id).startsWith(name + '·')));
    return L.find(i => i.tags.floor === fl && i.meta.id === name) || L.find(i => i.meta.id === name) || L.find(i => i.tags.floor === fl) || L[0];
  }
  skeleton() { const A = this.app, F = structuredClone(A.store.get().floors); for (const f of Object.values(F)) f.visible = true; A.store.set({ floors: F, stageIndex: A.registry.stepById('skeletonEnd'), systemFilter: A.data.tags.skeletonSystems, alsoLayers: [] }, { label: 'skeleton' }); }
  show3D(kind, id, sheet, only = false) {
    const it = this.item(kind, id, sheet); this.close(); if (!it) { this.app.ui.toast('האלמנט הזה לא מצויר במודל'); return false; }
    if (only) this.skeleton(); if (this.app.ui.isMobile()) this.app.ui.setPanel(false, false, false);
    this.app.tools.search.show(it); this.app.tools.search.highlight(null); return true;
  }
  // the name on the sheet; an element with none gets our own words, never an inner code
  label(kind, id, sheet) {
    const n = id.split('@')[0]; if (kind === 'pile') return 'כלונס ' + n; if (/^(B-?\d|C\d)/.test(n)) return n;
    const it = this.item(kind, id, sheet), own = sheetName(this.app.data, n), t = own.label !== n && own.label !== 'ללא שם בגיליון' ? own.label : it?.meta.label || (it && idOf(it)) || ''; return String(t).replace(/^K-\d+ · /, '').replace(' (שם שלנו, לא בגיליון)', '') || n;
  }
  // the element's own place on its sheet: { sheet, key } or null
  static where(comp) {
    const t = comp?.tags, id = comp?.meta.parts?.[0] || String(comp?.meta.id || '').split(/[·→~]/)[0].replace(/^(BS\d).*/, '$1'); if (!id || comp.meta.kind === 'ghost') return null;
    const kind = Object.keys(LAYER).find(k => LAYER[k].test(t.layer) && (t.layer !== 'groundMamad' || /^G[WS]\d/.test(id) && (k === 'wall') === id.startsWith('GW'))); if (!kind) return null;
    const sheet = /^(piles|pileCaps|perimeterFootings)$/.test(t.layer) ? 'K-400' : /^(basementWalls|slabs|groundBeams)$/.test(t.layer) ? 'K-11' : /^(groundCeiling|groundCeilingBeams|firstWalls|firstColumns)$/.test(t.layer) ? 'K-31' : /^(firstCeiling|roofCeilingBeams|roofWalls)$/.test(t.layer) ? 'K-41' : 'K-21';
    return { sheet, key: `${kind}:${kind === 'column' && sheet !== 'K-400' ? id.split('@')[0] : id}` };
  }
  panel() {
    const { h, app } = this, F = app.data.skeletonFindings, one = (r) => { const [sh, k] = r.split('|'); return [sh, ...k.split(/:(.*)/).slice(0, 2)]; };
    const sheets = [['K-400', 'יסודות וכלונסאות'], ['K-11', 'מרתף'], ['K-21', 'קומת קרקע'], ['K-31', "קומה א'"], ['K-41', 'גג']];
    const row = (f) => h('details', { class: 'sk-row s' + f.sev }, h('summary', {}, h('span', {}, f.title), f.new ? h('i', {}, 'חדש') : ''),
      h('p', {}, f.what), h('p', {}, h('b', {}, f.whom + ': '), f.ask, h('small', { class: 'muted' }, ` ${f.issue}`)),
      ...f.el.map(r => { const [sh, kind, id] = one(r); return h('div', { class: 'sk-el' }, h('b', {}, this.label(kind, id, sh)), h('button', { class: 'small', 'data-sk3d': r, onclick: () => this.show3D(kind, id, sh, true) }, 'במודל'), h('button', { class: 'small', 'data-skplan': r, onclick: () => this.open(sh, `${kind}:${kind === 'column' ? id.split('@')[0] : id}`) }, 'בתוכנית')); }));
    return h('div', { class: 'plans-tab' },
      h('button', { class: 'primary wide', 'data-plans': 'open', onclick: () => this.open() }, 'תוכניות קונסטרוקציה'),
      h('div', { class: 'btns' }, ...sheets.map(([id, t]) => h('button', { class: 'small', 'data-plans': id, onclick: () => this.open(id) }, `${t} ${id}`))),
      h('button', { class: 'wide', 'data-plans': 'qa', onclick: async () => { await this.open(); (await this.api).questions(); } }, 'השאלות וההערות שלך לתוכניות'),
      h('button', { class: 'wide', 'data-plans': 'house', onclick: () => app.ui.openPlan() }, 'תוכנית הבית עם המפסקים'),
      ...(app.modules.finishes?.tiling ? [h('h4', {}, 'תוכניות ריצוף'), h('button', { class: 'primary wide', 'data-plans': 'tiles', onclick: () => app.ui.openTiles('central') }, 'פריסה, חומרים וכמויות'),
        h('div', { class: 'btns' }, ...[['central', 'חלל מרכזי'], ['corridors', 'מסדרונות'], ['stairs', 'מדרגות פנים'], ['bedrooms', 'חדרי שינה'], ['parents', 'חדר הורים'], ['WC2@ground', 'חדרי רחצה'], ['outdoor', 'ריצוף חוץ'], ['pool', 'בריכה ופסיפס'], ['coping', 'קופינג'], ['materials', 'חומרים'], ['order', 'כמויות']].map(([k, t]) => h('button', { class: 'small', 'data-plans': 'tiles-' + k, onclick: () => app.ui.openTiles(k) }, t)))] : []),
      ...(app.data.hvac && app.data.hvacCalc ? [h('h4', {}, 'תוכניות מיזוג'), h('p', { class: 'muted' }, 'הצעה, אין תוכנית יועץ.'),
        h('div', { class: 'btns' }, ...[['ground', 'קומת קרקע'], ['first', "קומה א'"], ['roof', 'גג'], ['unit', 'יחידות הדיור']].map(([f, t]) => h('button', { class: 'small', 'data-plans': 'hvac-' + f, onclick: () => openHvacPlan(app, h, 'plan', f) }, t))),
        h('div', { class: 'btns' }, ...[['calc', 'חישוב לכל חלל'], ['ideas', 'רעיונות להסתרה'], ['three', 'תלת ממד']].map(([m, t]) => h('button', { class: 'small', 'data-plans': 'hvac-' + m, onclick: () => openHvacPlan(app, h, m) }, t)))] : []),
      F ? h('h4', {}, `בדיקת השלד, ${F.date}`) : '', F ? h('p', { class: 'muted' }, 'מה לא מסתדר מול התוכניות. "במודל" מציג רק שלד וטס לאלמנט. לא מחליף את הקונסטרוקטור.') : '',
      h('div', { class: 'btns' }, h('button', { class: 'small', 'data-plans': 'skel', onclick: () => this.skeleton() }, 'רק שלד'), h('button', { class: 'small', 'data-plans': 'all', onclick: () => app.store.set({ systemFilter: null, alsoLayers: [], stageIndex: app.registry.steps.length - 1 }, { label: 'all' }) }, 'כל הבית')),
      ...(F ? Object.entries(F.levels).flatMap(([k, t]) => { const L = F.items.filter(f => f.sev === +k); return [h('h5', { class: 'sk-h s' + k }, `${t} (${L.length})`), ...L.map(row)]; }) : []));
  }
}
