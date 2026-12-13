import { askConfirm, askText } from '../core/dialog.js';
import * as THREE from 'three';
import { fmtMin } from '../tools/sun.js';
import { STATUS_HE } from '../tools/proposals.js';
import { idOf } from '../core/names.js';

const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
};
const soon = (txt = 'בקרוב') => h('span', { class: 'soon' }, txt);

export class UI {
  constructor(app) {
    this.app = app;
    this.tab = 'control';
    this.$ = (id) => document.getElementById(id);
    this.buildTop();
    this.buildToolbar();
    this.buildPanel();
    this.buildStageBar();
    this.refreshPanel();   // the control center holds the timeline built just now
    app.store.on(() => { this.refreshPanel(); this.syncStageBar(); this.syncTop(); this.syncWalkSpeed(); });
    this.syncTop();
    if (matchMedia('(pointer: coarse)').matches) this.status('גע ברכיב כדי לראות מידות · ☰ שכבות ותצוגה');
  }

  // ---------------- model number (data/config/version.json, raised by tools/bump_version.py before every publish) ----------------
  buildVersionBadge() {
    const v = this.app.data.version; if (!v) return '';
    const list = h('div', { class: 'ver-pop hidden' },
      h('b', {}, 'עדכוני המודל'),
      (v.history || []).map(e => h('div', { class: 'ver-row' }, h('span', { class: 'ver-n' }, `#${e.model}`), h('small', {}, `${e.date} ${e.time || ''}`), h('div', {}, e.note))));
    const btn = h('button', { class: 'ver-badge', title: `מודל #${v.model} · עודכן ${v.date} ${v.time || ''}\n${v.note}\n(לחיצה – רשימת העדכונים)`,
      onclick: (e) => { e.stopPropagation(); list.classList.toggle('hidden'); } },
      h('b', {}, `מודל #${v.model}`), h('small', {}, ` · ${v.date}`));
    document.addEventListener('click', (e) => { if (!list.contains(e.target)) list.classList.add('hidden'); });
    return h('div', { class: 'ver-wrap' }, btn, list);
  }

