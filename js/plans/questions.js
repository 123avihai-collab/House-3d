// שאלות והערות לתוכניות הקונסטרוקציה. נשמר במסד של הדף (db, אוסף questions), מסמך לכל שאלה.
const COL = 'questions';
const ST = { open: 'פתוח', sent: 'נשלח', closed: 'נסגר' };
let db = null, items = [], editing = null, draft = null, confirmDel = null, timer = null, ready = false;
let host = document;
const $ = (s, r = host) => r.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// links: רשימת "גיליון|מפתח סימון". השם המוצג נלקח מהדשבורד (שם בגיליון או שם שלנו), לא מזהה פנימי.
const P = () => window.__plans;
function linkLabel(link, fallback) {
  const [sheet, key = ''] = String(link).split('|'); const id = key.split(':').slice(1).join(':');
  const st = P()?.state; let nm = st?.nameBySheet?.[sheet]?.[id];
  if (!nm && st?.nameBySheet?.[sheet]) { const m = st.nameBySheet[sheet]; const k = Object.keys(m).find((i) => i.split('@')[0] === id); if (k) nm = m[k]; }
  if (!nm && key.startsWith('pile:')) nm = 'כלונס ' + id;
  return { sheet, key, name: nm || fallback || '' };
}
function linksTxt(it) {
  return (it.links || []).map((l) => { const x = linkLabel(l, it.markLabel); return x.name ? `${x.name}, גיליון ${x.sheet}` : `גיליון ${x.sheet}`; });
}
const matches = (it, sheet, key) => (it.links || []).includes(`${sheet}|${key}`);
function goTo(link) {
  const p = P(); if (!p) return; const { sheet, key } = linkLabel(link);
  if (p.state.sheetId !== sheet) p.switchSheet(sheet, true);
  if (key && p.state.els?.has(key)) p.select(key, true);
}

function shell() {
  const tools = $('#pl-top .pl-tools');
  const btn = document.createElement('button');
  btn.id = 'pl-qa-btn'; btn.type = 'button'; btn.textContent = 'שאלות והערות';
  btn.title = 'כל השאלות וההערות שלנו על תוכניות הקונסטרוקציה';
  btn.setAttribute('aria-expanded', 'false');
  tools.insertBefore(btn, tools.firstChild);
  const box = document.createElement('section');
  box.id = 'pl-qa'; box.hidden = true; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'שאלות והערות');
  box.innerHTML = `<div class="qa-head"><h3>שאלות והערות<span class="qa-hcount"></span></h3><div class="qa-hbtns"><button type="button" class="qa-min" aria-label="מזעור החלון" title="מזעור">▁</button><button type="button" class="qa-x" aria-label="סגירה" title="סגירה">✕</button></div></div>
  <div class="qa-body">
  <p class="qa-sub">המייל עם ההערות האלה יוצא לאדריכלית, עם העתק לקונסטרוקטור. עדיין לא נשלח.</p>
  <div class="qa-bar"><button type="button" class="qa-add">הוספת שאלה</button><button type="button" class="qa-copy">העתקת הרשימה</button><span class="qa-count"></span></div>
  <div class="qa-msg" aria-live="polite"></div>
  <ol class="qa-list"></ol></div>`;
  box.insertAdjacentHTML('beforeend', '<div class="pl-rs" title="גרירה לשינוי הרוחב"></div>');
  $('#pl-panel').parentNode.insertBefore(box, $('#pl-panel'));
  btn.addEventListener('click', () => toggle());
  $('.qa-x', box).addEventListener('click', (e) => { e.stopPropagation(); setQa('hidden'); });
  $('.qa-min', box).addEventListener('click', (e) => { e.stopPropagation(); setQa(qaState === 'min' ? 'open' : 'min'); });
  $('.qa-head', box).addEventListener('click', (e) => { if (qaState === 'min' && !e.target.closest('button')) setQa('open'); });
  cardShell();
  resizer($('.pl-rs', box), 'pl:qaW', (w) => { qaW = w; layout(); });
  setQa(store('pl:qaState') || 'hidden', true);
  $('.qa-add', box).addEventListener('click', () => { if (!db) return; startNew(null); });
  $('.qa-copy', box).addEventListener('click', copyAll);
  box.addEventListener('click', onListClick);
  const card = $('#pl-card');
  if (card) {
    new MutationObserver(() => { fillSlots(); card.scrollTop = 0; cardBar(); showInList(); }).observe(card, { childList: true });
    card.addEventListener('click', onSlotClick);
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && host.clientWidth && qaState !== 'hidden' && !editing && !e.target.closest?.('input,textarea')) setQa('hidden'); });
}
function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }

/* חלונות צד: השאלות מימין, כרטיס הגיליון משמאל. לכל אחד: פתוח, מכווץ לפס, מוסתר. רוחב בגרירה. הכל נשמר. */
const MIN_W = 46;
let qaState = 'hidden', cardState = 'open';
let qaW = +store('pl:qaW') || 380, cardW = +store('pl:cardW') || 0;
const mobile = () => (host.clientWidth || innerWidth) <= 760;   // the width of the plans themselves: they can stand in a window over the house
function layout() {
  const st = host.style;
  st.setProperty('--qa-col', qaState === 'open' ? qaW + 'px' : qaState === 'min' ? MIN_W + 'px' : '0px');
  st.setProperty('--pn-col', cardState === 'open' ? (cardW ? cardW + 'px' : 'clamp(360px, 34vw, 520px)') : cardState === 'min' ? MIN_W + 'px' : '0px');
  host.dataset.qa = qaState; host.dataset.card = cardState;
  requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
}
function toggle(force) { const open = force ?? (qaState === 'hidden'); setQa(open ? (qaState === 'hidden' ? 'open' : qaState) : 'hidden'); }
function setQa(st, quiet) {
  if (!['open', 'min', 'hidden'].includes(st)) st = 'hidden';
  qaState = st;
  const box = $('#pl-qa'), btn = $('#pl-qa-btn');
  box.hidden = st === 'hidden'; box.classList.toggle('min', st === 'min');
  btn.setAttribute('aria-expanded', String(st !== 'hidden')); btn.classList.toggle('on', st !== 'hidden');
  const b = $('.qa-min', box); b.textContent = st === 'min' ? '▢' : '▁'; b.title = st === 'min' ? 'הרחבה' : 'כיווץ לפס'; b.setAttribute('aria-label', b.title);
  if (!quiet) store('pl:qaState', st);
  layout();
}
function setQaMin(on) { setQa(on ? 'min' : 'open'); }
function cardShell() {
  const panel = $('#pl-panel'); if (!panel || $('#pl-min')) return;
  const bar = document.createElement('div'); bar.id = 'pl-min';
  bar.innerHTML = '<button type="button" class="pm-tog"></button><button type="button" class="pm-hide" title="הסתרת החלון" aria-label="הסתרת החלון">✕</button>';
  panel.insertBefore(bar, $('#pl-card'));
  panel.insertAdjacentHTML('beforeend', '<div class="pl-rs" title="גרירה לשינוי הרוחב"></div>');
  $('.pm-tog', bar).addEventListener('click', () => setCard(cardState === 'min' ? 'open' : 'min'));
  $('.pm-hide', bar).addEventListener('click', () => setCard('hidden'));
  const tb = document.createElement('button'); tb.id = 'pl-card-btn'; tb.type = 'button'; tb.textContent = 'חלון הגיליון';
  tb.title = 'הצגה או הסתרה של החלון עם המידע על הגיליון והאלמנט';
  $('#pl-top .pl-tools').insertBefore(tb, $('#pl-qa-btn').nextSibling);
  tb.addEventListener('click', () => setCard(cardState === 'hidden' ? 'open' : 'hidden'));
  resizer($('#pl-panel > .pl-rs'), 'pl:cardW', (w) => { cardW = w; layout(); });
  setCard(store('pl:cardState') || 'open', true);
  // an element was picked while the card is folded and the plan is narrow: its card opens
  new MutationObserver(() => { if (cardState === 'min' && mobile() && $('#pl-card [data-3d]')) setCard('open', true); }).observe($('#pl-card'), { childList: true });
}
// כשבוחרים אלמנט מסומן והרשימה פתוחה, ההערה שלו מודגשת ברשימה מימין
function showInList() {
  if (qaState !== 'open' || editing) return;
  host.querySelectorAll('#pl-qa .qa-item.cur').forEach((li) => li.classList.remove('cur'));
  for (const slot of host.querySelectorAll('#pl-card .qa-slot')) {
    const { qaKey: key, qaSheet: sheet } = slot.dataset;
    const hits = items.filter((it) => matches(it, sheet, key));
    hits.forEach((it, i) => { const li = $(`#pl-qa .qa-item[data-id="${CSS.escape(it.id)}"]`); if (li) { li.classList.add('cur'); if (i === 0) li.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } });
  }
}
function cardTitle() { return $('#pl-card .c-head h2')?.textContent?.trim() || ''; }
function cardBar() {
  const b = $('#pl-min .pm-tog'); if (!b) return;
  const t = cardTitle(), on = cardState === 'min';
  b.innerHTML = on ? `<span class="pm-ic">▸</span><span class="pm-t">${esc(t || 'הצגת החלון')}</span>` : `<span class="pm-ic">▾</span><span class="pm-t">כיווץ החלון</span>`;
  b.title = on ? 'הרחבת החלון' : 'כיווץ החלון לפס'; b.setAttribute('aria-expanded', String(!on));
}
function setCard(st, quiet) {
  if (!['open', 'min', 'hidden'].includes(st)) st = 'open';
  cardState = st;
  $('#pl-panel').hidden = st === 'hidden';
  const tb = $('#pl-card-btn'); if (tb) { tb.classList.toggle('on', st !== 'hidden'); tb.setAttribute('aria-pressed', String(st !== 'hidden')); }
  cardBar();
  if (!quiet) store('pl:cardState', st);
  layout();
}
function resizer(h, key, apply) {
  if (!h) return;
  const pane = h.parentElement;
  h.addEventListener('pointerdown', (e) => {
    if (mobile()) return;
    e.preventDefault(); h.setPointerCapture(e.pointerId); host.classList.add('pl-resizing');
    const r = pane.getBoundingClientRect(), main = $('#pl-main').getBoundingClientRect();
    const leftOfMain = r.left < main.left;
    const move = (ev) => {
      const w = leftOfMain ? ev.clientX - r.left : r.right - ev.clientX;
      apply(Math.round(Math.max(220, Math.min(w, window.innerWidth * 0.7))));
    };
    const up = () => { h.removeEventListener('pointermove', move); host.classList.remove('pl-resizing'); const v = key === 'pl:qaW' ? qaW : cardW; store(key, String(v)); };
    h.addEventListener('pointermove', move); h.addEventListener('pointerup', up, { once: true }); h.addEventListener('pointercancel', up, { once: true });
  });
  h.addEventListener('dblclick', () => { if (key === 'pl:qaW') { qaW = 380; store(key, '380'); } else { cardW = 0; store(key, '0'); } layout(); });
}
function startNew(pre) {
  editing = 'new'; confirmDel = null; draft = pre || null; setQa('open'); render();
  const f = $('#pl-qa .qa-edit'); f?.scrollIntoView({ block: 'nearest' }); $('.qa-f-text', f)?.focus();
}
function openItem(id) {
  setQa('open'); render();
  const li = $(`#pl-qa .qa-item[data-id="${CSS.escape(id)}"]`); if (li) { li.scrollIntoView({ block: 'nearest' }); li.classList.add('flash'); setTimeout(() => li.classList.remove('flash'), 1600); }
}
function fillSlots() {
  for (const slot of host.querySelectorAll('#pl-card .qa-slot')) {
    const { qaKey: key, qaSheet: sheet, qaLabel: label } = slot.dataset;
    const mine = items.filter((it) => matches(it, sheet, key));
    let h = '<h3>השאלה / ההערה שלנו</h3>';
    if (!ready) h += `<p class="note">${db ? 'טוען…' : 'הרשימה השמורה לא זמינה בתצוגה הזו.'}</p>`;
    else if (mine.length) h += mine.map((it) => `<div class="qa-slot-it st-${esc(it.status)}"><div class="qa-row"><b>${esc(it.title)}</b><span class="qa-chip">${esc(ST[it.status] || it.status)}</span></div><p class="qa-text">${esc(it.text)}</p>` +
      `<div class="qa-acts"><button type="button" data-qa-open="${esc(it.id)}">פתיחה ברשימה</button><button type="button" data-qa-edit="${esc(it.id)}">עריכה</button></div></div>`).join('');
    else h += `<p class="note">אין עדיין הערה כתובה לסימון הזה.</p><div class="qa-acts"><button type="button" data-qa-new="1">כתיבת הערה</button></div>`;
    slot.innerHTML = h;
    slot._qa = { key, sheet, label };
  }
}
function onSlotClick(e) {
  const b = e.target.closest('.qa-slot button'); if (!b) return;
  e.stopPropagation();
  const slot = b.closest('.qa-slot'); const { key, sheet, label } = slot._qa || {};
  if (b.dataset.qaOpen) { editing = null; openItem(b.dataset.qaOpen); return; }
  if (b.dataset.qaEdit) { if (!db) return; editing = b.dataset.qaEdit; draft = null; setQa('open'); render(); $('#pl-qa .qa-edit')?.scrollIntoView({ block: 'nearest' }); return; }
  if (b.dataset.qaNew) { if (!db) return; startNew({ title: label || '', sheets: sheet, text: '', status: 'open', links: [`${sheet}|${key}`], markLabel: label || '' }); }
}
function msg(t) { $('#pl-qa .qa-msg').textContent = t || ''; }

