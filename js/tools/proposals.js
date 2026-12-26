import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

// Proposals layer – the red markings (owner changes OC-n not yet approved with the architect) in a layer of their own
// (chat prompt docs/chat-prompts/2026-11-11-שכבת-הצעות-לשינוי.md):
//  - plan mode (default, state.proposals = false): the model exactly as the plans – no change that is waiting, no red marking
//  - proposals mode: the waiting changes are shown, in red (as they were drawn by the geometry modules)
//  - a status per change: pending (ממתין לאדריכל) / approved (אושר – joins the base plan, no red, in both modes) / rejected
//    (נדחה – never shown). Default: owner-changes.json proposalStatus; changed in the model: artifact db (collection
//    "proposals", read by Claude with ArtifactData and synced to owner-changes.json), outside claude.ai – this browser.
// Nothing is deleted: the geometry modules still build both variants (meta.variant); this module only decides which one
// shows (registry.ocChanged) and hides / neutralises the red parts of every item that belongs to a change.
// Which variant is "the proposal": owner-changes.json proposalVariant (default 'changed'; OC-12 / OC-13 – 'original').
const LS = 'house3d.proposals';
export const STATUS_HE = { pending: 'ממתין לאדריכל', approved: 'אושר', rejected: 'נדחה', noted: 'רשום לאדריכל, במודל לפי התוכנית' };   // noted: a wish, written down; the model stays as in the plans (Avihai 24.12.2026)
const LABEL_RE = /\b(oc-tag|removed|removed-q|change)\b/;
const OC_RE = /OC-?(\d+)/;
const RED = 'red';   // red lines / labels of the skeleton that belong to no change (provisional slab, opening outlines)

export class Proposals {
  constructor(app) {
    this.app = app;
    const D = app.display; const F = D.framing, P = D.proposals || {};
    this.red = new Set([F.ownerChangeColor, F.ownerChangeRemovedColor].map(c => new THREE.Color(c).getHex()));
    app.registry.markLines = this.red;   // the marks stay when the edge lines of the concrete are off behind the plaster (js/core/registry.js)
    this.neutral = new THREE.MeshStandardMaterial({ color: P.approvedColor || '#a7adb2', roughness: 0.8 });
    this.list = (app.data.ownerChanges?.changes || []).filter(c => c.kind !== 'query');
    this.byId = Object.fromEntries(this.list.map(c => [c.id, c]));
    // open questions (kind 'query'): their elements (marks: [{ layer?, id }]) get a red copy on top – the element itself keeps its look.
    // One switch for everything red (Avihai 23.12.2026: "איך מדליקים, מכבים"): state.proposals
    this.queries = (app.data.ownerChanges?.changes || []).filter(c => c.kind === 'query');
    // … and with them: a wall whose change is on hold, a pile nothing bears on (Avihai 23.12.2026: "להידלק ביחד ולהתכבות ביחד")
    const walls = [app.data.floorGround, app.data.floorFirst, app.data.floorRoof].flatMap(F => F?.walls || []);
    this.gaps = (app.data.pileBearing?.piles || []).filter(b => b.status === 'gap').map(b => ({ id: `gap-${b.id}`, tag: `${b.id} · לא נתמך`, marks: [{ layer: 'piles', id: b.id }] }));
    this.held = this.list.filter(c => c.onHold).map(c => ({ id: `held-${c.id}`, tag: `${c.id} · בהמתנה לקונסטרוקטור`, marks: walls.filter(w => w.cancelledBy === c.id).map(w => ({ id: w.id })) }));
    // … and every element whose value no sheet confirms (Avihai 23.12.2026: "לסמן דברים שאתה לא בטוח בהם") – data/verification/unsure-marks.json
    this.unsure = (app.data.unsureMarks?.marks || []).map(u => ({ ...u, tag: `לא מאומת · ${u.title}` }));
    this.marked = [...this.queries, ...this.gaps, ...this.held, ...this.unsure];
    this.qById = Object.fromEntries(this.marked.map(c => [c.id, c]));
    this.markM = new THREE.MeshStandardMaterial({ color: F.ownerChangeColor, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -1 });   // below the plaster (-2), and no slope factor: it drew dashed lines through walls
    this.paintM = this.markM.clone(); Object.assign(this.paintM, { side: THREE.DoubleSide, polygonOffsetFactor: -1, polygonOffsetUnits: -8 });   // over the tiles, which are pulled forward themselves
    // inside the house a red paint hides the thing itself (Avihai 24.12.2026: "מה אני צריך את הקווים האלה באמצע הבית"): these keep their own look,
    // without red lines, and only the tag says that the value is not verified / waits for approval (display.json proposals.soft*)
    this.softL = new Set(P.softLayers || []); this.softC = new Set(P.softChanges || []); this.paintC = new Set(P.paintChanges || []); this.paintWith = P.paintWith || {};
    this.live = {};   // id -> status changed in the model
    try { this.live = JSON.parse(localStorage.getItem(LS) || '{}').status || {}; } catch {}
    this.where = 'local';
    app.registry.ocChanged = (id, s) => this.changedShown(id, s);
    app.registry.onChange(() => this.paint());
    this.connect();
  }
  status(id) { const c = this.byId[id]; if (!c) return null; return this.live[id] || c.proposalStatus || (c.kind === 'applied' ? 'approved' : 'pending'); }
  pending() { return this.list.filter(c => c.kind !== 'applied' && this.status(c.id) === 'pending'); }
  // is the proposal of change id shown now? approved: always; rejected: never; pending: in proposals mode (unless hidden one by one)
  proposalOn(id, s = this.app.store.get()) {
    const st = this.status(id);
    // decided: Avihai chose it, and it waits only for the professionals: shown in every mode (OC-3, 26.12.2026: the finished house showed the floating stairs)
    return st === 'approved' || (st === 'pending' && (!!s.proposals || !!this.byId[id].decided) && s.proposalShow?.[id] !== false);
  }
  // registry: does the 'changed' variant of change id show?
  changedShown(id, s) {
    const c = this.byId[id]; if (!c) return false;
    const on = this.proposalOn(id, s);
    return (c.proposalVariant || 'changed') === 'changed' ? on : !on;
  }
  // red marks show only for a waiting change in proposals mode
  marksOn(id, s = this.app.store.get()) { return !!s.proposals && (id === RED || id in this.qById || this.status(id) === 'pending'); }

