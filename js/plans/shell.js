// The frame of the live structural plans, used twice: as a page of its own (plans.html) and inside the 3D model (js/ui/plansView.js)
export const MODEL_LINK = 'https://claude.ai/artifact/PAZSdXundfZmojjpG2vKnQ';
export const shell = (inModel) => {
  const back = inModel ? '<button type="button" class="pl-back" data-model title="חזרה למודל">חזרה למודל</button>' : `<a class="pl-back" href="${MODEL_LINK}" target="_blank" rel="noopener" title="המודל התלת-ממדי">מודל 3D</a>`;
  return `  <header id="pl-top">
    ${back}
    <strong class="pl-title">תוכניות קונסטרוקציה</strong>
    <nav id="pl-sheets" aria-label="גיליון"></nav>
    <span class="pl-spacer"></span>
    <label class="pl-search" for="pl-q"><span class="sr">חיפוש</span>
      <input id="pl-q" type="search" placeholder="חיפוש: 12, B-39, C5, GW3…" autocomplete="off" enterkeyhint="search">
    </label>
    <select id="pl-bg" title="גיליון הרקע" aria-label="גיליון הרקע" hidden></select>
    <select id="pl-color" title="צביעת הכלונסאות" aria-label="צביעת הכלונסאות">
      <option value="dia">צבע לפי קוטר</option>
      <option value="head">צבע לפי מפלס ראש</option>
      <option value="load">צבע לפי עומס</option>
      <option value="length">צבע לפי אורך</option>
    </select>
    <span class="pl-tools">
      <button id="pl-measure" type="button" title="מדידת מרחק – שתי לחיצות על התוכנית (M)">מדידה</button>
      <button id="pl-fit" type="button" title="התאמה למסך (F)">התאמה</button>
      <button id="pl-layers-btn" type="button" aria-expanded="false" aria-controls="pl-layers">שכבות</button>
    </span>
  </header>
  <main id="pl-main">
    <svg id="pl-svg" role="img" aria-label="תוכנית K-400 אינטראקטיבית"></svg>
    <div id="pl-layers" class="pl-pop" hidden></div>
    <div id="pl-legend"></div>
    <div id="pl-north" title="צפון (רשת ITM)"><i></i><span>צ</span></div>
    <div id="pl-zoom"><button id="pl-zin" type="button" aria-label="הגדלה">+</button><button id="pl-zout" type="button" aria-label="הקטנה">−</button></div>
    <div id="pl-scale"></div>
    <div id="pl-tip" hidden></div>
    <div id="pl-measure-out" hidden></div>
    <div id="pl-loading">טוען את התוכנית…</div>
  </main>
  <aside id="pl-panel" aria-live="polite">
    <button id="pl-grip" type="button" aria-label="הגדלה / הקטנה של החלון"></button>
    <div id="pl-card"></div>
  </aside>
  <footer id="pl-status">לחיצה על כלונס, קורה או קיר פותחת את כל המידע עליו · גלגלת / צביטה = זום · גרירה = הזזה</footer>`;
};
