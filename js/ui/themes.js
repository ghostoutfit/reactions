// ─── Theme: one dark palette, and a light mode ───────────────────────────────
// LIGHT MODE IS FOR ACCESSIBILITY: higher contrast and calmer colour than the
// neon dark theme. It is a class on <body>, `light-mode`, which the CSS and the
// canvas renderers read (each checks `document.body.classList`).
//
// There used to be three dark palettes (Synthwave, Industrial, Neon Blue) and
// a background-colour picker for light mode, which was a screenshot tool.
// Both went: one dark theme, one light one, and a toggle between them.
const THEME = {
  accent1:'#ff2d78', accent1dim:'rgba(255,45,120,0.25)', accent1glow:'rgba(255,45,120,0.55)',
  accent2:'#1a6eff', accent2dim:'rgba(26,110,255,0.18)',  accent2glow:'rgba(26,110,255,0.45)',
  uibg:'rgba(8,6,24,0.38)', uiborder:'rgba(255,255,255,0.07)',
  textdim:'rgba(220,215,255,0.55)', textbright:'rgba(240,235,255,0.92)',
  bg:'#05040f',
};

function applyTheme() {
  const t = THEME;
  const r = document.documentElement.style;
  r.setProperty('--accent1',      t.accent1);
  r.setProperty('--accent1-dim',  t.accent1dim);
  r.setProperty('--accent1-glow', t.accent1glow);
  r.setProperty('--accent2',      t.accent2);
  r.setProperty('--accent2-dim',  t.accent2dim);
  r.setProperty('--accent2-glow', t.accent2glow);
  r.setProperty('--ui-bg',        t.uibg);
  r.setProperty('--ui-border',    t.uiborder);
  r.setProperty('--text-dim',     t.textdim);
  r.setProperty('--text-bright',  t.textbright);
  themeBg = t.bg;
  applySceneBg();
}

function setLightMode(on) {
  document.body.classList.toggle('light-mode', on);
  applySceneBg();
  const b = document.getElementById('themeLight');
  b.title = on ? 'Dark mode' : 'Light mode';
  b.setAttribute('aria-pressed', String(on));
}
document.getElementById('themeLight').addEventListener('click', () =>
  setLightMode(!document.body.classList.contains('light-mode')));

applyTheme();
setLightMode(false);