  // ---------------------------------------------------------------- the red parts of each item of a change
  changeOf(it) {
    const v = it.meta.variant; if (this.paintWith[it.meta.id]) return this.paintWith[it.meta.id];
    if (v?.change) return v.change;
    if (v?.all) return v.all.map(x => x.change).find(x => this.byId[x]) || null;
    const m = OC_RE.exec(`${it.meta.id || ''} ${it.meta.name || ''}`);
    if (m && (this.byId['OC-' + m[1]] || this.qById['OC-' + m[1]])) return 'OC-' + m[1];
    return this.markOf(it)?.id || null;
  }
  markOf(it) { return it.meta.kind === 'ghost' || it.meta.id == null ? null : this.marked.find(c => c.marks?.some(k => String(k.id) === String(it.meta.id) && (!k.layer || k.layer === it.tags.layer))); }
  soft(it, id) { return this.softL.has(it.tags.layer) && !(this.byId[id] && !this.softC.has(id)) || this.softC.has(id); }
  // the red copy of a marked element + its tag
  addMark(it, c) {
    const ms = []; it.object.traverse(o => { if (o.isMesh && !o.userData.sectionCap) ms.push(o); });
    if (!ms.length) return;
    it.object.updateWorldMatrix(true, true);
    const box = new THREE.Box3();
    const soft = this.soft(it, c.id);
    for (const o of ms) {
      if (soft) { box.expandByObject(o); continue; }
      // blocks are one instanced unit cube: the red copy needs the same instances (a plain mesh was a loose 1 m cube at the model origin – Avihai 24.12.2026)
      const m = o.isInstancedMesh ? new THREE.InstancedMesh(o.geometry, this.markM, 0) : new THREE.Mesh(o.geometry, this.markM);
      if (o.isInstancedMesh) { m.instanceMatrix = o.instanceMatrix; m.count = o.count; m.frustumCulled = false; }
      m.renderOrder = 3; m.raycast = () => {}; m.userData = { sectionCap: true, keep: true }; box.expandByObject(o); o.add(m); it._oc.basic.push(m);
    }
    if (c.tagOn && c.tagOn !== String(it.meta.id)) return;   // one tag for a group of elements (the kitchen): each keeps the mark in its card
    const d = document.createElement('div'); d.className = 'lbl oc-tag'; d.textContent = c.tag || `${c.id} · ${c.markLabel || 'לבדיקה'}`;
    const l = new CSS2DObject(d); box.getCenter(l.position); l.position.y = box.max.y + this.app.display.framing.labelLift_m; it.object.worldToLocal(l.position);
    it.object.add(l); it._oc.labels.push(l); it._labels = null;
  }
  scan(it) {
    it._oc = { id: this.changeOf(it), lines: [], basic: [], meshes: [], labels: [] };
    if (!it._oc.id) {
      if (it.tags.system !== 'structure') return;
      it.object.traverse(o => { if (o.isCSS2DObject) { if (LABEL_RE.test(o.element.className)) it._oc.labels.push(o); } else if ((o.isLine || o.isLineSegments) && this.red.has(o.material?.color?.getHex())) it._oc.lines.push(o); });
      if (it._oc.lines.length || it._oc.labels.length) it._oc.id = RED;
      return;
    }
    it.object.traverse(o => {
      if (o.isCSS2DObject) { if (LABEL_RE.test(o.element.className)) it._oc.labels.push(o); return; }
      const m = o.material; if (!m || Array.isArray(m) || !m.color || !this.red.has(m.color.getHex())) return;
      if (o.isLine || o.isLineSegments) it._oc.lines.push(o);
      else if (o.isMesh && m.isMeshBasicMaterial) it._oc.basic.push(o);               // ghosts / zone boxes / markers
      else if (o.isMesh) it._oc.meshes.push({ o, red: m });   // an element drawn red (new, or the changed one as drawn) – neutral without marks
    });
    // painted red all over, with what lies on it (display.json proposals.paintChanges): the concrete stair, which the plans do not show (Avihai 26.12.2026)
    if (this.paintC.has(it._oc.id) && (it.meta.variant?.show === 'changed' || this.paintWith[it.meta.id])) {
      const ms = []; it.object.traverse(o => { if (o.isMesh && !o.isInstancedMesh && !o.userData.sectionCap && !it._oc.basic.includes(o)) ms.push(o); });
      for (const o of ms) { const m = new THREE.Mesh(o.geometry, this.paintM); m.renderOrder = 3; m.raycast = () => {}; m.userData = { sectionCap: true, keep: true }; m.visible = false; o.add(m); it._oc.basic.push(m); }
      it._oc.ghost = false; it._oc.soft = false; return;
    }
    const q = this.markOf(it); if (q) { this.addMark(it, q); return; }
    // an item that is only a red ghost (the removed element, a zone box): hidden once the change is approved
    let other = false; it.object.traverse(o => { if (o.isMesh && !it._oc.basic.includes(o) && !it._oc.meshes.some(x => x.o === o)) other = true; });
    it._oc.ghost = it._oc.basic.length > 0 && !other && !it._oc.meshes.length;
    it._oc.soft = this.soft(it, it._oc.id);
  }
  paint() {
    const s = this.app.store.get();
    for (const it of this.app.registry.items) {
      if (it.meta.kind === 'attention') { if (!s.proposals) it.object.visible = false; continue; }
      if (!it._oc) this.scan(it);
      const id = it._oc.id; if (!id) continue;
      const on = this.marksOn(id, s) && (!this.paintWith[it.meta.id] || this.proposalOn(id, s));
      const soft = it._oc.soft;
      for (const o of it._oc.lines) o.visible = on && !soft;
      for (const o of it._oc.basic) o.visible = on;
      for (const o of it._oc.labels) o.userData.ocHide = !on;   // js/core/labels.js
      for (const x of it._oc.meshes) { if (x.o.userData.ocZone) { x.o.visible = on && !soft; continue; }   // only a mark over an opening
        const want = on && !soft ? x.red : this.neutral; if (x.o.material !== want) x.o.material = want; }
      if (it._oc.ghost && !on) it.object.visible = false;
    }
  }

