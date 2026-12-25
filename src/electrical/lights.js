// The lamps that go on together. A room is one light, and a lamp with a switch of its own (the chandelier over the dining table) is another one
// (Avihai 25.12.2026: "יש לו מתג משלו"). key: the id of the room, or room/switch. Data: "lights" of every switch in data/electrical/points.json
export function lightGroups(P) {
  const G = [], keyOf = {}, zoneOf = new Map(P.points.map(p => [p.id, p])), far = new Set(P.points.flatMap(s => (s.lights || []).filter(i => zoneOf.get(i)?.zone !== s.zone)));   // far: lamps of another place on this switch (the whole boundary wall)
  for (const z of P.zones) {
    const ps = P.points.filter(p => p.zone === z.id), lamps = [...ps.filter(p => p.layer === 'lighting' && !far.has(p.id)), ...ps.flatMap(p => p.lights || []).filter(i => far.has(i)).map(i => zoneOf.get(i))], sw = ps.filter(p => p.lights?.length), sets = new Map();
    for (const s of sw) { const k = [...s.lights].sort().join(); sets.set(k, [...(sets.get(k) || []), s]); }
    const by = [...sets.values()].sort((a, b) => b[0].lights.length - a[0].lights.length), own = by.slice(1), taken = new Set(own.flatMap(q => q[0].lights));
    const put = (key, lamps, switches, more = {}) => { for (const p of [...lamps, ...switches]) keyOf[p.id] = key; G.push({ key, z, lamps, switches, ...more }); };
    put(z.id, lamps.filter(p => !taken.has(p.id)), by[0] || []);
    for (const q of own) put(`${z.id}/${q[0].id}`, lamps.filter(p => q[0].lights.includes(p.id)), q, { own: true });
  }
  return { G, keyOf };
}
