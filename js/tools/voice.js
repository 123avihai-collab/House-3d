import { raiseAll } from '../ui/powerBar.js';
import { parse, split } from './voiceParse.js';
import { electricView, floorOf } from '../ui/electricBoard.js';
import { roomInside, showLayers } from '../ui/cabinet.js';
import { roomName } from '../../src/electrical/circuits.js';

// "להגיד, ושזה יקרה" (Avihai 24.12.2026). One sentence -> parse (voiceParse.js) -> the same actions as the buttons. Three ways in:
//   the microphone button (the browser's own Hebrew speech), a typed line (also the microphone of a phone keyboard),
//   and a sentence left for the open model in the person's own private documents: data/users/<id>/say/now { id, say }. The answer: say/done { id, reply }.
// Only the actions below can be reached. Nothing here changes data or plans.
const FL = { ground: 'קומת קרקע', first: "קומה א'", unit: 'יחידות הדיור', roof: 'הגג', site: 'חוץ' }, ORDER = ['unit', 'ground', 'first', 'roof'];
const HELP = ['תסגור תריסים', 'תדליק אור בחדר שינה', 'תכבה הכול', 'תראה לי את הקו של האור בסלון', 'תראה לי שקעים', 'לוח חשמל'];

export class Voice {
  constructor(app, h) {
    this.app = app; this.h = h; this.V = app.data.voice; this.C = app.tools.control; if (!this.C?.rooms || !this.V) return;
    this.X = app.modules.electrical.circuits; this.view = electricView(app); this.build(); this.inbox();
  }
  // ---- a sentence
  run(text) {
    const parts = split(String(text).slice(0, 400)).map(s => [s, parse(s, this.V)]), known = parts.filter(([, c]) => c); if (!known.length) return null;
    return known.map(([, c]) => this.act(c)).filter(Boolean).join('. ');
  }
  // the rooms that were said, or null when "בחדר" and he stands in none
  zones(c) {
    const Z = this.C.zones; if (c.here) { const z = roomInside(this.app) || this.last; return z ? [z] : null; }
    const r = Z.filter(z => c.ids.includes(z.id) || c.floors.includes(z.floor)); if (c.ids.length) this.last = Z.find(z => z.id === c.ids[0]); return r;
  }
  act(c) {
    if (!c.ids) return this[`do_${c.do}`]?.(c);
    const { app, C } = this, all = !c.ids.length && !c.floors.length && !c.here, z = this.zones(c); if (!z) return 'באיזה חדר? תגיד את שם החדר';
    const has = new Set(z.map(q => q.id)), rooms = C.rooms.filter(r => all || has.has(r.z.id)), names = all ? 'כל הבית' : c.floors.length && !c.ids.length ? c.floors.map(f => FL[f]).join(', ') : z.map(roomName).join(', ');
    return this[`do_${c.do}`]?.(c, { all, z, has, rooms, names });
  }
  do_ask() { return 'של איזה חדר?'; }
  do_cannot(c) { return c.kind === 'power' ? 'מזגנים ומכשירים עוד לא מופעלים במודל. אפשר להוריד ולהרים את המאז שלהם' : 'את זה אי אפשר להדליק במודל'; }
  do_stop() { this.C.shutters.forEach(o => this.C.halt(o)); this.app.viewer.flying = null; return 'עצרתי'; }
  do_undo() { if (!this.app.store.canUndo()) return 'אין מה לבטל'; this.app.store.undo(); return 'ביטלתי'; }
  do_see(c) { if (c.on) this.app.ui.seeAreas()[0].set(true); else this.app.ui.opaque(); return c.on ? 'שקיפות: בטון וקרקע' : 'בלי שקיפות'; }
  do_mine() { const P = this.app.prefs, v = P?.list()[0]; if (!v) return 'עוד לא שמרת תצוגה. לוחצים על "מוצג" בצד, ואז "שמור"'; P.use(v.id); return v.name; }
  do_subject(c) { this.app.ui.subject(c.id, c.on); return `${this.app.data.layers.subjects.find(x => x.id === c.id)?.label || this.app.data.layers.subjects.flatMap(x => x.rows).find(r => r.layers.includes(c.id)).label}: ${c.on ? 'מוצג' : 'מוסתר'}`; }
  do_home() { this.C.done(); return 'כל הבית'; }
  do_grid(c) { const v = this.app.modules.electrical.boards.live; if (c.on) v.act({ conn: true }); else v.act({ conn: false }); return c.on ? 'הבית מחובר לרשת' : 'הבית מנותק מהרשת, אין חשמל'; }
  do_raise(c) { const v = this.app.modules.electrical.boards.live; if (c.on) raiseAll(v); else v.act({ off: ['Q0'] }); return c.on ? 'כל המאזים למעלה' : 'המפסק הראשי הורד, אין חשמל בבית'; }
  do_plan(c) { this.app.ui.openPlan(c.floors[0] || this.app.data.electricalPoints.zones.find(z => z.id === c.ids[0])?.floor); return 'תוכנית חשמל, מבט על'; }
  do_board() { const p = this.app.ui.panelView; if (p.remote) p.link.go('board'); else p.open('MDB'); return 'לוח החשמל'; }
  do_shutters(c, { rooms, names }) {
    const S = rooms.flatMap(r => r.shutters).filter(s => s.windows.some(w => w.drives.length)); if (!S.length) return `אין תריס: ${names}`;
    const ok = S.filter(s => this.C.power(s.line)); if (!ok.length) return this.C.dead([S[0].line]);
    ok.forEach(s => c.to === 0 || c.to === 1 ? this.C.run(s, c.to) : this.C.stop(s, c.to)); return `תריסים ${{ 0: 'נסגרים', 1: 'נפתחים', v: 'לקרני אור' }[c.to] || 'לחצי או רבע'}: ${names}`;
  }
  do_lights(c, { all, rooms, names }) {
    const { C } = this, R = rooms.filter(r => r.lamps.length); if (!R.length) return `אין תאורה: ${names}`; if (all) { C.lights(c.mode); return c.mode ? 'כל האורות דלוקים' : 'כל האורות כבויים'; }
    const ok = c.mode ? R.filter(r => C.hasPower(r)) : R; if (!ok.length) return C.dead(R[0].lines);
    const L = { ...C.lit() }; for (const r of ok) if (c.mode) L[r.z.id] = 'on'; else delete L[r.z.id]; C.setLit(L); return `אור ${c.mode ? 'דלוק' : 'כבוי'}: ${names}`;
  }
  do_windows(c, { all, rooms, has, z, names }) {
    const W = new Set(rooms.flatMap(r => r.shutters.flatMap(s => s.windows.map(w => w.id)))), M = this.C.leaves.filter(m => all || W.has(m.it.id) || (c.floors.length && c.floors.includes(m.item.tags.floor)));
    if (has.has('G-MAMAD')) { this.toggle('G09-leaves', c.to); this.toggle('G09-glass', c.to); } else if (!M.length) return `אין כאן חלון שנפתח במודל: ${names}`;
    M.forEach(m => { m.target = c.to; }); this.app.viewer.invalidate(); return `חלונות ${c.to ? 'נפתחים' : 'נסגרים'}: ${names}`;
  }
  do_door(c, { all, has }) { if (!all && !has.has('G-MAMAD')) return 'רק דלת הממ"ד נפתחת במודל'; this.toggle('G21-leaf', c.to); return `דלת הממ"ד ${c.to ? 'נפתחת' : 'נסגרת'}`; }
  toggle(id, to) { const o = this.app.registry.items.find(i => i.meta.id === id); if (o && !!o.meta.toggleState() !== !!to) o.meta.onClick(); }
  // the lines of one kind that reach these rooms
  lines(c, has, all) { return this.X.KINDS.find(k => k.id === c.kind).ids.filter(i => all || this.X.pointsOf(i).some(p => has.has(p.zone))); }
  do_line(c, { has, z, names }) {
    const I = this.lines(c, has), D = this.app.data.electricalCircuits.lines; if (!I.length) return `לא מצאתי קו כזה: ${names}`;
    if (I.length > 1) return this.mark(I, this.near(false, has, z), names);
    // where he stands when he is in that room, else the whole line from above
    if (has.has(roomInside(this.app)?.id)) this.app.store.set({ elCircuit: I[0], elKeep: null, elShow: null, ...showLayers(this.app) }, { label: 'elShow' }); else { const l = D.find(q => q.id === I[0]); this.view(floorOf(l), I[0]); }
    return this.X.dev[I[0]]?.name || D.find(q => q.id === I[0]).name;
  }
  // a room he is not in: go and look at it, so what is marked is seen and not hidden behind walls
  near(all, has, z) { const r = roomInside(this.app)?.id; if (all || !z[0] || has.has(r)) return 'here'; const R = this.C.rooms.find(q => q.z.id === z[0].id); if (!R) return z[0].floor; this.C.lookRoom(R); return z[0].floor; }
  mark(ids, fl, names) { this.app.store.set({ elKeep: true, elCircuit: null, elShow: ids, elShowFl: fl, ...showLayers(this.app) }, { label: 'elShow' }); return `מסומן: ${ids.length < 6 ? `${ids.join(', ')}, ` : ''}${names}`; }
  do_kind(c, { all, has, z, names }) { return this.mark(this.lines(c, has, all), this.near(all, has, z), `${this.X.KINDS.find(k => k.id === c.kind).label}, ${names}`); }
  do_breaker(c, { has, names }) {
    const A = this.C.live, I = this.lines(c, has); if (!I.length) return `לא מצאתי מאז כזה: ${names}`; const F = I.filter(i => !!A.isOff(i) === c.up); F.forEach(i => A.toggle(i));
    return F.length ? `${c.up ? 'הורם' : 'הורד'}: ${F.map(i => this.C.nameOf(i)).join(', ')}` : `המאז כבר ${c.up ? 'למעלה' : 'למטה'}: ${I.map(i => this.C.nameOf(i)).join(', ')}`;
  }
  do_go(c, { z, names }) {
    if (c.ids.length) { const r = this.C.rooms.find(q => q.z.id === c.ids[0]); if (r) this.C.lookRoom(r); return names; }
    const f = c.floors[0]; this.C.show(f === 'site' ? ORDER : ORDER.slice(0, ORDER.indexOf(f) + 1), f === 'site' || f === 'roof' ? null : f); return FL[f];
  }

