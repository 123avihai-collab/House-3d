# House-3d — מגרש 5187, שכונת רקפות, באר שבע

מודל תלת-ממדי מדויק של הבית ושל המגרש. אתר סטטי (Three.js) שעובד גם בטלפון.
כל מידה במודל נגזרת מקבצי המקור בלבד. ראו [CLAUDE.md](CLAUDE.md) (חוקי הפרויקט) ו-[sources/README.md](sources/README.md).

**שלב נוכחי: 3 – שלד לפי תוכניות הקונסטרוקטור (K-11…K-43, K-400): מרתף, קומת קרקע, קומה א', גג ופרגולות, חומות, מדרגות ופילר; 24 שלבי בנייה; ביקורת ברזל. חלונות ודלתות – בהמתנה** (אושר 07.11.2026; עד IFC). אימות: [שלב 1](docs/verification/stage-1.md) · [שלב 2](docs/verification/stage-2.md) · [שלב 2ב](docs/verification/stage-2b.md) · [שלב 3](docs/verification/stage-3.md) · [סביבה](docs/verification/environment.md) · [גרם בטון ST2 (OC-3)](docs/verification/stair-st2-concrete.md) · [מדרגות ST1](docs/verification/stair-st1.md) · שאלות פתוחות: [docs/open-issues.md](docs/open-issues.md)

## הרצה

```bash
pip install -r requirements.txt   # חבילות Python לבדיקות ולחילוץ
npm run serve          # http://localhost:8080
npm test               # בדיקת נתונים + בדיקת דפדפן headless (מחשב וטלפון), נכשלת על כל שגיאה בקונסול
npm run extract        # חילוץ מחדש מקבצי המקור (דורש את sources/ ו-tools/cache, ראו sources/README.md)
node tools/verify_stage1.mjs   # טבלת אימות שלב 1
node tools/verify_stage2.mjs   # טבלת אימות שלב 2 (חפירה + כלונסאות)
python3 tools/environment/extract_environment.py   # סביבה: מגרשים שכנים, רחובות, מעטפות -> data/environment/
python3 tools/environment/extract_sheet04.py       # גיליון 04 סרוק: בית/חניה/כניסה לכל שכן -> data/environment/sheet04.json (אחריו להריץ שוב extract_environment)
python3 tools/derive_slab_display.py && python3 tools/derive_joints.py && python3 tools/derive_doorway.py   # קווי העצירה בין רצפות, קורות, קירות ועמודים לפי סדר היציקה -> data/structure/{slab,joint}-display.json (--check ב-npm test)
python3 tools/environment/derive_details.py        # בינוי ופיתוח מפורטים -> data/environment/details.json
python3 tools/environment/verify_environment.py    # טבלת אימות סביבה -> docs/verification/environment.md
python3 tools/verify_stage2b.py # טבלת אימות שלב 2ב (קורות, רצפות, קירות מרתף)
python3 tools/extract_mamad.py  # ממ"ד: חלון, דלת הזזה ושרוולים לפי תוכנית האדריכל + החזית המערבית -> data/architecture/mamad.json (אחרי extract_openings.py)
python3 tools/finishes/verify_coverage.py   # טיח סבב 4: עור השלד ברשת 2 ס"מ – חייב 0 לא מכוסות (ב-npm test, --check); מדרגות מעל 2 ס"מ -> docs/verification/plaster-deviations.xlsx; טיח במישור אחד (tools/finishes/flatten.py): 0 נקודות שלד לפני הטיח / בסדק, 0 פינות פתוחות -> docs/verification/plaster-flatten.md
python3 tools/finishes/verify_waterproofing.py   # בדיקת איטום: חדרים רטובים, קירות המרתף -> docs/verification/waterproofing-check.md
python3 tools/plumbing/extract_plan_background.py  # עורך הצנרת: רקע אדריכלי לכל קומה (מה-DXF של היועץ) -> data/plumbing/plan-background.json
python3 tools/plumbing/seed_routes.py              # עורך הצנרת: זריעה חד-פעמית של data/plumbing/routes.json מההצעה (לא דורס עריכות)
python3 tools/plumbing/verify_editor.py            # עורך הצנרת: טבלת אימות -> docs/verification/editor-stage-1.md
node tools/plumbing/editor_findings.mjs            # עורך הצנרת: ממצאי הבדיקות בהצעה -> docs/verification/editor-stage-3-findings.md
```

**מסגרת חדשה וצירי הבית (22.12.2026):** ממשק בהיר עם חלונות צפים, מרכז בקרה מקוצר, מדידה לפי X / Y / Z של הבית – [docs/verification/ui-frame.md](docs/verification/ui-frame.md). **המשך העבודה (שלד וברזל):** [docs/next-session.md](docs/next-session.md).

**סקירת נראות וממשק (13.11.2026):** חסימת תוויות מאחורי הבית, ניקוי קווים ונקודות מיותרים, סרגלים מסודרים לטלפון ולמחשב – [docs/verification/ui-review.md](docs/verification/ui-review.md).

**בדיקת שלד וברזל מול התוכניות:** `python3 tools/sheet_check.py` (מידות, תגיות וקווים) ו-`python3 tools/rebar_check.py`. התיקונים: `tools/apply_sheet_check.py`. תוצאות: docs/verification/sheet-check.md. טבלה לכל גיליון: `python3 tools/sheet_tables.py` (docs/verification/sheet-tables.md). מסלול עומסים, כללי דוח הקרקע וניצול קורות: `python3 tools/load_path.py` (קבועים ב-`data/config/load-path.json`). ממצאים לפי חומרה ושאלות לקונסטרוקטור: docs/verification/structure-review.md.

