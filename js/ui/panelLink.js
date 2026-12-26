import * as THREE from 'three';
import { DrivePad } from './drivePad.js';

// One screen runs the house on another (Avihai 24.12.2026: "ואני אשלוט בהכל"): a computer shows the house large, a tablet or a phone is the remote.
// The remote is the same model; everything done on it is done on the other screens of the SAME person, and back: what is shown, floors, building stage,
// sun, lamps, breakers, shutters, windows, hatches, and the view itself. Whole state, never deltas; the newest wins.
// Inside claude.ai: "room" and the person's own private "db" documents. Elsewhere: BroadcastChannel, windows of one browser.
// The documents are deleted when the page closes. What is heard is checked before use.
const OWN = new Set(['version', 'quality', 'notes', 'bookmarks', 'mode', '__proto__']);   // belong to the screen itself
const FOV = [3, 120], CAM_EPS = 0.004;
const TICK_MS = 120, NEAR_MAX = 3800, DB_MS = 350, DB_SLOW_MS = 1500, EASE = 9;
const r3 = (x) => +x.toFixed(3), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// plain data only: numbers, booleans, short strings, lists and maps of them
const plain = (v, n = 0) => v === null || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length < 300) ? v : n > 5 || typeof v !== 'object' ? undefined
  : Array.isArray(v) ? v.slice(0, 2000).map(x => plain(x, n + 1)).filter(x => x !== undefined) : Object.fromEntries(Object.entries(v).filter(([k]) => !OWN.has(k) || n).map(([k, x]) => [k, k === '__proto__' ? undefined : plain(x, n + 1)]).filter(([, x]) => x !== undefined));

export class PanelLink {
  constructor(pv) {
    this.pv = pv; this.app = pv.app; this.id = [...crypto.getRandomValues(new Uint32Array(2))].map(x => x.toString(36)).join(''); this.me = { v: 0, by: this.id };
    // the camera has a version of its own: a switch pressed on one screen never moves the walk on the other (Avihai 24.12.2026: "אני רוצה ללכת בתוך הבית... אני לא יכול")
    this.cv = { v: 0, by: this.id }; this.bare = false; this.drive = new DrivePad(this);
    this.remote = false; this.muted = false; this.peers = []; this.known = new Set(); this.ready = null; this.busy = false; this.goal = null;
    this.badge = document.createElement('div'); this.badge.id = 'pvLink'; this.badge.className = 'hidden'; this.badge.setAttribute('role', 'status'); document.body.append(this.badge);
    const v = this.app.viewer; v.controls.addEventListener('start', () => { this.goal = null; }); v.updaters.push((dt) => this.ease(dt));
    setInterval(() => { if (this.on) this.look(); }, TICK_MS); this.app.store.on(() => { if (this.on) this.look(); });
    this.start();
  }
  get remotes() { return this.peers.filter(p => p.remote); }
  get houses() { return this.peers.filter(p => !p.remote); }
  get on() { return this.remote || (!this.muted && this.remotes.length > 0); }

  // ---- the state of this screen
  view() {
    const s = this.app.store.get(), D = this.app.defaults, o = {};
    for (const k of Object.keys(s)) {
      if (OWN.has(k)) continue; const a = s[k], b = D[k];
      if (k === 'layers' || k === 'floors') { const d = Object.fromEntries(Object.entries(a).filter(([i, x]) => !same(x, b[i]))); if (Object.keys(d).length) o[k] = d; } else if (!same(a, b)) o[k] = a ?? null;
    }
    return o;
  }
  camera() { if (this.goal) return this.goal.raw; const c = this.app.viewer.camera, t = this.app.nav?.walking ? c.getWorldDirection(new THREE.Vector3()).multiplyScalar(3).add(c.position) : this.app.viewer.controls.target; return [...c.position.toArray(), ...t.toArray()].map(r3); }
  toggles() { const R = this.app.registry.items, H = this.app.modules.finishes?.hatches; this.tog ||= ['G09-leaves', 'G21-leaf', 'G09-glass', 'PC-SHEET', 'CP-CURTAIN', 'CP-ENTRY', 'CP-REFUSE'].map(id => R.find(i => i.meta.id === id)).filter(i => i?.meta.toggleState).map(i => ({ get: () => +!!i.meta.toggleState(), flip: () => i.meta.onClick() })).concat(Object.keys(H?.lids || {}).map(id => ({ get: () => +((H.lids[id].goal ?? H.lids[id].t) > 0.5), flip: () => H.toggle(id) }))); return this.tog; }
  motors() { const C = this.app.tools.control; return { sh: (C?.shutters || []).map(o => +o.target.toFixed(2)), lv: (C?.leaves || []).map(o => +o.target.toFixed(2)), tg: this.toggles().map(t => t.get()) }; }
  state() { return { view: this.view(), mot: this.motors(), ...this.camState() }; }
  camState() { return { cam: this.camera(), cv: this.cv.v, cb: this.cv.by, fov: this.app.viewer.camera.fov }; }
  key() { return JSON.stringify([this.view(), this.motors()]); }
  // did something change here since the last word?
  look() { if (this.busy || !this.app.tools.control) return; const cam = this.moved(), k = this.key(); if (k !== this.last) { this.last = k; this.changed(); } else if (cam) this.publish(); }
  // the camera was moved here by hand (not by following the other screen)
  moved() {
    const c = this.camera(), was = this.lastCam; if (this.goal) { this.lastCam = null; return false; } if (!was) { this.lastCam = c; return false; }
    if (c.every((x, i) => Math.abs(x - was[i]) < CAM_EPS)) return false; this.lastCam = c; this.cv = { v: Math.max(this.cv.v, ...this.peers.map(p => p.cv)) + 1, by: this.id }; return true;
  }
  changed() { this.me = { v: Math.max(this.me.v, ...this.peers.map(p => p.v)) + 1, by: this.id }; this.publish(); }

