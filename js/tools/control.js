import * as THREE from 'three';
import { roomName } from '../../src/electrical/circuits.js';

// Control of the house (Avihai 24.12.2026: "נעשה שליטה ובקרה … כדי להפעיל דברים"): shutters run from their switches, lamps are lit room by room,
// both only while their breaker is up (src/electrical/live.js). The panel: js/ui/controlPanel.js. Distances of the views: data/config/display.json (control).
export class HouseControl {
  constructor(app) {
    this.app = app; this.K = app.data.display.control; const P = app.data.electricalPoints, E = app.modules.electrical, W = app.modules.windows;
    if (!P || !E?.boards?.live || !W?.shutters) return;
    this.live = E.boards.live; this.shutters = W.shutters; this.zones = P.zones; this.rooms = [];
    const lineOf = {}; for (const l of app.data.electricalCircuits.lines) for (const i of l.points) lineOf[i] = l.id;
    for (const z of P.zones) {
      const ps = P.points.filter(p => p.zone === z.id), lamps = ps.filter(p => p.layer === 'lighting'), sw = ps.filter(p => p.type === 'ר').map(p => ({ id: p.id, line: lineOf[p.id], windows: this.windowsOf(p.id) }));
      this.rooms.push({ z, name: roomName(z), lamps, lines: [...new Set(lamps.map(p => lineOf[p.id]).filter(Boolean))], double: ps.some(p => p.gangs), switches: ps.filter(p => p.type === 'switch' && p.role !== 'gateButton'), shutters: sw });
    }
    this.hook(); this.windows = W; this.leaves = W.movers || [];
    // seen from inside, a room is as dark as its shutters make it. The camera went away -> the house as it was
    app.viewer.updaters.push(() => { const v = app.viewer, I = this.inside; if (I && v.camera.position.distanceTo(I.c) > this.K.leave_m && !v.flying) this.inside = null; const k = this.inside ? this.daylight(I.r) : 1; if (Math.abs(k - (v.envScale ?? 1)) < 1e-3) return false; v.envScale = k; v.scene.environmentIntensity = (app.sun.env ?? 1) * k; return true; });
    app.store.on(() => document.body.classList.toggle('ctl-lit', !!app.store.get().elLit));   // the rooms are lit: the notes of the motor feeds make way
    app.store.on(() => { for (const o of this.shutters) if (o.t !== o.target && !this.power(o.power?.circuit.id)) this.halt(o); });   // the breaker went down in the middle of a run
  }
  // every window a shutter switch serves; with: null = a box without a shutter in the plans
  windowsOf(id) {
    const out = new Map(); for (const c of this.app.data.electricalShutters.circuits) for (const m of c.motors) if (m.switch === id && !out.has(m.window)) out.set(m.window, { id: m.window, drives: this.shutters.filter(o => o.it.id === m.window), empty: !!m.prepared });
    return [...out.values()];
  }
  power(line) { return !line || this.live.now().live.has(line); }
  halt(o) { o.target = o.t; this.app.viewer.invalidate(); }

  // ---- shutters. to: 1 up (open), 0 down (closed), null stop
  run(sw, to) {
    const O = sw.windows.flatMap(w => w.drives); if (!O.length) { this.app.ui.toast('הארגז ריק: אין תריס בחלון הזה'); return false; }
    if (to === null) { O.forEach(o => this.halt(o)); return true; }
    if (!this.power(sw.line)) { this.app.ui.toast(this.dead([sw.line])); return false; }
    O.forEach(o => { o.target = to; }); this.app.viewer.invalidate(); return true;
  }
  // the switch on the wall: moving -> stop, else the other way
  // closed -> rays of light, a stop -> open -> closed. x: 0 closed, 'v' rays, up to 1 open
  press(sw) { const o = sw.windows.flatMap(w => w.drives)[0]; return this.run(sw, !o ? 0 : o.t !== o.target ? null : o.next()); }
  stop(sw, x) { const o = sw.windows.flatMap(w => w.drives)[0]; return this.run(sw, !o ? 0 : x === 'v' ? o.vent() : o.at(x)); }
  all(to) { const S = this.rooms.flatMap(r => r.shutters).filter(s => s.windows.some(w => w.drives.length)), on = S.filter(s => this.power(s.line)); on.forEach(s => this.run(s, to)); if (on.length < S.length) this.app.ui.toast(`${S.length - on.length} תריסים לא זזו. ${this.dead([...new Set(S.map(s => s.line))])}`); }
  stateOf(sw) { const o = sw.windows.flatMap(w => w.drives)[0]; return !o ? null : { t: o.t, moving: o.t !== o.target, lift: o.c.lift, air: o.c.air }; }

