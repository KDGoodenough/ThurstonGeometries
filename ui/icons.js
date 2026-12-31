const paths = {
  vr:'<path d="M3 6.5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2l1 9a3 3 0 0 1-3 3h-2.7a3 3 0 0 1-2.3-1.1l-1.2-1.5a1 1 0 0 0-1.6 0L10 17.4a3 3 0 0 1-2.3 1.1H5a3 3 0 0 1-3-3Z"/><circle cx="7.5" cy="11" r="2"/><circle cx="16.5" cy="11" r="2"/>',
  move:'<path d="M12 2v20M2 12h20M9 5l3-3 3 3M5 9l-3 3 3 3m4 4 3 3 3-3m4-10 3 3-3 3"/>',
  look:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.25"/>',
  globe:'<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4.3" ry="9"/><path d="M3 12h18"/>',
  triangle:'<path d="M9.8 6.7 4.9 16m2.1 2h10M14 6.7 19 16"/><circle cx="12" cy="5" r="2.4"/><circle cx="4.3" cy="18.3" r="2.4"/><circle cx="19.7" cy="18.3" r="2.4"/>',
  wave:'<circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="12" cy="12" r="5.6"/><circle cx="12" cy="12" r="10" stroke-dasharray="2.4 3.88"/>',
  swap:'<path d="M3 8h17l-4-4M21 16H4l4 4"/>',
  play:'<path d="M6 4v16l13-8z" fill="currentColor"/>',
  pause:'<path d="M8 5v14m8-14v14" stroke-width="4"/>',
  repeat:'<rect x="3" y="3" width="7" height="7" rx="1.8"/><rect x="14" y="3" width="7" height="7" rx="1.8"/><rect x="3" y="14" width="7" height="7" rx="1.8"/><rect x="14" y="14" width="7" height="7" rx="1.8"/>',
  cube:'<path d="M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5m-9 5v10"/>',
  surface:'<path d="m2 16 6-10h14l-6 10zM5 11h14M15 6 9 16"/>',
  points:'<circle cx="6" cy="6" r="2"/><circle cx="6" cy="17.5" r="2"/><circle cx="17.5" cy="11.75" r="2"/><path d="M7.8 7l7.8 3.8M7.8 16.5l7.8-3.8"/>',
  sliders:'<path d="M4 7h3m4 0h9M4 17h9m4 0h3"/><circle cx="9" cy="7" r="2.3"/><circle cx="15" cy="17" r="2.3"/>',
  help:'<circle cx="12" cy="12" r="9"/><path d="M9.3 9a2.75 2.75 0 1 1 4.3 2.25c-1.1.67-1.6 1.15-1.6 2.25M12 16.8h.01"/>',
  expand:'<path d="M8.5 4H4v4.5M15.5 4H20v4.5M8.5 20H4v-4.5M15.5 20H20v-4.5"/>',
  collapse:'<path d="M4 8.5h4.5V4m7 0v4.5H20M4 15.5h4.5V20m7 0v-4.5H20"/>',
  explore:'<path d="M8.4 11V5a1.7 1.7 0 0 1 3.4 0v5m0-4.6V3.9a1.7 1.7 0 0 1 3.4 0V10m0-4a1.7 1.7 0 0 1 3.4 0v5m0-2a1.7 1.7 0 0 1 3.4 0v5a7.8 7.8 0 0 1-7.9 7.8h-1.6c-2.6 0-4.6-1.3-6.1-3.1L2 13a1.83 1.83 0 0 1 2.6-2.5l3.8 3.1V11Z" transform="translate(-.6 0)"/>',
  add:'<circle cx="12" cy="12" r="9"/><path d="M8 12h8m-4-4v8"/>',
  chevron:'<path d="m6 9 6 6 6-6"/>',
  undo:'<path d="m9 5-6 6 6 6M4 11h10a6.5 6.5 0 0 1 6.5 6.5V19"/>',
  redo:'<path d="m15 5 6 6-6 6m5-6H10a6.5 6.5 0 0 0-6.5 6.5V19"/>',
  reset:'<path d="M3.3 10a8.8 8.8 0 1 1 1.4 7M3.3 4v6h6"/>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>',
  trash:'<path d="M3 6h18M10 10v7m4-7v7M8 6V3h8v3M5.2 6l1 14a1 1 0 0 0 1 1h9.6a1 1 0 0 0 1-1L18.8 6"/>',
  focus:'<circle cx="12" cy="12" r="7"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/><circle cx="12" cy="12" r="1"/>',
  plus:'<path d="M5 12h14M12 5v14"/>',
  mouse:'<rect x="5.5" y="2.5" width="13" height="19" rx="6.5"/><path d="M12 7v3"/>',
  check:'<path d="m4 12 5 5L20 6"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  up:'<path d="m6 14 6-6 6 6"/>',
  down:'<path d="m6 10 6 6 6-6"/>',
  grid:'<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M9 3v18m6-18v18M3 9h18M3 15h18"/>',
  camera:'<path d="M8 5h8l2 3h2a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2z"/><circle cx="12" cy="13" r="3.3"/>',
};
export function icon(name) {
  return '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+paths[name]+'</svg>';
}
export function prepareIcons() {
  document.querySelectorAll('[data-icon]').forEach(n=>n.insertAdjacentHTML('afterbegin',icon(n.dataset.icon)));
}
