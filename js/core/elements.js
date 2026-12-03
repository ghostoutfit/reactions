// REACTIONS — a molecular collision sandbox. One file, no build step.
//
// The sections below, in the order they appear. Each only uses what is above it,
// apart from the controls and Init at the foot, which wire up everything.
//
//   Constants, Elements     atom radius, bond length, the periodic data we use
//   Canvas, Quality tiers   the two canvases, the draw-cost benchmark, frame cap
//   Colormaps, Field        energy in fields: the glowing lobe inside each bond
//   Atom renderer           drawAtom: a circle traced by a travelling arrow
//   Molecule outline        the union silhouette, for Outline view
//   Species, World          what can be spawned, and the wrap-around box
//   Temperature             the Low/High dial and its exponential ramp
//   Spawn speed spread      the truncated bell that speeds start from
//   Physics                 stepWorld + collidePair: rigid-body impulse with spin
//   Speed band              settlePairSpeeds: deliberately not pure
//   Formula readout         ['H','H'] -> 'H₂', and the species counters
//   Icons                   the toolbar canvases
//   Renderer, Main loop     drawWorld and worldLoop
//   Energy trace            the scrolling energy-of-motion graph
//   Controls, Dev panel     event wiring; type "dev" for the experiment knobs
//   Themes                  the four colour schemes
//   Console diagnostics     runPerfTest / speedHistogram / energySplit
//   Init                    start-up order, then the bug-report button
//
// Vocabulary: an ATOM is one circle, a MOLECULE is a rigid BODY of atoms, a
// SPECIES is a recipe for one (H2, O2). Energy is "energy of motion" and
// "energy in fields" throughout — the same words the UI uses.

// ─── Constants ────────────────────────────────────────────────────────────────
// ATOM_RADIUS is the drawn radius of one hydrogen atom. Nearly all the scene
// geometry — bond lengths, outlines, icon scaling — is expressed as a multiple
// of it, so bumping it here scales the whole scene.
const ATOM_RADIUS = 30;

// ─── Elements ─────────────────────────────────────────────────────────────────
// rScale ≈ van der Waals radius relative to hydrogen (H 1.20 Å, O 1.52 Å).
// No charge here: the field view draws bonds, not charges, so a partial charge
// per atom would be a number nothing reads. The charge-attraction work will
// want electronegativity (H 2.20, O 3.44) rather than a hand-set q.
const ELEMENTS = {
  H:  { label: 'H',  rgb: '185,192,205', rScale: 1.00 },   // grey
  O:  { label: 'O',  rgb: '232,56,47',   rScale: 1.27 },   // red
  He: { label: 'He', rgb: '127,219,232', rScale: 1.17 },   // pale cyan — noble
  // CARBON IS YELLOW, and yellow can draw itself.
  //
  // It was CPK black, and black needed a pile of machinery no other element
  // here wants: a filled body to have somewhere to be black at all, a separate
  // `ink` so its shell and electrons were not black-on-black, and then that ink
  // split three ways. A light colour needs none of it. Carbon is now an
  // ordinary element in this table — one colour, used for everything — and the
  // three ink functions below all fall through to it.
  //
  // `layer` stays. Carbon is the centre of everything it is in, so it is always
  // the one with neighbours overlapping it, and the layer sort is what keeps a
  // C–O reading as a carbon in front of an oxygen rather than a blend of the
  // two. That was never about the colour being dark.
  //
  // `body` is gone, and with it `drawAtomBody` has no element to draw. The
  // function stays, dormant, because it is the general answer for any element
  // darker than the background and the next one may want it; its dev slider
  // does not, because a control that moves nothing is worse than no control.
  C:  { label: 'C',  rgb: '255,238,0', rScale: 1.42, layer: 1 },   // #ffee00
  // NITROGEN IS LIGHT BLUE, and it is the centre of an ammonia the way carbon
  // is the centre of a methane, so it takes the same `layer`: three hydrogens
  // overlap it and the sort is what keeps it reading as a nitrogen in front of
  // them rather than a blend. Deliberately bluer and paler than helium's cyan,
  // which is the only other cool colour in the table.
  N:  { label: 'N',  rgb: '125,180,255', rScale: 1.29, layer: 1 },   // 1.55 A vdW
};
// The colour an element's shells and electrons are drawn in, which is its own
// colour unless it is too dark to see itself by.
function elemInk(el) {
  const e = ELEMENTS[el] || ELEMENTS[DEFAULT_ELEMENT];
  return e.ink || e.rgb;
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
  return e.eInk || e.ink || e.rgb;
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
const DEFAULT_ELEMENT = 'H';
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
function sceneBg() { return 'rgb(' + sceneBgRgb().join(',') + ')'; }

// The bar chart's panel. It was a fixed rgba(4,3,20,0.88), which over the old
// (5,4,15) scene composited to (4,3,19) — all but the same colour, which is why
// it read as a strip of the background with a glowing edge rather than a slab.
// Lifting the scene without lifting this turned it into a dark rectangle beside
// a lighter scene. It now follows the scene by the ratios it used to sit at,
// so it stays a hair darker and a hair bluer than whatever the scene is.
function panelBg() {
  const [r, g, b] = sceneBgRgb();
  return 'rgba(' + Math.round(r * 0.8) + ',' + Math.round(g * 0.75) + ',' +
                   Math.min(255, Math.round(b * 1.33)) + ',0.88)';
}
function applySceneBg() {
  document.body.style.background = sceneBg();
  document.documentElement.style.setProperty('--bg', sceneBg());
}

// Centre-to-centre bond length, as a fraction of the two atoms' radii summed:
// < 1 so bonded atoms visibly overlap the way a space-filling model does.
const BOND_OVERLAP = 0.72;
function bondLen(elA, elB) {
  return (ELEMENTS[elA].rScale + ELEMENTS[elB].rScale) * ATOM_RADIUS * BOND_OVERLAP;
}
