// What is off in the board is written on the house, with one button that raises it (Avihai 24.12.2026: "אבל הרמתי את כל הלוח, לא?" – one RCD was still down and the shutters did not open).
// Also a short blink of the picture when the whole house goes dark.
export function offNow(C, live) {
  const S = live.state(), ids = [...S.trip, ...S.off], name = (id) => live.N.get(id)?.name || id;
  return { none: S.conn && !ids.length, cut: !S.conn, ids, text: !S.conn ? 'הבית מנותק מהרשת, אין חשמל בכלל' : ids.length === 1 ? `מורד בלוח: ${name(ids[0])}` : `מורדים בלוח ${ids.length}: ${ids.slice(0, 2).map(name).join(', ')}${ids.length > 2 ? ' ועוד' : ''}` };
}
export function raiseAll(live) { const S = live.state(), on = S.on; live.act({ off: [], trip: [], conn: true }); if (!on) live.stop(); }

export class PowerBar {
  constructor(app, live, h) {
    this.text = h('span'); this.el = h('div', { id: 'powerBar', class: 'hidden', role: 'status' }, h('i'), this.text, h('button', { 'data-pb': 'raise', onclick: () => raiseAll(live) }, 'הרם הכול')); this.dark = h('div', { id: 'powerCut' }); document.body.append(this.el, this.dark);
    let last = '', dark = false; const draw = () => {
      const k = JSON.stringify(app.store.get().elLive); if (k === last) return; const first = !last; last = k; const q = offNow(null, live), now = !live.now().live.has('Q0');
      this.el.classList.toggle('hidden', q.none); this.el.classList.toggle('cut', q.cut); this.text.textContent = q.text;
      if (now && !dark && !first) { this.dark.classList.remove('go'); void this.dark.offsetWidth; this.dark.classList.add('go'); } dark = now;
    }; app.store.on(draw); draw();
  }
}