  // ---- lamps: every room has a weak light (w: the LED cove) and a full daylight one (d: the recessed lamps), one line split at a double switch (E33)
  lit() { const s = this.app.store.get(); return !s.elLive?.on ? {} : s.elLit || Object.fromEntries(this.rooms.filter(r => r.lamps.length).map(r => [r.z.id, 'wd'])); }
  isLit(r, k) { const m = this.lit()[r.z.id] || ''; return k ? m.includes(k) : !!m; }
  hasPower(r) { return r.lines.some(l => this.power(l)); }
  setLit(map) { const s = this.app.store.get(); this.app.store.set({ elLit: map, elLive: { ...this.live.state(), on: true }, layers: { ...s.layers, lighting: true, elCove: true } }, { label: 'elLit' }); }
  nameOf(id) { return this.app.modules.electrical?.circuits?.dev[id]?.name || id; }
  dead(ids) { return `אין חשמל. בלוח כבוי: ${ids.filter(i => !this.power(i)).map(i => this.nameOf(i)).join(', ') || ids.map(i => this.nameOf(i)).join(', ')}`; }
  set(r, mode) { if (mode && !this.hasPower(r)) { this.app.ui.toast(this.dead(r.lines)); return false; } const L = { ...this.lit() }; if (mode) L[r.z.id] = mode; else delete L[r.z.id]; this.setLit(L); return true; }
  flip(r, k) { const m = this.lit()[r.z.id] || ''; return this.set(r, m.includes(k) ? m.replace(k, '') : k === 'w' ? 'w' + m : m + 'd'); }
  // the switch at the door goes round: weak, full, off. A single switch and the one beside the bed: the full light on / off
  pressLight(r, double) { return double ? this.set(r, { '': 'w', w: 'd' }[this.lit()[r.z.id] || ''] || '') : this.flip(r, 'd'); }
  lights(mode) { this.setLit(mode ? Object.fromEntries(this.rooms.filter(r => r.lamps.length).map(r => [r.z.id, mode])) : {}); }
  // all the lamps around the house, the rooms stay as they are
  outside(on) { const L = { ...this.lit() }, R = this.rooms.filter(r => r.z.floor === 'site' && r.lamps.length); if (on && !R.some(r => this.hasPower(r))) { this.app.ui.toast(this.dead([...new Set(R.flatMap(r => r.lines))])); return; } for (const r of R) if (on) L[r.z.id] = 'd'; else delete L[r.z.id]; this.setLit(L); }
  done() { this.inside = null; this.show(['unit', 'ground', 'first', 'roof'], null, { elLit: null, elLive: { ...this.live.state(), on: false } }); }

