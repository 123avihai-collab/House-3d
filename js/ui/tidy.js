// Less text in the panel (Avihai 22.12.2026): after a tab is drawn, a long explanation folds into a small "הסבר" line that opens on
// a press (and stays open – `open` remembers it by its text), and the picture characters in front of a button's words are dropped.
const LONG = 48;   // characters – a shorter remark (a state, a count) stays as it is
const EMOJI = /^(?![⚠✓✔✕●■▲◆★])\p{Extended_Pictographic}\uFE0F?\s+(?=\S)/u;
export function tidy(root, open) {
  for (const e of root.querySelectorAll('p.muted, div.muted')) {
    const t = e.textContent.trim(); if (t.length < LONG || e.querySelector('button, input, select') || e.closest('details.tip')) continue;
    const key = t.slice(0, 40), d = document.createElement('details'), s = document.createElement('summary');
    d.className = 'tip'; s.textContent = 'הסבר'; d.open = open.has(key);
    d.addEventListener('toggle', () => { d.open ? open.add(key) : open.delete(key); });
    e.replaceWith(d); d.append(s, e);
  }
  for (const b of root.querySelectorAll('button')) { const n = b.firstChild; if (n?.nodeType === 3 && EMOJI.test(n.data)) n.data = n.data.replace(EMOJI, ''); }
}