  // Two roads carry the same state, and either is enough (Avihai 24.12.2026: "הוא לא מגיב" between a computer and a tablet):
  //   room – at once, while both pages are open and the platform connects them
  //   db   – one private document per open page under data/users/<id>/board/pages. A page is alive once it answered (its "seen" names this page)
  async start() {
    const use = window.claude?.use; this.near = new Map(); this.far = new Map(); this.seen = []; this.roads = { room: null, db: null };
    if (use) await Promise.all([this.byRoom(use), this.byDb(use)]);
    else if ('BroadcastChannel' in window) {
      const ch = new BroadcastChannel('house3d-board'); this.ready = true;
      this.send = (d) => ch.postMessage(d);
      ch.onmessage = ({ data: d }) => { if (d.hello) return this.publish(); if (d.bye) this.near.delete(d.id); else this.near.set(d.id, d); this.merge(); };
      window.addEventListener('pagehide', () => ch.postMessage({ id: this.id, bye: true })); ch.postMessage({ hello: true });
    } else this.ready = false;
    this.publish(); this.paint();
  }
  road(k, on) { this.roads[k] = on; const r = Object.values(this.roads); this.ready = r.includes(true) ? true : r.includes(null) ? null : false; this.paint(); }
  async byRoom(use) {
    const room = await use('room').catch(() => null); if (!room) return this.road('room', false);
    const lost = () => { this.near.clear(); this.road('room', false); this.merge(); };
    this.send = (d) => room.presence({ board: d }).catch(() => {});
    room.onPeers(({ peers, left = [] }) => {
      for (const p of left) if (p.isMe && p.presence.board) this.far.delete(p.presence.board.id);
      this.near = new Map(peers.filter(p => p.isMe && !p.sameTab && p.kind === 'viewer' && p.presence.board).map(p => [p.presence.board.id, p.presence.board])); this.merge();
    }, lost);
    room.onConnection((c) => this.road('room', c), lost); this.publish();
  }
  async byDb(use) {
    const [db, user] = await Promise.all([use('db').catch(() => null), use('user').catch(() => null)]), uid = db && user ? await user.id?.().catch(() => null) : null;
    if (!uid) return this.road('db', false);
    const col = db.collection(`data/users/${uid}/board/pages`), doc = col.doc(this.id), DAY = 864e5; let first = true;
    // one write at a time, the last state wins
    let busy = false, next = null; const write = async () => { if (busy || !next) return; busy = true; if (!next.gone) await new Promise(r => setTimeout(r, this.near.size ? DB_SLOW_MS : DB_MS)); const d = next; next = null; try { await (d.gone ? doc.delete() : doc.set(d)); this.road('db', true); } catch { this.road('db', false); } busy = false; write(); };
    this.store = (d) => { next = { ...JSON.parse(JSON.stringify(d)), seen: this.seen, at: Date.now() }; write(); };
    addEventListener('pagehide', () => { if (this.stored) { this.stored = false; next = { gone: true }; write(); } }); addEventListener('pageshow', (e) => { if (e.persisted && (this.remote || this.peers.length)) { this.stored = true; this.publish(); } });
    col.onSnapshot((snap) => {
      const here = new Set(); let answer = false; const base = this.base ||= new Map();
      for (const s of snap.docs) {
        if (s.id === this.id) continue; const d = s.data(); here.add(s.id);
        if (first && !(Date.now() - d.at < DAY)) { col.doc(s.id).delete().catch(() => {}); continue; }   // left behind by a page that was closed long ago
        if (first || snap.metadata.fromCache) base.set(s.id, d.at); const old = base.get(s.id) === d.at;   // unchanged since this page opened: maybe a closed page
        if (!this.seen.includes(s.id) && (d.remote || this.remote)) { this.seen = [...this.seen, s.id].slice(-20); answer = true; }
        if (!old || this.far.has(s.id) || d.seen?.includes?.(this.id)) this.far.set(s.id, { ...d, id: s.id });
      }
      for (const id of [...this.far.keys()]) if (!here.has(id)) this.far.delete(id);
      if (!snap.metadata.fromCache) { first = false; this.road('db', true); }
      if (answer) { this.stored = true; this.publish(); } this.merge();
    }, () => this.road('db', false));
  }
  // a page heard on both roads counts once, by its last word
  // a "light" word brings the camera only: what is shown stays as the document said
  merge() { const m = new Map(this.far); for (const [id, d] of this.near) { const f = m.get(id); if (!(f?.s > d.s)) m.set(id, d.light && f ? { ...f, ...d, v: f.v, by: f.by } : d); } this.hear([...m.values()]); }
  publish() {
    const d = { id: this.id, s: this.s = (this.s || 0) + 1, remote: this.remote, ...this.me, ...(this.on ? this.state() : {}) };
    if (new Blob([JSON.stringify(d)]).size < NEAR_MAX || !this.store) this.send?.(d); else if (this.on) this.send?.({ id: d.id, s: d.s, remote: d.remote, light: true, ...this.camState() });   // a larger state goes by the documents, the camera still at once
    if (this.remote) this.stored = true; if (this.stored) this.store?.(d);   // a house alone writes nothing
  }