  // ---------------------------------------------------------------- persistence (artifact db, else this browser)
  saveLocal() { try { localStorage.setItem(LS, JSON.stringify({ status: this.live })); } catch {} }
  async connect() {
    const use = window.claude?.use; const db = use ? await use('db').catch(() => null) : null;
    if (!db) return;
    this.col = db.collection('proposals'); this.where = 'db';
    this.col.onSnapshot((snap) => {
      const live = {};
      for (const d of snap.docs) { const x = d.data(); if (x.id && STATUS_HE[x.status]) live[x.id] = x.status; }
      if (JSON.stringify(live) === JSON.stringify(this.live)) return;
      this.live = live; this.saveLocal(); this.refresh();
    }, () => { this.where = 'local'; });
  }
  async setStatus(id, st) {
    const c = this.byId[id]; if (!c || !STATUS_HE[st]) return;
    if (st === (c.proposalStatus || 'pending')) delete this.live[id]; else this.live[id] = st;
    this.saveLocal(); this.refresh();
    if (this.col) { try { await this.col.doc(id).set({ id, status: st, title: c.title, at: new Date().toISOString() }); } catch { this.app.ui.toast('השמירה במסד נכשלה – נשמר בדפדפן'); } }
  }
  refresh() { const a = this.app; a.registry.apply(a.store.get()); a.viewer.invalidate(); a.ui.syncTop?.(); a.ui.refreshPanel('notes'); a.ui.refreshPanel('layers'); }
  // the red marks on / off: on also lights their layers
  setMode(on) { const L = this.app.store.get().layers; this.app.store.set({ proposals: !!on, ...(on ? { layers: { ...L, ownerChanges: true, attentionMarks: true } } : {}) }, { label: 'proposals' }); }
  count() { return this.pending().length + this.queries.length + this.gaps.length + this.unsure.length + (this.app.data.attentionMarks?.marks || []).length; }

