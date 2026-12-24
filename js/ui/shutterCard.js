// The card of a roller shutter: open / close, the section through the box drawn from the same path as the model, every slat type tried in this
// box with the whole calculation, and where the power of the motor comes in. The look into the box itself: js/tools/shutterView.js.
const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
const btn = (text, cls, fn) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; };
const cm = (m) => `${+(m * 100).toFixed(1)}`;

export function sectionCard(o, api) {
  const { it, cfg: C, D } = o, B = it.box, K = D.card, S = C.shutter, L = (id) => S.slats.find(x => x.id === id);
  const root = el('div', 'shcard'), cv = el('canvas'), rg = el('input'), live = el('div', 'muted'), run = btn('', 'primary', () => { o.toggle(); root._draw(); });
  rg.type = 'range'; rg.min = 0; rg.max = 100; rg.setAttribute('aria-label', 'מצב התריס'); rg.addEventListener('input', () => o.set(rg.value / 100));
  const look = btn('', '', () => { api.view.on ? api.view.close() : api.view.open(o); root._draw(); });
  const looks = el('div', 'seg small'), boxes = el('div', 'shchips'), slats = el('div', 'shchips'), calc = el('table', 'kv'), why = el('div', 'warn'), tip = el('div', 'tip');
  for (const [id, t] of [['all', 'כל התריס'], ['motor', 'המנוע'], ['cut', 'חתך']]) { const b = btn(t, '', () => { api.view.look(id); root._draw(); }); b.dataset.k = id; looks.append(b); }
  const shown = api.shutters.filter(x => x.item?.object.visible || x === o || api.view?.others?.has(x));
  for (const x of shown) { const b = btn(x.it.id, 'small' + (x === o ? ' on' : ''), () => x !== o && api.view.go(x)); boxes.append(b); }
  for (const k of it.shutter.types) { const b = btn(`${k.ok ? '✓' : '✗'} ${L(k.slat).label.replace('שלב ', '').replace('רגיל ', '')}`, 'small', () => { o.setType(k.slat); root._draw(); }); b.dataset.k = k.slat; slats.append(b); }
  const p = o.power, power = p ? el('div', 'shpower', el('b', '', 'החשמל: '), `${p.circuit.name} (${p.circuit.id}), ${p.circuit.breaker}. מהלוח ${p.circuit.panel} למפסק ${p.switch}, ומהמפסק ${p.length_m.toFixed(1)} מ' בקיר אל קצה הארגז, בצד שבו יושב המנוע.`) : '';
  root.append(el('div', 'shrow', run, look), rg, live, tip, looks, boxes, cv, el('small', '', 'סוג השלב, נבדק בארגז הזה'), slats, why, calc, power);

  const m = K.margin_m, v0 = Math.min(B.v[0], it.wallV[0]) - m, v1 = B.v[1] + m, z1 = B.z[1] + m, z0 = B.z[0] - K.below_m, dpr = Math.min(3, window.devicePixelRatio || 1), s = K.width_px / (v1 - v0);
  cv.width = K.width_px * dpr; cv.height = (z1 - z0) * s * dpr; cv.style.width = `${K.width_px}px`; cv.style.maxWidth = '100%';
  const x = cv.getContext('2d'), X = (v) => (v - v0) * s, Y = (z) => (z1 - z) * s, W = K.width_px, Hh = (z1 - z0) * s;
  const rect = (a, b, c, d, col) => { x.fillStyle = col; x.fillRect(X(Math.min(a, b)), Y(Math.max(c, d)), Math.abs(b - a) * s, Math.abs(d - c) * s); };
  const disc = (v, z, r, col, n) => { x.fillStyle = col; x.beginPath(); if (n) for (let i = 0; i < n; i++) { const a = o.c.angle + (i + 0.5) * 2 * Math.PI / n; x.lineTo(X(v + Math.cos(a) * r), Y(z + Math.sin(a) * r)); } else x.arc(X(v), Y(z), r * s, 0, 7); x.closePath(); x.fill(); };
  const path = (c, a, b, step, col, w) => { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); for (let l = a, i = 0; i < 2000; l += step, i++) { const q = c.at(Math.min(l, b)); i ? x.lineTo(X(q[0]), Y(q[1])) : x.moveTo(X(q[0]), Y(q[1])); if (l >= b) break; } x.stroke(); };
  root._draw = () => {
    const c = o.c, k = o.k, sh = C.box.shell_m, a = B.slotV - C.box.slot_m / 2, b = B.slotV + C.box.slot_m / 2, on = !!api.view?.on, top = c.T - c.strap;
    x.setTransform(dpr, 0, 0, dpr, 0, 0); x.fillStyle = K.bg; x.fillRect(0, 0, W, Hh); x.lineJoin = 'round'; x.lineCap = 'butt';
    rect(B.v[0], B.v[1], B.z[1], z1, K.wall);
    for (const r of [[B.v[0], B.v[1], B.z[1] - sh, B.z[1]], [B.v[0], B.v[0] + sh, ...B.z], [B.v[1] - sh, B.v[1], ...B.z], [B.v[0], a, B.z[0], B.z[0] + sh], [b, B.v[1], B.z[0], B.z[0] + sh]]) rect(...r, K.shell);
    rect(it.frameV[0], it.frameV[1], it.zRel[1] - C.frame.profile_m, it.zRel[1], K.frame); const vm = (it.frameV[0] + it.frameV[1]) / 2, g = C.frame.glass_m; rect(vm - g, vm + g, z0, it.zRel[1] - C.frame.profile_m, K.glass);
    // slats one by one, then the straps, the axle and the motor in it
    x.lineCap = 'round';
    for (let l = c.bar; l < top - 1e-6; l += c.pitch) path(c, l + c.pitch * 0.1, Math.min(l + c.pitch * 0.9, top), c.pitch * 0.2, K.slat, c.th * s * 0.72);
    path(c, top, c.T, 0.01, K.strap, 2); x.lineCap = 'butt';
    const q = c.at(0); rect(q[0] - c.th / 2, q[0] + c.th / 2, q[1], q[1] + c.bar, K.bar);
    disc(...c.ax, c.r0 / Math.cos(Math.PI / 8), K.axle, 8); disc(...c.ax, k.motorD_m / 2, K.motor);
    if (p) { const zc = p.boxITM[2] - o.H0, vc = it.wallV[0] + p.junction; disc(vc, zc, 0.011, K.power); x.strokeStyle = K.power; x.lineWidth = 1.5; x.beginPath(); x.moveTo(X(vc), Y(zc)); x.lineTo(X(c.ax[0]), Y(c.ax[1])); x.stroke(); }
    x.fillStyle = K.text; x.font = `${K.font_px}px sans-serif`; x.textBaseline = 'bottom'; x.textAlign = 'left'; x.fillText('פנים', X(B.v[0]) + 2, Hh - 4); x.textAlign = 'right'; x.fillText('חוץ', X(B.v[1]) - 2, Hh - 4);
    if (document.activeElement !== rg || o.t !== o.target) rg.value = Math.round(o.t * 100);
    run.textContent = o.target ? 'סגירה' : 'פתיחה'; look.textContent = on ? 'חזרה לבית' : 'מבט לתוך הארגז'; look.classList.toggle('on', on);
    looks.hidden = boxes.hidden = tip.hidden = !on; for (const e of looks.children) e.classList.toggle('on', on && e.dataset.k === api.view.mode); for (const e of slats.children) e.classList.toggle('on', e.dataset.k === k.slat);
    live.textContent = `קוטר הגליל עכשיו ${cm(c.env)} ס"מ · ${c.turns.toFixed(1)} סיבובים`;
    if (root._k === k.slat) return; root._k = k.slat;
    const bad = [!k.widthOk && `השלב מתאים עד רוחב ${L(k.slat).maxWidth_m} מ', והפתח ${it.width_m}`, k.clear_m < S.minClear_m && `הגליל ${cm(k.roll_d_m)} ס"מ לא נכנס עם מרווח של ${cm(S.minClear_m)} ס"מ`, !k.sagOk && 'הציר מתכופף יותר מדי', !k.motor_Nm && 'אין מנוע מתאים ברשימה'].filter(Boolean);
    why.hidden = !bad.length; why.textContent = bad.join('. ');
    const row = (n, v) => { const r = el('tr', '', el('td', '', n), el('td', '', v)); return r; };
    calc.replaceChildren(row('גליל פתוח / מרווח מכל צד', `${cm(k.roll_d_m)} / ${cm(k.clear_m)} ס"מ`), row('ציר', `${Math.round(k.axle_m * 1000)} מ"מ, כפיפה ${(k.sag_m * 1000).toFixed(1)} מתוך ${(k.sagMax_m * 1000).toFixed(1)} מ"מ`),
      row('משקל התריס', `${Math.round(k.kg)} ק"ג`), row('מנוע', k.motor_Nm ? `${k.motor_Nm} ניוטון-מטר (נדרש ${Math.round(k.torque_Nm)})` : `נדרש ${Math.round(k.torque_Nm)} ניוטון-מטר`), row('זמן פתיחה אמיתי', `${Math.round(o.real)} שניות`));
  };
  root._tip = (t) => { tip.textContent = t; tip.classList.add('on'); }; tip.textContent = 'לחיצה על חלק אומרת מה הוא';
  o.views.add(root); root._draw(); return root;
}