  // ---- where to look
  show(on, cut, more = {}) {
    const { app } = this, s = app.store.get(), last = app.registry.steps.length - 1;
    app.store.set({ stageIndex: last, systemFilter: null, elCircuit: null, elKeep: null, elShow: null, section: { ...s.section, hOn: false, vOn: false }, layers: { ...s.layers, ...Object.fromEntries(['lighting', 'elCove', 'switches', 'shutters', 'shutterBoxes', 'windows'].map(l => [l, true])) },
      floors: Object.fromEntries(Object.entries(s.floors).map(([k, f]) => [k, k === 'site' ? f : { ...f, visible: on.includes(k), slab: true, ceiling: k !== cut }])), ...more }, { label: 'control' });
  }
  // the distance from which a size fills the free part of the screen
  far(size) { const f = this.app.ui.freeArea(); return size / 2 / Math.tan(this.app.viewer.camera.fov * Math.PI / 360) / Math.min(f.w, f.h) * f.H; }
  lookRoom(r) {
    this.inside = null;
    const { app, K } = this, order = ['unit', 'ground', 'first', 'roof'], fl = r.z.floor, box = new THREE.Box3(), y = r.lamps[0]?.floorRel ?? 0; if (fl === 'site') this.show(order, null); else this.show(order.slice(0, order.indexOf(fl) + 1), fl, { stageIndex: app.registry.stepById('electricalRough') });   // before the gypsum: the lamps are seen from above
    if (r.z.look) { const [e, t] = r.z.look.map(q => app.coords.toLocal(...q)), d = e.clone().sub(t); app.ui.flyCentred(t, d.clone().normalize(), d.length()); app.viewer.invalidate(); return; }   // outside: a place of its own to look from
    for (const p of r.z.polyITM || r.lamps.map(q => q.ITM)) box.expandByPoint(app.coords.toLocal(p[0], p[1], 0).setY(y));
    const c = box.getCenter(new THREE.Vector3()), size = Math.max(box.getSize(new THREE.Vector3()).length(), K.roomMin_m); app.ui.flyCentred(c, new THREE.Vector3(...K.roomDir).normalize(), this.far(size * K.roomFit)); app.viewer.invalidate();
  }
  lookWindow(id) {
    this.inside = null;
    const { app, K } = this, it = app.data.windows.items.find(i => i.id === id), f = this.shutters.find(o => o.it.id === id)?.f, z = (it.zRel[0] + it.zRel[1]) / 2; this.show(['unit', 'ground', 'first', 'roof'], null);
    const out = (it.box?.slotV ?? 0) >= (it.wallV[0] + it.wallV[1]) / 2 ? 1 : -1, V = f ? f.V.clone() : new THREE.Vector3(it.vITM[0], 0, -it.vITM[1]), c = app.coords.toLocal(it.originITM[0], it.originITM[1], 0).setY(z), dist = this.far(Math.max(K.windowMin_m, it.width_m * K.windowFit));
    // from the lowest place that sees the window: over the boundary wall when it stands in between
    const dir = K.windowUp.map(u => V.clone().multiplyScalar(out).setY(u).normalize()), solid = app.registry.items.filter(i => i.object.visible && ['walls', 'structure', 'site'].includes(i.tags.system)).map(i => i.object), ray = Object.assign(new THREE.Raycaster(), { camera: app.viewer.camera }), near = K.windowNear_m;
    const free = (d, n) => { const from = c.clone().addScaledVector(d, near); ray.set(from, d); ray.far = n - near; return !ray.intersectObjects(solid, true).length; };
    let d = null, n = dist; for (const k of K.windowTry) { n = dist * k; d = dir.find(q => free(q, n)); if (d) break; } if (d) app.ui.flyCentred(c, d, n); else app.ui.flyCentred(c, V.clone().multiplyScalar(-out).setY(K.windowUp[0] / 2).normalize(), K.windowIn_m);   // nothing outside sees it: from inside the room
    app.viewer.invalidate();
  }

