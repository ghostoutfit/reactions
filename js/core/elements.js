// ─── Element helpers ──────────────────────────────────────────────────────────
// What the sim asks of an element beyond its table entry (config/elements.js):
// the colours its shells and electrons are drawn in, its draw layer, the scene
// background behind everything, and the bond length between two elements.
//
// Vocabulary used throughout: an ATOM is one circle, a MOLECULE is a rigid
// BODY of atoms, a SPECIES is a recipe for one (H2, O2). Energy is "energy of
// motion" and "energy in fields", the same words the UI uses.

// ─── Elements ─────────────────────────────────────────────────────────────────
// The colour an element's shells and electrons are drawn in, which is its own
// colour unless it is too dark to see itself by.
// An element's own colour, for the current mode: `light` on a white scene.
function elemRgb(el) {
  const e = ELEMENTS[el] || ELEMENTS[DEFAULT_ELEMENT];
  return isLightMode() && e.light ? e.light : e.rgb;
}
function elemInk(el) {
  const e = ELEMENTS[el] || ELEMENTS[DEFAULT_ELEMENT];
  return isLightMode() ? elemRgb(el) : (e.ink || e.rgb);
}

// The shell BAND and the electron DOTS. Both fall through to `elemInk` for
// every element in the table today; they are kept as separate names because
// they are separate questions, and carbon spent a while answering them
// differently. An element dark enough to need that again sets `ink` for its
// band and `eInk` for its dots, and nothing else has to change.
function elemShellInk(el) {
  return elemInk(el);
}

function elemEInk(el) {
  const e = ELEMENTS[el] || ELEMENTS[DEFAULT_ELEMENT];
  return isLightMode() ? elemRgb(el) : (e.eInk || e.ink || e.rgb);
}
function elemLayer(el) { return (ELEMENTS[el] && ELEMENTS[el].layer) || 0; }

// A FILLED body, for an element whose colour is the thing you are meant to see
// rather than a tint on a glow. Every other atom here is drawn as light — a
// shell band and a nucleus over the background — and that works because every
// other colour is lighter than the background. Black is not: an atom with no
// surface has nowhere to be black, which is why carbon kept reading as a pale
// ring however dark its `rgb` was set.
//
// Solid to BODY_CORE of the radius, then faded out, so it reads as a sphere
// rather than a sticker cut from paper.
//
// `bodyAlpha` is the trade-off, and it is a slider because it is a real one.
// The body has to COVER what is behind it — that is the whole point — but what
// is behind a carbon is usually a BOND'S FIELD, which is the One Bond tab's
// entire reading. Measured at 0.92: the carbon's outer side reads lum 11.5
// against a background of 20.7, properly black, but the side lying over the
// bright part of the lobe comes back up to 26.4 — LIGHTER than the scene, which
// is the one thing a black atom must not be. 8% of a near-white lobe is enough
// to undo it. So the default is 1: opaque, black everywhere, and the lobe is
// drawn around the carbon rather than through it.
//
// DORMANT. No element sets `body: true` any more — carbon went yellow and a
// light colour draws itself — so this returns on its first line every time.
// Kept because it is the general answer for an element darker than the
// background, and the measurement above is the record of what it costs. Its dev
// slider went, since a control that moves nothing is worse than no control; it
// comes back with the first element that needs this again.
const BODY_CORE = 0.72;
let bodyAlpha = 1;
function drawAtomBody(c, x, y, el, vr) {
  const e = ELEMENTS[el];
  if (!e || !e.body) return;
  const g = c.createRadialGradient(x, y, 0, x, y, vr);
  g.addColorStop(0,          'rgba(' + e.rgb + ',' + bodyAlpha + ')');
  g.addColorStop(BODY_CORE,  'rgba(' + e.rgb + ',' + (bodyAlpha * 0.97) + ')');
  g.addColorStop(0.9,        'rgba(' + e.rgb + ',' + (bodyAlpha * 0.55) + ')');
  g.addColorStop(1,          'rgba(' + e.rgb + ',0)');
  c.fillStyle = g;
  c.beginPath(); c.arc(x, y, vr, 0, Math.PI * 2); c.fill();
}
// Atoms in the order they should be PAINTED: higher layers last, so they land
// on top. A stable sort, so atoms on one layer keep the order they were given.
function byLayer(atoms) {
  return atoms.map((p, i) => [p, i])
              .sort((a, b) => elemLayer(a[0].el) - elemLayer(b[0].el) || a[1] - b[1])
              .map(a => a[0]);
}
function elemOf(p) { return ELEMENTS[p.el] || ELEMENTS[DEFAULT_ELEMENT]; }
const rgba = (rgb, a) => `rgba(${rgb},${a})`;