  // the unverified value of an element (card), and the way to it (list)
  unsureOf(it) { return this.unsure.find(u => u.marks.some(k => k.id === String(it?.meta.id) && k.layer === it.tags.layer)) || null; }
  goUnsure(u) { const R = this.app.registry; if ((R.pending || []).some(p => p.layers.some(l => u.marks.some(k => k.layer === l)))) R.runDeferred({ layers: Object.fromEntries((R.pending || []).flatMap(p => p.layers).map(l => [l, u.marks.some(k => k.layer === l)])) });   // a layer that was never shown is not built yet
    const it = this.app.registry.items.find(i => this.unsureOf(i) === u); if (!it) return; if (!this.app.store.get().proposals) this.setMode(true); this.app.tools.search.show(it); }

  // ---------------------------------------------------------------- jump to a change (its step and place)
  go(c, t = c) {
    const a = this.app;
    if ((c.id in this.qById || this.status(c.id) === 'pending') && !a.store.get().proposals) this.setMode(true);
    if (a.store.get().proposalShow?.[c.id] === false) a.store.set({ proposalShow: { ...a.store.get().proposalShow, [c.id]: true } }, { label: 'proposals' });
    const si = t.showStep ? a.registry.stepById(t.showStep) : a.registry.stepIndex(t.showStage || c.showStage, 'unit');
    if (si >= 0) a.store.set({ stageIndex: si }, { label: 'stage' });
    if (!t.locationITM) return;
    const P = { E: t.locationITM[0], N: t.locationITM[1], H: a.coords.H0 + (t.locationRel ?? 0) };
    if (t.viewOffset) { const tg = a.coords.toLocal(P.E, P.N, P.H); a.viewer.flyTo(tg, tg.clone().add(new THREE.Vector3(...t.viewOffset))); } else a.flyToPoint(P);
  }
}