  // ---- the button and its line
  build() {
    const { h } = this, SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    this.said = h('div', { class: 'say-t', role: 'status' });
    const box = h('input', { type: 'text', 'aria-label': 'מה לעשות', placeholder: 'או לכתוב כאן', enterkeyhint: 'go', onkeydown: (e) => { e.stopPropagation(); if (e.key === 'Enter') send(); } }), send = () => { const t = box.value.trim(); if (t) { box.value = ''; this.heard(t); } };
    this.box = h('div', { id: 'say', class: 'hidden' }, this.said, h('div', { class: 'say-row' }, box, h('button', { class: 'primary', onclick: send }, 'עשה'), h('button', { title: 'סגירה', 'aria-label': 'סגירה', onclick: () => this.close() }, '✕')));
    this.mic = h('button', { id: 'mic', title: 'להגיד מה לעשות', 'aria-label': 'להגיד מה לעשות', 'aria-pressed': 'false', onclick: () => this.on ? this.close() : this.open(SR) });
    this.mic.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
    document.body.append(this.mic, this.box);   // the round button is for the remote; on the model it stands in the "מבט" list (Avihai 24.12.2026: "תזיז אותו")
    const more = document.querySelector('#toolbar .tb-more'); if (more) { const b = h('button', { 'data-k': 'voice', title: 'להגיד או לכתוב מה לעשות', onclick: () => this.mic.click() }, 'דיבור למודל'); more.append(b); }
  }
  tell(t, cls = '') { this.said.className = 'say-t ' + cls; this.said.textContent = t; }
  heard(t) { const r = this.run(t); if (r === null) this.tell(`שמעתי: ${t}. לא הבנתי מה לעשות. לדוגמה: ${HELP[this.n = ((this.n ?? -1) + 1) % HELP.length]}`, 'no'); else this.tell(`${t} ← ${r}`, 'ok'); return r; }
  open(SR) {
    this.on = true; this.box.classList.remove('hidden'); this.tell(`דבר. לדוגמה: ${HELP.slice(0, 3).join(', ')}`);
    const typed = (t) => { this.listen(false); this.tell(t, 'no'); }; if (!SR) return typed('אין כאן זיהוי דיבור. לוחצים על השורה ומדברים דרך המיקרופון של המקלדת, או כותבים');
    const r = this.rec = new SR(); let quick = 0, t0 = 0; Object.assign(r, { lang: 'he-IL', continuous: true, interimResults: true, maxAlternatives: 4 });
    r.onstart = () => { t0 = Date.now(); this.listen(true); };
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) { const q = e.results[i]; if (!q.isFinal) { this.tell(q[0].transcript + '…'); continue; }
        const best = [...q].map(a => a.transcript.trim()).filter(Boolean); if (best.length) this.heard(best.find(t => split(t).some(s => parse(s, this.V))) || best[0]); }
    };
    r.onerror = (e) => { if (['not-allowed', 'service-not-allowed', 'audio-capture', 'language-not-supported'].includes(e.error)) { this.rec = null; typed('המיקרופון לא פתוח למודל. לוחצים על השורה ומדברים דרך המיקרופון של המקלדת, או כותבים'); } };
    r.onend = () => { if (this.rec !== r) return; quick = Date.now() - t0 < 1000 ? quick + 1 : 0; if (quick > 3) { this.rec = null; return typed('ההקשבה נעצרה. לוחצים שוב על המיקרופון'); } try { r.start(); } catch { this.listen(false); } };   // the browser stops after a pause: go on listening
    try { r.start(); } catch { typed('המיקרופון לא נפתח. אפשר לכתוב'); }
  }
  listen(on) { this.mic.classList.toggle('on', on); this.mic.setAttribute('aria-pressed', String(on)); }
  close() { this.on = false; const r = this.rec; this.rec = null; r?.abort(); this.listen(false); this.box.classList.add('hidden'); }

  // ---- a sentence left for the open model. What was there before the page opened is not run
  async inbox() {
    const use = window.claude?.use; if (!use) return; const [db, user] = await Promise.all([use('db').catch(() => null), use('user').catch(() => null)]), uid = db && user ? await user.id?.().catch(() => null) : null; if (!uid) return;
    const col = db.collection(`data/users/${uid}/say`); let last;
    col.onSnapshot((snap) => {
      if (snap.metadata.fromCache) return; const d = snap.docs.find(s => s.id === 'now')?.data(), id = d?.id ?? null; if (last === undefined) { last = id; return; } if (id === last) return; last = id;
      const L = this.app.ui.panelView.link; if (typeof d?.say !== 'string' || (L.remote && L.houses.length)) return;   // a remote leaves it to the house
      let reply; try { reply = this.run(d.say) ?? 'לא הובן'; } catch (e) { reply = 'תקלה'; console.error(e); } this.app.ui.toast(reply); col.doc('done').set({ id, reply }).catch(() => {});
    }, () => {});
  }
}
