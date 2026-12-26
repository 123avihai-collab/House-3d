import { askConfirm, askText } from '../core/dialog.js';
import * as THREE from 'three';
import { fmtMin } from '../tools/sun.js';
import { STATUS_HE } from '../tools/proposals.js';
import { idOf } from '../core/names.js';
import { saveFile } from '../core/save.js';
import { ic } from './icons.js';
import { tidy } from './tidy.js';
import { electricBoard } from './electricBoard.js';
import { ElectricPlan } from './electricPlan.js';
import { tilePanel } from './tilePanel.js';
import { PlansView } from './plansView.js';
import { TilePlans } from './tilePlans.js';
import { ColourFan } from './fan.js';
import { PlansHub } from './hub.js';
import { SystemsView } from './systems.js';
import { cabinet } from './cabinet.js';
import { controlPanel } from './controlPanel.js';
import { hvacPanel } from '../../src/hvac/index.js';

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
    app.store.on(() => { this.refreshPanel(); this.syncStageBar(); this.syncTop(); this.syncWalkSpeed(); this.syncChip(); });
    this.syncTop(); this.syncChip();
    if (matchMedia('(pointer: coarse)').matches) this.status('');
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
    const btn = (icon, title, fn, id) => h('button', { class: 'icon', title, onclick: fn, id }, icon);
    const fileIn = h('input', { type: 'file', accept: '.json,application/json', style: 'display:none', onchange: async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { app.store.importJson(await f.text()); this.toast('ההגדרות יובאו'); } catch (err) { this.toast('ייבוא נכשל: ' + err.message); }
      e.target.value = '';
    } });
    // element search: "B7" = "B-7", "gw19", "c9"
    const results = h('div', { class: 'search-res hidden' });
    const runSearch = (q, go) => {
      const r = app.tools.search.find(q);
      if (go && r.length === 1) { results.classList.add('hidden'); app.tools.search.show(r[0]); return; }
      results.replaceChildren(...(r.length ? r.map(it => h('button', { class: 'li', onclick: () => { results.classList.add('hidden'); app.tools.search.show(it); } },
        h('b', {}, idOf(it.meta)), ' ', it.meta.name || '', h('small', {}, app.tools.search.describe(it)))) : [h('div', { class: 'muted' }, q ? 'לא נמצא אלמנט בשם הזה' : '')]));
      results.classList.toggle('hidden', !q);
    };
    const sInput = h('input', { type: 'search', class: 'search', placeholder: 'חיפוש: B7, C9', title: 'חיפוש אלמנט לפי שם / מזהה – מסמן אותו במודל',
      oninput: (e) => runSearch(e.target.value, false), onkeydown: (e) => { if (e.key === 'Enter') runSearch(e.target.value, true); if (e.key === 'Escape') { e.target.value = ''; results.classList.add('hidden'); app.tools.search.highlight(null); } } });
    this.searchInput = sInput;
    const save = async (name, blob) => { const r = await saveFile(name, blob); this.toast({ saved: 'הקובץ נשמר', declined: 'השמירה בוטלה', failed: 'השמירה נכשלה' }[r]); };
    // rare actions in one menu, in words; undo / redo are here too for a narrow phone, where the bar has no room for them
    this.topMenu = h('div', { class: 'top-menu hidden' },
      h('button', { class: 'narrow-only', onclick: () => app.store.undo() }, 'ביטול הפעולה האחרונה'),
      h('button', { class: 'narrow-only', onclick: () => app.store.redo() }, 'חזרה על הפעולה'),
      h('button', { 'data-act': 'center', onclick: () => this.center.open() }, 'מרכז בקרה: כמה חלונות יחד'),
      h('button', { onclick: () => this.panelView.asRemote(true) }, 'הפוך את המסך הזה לשלט'),
      h('button', { onclick: () => this.copy(app.viewLink(), 'הקישור הועתק') }, 'העתקת קישור לתצוגה'),
      h('button', { onclick: async () => save(`house3d-5187-${Date.now()}.png`, await (await fetch(app.viewer.screenshot())).blob()) }, 'צילום מסך'),
      h('button', { onclick: () => save(`house3d-5187-settings-${new Date().toISOString().slice(0, 10)}.json`, new Blob([app.store.exportJson()], { type: 'application/json' })) }, 'ייצוא הגדרות'),
      h('button', { onclick: () => fileIn.click() }, 'ייבוא הגדרות'));
    document.addEventListener('click', () => this.topMenu.classList.add('hidden'));
    top.append(
      h('div', { class: 'brand', title: `${app.data.manifest.project.name}\n${app.data.manifest.project.stageLabel}` }, h('b', {}, app.data.manifest.project.name.split(' · ')[0])),
      h('button', { id: 'plansBtn', title: 'כל התוכניות, ומה סגור', 'aria-pressed': 'false', onclick: () => this.hub.toggle() }, ic('plans'), h('span', {}, 'תוכניות')),
      this.buildVersionBadge(),
      h('div', { class: 'search-wrap' }, sInput, results),
      // proposals layer (js/tools/proposals.js): plan mode / proposals mode – the red markings of changes waiting for the architect
      (this.ocBadge_ = h('button', { class: 'oc-badge', title: 'שכבת הצעות לשינוי: מצב תוכנית (לפי תוכנית האדריכל, בלי אדום) / מצב הצעות (השינויים הממתינים – באדום). הרשימה: בקרה ← הערות', onclick: () => {
        const on = !app.store.get().proposals; app.proposals.setMode(on);
        this.toast(on ? 'מצב הצעות – השינויים הממתינים מוצגים באדום' : 'מצב תוכנית – לפי תוכנית האדריכל, בלי סימונים אדומים');
      } }, '')),
      // floors / soil / garden made see-through in the view modes: shown here, one click restores
      (this.opBadge_ = h('button', { class: 'oc-badge op-badge', title: 'משהו שקוף (מרכז התצוגה ← מצבי תצוגה). לחיצה – הכול אטום', onclick: () => {
        this.opaque();
      } }, '')),
      // the ceiling removed in the view modes: shown here, one click puts it back
      (this.ceBadge_ = h('button', { class: 'oc-badge op-badge', title: 'תקרה מוסתרת (מרכז התצוגה ← מצבי תצוגה). לחיצה – החזרת כל התקרות', onclick: () => {
        const f = app.store.get().floors;
        app.store.set({ floors: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, { ...v, ceiling: true }])) }, { label: 'ceilings' });
        this.toast('כל התקרות מוצגות');
      } }, '')),
      h('div', { class: 'actions' },
        btn(ic('undo'), 'ביטול (Ctrl+Z)', () => app.store.undo(), 'undo'),
        btn(ic('redo'), 'חזרה (Ctrl+Y)', () => app.store.redo(), 'redo'),
        btn(ic('more'), 'עוד: קישור, צילום, ייצוא וייבוא הגדרות', (e) => { e.stopPropagation(); this.topMenu.classList.toggle('hidden'); }, 'topMore'),
        this.topMenu, fileIn));
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !e.shiftKey) { app.store.undo(); e.preventDefault(); }
      if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey))) { app.store.redo(); e.preventDefault(); }
      if (e.code === 'Escape') { if (app.activeTool === 'measure' && app.tools.measure.undoPoint()) return; app.nav.stopWalk(); app.tools.inside.close(); app.tools.shutter.close(); app.setTool('inspect'); }
      if (e.code === 'F8' && app.activeTool === 'measure') { const m = app.tools.measure; m.setOpt('ortho', !m.opts.ortho); this.toast(m.opts.ortho ? 'מדידה ישרה' : 'מדידה באלכסון'); e.preventDefault(); }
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
      // the soil / garden transparency of the view modes counts too – it used to stay see-through with no badge
      const see = this.app.data.tags.floors.filter(f => (s.floors[f.id]?.opacity ?? 1) < 0.999).map(f => f.label);
      const parts = this.app.data.tags.floors.flatMap(f => f.parts || []).filter(p => (s.partOpacity?.[p.id] ?? 1) < 0.999).map(p => p.label.replace(/\s*\(.*\)$/, '').replace(/ – .*$/, ''));
      if (s.showHidden || s.plumbing?.xray) parts.push('בטון וקרקע');
      this.opBadge.style.display = see.length || parts.length ? '' : 'none';
      this.opBadge.textContent = `שקיפות: ${[...see, ...parts].join(', ')} · החזר 100%`;
    }
    if (this.ceBadge) {
      const off = this.app.data.tags.floors.filter(f => f.ceilingLayers && s.floors[f.id]?.ceiling === false);
      this.ceBadge.style.display = off.length ? '' : 'none';
      this.ceBadge.textContent = `בלי תקרה: ${off.map(f => f.label).join(', ')} · החזרה`;
    }
    this.$('undo').disabled = !this.app.store.canUndo();
    this.$('redo').disabled = !this.app.store.canRedo();
  }

  // ---------------- floating toolbar ----------------
  buildToolbar() {
    const { app } = this; const tb = this.$('toolbar');
    const tools = [
      ['inspect', 'select', 'בחירה', 'מידות: לחיצה על רכיב מציגה מידות ומרחקים'],
      ['measure', 'measure', 'מדידה', 'מדידה: נצמד לפינות / אמצע / קצוות, מציג קו ישיר + פירוק לצירי הבית X / Y / Z'],
      ['walk', 'walk', 'הליכה', 'הליכה בגובה עיניים'],
    ];
    const lbl = (icon, word) => [ic(icon), h('span', {}, word)];
    for (const [id, icon, word, title] of tools) {
      tb.append(h('button', { 'data-tool': id, title, onclick: () => id === 'walk' ? (app.nav.walking ? app.nav.stopWalk() : app.nav.startWalk()) : app.setTool(id) }, lbl(icon, word)));
    }
    tb.querySelector('[data-tool="measure"]').addEventListener('click', () => { if (app.activeTool === 'measure' && !this.isMobile()) this.openTab('tools'); });
    { const V = app.data.layers.ownerView; tb.prepend(h('button', { 'data-k': 'owner', title: `${V.label}: חזרה למה שהמודל נפתח איתו`, onclick: () => this.ownerView() }, lbl('home', V.short))); }   // (Avihai 26.12.2026: "כפתור כדי לחזור אל המצב הזה... פה בצד שמאל")
    // view buttons: in a group that folds behind ⋯ on a phone (review 13.11.2026 – nine 40 px buttons filled the screen height)
    const more = h('div', { class: 'tb-more' });
    tb.append(h('button', { 'data-k': 'more', title: 'עוד כלי תצוגה: מבט כללי, מבט על, תוכנית, מפה, תוויות', onclick: () => {
      const on = !document.body.classList.contains('tb-open'); document.body.classList.toggle('tb-open', on);
      tb.querySelector('[data-k="more"]').classList.toggle('on', on);
    } }, lbl('eye', 'מבט')), more);
    tb.insertBefore(h('button', { 'data-k': 'mine', title: 'מה מוצג: התצוגות ששמרת ושקיפות', onclick: () => this.quick(this.quickBox?.dataset.kind !== 'mine') }, lbl('layers', 'מוצג')), tb.querySelector('[data-k="more"]'));
    tb.insertBefore(h('button', { 'data-k': 'openings', title: 'פתיחה וסגירה של כל התריסים והחלונות', onclick: () => this.quick(this.quickBox?.dataset.kind !== 'openings', 'openings') }, lbl('window', 'פתחים')), tb.querySelector('[data-k="more"]'));
    tb.insertBefore(h('button', { 'data-k': 'tops', title: 'מבט מלמעלה: יחידת הדיור, יחידת ההורים, קרקע, קומה א׳, גג', onclick: () => this.quick(this.quickBox?.dataset.kind !== 'tops', 'tops') }, lbl('top', 'מלמעלה')), tb.querySelector('[data-k="mine"]'));
    document.addEventListener('pointerdown', (e) => { if (this.quickBox && !this.quickBox.contains(e.target) && !e.target.closest('[data-k="mine"], [data-k="openings"], [data-k="tops"], dialog, .ask')) this.quick(false); }); app.store.on(() => this.quickBox && this.drawQuick());
    const fold = () => { document.body.classList.remove('tb-open'); tb.querySelector('[data-k="more"]').classList.remove('on'); };
    document.addEventListener('pointerdown', (e) => { if (!tb.contains(e.target)) fold(); });
    more.append(h('button', { title: 'מבט כללי', onclick: () => app.nav.goTo(app.nav.viewpoints()[0]) }, 'כללי'));
    more.append(h('button', { title: 'מבט על', onclick: () => app.nav.goTo(app.nav.viewpoints()[1]) }, 'מגרש'));
    // plan view (Avihai 13.11.2026): straight down, no perspective – walls are lines, for furniture planning
    more.append(h('button', { 'data-k': 'plan', title: 'מבט תוכנית: ישר מלמעלה בזווית 90°, בלי פרספקטיבה, הקירות לאורך המסך (לחיצה נוספת – יציאה)', onclick: () => app.nav.planView() }, 'תוכנית'));
    const setMap = (on) => { const q = app.store.get().quality; app.store.set({ quality: { ...q, minimap: on } }, { label: 'minimap' }); };
    more.append(h('button', { 'data-k': 'minimap', title: 'מפה קטנה: הצגה / הסתרה', onclick: () => setMap(app.store.get().quality.minimap === false) }, 'מפה'));
    // colour by element kind (Avihai 11.12.2026): slabs lighter, columns burgundy, beams blue – or all one plain concrete
    const KC = app.display.framing.kindColors;
    if (KC) {
      const kcTitle = 'צבע לפי סוג: ' + (KC.legend || []).map(([t]) => t).join(', ') + ' – לחיצה: הכול בטון אחיד / חזרה לצבעים';
      more.append(h('button', { 'data-k': 'kindColors', title: kcTitle, onclick: () => {
        const q = app.store.get().quality, on = q.kindColors === false;
        app.store.set({ quality: { ...q, kindColors: on } }, { label: 'kindColors' });
        if (on && app.registry.covered) this.toast('הצבעים לפי סוג חוזרים כשמכבים את הטיח');
        this.toast(on ? 'צבע לפי סוג: ' + (KC.legend || []).map(([t, c]) => t).join(' · ') : 'כל הבטון בגוון אחיד');
      } }, 'צבע לפי סוג'));
      more.lastChild.classList.toggle('on', app.store.get().quality.kindColors !== false);
      app.store.on((st) => document.querySelector('#toolbar [data-k="kindColors"]')?.classList.toggle('on', st.quality.kindColors !== false));
    }
    // labels: of the current step -> all -> none
    more.append(h('button', { 'data-k': 'labels', title: 'תוויות: של השלב הנוכחי / כל התוויות / בלי', onclick: () => {
      const q = app.store.get().quality; const mode = !q.labels ? 'step' : (q.labelMode || 'step') === 'step' ? 'all' : 'off';
      app.store.set({ quality: { ...q, labels: mode !== 'off', labelMode: mode === 'off' ? (q.labelMode || 'step') : mode } }, { label: 'labels' });
      this.toast({ step: 'תוויות: רק של השלב הנוכחי (+ האלמנט שנבחר)', all: 'תוויות: הכול', off: 'בלי תוויות' }[mode]);
    } }, 'תוויות'));
    // a view button chosen on a phone folds the group again
    more.addEventListener('click', () => { if (this.isMobile?.()) fold(); });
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
      h('div', { class: 'seg small' }, this.modeButtons(m)),
      tg('snap', '', 'הצמדה', 'הצמדה לפינה ■ / אמצע ▲ / קצה ◆ (כבוי = נקודה חופשית על המשטח)'),
      h('button', { 'data-box': 1, title: 'מידות אלמנט: לחיצה על קיר / קורה / רצפה – אורך × רוחב × גובה בכיוון האלמנט (גם Shift+לחיצה)', onclick: () => { m().boxMode = !m().boxMode; this.syncMeasureBar(); } }, lb('', 'אלמנט שלם')),
      h('button', { title: 'ביטול הנקודה הראשונה (Esc)', onclick: () => m().undoPoint() }, lb('', 'בטל נקודה')),
      h('button', { title: 'מחיקת כל המדידות', onclick: () => m().clearAll() }, lb('', 'נקה')),
      h('button', { title: 'סיום מדידה', onclick: () => app.setTool('inspect') }, lb('', 'סיום')));
    this.$('viewport').append(this.measureBar);
  }
  modeButtons(m) {
    return [['straight', 'ישר', 'נעול לצירי הבית X / Y / Z – ברירת המחדל'], ['along', 'לאורך אלמנט', 'נעול לכיוון האלמנט שנלחץ ראשון'], ['free', 'אלכסון', 'קו ישיר בין שתי נקודות, גם באלכסון']]
      .map(([id, l, t]) => h('button', { 'data-mm': id, title: t, class: m()?.mode() === id ? 'on' : '', onclick: () => m().setMode(id) }, l));
  }
  syncMeasureBar() {
    const m = this.app.tools.measure; if (!this.measureBar || !m) return;
    this.measureBar.classList.toggle('hidden', this.app.activeTool !== 'measure');
    document.body.classList.toggle('measuring', this.app.activeTool === 'measure');
    this.measureBar.querySelectorAll('[data-o]').forEach(b => b.classList.toggle('on', !!m.opts[b.dataset.o]));
    this.measureBar.querySelectorAll('[data-mm]').forEach(b => b.classList.toggle('on', m.mode() === b.dataset.mm));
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
      this.walkSpeedBar.append(h('span', { class: 'wfov-sep' }, 'זווית'), ...(C.walkFovs_deg || []).map((f, i) => h('button', { 'data-fov': f, title: `זווית ראייה ${f}° (גלגלת – בין ${C.walkFovRange_deg?.join('° ל-')}°)`, onclick: () => this.app.nav.setWalkFov(f) }, C.walkFovLabels?.[i] || `${f}°`)),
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
      { id: 'layers', icon: 'layers', label: 'תצוגה', tabs: [['control', 'מרכז תצוגה']] },
      // what works in the house: shutters, lamps, doors, the breakers (Avihai 24.12.2026)
      { id: 'operate', icon: 'control', label: 'שליטה', tabs: [['operate', 'שליטה בבית']] },
      // the plans have a button of their own in the top bar (js/ui/hub.js, Avihai 25.12.2026); the list of what does not add up in the skeleton is under "בקרה"
      // everything that was made for the house, in the model or not, finished or not (Avihai 25.12.2026)
      { id: 'systems', icon: 'edit', label: '3D Builds', tabs: [['systems', '3D Builds: מה יש ומה חסר']] },
      { id: 'view', icon: 'tools', label: 'כלים', tabs: [['sun', 'שמש וצל'], ['section', 'חתך אנכי'], ['nav', 'ניווט'], ['settings', 'הגדרות']] },
      { id: 'review', icon: 'review', label: 'בקרה', tabs: [['plans', 'בדיקת שלד'], ['fixes', 'הערות על אלמנטים'], ['notes', 'הערות'], ['tools', 'מדידה'], ['rebar', 'ביקורת ברזל']] },
      { id: 'data', icon: 'data', label: 'נתונים', tabs: [['quantities', 'כמויות'], ['finishes', 'טיח, איטום וריצוף'], ['electric', 'חשמל'], ['hvac', 'מיזוג']] },
    ];
    // a panel_* added later and not placed above shows under "נתונים" (it never disappears)
    const placed = new Set(this.sections.flatMap(x => x.tabs.map(t => t[0])));
    for (const k of ['layers', 'floors']) placed.add(k);   // inside the control center
    for (const k of Object.getOwnPropertyNames(Object.getPrototypeOf(this))) if (k.startsWith('panel_') && !placed.has(k.slice(6))) this.sections.find(x => x.id === 'data').tabs.push([k.slice(6), k.slice(6)]);
    this.tabs = this.sections.flatMap(x => x.tabs);
    try { this.lastTab = JSON.parse(localStorage.getItem('panelTabs') || '{}'); } catch { this.lastTab = {}; }
    this.mainBar = h('nav', { class: 'mainbar' }, this.sections.map(x => h('button', { 'data-sec': x.id, title: x.tabs.map(t => t[1]).join(' · '),
      onclick: () => this.panelOpen() && this.sectionOf(this.tab).id === x.id ? this.setPanel(false) : this.openTab(this.lastTab[x.id] && x.tabs.some(t => t[0] === this.lastTab[x.id]) ? this.lastTab[x.id] : x.tabs[0][0]) }, ic(x.icon), h('span', {}, x.label))));
    this.tabBar = h('nav', { class: 'tabs subtabs' });
    this.body = h('div', { class: 'panel-body' });
    this.wideBtn = h('button', { class: 'small', title: 'הרחבה / כיווץ של הפאנל', onclick: () => this.setPanel(this.panelOpen(), !document.body.classList.contains('panel-wide')) }, ic('wide'));
    const head = h('div', { class: 'panel-head' }, (this.panelTitle = h('b', {})), this.wideBtn,
      h('button', { class: 'small', title: 'סגירת הפאנל', onclick: () => this.setPanel(false) }, ic('close')));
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
    this.wideBtn.classList.toggle('on', wide);
    this.wideBtn.title = wide ? 'כיווץ הפאנל' : 'הרחבת הפאנל';
    this.$('panelToggle')?.classList.toggle('on', open);
    if (persist) try { localStorage.setItem('panelState', JSON.stringify({ open, wide })); } catch {}
    // the model fills the window; the part the panel covers is reported to the viewer, which centres the picture in the free area
    const rs = () => { const pv = b.contains('pv-open') && !b.contains('pv-float'), r = this.$(pv ? 'pv' : 'panel').getBoundingClientRect(), on = pv || this.panelOpen(), m = this.isMobile();
      this.app.viewer.dock = { right: on && !m ? r.width : 0, bottom: on && m && !b.contains('remote') && !b.contains('panel-wide') ? r.height : 0 };
      const st = document.documentElement.style; st.setProperty('--dock-r', (m ? 0 : r.width + 12) + 'px'); st.setProperty('--dock-b', (m ? r.height + 8 : 0) + 'px');
      window.dispatchEvent(new Event('resize')); };
    requestAnimationFrame(rs); setTimeout(rs, 260);
  }
  openTab(id, show = true) {
    if (id === 'layers' || id === 'floors') id = 'control';
    this.tab = id;
    const sec = this.sectionOf(id);
    this.panelTitle.textContent = sec.tabs.find(t => t[0] === id)?.[1] || sec.label;
    this.lastTab[sec.id] = id; try { localStorage.setItem('panelTabs', JSON.stringify(this.lastTab)); } catch {}
    this.mainBar.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.sec === sec.id));
    this.tabBar.replaceChildren(...(sec.tabs.length > 1 ? sec.tabs.map(([t, label]) => h('button', { 'data-tab': t, class: t === id ? 'on' : '', onclick: () => this.openTab(t) }, label)) : []));
    this.tabBar.classList.toggle('hidden', sec.tabs.length < 2); requestAnimationFrame(() => this.tabBar.querySelector('.on')?.scrollIntoView({ inline: 'end', block: 'nearest' }));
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
    tidy(this.body, this.tipOpen ||= new Set());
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
  // what stops a layer that is switched on from being seen: "רק שלד", an earlier construction step, its floor hidden
  layerInfo() {
    const n = this.app.registry.items.length; if (this._li?.n === n) return this._li.m; const m = {};
    for (const it of this.app.registry.items) { const x = m[it.tags.layer] ||= { sys: new Set(), floors: new Set(), from: Infinity, to: 0 }, f = this.app.registry.range(it.tags)[0]; x.sys.add(it.tags.system); x.floors.add(it.tags.floor); x.from = Math.min(x.from, f); x.to = Math.max(x.to, f); }
    this._li = { n, m }; return m;
  }
  blocked(id, s = this.app.store.get()) {
    const x = this.layerInfo()[id], from = x?.from ?? this.layerSteps()[id] ?? 0, R = this.app.registry;
    return { sys: !!s.systemFilter && !s.alsoLayers?.includes(id) && (!x || R.notHouse.has(id) || ![...x.sys].some(k => s.systemFilter.includes(k))),
      stage: s.stageIndex < from, floor: !!x && [...x.floors].every(f => s.floors[f]?.visible === false) && !R.aboveOf[id]?.some(f => s.floors[f]?.visible) };
  }
  // the patch that makes layers really seen when they are switched on (22.12.2026: the switch turned green and nothing came up)
  unblock(ids, s = this.app.store.get()) {
    const P = {}, I = this.layerInfo(), B = ids.map(id => [id, this.blocked(id, s)]);
    const sys = B.filter(([, b]) => b.sys).map(([id]) => id); if (sys.length) P.alsoLayers = [...new Set([...(s.alsoLayers || []), ...sys])];
    const need = Math.max(...B.map(([id, b]) => b.stage ? I[id]?.to ?? this.layerSteps()[id] ?? 0 : 0)); if (need > s.stageIndex) P.stageIndex = need;
    const fl = new Set(B.filter(([, b]) => b.floor).flatMap(([id]) => [...I[id].floors])); if (fl.size) P.floors = Object.fromEntries(Object.entries(s.floors).map(([k, f]) => [k, fl.has(k) ? { ...f, visible: true } : f]));
    return P;
  }
  finishLayers() { return this.app.data.layers.subjects.filter(x => ['fin', 'tile'].includes(x.id)).flatMap(x => x.rows.flatMap(r => r.layers)); }
  // a small line on the model itself when what is shown is not the whole house, or the finishes cover the concrete – with one button
  syncChip(s = this.app.store.get()) {
    if (!this.chip) { this.chip = h('div', { id: 'viewchip', class: 'hidden' }); this.$('viewport').append(this.chip); }
    const T = this.app.data.tags, H = this.hiddenNow(s).map(r => r.k), W = [], frame = this.app.data.layers.subjects.find(x => x.id === 'frame').rows.flatMap(r => r.layers);
    if (s.systemFilter) W.push('רק שלד'); if (H.includes('stage') && !s.systemFilter) W.push(`עד שלב ${s.stageIndex + 1} מתוך ${T.sequence.length}`);
    if (H.includes('cut') || H.includes('vcut')) W.push('חתך פעיל'); if (H.includes('floors')) W.push('חלק מהקומות');
    if (!s.finished && frame.some(id => this.app.defaults.layers[id] && s.layers[id] === false)) W.push('חלקי שלד כבויים');
    const cover = !s.finished && !W.length && !s.showHidden && ['plaster_exterior', 'plaster_interior'].some(id => s.layers[id] !== false && this.app.defaults.layers[id] === false && !this.blocked(id, s).stage);
    this.chip.classList.toggle('hidden', !(W.length || cover)); if (!W.length && !cover) return;
    this.chip.replaceChildren(h('span', {}, cover ? 'הגמרים מכסים את הבטון' : 'מוצג: ' + W.join(' · ')), h('button', { class: 'small', onclick: () => {
      if (!cover) return this.showAll(); const D = this.app.defaults.layers, L = this.app.store.get().layers;
      this.app.store.set({ layers: { ...L, ...Object.fromEntries(this.finishLayers().map(id => [id, L[id] !== false && D[id] !== false])) } }, { label: 'layer' });
    } }, cover ? 'הצג שלד' : 'הצג הכול'));
  }
  // the reasons something is hidden right now, each with the patch that undoes it
  // see-through: one switch, and which areas (Avihai 24.12.2026: "מתג פשוט, ואנחנו נבחר אזורים"). Off = everything at 100%
  seeAreas() {
    const { app } = this, S = app.store, O = app.display.seeThrough.opacity, s = S.get(), nm = (t) => t.replace(/\s*\(.*\)$/, '').replace(/ – .*$/, ''), F = app.data.tags.floors;
    return [{ id: 'concrete', label: 'בטון וקרקע', on: !!(s.showHidden || s.plumbing?.xray), set: (v) => S.set({ showHidden: v, plumbing: { ...(S.get().plumbing || {}), xray: v } }, { label: 'see' }) },
      ...F.filter(f => f.level != null).map(f => ({ id: f.id, label: f.label, on: (s.floors[f.id]?.opacity ?? 1) < 0.999, set: (v) => { const q = S.get().floors; S.set({ floors: { ...q, [f.id]: { ...q[f.id], opacity: v ? O : 1 } } }, { label: 'see' }); } })),
      ...F.flatMap(f => f.parts || []).filter(p => p.opacity !== false && !['neighbors', 'front'].includes(p.id)).map(p => ({ id: p.id, label: nm(p.label), on: (s.partOpacity?.[p.id] ?? 1) < 0.999, set: (v) => S.set({ partOpacity: { ...(S.get().partOpacity || {}), [p.id]: v ? O : 1 } }, { label: 'see' }) }))];
  }
  seeBox() {
    const A = this.seeAreas(), on = A.some(a => a.on);
    return h('div', { class: 'see' }, h('label', { class: 'row lrow' + (on ? ' on' : '') }, h('span', {}, 'שקיפות'), h('input', { type: 'checkbox', checked: on, 'data-see': '1', onchange: (e) => e.target.checked ? A[0].set(true) : this.opaque() })),
      on ? h('div', { class: 'btns' }, A.map(a => h('button', { class: 'small' + (a.on ? ' on' : ''), 'data-area': a.id, 'aria-pressed': String(a.on), onclick: () => a.set(!a.on) }, a.label))) : '');
  }
  // the gypsum from the quick list (Avihai 25.12.2026: "אין לי אפשרות לכיבוי הגבס" – the switch was only in the settings)
  gypsumBox() {
    const S = this.app.store, L = S.get().layers, ids = ['droppedCeiling', 'droppedFrame'], on = ids.some(i => L[i] !== false);
    const set = (o) => { const s = S.get(), turnOn = ids.filter(i => o[i]); S.set({ layers: { ...s.layers, ...o }, ...(turnOn.length ? this.unblock(turnOn, s) : {}) }, { label: 'drop' }); };
    return h('div', { class: 'see' }, h('label', { class: 'row lrow' + (on ? ' on' : '') }, h('span', {}, 'גבס (הנמכות תקרה)'), h('input', { type: 'checkbox', checked: on, 'data-gyp': 'all', onchange: (e) => set(Object.fromEntries(ids.map(i => [i, e.target.checked]))) })),
      on ? h('div', { class: 'btns' }, [['droppedCeiling', 'לוחות'], ['droppedFrame', 'ניצבים']].map(([i, t]) => h('button', { class: 'small' + (L[i] !== false ? ' on' : ''), 'data-gyp': i, 'aria-pressed': String(L[i] !== false), onclick: () => set({ [i]: L[i] === false }) }, t))) : '');
  }
  // the housing units in two states (Avihai 25.12.2026: "מתג תצוגה ליחידות"): as in the approved plans – one space, no second door – or divided, with the entrance of unit 2
  unitState(s = this.app.store.get()) { const U = this.app.data.layers.unitView, P = this.app.proposals; return U.layers.some(i => s.layers[i] !== false) && P?.proposalOn(U.doorChange, s) ? 'after' : U.layers.every(i => s.layers[i] === false) && !U.changes.some(c => P?.proposalOn(c, s)) ? 'plan' : null; }
  setUnits(k) {
    const S = this.app.store, s = S.get(), U = this.app.data.layers.unitView, on = k === 'after', lay = Object.fromEntries(U.layers.map(i => [i, on]));
    S.set({ layers: { ...s.layers, ...lay, ...(on ? { ownerChanges: true } : {}) }, ...(on ? { proposals: true, ...this.unblock(U.layers, s) } : {}), proposalShow: { ...s.proposalShow, ...Object.fromEntries((on ? [U.doorChange] : U.changes).map(c => [c, on])) } }, { label: 'units' });
  }
  unitBox() {
    const S = this.app.store, s = S.get(), U = this.app.data.layers.unitView, cur = this.unitState(s);
    return h('div', { class: 'see' }, h('b', {}, 'יחידות הדיור'), h('div', { class: 'btns' }, U.states.map(x => h('button', { class: 'small' + (cur === x.id ? ' on' : ''), 'data-unit': x.id, 'aria-pressed': String(cur === x.id), title: x.title, onclick: () => this.setUnits(x.id) }, x.label))),
      cur !== 'plan' ? h('div', { class: 'btns' }, U.parts.map(([i, t]) => h('button', { class: 'small' + (s.layers[i] !== false ? ' on' : ''), 'data-unit': i, 'aria-pressed': String(s.layers[i] !== false), onclick: () => { const q = S.get(); S.set({ layers: { ...q.layers, [i]: q.layers[i] === false } }, { label: 'units' }); } }, t))) : '',
      h('p', { class: 'muted' }, U.states.find(x => x.id === cur)?.title || ''));
  }
  // the stairs to the first floor: concrete (OC-3) or the floating ones of the plan (Avihai 25.12.2026: "לא יודע איפה מכבים את זה")
  stairBox() {
    const S = this.app.store, s = S.get(), T = this.app.data.layers.stairView, on = this.app.proposals?.proposalOn(T.change, s);
    const set = (v) => S.set({ ...(v && !this.app.proposals.byId[T.change]?.decided ? { proposals: true } : {}), proposalShow: { ...S.get().proposalShow, [T.change]: v }, layers: { ...S.get().layers, ...Object.fromEntries(T.layers.map(i => [i, true])) } }, { label: 'stairs' });
    return h('div', { class: 'see' }, h('b', {}, T.label), h('div', { class: 'btns' }, [[true, 'בטון'], [false, 'מרחפות (לפי התוכנית)']].map(([v, t]) => h('button', { class: 'small' + (!!on === v ? ' on' : ''), 'data-stair': v ? 'concrete' : 'light', 'aria-pressed': String(!!on === v), onclick: () => set(v) }, t))));
  }
  // the colour fan of the TV wall (js/ui/fan.js)
  fanBox() { return h('div', { class: 'see' }, h('b', {}, 'קיר טלוויזיה'), h('div', { class: 'btns' }, h('button', { class: 'small', 'data-fan': 'open', onclick: () => { if (this.isMobile()) this.setPanel(false); this.fan.open(); } }, 'מניפת צבעים'))); }
  // a whole subject on or off (the words of js/tools/voice.js and the quick list). an id that is no subject = one layer
  subjectIds(id) { const D = this.app.data.layers, x = D.subjects.find(q => q.id === id); return x ? x.rows.flatMap(r => r.layers) : [id]; }
  subject(id, on) {
    const S = this.app.store, s = S.get(), ids = this.subjectIds(id).filter(i => i in s.layers || this.app.registry.items.some(q => q.tags.layer === i)), D = this.app.defaults.layers, use = on && ids.some(i => D[i] !== false) ? ids.filter(i => D[i] !== false) : ids;
    S.set({ layers: { ...s.layers, ...Object.fromEntries(use.map(i => [i, on])) }, ...(on ? this.unblock(use, s) : {}) }, { label: 'layer' });
  }
  // his own view, one press (Avihai 26.12.2026: "כפתור בשם שבחרתי וממנו אני נכנס"): what is on and off is written in layers.json ownerView
  ownerView() {
    this.setFinished(false); this.showAll(false); this.app.prefs.current = null;
    this.app.store.set(this.ownerPatch(), { label: 'ownerView' }); this.toast(this.app.data.layers.ownerView.label);
  }
  ownerPatch() {   // also what the model opens with (js/tools/prefs.js)
    const { app } = this, V = app.data.layers.ownerView, D = app.defaults, set = (a, v) => Object.fromEntries(a.flatMap(i => this.subjectIds(i)).filter(i => i in D.layers).map(i => [i, v]));
    return { layers: { ...D.layers, ...set(V.on, true), ...set(V.off, false), ...set(V.skip, false) }, proposals: false, systemFilter: null, alsoLayers: [], elShow: null, elCircuit: null, elKeep: null, proposalShow: { ...app.store.get().proposalShow, [app.data.layers.stairView.change]: true },   // the stairs: always the concrete ones
      stageIndex: app.data.tags.sequence.length - 1, quality: { ...app.store.get().quality, houseAxes: false } };
  }
  ownerBtn(after) { return h('button', { class: 'primary', 'data-q': 'owner', onclick: () => { this.ownerView(); after?.(); } }, this.app.data.layers.ownerView.label); }
  // quick access from the toolbar (Avihai 24.12.2026: "גישה מהירה", "אני פשוט אשמור את זה"): his saved views, one press each, and the see-through switch
  // and the shutters and windows of the whole house (Avihai 24.12.2026: "קיצור מהיר לפתיחת התריסים והחלונות. בסרגל המהיר")
  quick(on = !this.quickBox, kind = 'mine') {
    this.quickBox?.remove(); this.quickBox = null; for (const k of ['mine', 'openings', 'tops']) document.querySelector(`#toolbar [data-k="${k}"]`)?.classList.toggle('on', on && k === kind); if (!on) return;
    this.quickBox = h('div', { id: 'quick', 'data-kind': kind }); (document.body.classList.contains('remote') ? document.body : document.getElementById('viewport')).append(this.quickBox); this.drawQuick();
  }
  drawOpenings(box) {
    const C = this.app.tools.control; if (!C?.rooms) return box.replaceChildren('אין נתונים'); const b = (t, k, fn) => h('button', { 'data-op': k, onclick: fn }, t), pair = (name, k, fn) => h('div', { class: 'q-open' }, h('b', {}, name), b('פתח', k + '1', () => fn(1)), b('סגור', k + '0', () => fn(0)));
    if (box.childElementCount) return;
    box.append(pair('תריסים', 'sh', (v) => C.all(v)), pair('חלונות', 'wn', (v) => C.openAll(v)), pair('הכול יחד', 'al', (v) => { C.all(v); C.openAll(v); }), h('button', { class: 'q-row', 'data-op': 'one', onclick: () => { this.quick(false); this.openTab('operate'); } }, 'חלון אחד או חדר אחד'));
  }
  // the house from above, one press each (Avihai 26.12.2026: "נתחיל ממבט על... יחידת הדיור, יחידת ההורים, קומת הקרקע, קומה א' וגג"): js/tools/navigation.js topView
  drawTops(box) {
    const { app } = this, N = app.nav, s = app.store.get(), cur = N.topNow(), cut = Object.values(s.floors).some(f => f.ceiling === false);
    box.replaceChildren(h('b', {}, 'מבט מלמעלה'), ...N.topViews().map(v => h('button', { class: 'q-row' + (cur === v.id ? ' on' : ''), 'data-top': v.id, onclick: () => N.topView(v.id) }, v.label)),
      h('button', { class: 'q-row', 'data-top': 'back', onclick: () => N.topView(null) }, 'חזרה לבית השלם'),
      h('button', { class: 'q-row' + (cut ? ' on' : ''), 'data-top': 'ceiling', title: 'מסיר את התקרה של הקומה העליונה שמוצגת, מכל זווית', onclick: () => this.cutCeiling(!cut) }, 'בלי תקרה עליונה'));
  }
  cutCeiling(on) {
    const S = this.app.store, F = S.get().floors, top = this.app.data.tags.floors.filter(f => f.level != null && F[f.id]?.visible !== false).sort((a, b) => b.level - a.level)[0]?.id;
    S.set({ floors: Object.fromEntries(Object.entries(F).map(([k, f]) => [k, { ...f, slab: true, ceiling: !(on && k === top) }])) }, { label: 'floorMode' });
  }
  drawQuick() {
    if (this.quickBox?.dataset.kind === 'openings') return this.drawOpenings(this.quickBox);
    if (this.quickBox?.dataset.kind === 'tops') return this.drawTops(this.quickBox);
    const P = this.app.prefs, box = this.quickBox; if (!box || !P) return; const vs = P.list(), all = h('button', { class: 'q-row', 'data-q': 'plain', title: 'בלי אינסטלציה, חשמל ומיזוג', onclick: () => { P.current = null; this.showAll(false); for (const i of ['pipes', 'el', 'hvac']) this.subject(i, false); this.toast('הכול, בלי מערכות'); } }, 'הכול, בלי מערכות');
    const save = async () => { const n = vs.length ? await askText('שם לתצוגה', `תצוגה ${vs.length + 1}`) : 'התצוגה שלי'; if (!n?.trim()) return; P.save(n.trim(), true, false); this.toast(`"${n.trim()}" נשמרה`); this.drawQuick(); };
    box.replaceChildren(h('b', {}, 'מה מוצג'), this.ownerBtn(() => this.drawQuick()),
      ...vs.map(v => h('div', { class: 'q-view' + (v.id === P.current ? ' on' : '') }, h('button', { class: 'q-row', 'data-view': v.id, onclick: () => { P.use(v.id); this.toast(v.name); this.drawQuick(); } }, v.name),
        h('button', { class: 'small', title: `לשמור ב"${v.name}" את מה שמוצג עכשיו`, onclick: async () => { if (await askConfirm(`להחליף את "${v.name}" במה שמוצג עכשיו?`, { ok: 'החלף' })) { P.update(v.id); P.current = v.id; this.toast(`"${v.name}" עודכנה`); this.drawQuick(); } } }, 'עדכן'),
        h('button', { class: 'small x', title: `מחיקת "${v.name}"`, 'aria-label': `מחיקת "${v.name}"`, onclick: async () => { if (await askConfirm(`למחוק את "${v.name}"?`, { ok: 'מחק', danger: true })) { P.remove(v.id); this.drawQuick(); } } }, '✕'))),
      h('button', { class: 'primary', 'data-q': 'save', onclick: save }, 'שמור את מה שמוצג עכשיו'), h('button', { class: 'q-row' + (this.app.store.get().finished ? ' on' : ''), 'data-q': 'finished', onclick: () => { this.setFinished(!this.app.store.get().finished); this.drawQuick(); } }, this.app.store.get().finished ? 'חזרה מבית גמור' : 'בית גמור'), all, h('button', { class: 'q-row', 'data-q': 'all', onclick: () => { P.current = null; this.showAll(); this.drawQuick(); } }, 'הצג הכול'), h('button', { class: 'q-row', 'data-q': 'plan', onclick: () => { this.quick(false); this.openPlan(); } }, 'תוכנית הבית עם המפסקים'), this.gypsumBox(), this.fanBox(), this.seeBox());
  }
  // nothing turns see-through by itself (Avihai 24.12.2026: "רק אם אני בוחר"): only the sliders and the switch under "שקיפות". One press puts all back to 100%
  opaque() {
    const s = this.app.store.get(); this.app.store.set({ floors: Object.fromEntries(Object.entries(s.floors).map(([k, v]) => [k, { ...v, opacity: 1 }])), partOpacity: {}, showHidden: false, ...(s.plumbing ? { plumbing: { ...s.plumbing, xray: false } } : {}) }, { label: 'opacityReset' });
    this.toast('הכול ב-100%, בלי שקיפות');
  }
  hiddenNow(s = this.app.store.get()) {
    const { app } = this; const seq = app.data.tags.sequence, last = seq.length - 1, R = [];
    const FL = (id) => app.data.tags.floors.find(f => f.id === id)?.label || id;
    if (s.stageIndex < last) R.push({ k: 'stage', t: `ציר הבנייה עומד על שלב ${s.stageIndex + 1} "${seq[s.stageIndex]?.label}" – מה שנבנה אחריו לא מוצג`, b: 'עד הסוף', p: { stageIndex: last } });
    if (s.systemFilter) R.push({ k: 'sys', t: 'מצב "רק שלד": אינסטלציה, חשמל, גמרים ופיתוח לא מוצגים', b: 'בטל', p: { systemFilter: null, alsoLayers: [] } });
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
    if (off.length && !s.finished) R.push({ k: 'layers', t: `${off.length} שכבות כבויות: ${off.slice(0, 5).map(name).join(', ')}${off.length > 5 ? ' ועוד' : ''}`, b: 'הדלק', p: { layers: { ...s.layers, ...Object.fromEntries(off.map(id => [id, true])) } } });
    // filters of the pipes (floor / findings severity) that are kept in the plumbing state – they hide pipes with no switch in sight
    const plf = Object.entries(s.plumbing?.floors || {}).filter(([, v]) => v === false).map(([k]) => app.data.plumbingDisplay?.floors?.[k] || k),
      pls = Object.values(s.plumbing?.severity || {}).some(v => v === false);
    if (plf.length || pls) R.push({ k: 'plf', t: `צנרת מסוננת: ${[plf.length && 'בלי ' + plf.join(', '), pls && 'חלק מממצאי הבדיקה מוסתרים'].filter(Boolean).join(' · ')}`, b: 'החזר', p: { plumbing: { ...s.plumbing, floors: {}, severity: {} } } });
    if (s.elShow && !s.elCircuit) R.push({ k: 'elShow', t: `חשמל: מוצגים רק ${this.app.modules.electrical.circuits.KINDS.filter(k => k.ids.some(i => s.elShow.includes(i))).map(k => k.label).join(', ') || 'הקווים שנבחרו'}`, b: 'כל הקווים', p: { elShow: null } });
    if (s.elCircuit) R.push({ k: 'elLine', t: `חשמל: מוצג רק קו ${s.elCircuit}`, b: 'כל הקווים', p: { elCircuit: null } });
    if (s.showHidden || s.plumbing?.xray) R.push({ k: 'xray', t: 'שקיפות: בטון וקרקע שקופים', b: 'בטל', p: { showHidden: false, ...(s.plumbing ? { plumbing: { ...s.plumbing, xray: false } } : {}) } });
    return R;
  }
  showAll(say = true) {
    this.setFinished(false);
    const s = this.app.store.get(); const patch = {};
    for (const r of this.hiddenNow(s)) Object.assign(patch, r.p);
    if (Object.keys(patch).length) this.app.store.set(patch, { label: 'showAll' });
    if (say) this.toast('הכול מוצג – עד השלב האחרון, בלי חתך, כל הקומות והשכבות');
  }
  // Control centre (rebuilt shorter 22.12.2026 – "יותר מדי כפתורים כדי להציג את אותם דברים"): one floor row, then one line per subject
  // with ONE switch; opening a line shows its layers in building order. Every layer is in exactly one place. What is hidden shows
  // as one line only when something is hidden.
  panel_control() {
    const { app } = this; const s = app.store.get(), P = app.prefs, PR = app.proposals, seq = app.data.tags.sequence;
    const wrap = h('div', { class: 'cc' });
    const keep = (key, el, dflt) => { const o = this.ccOpen ||= new Map(); el.open = o.has(key) ? o.get(key) : !!dflt; el.addEventListener('toggle', () => o.set(key, el.open)); return el; };
    const setL = (patch) => app.store.set({ layers: { ...app.store.get().layers, ...patch } }, { label: 'layer' });
    // the switch inside a summary: a click on it must not open / close the list
    const sw = (state, title, fn) => { const i = h('input', { type: 'checkbox', title, 'aria-label': title, checked: state === true, onclick: (e) => e.stopPropagation(), onchange: (e) => fn(e.target.checked) }); i.indeterminate = state === null; return i; };

    // 1. hidden now – only when something is
    const H = this.hiddenNow(s);
    if (H.length) wrap.append(h('div', { class: 'cc-hidden some' }, h('div', { class: 'cc-hhead' }, h('b', {}, 'חלק מהבית מוסתר'), h('button', { class: 'primary small', onclick: () => this.showAll() }, 'הצג הכול')),
      keep('why', h('details', { class: 'cc-more' }, h('summary', {}, `מה מוסתר (${H.length})`), ...H.map(r => h('div', { class: 'cc-why' }, h('span', {}, r.t), h('button', { class: 'small', onclick: () => app.store.set(r.p, { label: 'show' }) }, r.b)))), false)));

    // 2. floors
    wrap.append(h('div', { class: 'cc-sec' }, h('h4', {}, 'קומות'), this.viewModes(keep)));

    // 3. subjects
    // subjects and rows: data/config/layers.json "subjects". A row = several layers with one switch; a layer that is not listed there gets its own row at the end
    const known = this.layerSteps(), envSet = new Set(this.envIds()), D = app.defaults.layers, LG = app.display.framing.kindColors?.legend || [];
    const all = app.data.layers.groups.filter(g => g.implemented).flatMap(g => g.layers.filter(l => l.implemented !== false)), label = Object.fromEntries(all.map(l => [l.id, l.label]));
    const listed = new Set(app.data.layers.subjects.flatMap(x => x.rows.flatMap(r => r.layers)));
    const SUBJ = app.data.layers.subjects.map(x => ({ ...x, rows: [...x.rows, ...(x.id === 'more' ? all.filter(l => !listed.has(l.id) && l.id in known).map(l => ({ label: l.label, layers: [l.id] })) : [])]
      .map(r => ({ ...r, layers: r.layers.filter(i => i in label) })).filter(r => r.layers.length || r.quality) })).filter(x => x.rows.length);
    const set = (id) => envSet.has(id) && id !== 'northArrow' ? s.layers[id] === true : s.layers[id] !== false;
    const isOn = (id) => { if (!set(id)) return false; const b = this.blocked(id, s); return !b.sys && !b.stage && !b.floor; };   // a switch is on only when its layers can be seen
    // one tap: anything shown -> all off (what was shown is remembered); off -> back to what was shown, or the usual set the first time
    const flip = (key, ids, x) => (v) => {
      const st = app.store.get(), W = this.shownWere ||= new Map(), now = ids.filter(isOn), was = ids.filter(set), also = st.alsoLayers || []; let patch;
      if (v) {
        const usual = ids.filter(i => D[i] !== false), on = was.length ? was : W.get(key)?.length ? W.get(key) : usual.length ? usual : ids;
        patch = { layers: { ...st.layers, ...Object.fromEntries(on.map(i => [i, true])) }, ...this.unblock(on, st) };
        if (x.seeThrough) patch.plumbing = { ...(st.plumbing || {}), floors: {} };   // the pipes run inside concrete and soil. See-through is his own switch (opaque)
      } else {
        W.set(key, now); const added = st.systemFilter ? now.filter(i => also.includes(i)) : [];   // added on top of "רק שלד": only taken off it
        patch = { layers: { ...st.layers, ...Object.fromEntries(now.filter(i => !added.includes(i)).map(i => [i, false])) }, ...(added.length ? { alsoLayers: also.filter(i => !added.includes(i)) } : {}) };
      }
      if (ids.includes('ownerChanges')) patch.proposals = v;   // the red marks: one state (redSwitch)
      if (ids.includes('plProposal')) patch.plumbing = { ...(patch.plumbing || st.plumbing || {}), proposal: patch.layers.plProposal !== false };   // the plumbing module's "with proposal" mode follows its layer
      app.store.set(patch, { label: 'layer' });
    };
    const box = h('div', { class: 'cc-sec' }, h('h4', {}, 'מה מוצג'));
    for (const x of SUBJ) {
      const ids = x.rows.flatMap(r => r.layers), n = ids.filter(isOn).length;
      const row = (r) => {
        if (r.red) return this.redSwitch();
        if (r.quality) { const q = s.quality[r.quality] !== false; return h('label', { class: 'row lrow' + (q ? ' on' : ''), 'data-quality': r.quality }, h('span', {}, r.label), h('input', { type: 'checkbox', checked: q, onchange: (e) => app.store.set({ quality: { ...app.store.get().quality, [r.quality]: e.target.checked } }, { label: r.quality }) })); }
        const on = r.layers.some(isOn), col = LG.find(([t]) => t === r.colorOf)?.[1];
        const el = h('label', { class: 'row lrow' + (on ? ' on' : ''), 'data-layers': r.layers.join(' '), title: r.layers.map(i => label[i]).join('\n') },
          col ? h('i', { class: 'cc-col', style: `background:${col}` }) : '', h('span', {}, r.label), h('input', { type: 'checkbox', checked: on, onchange: (e) => flip(r.layers.join(), r.layers, x)(e.target.checked) }));
        // pale = on, and nothing of it can be seen. Asked after the model itself has changed: the panel is drawn first, and a row switched on again stayed pale (Avihai 26.12.2026)
        if (on) queueMicrotask(() => { const its = app.registry.items.filter(i => r.layers.includes(i.tags.layer)); if (its.length && !its.some(i => i.object.visible)) { el.classList.add('cc-dark'); el.title = 'לא נראה עכשיו: קומה מוסתרת, חתך או שלב בנייה מוקדם\n' + el.title; } });
        return el;
      };
      box.append(keep('s:' + x.id, h('details', { class: 'cc-step', 'data-subject': x.id }, h('summary', {}, h('span', {}, x.label), sw(n > 0, `${x.label}: הצגה / הסתרה`, flip(x.id, ids, x))),
        ...(x.id === 'el' && app.modules.electrical?.circuits ? [cabinet(app, h), h('details', { class: 'cc-more' }, h('summary', {}, 'שכבות החשמל, אחת אחת'), ...x.rows.map(row))] : x.id === 'tile' ? tilePanel(app, h, { isOn, row }) : x.rows.map(row))), false));
    }
    wrap.append(box);

    // 4. saved views – closed
    if (P) {
      const vs = P.list();
      wrap.append(keep('views', h('details', { class: 'cc-more' }, h('summary', {}, 'תצוגות שמורות'), h('div', { class: 'cc-views' },
        vs.length ? h('select', { class: 'vsel', title: 'התצוגות ששמרת', onchange: (e) => { if (e.target.value) { P.use(e.target.value); this.refreshPanel(); } } },
          h('option', { value: '' }, 'בחירת תצוגה…'), vs.map(v => h('option', { value: v.id, selected: v.id === P.current }, v.name))) : '',
        h('button', { title: 'שמירת מה שמוצג עכשיו בשם', onclick: async () => { const n = await askText('שם לתצוגה', 'התצוגה שלי'); if (n?.trim()) { P.save(n.trim(), true, false); this.toast(`"${n.trim()}" נשמרה`); this.refreshPanel(); } } }, 'שמירת התצוגה'))), false));
    }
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
        pl?.toggle ? h('button', { class: pl.isOn?.() ? 'on' : '', title: 'כל שכבות הצנרת דלוקות, בלי קרקע, בלי שלד וסביבה (לחיצה נוספת – חזרה)', onclick: () => pl.toggle() }, pl.isOn?.() ? '↩ חזרה לתצוגה רגילה' : '🔧 הצג את כל הצנרת') : '',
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
  viewModes(keep) {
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
    // one row: the whole house, or a floor. "עם מה שמתחת" = the floors below it and the plot stay
    const cur = upTo === ids.at(-1) ? null : upTo || only, below = !only;
    const pick = (id, withBelow) => id == null ? setFloors(() => true) : withBelow ? setFloors(k => site.includes(k) || (ids.indexOf(k) >= 0 && ids.indexOf(k) <= ids.indexOf(id))) : setFloors(k => k === id);
    const FS = { unit: 'מרתף' };
    const line = (label, on, fn) => h('label', { class: 'row lrow' + (on ? ' on' : '') }, h('span', {}, label), h('input', { type: 'checkbox', checked: on, onchange: (e) => fn(e.target.checked) }));
    const skel = !!s.systemFilter;
    return h('div', { class: 'vm' },
      h('div', { class: 'seg small vm-floors' }, h('button', { class: cur == null && !this.hiddenNow(s).some(x => !['layers', 'plf', 'xray'].includes(x.k)) ? 'on' : '', title: 'כל הבית: כל הקומות, כל השלבים, בלי חתך ובלי "רק שלד"', onclick: () => this.showAll() }, 'הכול'),
        ...B.map(f => h('button', { class: cur === f.id ? 'on' : '', onclick: () => pick(f.id, below) }, FS[f.id] || f.label))),
      cur != null ? line('עם מה שמתחת', below, (v) => pick(cur, v)) : '',
      line('רק שלד', skel, (v) => app.store.set(v ? { stageIndex: app.registry.stepById('skeletonEnd'), systemFilter: app.data.tags.skeletonSystems, alsoLayers: [] } : { systemFilter: null, alsoLayers: [], stageIndex: app.data.tags.sequence.length - 1 }, { label: 'skeleton' })),
      this.unitBox(), this.stairBox(), this.seeBox());   // the gypsum has a subject of its own (Avihai 26.12.2026: "תן לו חלון משלו")
  }

  // the house as it will look: plaster, tiles, cladding and garden on, lines and markings off (display.json finishedLook). Off = back to what was shown before
  setFinished(on) {
    const { app } = this, s = app.store.get(), F = app.data.display.finishedLook; if (!!s.finished === on) return;
    if (!on) return app.store.set({ ...s.finished, finished: null }, { label: 'finished' });
    const { layers, quality, proposals, systemFilter, alsoLayers, stageIndex } = s, set = (ids, v) => Object.fromEntries(ids.filter(i => i in layers && !app.prefs?.isDropped(i)).map(i => [i, v]));
    app.store.set({ finished: { layers, quality, proposals, systemFilter, alsoLayers, stageIndex }, layers: { ...layers, ...set(F.on, true), ...set(F.off, false) }, proposals: false, systemFilter: null, alsoLayers: [],
      stageIndex: app.data.tags.sequence.length - 1, quality: { ...quality, kindColors: false, labels: false, houseAxes: false } }, { label: 'finished' });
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
      h('label', { class: 'col' }, `מיקום: ${sec.vPos.toFixed(2)} מ' ממרכז המגרש`,
        h('input', { type: 'range', min: -40, max: 40, step: 0.05, value: sec.vPos, oninput: (e) => set({ vPos: +e.target.value }, 'secV') })));
  }

  panel_tools() {
    const { app } = this; const m = app.tools.measure;
    const val = (it) => it.what === 'אלכסון' ? it.d3 : Math.max(Math.abs(it.dx), Math.abs(it.dy), Math.abs(it.dz));
    return h('div', { class: 'measure-panel' },
      m.items.length ? '' : h('p', { class: 'muted' }, 'מתחילים מ"מדידה" בסרגל הכלים.'),
      h('p', { class: 'muted' }, m.axesText()),
      h('h4', {}, 'מדידות'),
      m.items.length ? h('table', { class: 'mtable' }, h('tbody', {}, m.items.map((it, i) => h('tr', {}, h('td', {}, String(i + 1)), h('td', {}, it.box ? it.name : it.what),
        h('td', {}, h('b', {}, it.box ? [it.box.l, it.box.w, it.box.h].map(v => v.toFixed(3)).join(' × ') : val(it).toFixed(3))),
        h('td', { class: 'acts' }, h('button', { class: 'small', onclick: () => m.focus(i) }, 'הצג'), h('button', { class: 'small x', title: 'מחיקה', onclick: () => m.remove(i) }, '✕'))))))
        : h('p', { class: 'muted' }, 'אין מדידות.'),
      m.items.length ? h('div', { class: 'btns' }, h('button', { onclick: () => this.copy(m.toText(), 'המדידות הועתקו') }, 'העתקה'), h('button', { onclick: () => m.clearAll() }, 'ניקוי')) : '');
  }

  // navigation (13.12.2026, one place for each button): the overview / top / plan view, walking and the minimap are the toolbar
  // buttons (⌂ ⊙ ▣ 🚶 🗺) and walking speed / view angle show on screen while walking – here only what has no button elsewhere:
  // the other viewpoints, the plot's corner points and the camera places you saved
  panel_nav() {
    const { app } = this; const s = app.store.get();
    const vps = app.nav.viewpoints(), quick = new Set(['overview', 'top']);
    const named = vps.filter(v => !quick.has(v.id) && !v.id.startsWith('pt')), pts = vps.filter(v => v.id.startsWith('pt'));
    const o = this.ccOpen ||= new Map(), pd = h('details', { class: 'cc-step' }, h('summary', {}, h('span', {}, 'נקודות הגבול של המגרש'), h('small', {}, String(pts.length))),
      h('div', { class: 'list' }, pts.map(v => h('button', { class: 'li', onclick: () => app.nav.goTo(v) }, v.label))));
    pd.open = !!o.get('nav-pts'); pd.addEventListener('toggle', () => o.set('nav-pts', pd.open));
    return h('div', {},
      h('p', { class: 'muted' }, 'מבט כללי ⌂, מבט על ⊙, מבט תוכנית ▣, הליכה 🚶 ומפה קטנה 🗺 – בסרגל הכלים שליד המודל (⋯ בטלפון).'),
      h('h4', {}, 'נקודות מבט'),
      h('div', { class: 'list' }, named.map(v => h('button', { class: 'li', onclick: () => app.nav.goTo(v) }, v.label + (v.stage || v.step ? ' (מזיז את ציר הבנייה)' : '')))),
      pts.length ? pd : '',
      h('h4', {}, 'מקומות מצלמה ששמרת'),
      s.bookmarks.length ? '' : h('p', { class: 'muted' }, 'עוד לא שמרת. שומר רק את מקום המצלמה. לשמירת מה שמוצג (שכבות, שלב) – 💾 במרכז התצוגה.'),
      h('div', { class: 'list' }, s.bookmarks.map((b, i) => h('div', { class: 'li2' },
        h('button', { class: 'li', onclick: () => app.restoreView(b) }, b.name),
        h('button', { class: 'x', title: 'מחק', onclick: () => app.store.set({ bookmarks: s.bookmarks.filter((_, j) => j !== i) }, { label: 'bm' }) }, '✕')))),
      h('button', { onclick: async () => { const name = await askText('שם למקום המצלמה:', `מבט ${s.bookmarks.length + 1}`); if (name) app.store.set({ bookmarks: [...s.bookmarks, { name, ...app.currentView() }] }, { label: 'bm' }); } }, '＋ שמור את מקום המצלמה'),
      h('h4', {}, 'הליכה'),
      h('p', { class: 'muted' }, 'כפתור 🚶 בסרגל הכלים. הליכה בגובה עיניים על הרצפות, המדרגות והקרקע (מה שמוצג בשלב הנוכחי), בלי לעבור דרך קירות. מתחילים בנקודה שבמרכז המסך. מהירות וזווית ראייה – בפס שמופיע על המסך בזמן ההליכה. מחשב: חיצים/WASD, גרירה להסתכלות, 1/2/3 מהירות, Shift האצה. טלפון: ג׳ויסטיק וגרירה.'));
  }

  // the proposals layer: mode switch + the list of changes (name, note, status; click = jump to it) + the queries
  // the one switch of everything marked red in the model (Avihai 23.12.2026) – same state in "בקרה" and in "תצוגה"
  redSwitch() {
    const P = this.app.proposals, on = !!this.app.store.get().proposals; if (!P) return '';
    return h('label', { class: 'row lrow red-switch' + (on ? ' on' : ''), 'data-layers': 'ownerChanges attentionMarks' }, h('span', {}, `סימון באדום במודל (${P.count()})`), h('input', { type: 'checkbox', checked: on, onchange: (e) => P.setMode(e.target.checked) }));
  }
  proposalsBox() {
    const { app } = this; const s = app.store.get(), P = app.proposals;
    if (!P) return '';
    const on = !!s.proposals;
    const box = h('div', { class: 'proposals' },
      h('h4', {}, 'הצעות לשינוי (הסימונים האדומים)'),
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
    const isDone = (c) => c.kind === 'applied' || ['approved', 'rejected'].includes(P.status(c.id));
    const closed = P.list.filter(isDone), o = this.ccOpen ||= new Map();
    box.append(...P.list.filter(c => !isDone(c)).map(row));
    if (closed.length) { const d = h('details', { class: 'cc-step done-box' }, h('summary', {}, h('span', {}, 'הוחלט'), h('small', {}, String(closed.length))), closed.map(row));
      d.open = !!o.get('done:prop'); d.addEventListener('toggle', () => o.set('done:prop', d.open)); box.append(d); }
    const qs = (app.data.ownerChanges?.changes || []).filter(c => c.kind === 'query');
    if (qs.length) box.append(h('h4', {}, 'לבירור (לא בשכבת ההצעות)'), ...qs.map(c => h('div', { class: 'oc query' },
      h('a', { href: '#', class: 'ptitle', onclick: (e) => { e.preventDefault(); P.go(c); } }, `${c.id} · ${c.title}`), h('details', {}, h('summary', {}, 'הערה'), h('div', {}, c.description)))));
    if (P.unsure.length) box.append(h('h4', {}, `לא מאומת מול תוכנית (${P.unsure.length})`), ...P.unsure.map(u => h('div', { class: 'oc query' },
      h('a', { href: '#', class: 'ptitle', onclick: (e) => { e.preventDefault(); P.goUnsure(u); } }, u.title), h('details', {}, h('summary', {}, u.whom), h('div', {}, u.what)))));
    box.append(h('div', { class: 'muted' }, P.where === 'db' ? 'הסטטוסים נשמרים במסד הארטיפקט – קלוד יסנכרן ל-owner-changes.json.' : 'הסטטוסים נשמרים בדפדפן הזה.'));
    return box;
  }

  panel_notes() {
    const { app } = this; const s = app.store.get();
    return h('div', {}, this.redSwitch(),
      h('p', { class: 'muted' }, 'הערות ושאלות לאדריכל / לקונסטרוקטור: לחיצה על רכיב במצב "הערה" פותחת חלון כתיבה. הוראות תיקון למודל – בלשונית "תיקונים לקלוד".'),
      h('div', { class: 'btns' },
        h('button', { class: app.activeTool === 'note' ? 'on' : '', onclick: () => app.setTool('note') }, '📝 הוסף הערה'),
        h('button', { onclick: () => this.copy(app.tools.notes.toText(), 'כל ההערות הועתקו') }, '📋 העתק את כל ההערות')),
      this.proposalsBox(),
      h('h4', {}, 'הערות ותיקונים'),
      s.notes.length ? this.foldDone('notes', s.notes, (n, i) => h('li', { class: n.done ? 'done' : '' },
        h('div', {}, n.text), h('small', {}, `${n.component || '—'} · ${app.coords.fmtH(n.H)}`),
        h('div', { class: 'btns' },
          h('button', { class: 'small', onclick: () => app.flyToPoint(n) }, 'הצג'),
          h('button', { class: 'small', onclick: () => app.store.set({ notes: s.notes.map((x, j) => j === i ? { ...x, done: !x.done } : x) }, { label: 'note' }) }, n.done ? 'פתח מחדש' : 'סמן כבוצע'),
          h('button', { class: 'small', onclick: async () => { const t = await askText('עריכת הערה:', n.text); if (t != null) app.store.set({ notes: s.notes.map((x, j) => j === i ? { ...x, text: t } : x) }, { label: 'note' }); } }, 'ערוך'),
          h('button', { class: 'small x', onclick: () => app.store.set({ notes: s.notes.filter((_, j) => j !== i) }, { label: 'note' }) }, 'מחק')))) : h('p', { class: 'muted' }, 'אין הערות עדיין.'));
  }

  // a numbered list: what is open first; what is done sits in one closed line below it (kept, not deleted)
  foldDone(key, items, li) {
    const all = items.map((n, i) => { const e = li(n, i); e.value = i + 1; return [n, e]; }), open = all.filter(([n]) => !n.done), done = all.filter(([n]) => n.done);
    const o = this.ccOpen ||= new Map();
    const d = done.length ? h('details', { class: 'cc-step done-box' }, h('summary', {}, h('span', {}, 'טופלו'), h('small', {}, String(done.length))), h('ol', { class: `notes ${key}` }, done.map(x => x[1]))) : '';
    if (d) { d.open = !!o.get('done:' + key); d.addEventListener('toggle', () => o.set('done:' + key, d.open)); }
    return h('div', {}, open.length ? h('ol', { class: `notes ${key}` }, open.map(x => x[1])) : h('p', { class: 'muted' }, 'אין פריטים פתוחים.'), d);
  }

  panel_fixes() {
    const { app } = this; const T = app.tools.fixes; if (!T) return h('div', {});
    const A = Object.fromEntries(T.constructor.actions());
    const st = T.state;
    const conn = st === 'online' ? ['ok', 'מחובר: ההערות נשמרות במודל וקלוד קורא אותם ישירות.']
      : st === 'local' ? ['warn', 'לא מחובר לשרת (פתיחה מחוץ ל-claude.ai): ההערות נשמרות בדפדפן הזה בלבד – העתק ושלח לקלוד.']
      : st === 'loading' ? ['', 'מתחבר…'] : st === 'slow' ? ['warn', 'החיבור איטי – ההערות עלולות לא להתעדכן עדיין.'] : ['warn', 'אין חיבור לשמירת הערות.'];
    const list = T.items;
    return h('div', {}, this.redSwitch(),
      h('p', { class: 'muted' }, 'הערות שנכתבו על אלמנטים. להערה חדשה: לחיצה על האלמנט, פרטים, הערה לקלוד. אפשר גם פשוט להגיד.'),
      h('div', { class: 'fix-conn ' + conn[0] }, conn[1]),
      h('div', { class: 'btns' },
        h('button', { onclick: () => this.copy(T.toText(), 'כל ההערות הועתקו') }, '📋 העתק הכול')),
      h('div', { class: 'btns seg', role: 'group', 'aria-label': 'סימון ההערות במודל' }, h('span', { class: 'muted' }, 'סימון ההערות במודל:'),
        ...[['all', 'הכול'], ['open', 'רק פתוחים'], ['off', 'כבוי']].map(([k, l]) => h('button', { class: 'small' + ((app.store.get().fixPins || 'open') === k ? ' on' : ''),
          onclick: () => { app.store.set({ fixPins: k }, { label: 'fix pins' }); this.refreshPanel('fixes'); } }, l))),
      h('h4', {}, `הערות (${list.filter(x => x.state !== 'done').length} פתוחים מתוך ${list.length})`),
      list.length ? this.foldDone('fixes', list.map(n => ({ ...n, done: n.state === 'done' })), (n, i) => h('li', { class: n.state === 'done' ? 'done' : '' },
        h('div', {}, h('b', {}, `ק${i + 1} · ${A[n.action] || n.action || ''} · ${n.elementId || ''}`), ' ', n.text),
        h('small', {}, `${n.elementName} · ${app.coords.fmtH(n.H)} · שלב: ${n.step || '—'}`),
        n.reply ? h('div', { class: 'fix-reply' }, `קלוד: ${n.reply}`) : null,
        h('div', { class: 'btns' },
          h('button', { class: 'small', onclick: () => app.flyToPoint(n) }, 'הצג'),
          h('button', { class: 'small', onclick: () => T.patch(n.id, { state: n.state === 'done' ? 'open' : 'done' }) }, n.state === 'done' ? 'פתח מחדש' : 'סמן כתוקן'),
          h('button', { class: 'small', onclick: async () => { const t = await askText('עריכת ההערה:', n.text); if (t != null && t.trim()) T.patch(n.id, { text: t.trim() }); } }, 'ערוך'),
          h('button', { class: 'small x', onclick: async () => { if (await askConfirm('למחוק את ההערה?', { ok: 'מחק', danger: true })) T.remove(n.id); } }, 'מחק')))) : h('p', { class: 'muted' }, 'אין הערות.'));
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

  panel_finishes() { return this.app.modules?.finishes?.panel(this) || h('div', { class: 'muted' }, 'אין נתוני גמרים'); }
  panel_hvac() { return hvacPanel(this.app, h); }
  panel_operate() { return controlPanel(this.app, h); }
  panel_electric() {
    const { app } = this; const el = app.data.tools.electrical;
    const S = app.data.electricalSupply, ED = app.data.electricalDisplay, E = app.modules.electrical;
    const goStep = (st) => {   // construction step of the supply + only the systems that matter for it, then frame the feeder
      const cur = app.store.get();
      app.store.set({ stageIndex: app.registry.stepById(st.step), layers: { ...cur.layers, elSupply: true } }, { label: 'elStep' });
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
      h('h4', {}, 'לוח לכל יחידת דיור, ישירות מהפילר (הצעה)'),
      h('table', { class: 'kv' }, ...UN.units.map(u => tr(`${u.panel.id} · ${u.name}`, `ליד ${u.door} · ${u.feeder.protection} · ${u.feeder.length_m.toFixed(1)} מ'${u.warning ? ' · ⚠' : ''}`)),
        tr('מונים', `${UN.subMeter.count} × ${UN.subMeter.type} – ${UN.subMeter.where}`), tr('בדיקות', `${UN.summary.checks} · נכשלו ${UN.summary.failed}`)),
      h('div', { class: 'list' }, UN.units.map(u => h('button', { class: 'li', onclick: () => {
        const cur = app.store.get(); app.store.set({ stageIndex: app.registry.stepById('finishes'), layers: { ...cur.layers, elSupply: true } }, { label: 'elUnit' });
        const it = E?.items.find(i => i.meta.id === u.panel.id); if (it) app.tools.search.show(it); } }, `הצג את ${u.panel.id}`)))) : null;
    // the shutter circuits (data/electrical/shutters.json, src/electrical/shutters.js)
    const SH = app.data.electricalShutters, openSh = (m) => { const o = app.modules.windows?.shutters.find(s => s.it.id === m.window && s.item.object.visible) || app.modules.windows?.shutters.find(s => s.it.id === m.window); if (o) { app.tools.search.show(o.item); app.tools.shutter.open(o, 'motor'); } };
    const shutters = SH ? h('div', {}, h('h4', {}, 'חשמל לתריסים (הצעה)'),
      ...SH.circuits.map(c => h('div', {}, h('table', { class: 'kv' }, tr(`${c.id} · ${c.name}`, `מלוח ${c.panel} · ${c.breaker} · פחת ${c.rcd_mA} מ"א`), tr('מפסק ← מנוע', `${c.motorCable} · ${c.motorLength_m.toFixed(1)} מ' בקירות`)),
        h('div', { class: 'btns' }, ...[...new Map(c.motors.map(m => [m.window, m])).values()].map(m => h('button', { class: 'small', title: 'המנוע בתוך הארגז', onclick: () => openSh(m) }, m.window)))))) : null;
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
        ...PT.zones.map(z => h('tr', { class: 'click', onclick: () => showZone(z), title: z.note || '' }, h('td', {}, z.name), ...T.map(t => h('td', { class: z.placed[t] !== z.counts[t] + (z.extra?.[t] || 0) ? 'warn' : '' }, String(z.placed[t] || ''))))),
        h('tr', {}, h('td', {}, h('b', {}, 'סה"כ')), ...T.map(t => h('td', {}, h('b', {}, String(PT.summary.placed[t])))))),
      h('table', { class: 'kv' }, tr('קרניז LED היקפי', `${PT.summary.coves_m.toFixed(1)} מ'`), tr('עמדות מפסקים', String(PT.summary.switchStations)),
        tr('בדיקות', `${PT.checks.length} · נכשלו ${PT.summary.checksFailed}`),
        ...PT.notPlaced.map(n => tr(`לא הוצב: ${n.name}`, n.why))),
      h('div', { class: 'btns' },

        h('button', { class: 'small', onclick: () => this.copy(PT.points.map(p => [p.id, p.zone, p.typeName, p.label, p.mount, p.heightAboveFloor ?? '', p.H].join('\t')).join('\n'), 'רשימת הנקודות הועתקה') }, '📋 העתק רשימת נקודות'))) : null;
    const more = (t, x) => x && h('details', { class: 'elmore' }, h('summary', {}, t), x);
    return h('div', {}, h('button', { class: 'primary elopen', 'data-act': 'plan', onclick: () => this.openPlan() }, 'תוכנית הבית עם המפסקים'), h('button', { class: 'elopen', 'data-act': 'lines', onclick: () => this.openLine() }, 'קו אחר קו: איפה כל קו עובר'), electricBoard(app, h), more('נקודות לכל חדר', points), more('חשמל לתריסים', shutters), more('חיבור מהפילר ללוח הראשי', supply), more('לוחות יחידות הדיור', units));
  }

  get fan() { return this.fan_ ||= new ColourFan(this.app, h); }
  get hub() { return this.hub_ ||= new PlansHub(this.app, h); }
  get plans() { return this.plansView ||= new PlansView(this.app, h); }
  panel_plans() { return this.plans.panel(); }
  get systems() { return this.systemsView ||= new SystemsView(this.app, h); }
  panel_systems() { return this.systems.panel(); }
  get plan() { return this.ePlan ||= new ElectricPlan(this.app, h); }
  openTiles(id, tab) { (this.tilePlans ||= new TilePlans(this.app, h)).open(id, tab); }
  openPlan(floor) { this.plan.mode = 'points'; this.plan.open(floor); }
  openLine(id) { if (this.center?.on) this.center.toPlan(null, id || null); else this.plan.openLine(id); }

  panel_settings() {
    const { app } = this; const s = app.store.get();
    const q = s.quality; const P = app.prefs;
    const dropped = P ? app.data.layers.groups.flatMap(g => g.layers.filter(l => P.isDropped(l.id))) : [];
    const L = s.layers, gyp = ['droppedCeiling', 'droppedFrame'], sw = (label, ids, note) => h('label', { class: 'row' }, h('input', { type: 'checkbox', 'data-drop': ids.join(), checked: ids.some(i => L[i] !== false), onchange: (e) => { app.store.set({ layers: { ...app.store.get().layers, ...Object.fromEntries(ids.map(i => [i, e.target.checked])) } }, { label: 'drop' }); this.refreshPanel('settings'); } }), h('span', {}, label), note ? h('small', { class: 'muted' }, note) : '');
    return h('div', {},
      h('div', { class: 'views' }, h('h4', {}, 'הנמכות תקרה'), sw('להציג הנמכות תקרה', gyp),
        gyp.some(i => L[i] !== false) ? [sw('לוחות גבס', ['droppedCeiling'], 'בלי הלוחות רואים את הניצבים'), sw('ניצבים ומתלים', ['droppedFrame'])] : '',
        h('p', { class: 'muted' }, 'קומת קרקע 60 ס"מ מתחת לבטון. קומה א\' והחלל הגבוה 15 ס"מ, זמני. לוח גבס גולמי, הצבע אחר כך.')),
      dropped.length ? h('div', { class: 'views' }, h('h4', {}, 'שכבות שהוסרו מהמודל שלך'),
        ...dropped.map(l => h('div', { class: 'row lrow' }, h('span', {}, l.label), h('button', { class: 'small', onclick: () => { P.undrop(l.id); this.refreshPanel('settings'); } }, 'החזר למודל')))) : '',
      h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: q.ao, onchange: (e) => app.store.set({ quality: { ...q, ao: e.target.checked } }, { label: 'q' }) }), 'Ambient Occlusion'),
      h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: q.shadows, onchange: (e) => app.store.set({ quality: { ...q, shadows: e.target.checked } }, { label: 'q' }) }), 'צללים'),
      // labels (🏷) and the minimap (🗺) are toolbar buttons – not repeated here (13.12.2026)
      h('p', { class: 'muted' }, 'תוויות 🏷 ומפה קטנה 🗺 – בסרגל הכלים. ייצוא, ייבוא וצילום מסך – בפס העליון (⤓ ⤒ 📷).'),
      h('label', { class: 'col' }, `חשיפה: ${q.exposure.toFixed(2)}`, h('input', { type: 'range', min: 0.4, max: 1.8, step: 0.05, value: q.exposure, oninput: (e) => app.store.setCoalesced('exp', { quality: { ...app.store.get().quality, exposure: +e.target.value } }) })),
      h('div', { class: 'btns' },
        h('button', { onclick: async () => { if (await askConfirm('לאפס את כל ההגדרות (כולל הערות ומבטים שמורים)?', { ok: 'איפוס', danger: true })) app.store.reset(); } }, 'איפוס הגדרות')),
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
      h('div', { class: 'btns' })),
      h('div', { class: 'stg-track' }, this.stageRange, ticks),
      this.buildCutRow());
    bar.querySelector('.stg-head .btns').prepend(this.cutBtn);
    // the bottom bar is gone (Avihai 12.12.2026): its timeline and cut are in the control center
    this.stageBox = h('div', { class: 'cc-stage' + (this.tab === 'control' ? '' : ' hidden') }, h('div', { class: 'cc-owner' }, this.ownerBtn()), h('h4', {}, 'ציר הבנייה'), ...bar.childNodes);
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
    } }, 'חתך');
    const legend = h('span', { class: 'cut-legend' }, ST.legend().map(c => h('span', { title: c.label }, h('i', { style: c.style }), h('small', {}, c.label))));
    // six fixed states (Avihai 13.11.2026): 10 / 40 / 120 cm, lintel band, dropped ceiling, full height
    const goPreset = (p) => {
      const f = this.cutFloorSel.value, lvl = ST.presetLevel(f, p); if (lvl == null) return;
      app.store.set({ section: { ...app.store.get().section, hOn: true, hideBeams: false, wFloor: f, hLevel: +lvl.toFixed(3) } }, { label: 'wallCut' });
    };
    this.cutPresets = (W.presets || []).map(p => { const b = h('button', { class: 'small cut-pre', onclick: () => goPreset(p) }, p.label); b._p = p; return b; });
    // black plan (Avihai 13.11.2026): every fill black – an architect's plan, pleasant from above for furniture planning
    this.monoBtn = h('button', { class: 'small cut-mono', title: 'תוכנית בשחור: כל המילויים בשחור (לתכנון ריהוט) – לחיצה נוספת: צבעים לפי סוג', onclick: () => {
      const sec = app.store.get().section; app.store.set({ section: { ...sec, mono: !sec.mono } }, { label: 'mono' }); } }, ST.C.mono?.label || '◼');
    this.cutRow = h('div', { class: 'stg-cut' }, this.cutFloorSel, h('span', { class: 'cut-pres' }, this.cutPresets), this.cutRange, this.cutVal, this.monoBtn, legend);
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
  // the element card (Avihai 22.12.2026): at the side – over the panel on a computer, low at the bottom on a phone – never over the element.
  // Its number, size, what it belongs to, where it stands, and the way inside. No action buttons: what to change he says to Claude.
  showInfo(info) {
    const el = this.$('info'); this.app.tools.inside?.close(); const SV = this.app.tools.shutter; if (SV?.on && SV.o.item !== info?.comp) SV.close();
    this.chip?.classList.toggle('low', !!info);
    if (!info) { el.classList.add('hidden'); return; }
    const T = this.app.data.tags, t = info.tags, step = t ? this.app.registry.range(t)[0] : -1, name = (list, id) => list.find(x => x.id === id)?.label;
    const line = (k, v, ltr) => v ? h('div', { class: 'ln' }, h('span', {}, k), h('b', ltr ? { dir: 'ltr' } : {}, v)) : '';
    const inside = this.app.tools.inside.possible(info.comp);
    el.replaceChildren(
      h('button', { class: 'x close', title: 'סגירה', onclick: () => { el.classList.add('hidden'); this.chip?.classList.remove('low'); this.app.tools.inside.close(); this.app.tools.shutter.close(); this.app.tools.inspect?.clear(); } }, ic('close')),
      h('small', { class: 'kick' }, 'אלמנט' + (info.number ? ' ' + info.number : '')),
      h('h3', {}, info.title),
      info.size ? h('div', { class: 'size' }, ...(info.comp?.meta.size || [['אורך', info.size[0].toFixed(2)], ['רוחב', info.size[1].toFixed(2)], ['גובה', info.size[2].toFixed(2)]]).map(([k, v]) => h('div', {}, h('b', { dir: 'ltr' }, v), h('small', {}, k)))) : '',
      h('div', { class: 'lines' }, t ? line('שייך ל', [name(T.floors, t.floor), name(T.systems, t.system)].filter(Boolean).join(' · ')) : '',
        step >= 0 ? line('נבנה בשלב', `${step + 1} · ${T.sequence[step].label}`) : '', line('מיקום', info.place, true)),
      (() => { const u = info.comp && this.app.proposals?.unsureOf(info.comp); return u ? h('div', { class: 'warn' }, h('b', {}, `לא מאומת · ${u.whom}: `), u.what) : ''; })(),
      info.comp?.meta.panel ? info.comp.meta.panel() : '',   // a live drawing of the element itself (the roller shutter)
      info.provisional ? h('div', { class: 'warn' }, 'ערך זמני') : '',
      inside ? h('div', { class: 'in' }, h('button', { class: 'primary go', onclick: (e) => this.openInside(info.comp, e.currentTarget) }, 'מבפנים')) : '',
      /^DC-/.test(info.comp?.meta.id || '') ? h('div', { class: 'in' }, h('button', { class: 'primary', 'data-act': 'gypsum-off', onclick: () => { this.showInfo(null); const S = this.app.store; S.set({ layers: { ...S.get().layers, droppedCeiling: false, droppedFrame: false } }, { label: 'drop' }); this.toast('הגבס כבוי. להחזיר: תצוגה, "גבס (הנמכות תקרה)"'); } }, 'כבה גבס')) : '',
      (() => { const w = PlansView.where(info.comp); return w ? h('div', { class: 'in' }, h('button', { class: 'small', 'data-act': 'plan-of', onclick: () => this.hub.structure(w.sheet, w.key) }, `בתוכנית ${w.sheet}`)) : ''; })(),
      info.comp?.tags.layer === this.app.data.tvFan.layer ? h('div', { class: 'in' }, h('button', { class: 'primary', 'data-act': 'fan', onclick: () => this.fan.open() }, 'מניפת צבעים')) : '',
      (() => { const q = this.systems.of(info.comp); return q ? h('div', { class: 'in' }, h('button', { class: 'small', 'data-act': 'edit-system', onclick: () => this.systems.open(q.id) }, `עריכה: ${q.name}`)) : ''; })(),   // its 3D Builds design
      (() => { const HB = this.app.data.howBuilt, m = info.comp?.meta, how = HB?.items[`body:${m?.bodyKind}`] || HB?.items[info.comp?.tags.layer];   // how it is built on site (Avihai 23.12.2026)
        return how ? h('details', { class: 'more how' }, h('summary', {}, 'איך בונים את זה'), h('ol', {}, how.map(x => h('li', {}, x))), h('div', { class: 'muted' }, HB.disclaimer)) : ''; })(),
      (() => { const d = h('details', { class: 'more' }, h('summary', {}, info.note ? 'פרטים והערה' : 'פרטים'),
        info.note ? h('div', { class: 'warn' }, info.note) : '',
        h('table', { class: 'kv' }, info.rows.map(([k, v]) => tr(k, v))),
        info.source ? h('div', { class: 'src' }, 'מקור: ', info.source) : '', info.comp && info.point ? this.noteLine(info) : '');
        d.open = !!this.infoOpen; d.addEventListener('toggle', () => { this.infoOpen = d.open; }); return d; })(),
      info.extra || '');
    // the close button stays, the text scrolls in its own box
    const body = h('div', { class: 'ibody' }); body.append(...[...el.childNodes].slice(1)); el.append(body); el.classList.remove('hidden');
  }
  // a written note – an option only, one line inside "פרטים"
  noteLine(info) {
    const T = this.app.tools.fixes, box = h('div', { class: 'wnote' });
    const link = h('button', { class: 'small', onclick: () => { const ta = h('textarea', { rows: 2, 'aria-label': 'הערה לקלוד' });
      box.replaceChildren(ta, h('button', { class: 'small primary', onclick: () => { if (!ta.value.trim()) return; T.add({ ...T.context(info.comp, info.point), text: ta.value, action: 'other' }); box.replaceChildren(link); } }, 'שמירה')); ta.focus(); } }, 'הערה לקלוד');
    box.append(link); return box;
  }
  async openInside(comp, btn) {
    const box = btn.parentElement; if (this.app.tools.inside.on) { this.app.tools.inside.close(); return; }
    btn.disabled = true; let r; try { r = await this.app.tools.inside.open(comp); } catch { r = null; } btn.disabled = false;
    if (!box.isConnected) { this.app.tools.inside.close(); return; }
    box.querySelectorAll('.in-out').forEach(e => e.remove());
    if (!r) { box.append(h('div', { class: 'in-out muted' }, 'הנתונים לא נטענו. כדאי לנסות שוב.')); return; }
    if (r.steel) btn.textContent = 'חזרה לבית';
    const list = (title, a) => a.length ? h('div', {}, h('small', {}, title), ...a.slice(0, 8).map(x => h('div', { class: 'bar' }, x))) : '';
    box.append(h('div', { class: 'in-out' },
      r.steel ? h('div', { class: 'tip' }, 'לחיצה על מוט אומרת מה הוא') : h('div', { class: 'warn' }, r.lines.length ? 'הברזל רשום בגיליון, בלי פריסה שאפשר לצייר' : 'אין לאלמנט הזה פריסת ברזל בתוכניות'),
      list(`הברזל בגיליון ${r.src || ''}`, r.lines), list('הערכה, לא כתוב בגיליון', r.steel ? r.est : []), ...(r.steel ? r.notes.map(n => h('div', { class: 'warn' }, n)) : [])));
  }
  insideTip(text) { const e = this.$('info').querySelector('.in-out .tip'); if (e) { e.textContent = text; e.classList.add('on'); } }
  insideClosed() { const e = this.$('info'); e.querySelectorAll('.in-out').forEach(x => x.remove()); const b = e.querySelector('.in .go'); if (b) b.textContent = 'מבפנים'; }
  // the part of the picture nothing covers (panel / card / toolbar), in pixels of the canvas
  freeArea() {
    const c = this.app.viewer.renderer.domElement.getBoundingClientRect(), f = { l: 0, r: c.width, t: 0, b: c.height }, m = this.isMobile();
    for (const id of ['topbar', 'panel', 'info', 'pv']) {
      const e = this.$(id); if (!e || e.classList.contains('hidden') || (id === 'pv' && document.body.classList.contains('pv-float')) || (m && document.body.classList.contains('remote')) || document.body.classList.contains('house-only')) continue; const q = e.getBoundingClientRect(); if (!q.width) continue;
      if (id === 'topbar') f.t = Math.max(f.t, q.bottom - c.top); else if (m) f.b = Math.min(f.b, q.top - c.top); else f.r = Math.min(f.r, q.left - c.left);
    }
    const fan = document.querySelector('.fan')?.getBoundingClientRect(); if (fan) m ? f.b = Math.min(f.b, fan.top - c.top) : fan.left - c.left < c.width - fan.width - 200 ? f.l = Math.max(f.l, fan.right - c.left) : f.r = Math.min(f.r, fan.left - c.left);   // the colour fan stands at the side, on a phone below
    return { ...f, W: c.width, H: c.height, w: Math.max(80, f.r - f.l), h: Math.max(80, f.b - f.t), cx: (f.l + f.r) / 2, cy: (f.t + f.b) / 2 };
  }
  // pixels -> scene: move target + camera together so that what is at the middle of the picture comes to (cx, cy)
  panFor(dist, fromX, fromY, toX, toY, right, up) {
    const v = this.app.viewer, k = 2 * dist * Math.tan(v.camera.fov * Math.PI / 360) / v.renderer.domElement.clientHeight;
    return right.clone().multiplyScalar(-(toX - fromX) * k).addScaledVector(up, (toY - fromY) * k);
  }
  flyCentred(point, dir, dist) {
    const v = this.app.viewer, f = this.freeArea(), d = v.dock || {}, right = new THREE.Vector3(0, 1, 0).cross(dir).normalize(), up = dir.clone().cross(right).normalize();
    const pan = this.panFor(dist, f.W / 2 - (d.right || 0) / 2, f.H / 2 - (d.bottom || 0) / 2, f.cx, f.cy, right, up), t = point.clone().add(pan);
    v.flyTo(t, t.clone().addScaledVector(dir, dist));
  }
  // look from a point to a point of the data: { lookITM, lookRel, fromITM, fromRel }, in the free part of the screen
  flyTo3(v) { const c = this.app.coords, a = c.toLocal(...v.lookITM, c.H0 + v.lookRel), d = c.toLocal(...v.fromITM, c.H0 + v.fromRel).sub(a), n = d.length(); this.flyCentred(a, d.divideScalar(n), n); }
  // the clicked point is under the card or the panel: slide the picture until it is in the free part
  keepVisible(point) {
    const { app } = this, v = app.viewer; if (app.nav.walking) return;
    const c = v.camera, q = point.clone().project(c), f = this.freeArea(), x = (q.x + 1) / 2 * f.W, y = (1 - q.y) / 2 * f.H, M = 30;
    if (x > f.l + M && x < f.r - M && y > f.t + M && y < f.b - M) return;
    const E = c.matrixWorld.elements, right = new THREE.Vector3(E[0], E[1], E[2]), up = new THREE.Vector3(E[4], E[5], E[6]), fwd = new THREE.Vector3(-E[8], -E[9], -E[10]);
    const pan = this.panFor(point.clone().sub(c.position).dot(fwd), x, y, f.cx, f.cy, right, up);
    v.flyTo(v.controls.target.clone().add(pan), c.position.clone().add(pan), 350);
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
  openNoteEditor(ctx, onSave) {
    const ta = h('textarea', { rows: 4, placeholder: 'כתוב הערה / תיקון…' });
    const dlg = h('div', { class: 'modal' }, h('div', { class: 'dlg' },
      h('h3', {}, 'הערה חדשה'), h('small', {}, `${ctx.component || 'רכיב'} · ${this.app.frame.text(this.app.coords.toLocal(ctx.E, ctx.N, ctx.H))}`), ta,
      h('div', { class: 'btns' }, h('button', { class: 'primary', onclick: () => { onSave(ta.value); dlg.remove(); } }, 'שמור'), h('button', { onclick: () => dlg.remove() }, 'ביטול'))));
    document.body.append(dlg); ta.focus();
  }
  // position line: the element under the pointer + its place in the house axes
  status(name, place = '') { const e = this.$('status'); e.replaceChildren(h('span', {}, name), place ? h('bdi', { dir: 'ltr' }, place) : ''); e.classList.toggle('hidden', !name && !place); }
}

function tr(k, v) { return h('tr', {}, h('th', {}, k), h('td', {}, v)); }
export { h };
