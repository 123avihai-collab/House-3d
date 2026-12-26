// Line icons of the frame (toolbar, panel, menu) – one style, drawn with the text colour. ic(name) -> <svg>.
const P = {
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  wide: '<path d="M9 5v14M4 9l-1.5 3L4 15M13 5h7v14h-7z"/>',
  more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
  undo: '<path d="M9 7L4 12l5 5M4 12h10a6 6 0 0 1 0 12" transform="translate(0 -2.5)"/>',
  redo: '<path d="M15 7l5 5-5 5M20 12H10a6 6 0 0 0 0 12" transform="translate(0 -2.5)"/>',
  select: '<path d="M6 4l13 7-5.5 1.8L11 19z"/>',
  measure: '<path d="M3 16L16 3l5 5L8 21zM7 12l2 2M10 9l2.5 2.5M13 6l2 2"/>',
  edit: '<path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3"/>',
  walk: '<circle cx="13" cy="4.5" r="1.8"/><path d="M12.5 8.5l-1 6 3.5 2.5 1 4M11.5 14.5L8 21M12.5 8.5L8.5 11v3M12.5 8.5l2.5 3 3 .8"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5zM3 12.5l9 5 9-5M3 16.5l9 5 9-5" transform="translate(0 -.8)"/>',
  top: '<path d="M12 2.5v7M8.8 6.6L12 9.8l3.2-3.2M4 12.5h16v8.5H4zM12 12.5v4M4 16.5h8M16 21v-4.5"/>',
  home: '<path d="M3.5 11.5L12 4l8.5 7.5M6 10v10h12V10M10 20v-6h4v6"/>',
  tools: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  review: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v3H9zM8.5 13l2.5 2.5 4.5-5"/>',
  control: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M9 10l3-3 3 3M9 14l3 3 3-3"/>',
  data: '<path d="M4 20h16M7 20v-7M12 20V5M17 20v-10"/>',
  plans: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>',
  window: '<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M4 8h16M4 12h16M12 12v8"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="M15.5 15.5L20 20"/>',
};
export function ic(name) {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${P[name] || ''}</svg>`;
  return t.content.firstChild;
}
