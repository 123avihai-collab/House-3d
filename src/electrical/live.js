// The electrical system alive (Avihai 24.12.2026: "I expect it to be active … it works only if we are connected … see that it is balanced"):
// street -> pillar -> house board / unit 1 / unit 2, house -> pool. Who has power, how many amperes on every phase, and what trips.
// Pure logic, no drawing. Data: data/electrical/circuits.json (boards, live). The loads are design assumptions.
export const STREET = 'STREET';
const KEEP = 1.13;   // a breaker holds up to 1.13 of its rating (IEC 60898, the conventional non-tripping current)

export function electricTree(C) {
  const N = new Map(), add = (n) => { N.set(n.id, { kids: [], ...n }); if (n.parent) N.get(n.parent)?.kids.push(n.id); return n.id; };
  add({ id: STREET, kind: 'street', name: 'חברת החשמל', board: null });
  for (const b of C.boards) {   // ordered: a board comes after the one that feeds it
    let up = b.fedBy || STREET;
    for (const h of b.head) { const kind = h.kind || (h.id === 'Q0' ? 'main' : 'aux'); const id = add({ id: h.id, kind, name: h.name, text: h.text, board: b.id, parent: up, amps: h.amps || (h.id === 'Q0' ? 63 : 0), poles: 3, note: h.note }); if (kind === 'main' || kind === 'meter') up = id; }
    for (const g of b.groups) {
      const par = g.poles ? add({ id: g.id, kind: 'rcd', name: g.name, text: `${g.poles}×${g.amps}A ${g.mA}mA`, board: b.id, parent: up, amps: g.amps, mA: g.mA, note: g.why }) : up;
      for (const d of g.circuits) add({ id: d.id, kind: 'breaker', name: d.name, text: d.text, board: b.id, parent: par, amps: d.amps, poles: d.poles, phase: d.phase, kW: d.toBoard ? 0 : d.kW, cls: d.cls, d });
    }
  }
  return N;
}

export function solve(C, N, L) {
  const off = new Set([...L.off, ...L.trip]), live = new Set(), I = {}, fac = C.live[L.scn] || {}, own = C.live[L.scn + 'Of'] || {}, k = 1000 / (C.live.volt * C.live.cosPhi);
  const factor = (n) => n.id in own ? own[n.id] : L.scn === 'full' ? 1 : fac[n.cls] ?? 0;
  const walk = (id, up) => {
    const n = N.get(id), on = up && !off.has(id), a = [0, 0, 0]; if (on) live.add(id);
    if (on && n.kW) { const i = n.kW * factor(n) * k; if (n.poles === 3) for (const f of [0, 1, 2]) a[f] += i / 3; else a[n.phase - 1] += i; }
    for (const c of n.kids) { const q = walk(c, on); for (const f of [0, 1, 2]) a[f] += q[f]; }
    return I[id] = a;
  };
  walk(STREET, L.conn); return { live, I };
}
export const peak = (a) => Math.max(...a);

export function buildLive(C, store) {
  const N = electricTree(C), empty = { on: false, conn: true, scn: 'normal', off: [], trip: [] }; let key = '', last = null;
  const state = () => ({ ...empty, ...(store.get().elLive || {}) });
  const now = () => { const L = state(), k = JSON.stringify(L); if (k !== key) { key = k; last = solve(C, N, L); } return last; };
  // a change, and then the protection: what is loaded over its rating trips, the most loaded first, until the rest holds
  const act = (patch, label = 'elLive') => {
    const L = { ...state(), on: true, ...patch }, fell = [];
    for (let i = 0; i < N.size; i++) {
      const { live, I } = solve(C, N, L); let bad = null, r0 = KEEP;
      for (const id of live) { const n = N.get(id); if (!['breaker', 'main'].includes(n.kind) || !n.amps) continue; const r = peak(I[id]) / n.amps; if (r > r0 + 1e-9) { r0 = r; bad = id; } }
      if (!bad) break; fell.push({ id: bad, amps: peak(I[bad]) }); L.trip = [...L.trip, bad];
    }
    store.set({ elLive: L }, { label }); return fell;
  };
  const isOff = (id) => { const L = state(); return L.trip.includes(id) ? 'trip' : L.off.includes(id) ? 'off' : null; };
  const toggle = (id) => { const L = state(), was = isOff(id); return act(was ? { off: L.off.filter(x => x !== id), trip: L.trip.filter(x => x !== id) } : { off: [...L.off, id] }); };
  // a fault on a line: a short trips its breaker, a leak to earth trips the RCD above it (or the breaker, when there is none)
  const above = (id) => { const p = []; for (let n = N.get(id); n; n = N.get(n.parent)) p.unshift(n.id); return p; };
  const fault = (id, kind) => { const p = above(id), hit = kind === 'leak' ? [...p].reverse().find(x => N.get(x).kind === 'rcd') || id : id, L = state(); act({ trip: [...new Set([...L.trip, hit])], off: L.off.filter(x => x !== hit) }); return hit; };
  return { N, state, now, act, toggle, fault, isOff, path: above, reset: () => act({ off: [], trip: [], conn: true, scn: 'normal' }), stop: () => store.set({ elLive: { ...state(), on: false } }, { label: 'elLive' }) };
}