**תוכניות קונסטרוקציה חיות:** `plans.html` – תוכנית K-400 (יסודות וכלונסאות) על הגיליון המקורי: לחיצה על כלונס / קורה / קיר / יסוד פותחת כרטיס עם הסבר פשוט, סקיצת מבט צד וחתך, מידות ומפלסים, השורה מטבלת הכלונסאות ופירוט ברזל (כמות, קוטר, אורך, ק"ג – אותו חישוב של כתב הכמויות). שכבות, צביעה לפי קוטר / מפלס / עומס / אורך, חיפוש, מדידה, קישור ישיר (`#pile-7`). נתונים: `python3 tools/plans/build_k400.py` → `data/plans/k400.json`. אימות: [docs/verification/plans-k400.md](docs/verification/plans-k400.md). גם הגיליונות K-11, K-21, K-31, K-41 (`data/plans/floors.json`), ובכל כרטיס מודל תלת-ממדי של הברזל (`js/plans/rebar3d.js`): המוטות תמיד בתוך הבטון, ההמשך לעיגון באלמנט הסמוך מוצג שקוף בכפתור "המשך עיגון". ארטיפקט נפרד: https://claude.ai/artifact/KZGRehkmopAgbxZPqYMBbP

**עורך צנרת דו-ממדי:** `editor.html` – מבט על לפי קומה, רקע אדריכלי, שלד, שכבות הצעה ויועץ. מקור האמת לתוואי: `data/plumbing/routes.json`. פירוט ושלבים: [docs/plumbing/editor.md](docs/plumbing/editor.md).

## מבנה

```
index.html                 מעטפת הדף + importmap
plans.html                 תוכניות קונסטרוקציה חיות (js/plans/, css/plans.css, data/plans/, tools/plans/). נפתח גם בתוך המודל: js/ui/plansView.js, כפתור "תוכניות" בשורה העליונה (js/ui/hub.js)
editor.html                עורך צנרת דו-ממדי (js/editor/, css/editor.css) – docs/plumbing/editor.md
css/app.css                עיצוב (RTL, מותאם לטלפון)
js/
  main.js                  חיבור כל החלקים, הגדרות ברירת מחדל, אירועי עכבר/מגע
  core/
    data.js                טעינת כל קובצי ה-JSON לפי data/manifest.json
    coords.js              ITM ⇄ סצנה, גבהים מוחלטים/יחסיים ל-±0.00
    viewer.js              רנדרר, HDRI, שמש עם צללים רכים, GTAO, מצלמה, תוויות
    registry.js            רישום רכיבים + תגיות (קומה/מערכת/שלב/שכבה) וחוקי נראות
    dialog.js              חלון אישור / טקסט בתוך הדף (המסגרת של הארטיפקט חוסמת confirm / prompt)
    state.js               מצב הגדרות, ביטול/חזרה, שמירה אוטומטית, ייצוא/ייבוא
    materials.js           חומרי PBR מתוך data/materials/materials.json
  geometry/                יצירת גיאומטריה מנתונים בלבד (אין מידות בקוד)
    tin.js                 אינטרפולציית גבהים (TIN), כלי פוליגון
    terrain.js             משטחי קרקע: מגרש (מתוכנן/קיים), שכנים, מדרכה, כביש, משטח ייחוס
    site.js                גבול מגרש, נקודות, קווי בניין, קווי גובה, תוויות, חץ צפון, רשת ITM
    frontStreet.js         הרחוב בחזית המגרש (רחוב משולב 960): משטח ריצוף אחד, תעלה, איים, סימוני חניה; קו הרחוב של חזית החומה להשוואה
    streetHeights.js       פונקציית הגובה האחת של כל הרחוב (DWG, משוער מחוץ למפה, קו האדריכל)
    plantingIsland.js      אי שתילה: אבן שפה מורמת ואדמה
    gateApron.js           כניסת החניה בתוך המגרש – אבן משתלבת "מלבן" אפור גרפיט 15/30/7 (נספח 003 פרט 10) בין GS3 לקו המגרש; נתונים: python3 tools/derive_gate_apron.py → data/site/gate-apron.json (אחרי derive_exterior.py), [אימות](docs/verification/gate-apron.md)
    joints.js              אלמנט שנעצר בפאת אלמנט אחר: החלקים וקווי המתאר מ-joint-display.json (docs/verification/joints.md); מדרגות, ממ"ד ובלוקים – tools/joint_fit.py
    excavation.js          בור החפירה ליחידת הדיור: תחתית, דפנות 1:2, חיתוך בגבול המגרש, דיפון, נפח; הגינות – צפונית ובחזית (OC-17): מילוי אדמה מקומית + מצע מהודק 10 ס"מ עד 2 ס"מ מתחת לריצוף הצמוד (GS2 / GS4) + דשא סינטטי 3 ס"מ – קבוצת שכבות "גינון" (gardenTurf / gardenBase / gardenFill; onAtOpen – דלוקות בכל פתיחה, ושקיפות הקומות מתאפסת בכל פתיחה, js/tools/prefs.js); היקף הגינה בחזית: python3 tools/derive_front_garden.py, [אימות](docs/verification/garden-fill.md)
    piles.js               כלונסאות K-400 (גלילי בטון, תווית לכל כלונס, סימון עומס חריג, שיקוף בשלב כלונסאות)
    foundations.js         קירות מרתף, רצפות מרתף, קורות יסוד (framing.json), בריכה (pool.json); פיר כיסוי הבריכה – לפי התוכנית (רצפה 280.10) / OC-18 מועמק ל-280.02 (46 מתחת לסיפון) באדום + ניקוז לבור האיזון ([אימות](docs/verification/pool-cover-pit.md))
    floors.js              שלד קומה: רצפה, קירות ועמודים שעולים ממנה, תקרה וקורות (floor-<קומה>.json)
    starters.js            קוצים + סימון קירות/עמודים על כל יציקת רצפה/תקרה (rebar.json, פרטי K-23/33/43)
    props.js               תמיכות תקרת הגג וקורות ההיקף – המחשה, עד אחרי יציקת חומת הגג (K-43 הערה 12)
    proposals.js           הצעות בעלים שמבטלות אלמנט (OC-2: קיר הפרגולה → קורת זיז), מצב קיים/מוצע
    (js/tools/prefs.js     תצוגות שמורות + שחזור השכבות האחרונות – לכל משתמש ב-db של הארטיפקט, data/users/<id>/prefs)
    mamad.js               ממ"ד לפי תוכנית האדריכל: כנפי חלון (נגררות לגומחות) ודלת הזזה – נפתחות / נסגרות בלחיצה, שרוולים ביציקה (data/architecture/mamad.json ← tools/extract_mamad.py)
    blocks.js              שלב 4א: קירות בלוקים איטונג 60×25 בנדבכים + ארגזי תריס + משקופים (דלתות וחלונות) מבלוק משקוף (data/architecture/blocks.json ← tools/extract_blocks.py; כמויות: python3 tools/extract_blocks.py --xlsx → docs/quantities/blocks-quantities.xlsx) · בדיקת מגע: python3 tools/verify_blocks.py → docs/verification/blocks-check.md
    unitLayout.js          יחידות הדיור מבפנים לפי סקיצת החלוקה: מחיצות גבס וניצבים, חדרי רחצה, דלתות, מטבחים, ריהוט (tools/build_unit_layout.py → data/architecture/unit-layout.json)
    kitchen.js             המטבח מהעיצוב ב-3D Builds (tools/kitchen/pack_kitchen.py → data/architecture/kitchen.json)
    facade.js              חיפוי דמוי עץ (tools/facade/), פרגולת האלומיניום, קיר הטלוויזיה, כיסוי הבריכה, סבכות, ריהוט, חדרי ארונות, ופרגולת החניה עם השערים הנפתחים (tools/design/pack_design.py)
    fixtures.js            מתקני אסלה סמויה, אסלות, כיורים על שידה (מונח / שקוע), מקלחונים, אמבטיה כחלופה והצנרת שלהם, במקום של האדריכל (tools/plumbing/build_fixtures.py → data/plumbing/fixtures.json; הגופים מ-3D Builds: tools/plumbing/fixtures-3d/ → pack_fixtures.py → fixture-bodies.json)
src/tiling/walls.js         לוחות פורצלן גדולים על קירות חדרי הרחצה (טהור): פריסה וספירה, data/finishes/wall-tiling.json · node tests/walls.mjs (גם השיפועים במקלחונים) · docs/verification/wall-slabs.md
tools/plumbing/pexgol-3d/   ספריית אביזרי מים פקסגול מ-3D Builds · docs/plumbing/pexgol-library.md
src/tiling/coping.js       מנוע פריסת קופינג (טהור): מיטר / ישר, סימטריה מהמרכז, כללי מינימום, תפרי התפשטות, רשימת חיתוכים, מלאי ושילוב פינות · node tests/coping.mjs
src/tiling/pool.js         בריכה – ריצוף וקופינג (דף בתוכניות הריצוף; תוכנית ורצועות קופינג עם מידות): אריח (פסיפס / פורצלן), צבע לרצפה / קירות / מדרגות, פס בשפת המדרגות, קופינג (חומר, אורך, עובי, בליטה, שפה), כמויות; שכבות poolTile / poolCoping · נתונים: python3 tools/finishes/derive_pool_finish.py → data/finishes/pool/surfaces.json, catalog.json, layout.json · [אימות](docs/verification/pool-tiling.md)
src/tiling/                (רצועות בפתחי דלתות: python3 tools/finishes/door_strips.py → data/finishes/tiling/door-strips.json – הרצפה בעובי הקיר, שייכת לאזור הגדול הצמוד)
src/tiling/                ריצוף: plan.js (בחירות לכל חלל ופריסה, טהור), layout.js (מנוע: דוגמאות, חיתוך, ניצול שאריות, כמויות), design.js (האריחים במודל, שמירה, אקסל). האפליקציה: js/ui/tilePlans.js + tileCanvas.js, css/tiles.css. נתונים: data/finishes/tiling/design.json, unit-rooms.json (tools/finishes/unit_rooms.py), layout.json (node tools/finishes/lay_tiles.mjs). מוצרים אמיתיים: tools/finishes/fetch_product.py
src/finishes/stone.js      חיפוי אבן באר שבע אפור בצד הרחוב של החומה הקדמית: 65 ס"מ וטיח לפי פרט השכונה או לכל הגובה (חלופה), עוגנים; פריסה ב-stoneLayout.js (data/finishes/cladding/stone.json, docs/verification/stone-cladding.md)
src/finishes/index.js      שלב 5א: טיח לפי סוג (7 סוגים, צבע לכל סוג), איטום חדרים רטובים, הכנה לריצוף, שמות חדרים – שכבות "טיח, איטום וריצוף", לשונית "טיח וריצוף" (מקרא, כמויות, מחירון, ייצוא xlsx, מבט פנימי), לחיצה על משטח → שינוי סוג (נשמר ב-db של הארטיפקט, collection "plaster")
                           נתונים: python3 tools/finishes/derive_finishes.py → data/architecture/rooms.json, data/finishes/plaster/surfaces.json, data/finishes/tiling/surfaces.json, docs/quantities/plaster-quantities.xlsx
                           חוץ בחוץ, פנים בפנים, עד הבטון: tools/finishes/sides.py;
                           שכבה אחת: tools/finishes/trim.py (בלי כפול, קבור או מוסתר); טקסטורה: tools/finishes/build_plaster_textures.py (docs/verification/plaster-review.md)
                           סדר הרצה: derive_exterior.py לפני derive_finishes.py – מול ריצוף חוץ הטיח מתחיל בפני הריצוף (tools/finishes/paving.py, ק68–ק76)
                           ריצוף חוץ: python3 tools/finishes/derive_exterior.py → data/finishes/tiling/exterior.json (אזור לכל רצפת בטון חיצונית, פני ריצוף בשיפוע מגבהי הפיתוח בהיתר, שכבות לפי data/finishes/floors/exterior-buildup.json)
                           החלטות: data/finishes/plaster/types.json (סוגים, פרמטרים, מחירים), overrides.json (דריסות), data/finishes/rooms-input.json (סוג/שם חדר), data/finishes/config.json · בדיקה: python3 tools/finishes/verify_finishes.py → docs/verification/finishes-check.md · node tests/finishes.mjs
  tools/                   כל כלי בקובץ נפרד
    sun.js                 מיקום שמש אמיתי (NOAA) לפי קואורדינטות המגרש ושעון ישראל
    measure.js             מדידה: הצמדה לפינה / אמצע / קצה, קו ישיר (אלכסוני) + פירוק לצירים, צירי אלמנט (ברירת מחדל – קיר בכל זווית נמדד לאורכו: אורך / רוחב / גובה) / בית / ITM, מעקב צירים, אורתו (F8), 📦 מידות אלמנט (Shift+לחיצה), תווית + E/N/H ליד הסמן, סרגל מדידה צף וטבלה בלשונית "מדידה"
    snap.js                מנוע ההצמדה (קצוות אמיתיים EdgesGeometry, חיפוש ברשת, חלקים צמודים) + צירי הבית מכיווני קירות קומת הקרקע
    inspect.js             מידות רכיב, ברזל, מקור ומרחקים לגבולות ולקירות
    search.js              חיפוש אלמנט לפי שם (B7, GW19…)
    rebar.js               ברזל לכל אלמנט + ביקורת ברזל לפי שלב
    fixes.js               הערות כתובות על אלמנטים (אפשרות בתוך כרטיס האלמנט)
    inside.js              מבט מבפנים: האלמנט לבדו והברזל מגיליונות הקונסטרוקטור
    shutterView.js         מבט לתוך ארגז התריס: כל התריס, המנוע בתוך הציר, חתך בגליל (js/geometry/shutterMech.js, js/ui/shutterCard.js)
    section.js             חתך אופקי ואנכי + מילוי חתך (אלמנט חתוך מלא, צבע לפי סוג: בטון / עמוד / קורה / בלוק / משקוף – display.json sectionCut) ו"✂ גובה קיר" בסרגל השלבים (20 ס"מ מעל הריצוף ← גובה מלא) · [אימות](docs/verification/section-fill.md)
                           מילוי חתך = משטח אמיתי במישור החתך (stencil: ספירת פאות קדמיות/אחוריות לכל סוג) – מלא גם מבט מהצד · 6 מצבים: 10 / 40 / 120 / משקוף / הנמכה / מלא (display.json sectionCut.wallCut.presets) · צבעים כמו אצל האדריכל (כחול בטון, אדום בלוק), קורות מעל החתך מקווקו, ◼ שחור – כל המילויים בשחור (תכנון ריהוט)
                           הנמכת תקרה (זמני): src/finishes (buildDropped) ← data/finishes/dropped-ceiling.json, גובה לשינוי במודל (state.dropCeiling) · בדיקת צנרת: python3 tools/finishes/check_dropped_ceiling.py → docs/verification/dropped-ceiling-pipes.md
    notes.js               הערות ורשימת תיקונים
    proposals.js           שכבת הצעות לשינוי: מצב תוכנית / הצעות, סטטוס לכל OC-n, כיבוי / נטרול הסימונים האדומים (registry.ocChanged)
    navigation.js          נקודות מבט, מבטים שמורים, הליכה בגובה עיניים (לחיצה על רכיבים עובדת גם בהליכה), מפה קטנה: תוכנית הבית לפי קומה (מסובבת לצירי הבית, אוטו / מרתף / קרקע / א' / גג, הגדלה) – לחיצה על חדר = הליכה משם; מצב מגרשים · ▣ מבט תוכנית (ישר מלמעלה, זווית 3° מגובה – בלי פרספקטיבה, צירי הבית לאורך המסך) · זווית ראייה בהליכה: אדם / רחב / רחב מאוד + גלגלת (display.json camera.walkFovs_deg)
  ui/ui.js                 סרגל עליון, פאנל (4 כפתורים ראשיים: שכבות / תצוגה / בקרה / נתונים ← תת-נושאים; שכבות: כפתור לכל תחום ורשימה מתחתיו, "שמור תצוגה", מוסתרות / הסר מהמודל), סרגל כלים (📝 = מצב עריכה), סרגל שלבים, כרטיס מידע
  editor/                  עורך הצנרת הדו-ממדי: view.js (צירי הבית ⇄ מסך), model.js (שכבות לכל קומה מהנתונים), draw.js, pick.js (הצמדה ובחירה), layers.js (הצג/הסתר/נעילה), ops.js (פעולות עריכה על התוואי), checks.js (בדיקות: התנגשות בעמוד/קורה, קיר לא בניצב, שיפוע, חיבורים), store.js (בסיס routes.json + עריכות במסד הארטיפקט, ביטול/חזרה, ייצוא), main.js
src/environment/           סביבה (שכונה): מחליף את משטחי השכנים/הרחוב של שלב 1
  index.js                 בנייה + חיבור לממשק (קבוצת "סביבה" בפאנל השכבות)
  lots.js                  13 מגרשים שכנים: פני קרקע סופיים, גבול, קווי בניין, תוויות
  streets.js               רחוב משולב (13.0 מ'), תעלה, איים, אבני גן; רחובות ללא גבהים מסומנים בכתום
  envelopes.js             מעטפות מקסימליות (תמל/1016) – נפח ניטרלי, מטיל צל
  sheet04.js               בתי השכנים, מבני חניה וכניסות ראשיות לפי גיליון 04 (סרוק)
  details.js               בינוי מפורט: בתים (חלונות, דלת, חיפוי עץ), חומות עם חיפוי אבן ושערים, חצרות, עצים, תאורה, אבני שפה
  controls.js              הצגה/הסתרה של השכנים, שקיפות מעטפות, מבט על השכונה
data/
  manifest.json            רשימת קובצי הנתונים
  site/                    נתוני מגרש וסביבה (נוצרים ע"י tools/, כל רשומה עם source); פני הקרקע הסופיים של המגרש לפי גבהי הפיתוח בגרמושקה – development-heights.json (tools/extract_dev_heights.py, אחריו derive_site.py); הרחוב בחזית – front-street.json (tools/extract_front_street.py; DWG + חזית החומה הקדמית, אימות docs/verification/front-street.md)
  architecture/windows.json  חלונות, אדנים, משקופי דלתות ותריסים (tools/apply_opening_sizes.py, tools/derive_windows.py; js/geometry/windows.js; docs/verification/windows.md)
  config/voice.json          שליטה בקול: שמות החדרים בדיבור (js/tools/voice.js, js/tools/voiceParse.js; docs/voice.md)
  electrical/shutters.json   חשמל לתריסים: מהמפסק עד המנוע (tools/electrical/propose_points.py; src/electrical/shutters.js; docs/electrical/05-shutters.md)
  hvac/hvac.json             מיזוג: יחידות, תעלות, צנרת, ניקוזים, מדחסים וחישוב (tools/hvac/propose_hvac.py; src/hvac; docs/hvac/01-proposal.md)
  hvac/calc.json             חישוב מיזוג לכל חלל, תעלות, סילונים ורעיונות (tools/hvac/calc_hvac.py; js/ui/hvacPlan.js, hvacCards.js, hvacScene.js; docs/hvac/02-calculation.md)
  hvac/bodies.json           גופי המזגנים, המדחסים, הג'טים והגרילים מ-3D Builds (tools/hvac/pack_units.py, מקור: tools/hvac/units-3d; docs/verification/hvac-bodies.md)
  electrical/circuits.json   קווי החשמל: צנרת, חציבות, העלייה ולוח קומה א', כל הלוחות (tools/electrical/propose_circuits.py אחרי propose_units.py ו-propose_points.py; src/electrical/circuits.js, הלוח החי: live.js, boards.js, js/ui/panelView.js, הארון בלשונית תצוגה: js/ui/cabinet.js; docs/electrical/06-circuits-and-panel.md)
  (שליטה: js/tools/control.js, js/ui/controlPanel.js – תריסים מהמתג, תאורה לכל חדר, דלתות, מאזים)
  (מניפת צבעים לקיר הטלוויזיה: js/ui/fan.js · js/geometry/fan.js · data/config/tv-fan.json · דוגמיות: tools/design/make_swatches.py)
  (כל התוכניות בחלונות צפים, ו"מה סגור": js/ui/hub.js · data/decisions.json · נעילת מה שנסגר: tools/decisions.py · docs/verification/plans-hub.md)
  (תוכנית חשמל במבט על: js/ui/electricPlan.js · מרכז בקרה, כמה חלונות יחד: js/ui/center.js · קיר שחסר בחילוץ: tools/apply_missing_walls.py · הנמכות תקרה: tools/finishes/build_dropped_ceiling.py, src/finishes/dropped.js)
  structure/               כלונסאות, קו מרתף, חפירה (tools/extract_structure.py); קורות/רצפות/קירות (tools/extract_framing.py); בריכה (tools/extract_pool.py); שלד הקומות (tools/extract_floor.py → floor-ground.json, floor-first.json, floor-roof.json); מדרגות ופילר (tools/extract_stairs.py → stairs.json); חומות היקפיות (tools/extract_perimeter.py → perimeter.json); פתחים (tools/extract_openings.py → ../architecture/openings.json + חיתוך קירות הבטון – להריץ אחרי extract_floor.py ו-extract_framing.py); בדיקה עצמית tools/overlay_check.py; בדיקת תקרות ומעקות מול התוכניות tools/plan_check.py → docs/verification/plan-check.json
  config/                  תגיות, שכבות, כלים, קבועי תצוגה, חוקי מעטפת שכנים
  environment/             lots.json, streets.json (נוצרים ע"י tools/environment/), config, קריאות ידניות, תצוגה, חומרים
  materials/               הגדרות חומרים
assets/                    טקסטורות PBR ו-HDRI (Poly Haven, CC0 – assets/CREDITS.json)
vendor/                    three.js 0.186.1, delaunator 5.1.0 (ללא שלב build)
tools/                     צינור חילוץ מקבצי המקור + אימות
tests/smoke.mjs            בדיקת דפדפן headless
tests/support.mjs          שום נקודת חשמל או קו לא באוויר: מרחק מהמשטח הקרוב
tests/editor.mjs           בדיקת דפדפן של עורך הצנרת (קומות, בחירה, שכבות, הצמדה)
tests/editor-checks.mjs    בדיקות העורך מול שלד אמיתי (עמוד, קורה, קיר, שיפוע, חיבורים, בזמן גרירה)
tests/editor-edit.mjs      בדיקת עריכה: יישור, גרירת מקטע ופינה, ביטול/חזרה, נקודות, מאפיינים, שיפוע, צינור חדש, שמירה
docs/                      אימות, שאלות פתוחות
sources/                   קבצי מקור (ב-git, חוץ מ-sources/permit – ראו sources/README.md)
```

**תגיות:** כל רכיב רשום ב-`registry` עם `floor` (מגרש/יחידת דיור/קרקע/קומה א'/גג), `system` (שלד, קירות, גמרים, אינסטלציה, מים, ביוב, ניקוז, חשמל, מיזוג, פיתוח, סביבה), `stage` (מצב קיים → חפירה → כלונסאות → קורות יסוד → רצפה → קירות → תקרה → גמרים → ריהוט) ו-`layer`. הנראות של כל רכיב נגזרת מהתגיות ומההגדרות. הגדרות התגיות: `data/config/tags.json`.

**קואורדינטות:** סצנה `x = E−E0`, `y = H−H0`, `z = −(N−N0)`. E0/N0 הם מרכז המגרש מעוגל, ו-H0 = ‏±0.00 = ‏280.50 (‏`data/site/origin.json`). צפון אמיתי = צפון רשת + 0.217°.

### סרגל שלבי הבנייה

הסרגל עובר על 24 צעדי בנייה (`data/config/tags.json` → `sequence`): מצב קיים ← כלונסאות חוץ ← חפירה ← כלונסאות מרתף ← קורות מרתף ← רצפת מרתף ← קירות מרתף ← מילוי חוזר ← צנרת ותעלות ← רצפת קרקע ← קירות קרקע ← תקרת קרקע ← קירות קומה א' ← תקרת גג ← מעקות ← קורות גג ← יסודות חומות ← חומות ← ביוב חוץ ← קורות חוץ ← רצפות חוץ ← פיתוח ← גמרים ← הכול. רכיב מוצג מהצעד שמכיל את {קומה, שלב} שלו (הגדרה עם קומה גוברת על הגדרה כללית) או מהצעד המפורש בתגית `step`. ‹ › ורשימה לקפיצה; `npm test` בודק ששום קיר / עמוד לא מופיע לפני מה שהוא עומד עליו. פירוט: [docs/audit-2026-11-07.md](docs/audit-2026-11-07.md).

כללי "על מה זה יושב" (הערות ק12–ק16, `tools/extract_floor.py`, `tools/extract_openings.py`):
- **קצה קורה בלי תמיכה (K-31 / K-41):** הקצה מוארך עד הפאה הרחוקה של הקורה הניצבת שלפניו, או של הקיר / העמוד שבקו הקורה, עד 1.2 מ'. ההארכה נעשית רק אם המוטות בגיליון הברזל מגיעים לשם.
- **עמוד שהרצפה מתחתיו הוצאה:** העמוד יוצק עם הקורות שנכנסות אליו, מתחתיתן. כך C10, שנמצא בשפת החצר האנגלית.
- **מתחת לרצפת הקרקע ולקורות K-21 שמחוץ למרתף:** בטון רזה 5 ס"מ ומעליו ארגזי פוליביד 25 ס"מ. המידות מ-`excavation.json`, והשכבה היא `underSlabFormers`.
- **חלון ודלת הממ"ד:**
  - הפתח בבטון הוא הרווח בין הקירות ב-K-21: ‏0.99 מ' בחלון (כולל כיס תריס ההדף 0.34) ו-0.80 מ' בדלת. משפחת Revit רחבה יותר.
  - משקופי הפלדה נוצקים עם הקירות, בשכבה `mamadFrames` בשלב "קירות קרקע".
  - **לפי תוכנית האדריכל (09.11.2026)** – `data/architecture/mamad.json` ← `tools/extract_mamad.py`, נבנה ב-`js/geometry/mamad.js`:
    - חלון: שתי כנפי פלדה 55 ס"מ שנגררות לגומחות (כוכים) בתוך הקירות משני צידי הפתח + כנף זכוכית פנימית. אדן / ראש ‎+1.10 / ‎+2.10 (חזית מערבית).
    - דלת: כנף הזזה על פני הקיר, מחוץ לממ"ד.
    - **לחיצה על החלון / הדלת (בכלי "מידע") פותחת וסוגרת.** שכבה `mamadLeaves`, שלב "גמרים".
    - שרוולים ביציקה (4" אוורור ×3, 8" סינון) עם אוגנים – שכבה `mamadSleeves`. אימות: [docs/verification/mamad.md](docs/verification/mamad.md).
- **קיר מקווקו ב-PDF של K-21 שחסר ב-DXF ומחבר קירות:** נוסף. כך GW22, הקיר הדרומי של הממ"ד.
- **שקעים וחריצים בקו הקיר:** נסגרים אם ב-PDF של K-21 הקיר מקווקו ורציף שם.
- **קיר שהונמך לתחתית קורה:** החלק שאין מעליו קורה ממשיך עד תחתית התקרה (ק17).
- **ראשי קירות המרתף בשפות פיר המדרגות, החצרות האנגליות והמדרגות למרתף:** הרצפה נוצקת עליהם (ק4, ק18).
- **בתוך המרתף והחצרות:** הקרקע נשארת בתחתית הבור, מתחת לכל רצפות המרתף, גם כשהרצפה הונמכה (ק18).

## הממשק

| כלי | מצב | הערות |
|---|---|---|
| מצבי עבודה: צפייה / עריכה / ריהוט / ריצוף / קופינג, סדנאות (ריצוף, נגרות, פרגולה, חיפויים) | צפייה, עריכה, **ריצוף** ✅ · אחרים: בקרוב | `data/config/tools.json` |
| **תוכניות ריצוף** (25.12.2026, במקום סדנת הריצוף): "תוכניות" ← "תוכניות ריצוף". כפתור לכל חלל, חומר, מידה, דוגמה, שכבות, חיתוכים, ניצול חומר, חיפוי קירות, בריכה ופסיפס, קופינג, חומרים וכמויות. כל 31 האזורים מרוצפים. במודל רק הדלקה וכיבוי | ✅ הצעה | `src/tiling/`, `js/ui/tilePlans.js` · [אימות](docs/verification/tiling.md) · פתוחים: #163, #178, #383 עד #386 |
| בורר קומות: הצגה, הסתרה, שקיפות, "רק קומה זו" | ✅ | בשלב 1 יש רכיבים רק ב"מגרש וסביבה" |
| "מגרש וסביבה" בלשונית קומות: שכנים / אדמת המגרש (בלי גינון) / גינון קדמי + אחורי / רחוב בחזית – מתג ושקיפות לכל אחד | ✅ | data/config/tags.json floors[site].parts; שקיפות ב-state.partOpacity (מתאפסת בפתיחה ובכפתור "איפוס שקיפות") |
| חיפוש אלמנט לפי שם (🔍 בסרגל העליון: B7, GW19, C9) – מסמן, מציג אם מוסתר וטס אליו | ✅ | `js/tools/search.js` |
| ביקורת ברזל לכל שלב (לשונית "ביקורת ברזל") + ברזל בכרטיס כל אלמנט | ✅ | מגיליונות הברזל K-12…K-43 (`data/structure/rebar.json`); הסימונים "נבדק" / הערה – במסד של המודל (או בדפדפן) |
| מתגי "רצפה" ו"תקרה" לכל קומה (לשונית "קומות") | ✅ | השכבות של כל תקרה – `data/config/tags.json` floors[].ceilingLayers. תקרת יחידת הדיור = רצפת הקרקע וקורות K-21. שבב "בלי תקרה" בסרגל העליון מחזיר את כולן |
| סרגל שלבי בנייה + "רק שלד" / "הכול" | ✅ | בשלב "מצב קיים" המגרש מוצג לפי מדידת 2025. מ"גמרים" ואילך מוצגים פני הקרקע המתוכננים |
| שכבות ותשתיות, הדלקה וכיבוי לפי סוג, צבע לכל מערכת | ✅ (מגרש, סביבה) · מערכות: בקרוב | `data/config/layers.json` |
| **ריצוף חוץ** (13.11.2026): 6 אזורים, 172.95 מ"ר – מרפסת, חניה, חצרות, מרווח מערבי, כניסה. פני הריצוף בשיפוע, ועוברים בדיוק בכל 26 נקודות הגובה שבהיתר. שכבות: בטון שיפועים (משתנה) → איטום צמנטי → דבק → אריח חוץ (בסדנת הריצוף, קבוצה "ריצוף חוץ"). כמויות: בטון שיפועים במ"ק, איטום במ"ר, גיליון "שכבות חוץ" בייצוא. **רשת פוגות משותפת** (catalog.json gridGroups): כל החוץ + מרפסות קומה א' באותה רשת – פוגות רציפות, שינוי באזור אחד חל על כולם, "פריסה מושלמת לכל הרשת"; ספי הדלתות החוצה שייכים לאזור החוץ | ✅ זמני | `tools/finishes/derive_exterior.py`, `data/finishes/tiling/exterior.json` · [אימות](docs/verification/exterior-paving.md) · פתוחים: #200–#204 (🔴 #201 / OC-16 חניה – לפי K-21, לשינוי) |
| **מכסי ריצוף לחדר המכונות של הבריכה** (13.11.2026): 2 מכסים 100×107 (מתוכנית האדריכל) – מסגרת נירוסטה, מגש מרוצף באותה רשת פוגות של הריצוף מסביב, ציר בצד הבריכה, פתיחה ל-95° עם 2 בוכנות (לחיצה במודל = פתיחה / סגירה); תקרת חדר המכונות עם הפתחים | ✅ זמני | `src/tiling/hatches.js`, `tools/finishes/derive_hatches.py`, `data/finishes/exterior/hatches*.json` · [אימות](docs/verification/pool-hatches.md) · פתוח: #216 |
| **אלמנטים שנוצקים יחד, "איך בונים את זה", הפיר והחניה** (23.12.2026): אלמנט אחד לכל יציקה (tools/derive_joints.py), הסבר ביצוע בכרטיס (data/config/how-built.json), בטון רזה ופוליביד בצהוב, הפיר PIL1 בגובה הרחוב 279.35, הרחוב בחניה 280.00 | ✅ | docs/verification/joints.md, docs/verification/shaft-parking.md |
| **ריצוף מדרגות החוץ ST3 + משטח הכניסה ליחידה** (13.11.2026): אריח על 13 מדרכים ו-14 רומים (הגמר לפי המקור, הבטון פנימה ב-1.7 ס"מ), משטח הכניסה ‎−2.62 בתחתית – סומסום → טיט → דבק → אריח, ברשת המשותפת | ✅ זמני | `tools/finishes/derive_exterior.py` (stairs), `js/geometry/stairs.js` (concreteProfile) · [אימות](docs/verification/exterior-paving.md) · פתוח: #215 |
| **פרונט מדרגות + ראש GS1 בחוץ** (14.11.2026): חיפוי פרונט בכל מדרגה בין אזורי ריצוף (פוגות בהמשך קווי הפוגה של המדרך), ראש GS1 מחוץ לקירות מרוצף | ✅ זמני | `tools/finishes/derive_exterior.py` (steps, risers), `src/finishes/index.js` · [אימות](docs/verification/exterior-paving.md) · פתוח: #217 |
| **שכבות ריצוף – פנים וחוץ** (14.11.2026): שתי קטגוריות נפרדות בפאנל השכבות – "ריצוף פנים" (סומסום, טיט, דבק, אריח) ו"ריצוף חוץ" (בטון שיפועים, איטום, דבק, אריח, מכסים, בריכה). צבעים מובחנים לכל שכבה, טבלת עוביים, וכפתור "הרחקת שכבות" (תצוגה בלבד: כל שכבה 12 ס"מ מעל הקודמת) | ✅ | [אימות](docs/verification/tiling-layers.md) · 14.11: קטגוריה "קרקע, מדרכה וכביש"; הגינות בקומת הקרקע; הודעה על שכבה דלוקה שלא נראית |
| טיח, איטום, שכבות רצפה (שלב 5א) | ✅ | טיח צמנטי באפור אחד על קירות, קורות, גליפים ותקרות; איטום חדרים רטובים; 4 שכבות רצפה; חיפויי חוץ (קטגוריה נפרדת, כבויה). לשונית "טיח וריצוף": מקרא, כמויות, מחירון, ייצוא xlsx. תיקונים 11.11: docs/finishes/plaster.md. **12.11: טיח במישור אחד** – מדרגות עד 8 ס"מ בין אלמנטים נבלעות בעובי הטיח, פינות נסגרות, AO לא "רואה" דרך הטיח ([בדיקה](docs/verification/plaster-flatten.md)). פתוחים: open-issues #151–#165, #172, #177 |
| תכנון חשמל + כתב כמויות נקודות | בתכנון | פרוגרמה ותוכנית עבודה: [docs/electrical/01-program.md](docs/electrical/01-program.md). חוץ, בריכה, פרגולה, חניה ובר: [docs/electrical/07-outdoor.md](docs/electrical/07-outdoor.md). ח7 (קווים, חציבות והלוח הראשי, הצעה 24.12.2026): [docs/electrical/06-circuits-and-panel.md](docs/electrical/06-circuits-and-panel.md). ח1 (הזנה ראשית, אושר 10.11.2026): [docs/electrical/02-supply.md](docs/electrical/02-supply.md) – `python3 tools/electrical/propose_supply.py && python3 tools/electrical/verify_supply.py`; לוח "חשמל" במודל – שלב אחר שלב. ח1ב (לוח לכל יחידת דיור, הצעה): [docs/electrical/03-unit-panels.md](docs/electrical/03-unit-panels.md) – `python3 tools/electrical/propose_units.py && python3 tools/electrical/verify_units.py`. ח4 (נקודות לכל חדר לפי האקסל, קרניז LED היקפי, צנרת רצפה / קיר / הנמכה / יציקה, הצעה): [docs/electrical/04-points.md](docs/electrical/04-points.md) – `python3 tools/electrical/propose_points.py && python3 tools/electrical/verify_points.py`; קוד: `src/electrical/points.js`. ממתין להחלטות E8–E18 |
| מידות: לחיצה על רכיב → מידות, מקור, מרחקים לגבולות (ולקירות כשיהיו) | ✅ | |
| מדידה חופשית: שתי נקודות → מרחק תלת-ממדי, מרחק אופקי, ΔH | ✅ | |
| חתך אופקי ואנכי, ניתן להזזה | ✅ | |
| ניווט: רשימת חדרים, נקודות מבט, הליכה בגובה עיניים, מפה קטנה | ✅ (חדרים: בקרוב) | הליכה על הרצפות, הפודסטים, המדרגות והקרקע של השלב המוצג (עלייה עד 45 ס"מ, ירידה הדרגתית, עצירה בקירות); מתחילים במרכז המסך; 3 מהירויות – איטי 0.7 / רגיל 1.4 / מהיר 3.0 מ'/ש' (מקשים 1/2/3, בטלפון כפתורים). בטלפון: ג'ויסטיק |
| שמש וצל: תאריך ושעה, מיקום שמש אמיתי | ✅ | זריחה ושקיעה, הנפשת יום |
| **סביבה:** 13 מגרשים שכנים (מספר מגרש, ±0.00, גבהי פינות), רחוב משולב 13.0 מ', כביש 910 בחתך 15.0, מעטפות 2 קומות לפי תמל/1016, בתים/חניות/כניסות לפי גיליון 04 | ✅ | פאנל שכבות → "סביבה": הצג שכנים, מעטפות / גיליון 04 / שניהם, שקיפות (הצל נשאר מלא), מבט על השכונה. רחובות בלי גבהים במקור – בכתום. [אימות](docs/verification/environment.md) |
| הערות → רשימת תיקונים + "העתק את כל ההערות" | ✅ | |
| ייצוא וייבוא הגדרות, ביטול וחזרה (Ctrl+Z / Ctrl+Y) | ✅ | |
| **שלב 2:** חפירה ליחידת הדיור (שלב "חפירה") + 49 כלונסאות (שלב "כלונסאות") | ✅ | שכבות "חפירה" ו"כלונסאות". לחיצה על כלונס: קוטר, L, ראש, תחתית, ITM, עומס מול המותר |
| **מסתור כביסה (OC-12) וגשר מעבר (OC-13) – בנויים במצב ההצעה** (14.11.2026): טיח חוץ על הפאות החופשיות; סנפירים בגובה החומה PW1 עם חיבור ניצב; על הגשר – ריצוף חוץ (בטון שיפועים → איטום → דבק → אריח חוץ) על הרשת המשותפת של ריצוף החוץ (פוגה ממשיכה, `followers` בסדנה); לא בכמויות | ✅ | `tools/finishes/derive_finishes.py` (proposalElements / proposalRooms), `data/finishes/config.json` → `proposalFinishes` · [אימות](docs/verification/oc12-oc13-finishes.md) · פתוחים: #219, #220 |
| **שכבת הצעות לשינוי** (הסימונים האדומים, OC-n): **מצב תוכנית** (ברירת מחדל – לפי התוכניות, בלי שום אדום) / **מצב הצעות** (השינויים הממתינים – באדום). מתג: התג בסרגל העליון, בקרה ← הערות, ושכבות ← שלד. רשימה (בקרה ← הערות): שם, הערה, סטטוס ממתין לאדריכל / אושר / נדחה, "מוצג" לכל שינוי; לחיצה על שם – קפיצה לשלב ולמקום. אושר = נכנס לתוכנית הבסיס, בלי אדום; נדחה = לא מוצג. הסטטוס נשמר במסד הארטיפקט (collection `proposals`). הקישור 🔗 שומר את המצב (`&prop=1`) | ✅ | `js/tools/proposals.js`, `data/changes/owner-changes.json` (proposalStatus, proposalVariant) · [אימות](docs/verification/proposals.md) |
| פאנל **כמויות**: כלונסאות לפי סוג, מטר קידוח, בטון, נפח חפירה, דיפון + העתקה | ✅ | מחושב מהגיאומטריה |
| **כתב כמויות שלד (Excel), סבב 1** (13.11.2026): עפר, כלונסאות, בטון לכל אלמנט (נוסחה n × A × (h − קיזוז)), טפסנות (שטח מגע → לוחות, עץ, תמיכות), ברזל לפי הפריסות (K-400, K-x2, K-x3), איטום וניקוז, בלוקים, משקופים וארגזי תריס, בריכה; פחת לכל חומר; מחירון עם מקורות; לפי שלב; סיכום לפי קבלן (איטום – קבלן נפרד, 13.11); **עלות קבלן לפני רווח + בדיקת הצעה והנחה** (`data/quantities/contractor-cost.json`); **הכנה לשיחה עם הקבלנים** – כמויות, טווח נמוך/צפוי/גבוה, שאלות ונורות אדומות (`data/quantities/negotiation.json`); בקרה מול המודל | ✅ | `python3 tools/boq/build_boq.py` → `docs/quantities/boq-skeleton.xlsx` · הנחות: `data/quantities/boq-params.json` · מחירים: `data/quantities/prices.json` · בקרה: `node tools/boq/export_model_quantities.mjs` · [אימות](docs/verification/boq-1.md) · פתוחים #182–#190 |
| נקודת מבט "חפירה וכלונסאות" | ✅ | עוברת אוטומטית לשלב כלונסאות |

### פיצ'רים נוספים שהוספתי

1. **מיקום חי:** בשורה התחתונה מוצגים X / Y / Z לפי צירי הבית לכל נקודה מתחת לעכבר (`js/core/houseFrame.js`).
2. **"מאיפה הנתון":** בכרטיס של כל רכיב מוצג קובץ המקור והשכבה. ערכים זמניים או חסרים מסומנים באזהרה צהובה.
3. **השוואת קרקע קיימת למתוכננת:** שכבה שקופה של מדידת 2025, נקודות גובה של 2023 ו-2025, וטבלת חפירה ומילוי בפינות (בקובץ האימות).
4. **מבטים שמורים** וקישור עמוק: "העתקת קישור" בתפריט ⋯ מעתיקה קישור שכולל את המצלמה, השלב, התאריך והשעה.
5. **צילום מסך PNG** בלחיצה.
6. **שמירה אוטומטית** של כל ההגדרות וההערות בדפדפן.
7. **הנפשת יום שמש**, וכפתורים קבועים ליום הארוך, ליום הקצר ולשוויון.
8. **מצב ביצועים:** AO וצללים ניתנים לכיבוי, וחשיפה מתכווננת. בטלפון AO כבוי כברירת מחדל.
9. **משקל המודל:** רכיבים קטנים באותו חומר מאוחדים לגוף אחד בכל רכיב (`js/core/compact.js`; קווים עבים לא מאוחדים). שכבות שכבויות בפתיחה (סביבה: רחוב, בתי שכנים, ריהוט רחוב, מעטפות, גיליון 04; נקודות מדידה) נבנות רק כשמדליקים אותן בפעם הראשונה (`registry.defer`). טקסטורות צבע/חספוס/AO ב-WebP.
9. **רשת ITM** (5 מ', תוויות כל 25 מ') וחץ צפון אמיתי.
10. **בדיקות אוטומטיות:** `npm test` בודק את הנתונים (מקור לכל רשומה, אין NaN, הגבול עובר דרך נקודות המדידה) ומריץ את האתר במחשב ובטלפון headless.

## צפייה אונליין

**טקסטורות ברשת חלשה:** כל התמונות נטענות דרך `js/core/texload.js`. עד שתמונה מגיעה מוצג הצבע הממוצע שלה (`textureAverage` ב-`data/materials/materials.json`), תמונה שנכשלה נטענת שוב לבד, ואם לא הגיעה מופיע כפתור לטעינה חוזרת. בדיקה: `tests/textures.mjs`.

**מספר מודל:** בשורה העליונה מוצג "מודל #N · תאריך" (‏`data/config/version.json`); לחיצה פותחת את רשימת העדכונים. לפני כל פרסום: `python3 tools/bump_version.py "<מה השתנה>"`.

המודל מתפרסם **רק כארטיפקט** ב-claude.ai: https://claude.ai/artifact/PAZSdXundfZmojjpG2vKnQ (אתר מרובה קבצים: `index.html` + `css/`, `js/`, `data/`, `assets/`, `vendor/`, `src/`). אין פרסום ל-GitHub Pages (ה-workflow הוסר).

שרת הארטיפקטים לא מגיש קובצי ‎.hdr, לכן מפרסמים לצד הקבצים את ה-HDRI בקידוד base64 (`assets/hdri/<name>.hdr.b64.txt`), ו-`js/core/viewer.js` טוען אותו אוטומטית כשה-‎.hdr לא נמצא. `python3 tools/build_artifact.py` מפיק את מפת הקבצים (`tools/cache/artifact/files.json`) ואת עותק ה-base64. מפרסמים רק את קובצי `vendor/` שהקוד מייבא בפועל.