  clean(d) {
    if (!d || typeof d.id !== 'string' || d.id === this.id) return null;
    const list = (a, n) => Array.isArray(a) && a.length === n && a.every(Number.isFinite) ? a : null, w = d.view && typeof d.view === 'object' && !Array.isArray(d.view) ? plain(d.view) : null, M = d.mot || {}, C = this.app.tools.control;
    return { id: d.id, s: +d.s || 0, v: w && Number.isSafeInteger(d.v) && d.v > 0 ? d.v : 0, by: String(d.by), remote: d.remote === true, view: w, cam: list(d.cam, 6), cv: list(d.cam, 6) && Number.isSafeInteger(d.cv) && d.cv > 0 ? d.cv : 0, cb: String(d.cb), fov: Number.isFinite(d.fov) && d.fov >= FOV[0] && d.fov <= FOV[1] ? d.fov : null, mot: { sh: list(M.sh, C?.shutters?.length ?? -1), lv: list(M.lv, C?.leaves?.length ?? -1), tg: list(M.tg, this.toggles().length) } };
  }
  hear(list) {
    const had = this.on; this.peers = list.map(d => this.clean(d)).filter(Boolean);
    const fresh = this.remotes.filter(p => !this.known.has(p.id)); fresh.forEach(p => this.known.add(p.id)); if (fresh.length) this.muted = false;
    if (this.on) {
      const join = !this.remote && fresh.length > 0, best = this.newest(); if (join) this.cv.v ||= 1; if (best) this.adopt(best); if (join) best ? this.publish() : this.changed();   // a new remote starts from the house as it is
      const c = this.newestCam(); if (c) this.adoptCam(c);
    }
    if (!this.remote && had !== this.on) this.app.ui.toast(this.on ? 'שלט מחובר: מה שעושים שם קורה כאן' : 'השלט התנתק');
    this.paint();
  }
  newest() { return this.peers.filter(p => p.v > this.me.v || (p.v && p.v === this.me.v && p.by > this.me.by)).sort((a, b) => b.v - a.v || (b.by > a.by ? 1 : -1))[0]; }
  newestCam() { return this.peers.filter(p => p.cv > this.cv.v || (p.cv && p.cv === this.cv.v && p.cb > this.cv.by)).sort((a, b) => b.cv - a.cv || (b.cb > a.cb ? 1 : -1))[0]; }
  adoptCam(p) {
    const { nav, viewer } = this.app; this.cv = { v: p.cv, by: p.cb }; if (same(p.cam, this.camera()) && viewer.camera.fov === (p.fov ?? viewer.camera.fov)) return;
    nav?.stopWalk?.(); if (nav?.plan) nav.planView(false); viewer.flying = null; if (p.fov && p.fov !== viewer.camera.fov) nav?.setFov(p.fov);
    this.goal = { raw: p.cam, p: new THREE.Vector3(...p.cam.slice(0, 3)), t: new THREE.Vector3(...p.cam.slice(3)) }; this.lastCam = null; if (viewer.paused) this.settle(); viewer.invalidate();
  }
  // be where the other screen is, now
  settle() { const g = this.goal; if (!g) return; const v = this.app.viewer; this.goal = null; v.camera.position.copy(g.p); v.controls.target.copy(g.t); v.camera.lookAt(g.t); v.camera.updateMatrixWorld(); this.lastCam = null; }
  adopt(p) {
    const { app, pv } = this, S = app.store.get(), D = app.defaults, w = p.view, P = {}, N = pv.N, was = pv.live.state(), first = !this.me.v; this.busy = true; this.me = { v: p.v, by: p.by };
    for (const k of new Set([...Object.keys(D), ...Object.keys(w)])) {
      if (OWN.has(k)) continue; let x = w[k] ?? structuredClone(D[k]);
      if (k === 'layers') x = Object.fromEntries(Object.keys(D.layers).map(i => [i, typeof w.layers?.[i] === 'boolean' ? w.layers[i] : D.layers[i]]));
      else if (k === 'floors') x = Object.fromEntries(Object.keys(D.floors).map(i => [i, { ...D.floors[i], ...(w.floors?.[i] || {}) }]));
      else if (k === 'elLive') { const ids = (a) => Array.isArray(a) ? [...new Set(a.filter(i => N.has(i)))] : []; x = { on: x.on === true, conn: x.conn !== false, scn: x.scn === 'full' ? 'full' : 'normal', off: ids(x.off), trip: ids(x.trip) }; }
      else if (k === 'elCircuit') x = x && app.modules.electrical?.circuits?.wayOf(x).length ? x : null;
      else if (D[k] && typeof D[k] === 'object' && (!x || typeof x !== 'object' || Array.isArray(x) !== Array.isArray(D[k]))) x = structuredClone(D[k]);
      else if (k === 'sun' || k === 'section') x = { ...D[k], ...x };
      if (!same(x, S[k])) P[k] = x;
    }
    if (Object.keys(P).length) app.store.set(P, { record: false });
    const C = app.tools.control, put = (O, a) => a && O?.forEach((o, i) => { if (Math.abs(o.target - a[i]) > 0.005) o.target = a[i]; }); put(C?.shutters, p.mot.sh); put(C?.leaves, p.mot.lv); if (p.mot.tg) this.toggles().forEach((t, i) => { if (t.get() !== p.mot.tg[i]) t.flip(); });
    app.viewer.invalidate(); this.last = this.key(); this.busy = false; if (!this.remote && !first) this.tell(was, pv.live.state());
  }
  // the camera glides after the other screen
  ease(dt) {
    const g = this.goal, v = this.app.viewer; if (!g) return false; const c = v.camera.position, t = v.controls.target, k = 1 - Math.exp(-EASE * Math.min(dt || 0.016, 0.25));
    c.lerp(g.p, k); t.lerp(g.t, k); if (c.distanceTo(g.p) + t.distanceTo(g.t) < 0.02) { c.copy(g.p); t.copy(g.t); this.goal = null; } return true;
  }
  // the house says what the remote did
  tell(a, b) {
    const A = new Set([...a.off, ...a.trip]), B = new Set([...b.off, ...b.trip]), down = [...B].filter(x => !A.has(x)), up = [...A].filter(x => !B.has(x)), N = this.pv.N, nm = (l) => l.length === 1 ? N.get(l[0]).name : `${l.length} מאזים`;
    const t = a.conn !== b.conn ? (b.conn ? 'הבית מחובר לרשת' : 'הבית מנותק מהרשת') : down.length ? `ירד: ${nm(down)}` : up.length ? `עלה: ${nm(up)}` : ''; if (t) this.app.ui.toast('שלט: ' + t);
  }
  // this screen becomes the remote, or stops being one
  setRemote(on) {
    this.remote = on; if (on) { this.muted = false; this.me = { v: 0, by: this.id }; this.cv = { v: 0, by: this.id }; } this.last = this.key(); this.lastCam = null; this.publish(); const best = on && this.newest(); if (best) this.adopt(best); const c = on && this.newestCam(); if (c) this.adoptCam(c);
    if (!on) { this.app.ui.hub_?.close(); this.app.ui.quick(false); this.drive.close(); } this.paint(); if (on) this.go('board'); else if (this.pv.shown) this.pv.close(); this.app.ui.refreshPanel('operate');
  }
  // the remote shows only the remote. The house keeps its buttons (Avihai 24.12.2026: "הוא מכבה לי את המתגים, הוא משאיר רק את הבית... לא בא לי ככה");
  // "רק הבית" in the badge hides them
  layout() {
    const b = document.body.classList, { h } = this.pv, ui = this.app.ui, house = !this.remote && this.on && this.bare; if (b.contains('remote') === this.remote && b.contains('house-only') === house) return;
    b.toggle('remote', this.remote); b.toggle('house-only', house); b.remove('r-look');
    if (this.remote && !this.bar) { this.bar = h('nav', { id: 'rbar', 'aria-label': 'שלט' }, [['board', 'חשמל'], ['operate', 'שליטה'], ['plans', 'תוכניות'], ['mine', 'שמורות'], ['control', 'תצוגה'], ['move', 'תנועה']].map(([k, t]) => h('button', { 'data-r': k, onclick: () => this.go(k) }, t))); document.body.append(this.bar); }
    if (house) { this.wasOpen = ui.panelOpen(); if (this.pv.shown) this.pv.close(); this.app.tools.inspect?.clear(); ui.setPanel(false, undefined, false); } else ui.setPanel(this.remote || (this.wasOpen ?? ui.panelOpen()), undefined, false); this.rest();
  }
  // a screen that is only a remote does not show the house, on a computer too (Avihai 25.12.2026: "אני לא רוצה לראות את האיש שלי הולך"): it moves on the other screen
  rest() { const b = document.body.classList, v = this.app.viewer, p = b.contains('remote') && !b.contains('r-look'); if (v.paused && !p) v.invalidate(); v.paused = p; }
  go(k) {
    const { pv } = this, ui = this.app.ui; document.body.classList.remove('r-look'); this.bar.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.r === k)); ui.quick(k === 'mine'); this.rest(); if (k !== 'move') this.drive.close(); if (k !== 'plans') ui.hub_?.close();
    if (k === 'plans') { if (pv.shown) pv.close(); ui.setPanel(false, undefined, false); return ui.hub.open(); }
    if (k === 'board') return pv.open(); if (pv.shown) pv.close(); if (k === 'move') { ui.setPanel(false, undefined, false); return this.drive.open(); } if (k === 'mine') return ui.setPanel(false, undefined, false); ui.openTab(k); ui.setPanel(true, undefined, false);
  }
  // this screen shows the house too, to move it by hand; the tab brings the page back
  lookHere() { this.drive.close(); document.body.classList.add('r-look'); this.rest(); this.app.ui.toast('לחזרה: תנועה'); }
  status() { return !this.ready ? (this.ready === null ? 'מתחבר' : 'אין חיבור בין מסכים כאן') : this.houses.length || this.remotes.length ? 'מחובר לבית' : 'מחכה: פותחים את המודל גם במסך השני'; }
  paint() {
    this.layout(); const { h } = this.pv, was = this.remote || (!this.muted && (this.remotes.length || this.known.size)), ok = this.remote ? this.ready === true && this.peers.length > 0 : this.remotes.length > 0, t = this.remote ? `שלט, ${this.status()}` : ok ? 'שלט מחובר' : 'השלט התנתק';
    this.badge.classList.toggle('hidden', !was); this.badge.classList.toggle('off', !ok); const key = t + this.bare; if (this.said === key && was) return; this.said = was ? key : null;
    if (was) this.badge.replaceChildren(h('i'), h('span', {}, t), this.remote || !ok ? '' : h('button', { class: 'word', 'data-bare': '', onclick: () => { this.bare = !this.bare; this.paint(); } }, this.bare ? 'הצג כפתורים' : 'רק הבית'), h('button', { title: 'סיום', 'aria-label': 'סיום החיבור לשלט', onclick: () => { if (this.remote) return this.setRemote(false); this.muted = true; this.known.clear(); this.peers.forEach(p => this.known.add(p.id)); this.paint(); } }, '✕'));
  }
}
