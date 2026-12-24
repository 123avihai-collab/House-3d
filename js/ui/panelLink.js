// The electric board on one screen, the house on another (Avihai 24.12.2026: "לראות את המודל בתמונה גדולה ולשלוט בו ממסך אחר").
// A page in remote mode shows only the board; every other open page of the SAME person follows it, and the remote follows the house.
// Inside claude.ai: the "room" capability (presence: whole state, never deltas). Elsewhere: BroadcastChannel, windows of one browser.
// Nothing is stored. What is heard is checked against the boards of the house before use.
export class PanelLink {
  constructor(pv) {
    this.pv = pv; this.app = pv.app; this.id = [...crypto.getRandomValues(new Uint32Array(2))].map(x => x.toString(36)).join(''); this.me = { v: 0, by: this.id };
    this.remote = false; this.muted = false; this.peers = []; this.known = new Set(); this.show = { n: 0 }; this.ready = null; this.busy = false; this.last = this.key();
    this.badge = document.createElement('div'); this.badge.id = 'pvLink'; this.badge.className = 'hidden'; this.badge.setAttribute('role', 'status'); document.body.append(this.badge);
    this.app.store.on(() => { const k = this.key(); if (k === this.last) return; this.last = k; this.changed(); });
    this.start();
  }
  key() { const { conn, scn, off, trip } = this.pv.live.state(); return JSON.stringify([conn, scn, off, trip]); }
  get remotes() { return this.peers.filter(p => p.d.remote); }
  get houses() { return this.peers.filter(p => !p.d.remote); }
  get on() { return this.remote || (!this.muted && this.remotes.length > 0); }

  async start() {
    const use = window.claude?.use, room = use ? await use('room').catch(() => null) : null;
    if (room) {
      const lost = () => { this.ready = false; this.hear([]); };
      this.send = (d) => room.presence({ board: d }).catch(() => {});
      room.onPeers(({ peers }) => this.hear(peers.filter(p => p.isMe && !p.sameTab && p.kind === 'viewer').map(p => p.presence.board)), lost);
      room.onConnection((c) => { this.ready = c; this.paint(); }, lost);
    } else if (!use && 'BroadcastChannel' in window) {
      const ch = new BroadcastChannel('house3d-board'), all = new Map(); this.ready = true;
      this.send = (d) => ch.postMessage(d);
      ch.onmessage = ({ data: d }) => { if (d.hello) return this.publish(); if (d.bye) all.delete(d.id); else all.set(d.id, d); this.hear([...all.values()]); };
      window.addEventListener('pagehide', () => ch.postMessage({ id: this.id, bye: true })); ch.postMessage({ hello: true });
    } else this.ready = false;
    this.publish(); this.paint();
  }
  publish() { const { conn, scn, off, trip } = this.pv.live.state(); this.send?.({ id: this.id, remote: this.remote, ...this.me, live: { conn, scn, off, trip }, sel: this.pv.sel, tab: this.pv.board, show: this.show }); }
  // something was switched or chosen here
  changed() { if (this.busy || !this.on) return; this.me = { v: Math.max(this.me.v, ...this.peers.map(p => p.v)) + 1, by: this.id }; this.publish(); }
  look(whole) { this.show = { n: this.show.n + 1, by: this.id, whole }; this.changed(); }

  clean(d) {
    const N = this.pv.N, ids = (a) => Array.isArray(a) ? [...new Set(a.filter(i => typeof i === 'string' && N.has(i)))] : [], L = d?.live; if (!d || typeof d.id !== 'string' || !L || d.id === this.id) return null;
    return { id: d.id, v: Number.isSafeInteger(d.v) && d.v > 0 ? d.v : 0, by: String(d.by), d: { remote: d.remote === true, live: { conn: L.conn !== false, scn: L.scn === 'full' ? 'full' : 'normal', off: ids(L.off), trip: ids(L.trip) }, sel: N.has(d.sel) ? d.sel : null, tab: this.pv.C.boards.some(b => b.id === d.tab) ? d.tab : 'MDB', show: { n: Number(d.show?.n) || 0, by: String(d.show?.by), whole: d.show?.whole === true } } };
  }
  hear(list) {
    const had = this.on; this.peers = list.map(d => this.clean(d)).filter(Boolean);
    const fresh = this.remotes.filter(p => !this.known.has(p.id)); fresh.forEach(p => this.known.add(p.id)); if (fresh.length) this.muted = false;
    if (this.on) {
      const best = this.peers.filter(p => p.v).sort((a, b) => b.v - a.v || (b.by > a.by ? 1 : -1))[0], newer = best && (best.v > this.me.v || (best.v === this.me.v && best.by > this.me.by));
      if (newer) this.adopt(best); else if (!this.remote && fresh.length) this.changed();   // a new remote starts from the house as it is
      if (!this.remote && !this.pv.live.state().on) this.pv.live.act({});
    }
    if (!this.remote && had !== this.on) this.app.ui.toast(this.on ? 'שלט מחובר: מה שמפעילים שם קורה כאן' : 'השלט התנתק'); this.paint();
  }
  adopt(p) {
    const { pv, app } = this, first = !this.me.v, sh = p.d.show, go = !first && sh.by !== this.id && (sh.n !== this.show.n || sh.by !== this.show.by) && sh.n; this.busy = true;
    this.me = { v: p.v, by: p.by }; this.show = sh; const sel = pv.sel !== p.d.sel; pv.sel = p.d.sel; if (this.remote || pv.shown) pv.board = p.d.tab;
    app.store.set({ elLive: { ...p.d.live, on: true }, ...(sel || !this.remote ? { elCircuit: pv.sel && pv.wire(pv.sel), elKeep: true } : {}) }, { record: false }); this.last = this.key();
    if (go && !this.remote && pv.sel) pv.show(sh.whole); if (pv.shown) pv.draw(); this.busy = false; this.publish();
  }
  // this screen becomes the remote, or stops being one
  setRemote(on) { this.remote = on; if (on) this.muted = false; this.publish(); this.hearAgain(); this.paint(); }
  hearAgain() { if (!this.remote) return; const best = this.peers.filter(p => p.v > this.me.v).sort((a, b) => b.v - a.v)[0]; if (best) this.adopt(best); }
  status() { return !this.ready ? (this.ready === null ? 'מתחבר' : 'אין חיבור בין מסכים כאן') : this.houses.length ? 'מחובר לבית' : 'מחכה לבית: פותחים את המודל גם במסך השני'; }
  paint() {
    const { h } = this.pv, was = !this.remote && !this.muted && (this.remotes.length || this.known.size);
    this.badge.classList.toggle('hidden', !was); this.badge.classList.toggle('off', !this.remotes.length);
    if (was) this.badge.replaceChildren(h('i'), h('span', {}, this.remotes.length ? 'שלט מחובר' : 'השלט התנתק'), h('button', { title: 'סיום השליטה מהשלט', 'aria-label': 'סיום השליטה מהשלט', onclick: () => { this.muted = true; if (!this.pv.shown) { this.pv.live.stop(); this.app.store.set({ elCircuit: null, elKeep: null }, { record: false }); } this.paint(); } }, '✕'));
    const s = this.pv.el.querySelector('.pv-state'); if (s) { s.textContent = this.status(); s.classList.toggle('ok', this.ready === true && this.houses.length > 0); }
  }
}