  // the share of the daylight that comes into a room now: open windows whole, a shutter by its height, its gaps a little
  daylight(r) {
    let a = 0, b = 0; for (const w of r.shutters.flatMap(s => s.windows)) { const it = this.app.data.windows.items.find(i => i.id === w.id), o = w.drives[0], W = it.width_m * (it.zRel[1] - it.zRel[0]); a += W; b += W * (!o ? 1 : o.c.lift + (1 - o.c.lift) * o.c.air * this.K.ventLight); }
    return a ? this.K.dark + (1 - this.K.dark) * b / a : 1;
  }
  // from inside the room towards the window, as far back as the room lets
  lookInside(id) {
    const { app, K } = this, it = app.data.windows.items.find(i => i.id === id), r = this.rooms.find(q => q.shutters.some(s => s.windows.some(w => w.id === id))), v = app.viewer, L = this.windows.light;
    this.show(['unit', 'ground', 'first', 'roof'], null); const c = app.coords.toLocal(it.originITM[0], it.originITM[1], 0).setY((it.zRel[0] + it.zRel[1]) / 2), V = new THREE.Vector3(it.vITM[0], 0, -it.vITM[1]), U = new THREE.Vector3(it.uITM[0], 0, -it.uITM[1]);
    const ray = Object.assign(new THREE.Raycaster(), { camera: v.camera }), list = L.solids(), most = Math.max(K.inside_m, this.far(it.width_m * K.insideFit)), room = (d) => { ray.set(c.clone().addScaledVector(d, K.windowNear_m), d); ray.far = most; const q = ray.intersectObjects(list, true).find(h => h.object.isMesh); return (q ? q.distance - K.insideWall_m : most) + K.windowNear_m; };
    const best = [1, -1, 0].map(s => { const d = V.clone().negate().addScaledVector(U, s * K.insideSide).setY(K.insideUp).normalize(); return { d, n: room(d) }; }).sort((a, b) => b.n - a.n)[0];
    this.inside = { r, c }; app.ui.flyCentred(c, best.d, Math.max(0.8, best.n)); v.invalidate();
  }
  // when does the sun come in through this window: today, else the nearest of the four days of the year that has it
  sunTime(id) {
    const { app, K } = this, it = app.data.windows.items.find(i => i.id === id), S = app.store.get().sun, y = S.date.slice(0, 4), L = this.windows.light, list = L.solids(), o = this.shutters.find(q => q.it.id === id), V = new THREE.Vector3(it.vITM[0], 0, -it.vITM[1]), z = (it.zRel[0] + it.zRel[1]) / 2, p = (o?.f || null)?.at(0, it.wallV[1] + 0.05, z); if (!p) return null;
    for (const date of [S.date, `${y}-03-21`, `${y}-06-21`, `${y}-09-21`, `${y}-12-21`]) {
      const T = []; for (let m = 240; m <= 1200; m += K.sunStep) { const d = app.sun.dirAt(date, m), q = d.dot(V); if (q > K.sunFace && d.y > K.sunLow) T.push({ m, d, q }); }
      for (const t of T.sort((a, b) => b.q - a.q)) if (L.free(p, t.d, list)) { app.store.set({ sun: { ...S, date, minutes: t.m } }, { label: 'sun' }); return { date, minutes: t.m, today: date === S.date }; }
    }
    return null;
  }
  openAll(to) { for (const m of this.leaves) m.target = to; this.app.viewer.invalidate(); }

  // ---- the switches in the model. A tap on a shutter or its box works like its switch, power included
  hook() {
    const by = new Map(), pv = () => this.app.ui.panelView; for (const r of this.rooms) { for (const s of r.shutters) by.set(s.id, () => this.press(s)); for (const p of r.switches) by.set(p.id, () => this.pressLight(r, !!p.gangs)); }
    const own = new Map(); for (const r of this.rooms) for (const s of r.shutters) for (const w of s.windows) for (const o of w.drives) own.set(o, s);
    for (const it of this.app.registry.items) if (['shutters', 'shutterBoxes'].includes(it.tags.layer) && it.meta.onClick) { const o = this.shutters.find(q => q.item === it || q.toggle === it.meta.onClick); if (own.has(o)) it.meta.onClick = () => this.press(own.get(o)); }
    for (const it of this.app.registry.items) { const f = by.get(it.meta.id); if (it.meta.kind !== 'elPoint' || !f) continue; const old = it.meta.onClick; it.meta.onClick = (hit) => pv()?.shown || this.app.store.get().elCircuit ? old?.(hit) : f(); }
  }
}