  // ---------------- top bar ----------------
  buildTop() {
    const { app } = this; const top = this.$('topbar');
    // only working modes are buttons (review 13.11.2026: "ריהוט" / "קופינג" were dead buttons that pushed the bar over)
    const modes = h('div', { class: 'seg', id: 'modes' }, app.data.tools.modes.filter(m => m.implemented).map(m =>
      h('button', { 'data-mode': m.id, class: m.implemented ? '' : 'na', title: m.implemented ? m.label : `${m.label} – בקרוב`,
        onclick: () => m.implemented ? app.store.set({ mode: m.id }, { label: 'mode' }) : this.toast(`מצב "${m.label}" – בקרוב`) }, m.label)));
    const ws = h('select', { class: 'ws', title: 'סדנאות', onchange: (e) => { const w = app.data.tools.workshops.find(x => x.id === e.target.value);
      if (w?.implemented && w.mode) app.store.set({ mode: w.mode }, { label: 'mode' }); else if (w) this.toast(`סדנת ${w.label} – בקרוב`); e.target.value = ''; } },
      h('option', { value: '' }, 'סדנאות ▾'), app.data.tools.workshops.map(w => h('option', { value: w.id }, w.implemented ? w.label : `${w.label} (בקרוב)`)));
    const btn = (icon, title, fn, id) => h('button', { class: 'icon', title, onclick: fn, id }, icon);
    const fileIn = h('input', { type: 'file', accept: '.json,application/json', style: 'display:none', onchange: async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { app.store.importJson(await f.text()); this.toast('ההגדרות יובאו'); } catch (err) { this.toast('ייבוא נכשל: ' + err.message); }
      e.target.value = '';
    } });
    const modeSel = h('select', { class: 'mode-sel', title: 'מצב', onchange: (e) => app.store.set({ mode: e.target.value }, { label: 'mode' }) },
      app.data.tools.modes.filter(m => m.implemented).map(m => h('option', { value: m.id }, m.label)));
    this.modeSel = modeSel;
    // element search: "B7" = "B-7", "gw19", "c9"
    const results = h('div', { class: 'search-res hidden' });
    const runSearch = (q, go) => {
      const r = app.tools.search.find(q);
      if (go && r.length === 1) { results.classList.add('hidden'); app.tools.search.show(r[0]); return; }
      results.replaceChildren(...(r.length ? r.map(it => h('button', { class: 'li', onclick: () => { results.classList.add('hidden'); app.tools.search.show(it); } },
        h('b', {}, idOf(it.meta)), ' ', it.meta.name || '', h('small', {}, app.tools.search.describe(it)))) : [h('div', { class: 'muted' }, q ? 'לא נמצא אלמנט בשם הזה' : '')]));
      results.classList.toggle('hidden', !q);
    };
    const sInput = h('input', { type: 'search', class: 'search', placeholder: '🔍 חיפוש: B7, C9…', title: 'חיפוש אלמנט לפי שם / מזהה – מסמן אותו במודל',
      oninput: (e) => runSearch(e.target.value, false), onkeydown: (e) => { if (e.key === 'Enter') runSearch(e.target.value, true); if (e.key === 'Escape') { e.target.value = ''; results.classList.add('hidden'); app.tools.search.highlight(null); } } });
    this.searchInput = sInput;
    top.append(
      h('div', { class: 'brand', title: `${app.data.manifest.project.name}\n${app.data.manifest.project.stageLabel}` }, h('b', {}, app.data.manifest.project.name), h('small', {}, app.data.manifest.project.stageLabel)),
      this.buildVersionBadge(),
      modes, modeSel, h('div', { class: 'search-wrap' }, sInput, results), ws,
      // proposals layer (js/tools/proposals.js): plan mode / proposals mode – the red markings of changes waiting for the architect
      (this.ocBadge_ = h('button', { class: 'oc-badge', title: 'שכבת הצעות לשינוי: מצב תוכנית (לפי תוכנית האדריכל, בלי אדום) / מצב הצעות (השינויים הממתינים – באדום). הרשימה: בקרה ← הערות', onclick: () => {
        const on = !app.store.get().proposals; app.proposals.setMode(on);
        this.toast(on ? 'מצב הצעות – השינויים הממתינים מוצגים באדום' : 'מצב תוכנית – לפי תוכנית האדריכל, בלי סימונים אדומים');
      } }, '')),
      // floors made see-through in the "קומות" tab (saved in the browser): shown here, one click restores
      (this.opBadge_ = h('button', { class: 'oc-badge op-badge', title: 'יש קומה שקופה (לשונית "קומות"). לחיצה – החזרת כל הקומות לאטומות', onclick: () => {
        const f = app.store.get().floors;
        app.store.set({ floors: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, { ...v, opacity: 1 }])) }, { label: 'opacityReset' });
        this.toast('כל הקומות אטומות');
      } }, '')),
      // ceilings removed in the "קומות" tab: shown here, one click puts them back
      (this.ceBadge_ = h('button', { class: 'oc-badge op-badge', title: 'יש קומה שהתקרה שלה מוסתרת (לשונית "קומות"). לחיצה – החזרת כל התקרות', onclick: () => {
        const f = app.store.get().floors;
        app.store.set({ floors: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, { ...v, ceiling: true }])) }, { label: 'ceilings' });
        this.toast('כל התקרות מוצגות');
      } }, '')),
      h('div', { class: 'actions' },
        btn('↶', 'ביטול (Ctrl+Z)', () => app.store.undo(), 'undo'),
        btn('↷', 'חזרה (Ctrl+Y)', () => app.store.redo(), 'redo'),
        btn('⤓', 'ייצוא הגדרות (JSON)', () => download(`house3d-5187-settings-${new Date().toISOString().slice(0, 10)}.json`, app.store.exportJson())),
        btn('⤒', 'ייבוא הגדרות', () => fileIn.click()),
        btn('📷', 'צילום מסך (PNG)', () => { const a = h('a', { href: app.viewer.screenshot(), download: `house3d-5187-${Date.now()}.png` }); a.click(); }),
        btn('🔗', 'העתק קישור לתצוגה הנוכחית', () => this.copy(app.viewLink(), 'הקישור הועתק')),
        btn('☰', 'פאנל: פתיחה / סגירה', () => this.togglePanel(), 'panelToggle'),
        fileIn));
    top.prepend(this.$('panelToggle'));   // panel button at the right edge of the bar (RTL start), next to the panel itself
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !e.shiftKey) { app.store.undo(); e.preventDefault(); }
      if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey))) { app.store.redo(); e.preventDefault(); }
      if (e.code === 'Escape') { if (app.activeTool === 'measure' && app.tools.measure.undoPoint()) return; app.nav.stopWalk(); app.setTool('inspect'); }
      if (e.code === 'F8' && app.activeTool === 'measure') { const m = app.tools.measure; m.setOpt('ortho', !m.opts.ortho); this.toast(m.opts.ortho ? 'אורתו: פועל – הנקודה השנייה ננעלת לציר' : 'אורתו: כבוי'); e.preventDefault(); }
    });
  }
  syncTop() {
    if (this.ocBadge) {
      const P = this.app.proposals, on = !!this.app.store.get().proposals, n = P ? P.pending().length : 0;
      this.ocBadge.style.display = P?.list.length ? '' : 'none';
      this.ocBadge.textContent = on ? `מצב הצעות (${n})` : 'מצב תוכנית';
      this.ocBadge.classList.toggle('off', !on);
    }
    const s = this.app.store.get();
    if (this.opBadge) {
      const see = this.app.data.tags.floors.filter(f => (s.floors[f.id]?.opacity ?? 1) < 0.999);
      this.opBadge.style.display = see.length ? '' : 'none';
      this.opBadge.textContent = `שקיפות: ${see.map(f => f.label).join(', ')} · איפוס`;
    }
    if (this.ceBadge) {
      const off = this.app.data.tags.floors.filter(f => f.ceilingLayers && s.floors[f.id]?.ceiling === false);
      this.ceBadge.style.display = off.length ? '' : 'none';
      this.ceBadge.textContent = `בלי תקרה: ${off.map(f => f.label).join(', ')} · החזרה`;
    }
    document.querySelectorAll('#modes button').forEach(b => b.classList.toggle('on', b.dataset.mode === s.mode));
    if (this.modeSel) this.modeSel.value = s.mode;
    this.$('undo').disabled = !this.app.store.canUndo();
    this.$('redo').disabled = !this.app.store.canRedo();
  }

  // ---------------- floating toolbar ----------------
  buildToolbar() {
    const { app } = this; const tb = this.$('toolbar');
    const tools = [
      ['inspect', '⌖', 'מידות: לחיצה על רכיב מציגה מידות ומרחקים'],
      ['measure', '📏', 'מדידה: נצמד לפינות / אמצע / קצוות, מציג קו ישיר + פירוק לצירי הבית X / Y / Z'],
      ['walk', '🚶', 'הליכה בגובה עיניים'],
    ];
    for (const [id, icon, title] of tools) {
      tb.append(h('button', { 'data-tool': id, title, onclick: () => id === 'walk' ? (app.nav.walking ? app.nav.stopWalk() : app.nav.startWalk()) : app.setTool(id) }, icon));
    }
    tb.querySelector('[data-tool="measure"]').addEventListener('click', () => { if (app.activeTool === 'measure' && !this.isMobile()) this.openTab('tools'); });
    // 📝 = quick access to edit mode (Avihai 11.11): click an element -> all its data + write a correction note; again = exit.
    // A note at a free point stays in "בקרה ← הערות". The section tool is in "תצוגה ← חתך" (no toolbar button).
    tb.insertBefore(h('button', { 'data-k': 'edit', title: 'מצב עריכה: לחיצה על אלמנט – כל המידע + כתיבת הערה / תיקון (לחיצה נוספת – יציאה)', onclick: () => {
      const on = app.store.get().mode === 'edit'; app.store.set({ mode: on ? 'view' : 'edit' }, { label: 'mode' });
      if (!on) this.openTab('fixes', !this.isMobile());
    } }, '📝'), tb.querySelector('[data-tool="walk"]'));
    app.store.on((st) => document.querySelector('#toolbar [data-k="edit"]')?.classList.toggle('on', st.mode === 'edit'));
    // view buttons: in a group that folds behind ⋯ on a phone (review 13.11.2026 – nine 40 px buttons filled the screen height)
    const more = h('div', { class: 'tb-more' });
    tb.append(h('button', { 'data-k': 'more', title: 'עוד כלי תצוגה: מבט כללי, מבט על, תוכנית, מפה, תוויות', onclick: () => {
      const on = !document.body.classList.contains('tb-open'); document.body.classList.toggle('tb-open', on);
      tb.querySelector('[data-k="more"]').classList.toggle('on', on);
    } }, '⋯'), more);
    more.append(h('button', { title: 'מבט כללי', onclick: () => app.nav.goTo(app.nav.viewpoints()[0]) }, '⌂'));
    more.append(h('button', { title: 'מבט על', onclick: () => app.nav.goTo(app.nav.viewpoints()[1]) }, '⊙'));
    // plan view (Avihai 13.11.2026): straight down, no perspective – walls are lines, for furniture planning
    more.append(h('button', { 'data-k': 'plan', title: 'מבט תוכנית: ישר מלמעלה בזווית 90°, בלי פרספקטיבה, הקירות לאורך המסך (לחיצה נוספת – יציאה)', onclick: () => app.nav.planView() }, '▣'));
    const setMap = (on) => { const q = app.store.get().quality; app.store.set({ quality: { ...q, minimap: on } }, { label: 'minimap' }); };
    more.append(h('button', { 'data-k': 'minimap', title: 'מפה קטנה: הצגה / הסתרה', onclick: () => setMap(app.store.get().quality.minimap === false) }, '🗺'));
    // colour by element kind (Avihai 11.12.2026): slabs lighter, columns burgundy, beams blue – or all one plain concrete
    const KC = app.display.framing.kindColors;
    if (KC) {
      const kcTitle = 'צבע לפי סוג: ' + (KC.legend || []).map(([t]) => t).join(', ') + ' – לחיצה: הכול בטון אחיד / חזרה לצבעים';
      more.append(h('button', { 'data-k': 'kindColors', title: kcTitle, onclick: () => {
        const q = app.store.get().quality, on = q.kindColors === false;
        app.store.set({ quality: { ...q, kindColors: on } }, { label: 'kindColors' });
        this.toast(on ? 'צבע לפי סוג: ' + (KC.legend || []).map(([t, c]) => t).join(' · ') : 'כל הבטון בגוון אחיד');
      } }, '🎨'));
      more.lastChild.classList.toggle('on', app.store.get().quality.kindColors !== false);
      app.store.on((st) => document.querySelector('#toolbar [data-k="kindColors"]')?.classList.toggle('on', st.quality.kindColors !== false));
    }
    // labels: of the current step -> all -> none
    more.append(h('button', { 'data-k': 'labels', title: 'תוויות: של השלב הנוכחי / כל התוויות / בלי', onclick: () => {
      const q = app.store.get().quality; const mode = !q.labels ? 'step' : (q.labelMode || 'step') === 'step' ? 'all' : 'off';
      app.store.set({ quality: { ...q, labels: mode !== 'off', labelMode: mode === 'off' ? (q.labelMode || 'step') : mode } }, { label: 'labels' });
      this.toast({ step: 'תוויות: רק של השלב הנוכחי (+ האלמנט שנבחר)', all: 'תוויות: הכול', off: 'בלי תוויות' }[mode]);
    } }, '🏷'));
    // a view button chosen on a phone folds the group again
    more.addEventListener('click', () => { if (this.isMobile?.()) { document.body.classList.remove('tb-open'); tb.querySelector('[data-k="more"]').classList.remove('on'); } });
    document.getElementById('minimapClose')?.addEventListener('click', () => setMap(false));
    this.buildMeasureBar();
  }
  // floating bar of the measuring tool (only while it is active): snap, ortho, axes, undo point, clear, done
  buildMeasureBar() {
    const { app } = this; const m = () => app.tools.measure;
    // icon + text (the text is hidden on a phone, so the bar fits in one row)
    const lb = (icon, text) => [h('span', { class: 'i' }, icon), h('span', { class: 't' }, text)];
    const tg = (k, icon, text, title) => h('button', { 'data-o': k, title, onclick: () => { m().setOpt(k, !m().opts[k]); } }, lb(icon, text));
    this.measureBar = h('div', { id: 'measurebar', class: 'hidden' },
      tg('snap', '🧲', 'הצמדה', 'הצמדה לפינה ■ / אמצע ▲ / קצה ◆ (כבוי = נקודה חופשית על המשטח)'),
      tg('ortho', '⊾', 'אורתו', 'אורתו (F8): הנקודה השנייה ננעלת לציר הקרוב – X / Y / Z'),
      tg('track', '∥', 'מעקב', 'מעקב צירים: נקודה חופשית קרובה לציר (עד 3°) ננעלת עליו – אורך / רוחב / גובה'),
      h('button', { 'data-box': 1, title: 'מידות אלמנט: לחיצה על קיר / קורה / רצפה – אורך × רוחב × גובה בכיוון האלמנט (גם Shift+לחיצה)', onclick: () => { m().boxMode = !m().boxMode; this.syncMeasureBar(); } }, lb('📦', 'אלמנט')),
      h('div', { class: 'seg small', title: 'צירי הפירוק: כיוון האלמנט שנלחץ (קיר בכל זווית), צירי הבית או רשת ITM' },
        h('button', { 'data-ax': 'element', onclick: () => { m().setOpt('axes', 'element'); m().redraw(); } }, 'אלמנט'),
        h('button', { 'data-ax': 'house', onclick: () => { m().setOpt('axes', 'house'); m().redraw(); } }, 'בית'),
        h('button', { 'data-ax': 'itm', onclick: () => { m().setOpt('axes', 'itm'); m().redraw(); } }, 'ITM')),
      h('button', { title: 'ביטול הנקודה הראשונה (Esc)', onclick: () => m().undoPoint() }, lb('↶', 'נקודה')),
      h('button', { title: 'מחיקת כל המדידות', onclick: () => m().clearAll() }, lb('🗑', 'נקה')),
      h('button', { title: 'סיום מדידה', onclick: () => app.setTool('inspect') }, lb('✓', 'סיום')));
    this.$('viewport').append(this.measureBar);
  }
  syncMeasureBar() {
    const m = this.app.tools.measure; if (!this.measureBar || !m) return;
    this.measureBar.classList.toggle('hidden', this.app.activeTool !== 'measure');
    document.body.classList.toggle('measuring', this.app.activeTool === 'measure');
    this.measureBar.querySelectorAll('[data-o]').forEach(b => b.classList.toggle('on', !!m.opts[b.dataset.o]));
    this.measureBar.querySelectorAll('[data-ax]').forEach(b => b.classList.toggle('on', m.opts.axes === b.dataset.ax));
    this.measureBar.querySelector('[data-box]')?.classList.toggle('on', !!m.boxMode);
  }
  setActiveTool(id) { document.querySelectorAll('#toolbar [data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === id)); this.syncMeasureBar(); }
  setWalkUI(on) {
    document.body.classList.toggle('walking', on);
    document.querySelector('#toolbar [data-tool="walk"]')?.classList.toggle('on', on);
    if (!this.walkSpeedBar) {
      const C = this.app.display.camera;
      this.walkSpeedBar = h('div', { id: 'walkspeed', class: 'seg small', title: 'מהירות הליכה (מקשים 1 / 2 / 3)' },
        (C.walkSpeeds_mps || []).map((v, i) => h('button', { 'data-i': i, onclick: () => this.app.nav.setSpeed(i) }, `${C.walkSpeedLabels?.[i] || i + 1}`)));
      // field of view: human / wide / very wide (the mouse wheel in between) – to see more of a narrow room from the same point
      this.walkSpeedBar.append(h('span', { class: 'wfov-sep' }, '👁'), ...(C.walkFovs_deg || []).map((f, i) => h('button', { 'data-fov': f, title: `זווית ראייה ${f}° (גלגלת – בין ${C.walkFovRange_deg?.join('° ל-')}°)`, onclick: () => this.app.nav.setWalkFov(f) }, C.walkFovLabels?.[i] || `${f}°`)),
        this.walkFovVal = h('small', { class: 'wfov-val' }));
      document.getElementById('viewport').append(this.walkSpeedBar);
    }
    this.syncWalkSpeed();
  }
  syncWalkSpeed() {
    const i = this.app.store.get().quality.walkSpeed ?? 1;
    this.walkSpeedBar?.querySelectorAll('button[data-i]').forEach(b => b.classList.toggle('on', +b.dataset.i === i));
    const f = this.app.nav?.walkFov?.();
    this.walkSpeedBar?.querySelectorAll('button[data-fov]').forEach(b => b.classList.toggle('on', +b.dataset.fov === f));
    if (this.walkFovVal && f != null) this.walkFovVal.textContent = `${f}°`;
  }

  // ---------------- side panel with tabs ----------------
  // Panel (Avihai 11.11): main button -> sub-topic -> its list. Tab ids are unchanged, so openTab('fixes' / 'sun' / 'tools' …)
  // keeps working from anywhere and selects the right main button.
  buildPanel() {
    const p = this.$('panel');
    this.sections = [
      // one control center for everything that shows / hides (Avihai 12.12.2026) – the old layers / floors tabs and the bottom bar live in it
      { id: 'layers', icon: '▦', label: 'מרכז תצוגה', tabs: [['control', 'מרכז תצוגה']] },
      { id: 'view', icon: '🛠', label: 'כלים', tabs: [['sun', 'שמש וצל'], ['section', 'חתך אנכי'], ['nav', 'ניווט'], ['settings', 'הגדרות']] },
      { id: 'review', icon: '📋', label: 'בקרה', tabs: [['fixes', 'תיקונים לקלוד'], ['notes', 'הערות'], ['tools', 'מדידה'], ['rebar', 'ביקורת ברזל']] },
      { id: 'data', icon: '📊', label: 'נתונים', tabs: [['quantities', 'כמויות'], ['finishes', 'טיח, איטום וריצוף'], ['tiling', 'סדנת ריצוף'], ['electric', 'חשמל']] },
    ];
    // a panel_* added later and not placed above shows under "נתונים" (it never disappears)
    const placed = new Set(this.sections.flatMap(x => x.tabs.map(t => t[0])));
    for (const k of ['layers', 'floors']) placed.add(k);   // inside the control center
    for (const k of Object.getOwnPropertyNames(Object.getPrototypeOf(this))) if (k.startsWith('panel_') && !placed.has(k.slice(6))) this.sections[3].tabs.push([k.slice(6), k.slice(6)]);
    this.tabs = this.sections.flatMap(x => x.tabs);
    try { this.lastTab = JSON.parse(localStorage.getItem('panelTabs') || '{}'); } catch { this.lastTab = {}; }
    this.mainBar = h('nav', { class: 'mainbar' }, this.sections.map(x => h('button', { 'data-sec': x.id, title: x.tabs.map(t => t[1]).join(' · '),
      onclick: () => this.openTab(this.lastTab[x.id] && x.tabs.some(t => t[0] === this.lastTab[x.id]) ? this.lastTab[x.id] : x.tabs[0][0]) }, h('span', { class: 'i' }, x.icon), h('span', {}, x.label))));
    this.tabBar = h('nav', { class: 'tabs subtabs' });
    this.body = h('div', { class: 'panel-body' });
    this.wideBtn = h('button', { class: 'small', title: 'הרחבה / כיווץ של הפאנל', onclick: () => this.setPanel(this.panelOpen(), !document.body.classList.contains('panel-wide')) }, '⇤');
    const head = h('div', { class: 'panel-head' }, h('b', {}, 'פאנל'), this.wideBtn,
      h('button', { class: 'small', title: 'סגירת הפאנל', onclick: () => this.setPanel(false) }, '✕'));
    p.append(head, this.mainBar, this.tabBar, this.body);
    let saved = {}; try { saved = JSON.parse(localStorage.getItem('panelState') || '{}'); } catch {}
    this.isMobile = () => window.matchMedia('(max-width: 760px)').matches;
    this.setPanel(this.isMobile() ? false : saved.open !== false, !!saved.wide, false);
    this.openTab(this.tab, false);
  }
  sectionOf(id) { return this.sections.find(x => x.tabs.some(t => t[0] === id)) || this.sections[0]; }
  panelOpen() { return this.isMobile() ? document.body.classList.contains('panel-open') : !document.body.classList.contains('panel-closed'); }
  togglePanel() { this.setPanel(!this.panelOpen()); }
  setPanel(open, wide = document.body.classList.contains('panel-wide'), persist = true) {
    const b = document.body.classList;
    b.toggle('panel-open', open); b.toggle('panel-closed', !open); b.toggle('panel-wide', wide);
    this.wideBtn.textContent = wide ? '⇥' : '⇤';
    this.wideBtn.title = wide ? 'כיווץ הפאנל' : 'הרחבת הפאנל';
    this.$('panelToggle')?.classList.toggle('on', open);
    if (persist) try { localStorage.setItem('panelState', JSON.stringify({ open, wide })); } catch {}
    const rs = () => window.dispatchEvent(new Event('resize'));
    requestAnimationFrame(rs); setTimeout(rs, 260);
  }
  openTab(id, show = true) {
    if (id === 'layers' || id === 'floors') id = 'control';
    this.tab = id;
    const sec = this.sectionOf(id);
    this.lastTab[sec.id] = id; try { localStorage.setItem('panelTabs', JSON.stringify(this.lastTab)); } catch {}
    this.mainBar.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.sec === sec.id));
    this.tabBar.replaceChildren(...(sec.tabs.length > 1 ? sec.tabs.map(([t, label]) => h('button', { 'data-tab': t, class: t === id ? 'on' : '', onclick: () => this.openTab(t) }, label)) : []));
    this.tabBar.classList.toggle('hidden', sec.tabs.length < 2);
    this.stageBox?.classList.toggle('hidden', id !== 'control');
    if (show && !this.panelOpen()) this.setPanel(true);
    this.refreshPanel();
  }
  refreshPanel(only) {
    if (only === 'layers' || only === 'floors') only = 'control';
    if (only && only !== this.tab) return;
    // a slider being dragged in the panel (transparency) is not rebuilt under the finger – every move used to replace it and the drag
    // stopped after one step (Avihai 13.12.2026: "יש פה משהו לא תקין"); the panel is rebuilt once the finger is lifted
    if (!this._dragHook) {
      this._dragHook = true;
      this.body.addEventListener('pointerdown', (e) => { if (e.target.matches?.('input[type=range]')) this._drag = true; }, true);
      const up = () => { if (!this._drag) return; this._drag = false; if (this._dragPend) { this._dragPend = false; this.refreshPanel(); } };
      window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    }
    if (this._drag) { this._dragPend = true; return; }
    const fn = this['panel_' + this.tab];
    const scroll = this.body.scrollTop;
    this.body.replaceChildren(fn ? fn.call(this) : h('div'));
    this.body.scrollTop = scroll;
  }

  // ---------------- one control center (Avihai 12.12.2026) ----------------
  // "אין לי מרכז בקרה אחד... לפי סדר כרונולוגי": every switch that hides or shows something is here and nowhere else –
  // what is hidden now (with one "show everything"), the views (remembered: the model opens the way you left it),
  // the construction-step timeline, the wall-height cut, the floors, and every layer under the step it is built in.
  layerSteps() {
    if (this._lsteps) return this._lsteps;
    const m = {};
    for (const it of this.app.registry.items) { const L = it.tags.layer, f = this.app.registry.range(it.tags)[0]; if (L && f >= 0 && (m[L] == null || f < m[L])) m[L] = f; }
    // layers built only when first switched on (registry.defer – plaster, tiling, cladding…) have no components yet: their step comes
    // from layers.json buildStep, so their switch is in the list before they are built (13.12.2026: those switches were missing)
    for (const g of this.app.data.layers.groups) for (const l of g.layers) if (l.buildStep && m[l.id] == null) { const i = this.app.registry.stepById(l.buildStep); if (i >= 0) m[l.id] = i; }
    return (this._lsteps = m);
  }
  envIds() { return (this.app.data.layers.groups.find(g => g.id === 'environment')?.layers || []).map(l => l.id); }
  // the reasons something is hidden right now, each with the patch that undoes it
  hiddenNow(s = this.app.store.get()) {
    const { app } = this; const seq = app.data.tags.sequence, last = seq.length - 1, R = [];
    const FL = (id) => app.data.tags.floors.find(f => f.id === id)?.label || id;
    if (s.stageIndex < last) R.push({ k: 'stage', t: `ציר הבנייה עומד על שלב ${s.stageIndex + 1} "${seq[s.stageIndex]?.label}" – מה שנבנה אחריו לא מוצג`, b: 'עד הסוף', p: { stageIndex: last } });
    if (s.systemFilter) R.push({ k: 'sys', t: 'מצב "רק שלד": אינסטלציה, חשמל, גמרים ופיתוח לא מוצגים', b: 'בטל', p: { systemFilter: null } });
    const sec = s.section || {};
    if (sec.hOn) R.push({ k: 'cut', t: `חתך בגובה קיר בקומה "${FL(sec.wFloor || 'ground')}" – מה שמעל הגובה ${app.coords.fmtRel(sec.hLevel)} חתוך${sec.hideBeams === true ? ', והקורות של הקומה החתוכה מוסתרות' : ''}`, b: 'בטל חתך', p: { section: { ...sec, hOn: false } } });
    if (sec.vOn) R.push({ k: 'vcut', t: 'חתך אנכי פעיל – חצי מהמודל חתוך', b: 'בטל חתך', p: { section: { ...sec, vOn: false } } });
    const fo = Object.entries(s.floors).filter(([, f]) => f.visible === false), ft = Object.entries(s.floors).filter(([, f]) => (f.opacity ?? 1) < 0.999),
      fc = Object.entries(s.floors).filter(([, f]) => f.ceiling === false), fs = Object.entries(s.floors).filter(([, f]) => f.slab === false);
    const parts = Object.values(s.partOpacity || {}).some(v => v < 0.999);
    if (fo.length || ft.length || fc.length || fs.length || parts) {
      const t = [fo.length && `מוסתרות: ${fo.map(([k]) => FL(k)).join(', ')}`, ft.length && `שקופות: ${ft.map(([k]) => FL(k)).join(', ')}`,
        fc.length && `בלי תקרה: ${fc.map(([k]) => FL(k)).join(', ')}`, fs.length && `בלי רצפה: ${fs.map(([k]) => FL(k)).join(', ')}`, parts && 'חלקי מגרש שקופים'].filter(Boolean).join(' · ');
      R.push({ k: 'floors', t: 'קומות – ' + t, b: 'החזר', p: { floors: Object.fromEntries(Object.entries(s.floors).map(([k, f]) => [k, { ...f, visible: true, opacity: 1, ceiling: true, slab: true }])), partOpacity: {} } });
    }
    const env = new Set(this.envIds()), D = app.defaults.layers, known = this.layerSteps();
    const name = (id) => app.data.layers.groups.flatMap(g => g.layers).find(l => l.id === id)?.label || id;
    const off = Object.keys(D).filter(id => D[id] && !env.has(id) && id in known && s.layers[id] === false);
    if (off.length) R.push({ k: 'layers', t: `${off.length} שכבות כבויות: ${off.slice(0, 5).map(name).join(', ')}${off.length > 5 ? ' ועוד' : ''}`, b: 'הדלק', p: { layers: { ...s.layers, ...Object.fromEntries(off.map(id => [id, true])) } } });
    // filters of the pipes (floor / findings severity) that are kept in the plumbing state – they hide pipes with no switch in sight
    const plf = Object.entries(s.plumbing?.floors || {}).filter(([, v]) => v === false).map(([k]) => app.data.plumbingDisplay?.floors?.[k] || k),
      pls = Object.values(s.plumbing?.severity || {}).some(v => v === false);
    if (plf.length || pls) R.push({ k: 'plf', t: `צנרת מסוננת: ${[plf.length && 'בלי ' + plf.join(', '), pls && 'חלק מממצאי הבדיקה מוסתרים'].filter(Boolean).join(' · ')}`, b: 'החזר', p: { plumbing: { ...s.plumbing, floors: {}, severity: {} } } });
    if (s.showHidden || s.plumbing?.xray) R.push({ k: 'xray', t: 'מצב צנרת: בטון וקרקע שקופים', b: 'בטל', p: { showHidden: false, ...(s.plumbing ? { plumbing: { ...s.plumbing, xray: false } } : {}) } });
    return R;
  }
  showAll() {
    const s = this.app.store.get(); const patch = {};
    for (const r of this.hiddenNow(s)) Object.assign(patch, r.p);
    if (Object.keys(patch).length) this.app.store.set(patch, { label: 'showAll' });
    this.toast('הכול מוצג – עד השלב האחרון, בלי חתך, כל הקומות והשכבות');
  }
  panel_control() {
    const { app } = this; const s = app.store.get(); const P = app.prefs;
    const seq = app.data.tags.sequence, last = seq.length - 1;
    const wrap = h('div', { class: 'cc' });
    // 1. what is hidden now
    const R = this.hiddenNow(s);
    wrap.append(h('div', { class: 'cc-hidden' + (R.length ? ' some' : '') },
      h('div', { class: 'cc-hhead' }, h('b', {}, R.length ? `מוסתר עכשיו (${R.length})` : '✓ כל הבית מוצג'),
        R.length ? h('button', { class: 'primary', onclick: () => this.showAll() }, '👁 הצג הכול') : ''),
      ...R.map(r => h('div', { class: 'cc-why' }, h('span', {}, r.t), h('button', { class: 'small', onclick: () => app.store.set(r.p, { label: 'show' }) }, r.b))),
      // the surroundings are never part of "show everything" (Avihai 12.12: "כבוי תמיד, רק אם אני אחליט להציג את הסביבה") – said here so
      // "כל הבית מוצג" is not read as "everything around it too"
      (() => { const E0 = this.envIds().filter(id => id !== 'northArrow'), on = E0.filter(id => s.layers[id] === true).length;
        return h('div', { class: 'muted cc-envnote' }, on ? `הסביבה מחוץ למגרש: ${on} שכבות דלוקות (בסעיף "סביבה ושכנים" למטה).` : 'הסביבה מחוץ למגרש כבויה: שכנים, בתים, עצים, מדרכות ורחוב. נדלקת רק מהסעיף "סביבה ושכנים" למטה, ו"הצג הכול" לא מדליק אותה.'); })()));
    // 2. views – the model opens the way you left it (prefs.last); "רק שלד" (a second press cancels it) and your saved views.
    // "show everything" is the one button in the box above – not repeated here (13.12.2026: no duplicate buttons)
    const views = h('div', { class: 'cc-views' },
      h('button', { class: s.systemFilter ? 'on' : '', title: s.systemFilter ? 'לחיצה – ביטול מצב שלד' : 'רק השלד, עד סוף השלד',
        onclick: () => s.systemFilter ? app.store.set({ systemFilter: null }, { label: 'skeleton' }) : app.store.set({ stageIndex: app.registry.stepById('skeletonEnd'), systemFilter: app.data.tags.skeletonSystems }, { label: 'skeleton' }) }, s.systemFilter ? '✓ רק שלד' : 'רק שלד'));
    if (P) {
      const vs = P.list();
      if (vs.length) views.append(h('select', { class: 'vsel', title: 'התצוגות ששמרת', onchange: (e) => { if (e.target.value) { P.use(e.target.value); this.refreshPanel(); } } },
        h('option', { value: '' }, 'התצוגות שלי…'), vs.map(v => h('option', { value: v.id, selected: v.id === P.current }, v.name))));
      views.append(h('button', { title: 'שמירת מה שמוצג עכשיו בשם', onclick: async () => { const n = await askText('שם לתצוגה', 'התצוגה שלי'); if (n?.trim()) { P.save(n.trim(), true, false); this.toast(`"${n.trim()}" נשמרה`); this.refreshPanel(); } } }, '💾'));
    }
    wrap.append(h('div', { class: 'cc-sec' }, h('h4', {}, 'תצוגה'), views, h('div', { class: 'muted' }, 'המודל נפתח בדיוק כמו שהשארת אותו.')));
    // a group stays open / closed as he left it – a click inside never closes it (Avihai 12.12: "תשאיר פתוח עד שאני מחליט לסגור")
    const keep = (key, el, dflt) => { const o = this.ccOpen ||= new Map(); el.open = o.has(key) ? o.get(key) : !!dflt; el.addEventListener('toggle', () => o.set(key, el.open)); return el; };
    // 3. view modes – floors, the ceiling over the top floor, transparency. Modes switch no layer: every layer has one switch below
    wrap.append(keep('modes', h('details', { class: 'cc-sec cc-modes' }, h('summary', {}, 'מצבי תצוגה: קומות, תקרה ושקיפות'), this.viewModes()), R.some(r => r.k === 'floors')));
    // 4. layers – each one in exactly one place (Avihai 13.12.2026: "תמצא כל מה שמכבה את אותם דברים... מה שיש בתוך המגרש ביחד
    // ומה שיש מחוץ למגרש יהיה בקטגוריה משלו, של סביבה ושכנים"):
    //   the house by construction step · inside the plot (soil, walls, garden, entrance – never turned off with the surroundings) ·
    //   surroundings and neighbours (outside the plot) · marks for checking · lines and labels · the older sewer display
    const PR = app.proposals;
    const known = this.layerSteps(), env = new Set(this.envIds());
    const MARKS = ['ownerChanges', 'attentionMarks', 'plFindings', 'plProposal'],
      LINES = ['plotBoundary', 'buildingLines', 'plannedHeights', 'pavedEntries', 'surveyPoints2025', 'surveyPoints2023', 'roomLabels', 'northArrow'],
      OLD = ['sewagePipes', 'sewageManholes', 'drainChambers'],
      PLOT = ['topoExisting2025', 'existingOverlay', 'earthworks', 'backfill', 'perimeterFootings', 'perimeterWalls', 'claddingStone', 'pillar',
        'topoPlanned', 'gardenFill', 'gardenBase', 'gardenTurf', 'gateApron', 'electricCabinet'],
      apart = new Set([...MARKS, ...LINES, ...OLD, ...PLOT]);
    // a layer built only when first switched on has no components yet – it is listed all the same (its switch builds it)
    const listed = (l) => l.id in known || env.has(l.id) || LINES.includes(l.id) || PLOT.includes(l.id);
    const all = app.data.layers.groups.filter(g => g.implemented).flatMap(g => g.layers.filter(l => l.implemented !== false && listed(l)).map(l => ({ ...l, g: g.id })));
    const setL = (patch) => app.store.set({ layers: { ...app.store.get().layers, ...patch } }, { label: 'layer' });
    const row = (l, extra) => {
      const on = s.layers[l.id] !== false, its = app.registry.items.filter(i => i.tags.layer === l.id);
      const dark = on && its.length && !its.some(i => i.object.visible);
      // the plumbing proposal also needs the plumbing module's own "with proposal" mode – one switch does both
      const ch = (v) => l.id === 'plProposal' ? app.store.set({ layers: { ...app.store.get().layers, plProposal: v }, plumbing: { ...(app.store.get().plumbing || {}), proposal: v } }, { label: 'layer' }) : setL({ [l.id]: v });
      return h('label', { class: 'row lrow' + (on ? ' on' : '') }, h('input', { type: 'checkbox', checked: on, onchange: (e) => ch(e.target.checked) }),
        h('span', {}, l.label), extra || '', dark ? h('small', { class: 'cc-dark', title: 'דלוקה אבל לא נראית – ראה "מוסתר עכשיו" למעלה' }, '⚠ לא נראית') : '');
    };
    const box = h('div', { class: 'cc-sec' }, h('h4', {}, 'הבית – שכבות לפי סדר הבנייה'));
    seq.forEach((st, i) => {
      const L = all.filter(l => !env.has(l.id) && !apart.has(l.id) && known[l.id] === i); if (!L.length) return;
      const n = L.filter(l => s.layers[l.id] !== false).length, future = i > s.stageIndex;
      const d = h('details', { class: 'cc-step' + (future ? ' future' : '') + (n < L.length ? ' part' : '') },
        h('summary', {}, h('span', {}, `${i + 1}. ${st.label}`), h('small', {}, future ? 'עוד לא נבנה בשלב שנבחר' : `${n}/${L.length}`),
          h('button', { class: 'small', onclick: (e) => { e.preventDefault(); setL(Object.fromEntries(L.map(l => [l.id, n < L.length]))); } }, n < L.length ? 'הדלק הכול' : 'כבה הכול')),
        ...L.map(l => row(l)));
      box.append(keep('step:' + st.id, d, i === s.stageIndex));
    });
    // a master switch over a set of layers (on = every one of them on)
    const master = (ids, label, isOn, cls = '') => h('label', { class: 'row lrow cc-envsw ' + cls + (isOn(ids) ? ' on' : '') }, h('input', { type: 'checkbox', checked: isOn(ids),
      onchange: (e) => setL(Object.fromEntries(ids.map(id => [id, e.target.checked]))) }), h('span', {}, label));
    // inside the plot: everything on lot 5187 outside the house, together, in the order it is built – the surroundings switch never touches it
    const PL = all.filter(l => PLOT.includes(l.id)).sort((a, b) => (known[a.id] ?? 0) - (known[b.id] ?? 0));
    let plot = '';
    if (PL.length) {
      const D = app.defaults.layers, main = PL.filter(l => D[l.id] !== false).map(l => l.id);   // the comparison overlay (off by default) is not part of "all"
      const allOnD = (ids) => ids.every(id => s.layers[id] !== false);
      const stepTag = (l) => known[l.id] != null ? h('small', { class: 'cc-stepno', title: seq[known[l.id]]?.label }, `שלב ${known[l.id] + 1}`) : '';
      plot = h('div', { class: 'cc-sec cc-plot' }, h('h4', {}, 'בתוך המגרש'),
        master(main, 'כל מה שבתוך המגרש: קרקע, חומות, גינה, כניסה ופילר', allOnD),
        h('div', { class: 'muted' }, 'לא נכבה כשמכבים את הסביבה. כל שכבה לפי השלב שבו היא נבנית.'),
        keep('plot', h('details', { class: 'cc-step' }, h('summary', {}, h('span', {}, 'פירוט: מה יש בתוך המגרש'), h('small', {}, `${PL.filter(l => s.layers[l.id] !== false).length}/${PL.length}`)),
          ...PL.map(l => row(l, stepTag(l)))), false));
    }
    // surroundings and neighbours (outside the plot) – off at every open and never turned on by "show everything" (Avihai 12.12)
    const E = all.filter(l => env.has(l.id) && l.id !== 'northArrow');
    let env2 = '';
    if (E.length) {
      const has = (ids) => ids.filter(id => E.some(l => l.id === id));
      const SW = [['שכנים: מפלס הקרקע שלהם והחומות שלהם', ['neighborLots', 'neighborFences']],
        ['בתי השכנים (גיליון 04)', ['neighborSheet04', 'neighborParking', 'neighborEntrances']],
        ['עצים ושיחים (חצרות השכנים והרחוב)', ['neighborTrees']],
        ['רחוב ומדרכות: ריצוף, אבני שפה, תאורה, חניות', ['frontStreet', 'street', 'streetFurniture']],
        ['קווים ותוויות: גבולות, קווי בניין, מספרי מגרשים, קווי גובה', ['neighborLotLines', 'neighborBuildingLines', 'neighborLabels', 'contextParcels', 'contours', 'streetHeightOutline', 'frontStreetProfile', 'itmGrid']]]
        .map(([t, ids]) => [t, has(ids)]).filter(([, ids]) => ids.length);
      const allOn = (ids) => ids.length && ids.every(id => s.layers[id] === true), someOn = (ids) => ids.some(id => s.layers[id] === true);
      const sw = ([label, ids]) => h('label', { class: 'row lrow cc-envsw' + (allOn(ids) ? ' on' : '') }, h('input', { type: 'checkbox', checked: allOn(ids),
        onchange: (e) => setL(Object.fromEntries(ids.map(id => [id, e.target.checked]))) }), h('span', {}, label), someOn(ids) && !allOn(ids) ? h('small', {}, 'חלקי') : '');
      const swIds = SW.flatMap(([, ids]) => ids), anyOn = E.some(l => s.layers[l.id] === true);
      env2 = h('div', { class: 'cc-sec cc-env' }, h('h4', {}, 'סביבה ושכנים (מחוץ למגרש)'),
        h('label', { class: 'row lrow cc-envsw cc-master' + (anyOn ? ' on' : '') }, h('input', { type: 'checkbox', checked: anyOn,
          // off = everything outside the plot (also the other house displays in the list below); on = the five switches here
          onchange: (e) => setL(Object.fromEntries((e.target.checked ? swIds : E.map(l => l.id)).map(id => [id, e.target.checked]))) }), h('span', {}, anyOn ? 'כל הסביבה (לחיצה מכבה הכול)' : 'כל הסביבה')),
        ...SW.map(sw),
        h('div', { class: 'muted' }, 'כבויים בכל פתיחה של המודל, וגם אחרי בחירת תצוגה שמורה. נדלקים רק כשאתה מסמן כאן.'),
        keep('env-detail', h('details', { class: 'cc-step env' }, h('summary', {}, h('span', {}, 'פירוט שכבות הסביבה'), h('small', {}, `${E.filter(l => s.layers[l.id] === true).length}/${E.length}`)), ...E.map(l => row(l))), false));
    }
    // marks for checking (not built): your changes waiting for the architect, sheet contradictions, plumbing findings, plumbing proposal
    const MK = all.filter(l => MARKS.includes(l.id));
    const marks = h('div', { class: 'cc-sec' }, h('h4', {}, 'סימונים לבדיקה (לא נבנים)'),
      PR?.list.length ? h('label', { class: 'row lrow' + (s.proposals ? ' on' : '') }, h('input', { type: 'checkbox', checked: !!s.proposals, onchange: (e) => PR.setMode(e.target.checked) }),
        h('span', {}, `השינויים שלך שממתינים לאדריכל, באדום (${PR.pending().length})`)) : '', ...MK.map(l => row(l)));
    // lines, levels and labels of lot 5187 (drawn, not built)
    const LN = all.filter(l => LINES.includes(l.id));
    const lines = LN.length ? keep('lines', h('details', { class: 'cc-step' }, h('summary', {}, h('span', {}, 'קווים, גבהים ותוויות של המגרש'), h('small', {}, `${LN.filter(l => s.layers[l.id] !== false).length}/${LN.length}`)), ...LN.map(l => row(l))), false) : '';
    // the older sewer display duplicates the plumbing layers above – kept, off, in one closed list
    const OL = all.filter(l => OLD.includes(l.id));
    const old = OL.length ? keep('old', h('details', { class: 'cc-step' }, h('summary', {}, h('span', {}, 'תצוגה קודמת של הביוב (כפולה לצנרת, כבויה)'), h('small', {}, `${OL.filter(l => s.layers[l.id] !== false).length}/${OL.length}`)),
      ...OL.map(l => { const r = row(l); r.querySelector('span').textContent = l.label.replace(/\s*\(תצוגה קודמת\)$/, ''); return r; })), false) : '';
    wrap.append(box, plot, env2, marks, lines, old);
    return wrap;
  }

  // Layers (Avihai 11.11): a button per domain; clicking it shows below it what is on / off in that domain, with the domain's
  // "all / none / only this" at the top of its list. Saved views on one row ("שמור תצוגה" = the view the model opens with).
  // A layer can be moved to "מוסתרות" or removed from this viewer's model (⋯); a layer added later is off and marked "חדש".
  panel_layers() {
    const { app } = this; const s = app.store.get(); const P = app.prefs;
    const colors = Object.fromEntries(app.data.tags.systems.map(x => [x.id, x.color]));
    const setLayers = (patch, label = 'layers') => app.store.set({ layers: { ...app.store.get().layers, ...patch } }, { label });
    const hidden = (id) => !!P?.hidden(id);
    // a layer that is on but shows nothing (Avihai 14.11.2026 – "דלוק ולא רואים"): why – its floor hidden, the construction
    // step slider before its step, or a system filter – and the patch that brings it back
    const blocked = (id, st = app.store.get()) => {
      const its = app.registry.items.filter(i => i.tags.layer === id); if (!its.length || its.some(i => i.object.visible)) return null;
      const why = [], patch = {};
      const fl = [...new Set(its.map(i => i.tags.floor))].filter(f => st.floors[f] && st.floors[f].visible === false);
      if (fl.length) { why.push('הקומה ' + fl.map(f => `"${app.data.tags.floors.find(x => x.id === f)?.label || f}"`).join(', ') + ' מוסתרת'); patch.floors = { ...st.floors, ...Object.fromEntries(fl.map(f => [f, { ...st.floors[f], visible: true }])) }; }
      const from = Math.min(...its.map(i => app.registry.range(i.tags)[0]));
      if (st.stageIndex < from) { why.push(`סרגל השלבים לפני שלב "${app.data.tags.sequence[from]?.label || ''}"`); patch.stageIndex = app.data.tags.sequence.length - 1; }
      if (st.systemFilter && !its.some(i => st.systemFilter.includes(i.tags.system))) { why.push('מסנן מערכות פעיל'); patch.systemFilter = null; }
      return why.length ? { why, patch } : null;
    };
    const implLayers = (g) => g.implemented ? g.layers.filter(l => l.implemented !== false && !hidden(l.id)) : [];
    const groups = app.data.layers.groups.filter(g => implLayers(g).length);
    const waiting = app.data.layers.groups.filter(g => !implLayers(g).length && !g.layers.every(l => hidden(l.id)));
    const binned = app.data.layers.groups.flatMap(g => g.layers.filter(l => P?.isBinned(l.id)).map(l => ({ l, g })));
    const wrap = h('div', { class: 'layers' });
    // ---- saved views: one row ----
    if (P) {
      const vs = P.list(); const cur = vs.find(v => v.id === P.current);
      const sel = h('select', { class: 'vsel', title: 'תצוגות שמורות', onchange: (e) => { if (e.target.value) { P.use(e.target.value); this.refreshPanel('layers'); } } },
        h('option', { value: '' }, vs.length ? '— בחר תצוגה —' : 'אין תצוגות שמורות'),
        vs.map(v => h('option', { value: v.id, selected: v.id === P.current }, (P.p.start === v.id ? '★ ' : '') + v.name)));
      const saveNew = async () => {
        const n = await askText('שם לתצוגה (תיפתח כך בכל כניסה)', cur ? '' : 'התצוגה שלי'); if (!n?.trim()) return;
        P.save(n.trim(), !!this.viewWithStage, true); this.toast(`"${n.trim()}" נשמרה – המודל ייפתח בה`); this.refreshPanel('layers');
      };
      wrap.append(h('div', { class: 'vbar' }, sel,
        h('button', { class: 'primary', title: 'שמירת השכבות המסומנות כתצוגה – היא לא תתאפס ותיפתח בכניסה הבאה', onclick: saveNew }, '💾 שמור תצוגה'),
        cur ? h('button', { title: `עדכון "${cur.name}" לפי הסימון הנוכחי`, onclick: () => { P.update(cur.id); this.toast(`"${cur.name}" עודכנה`); } }, '⟳ עדכן') : '',
        h('details', { class: 'vmore' }, h('summary', { title: 'ניהול תצוגות' }, '⋯'),
          h('div', { class: 'vmenu' },
            h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: !!this.viewWithStage, onchange: (e) => { this.viewWithStage = e.target.checked; } }), 'לשמור גם את שלב הבנייה'),
            cur ? h('button', { class: 'small' + (P.p.start === cur.id ? ' on' : ''), onclick: () => { P.setStart(cur.id); this.refreshPanel('layers'); } }, P.p.start === cur.id ? '★ נפתחת בכניסה – ביטול' : '★ לפתוח בכניסה') : '',
            cur ? h('button', { class: 'small', onclick: async () => { const n = await askText('שם חדש', cur.name); if (n?.trim()) { P.rename(cur.id, n.trim()); this.refreshPanel('layers'); } } }, '✎ שינוי שם') : '',
            cur ? h('button', { class: 'small x', onclick: async () => { if (await askConfirm(`למחוק את "${cur.name}"?`, { ok: 'מחק', danger: true })) { P.remove(cur.id); P.current = null; this.refreshPanel('layers'); } } }, '🗑 מחיקה') : '',
            h('div', { class: 'muted' }, P.where === 'db' ? 'נשמר בחשבון שלך – בכל מכשיר.' : 'נשמר בדפדפן הזה.')))));
    }
    // ---- domain buttons ----
    const ids = [...groups.map(g => g.id), ...(binned.length ? ['__bin'] : [])];
    if (!ids.includes(this.domain)) { try { this.domain = localStorage.getItem('layerDomain'); } catch {} }
    if (!ids.includes(this.domain)) this.domain = groups.find(g => g.id === 'structure')?.id || ids[0];
    const pick = (id) => { this.domain = id; try { localStorage.setItem('layerDomain', id); } catch {} this.refreshPanel('layers'); };
    wrap.append(h('div', { class: 'domains' }, groups.map(g => {
      const L = implLayers(g), n = L.filter(l => s.layers[l.id] !== false).length, fresh = L.some(l => P?.isNew(l.id));
      return h('button', { class: 'dom' + (g.id === this.domain ? ' cur' : '') + (n === 0 ? ' none' : n < L.length ? ' part' : ' all'), title: g.label, onclick: () => pick(g.id) },
        h('i', { class: 'sw', style: `background:${colors[g.system] || '#888'}` }), h('span', { class: 'dl' }, g.short || g.label.replace(/\s*\(שלב \d+\)/, '').replace(/\s*[–(].*$/, '')), h('small', {}, `${n}/${L.length}`), fresh ? h('b', { class: 'newdot', title: 'יש שכבה חדשה' }) : '');
    }), binned.length ? h('button', { class: 'dom bin' + (this.domain === '__bin' ? ' cur' : ''), onclick: () => pick('__bin') }, h('span', { class: 'dl' }, 'מוסתרות'), h('small', {}, `${binned.length}`)) : ''));
    // ---- the chosen domain: its layers ----
    const box = h('div', { class: 'dbody' });
    if (this.domain === '__bin') {
      box.append(h('p', { class: 'muted' }, 'שכבות שהוצאו מהרשימות. הן כבויות במודל. "החזר" מחזיר את השכבה לתחום שלה.'),
        ...binned.map(({ l, g }) => h('div', { class: 'row lrow' }, h('span', {}, l.label, h('small', { class: 'muted' }, ` · ${g.label}`)),
          h('button', { class: 'small', onclick: () => { P.unbin(l.id); this.refreshPanel('layers'); } }, 'החזר'))));
    } else {
      const g = groups.find(x => x.id === this.domain); const L = implLayers(g);
      const all = groups.flatMap(implLayers);
      box.append(h('div', { class: 'dhead' }, h('b', {}, g.label),
        h('div', { class: 'btns' },
          h('button', { class: 'small', onclick: () => setLayers(Object.fromEntries(L.map(l => [l.id, true])), 'group') }, '☑ סמן הכול'),
          h('button', { class: 'small', onclick: () => setLayers(Object.fromEntries(L.map(l => [l.id, false])), 'group') }, '☐ נקה הכול'),
          h('button', { class: 'small', title: 'רק התחום הזה דלוק, כל השאר כבויים', onclick: () => setLayers(Object.fromEntries(all.map(l => [l.id, L.includes(l)])), 'solo') }, '◎ רק התחום הזה'))));
      // domain controls (no quantities / prices here – those are in "נתונים")
      if (g.id === 'environment' && app.environment) box.append(app.environment.panel());
      const pl = app.modules?.plumbing;
      if (['plumbing', 'sewage', 'drainage'].includes(g.id)) box.append(h('div', { class: 'btns' },
        pl?.toggle ? h('button', { class: pl.isOn?.() ? 'on' : '', title: 'כל שכבות הצנרת דלוקות, קרקע שקופה, בלי שלד וסביבה (לחיצה נוספת – חזרה)', onclick: () => pl.toggle() }, pl.isOn?.() ? '↩ חזרה לתצוגה רגילה' : '🔧 הצג את כל הצנרת') : '',
        h('button', { class: s.showHidden ? 'on' : '', title: 'צנרת מתחת לרצפות ובתוך הקירות (בטון שקוף למחצה)', onclick: () => app.store.set({ showHidden: !s.showHidden }, { label: 'xray' }) }, s.showHidden ? '✓ צנרת מוסתרת' : 'צנרת מוסתרת')));
      if (g.id === 'plumbing' && pl?.panel) box.append(pl.panel());
      else if (g.id !== 'environment' && app.modules?.[g.id]?.panel && !['finishes'].includes(g.id)) box.append(app.modules[g.id].panel());
      if (app.proposals && g.layers.some(l => l.id === 'ownerChanges')) box.append(h('div', { class: 'btns' }, h('span', { class: 'muted' }, 'הצעות לשינוי:'),
        h('div', { class: 'ocseg' }, h('button', { class: s.proposals ? '' : 'on', onclick: () => app.proposals.setMode(false) }, 'מצב תוכנית'),
          h('button', { class: s.proposals ? 'on' : '', onclick: () => app.proposals.setMode(true) }, 'מצב הצעות')),
        h('button', { class: 'small', onclick: () => this.openTab('notes') }, 'רשימת השינויים')));
      if (['plaster', 'tilingInterior', 'tilingExterior', 'waterproofingGroup'].includes(g.id) && app.modules?.finishes?.controls) box.append(app.modules.finishes.controls(g.id));
      const blk = {};
      for (const l of L) {
        const on = s.layers[l.id] !== false; const lblOff = !!(s.labelsOff || {})[l.id]; const fresh = P?.isNew(l.id);
        box.append(h('div', { class: 'row lrow' + (on ? ' on' : '') },
          h('label', {}, h('input', { type: 'checkbox', checked: on, onchange: (e) => { P?.markSeen(l.id); setLayers({ [l.id]: e.target.checked }, 'layer');
            if (e.target.checked) { const b = blocked(l.id); if (b) { app.store.set(b.patch, { label: 'layer' }); this.toast(`"${l.label}" לא נראתה (${b.why.join('; ')}) – תוקן`); this.refreshPanel('layers'); } } } }), l.label,
            fresh ? h('b', { class: 'newtag', title: 'שכבה שנוספה אחרי התצוגה השמורה – כבויה עד שתסמן' }, 'חדש') : ''),
          h('button', { class: 'tagbtn' + (lblOff ? ' off' : ''), title: lblOff ? 'הצג תוויות וקווי סימון' : 'הסתר תוויות וקווי סימון (הרכיבים נשארים)',
            onclick: () => app.store.set({ labelsOff: { ...(s.labelsOff || {}), [l.id]: !lblOff } }, { label: 'labels' }) }, '🏷'),
          P ? h('details', { class: 'lmore' }, h('summary', { title: 'הוצאה מהרשימה / מהמודל' }, '⋯'),
            h('div', { class: 'lmenu' },
              h('button', { class: 'small', onclick: () => { P.bin(l.id); this.toast(`"${l.label}" הועברה ל"מוסתרות"`); this.refreshPanel('layers'); } }, 'העבר ל"מוסתרות"'),
              h('button', { class: 'small x', onclick: async () => { if (await askConfirm(`להסיר את "${l.label}" מהמודל שלך? (הנתונים לא נמחקים – אפשר להחזיר ב"תצוגה ← הגדרות")`, { ok: 'הסר', danger: true })) { P.drop(l.id); this.refreshPanel('layers'); } } }, 'הסר מהמודל'))) : ''));
        const bl = on ? blocked(l.id, s) : null;
        if (bl) { const k = bl.why.join('; '), e = (blk[k] ||= { why: k, patch: {}, names: [] }); e.names.push(l.label); Object.assign(e.patch, bl.patch); }
      }
      // one note per reason, above the list (not one per row)
      const notes = Object.values(blk).map(e => h('div', { class: 'warn lblocked' }, `⚠ ${e.names.length === 1 ? `"${e.names[0]}" דלוקה` : `${e.names.length} שכבות דלוקות`} אבל לא נראות: ${e.why}. `,
        h('button', { class: 'small primary', onclick: () => { app.store.set(e.patch, { label: 'layer' }); this.refreshPanel('layers'); } }, 'להציג')));
      if (notes.length) { const first = box.querySelector('.lrow'); notes.forEach(n => first ? box.insertBefore(n, first) : box.append(n)); }
      if (L.some(l => P?.isNew(l.id))) box.append(h('button', { class: 'small', onclick: () => { P.markSeen(L.map(l => l.id)); this.refreshPanel('layers'); } }, 'סמן כנקרא (בלי "חדש")'));
    }
    wrap.append(box);
    // ---- all domains ----
    wrap.append(h('div', { class: 'btns lfoot' },
      h('button', { class: 'small', onclick: () => setLayers(Object.fromEntries(groups.flatMap(implLayers).map(l => [l.id, true]))) }, 'הצג הכול'),
      h('button', { class: 'small', onclick: () => setLayers(Object.fromEntries(Object.keys(s.layers).map(k => [k, false]))) }, 'הסתר הכול'),
      h('button', { class: 'small', onclick: () => { const d = structuredClone(app.defaults.layers); for (const k in d) if (hidden(k)) d[k] = false; app.store.set({ layers: d }, { label: 'layers' }); } }, 'ברירת מחדל'),
      h('button', { class: 'small', title: 'הצגת התוויות של כל השכבות', onclick: () => app.store.set({ labelsOff: {} }, { label: 'labels' }) }, '🏷 כל התוויות')),
      waiting.length ? h('p', { class: 'muted' }, 'בהכנה (עוד אין נתונים): ' + waiting.map(g => g.label).join(', ')) : '');
    return wrap;
  }

  // view modes (Avihai 13.12.2026: "קומות, תקרה, שקיפות... אתה הופך את זה למצבים"): how you look at the house – which floors, the
  // ceiling over the top floor shown, transparency. A mode switches no layer on or off (the old per-floor "רצפה" / "תקרה" ticks
  // duplicated the structure layers, and the "מגרש וסביבה" tick hid the garden together with the neighbours – both are gone)
  viewModes() {
    const { app } = this; const s = app.store.get();
    const B = app.data.tags.floors.filter(f => f.level != null).sort((a, b) => a.level - b.level);   // the house floors, bottom up
    const ids = B.map(f => f.id), site = app.data.tags.floors.filter(f => f.level == null).map(f => f.id);
    const vis = (id) => s.floors[id]?.visible !== false;
    const shown = ids.filter(vis), siteOn = site.every(vis);
    const upTo = siteOn && shown.length && shown.every((id, i) => id === ids[i]) ? shown[shown.length - 1] : null;   // a run from the bottom, with the plot
    const only = !siteOn && shown.length === 1 ? shown[0] : null;
    const topCut = Object.values(s.floors).some(f => f.ceiling === false);
    // one call sets the whole mode: which floors, every floor's "slab" back on, and the ceiling cut only over the top floor shown
    const setFloors = (visible, cut = topCut) => {
      const top = [...ids].reverse().find(id => visible(id));
      app.store.set({ floors: Object.fromEntries(Object.entries(app.store.get().floors).map(([k, f]) => [k, { ...f, visible: visible(k), slab: true, ceiling: !(cut && k === top) }])) }, { label: 'floorMode' });
    };
    const short = (f) => f.id === 'ground' ? 'קומת הקרקע' : f.label;
    const upBtn = (f, i) => h('button', { class: upTo === f.id ? 'on' : '', onclick: () => setFloors(k => site.includes(k) || (ids.indexOf(k) >= 0 && ids.indexOf(k) <= i)) },
      i === ids.length - 1 ? 'כל הקומות' : `עד ${short(f)}`);
    const onlyBtn = (f) => h('button', { class: only === f.id ? 'on' : '', onclick: () => setFloors(k => k === f.id) }, short(f));
    const op = (id) => s.floors[id]?.opacity ?? 1;
    const pct = (v) => `${Math.round(v * 100)}%`;
    const slider = (label, val, onv) => h('label', { class: 'row vm-op' }, h('span', {}, label),
      h('input', { type: 'range', min: 0.1, max: 1, step: 0.05, value: val, 'aria-label': 'שקיפות – ' + label, oninput: (e) => { e.target.nextSibling.textContent = pct(+e.target.value); onv(+e.target.value); } }),
      h('small', {}, pct(val)));
    const floorOp = (id) => (v) => { const F = app.store.get().floors; app.store.setCoalesced('floorOp' + id, { floors: { ...F, [id]: { ...F[id], opacity: v } } }); };
    const partOp = (id) => (v) => app.store.setCoalesced('partOp' + id, { partOpacity: { ...(app.store.get().partOpacity || {}), [id]: v } });
    // the plot's own parts that have their own transparency: the soil and the gardens (data/config/tags.json floors[site].parts)
    const parts = app.data.tags.floors.filter(f => f.level == null).flatMap(f => f.parts || []).filter(p => p.opacity !== false && !['neighbors', 'front'].includes(p.id));
    const anyOp = ids.some(id => op(id) < 0.999) || site.some(id => op(id) < 0.999) || Object.values(s.partOpacity || {}).some(v => v < 0.999);
    return h('div', { class: 'vm' },
      h('div', { class: 'vm-row' }, h('b', {}, 'קומות מלמטה'), h('div', { class: 'seg small' }, B.map(upBtn))),
      h('div', { class: 'vm-row' }, h('b', {}, 'רק קומה אחת'), h('div', { class: 'seg small' }, B.map(onlyBtn))),
      !upTo && !only ? h('div', { class: 'muted' }, 'עכשיו מוצגות: ' + (shown.map(id => B.find(f => f.id === id).label).join(', ') || 'אף קומה') + (siteOn ? ' והמגרש' : '') + '. "כל הקומות" מחזיר הכול.') : '',
      only ? h('div', { class: 'muted' }, 'במצב "רק קומה אחת" גם המגרש והסביבה מוסתרים.') : '',
      h('label', { class: 'row lrow' + (topCut ? ' on' : '') }, h('input', { type: 'checkbox', checked: topCut, onchange: (e) => setFloors(vis, e.target.checked) }),
        h('span', {}, 'בלי התקרה שמעל הקומה העליונה שמוצגת (מבט פנימה מלמעלה)')),
      h('div', { class: 'vm-row' }, h('b', {}, 'שקיפות'), anyOp ? h('button', { class: 'small', onclick: () => app.store.set({ floors: Object.fromEntries(Object.entries(app.store.get().floors).map(([k, v]) => [k, { ...v, opacity: 1 }])), partOpacity: {} }, { label: 'opacityReset' }) }, 'הכול אטום') : ''),
      ...B.map(f => slider(f.label, op(f.id), floorOp(f.id))),
      ...parts.map(p => slider(p.label.replace(/\s*\(.*\)$/, '').replace(/ – .*$/, ''), s.partOpacity?.[p.id] ?? 1, partOp(p.id))),
      h('div', { class: 'muted' }, 'השקיפות חוזרת לאטום בכל פתיחה של המודל.'));
  }

  panel_sun() {
    const { app } = this; const s = app.store.get(); const sun = s.sun;
    const pos = app.sun.last || {};
    const rs = app.sun.riseSet(sun.date);
    const d = new Date(sun.date + 'T12:00:00');
    const doy = Math.round((d - new Date(d.getFullYear(), 0, 1)) / 864e5) + 1;
    const setDate = (val) => { const dt = new Date(d.getFullYear(), 0, 1); dt.setDate(+val); const iso = dt.toLocaleDateString('sv-SE'); app.store.setCoalesced('sunDate', { sun: { ...app.store.get().sun, date: iso } }); };
    return h('div', {},
      h('p', { class: 'muted' }, `מיקום השמש מחושב לקואורדינטות המגרש (${app.coords.lat.toFixed(5)}°, ${app.coords.lon.toFixed(5)}°), שעון ישראל, צפון אמיתי.`),
      h('label', { class: 'col' }, `תאריך: ${d.toLocaleDateString('he-IL', { day: 'numeric', month: 'long', year: 'numeric' })}`,
        h('input', { type: 'range', min: 1, max: 365, value: doy, oninput: (e) => setDate(e.target.value) })),
      h('label', { class: 'col' }, `שעה: ${fmtMin(sun.minutes)}`,
        h('input', { type: 'range', min: 240, max: 1260, step: 5, value: sun.minutes, oninput: (e) => app.store.setCoalesced('sunTime', { sun: { ...app.store.get().sun, minutes: +e.target.value } }) })),
      h('div', { class: 'btns' },
        h('input', { type: 'date', value: sun.date, onchange: (e) => e.target.value && app.store.set({ sun: { ...sun, date: e.target.value } }, { label: 'sun' }) }),
        h('button', { onclick: () => { const n = new Date(); app.store.set({ sun: { ...sun, date: n.toLocaleDateString('sv-SE'), minutes: n.getHours() * 60 + n.getMinutes() } }, { label: 'sun' }); } }, 'עכשיו'),
        h('button', { onclick: () => app.toggleSunPlay() }, app.sunPlaying ? '⏸ עצור' : '▶ הנפשת יום')),
      h('div', { class: 'btns' }, [['21.06', 'יום ארוך'], ['21.12', 'יום קצר'], ['21.03', 'שוויון']].map(([dm, lab]) =>
        h('button', { class: 'small', onclick: () => app.store.set({ sun: { ...sun, date: `${d.getFullYear()}-${dm.split('.')[1]}-${dm.split('.')[0]}` } }, { label: 'sun' }) }, lab))),
      h('table', { class: 'kv' },
        tr('אזימוט (מצפון אמיתי)', pos.azimuth != null ? `${pos.azimuth.toFixed(1)}°` : '—'),
        tr('גובה השמש', pos.elevation != null ? `${pos.elevation.toFixed(1)}°` : '—'),
        tr('זריחה / שקיעה', `${fmtMin(rs.rise)} / ${fmtMin(rs.set)}`)));
  }

  panel_section() {
    const { app } = this; const s = app.store.get(); const sec = s.section;
    const set = (patch, key) => app.store.setCoalesced(key || 'sec', { section: { ...app.store.get().section, ...patch } });
    return h('div', {},
      // only the vertical cut here: the horizontal cut (and its "hide the beams" option) lives once, in the control center ("גובה קיר")
      h('p', { class: 'muted' }, 'חתך אנכי שאפשר להזיז. חתך אופקי לפי קומה נמצא במרכז התצוגה (ציר הבנייה וחתך).'),
      h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: sec.fill !== false, onchange: (e) => app.store.set({ section: { ...sec, fill: e.target.checked } }, { label: 'section' }) }),
        'מילוי חתך – אלמנט חתוך נראה מלא, בצבע לפי סוג'),
      h('div', { class: 'cut-legend', style: 'flex-wrap: wrap' }, app.tools.section.legend().map(c => h('span', {}, h('i', { style: c.style }), h('small', {}, c.label)))),
      h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: sec.vOn, onchange: (e) => app.store.set({ section: { ...sec, vOn: e.target.checked } }, { label: 'section' }) }), h('b', {}, 'חתך אנכי')),
      h('div', { class: 'seg small' },
        h('button', { class: sec.vAxis === 'E' ? 'on' : '', onclick: () => app.store.set({ section: { ...sec, vAxis: 'E' } }, { label: 'section' }) }, 'חתך צפון–דרום'),
        h('button', { class: sec.vAxis === 'N' ? 'on' : '', onclick: () => app.store.set({ section: { ...sec, vAxis: 'N' } }, { label: 'section' }) }, 'חתך מזרח–מערב'),
        h('button', { onclick: () => app.store.set({ section: { ...sec, vFlip: !sec.vFlip } }, { label: 'section' }) }, '⇄ הפוך צד')),
      h('label', { class: 'col' }, `מיקום: ${sec.vAxis === 'E' ? 'E' : 'N'} ${((sec.vAxis === 'E' ? app.coords.E0 : app.coords.N0) + sec.vPos).toFixed(2)}`,
        h('input', { type: 'range', min: -40, max: 40, step: 0.05, value: sec.vPos, oninput: (e) => set({ vPos: +e.target.value }, 'secV') })));
  }

  panel_tools() {
    const { app } = this; const m = app.tools.measure; const n = m.axisNames();
    const on = app.activeTool === 'measure';
    const kind = (k) => (({ vertex: '■', mid: '▲', edge: '◆', face: '●', box: '📦' })[k.split('+')[0]] || '') + (k.includes('ortho') ? '⊾' : k.includes('track') ? '∥' : '');
    return h('div', { class: 'measure-panel' },
      h('p', { class: 'muted' }, 'לוחצים על שתי נקודות. הסמן נצמד לפינה ■, לאמצע ▲ או לקצה ◆ (אחרת ● משטח); ליד הסמן מוצגים E / N / H, ואחרי הנקודה הראשונה – הפירוק לצירים. בצירי "אלמנט" הכיוון נלקח מהאלמנט שנלחץ ראשון – קיר בכל זווית נמדד לאורכו, והמידה מקבלת שם: ',
        h('b', { class: 'ax-x' }, n.x), ' · ', h('b', { class: 'ax-y' }, n.y), ' · ', h('b', { class: 'ax-z' }, n.z), '. 📦 (או Shift+לחיצה) – אורך × רוחב × גובה של אלמנט. אורתו (F8) – נעילה לציר. Esc – ביטול נקודה.'),
      h('div', { class: 'btns' },
        h('button', { class: on ? 'on' : 'primary', onclick: () => app.setTool(on ? 'inspect' : 'measure') }, on ? '✓ מודד – לחץ לסיום' : '📏 התחל מדידה'),
        h('button', { class: m.opts.snap ? 'on' : '', onclick: () => m.setOpt('snap', !m.opts.snap) }, '🧲 הצמדה'),
        h('button', { class: m.opts.ortho ? 'on' : '', onclick: () => m.setOpt('ortho', !m.opts.ortho) }, '⊾ אורתו'),
        h('button', { class: m.opts.track ? 'on' : '', onclick: () => m.setOpt('track', !m.opts.track) }, '∥ מעקב'),
        h('button', { class: m.boxMode ? 'on' : '', onclick: () => { m.boxMode = !m.boxMode; if (!on) app.setTool('measure'); else { this.syncMeasureBar(); this.refreshPanel('tools'); } } }, '📦 מידות אלמנט')),
      h('div', { class: 'btns' }, h('span', { class: 'muted' }, 'צירים:'),
        h('div', { class: 'seg small' },
          h('button', { class: m.opts.axes === 'element' ? 'on' : '', onclick: () => { m.setOpt('axes', 'element'); m.redraw(); } }, 'אלמנט'),
          h('button', { class: m.opts.axes === 'house' ? 'on' : '', onclick: () => { m.setOpt('axes', 'house'); m.redraw(); } }, 'צירי בית'),
          h('button', { class: m.opts.axes === 'itm' ? 'on' : '', onclick: () => { m.setOpt('axes', 'itm'); m.redraw(); } }, 'רשת ITM'))),
      h('p', { class: 'muted' }, m.axesText()),
      m.items.length ? h('table', { class: 'mtable' },
        h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'מידה'), h('th', {}, 'ישיר'), h('th', { class: 'ax-x' }, n.x), h('th', { class: 'ax-y' }, n.y), h('th', { class: 'ax-z' }, n.z), h('th', {}, ''))),
        h('tbody', {}, m.items.map((it, i) => h('tr', {},
          h('td', { title: `מ: ${kind(it.ka)}  עד: ${kind(it.kb)}` }, `${i + 1}`, h('small', {}, ` ${kind(it.ka)}${kind(it.kb)}`)),
          h('td', { title: it.box ? it.name : '' }, it.box ? '📦 תיבה' : it.what || 'ישיר'),
          h('td', { title: `אופקי ${it.dh.toFixed(3)}` }, it.box ? '' : h('b', {}, it.d3.toFixed(3))),
          ...(it.box ? [h('td', {}, h('b', {}, it.box.l.toFixed(3))), h('td', {}, h('b', {}, it.box.w.toFixed(3))), h('td', {}, h('b', {}, it.box.h.toFixed(3)))]
            : [h('td', {}, Math.abs(it.dx).toFixed(3)), h('td', {}, Math.abs(it.dy).toFixed(3)), h('td', {}, m.sgn(it.dz))]),
          h('td', { class: 'acts' }, h('button', { class: 'small', title: 'הצג במודל', onclick: () => m.focus(i) }, '👁'), h('button', { class: 'small x', title: 'מחק', onclick: () => m.remove(i) }, '✕'))))))
        : h('p', { class: 'muted' }, 'אין מדידות.'),
      h('div', { class: 'btns' },
        h('button', { disabled: !m.items.length, onclick: () => this.copy(m.toText(), 'המדידות הועתקו') }, '📋 העתק מדידות'),
        h('button', { disabled: !m.items.length, onclick: () => m.clearAll() }, '🗑 נקה הכול'),
        h('button', { class: app.activeTool === 'inspect' ? 'on' : '', onclick: () => app.setTool('inspect') }, '⌖ מידות רכיב')));
  }

  panel_nav() {
    const { app } = this; const s = app.store.get();
    const vps = app.nav.viewpoints();
    return h('div', {},
      h('h4', {}, 'חדרים'), h('p', { class: 'muted' }, 'רשימת החדרים עם קפיצה לחדר: ', soon(), ' (מתוכניות האדריכל – שלב 4)'),
      h('h4', {}, 'נקודות מבט'),
      h('div', { class: 'list' }, vps.map(v => h('button', { class: 'li', onclick: () => app.nav.goTo(v) }, v.label))),
      h('h4', {}, 'מבטים שמורים'),
      h('div', { class: 'list' }, s.bookmarks.map((b, i) => h('div', { class: 'li2' },
        h('button', { class: 'li', onclick: () => app.restoreView(b) }, b.name),
        h('button', { class: 'x', title: 'מחק', onclick: () => app.store.set({ bookmarks: s.bookmarks.filter((_, j) => j !== i) }, { label: 'bm' }) }, '✕')))),
      h('button', { onclick: async () => { const name = await askText('שם למבט:', `מבט ${s.bookmarks.length + 1}`); if (name) app.store.set({ bookmarks: [...s.bookmarks, { name, ...app.currentView() }] }, { label: 'bm' }); } }, '＋ שמור מבט נוכחי'),
      h('h4', {}, 'הליכה'),
      h('p', { class: 'muted' }, 'הליכה בגובה עיניים על הרצפות, הפודסטים, המדרגות והקרקע (מה שמוצג בשלב הנוכחי), בלי לעבור דרך קירות. מתחילים בנקודה שבמרכז המסך. מחשב: חיצים/WASD, גרירה להסתכלות, 1/2/3 מהירות, Shift האצה. טלפון: ג׳ויסטיק וגרירה.'),
      h('div', { class: 'seg small' }, (app.display.camera.walkSpeeds_mps || []).map((v, i) => h('button', { class: (s.quality.walkSpeed ?? 1) === i ? 'on' : '', onclick: () => app.nav.setSpeed(i) },
        `${app.display.camera.walkSpeedLabels?.[i] || ''} ${v} מ'/ש'`))),
      h('button', { onclick: () => app.nav.walking ? app.nav.stopWalk() : app.nav.startWalk() }, app.nav.walking ? 'יציאה מהליכה' : '🚶 התחל הליכה'));
  }

  // the proposals layer: mode switch + the list of changes (name, note, status; click = jump to it) + the queries
  proposalsBox() {
    const { app } = this; const s = app.store.get(), P = app.proposals;
    if (!P) return '';
    const on = !!s.proposals;
    const box = h('div', { class: 'proposals' },
      h('h4', {}, 'הצעות לשינוי (הסימונים האדומים)'),
      h('div', { class: 'ocseg' },
        h('button', { class: on ? '' : 'on', onclick: () => P.setMode(false) }, 'מצב תוכנית'),
        h('button', { class: on ? 'on' : '', onclick: () => P.setMode(true) }, `מצב הצעות (${P.pending().length})`)),
      h('div', { class: 'muted' }, on ? 'מוצגים השינויים שממתינים לאדריכל – באדום. שינוי שאושר – חלק מהתוכנית, בלי אדום. שינוי שנדחה – לא מוצג.'
        : 'המודל לפי תוכנית האדריכל. השינויים הממתינים כבויים; שינוי שאושר כבר בתוכנית הבסיס.'));
    const row = (c) => {
      const st = P.status(c.id), applied = c.kind === 'applied', shown = s.proposalShow?.[c.id] !== false;
      const sel = h('select', { class: 'pstatus ' + st, disabled: applied, title: applied ? 'בוצע במודל באישור אביחי' : 'סטטוס מול האדריכל', onchange: (e) => P.setStatus(c.id, e.target.value) },
        Object.entries(STATUS_HE).map(([k, v]) => { const o = h('option', { value: k }, applied && k === 'approved' ? 'אושר (בוצע במודל)' : v); if (k === st) o.selected = true; return o; }));
      return h('div', { class: 'oc ' + st },
        h('a', { href: '#', class: 'ptitle', title: 'הצג במודל', onclick: (e) => { e.preventDefault(); P.go(c); } }, `${c.id} · ${c.title}`),
        h('div', { class: 'prow' }, sel,
          st === 'pending' && !applied ? h('label', { class: 'pshow', title: 'במצב הצעות: להציג את השינוי הזה' }, h('input', { type: 'checkbox', checked: shown,
            onchange: (e) => app.store.set({ proposalShow: { ...s.proposalShow, [c.id]: e.target.checked } }, { label: 'proposals' }) }), 'מוצג') : '',
          ...(c.targets?.length ? c.targets.map(t => h('button', { class: 'small', onclick: () => P.go(c, t) }, `הצג ${t.label}`)) : [h('button', { class: 'small', onclick: () => P.go(c) }, 'הצג')])),
        h('details', {}, h('summary', {}, 'הערה'), h('div', {}, c.description),
          c.changed ? h('div', {}, h('small', {}, 'מה השתנה: ' + c.changed)) : null,
          c.removedLabel || c.addedLabel ? h('div', { class: 'muted' }, `${c.removedLabel || ''} → ${c.addedLabel || ''}`) : null,
          h('small', {}, `${c.date} · מי צריך לאשר:`),
          h('ul', { class: 'appr' }, ...(c.approvals || []).map(a => h('li', {}, `${a.who}${a.what ? ' – ' + a.what : ''}${a.status === 'pending' ? '' : ' ✔'}`))),
          c.link ? h('div', {}, h('a', { href: c.link.url, target: '_blank', rel: 'noopener' }, c.link.label)) : null));
    };
    box.append(...P.list.map(row));
    const qs = (app.data.ownerChanges?.changes || []).filter(c => c.kind === 'query');
    if (qs.length) box.append(h('h4', {}, 'לבירור (לא בשכבת ההצעות)'), ...qs.map(c => h('div', { class: 'oc query' },
      h('a', { href: '#', class: 'ptitle', onclick: (e) => { e.preventDefault(); P.go(c); } }, `${c.id} · ${c.title}`), h('details', {}, h('summary', {}, 'הערה'), h('div', {}, c.description)))));
    box.append(h('div', { class: 'muted' }, P.where === 'db' ? 'הסטטוסים נשמרים במסד הארטיפקט – קלוד יסנכרן ל-owner-changes.json.' : 'הסטטוסים נשמרים בדפדפן הזה.'));
    return box;
  }

  panel_notes() {
    const { app } = this; const s = app.store.get();
    return h('div', {},
      h('p', { class: 'muted' }, 'הערות ושאלות לאדריכל / לקונסטרוקטור: לחיצה על רכיב במצב "הערה" פותחת חלון כתיבה. הוראות תיקון למודל – בלשונית "תיקונים לקלוד".'),
      h('div', { class: 'btns' },
        h('button', { class: app.activeTool === 'note' ? 'on' : '', onclick: () => app.setTool('note') }, '📝 הוסף הערה'),
        h('button', { onclick: () => this.copy(app.tools.notes.toText(), 'כל ההערות הועתקו') }, '📋 העתק את כל ההערות')),
      this.proposalsBox(),
      h('h4', {}, 'הערות ותיקונים'),
      s.notes.length ? h('ol', { class: 'notes' }, s.notes.map((n, i) => h('li', { class: n.done ? 'done' : '' },
        h('div', {}, n.text), h('small', {}, `${n.component || '—'} · ${app.coords.fmtH(n.H)}`),
        h('div', { class: 'btns' },
          h('button', { class: 'small', onclick: () => app.flyToPoint(n) }, 'הצג'),
          h('button', { class: 'small', onclick: () => app.store.set({ notes: s.notes.map((x, j) => j === i ? { ...x, done: !x.done } : x) }, { label: 'note' }) }, n.done ? 'פתח מחדש' : 'סמן כבוצע'),
          h('button', { class: 'small', onclick: async () => { const t = await askText('עריכת הערה:', n.text); if (t != null) app.store.set({ notes: s.notes.map((x, j) => j === i ? { ...x, text: t } : x) }, { label: 'note' }); } }, 'ערוך'),
          h('button', { class: 'small x', onclick: () => app.store.set({ notes: s.notes.filter((_, j) => j !== i) }, { label: 'note' }) }, 'מחק'))))) : h('p', { class: 'muted' }, 'אין הערות עדיין.'));
  }

  panel_fixes() {
    const { app } = this; const T = app.tools.fixes; if (!T) return h('div', {});
    const A = Object.fromEntries(T.constructor.actions());
    const st = T.state;
    const conn = st === 'online' ? ['ok', 'מחובר: התיקונים נשמרים במודל וקלוד קורא אותם ישירות.']
      : st === 'local' ? ['warn', 'לא מחובר לשרת (פתיחה מחוץ ל-claude.ai): התיקונים נשמרים בדפדפן הזה בלבד – העתק ושלח לקלוד.']
      : st === 'loading' ? ['', 'מתחבר…'] : st === 'slow' ? ['warn', 'החיבור איטי – התיקונים עלולים לא להתעדכן עדיין.'] : ['warn', 'אין חיבור לשמירת תיקונים.'];
    const editing = app.store.get().mode === 'edit';
    const list = T.items;
    return h('div', {},
      h('p', { class: 'muted' }, 'מצב עריכה לשלד: בוחרים אלמנט (קורה, רצפה, קיר, עמוד) וכותבים לקלוד מה לתקן במודל. שאלות לאדריכל / לקונסטרוקטור – בלשונית "הערות".'),
      h('div', { class: 'fix-conn ' + conn[0] }, conn[1]),
      h('div', { class: 'btns' },
        h('button', { class: editing ? 'on primary' : 'primary', onclick: () => app.store.set({ mode: editing ? 'view' : 'edit' }, { label: 'mode' }) }, editing ? '✓ מצב עריכה פעיל – לחץ על אלמנט' : '✎ היכנס למצב עריכה'),
        h('button', { onclick: () => this.copy(T.toText(), 'כל התיקונים הועתקו') }, '📋 העתק הכול')),
      h('div', { class: 'btns seg', role: 'group', 'aria-label': 'סימני תיקונים במודל' }, h('span', { class: 'muted' }, 'סימני תיקונים במודל:'),
        ...[['all', 'הכול'], ['open', 'רק פתוחים'], ['off', 'כבוי']].map(([k, l]) => h('button', { class: 'small' + ((app.store.get().fixPins || 'open') === k ? ' on' : ''),
          onclick: () => { app.store.set({ fixPins: k }, { label: 'fix pins' }); this.refreshPanel('fixes'); } }, l))),
      h('h4', {}, `תיקונים (${list.filter(x => x.state !== 'done').length} פתוחים מתוך ${list.length})`),
      list.length ? h('ol', { class: 'notes fixes' }, list.map((n, i) => h('li', { class: n.state === 'done' ? 'done' : '' },
        h('div', {}, h('b', {}, `ק${i + 1} · ${A[n.action] || n.action || ''} · ${n.elementId || ''}`), ' ', n.text),
        h('small', {}, `${n.elementName} · ${app.coords.fmtH(n.H)} · שלב: ${n.step || '—'}`),
        n.reply ? h('div', { class: 'fix-reply' }, `קלוד: ${n.reply}`) : null,
        h('div', { class: 'btns' },
          h('button', { class: 'small', onclick: () => app.flyToPoint(n) }, 'הצג'),
          h('button', { class: 'small', onclick: () => T.patch(n.id, { state: n.state === 'done' ? 'open' : 'done' }) }, n.state === 'done' ? 'פתח מחדש' : 'סמן כתוקן'),
          h('button', { class: 'small', onclick: async () => { const t = await askText('עריכת התיקון:', n.text); if (t != null && t.trim()) T.patch(n.id, { text: t.trim() }); } }, 'ערוך'),
          h('button', { class: 'small x', onclick: async () => { if (await askConfirm('למחוק את התיקון?', { ok: 'מחק', danger: true })) T.remove(n.id); } }, 'מחק'))))) : h('p', { class: 'muted' }, 'אין תיקונים עדיין.'));
  }

  panel_quantities() {
    const { app } = this; const q = app.quantities || {}; const P = q.piles, X = q.excavation;
    const piles = app.data.piles.piles;
    const over = piles.filter(p => p.overAllowed).map(p => p.id);
    return h('div', {},
      h('p', { class: 'muted' }, 'כמויות מחושבות מהגיאומטריה במודל (נפחים תיאורטיים, ללא פחת).'),
      h('h4', {}, 'כלונסאות (K-400)'),
      P ? h('table', { class: 'kv' },
        tr('מספר כלונסאות', String(P.count)),
        ...Object.entries(P.byType).sort().map(([k, v]) => tr(k, `${v} יח'`)),
        tr('מטר קידוח כולל', `${P.drill_m.toFixed(0)} מ'`),
        tr('נפח בטון תיאורטי', `${P.concrete_m3.toFixed(2)} מ"ק`),
        tr('מעל המותר – לבדיקה מול הקונסטרוקטור', over.length ? over.join(', ') : '—')) : h('p', { class: 'muted' }, '—'),
      h('h4', {}, 'חפירה ליחידת הדיור'),
      X ? h('table', { class: 'kv' },
        tr('נפח חפירה (מול קרקע 2025)', `${X.volume_m3.toFixed(1)} מ"ק`),
        tr('מתוכו: בור המרתף / תעלות קורות (זמני)', `${X.pitVolume_m3.toFixed(1)} / ${X.trenchVolume_m3.toFixed(1)} מ"ק`),
        tr('שטח תחתית', `${X.bottomArea_m2.toFixed(1)} מ"ר`),
        tr('מפלס תחתית', app.coords.fmtH(app.data.excavation.bottomAbs)),
        tr('עומק מקסימלי', `${X.maxDepth_m.toFixed(2)} מ'`),
        tr('דיפון (זמני – חסר תכנון)', `${X.shoringLength_m.toFixed(1)} מ' · גובה עד ${X.shoringMaxHeight_m.toFixed(2)} מ' · ${X.shoringArea_m2.toFixed(1)} מ"ר`)) : h('p', { class: 'muted' }, '—'),
      h('h4', {}, 'יסודות ומרתף (זמני – עד IFC)'),
      q.foundations ? h('table', { class: 'kv' },
        tr('קורות יסוד ששורטטו', `${q.foundations.beamsCount} · ${q.foundations.beams_m3.toFixed(2)} מ"ק`),
        tr('רצפת מרתף (תלויה)', `${q.foundations.slabs_m3.toFixed(2)} מ"ק`),
        tr('קירות מרתף', `${q.foundations.walls_m3.toFixed(2)} מ"ק`),
        tr('חסרים (ללא מיקום/מפלס)', q.foundations.beamsMissing.join(', ') || '—')) : h('p', { class: 'muted' }, '—'),
      h('h4', {}, 'שלד קומת הקרקע'),
      q.groundFloor ? (() => {
        const zv = {}; for (const s of app.data.floorGround.slab) { const k = s.zone === 'mamad' ? 'ממ"ד' : ['house', 'entry'].includes(s.zone) ? 'בית וכניסה' : 'חוץ'; zv[k] = (zv[k] || 0) + s.area_m2 * s.thickness_m; }
        return h('table', { class: 'kv' },
          tr('רצפת הקרקע', `${q.groundFloor.slab_m3.toFixed(2)} מ"ק (${Object.entries(zv).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(' · ')})`),
          tr('קירות / עמודים', `${q.groundFloor.walls_m3.toFixed(2)} / ${(q.groundFloor.columns_m3 || 0).toFixed(2)} מ"ק`),
          tr('תקרת הקרקע (+3.70)', `${q.groundFloor.ceiling_m3.toFixed(2)} מ"ק`),
          tr('קורות התקרה (מתחת לתקרה)', `${q.groundFloor.beams_m3.toFixed(2)} מ"ק`),
          tr('קורות בלי גיאומטריה', q.groundFloor.beamsMissing.join(', ') || '—'));
      })() : h('p', { class: 'muted' }, '—'),
      h('h4', {}, "קומה א' וגג"),
      h('table', { class: 'kv' },
        q.firstFloor ? tr("קירות / עמודים קומה א'", `${q.firstFloor.walls_m3.toFixed(2)} / ${(q.firstFloor.columns_m3 || 0).toFixed(2)} מ"ק`) : '',
        q.firstFloor ? tr('תקרת הגג (+6.90)', `${q.firstFloor.ceiling_m3.toFixed(2)} מ"ק`) : '',
        q.roof ? tr('מעקות וקירות מעל הגג', `${q.roof.walls_m3.toFixed(2)} מ"ק`) : '',
        q.roof ? tr('קורות גג ופרגולות', `${q.roof.beams_m3.toFixed(2)} מ"ק`) : ''),
      h('h4', {}, 'מדרגות, חומות ופילר'),
      h('table', { class: 'kv' },
        q.stairs ? tr('מדרגות בטון', `${q.stairs.concrete_m3.toFixed(2)} מ"ק`) : '',
        q.perimeter ? tr('יסודות חומות / חומות', `${q.perimeter.footings_m3.toFixed(2)} / ${q.perimeter.walls_m3.toFixed(2)} מ"ק`) : ''),
      h('h4', {}, 'בנייה בבלוקים (איטונג 60×25)'),
      q.blocks ? h('table', { class: 'kv' },
        ...(() => { const B = app.data.blocksCfg?.block, face = B ? B.length_m * B.height_m : 0.15; const W = app.data.blocksCfg?.waste_pct?.value ?? 0;
          return [...Object.entries(q.blocks.byThickness).sort((a, b) => +a[0] - +b[0]).map(([t, v]) => tr(`עובי ${t} ס"מ`, `${v.area_m2.toFixed(1)} מ"ר ≈ ${Math.round(v.area_m2 / face)} בלוקים (בקיר: ${v.full} שלמים + ${v.cut} חתוכים)`)),
            tr('סה"כ להזמנה', `${Math.round(q.blocks.area_m2 / face * (1 + W / 100))} בלוקים (${q.blocks.area_m2.toFixed(1)} מ"ר + ${W}% פחת; לפי הפריסה בפועל – באקסל)`)]; })(),
        tr('טיט מלט – נדבך ראשון', `${Math.round(q.blocks.mortar_l || 0)} ליטר נטו (${Math.round((app.data.blocksCfg?.bonding?.firstCourse?.calc_m || 0) * 100)} ס"מ)`),
        tr('דבק בלוקים – שכבה דקה', `${Math.round(q.blocks.adhesive_l || 0)} ליטר נטו (${Math.round((app.data.blocksCfg?.bonding?.adhesive?.calc_m || 0) * 1000)} מ"מ; פירוט ושקים באקסל)`),
        tr('משקופים (בלוק משקוף)', `${q.blocks.lintels || 0} · ${(q.blocks.lintel_m || 0).toFixed(2)} מ' (הישענות זמנית)`),
        tr('ארגזי תריס גלילה', `${q.blocks.boxes}`)) : h('p', { class: 'muted' }, '—'),
      h('h4', {}, 'ביוב וניקוז'),
      q.plumbing ? h('table', { class: 'kv' }, tr('שוחות', `${q.plumbing.chambers}`), tr('קווים', `${q.plumbing.pipes} · ${q.plumbing.pipeLength_m.toFixed(1)} מ'`), tr('שרוולים נדרשים', `${q.plumbing.sleeves}`)) : '',
      (() => {
        const v = [P?.concrete_m3, q.foundations?.beams_m3, q.foundations?.slabs_m3, q.foundations?.walls_m3, q.groundFloor?.slab_m3, q.groundFloor?.walls_m3, q.groundFloor?.columns_m3, q.groundFloor?.ceiling_m3,
          q.groundFloor?.beams_m3, q.firstFloor?.walls_m3, q.firstFloor?.columns_m3, q.firstFloor?.ceiling_m3, q.roof?.walls_m3, q.roof?.beams_m3, q.stairs?.concrete_m3,
          q.perimeter?.footings_m3, q.perimeter?.walls_m3].filter(x => x != null).reduce((a, b) => a + b, 0);
        return h('table', { class: 'kv total' }, tr('סה"כ בטון שלד (כולל כלונסאות, בלי הבריכה)', `${v.toFixed(1)} מ"ק`));
      })(),
      h('div', { class: 'btns' }, h('button', { onclick: () => this.copy(this.body.innerText, 'הכמויות הועתקו') }, '📋 העתק')));
  }

  panel_rebar() {
    const { app } = this; const T = app.tools.rebar; if (!T) return h('div', {});
    const s = app.store.get(); const seq = app.data.tags.sequence;
    const i = this.rebarStep ?? s.stageIndex;
    const list = T.itemsOfStep(i);
    const done = list.filter(x => T.checks[x.key]?.ok).length;
    const sel = h('select', { onchange: (e) => { this.rebarStep = +e.target.value; app.store.set({ stageIndex: +e.target.value }, { label: 'stage' }); } },
      seq.map((st, k) => h('option', { value: k, selected: k === i }, `${k + 1}. ${st.label}`)));
    return h('div', {},
      h('p', { class: 'muted' }, 'ביקורת ברזל בסיור שטח: האלמנטים שנבנים בשלב, עם הברזל מגיליונות הקונסטרוקטור (K-12/K-22/K-32/K-42 קורות, K-13/K-23/K-33/K-43 רצפות). מסמנים "נבדק" ורושמים הערה.'),
      h('div', { class: 'fix-conn ' + (T.state === 'online' ? 'ok' : 'warn') }, T.state === 'online' ? 'הסימונים נשמרים במודל (משותף).' : 'הסימונים נשמרים בדפדפן הזה בלבד.'),
      h('label', { class: 'col' }, 'שלב:', sel),
      h('h4', {}, `${seq[i]?.label || ''} · נבדקו ${done} מתוך ${list.length}`),
      list.length ? h('ol', { class: 'notes rebar' }, list.map(({ item, info, key }) => {
        const c = T.checks[key] || {};
        return h('li', { class: c.ok ? 'done' : '' },
          h('div', {}, h('b', {}, idOf(item.meta)), ' ', item.meta.name || ''),
          h('table', { class: 'kv' }, info.map(([k, v]) => tr(k, v))),
          c.note ? h('div', { class: 'fix-reply' }, `הערה: ${c.note}`) : null,
          c.at && c.ok ? h('small', {}, `נבדק ${new Date(c.at).toLocaleString('he-IL')}`) : null,
          h('div', { class: 'btns' },
            h('button', { class: 'small' + (c.ok ? ' on' : ''), onclick: () => T.setCheck(key, { ok: !c.ok, element: idOf(item.meta), name: item.meta.name || '', step: seq[i]?.id }) }, c.ok ? '✓ נבדק' : 'סמן נבדק'),
            h('button', { class: 'small', onclick: async () => { const t = await askText('הערת ביקורת:', c.note || ''); if (t != null) T.setCheck(key, { note: t.trim(), element: idOf(item.meta), name: item.meta.name || '', step: seq[i]?.id }); } }, 'הערה'),
            h('button', { class: 'small', onclick: () => app.tools.search.show(item) }, 'הצג')));
      })) : h('p', { class: 'muted' }, 'אין בשלב הזה אלמנטים עם נתוני ברזל (חפירה, מילוי, צנרת, פיתוח – או שהאלמנטים עוד בלי גיליון ברזל).'),
      h('div', { class: 'btns' }, h('button', { onclick: () => this.copy(list.map(({ item, info, key }) => `${T.checks[key]?.ok ? '✓' : '☐'} ${idOf(item.meta)} ${item.meta.name || ''}\n` + info.map(([k, v]) => `   ${k}: ${v}`).join('\n') + (T.checks[key]?.note ? `\n   הערה: ${T.checks[key].note}` : '')).join('\n'), 'רשימת הביקורת הועתקה') }, '📋 העתק רשימה')));
  }

  panel_tiling() { return this.app.modules?.finishes?.tiling?.panel(this) || h('div', { class: 'muted' }, 'אין נתוני ריצוף'); }
  panel_finishes() { return this.app.modules?.finishes?.panel(this) || h('div', { class: 'muted' }, 'אין נתוני גמרים'); }
  panel_electric() {
    const { app } = this; const el = app.data.tools.electrical;
    const S = app.data.electricalSupply, ED = app.data.electricalDisplay, E = app.modules.electrical;
    const goStep = (st) => {   // construction step of the supply + only the systems that matter for it, then frame the feeder
      const cur = app.store.get();   // ground and concrete see-through (the conduits are buried / cast in)
      app.store.set({ stageIndex: app.registry.stepById(st.step), layers: { ...cur.layers, elSupply: true }, plumbing: { ...(cur.plumbing || {}), xray: true }, showHidden: true }, { label: 'elStep' });
      const it = E?.items.find(i => i.meta.kind === 'elFeeder'); if (it) app.tools.search.show(it);
    };
    const supply = S ? h('div', {},
      h('h4', {}, `ח1 – חיבור מהפילר ללוח הראשי (${S.approval ? 'אושר ' + S.approval.date.split('-').reverse().join('.') : 'הצעה'})`),
      h('table', { class: 'kv' }, tr('גודל חיבור', `${S.connection.size} – ${S.connection.note}`), tr('כבל', S.feeder.cable.type),
        tr('צנרת', S.feeder.conduits.map(c => `ø${c.D_mm} ${c.role}`).join(' + ')), tr('אורך', `${S.feeder.length_m.toFixed(1)} מ'`),
        ...S.feeder.pulls.map(p => tr(`משיכה: ${p.name}`, `${p.length_m.toFixed(1)} מ' · ${p.bends_deg}°`)),
        tr('תא משיכה', `${S.pullPit.id} – ${S.pullPit.location}, עומק ${S.pullPit.depth_m.toFixed(2)} מ'`),
        tr('בדיקות', `${S.summary.checks} · נכשלו ${S.summary.failed}`)),
      h('p', { class: 'muted' }, 'שלב אחר שלב – לחיצה מעבירה את המודל לשלב הבנייה:'),
      h('div', { class: 'list' }, S.steps.map(st => h('button', { class: 'li', title: st.text, onclick: () => goStep(st) }, `${st.n}. ${st.title}`))),
      h('div', { class: 'btns' }, h('button', { class: 'small', onclick: () => app.store.set({ systemFilter: null }, { label: 'all' }) }, 'הצג את כל המערכות'))) : null;
    const UN = app.data.electricalUnits;
    const units = UN ? h('div', {},
      h('h4', {}, 'ח1ב – לוח לכל יחידת דיור (הצעה)'),
      h('table', { class: 'kv' }, ...UN.units.map(u => tr(`${u.panel.id} · ${u.name}`, `ליד ${u.door} · ${u.feeder.protection} · ${u.feeder.length_m.toFixed(1)} מ'${u.warning ? ' · ⚠' : ''}`)),
        tr('מוני משנה', `${UN.subMeter.count} × ${UN.subMeter.type} – ${UN.subMeter.where}`), tr('בדיקות', `${UN.summary.checks} · נכשלו ${UN.summary.failed}`)),
      h('div', { class: 'list' }, UN.units.map(u => h('button', { class: 'li', onclick: () => {
        const cur = app.store.get(); app.store.set({ stageIndex: app.registry.stepById('finishes'), layers: { ...cur.layers, elSupply: true }, plumbing: { ...(cur.plumbing || {}), xray: true }, showHidden: true }, { label: 'elUnit' });
        const it = E?.items.find(i => i.meta.id === u.panel.id); if (it) app.tools.search.show(it); } }, `הצג את ${u.panel.id}`)))) : null;
    // ח4 – points per room (data/electrical/points.json, src/electrical/points.js)
    const PT = app.data.electricalPoints;
    const T = ['מ', 'ש', 'כ', 'ת', 'ר', 'נ'], TN = { 'מ': 'מאור', 'ש': 'שקע', 'כ': 'כוח', 'ת': 'תלת', 'ר': 'תריס', 'נ': 'תקשורת' };
    const ptLayers = ['lighting', 'sockets', 'elPower', 'switches', 'comm', 'elCove'];
    const showZone = (z) => {
      const cur = app.store.get(); const floors = Object.fromEntries(Object.entries(cur.floors).map(([k, v]) => [k, { ...v, visible: k === z.floor || k === 'site' || (z.floor === 'first' && k === 'ground') || (z.floor === 'ground' && k === 'unit') || (z.floor === 'roof') }]));
      app.store.set({ floors, stageIndex: app.registry.steps.length - 1, layers: { ...cur.layers, ...Object.fromEntries(ptLayers.map(l => [l, true])) } }, { label: 'elZone' });
      const it = E?.items.find(i => i.meta.id && i.meta.id.startsWith(z.id + '-') && i.meta.kind === 'elPoint'); if (it) app.tools.search.show(it);
    };
    const points = PT ? h('div', {},
      h('h4', {}, `ח4 – נקודות לכל חדר (הצעה, ${PT.summary.points} נקודות)`),
      h('p', { class: 'muted' }, 'הספירה – מהאקסל (טיוטה). מיקום: ריהוט האדריכל וכללי תכנון; גבהים – טבלה מקובלת (זמני). קרניז LED היקפי בהנמכות קומת הקרקע. לחיצה על חדר – מעבר אליו במודל.'),
      h('table', { class: 'kv elpts' }, h('tr', {}, h('th', {}, 'אזור'), ...T.map(t => h('th', { title: TN[t] }, t))),
        ...PT.zones.map(z => h('tr', { class: 'click', onclick: () => showZone(z), title: z.note || '' }, h('td', {}, z.name), ...T.map(t => h('td', { class: z.placed[t] !== z.counts[t] ? 'warn' : '' }, String(z.placed[t] || ''))))),
        h('tr', {}, h('td', {}, h('b', {}, 'סה"כ')), ...T.map(t => h('td', {}, h('b', {}, String(PT.summary.placed[t])))))),
      h('table', { class: 'kv' }, tr('קרניז LED היקפי', `${PT.summary.coves_m.toFixed(1)} מ'`), tr('עמדות מפסקים', String(PT.summary.switchStations)),
        tr('צנרת (משוער)', Object.entries(PT.summary.conduit_m).map(([k, v]) => `${k}: ${v.toFixed(0)}`).join(' · ') + ` · סה"כ ${PT.summary.conduitTotal_m.toFixed(0)} מ'`),
        tr('בדיקות', `${PT.checks.length} · נכשלו ${PT.summary.checksFailed}`),
        ...PT.notPlaced.map(n => tr(`לא הוצב: ${n.name}`, n.why))),
      h('div', { class: 'btns' },

        h('button', { class: 'small', onclick: () => this.copy(PT.points.map(p => [p.id, p.zone, p.typeName, p.label, p.mount, p.heightAboveFloor ?? '', p.H].join('\t')).join('\n'), 'רשימת הנקודות הועתקה') }, '📋 העתק רשימת נקודות'))) : null;
    return h('div', {}, supply, units, points);
  }

  panel_settings() {
    const { app } = this; const s = app.store.get();
    const q = s.quality; const P = app.prefs;
    const dropped = P ? app.data.layers.groups.flatMap(g => g.layers.filter(l => P.isDropped(l.id))) : [];
    return h('div', {},
      dropped.length ? h('div', { class: 'views' }, h('h4', {}, 'שכבות שהוסרו מהמודל שלך'),
        ...dropped.map(l => h('div', { class: 'row lrow' }, h('span', {}, l.label), h('button', { class: 'small', onclick: () => { P.undrop(l.id); this.refreshPanel('settings'); } }, 'החזר למודל')))) : '',
      h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: q.ao, onchange: (e) => app.store.set({ quality: { ...q, ao: e.target.checked } }, { label: 'q' }) }), 'Ambient Occlusion'),
      h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: q.shadows, onchange: (e) => app.store.set({ quality: { ...q, shadows: e.target.checked } }, { label: 'q' }) }), 'צללים'),
      h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: q.labels, onchange: (e) => app.store.set({ quality: { ...q, labels: e.target.checked } }, { label: 'q' }) }), 'תוויות'),
      h('div', { class: 'seg small' },
        h('button', { class: (q.labelMode || 'step') === 'step' ? 'on' : '', onclick: () => app.store.set({ quality: { ...q, labels: true, labelMode: 'step' } }, { label: 'q' }) }, 'תוויות השלב הנוכחי'),
        h('button', { class: q.labelMode === 'all' ? 'on' : '', onclick: () => app.store.set({ quality: { ...q, labels: true, labelMode: 'all' } }, { label: 'q' }) }, 'כל התוויות')),
      h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: q.minimap !== false, onchange: (e) => app.store.set({ quality: { ...q, minimap: e.target.checked } }, { label: 'q' }) }), 'מפה קטנה'),
      h('label', { class: 'col' }, `חשיפה: ${q.exposure.toFixed(2)}`, h('input', { type: 'range', min: 0.4, max: 1.8, step: 0.05, value: q.exposure, oninput: (e) => app.store.setCoalesced('exp', { quality: { ...app.store.get().quality, exposure: +e.target.value } }) })),
      h('div', { class: 'btns' },
        h('button', { onclick: async () => { if (await askConfirm('לאפס את כל ההגדרות (כולל הערות ומבטים שמורים)?', { ok: 'איפוס', danger: true })) app.store.reset(); } }, 'איפוס הגדרות')),
      h('h4', {}, 'קבצים'),
      h('div', { class: 'btns' },
        h('button', { onclick: () => download(`house3d-5187-settings-${new Date().toISOString().slice(0, 10)}.json`, app.store.exportJson()) }, '⤓ ייצוא הגדרות'),
        h('button', { onclick: () => document.querySelector('#topbar input[type=file]')?.click() }, '⤒ ייבוא הגדרות'),
        h('button', { onclick: () => { const a = h('a', { href: app.viewer.screenshot(), download: `house3d-5187-${Date.now()}.png` }); a.click(); } }, '📷 צילום מסך')),
      h('h4', {}, 'מקורות הנתונים'),
      h('p', { class: 'muted' }, 'כל רכיב מציג את קובץ המקור שלו בלחיצה (כלי "מידות"), כולל הברזל מגיליונות הקונסטרוקטור. פירוט: sources/README.md ו-docs/verification/ (שלבים 1, 2, 2ב, 3).'));
  }

  // ---------------- stage bar ----------------
  buildStageBar() {
    const { app } = this; const bar = this.$('stagebar');
    const st = app.data.tags.sequence;
    const go = (i) => app.store.set({ stageIndex: Math.max(0, Math.min(st.length - 1, i)) }, { label: 'stage' });
    this.stageRange = h('input', { type: 'range', min: 0, max: st.length - 1, step: 1, oninput: (e) => app.store.setCoalesced('stage', { stageIndex: +e.target.value }) });
    this.stageSel = h('select', { class: 'stg-sel', title: 'קפיצה לשלב', onchange: (e) => go(+e.target.value) }, st.map((s, i) => h('option', { value: i }, `${i + 1}/${st.length} · ${s.label}`)));
    // ticks: one mark per step at its exact slider position (labels in the list / tooltip – 24 names do not fit in a row)
    const ticks = h('div', { class: 'ticks2' }, st.map((s, i) => h('i', { title: s.label, style: `inset-inline-start: calc(${(i / (st.length - 1)) * 100}% - 1px)`, onclick: () => go(i) })));
    bar.append(h('div', { class: 'stg-head' },
      h('button', { class: 'small stg-nav', title: 'השלב הקודם', onclick: () => go(app.store.get().stageIndex - 1) }, '›'),
      this.stageSel,
      h('button', { class: 'small stg-nav', title: 'השלב הבא', onclick: () => go(app.store.get().stageIndex + 1) }, '‹'),
      h('div', { class: 'btns' },
        h('button', { class: 'small', onclick: () => app.store.set({ stageIndex: app.registry.stepById('skeletonEnd'), systemFilter: app.data.tags.skeletonSystems }, { label: 'skeleton' }) }, 'רק שלד'),
        h('button', { class: 'small', onclick: () => app.store.set({ stageIndex: st.length - 1, systemFilter: null }, { label: 'all' }) }, 'הכול'))),
      h('div', { class: 'stg-track' }, this.stageRange, ticks),
      this.buildCutRow());
    bar.querySelector('.stg-head .btns').prepend(this.cutBtn);
    // the bottom bar is gone (Avihai 12.12.2026): its timeline and cut move into the control center, the "רק שלד / הכול" buttons are there as views
    bar.querySelector('.stg-head .btns')?.querySelectorAll('button:not(.cut-btn)').forEach(b => b.remove());
    this.stageBox = h('div', { class: 'cc-stage' + (this.tab === 'control' ? '' : ' hidden') }, h('h4', {}, 'ציר הבנייה וחתך'), ...bar.childNodes);
    this.body.before(this.stageBox);
    document.body.classList.add('cc-on');
    this.syncStageBar();
  }
  // "גובה קיר" (Avihai 13.11.2026): horizontal cut of one floor, from sectionCut.wallCut.min_m above the floor finish up to the
  // full height of its walls – the walls are shown solid from above (section fill, js/tools/section.js), coloured by kind
  buildCutRow() {
    const { app } = this; const ST = app.tools.section; const W = ST.C.wallCut || {};
    const setCut = (f, hRel) => {
      const fl = ST.wallFloors().find(x => x.id === f); if (!fl) return;
      const top = fl.top - fl.level;
      const hh = Math.max(W.min_m, Math.min(top, hRel));
      // at full height the plane sits 1 mm under the wall tops: the ceiling slab above is cut away, the walls show their fill
      const lvl = hh >= top ? fl.top - 0.001 : fl.level + hh;
      app.store.setCoalesced('wallCut', { section: { ...app.store.get().section, hOn: true, hideBeams: false, wFloor: f, hLevel: +lvl.toFixed(3) } });
    };
    this.cutFloorSel = h('select', { class: 'cut-sel', title: 'הקומה החתוכה', onchange: (e) => setCut(e.target.value, +this.cutRange.value) });
    this.cutRange = h('input', { type: 'range', step: W.step_m, oninput: (e) => setCut(this.cutFloorSel.value, +e.target.value) });
    this.cutVal = h('b', { class: 'cut-val' });
    this.cutBtn = h('button', { class: 'small cut-btn', title: 'חתך אופקי של קומה – קירות מלאים מלמעלה, גובה הקיר מ-20 ס"מ מעל הריצוף ועד הגובה המלא', onclick: () => {
      const sec = app.store.get().section;
      if (sec.hOn) { app.store.set({ section: { ...sec, hOn: false } }, { label: 'wallCut' }); return; }
      const f = (ST.floorAt(sec.hLevel) || ST.wallFloors().find(x => x.id === 'ground'))?.id;
      const fl = ST.wallFloors().find(x => x.id === f); if (fl) setCut(f, fl.top - fl.level);
    } }, '✂ גובה קיר');
    const legend = h('span', { class: 'cut-legend' }, ST.legend().map(c => h('span', { title: c.label }, h('i', { style: c.style }), h('small', {}, c.label))));
    // six fixed states (Avihai 13.11.2026): 10 / 40 / 120 cm, lintel band, dropped ceiling, full height
    const goPreset = (p) => {
      const f = this.cutFloorSel.value, lvl = ST.presetLevel(f, p); if (lvl == null) return;
      app.store.set({ section: { ...app.store.get().section, hOn: true, hideBeams: false, wFloor: f, hLevel: +lvl.toFixed(3) } }, { label: 'wallCut' });
    };
    this.cutPresets = (W.presets || []).map(p => { const b = h('button', { class: 'small cut-pre', onclick: () => goPreset(p) }, p.label); b._p = p; return b; });
    // the dropped-ceiling height of the cut floor – provisional, changed here (finishes module, state.dropCeiling)
    this.dropInp = h('input', { type: 'number', step: 0.01, class: 'cut-drop', title: 'גובה הנמכת התקרה (זמני) – יחסית ל-±0.00', onchange: (e) => app.modules.finishes?.setDrop(this.cutFloorSel.value, +e.target.value) });
    this.dropBox = h('label', { class: 'cut-dropbox', title: 'הנמכת תקרה – זמני, אין גובה בתוכניות' }, '⚠ הנמכה', this.dropInp);
    // black plan (Avihai 13.11.2026): every fill black – an architect's plan, pleasant from above for furniture planning
    this.monoBtn = h('button', { class: 'small cut-mono', title: 'תוכנית בשחור: כל המילויים בשחור (לתכנון ריהוט) – לחיצה נוספת: צבעים לפי סוג', onclick: () => {
      const sec = app.store.get().section; app.store.set({ section: { ...sec, mono: !sec.mono } }, { label: 'mono' }); } }, ST.C.mono?.label || '◼');
    this.cutRow = h('div', { class: 'stg-cut' }, this.cutFloorSel, h('span', { class: 'cut-pres' }, this.cutPresets), this.cutRange, this.cutVal, this.dropBox, this.monoBtn, legend);
    return this.cutRow;
  }
  syncCutRow() {
    const { app } = this; const ST = app.tools.section; const sec = app.store.get().section;
    const on = !!sec.hOn;
    this.cutBtn.classList.toggle('on', on);
    this.cutRow.classList.toggle('hidden', !on);
    this.monoBtn.classList.toggle('on', !!sec.mono); this.cutRow.classList.toggle('mono', !!sec.mono);
    if (document.body.classList.contains('cutrow') !== on) { document.body.classList.toggle('cutrow', on); app.viewer.resize(); }
    if (!on) return;
    const fls = ST.wallFloors();
    const fl = fls.find(x => x.id === sec.wFloor && sec.hLevel >= x.level - 1e-6 && sec.hLevel <= x.top + 1e-6) || ST.floorAt(sec.hLevel);
    if (!fl) return;
    if (this.cutFloorSel.options.length !== fls.length) this.cutFloorSel.replaceChildren(...fls.map(f => h('option', { value: f.id }, f.label)));
    this.cutFloorSel.value = fl.id;
    const top = +(fl.top - fl.level).toFixed(3); const hRel = sec.hLevel - fl.level;
    this.cutRange.min = this.app.tools.section.C.wallCut.min_m; this.cutRange.max = top;
    this.cutRange.value = Math.min(top, hRel);
    const full = hRel >= top - 0.002;
    for (const b of this.cutPresets) { const l = ST.presetLevel(fl.id, b._p); b.disabled = l == null; b.classList.toggle('on', l != null && Math.abs(l - sec.hLevel) < 0.002);
      if (l != null) b.title = `${b._p.id === 'drop' ? 'הנמכת תקרה (זמני)' : b._p.id === 'lintel' ? 'אמצע רצועת המשקופים' : b._p.id === 'full' ? 'גובה מלא – תחתית התקרה' : b._p.label + ' ס"מ מעל הריצוף'} · ${Math.round((l - fl.level) * 100)} ס"מ מעל הריצוף (${app.coords.fmtRel(l)})`; }
    const dh = app.modules.finishes?.dropHeight?.(fl.id);
    this.dropBox.classList.toggle('hidden', dh == null);
    if (dh != null && document.activeElement !== this.dropInp) this.dropInp.value = dh.toFixed(2);
    this.cutVal.textContent = full ? `מלא · ${top.toFixed(2)} מ'` : hRel < 0 || hRel > top ? app.coords.fmtRel(sec.hLevel) : `${Math.round(hRel * 100)} ס"מ מעל הריצוף`;
  }
  syncStageBar() {
    const s = this.app.store.get(); const st = this.app.data.tags.sequence;
    this.stageRange.value = s.stageIndex;
    this.stageSel.value = s.stageIndex;
    this.stageSel.title = (st[s.stageIndex]?.hint || '') + (s.systemFilter ? ' · רק שלד' : '');
    this.stageSel.classList.toggle('skel', !!s.systemFilter);
    this.syncCutRow();
    // the hint of the step on every change (slider, buttons, list, viewpoints, search)
    if (this._lastStage !== undefined && this._lastStage !== s.stageIndex) {
      this.hint(`${s.stageIndex + 1}. ${st[s.stageIndex].label}: ${st[s.stageIndex].hint || ''}`);
      clearTimeout(this._hintT); this._hintT = setTimeout(() => this.hint(''), 5000);
      this.rebarStep = undefined;
    }
    this._lastStage = s.stageIndex;
  }

  // ---------------- info card, hints, toasts, note editor ----------------
  showInfo(info) {
    const el = this.$('info');
    if (!info) { el.classList.add('hidden'); return; }
    const tagNames = (t) => {
      if (!t) return '';
      const f = this.app.data.tags.floors.find(x => x.id === t.floor)?.label;
      const sy = this.app.data.tags.systems.find(x => x.id === t.system)?.label;
      const sg = this.app.data.tags.stages.find(x => x.id === t.stage)?.label;
      return `קומה: ${f} · מערכת: ${sy} · שלב: ${sg}`;
    };
    el.replaceChildren(
      h('button', { class: 'x close', onclick: () => el.classList.add('hidden') }, '✕'),
      h('h3', {}, info.title), h('div', { class: 'tags' }, tagNames(info.tags)),
      h('table', { class: 'kv' }, info.rows.map(([k, v]) => tr(k, v))),
      info.note ? h('div', { class: 'warn' }, '⚠ ', info.note) : '',
      info.source ? h('div', { class: 'src' }, 'מקור: ', info.source) : '',
      info.extra || '');
    el.classList.remove('hidden');
  }
  showInfoFor(item) { this.app.tools.inspect?.showFor(item); }
  // the hint fades by itself (display.json ui.hintFade_ms) – a new hint (a step, a measured point) shows it again
  hint(text) {
    const el = this.$('hint'); el.textContent = text; el.classList.toggle('hidden', !text);
    clearTimeout(this._hintFade); const ms = this.app.display.ui?.hintFade_ms ?? 7000;
    if (text && ms > 0) this._hintFade = setTimeout(() => el.classList.add('hidden'), ms);
  }
  // copy to the clipboard; where the browser does not allow it (http, old phones) the text is shown for a manual copy
  copy(text, ok = 'הועתק') {
    const manual = () => {
      const ta = h('textarea', { rows: 10, readonly: true }); ta.value = text;
      const dlg = h('div', { class: 'modal' }, h('div', { class: 'dlg' }, h('h3', {}, 'העתקה'), h('small', {}, 'סמן והעתק (Ctrl+C / לחיצה ארוכה):'), ta,
        h('div', { class: 'btns' }, h('button', { onclick: () => dlg.remove() }, 'סגור'))));
      document.body.append(dlg); ta.focus(); ta.select();
    };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(() => this.toast(ok), manual); else manual();
  }
  toast(text) {
    const t = h('div', { class: 'toast' }, text); document.body.append(t);
    setTimeout(() => t.classList.add('out'), 2200); setTimeout(() => t.remove(), 2700);
  }
  openFixEditor(ctx, onSave) {
    const { app } = this; let action = 'other';
    const ta = h('textarea', { rows: 4, placeholder: 'מה לתקן? למשל: "הקיר צריך להיגמר בקורה B-27", "הרצפה צריכה להיות 20 ס\"מ נמוכה יותר", "למחוק – אין קיר כאן"' });
    const chips = h('div', { class: 'chips' }, app.tools.fixes.constructor.actions().map(([id, label]) =>
      h('button', { class: 'small' + (id === action ? ' on' : ''), onclick: (e) => { action = id; chips.querySelectorAll('button').forEach(b => b.classList.remove('on')); e.target.classList.add('on'); } }, label)));
    const close = () => { dlg.remove(); app.tools.fixes.highlight(null); };
    const dlg = h('div', { class: 'modal' }, h('div', { class: 'dlg' },
      h('h3', {}, 'תיקון לקלוד'),
      h('table', { class: 'kv' }, tr('אלמנט', `${ctx.elementName}${ctx.elementId ? ` (${ctx.elementId})` : ''}`), tr('שכבה / קומה', `${ctx.layer} · ${ctx.floor}`),
        tr('נקודה', `E ${ctx.E.toFixed(2)} N ${ctx.N.toFixed(2)} · ${app.coords.fmtH(ctx.H)}`), tr('שלב בנייה במסך', ctx.step || '—')),
      chips, ta,
      h('div', { class: 'btns' }, h('button', { class: 'primary', onclick: () => { onSave(ta.value, action); close(); } }, 'שמור תיקון'), h('button', { onclick: close }, 'ביטול'))));
    document.body.append(dlg); ta.focus();
  }
  openNoteEditor(ctx, onSave) {
    const ta = h('textarea', { rows: 4, placeholder: 'כתוב הערה / תיקון…' });
    const dlg = h('div', { class: 'modal' }, h('div', { class: 'dlg' },
      h('h3', {}, 'הערה חדשה'), h('small', {}, `${ctx.component || 'רכיב'} · E ${ctx.E.toFixed(2)} N ${ctx.N.toFixed(2)} · ${this.app.coords.fmtH(ctx.H)}`), ta,
      h('div', { class: 'btns' }, h('button', { class: 'primary', onclick: () => { onSave(ta.value); dlg.remove(); } }, 'שמור'), h('button', { onclick: () => dlg.remove() }, 'ביטול'))));
    document.body.append(dlg); ta.focus();
  }
  status(text) { this.$('status').textContent = text; }
}

function tr(k, v) { return h('tr', {}, h('th', {}, k), h('td', {}, v)); }
function download(name, text) {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: name }); a.click();
}
export { h };
