// Spoken Hebrew -> what to do. No DOM and no scene, so that tests/voice.mjs can check every sentence. Names of rooms: data/config/voice.json
const norm = (t) => ` ${String(t).replace(/[\u0591-\u05c7"'׳״`]/g, '').replace(/[-–.,!?:;]/g, ' ').replace(/\s+/g, ' ').trim()} `;
const P = '(?:^|\\s)ו?(?:ש?[בלהמכ]{0,2})';   // and / in / to / the / from, glued to the word
const word = (s) => new RegExp(`${P}(?:${s})(?=\\s)`);
const has = (t, s) => word(s).test(t);
const OFF = 'תי?כבה|תי?כבי|כבה|כבי|לכבות|מכבה|תי?כבו', ON = 'תי?דליק|תי?דליקי|הדלק|הדליקי?|להדליק|תאיר|תפעיל|הפעל|תדלוק';
const SHUT = 'תי?סגור|תי?סגרי|סגור|סגרי|לסגור|תוריד|תורידי|הורד|להוריד', OPEN = 'תי?פתח|תי?פתחי|פתח|פתחי|לפתוח|תרים|תרימי|הרם|להרים|תעלה';
const SHOW = 'תראה|תראי|הראה|תראו|להראות|תציג|הצג|תסמן|סמן|איפה|היכן|לראות', GO = 'קח|תיקח|לך|תלך|תעבור|עבור|תיכנס|כנס|היכנס|תקרב';
const LIGHT = 'אור|אורות|תאורה|מנורה|מנורות|גופי תאורה', ALL = 'הכל|הכול|כולם|כל', LINE = 'קו|קווים|חוט|מאז|מאזים|מפסק', CUT = 'חשמל|זרם|מאז|מפסק';
const KINDS = [['shutter', 'תריס|תריסים'], ['socket', 'שקע|שקעים'], ['comm', 'תקשורת|אינטרנט'], ['feed', 'הזנה|הזנות'], ['power', 'מכשיר|מכשירים|מזגן|מזגנים'], ['light', LIGHT]];

const HIDE = 'תסתיר|תסתירי|הסתר|להסתיר|תעלים|תוציא|בלי', SUBJECTS = [['wetProofing', 'איטום'], ['baths', 'אמבטיה|אמבטיות'], ['kitchen', 'ארונות המטבח|ארונות מטבח'], ['showers', 'מקלחון|מקלחונים'], ['sanitary', 'כלים סניטריים|אסלות|אסלה סמויה|מתקני אסלה'], ['pipes', 'אינסטלציה|צנרת|ביוב|צינורות'], ['hvac', 'מיזוג|מיזוג אוויר|מיזוג אויר|מזגן|מזגנים'], ['el', 'חשמל'], ['tile', 'ריצוף|רצפות|אריחים'], ['fin', 'גמרים|טיח'], ['windows', 'חלונות'], ['walls', 'בלוקים|קירות'], ['earth', 'אדמה|קרקע'], ['neighbors', 'שכנים'], ['street', 'רחוב'], ['frame', 'שלד']];

// one breath can hold several requests: "תסגור תריסים ותדליק אור בסלון"
export const split = (t) => norm(String(t).replace(/[,.!?]/g, ' ואז ')).replace(new RegExp(`\\sו(?=(?:${OFF}|${ON}|${SHUT}|${OPEN}|תראה|תציג|תסתיר)\\s)`, 'g'), ' ואז ').split(/ (?:ואז|וגם|אחר כך) /).map(s => norm(s)).filter(s => s.trim());

export function places(t, V) {
  const ids = [], floors = []; let rest = t;
  for (const r of V.rooms) { const re = word(r.say); while (re.test(rest)) { rest = rest.replace(re, ' ~'); if (r.floor) floors.push(r.floor); else ids.push(...r.ids); } }
  return { ids, floors, here: !ids.length && !floors.length && has(rest, 'חדר|חדר הזה|פה|כאן'), rest };
}

// -> { do, ... } or null. where: { ids, floors, here }, none of them = everywhere
export function parse(t, V) {
  t = norm(t); const where = places(t, V), s = where.rest, W = { ids: where.ids, floors: where.floors, here: where.here }, some = W.ids.length || W.floors.length || W.here, kind = KINDS.find(([, w]) => has(s, w))?.[0];
  if (has(s, 'תעצור|עצור|סטופ|תפסיק')) return { do: 'stop' };
  if (has(s, 'תוכנית|תכנית') && has(s, 'חשמל|תאורה|מפסקים')) return { do: 'plan', ...W };
  if (has(s, 'שקיפות|שקוף')) return { do: 'see', on: has(s, `${ON}|${SHOW}|שים|תשים|תעשה`) };
  if (has(s, 'תצוגה שלי|שלי')) return { do: 'mine' };
  if (has(s, 'בטל|תבטל|תחזיר|אחורה') && !kind) return { do: 'undo' };
  const off = has(s, OFF), on = has(s, ON), shut = has(s, SHUT), open = has(s, OPEN), show = has(s, SHOW), go = has(s, GO);
  const sub = SUBJECTS.find(([, w]) => has(s, w))?.[0], hide = has(s, HIDE) || off || has(s, 'תוריד|תורידי|הורד');
  if (sub && !some && (hide || on || show || has(s, 'תוסיף|תחזיר')) && !(kind && !hide && sub !== 'hvac')) return { do: 'subject', id: sub, on: !hide };
  // the grid, and every breaker at once
  if (has(s, 'רשת') && (off || on || has(s, 'תנתק|נתק|לנתק|תחבר|חבר|לחבר'))) return { do: 'grid', on: on || has(s, 'תחבר|חבר|לחבר') };
  if (has(s, 'מאזים|לוח') && has(s, ALL) && !some && !show && (shut || open || off || on)) return { do: 'raise', on: open || on };
  // the breaker itself: only when it is said. Before the line, "תוריד את המאז של המטבח"
  if (has(s, CUT) && !has(s, 'לוח') && (off || on || shut || open || has(s, 'תנתק|נתק|תחבר|חבר')) && !show) return some ? { do: 'breaker', up: on || open || has(s, 'תחבר|חבר'), kind: kind || 'light', ...W } : { do: 'ask' };
  if (has(s, 'לוח')) return { do: 'board' };
  if (has(s, LINE)) return some ? { do: 'line', kind: kind || 'light', ...W } : { do: 'ask' };
  if (kind === 'shutter' && !show) {
    const to = has(s, 'חצי') ? 0.5 : has(s, 'רבע') ? 0.25 : has(s, 'קרניים|קרני אור|חריצים') ? 'v' : open ? 1 : shut ? 0 : null; if (to !== null) return { do: 'shutters', to, ...W };
  }
  if (has(s, 'דלת|חלון|חלונות|ויטרינה|ויטרינות') && (open || shut)) return { do: has(s, 'דלת') ? 'door' : 'windows', to: open ? 1 : 0, ...W };
  if ((on || off) && kind && kind !== 'light') return { do: 'cannot', kind };
  if (off || on) return kind || some || has(s, ALL) ? { do: 'lights', mode: off ? '' : 'on', ...W } : null;
  if (shut && kind === 'light') return { do: 'lights', mode: '', ...W };
  if ((shut || open) && has(s, ALL)) return { do: 'shutters', to: open ? 1 : 0, ...W };
  if (show && kind) return { do: 'kind', kind, ...W };
  if (show && has(s, ALL) || /^ (?:כל )?ה?בית ?(?:הרגיל)? $/.test(s)) return { do: 'home' };
  if ((show || go || !s.replace(/[~\s]/g, '')) && (W.ids.length || W.floors.length)) return { do: 'go', ...W };
  return null;
}
