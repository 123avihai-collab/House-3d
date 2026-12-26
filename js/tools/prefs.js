// Per-user view preferences that survive reloads and new versions (Avihai 08.11.2026: "every time the model opens it is back
// to the start and I tick the layers again"):
//   last     – the viewer's last layers / labels / floors (/ step) – restored on open
//   presets  – named layer views: save, apply, update, rename, delete; one may be marked as the start view
//   open     – which layer groups are expanded
//   seen     – layer ids that existed when the viewer last opened the model: a layer added later is OFF in their saved views and
//              marked "חדש" until they touch it (Avihai 11.11: "every time something new is added it resets")
//   binned   – layers moved out of their domain list into "מוסתרות" (off; can be put back)
//   dropped  – layers removed from this viewer's model (never shown; the data and sources stay; restore in "תצוגה ← הגדרות")
// Stored privately per viewer in the artifact db (data/users/<id>/prefs – nobody else, not even the owner, reads it);
// outside the claude.ai viewer (or before it answers) in this browser's localStorage.
const LS = 'house3d-5187-prefs-v1';
const KEYS = ['layers', 'labelsOff', 'floors', 'stageIndex', 'systemFilter'];   // systemFilter: "רק שלד" is remembered too (Avihai 12.12.2026)

export class Prefs {
  constructor(app) {
    this.app = app; this.where = 'local';
    this.p = this.readLocal() || { last: null, presets: [], start: null, open: {} };
    this.p.presets ||= []; this.p.open ||= {};
    this.initLists(this.p);
    // every new version, and every new opening, starts in his view (Avihai 26.12.2026: "ככה אתה פותח את המודל, בכל גרסה"); a refresh of this tab goes on from where he was
    try { const k = 'house3d-open', m = String(app.data.version?.model); this.toOwner = !!app.data.layers.ownerView?.atOpen && sessionStorage.getItem(k) !== m && !/open=last/.test(location.hash); sessionStorage.setItem(k, m); } catch { this.toOwner = !!app.data.layers.ownerView?.atOpen; }
    this.restore(this.p);
    this.lastSaved = JSON.stringify(this.snapshot(true));
    app.store.on(() => this.scheduleSave());
    // a change just before a refresh, or before the phone put the page away, is saved too (26.12.2026: it waited 1.5 s and was lost)
    const flush = () => { if (this.t) this.saveNow(); }; addEventListener('pagehide', flush); document.addEventListener('visibilitychange', () => document.hidden && flush());
    this.connect();
  }
  readLocal() { try { return JSON.parse(localStorage.getItem(LS) || 'null'); } catch { return null; } }
  writeLocal() { try { localStorage.setItem(LS, JSON.stringify(this.p)); } catch { /* private mode */ } }
  allIds() { return this.app.data.layers.groups.flatMap(g => g.layers.map(l => l.id)); }
  initLists(p) {
    p.binned ||= []; p.dropped ||= [];
    const all = this.allIds();
    if (!p.seen) p.seen = all;                       // first time: nothing is "new"
    this.fresh = new Set(all.filter(id => !p.seen.includes(id)));
  }
  isNew(id) { return this.fresh?.has(id); }
  markSeen(ids) {
    let ch = false;
    for (const id of [].concat(ids)) { this.fresh.delete(id); if (!this.p.seen.includes(id)) { this.p.seen.push(id); ch = true; } }
    if (ch) this.persist();
  }
  isBinned(id) { return this.p.binned.includes(id); }
  isDropped(id) { return this.p.dropped.includes(id); }
  hidden(id) { return this.isBinned(id) || this.isDropped(id); }
  bin(id) { if (!this.isBinned(id)) this.p.binned.push(id); this.off(id); this.persist(); }
  unbin(id) { this.p.binned = this.p.binned.filter(x => x !== id); this.persist(); }
  drop(id) { this.p.binned = this.p.binned.filter(x => x !== id); if (!this.isDropped(id)) this.p.dropped.push(id); this.off(id); this.persist(); }
  undrop(id) { this.p.dropped = this.p.dropped.filter(x => x !== id); this.persist(); }
  off(id) { const L = this.app.store.get().layers; if (L[id] !== false) this.app.store.set({ layers: { ...L, [id]: false } }, { label: 'layer' }); }
  // the part of the state a view keeps
  snapshot(withStage) {
    const st = this.app.store.get(), s = { ...st, ...st.finished }, o = {};   // "בית גמור" is a look for now: what is kept is the view under it
    for (const k of KEYS) if (k !== 'stageIndex' || withStage) o[k] = structuredClone(s[k]);
    o.houseAxes = s.quality?.houseAxes !== false; o.proposals = s.proposals !== false;
    return o;
  }
  apply(v, { record = true } = {}) {
    if (!v) return;
    this.app.ui?.setFinished(false); const s = this.app.store.get(), patch = {};
    // a layer added after the view was saved is OFF (marked "חדש" in the panel) – the view never "resets"; removed layers stay off
    if (v.layers) {
      patch.layers = { ...s.layers, ...v.layers };
      for (const id of this.allIds()) if (!(id in v.layers) || this.hidden?.(id)) patch.layers[id] = false;
    }
    if ('houseAxes' in v) patch.quality = { ...s.quality, houseAxes: v.houseAxes };   // the X / Y / Z icon stays off once turned off
    patch.proposals = v.proposals !== false;   // the red marks: on, unless turned off by hand (Avihai 23.12.2026); a view saved before = on
    if (!('proposals' in v)) patch.layers = { ...(patch.layers || s.layers), ownerChanges: true, attentionMarks: true };
    if (v.labelsOff) patch.labelsOff = { ...v.labelsOff };
    if (v.floors) patch.floors = Object.fromEntries(Object.entries(s.floors).map(([k, f]) => [k, { ...f, ...(v.floors[k] || {}) }]));
    if (v.stageIndex != null && v.stageIndex < this.app.data.tags.sequence.length) patch.stageIndex = v.stageIndex;
    if ('systemFilter' in v) patch.systemFilter = v.systemFilter ? [...v.systemFilter] : null;
    this.app.store.set(patch, { record, label: 'view' });
  }
  // one-time fix (08.11): a "last" saved while the automatic pipe view was on hides the whole skeleton – drop it once
  heal(p) {
    if (p.healed1) return;
    p.healed1 = true;
    const ids = (this.app.data.layers.groups.find(g => g.id === 'structure')?.layers || []).map(l => l.id);
    if (p.last?.layers && ids.length && ids.every(id => p.last.layers[id] === false)) p.last = null;
  }
  // one-time cleanup (review 13.11.2026): the street contour lines crossed the neighbouring lots – off once in the last view
  heal2(p) {
    if (p.healed2) return;
    p.healed2 = true;
    if (p.last?.layers && p.last.layers.contours !== false) p.last.layers.contours = false;
  }
  // at every open (Avihai 14.11.2026): layers marked onAtOpen in data/config/layers.json (the gardening) are ON even when the saved
  // view has them off / in "מוסתרות" / removed, every floor is opaque again (the opacity slider is not restored) and no x-ray mode is on
  atOpen(p) {
    const ids = this.app.data.layers.groups.flatMap(g => g.layers.filter(l => l.onAtOpen).map(l => l.id));
    p.binned = (p.binned || []).filter(id => !ids.includes(id)); p.dropped = (p.dropped || []).filter(id => !ids.includes(id));
    for (const id of ids) { if (p.seen && !p.seen.includes(id)) p.seen.push(id); this.fresh?.delete(id); }
    const s = this.app.store.get();
    const floors = Object.fromEntries(Object.entries(s.floors).map(([k, f]) => [k, { ...f, opacity: 1 }]));
    // the see-through modes a previous visit left on are off too (Avihai 14.11.2026 – "the grass and the soil look transparent"):
    // pipes x-ray (terrain at 12%), "show hidden" (concrete x-ray) and the system filter of the electrical steps (hides the ground)
    // layers marked offAtOpen (the neighbours – Avihai 11.12.2026: "תמיד תדאג שזה כבוי") start OFF at every open, whatever was saved
    const mid = s.stageIndex < this.app.data.tags.sequence.length - 1 && !s.systemFilter, earth = this.app.data.layers.subjects.filter(x => x.withStages).flatMap(x => x.rows.flatMap(r => r.layers));   // left in the middle of the building steps: the soil stays
    const offIds = this.app.data.layers.groups.flatMap(g => g.layers.filter(l => l.offAtOpen && !(mid && earth.includes(l.id))).map(l => l.id));
    // "רק שלד" stays (it is a view you chose); only the electrical steps' filter is dropped. The wall-height cut is a tool: off at open
    const skel = JSON.stringify(this.app.data.tags.skeletonSystems), keepSys = s.systemFilter && JSON.stringify(s.systemFilter) === skel;
    this.app.store.set({ layers: { ...s.layers, ...Object.fromEntries(offIds.map(id => [id, false])), ...Object.fromEntries(ids.map(id => [id, true])) }, floors, partOpacity: {},
      systemFilter: keepSys ? s.systemFilter : null, showHidden: false, section: { ...s.section, hOn: false, vOn: false }, ...(s.plumbing ? { plumbing: { ...s.plumbing, xray: false } } : {}) }, { record: false });
    // "סימונים וקווים" is off at every open (Avihai 26.12.2026: "אני גם לא רוצה שהוא ידלק כל פעם"): its layers are offAtOpen, and with them the red marks and the axes
    const q = this.app.store.get(); this.app.store.set({ proposals: false, quality: { ...q.quality, houseAxes: false } }, { record: false });
    if (p === this.p) this.writeLocal();
  }
  // one-time (Avihai 12.12.2026, one control center): nothing stays hidden behind "מוסתרות" / "הוסרו מהמודל" any more – those
  // menus are gone; every layer is a plain switch in the control center
  heal3(p) {
    if (p.healed3) return;
    p.healed3 = true; p.binned = []; p.dropped = [];
  }
  // one-time (Avihai 22.12.2026: "חסר לי כל האלמנטים", "איפה הקורה העליונה"): the last view had every plaster, ceiling and tile layer on and they
  // covered the beams and columns. The finishes that are off by default go off once; from then on the model opens as it was left
  heal4(p) {
    if (p.healed4) return; p.healed4 = true; const L = p.last?.layers; if (!L) return;
    const D = this.app.defaults.layers; for (const id of this.app.data.layers.subjects.filter(x => ['fin', 'tile'].includes(x.id)).flatMap(x => x.rows.flatMap(r => r.layers))) if (D[id] === false && L[id]) L[id] = false;
  }
  // one-time (Avihai 24.12.2026: "אני רציתי אותה, אין לי אותה"): with no saved view yet, what was shown last becomes the first one
  heal5(p) {
    if (p.healed5) return; p.healed5 = true;
    for (const id of this.app.data.layers.subjects.find(x => x.id === 'hvac').rows.flatMap(r => r.layers)) if (p.last?.layers) p.last.layers[id] = true;   // the air conditioning was off with nothing in the list to turn it on ("אין מיזוג, אין מכשירים")
    if (!p.presets.length && p.last) p.presets.push({ id: 'v' + Date.now().toString(36), name: 'התצוגה שלי', view: structuredClone(p.last), withStage: true, savedAt: Date.now() });
  }
  // one-time (Avihai 24.12.2026: "אני רוצה לראות איך זה נראה"): the dropped ceilings were off in the last view. After it the switch in "הגדרות" decides
  heal6(p) {
    if (p.healed6) return; p.healed6 = true; if (p.last?.layers) p.last.layers.droppedCeiling = p.last.layers.droppedFrame = true;
  }
  // one-time (Avihai 24.12.2026: "לא עשינו אבל צלעות של הפרגולה"): the new ribs show also in the views saved before them
  heal7(p) {
    if (p.healed7) return; p.healed7 = true; for (const v of [p.last, ...p.presets.map(x => x.view)]) if (v?.layers) v.layers.pergolaRibs = true;
  }
  // one-time (Avihai 25.12.2026: "מטבח … תכניס אותו"): the kitchen shows also in the views saved before it
  heal8(p) {
    if (p.healed8) return; p.healed8 = true; for (const v of [p.last, ...p.presets.map(x => x.view)]) if (v?.layers) v.layers.kitchen = v.layers.kitchenStools = true;
  }
  // one-time (Avihai 25.12.2026: "תכניס את החיפוי", "פרגולה תכניס, המטבח החדש תכניס", "קיר כוח"): the slats, pergola, kitchen and TV wall show also in the views saved before them
  heal9(p) {
    if (p.healed9) return; p.healed9 = true; for (const v of [p.last, ...p.presets.map(x => x.view)]) if (v?.layers) v.layers.claddingAluminium = v.layers.poolPergola = v.layers.tvWall = v.layers.kitchen = v.layers.kitchenStools = true;
  }
  // one-time (Avihai 25.12.2026: "תכניס למודל"): the pool cover, gratings, furniture and closets show also in the views saved before them
  heal10(p) {
    if (p.healed10) return; p.healed10 = true; for (const v of [p.last, ...p.presets.map(x => x.view)]) if (v?.layers) v.layers.poolCover = v.layers.yardGratings = v.layers.roomFurniture = v.layers.roomClosets = true;
  }
  // one-time (Avihai 26.12.2026): the carport, gates and fence show also in the views saved before them
  heal11(p) {
    if (p.healed11) return; p.healed11 = true; for (const v of [p.last, ...p.presets.map(x => x.view)]) if (v?.layers) v.layers.carport = true;
  }
  // one-time (Avihai 26.12.2026: "רק את חזית הרחוב של הבית"): the street in front of the house shows also in the views saved before it
  heal12(p) {
    if (p.healed12) return; p.healed12 = true; for (const v of [p.last, ...p.presets.map(x => x.view)]) if (v?.layers) { for (const i of ['frontStreet', 'stairs', 'stairsProposal', 'stairsLight']) v.layers[i] = true; v.layers.droppedSeams = v.layers.droppedCeiling !== false; }   // the joints were a part of the boards
  }
  restore(p) {
    this.heal(p); this.heal2(p); this.heal3(p); this.heal4(p); this.heal5(p); this.heal6(p); this.heal7(p); this.heal8(p); this.heal9(p); this.heal10(p); this.heal11(p); this.heal12(p);
    // memory (Avihai 12.12.2026: "אם אני בוחר שלד זה תמיד יהיה מצב שלד"): the model opens the way it was left; a start view only
    // when there is no last view yet
    const start = p.start && p.presets.find(x => x.id === p.start);
    if (!this.toOwner) this.apply(p.last || start?.view || {}, { record: false });
    else if (!this.opened) this.app.store.set(this.app.ui.ownerPatch(), { record: false });   // once: when the account answers a moment later, what he already changed stays
    this.opened = true;
    // layers moved to "מוסתרות" / removed from the model stay off even with no saved view
    const L = this.app.store.get().layers, off = [...(p.binned || []), ...(p.dropped || [])].filter(id => L[id] !== false);
    if (off.length) this.app.store.set({ layers: { ...L, ...Object.fromEntries(off.map(id => [id, false])) } }, { record: false });
    this.atOpen(p);
  }
  async connect() {
    const use = window.claude?.use; if (!use) return;
    const [db, user] = await Promise.all([use('db').catch(() => null), use('user').catch(() => null)]);
    const uid = user ? await user.id?.().catch(() => null) : null;
    if (!db || !uid) return;
    this.ref = db.doc(`data/users/${uid}/prefs`);
    try {
      const snap = await this.ref.get();
      if (snap.exists) {
        const d = snap.data();
        // groups opened / closed before the account answered keep this session's state
        // …d first: every healedN flag comes back. A list of names here lost the new ones, and the one-time fixes ran over the saved views at every open (26.12.2026)
        const mine = this.p.last && (this.p.at || 0) > (d.at || 0);   // left in a hurry: this browser has the newer state
        this.p = { ...d, at: mine ? this.p.at : d.at || 0, last: (mine ? this.p.last : d.last) || null, presets: d.presets || [], start: d.start || null, open: { ...(d.open || {}), ...(this.sessionOpen || {}) },
          seen: d.seen || this.p.seen, binned: d.binned || this.p.binned || [], dropped: d.dropped || this.p.dropped || [] };
        this.initLists(this.p);
        this.restore(this.p); this.writeLocal(); this.persist();
      } else await this.ref.set({ ...this.p, updatedAt: Date.now() });   // first time: carry this browser's views over
      this.where = 'db'; this.lastSaved = JSON.stringify(this.snapshot(true));
      this.app.ui.refreshPanel('layers');
    } catch { this.where = 'local'; }
  }
  scheduleSave() {
    clearTimeout(this.t); this.t = setTimeout(() => this.saveNow(), 1500);
  }
  saveNow() {
    clearTimeout(this.t); this.t = null;
    const cur = JSON.stringify(this.snapshot(true)); if (cur === this.lastSaved) return;
    this.lastSaved = cur; this.p.last = JSON.parse(cur); this.p.at = Date.now(); this.persist();
  }
  async persist() {
    this.writeLocal();
    if (!this.ref) return;
    if (this.busy) { this.again = true; return; }
    this.busy = true;
    try { await this.ref.set({ ...this.p, updatedAt: Date.now() }); } catch { /* keep local copy */ }
    this.busy = false; if (this.again) { this.again = false; this.persist(); }
  }
  // ---- named views ----
  list() { return this.p.presets; }
  save(name, withStage, asStart = false) {
    const id = 'v' + Date.now().toString(36);
    this.p.presets.push({ id, name, view: this.snapshot(withStage), withStage: !!withStage, savedAt: Date.now() });
    if (asStart) this.p.start = id;
    this.current = id;
    this.persist(); return id;
  }
  update(id) { const x = this.p.presets.find(v => v.id === id); if (!x) return; x.view = this.snapshot(x.withStage); x.savedAt = Date.now(); this.persist(); }
  rename(id, name) { const x = this.p.presets.find(v => v.id === id); if (x && name) { x.name = name; this.persist(); } }
  remove(id) { this.p.presets = this.p.presets.filter(v => v.id !== id); if (this.p.start === id) this.p.start = null; this.persist(); }
  // a saved view never turns the surroundings on (Avihai 12.12.2026: "כבוי תמיד, רק אם אני אחליט להציג את הסביבה") – the
  // offAtOpen layers stay as they are now; only his own tick in the control center shows them
  use(id) {
    const x = this.p.presets.find(v => v.id === id); if (!x) return;
    const off = this.app.data.layers.groups.flatMap(g => g.layers.filter(l => l.offAtOpen).map(l => l.id)), S0 = this.app.store.get(), L0 = S0.layers;   // the marks and the axes too (26.12.2026)
    this.apply(x.view); this.current = id;
    const { layers: L, quality } = this.app.store.get(); this.app.store.set({ proposals: S0.proposals, quality: { ...quality, houseAxes: S0.quality.houseAxes }, layers: { ...L, ...Object.fromEntries(off.map(k => [k, L0[k] === true])) }, elShow: null, elCircuit: null, elKeep: null }, { record: false });
  }
  setStart(id) { this.p.start = this.p.start === id ? null : id; this.persist(); }
  // ---- expanded groups ----
  isOpen(g, dflt) { return this.p.open[g] ?? dflt; }
  setOpen(g, v) { (this.sessionOpen ||= {})[g] = v; if (this.p.open[g] === v) return; this.p.open[g] = v; this.persist(); }
}