// ── How dark the scene is ───────────────────────────────────────────────────
// The themes each carry a near-black `bg`, and the canvases used to clear to a
// hardcoded copy of theme A's. Black carbon broke that: black on a background
// two values off black is not a colour, it is a hole, so the scene was lifted a
// measured 34 above the theme's base to give it something to sit on.
//
// CARBON IS YELLOW NOW, so nothing in the scene needs the floor raised and the
// lift is back to 0 — the dark background the themes actually specify. The
// mechanism stays, on its dev slider, because it is the only way to answer "is
// this element dark enough to disappear?" without rebuilding. The lift is
// weighted toward blue the way the base colours are, so raising it does not
// wash the tint out to grey. Dev slider `Scene lift`.
let bgLift = 0;
let themeBg = '#05040f';
function sceneBgRgb() {
  const [r, g, b] = _rgbOf(themeBg).split(',').map(Number);
  return [Math.min(255, r + Math.round(bgLift * 0.45)),
          Math.min(255, g + Math.round(bgLift * 0.40)),
          Math.min(255, b + bgLift)];
}
// LIGHT MODE paints every tab's scene white, here in the one place all three
// renderers ask. See js/ui/themes.js.
const LIGHT_BG = '#ffffff';
// Energy of motion and energy in fields in light mode: the dark theme's red and
// purple, darkened to read on white. The CSS key uses the same two (--lm-motion,
// --lm-fields in app.css).
const LIGHT_MOTION_COLOR = '#b4142c';
const LIGHT_FIELDS_COLOR = '#6a1fa0';
function isLightMode() { return document.body.classList.contains('light-mode'); }
// Text and lines drawn ON the scene: white on the dark one, near-black on the
// light one, and a little heavier there, because dark on white needs more
// weight to read as strongly as light on black.
function ink(a) {
  return isLightMode() ? 'rgba(20,22,40,' + Math.min(1, a * 1.15 + 0.1).toFixed(2) + ')'
                       : 'rgba(255,255,255,' + a + ')';
}
function sceneBg() { return isLightMode() ? LIGHT_BG : 'rgb(' + sceneBgRgb().join(',') + ')'; }

// The bar chart's panel. It was a fixed rgba(4,3,20,0.88), which over the old
// (5,4,15) scene composited to (4,3,19) — all but the same colour, which is why
// it read as a strip of the background with a glowing edge rather than a slab.
// Lifting the scene without lifting this turned it into a dark rectangle beside
// a lighter scene. It now follows the scene by the ratios it used to sit at,
// so it stays a hair darker and a hair bluer than whatever the scene is.
function panelBg(alpha = 0.88) {
  const [r, g, b] = sceneBgRgb();
  return 'rgba(' + Math.round(r * 0.8) + ',' + Math.round(g * 0.75) + ',' +
                   Math.min(255, Math.round(b * 1.33)) + ',' + alpha + ')';
}
function applySceneBg() {
  document.body.style.background = sceneBg();
  document.documentElement.style.setProperty('--bg', sceneBg());
}

function bondLen(elA, elB) {
  return (ELEMENTS[elA].rScale + ELEMENTS[elB].rScale) * ATOM_RADIUS * BOND_OVERLAP;
}
