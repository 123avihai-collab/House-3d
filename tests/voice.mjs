// spoken sentences -> commands (js/tools/voiceParse.js)
import { readFileSync } from 'node:fs';
import { parse, split } from '../js/tools/voiceParse.js';
const V = JSON.parse(readFileSync(new URL('../data/config/voice.json', import.meta.url))), Z = JSON.parse(readFileSync(new URL('../data/electrical/points.json', import.meta.url))).zones.map(z => z.id);
const T = [
  ['תסגור תריסים', 'shutters 0'], ['תפתח תריסים', 'shutters 1'], ['תפתח את התריסים', 'shutters 1'], ['תוריד את התריס בסלון', 'shutters 0 G-LIV'], ['תפתח חצי תריס בחדר שינה', 'shutters 0.5 G-BED'],
  ['תדליק אור בחדר', 'lights on here'], ['תדליק אור בחדר שינה', 'lights on G-BED'], ['תדליק את האור בחדר השינה של ההורים', 'lights on G-MASTER'], ['תדליק הכל', 'lights on'], ['תכבה הכל', 'lights '], ['תכבה את האור במטבח', 'lights  G-KIT'],
  ['תראה לי תוכנית חשמל', 'plan'], ['תדליק אור במטבח של יחידה 2', 'lights on U-N'], ['תדליק אור בחדר שינה של יחידה 1', 'lights on U-SR'],
  ['תדליק אור חלש בסלון ובמטבח', 'lights on G-LIV,G-KIT'], ['תראה לי את הקו שמדליק את האור בחדר', 'line light here'], ['תראה לי את הקו שמדליק את האור בחדר שינה', 'line light G-BED'], ['תראה לי את הקו של השקעים בממ"ד', 'line socket G-MAMAD'],
  ['תראה לי שקעים', 'kind socket'], ['תראה לי את התאורה', 'kind light'], ['תפתח את לוח החשמל', 'board'], ['לוח חשמל', 'board'], ['תוריד את המאז של המטבח', 'breaker false light G-KIT'], ['תראה לי את הסלון', 'go G-LIV'], ["קומה א'", 'go first'],
  ['תנתק מהרשת', 'grid false'], ['תחבר את הבית לרשת', 'grid true'], ['תרים את כל המאזים', 'raise true'], ['תוריד את כל המאזים', 'raise false'], ['תדליק תאורת חוץ', 'lights on site'], ['תדליק אור בקומת קרקע', 'lights on ground'], ['תכבה אור בחוץ', 'lights  site'], ['תעצור', 'stop'], ['תבטל שקיפות', 'see false'], ['תדליק שקיפות', 'see true'], ['התצוגה שלי', 'mine'], ['תסתיר אינסטלציה', 'subject false pipes'], ['תראה לי את המיזוג', 'subject true hvac'], ['תראה לי את האיטום באמבטיות', 'subject true wetProofing'], ['תכבה חשמל', 'subject false el'], ['תראה לי אינסטלציה', 'subject true pipes'], ['תפתח חלונות', 'windows 1'], ['תסגור את דלת הממ"ד', 'door 0 G-MAMAD'], ['תדליק אור בחדר 1', 'lights on F-R1'], ['תדליק אור בחדר רחצה', 'lights on G-BATH'],
  ['תראה לי את כל הבית', 'home'], ['תדליק מזגן בסלון', 'cannot power'], ['הנשיא נפגש אתמול עם ראש הממשלה', 'null'], ['אני אוהב את האור של הבוקר', 'null'], ['תפתח תריסים, תדליק אור בסלון', 'shutters 1 | lights on G-LIV'], ['תסגור תריסים ותכבה הכל', 'shutters 0 | lights '],
];
const say = (c) => !c ? 'null' : [c.do, ...['to', 'mode', 'up', 'on', 'kind', 'id'].filter(k => k in c).map(k => c[k]), ...(c.do === 'cannot' ? [] : [[...(c.ids || []), ...(c.floors || []), ...(c.here ? ['here'] : [])].join()])].filter((x, i, a) => i < a.length - 1 || x !== '' || (c.do === 'lights' && a.length === 2)).join(' ');
let bad = 0; for (const [t, want] of T) { const got = split(t).map(s => say(parse(s, V))).join(' | '); if (got !== want) { bad++; console.log(`x ${t}\n   got  "${got}"\n   want "${want}"`); } }
for (const r of V.rooms) for (const i of r.ids || []) if (!Z.includes(i)) { bad++; console.log('x no zone', i); }
for (const z of Z) if (!V.rooms.some(r => r.ids?.includes(z)) && z !== 'R-ROOF' && z !== 'X-YARD') { bad++; console.log('x no name for', z); }
console.log(`voice: ${T.length} sentences, failed ${bad}`); process.exit(bad ? 1 : 0);