function form(it) {
  const v = it || draft || { title: '', sheets: '', text: '', status: 'open' };
  const lk = linksTxt(v);
  return `<li class="qa-item qa-edit">${lk.length ? `<div class="qa-link">קשור לסימון: ${lk.map(esc).join(' · ')}</div>` : ''}<label>כותרת<input class="qa-f-title" value="${esc(v.title)}" placeholder="למשל B-46 בחדר השינה"></label>
  <label>גיליונות<input class="qa-f-sheets" value="${esc(v.sheets)}" placeholder="K-21, K-22"></label>
  <label>השאלה או ההערה<textarea class="qa-f-text" rows="4">${esc(v.text)}</textarea></label>
  <label>מצב<select class="qa-f-status">${Object.entries(ST).map(([k, l]) => `<option value="${k}"${v.status === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
  <div class="qa-acts"><button type="button" class="qa-save pri" data-id="${esc(it ? it.id : 'new')}">שמירה</button><button type="button" class="qa-cancel">ביטול</button></div></li>`;
}
function render() {
  const list = $('#pl-qa .qa-list'); if (!list) return;
  const open = items.filter((i) => i.status !== 'closed').length;
  $('#pl-qa .qa-count').textContent = ready ? `${items.length} פריטים, ${open} פתוחים` : '';
  const hc = $('#pl-qa .qa-hcount'); if (hc) hc.textContent = ready ? ` (${open} פתוחים)` : '';
  const btn = $('#pl-qa-btn'); if (btn) btn.textContent = ready && open ? `שאלות והערות (${open})` : 'שאלות והערות';
  list.innerHTML = items.map((it) => editing === it.id ? form(it) :
    `<li class="qa-item st-${esc(it.status)}" data-id="${esc(it.id)}"><div class="qa-row"><b>${esc(it.title)}</b><span class="qa-chip">${esc(ST[it.status] || it.status)}</span></div>
    ${it.sheets ? `<div class="qa-sheets">${esc(it.sheets)}</div>` : ''}${linksTxt(it).length ? `<div class="qa-link">סימון על התוכנית: ${linksTxt(it).map(esc).join(' · ')}</div>` : '<div class="qa-link none">בלי סימון על התוכנית</div>'}<p class="qa-text">${esc(it.text)}</p>
    <div class="qa-acts">${(it.links || []).length ? `<button type="button" class="qa-go" data-id="${esc(it.id)}">הצגה בתוכנית</button>` : ''}${db ? `<button type="button" class="qa-ed" data-id="${esc(it.id)}">עריכה</button>
    <button type="button" class="qa-del${confirmDel === it.id ? ' warn' : ''}" data-id="${esc(it.id)}">${confirmDel === it.id ? 'ללחוץ שוב כדי למחוק' : 'מחיקה'}</button>` : ''}</div></li>`).join('') +
    (editing === 'new' ? form(null) : '');
}
async function onListClick(e) {
  const b = e.target.closest('button'); if (!b) return;
  const id = b.dataset.id;
  if (b.classList.contains('qa-go')) { const it = items.find((i) => i.id === id); if (it?.links?.length) goTo(it.links[0]); return; }
  if (!db) return;
  if (b.classList.contains('qa-ed')) { editing = id; draft = null; confirmDel = null; render(); return; }
  if (b.classList.contains('qa-cancel')) { editing = null; draft = null; render(); return; }
  if (b.classList.contains('qa-del')) {
    if (confirmDel !== id) { confirmDel = id; render(); return; }
    confirmDel = null;
    try { await db.doc(`${COL}/${id}`).delete(); msg('נמחק.'); } catch (err) { msg('המחיקה לא נשמרה. אפשר לנסות שוב.'); }
    return;
  }
  if (b.classList.contains('qa-save')) {
    const li = b.closest('li');
    const data = { title: $('.qa-f-title', li).value.trim(), sheets: $('.qa-f-sheets', li).value.trim(), text: $('.qa-f-text', li).value.trim(), status: $('.qa-f-status', li).value, updated: new Date().toISOString() };
    if (!data.title && !data.text) { msg('צריך כותרת או טקסט.'); return; }
    b.disabled = true;
    try {
      if (id === 'new') {
        const order = items.reduce((m, i) => Math.max(m, i.order || 0), 0) + 1;
        await db.doc(`${COL}/q${Date.now().toString(36)}`).set({ ...data, links: draft?.links || [], markLabel: draft?.markLabel || '', order });
      } else {
        const cur = items.find((i) => i.id === id);
        await db.doc(`${COL}/${id}`).set({ ...data, links: cur?.links || [], markLabel: cur?.markLabel || '', order: cur ? cur.order : 0 });
      }
      editing = null; draft = null; msg('נשמר.');
      render();
    } catch (err) { b.disabled = false; msg('השמירה לא הצליחה. אפשר לנסות שוב.'); }
  }
}
async function copyAll() {
  const t = items.map((it, n) => `${n + 1}. ${it.title}${it.sheets ? ` (${it.sheets})` : ''}: ${it.text}`).join('\n');
  try { await navigator.clipboard.writeText(t); msg('הרשימה הועתקה.'); } catch (e) { msg('ההעתקה לא הצליחה בדפדפן הזה.'); }
}
async function connect() {
  msg('טוען את השאלות…');
  timer = setTimeout(() => { if (!ready) msg('השאלות עוד לא נטענו. השמירה דורשת חיבור לחשבון.'); }, 10000);
  try { db = await window.claude?.use?.('db'); } catch (e) { db = null; }
  if (!db) { clearTimeout(timer); msg('השמירה לא זמינה בתצוגה הזו, ולכן אי אפשר לטעון או לערוך את השאלות.'); render(); fillSlots(); return; }
  db.collection(COL).orderBy('order').onSnapshot((snap) => {
    clearTimeout(timer); ready = true;
    items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    if (editing && editing !== 'new' && !items.some((i) => i.id === editing)) editing = null;
    if ($('#pl-qa .qa-msg').textContent.startsWith('טוען')) msg(items.length ? '' : 'אין עדיין שאלות.');
    if (!$('#pl-qa .qa-edit')) render(); else { const c = $('#pl-qa .qa-count'); if (c) c.textContent = `${items.length} פריטים`; }
    fillSlots();
  }, () => { clearTimeout(timer); msg('לא הצלחתי לטעון את השאלות. אפשר לרענן את הדף.'); });
}
export function openQuestions(el, inModel) {
  host = el; shell(); if (!inModel) $('#pl-qa .qa-sub').insertAdjacentHTML('afterbegin', '<b>הרשימה מתעדכנת עכשיו בתוך המודל, בלשונית "תוכניות". כאן נשאר עותק מ-25.12.2026.</b> ');
  render(); fillSlots(); connect(); return { open: () => toggle(true) }; }
