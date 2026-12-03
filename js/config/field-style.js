// ─── Energy in fields: how the glow looks, tab by tab ─────────────────────────
// The glowing lobe between bonded atoms is the sim's picture of energy stored
// in fields. Each tab draws it with its own settings, collected here side by
// side so they can be compared, or changed together:
//
//   Shared       the colour stages (blue-white at rest -> purple -> pink)
//   Reactions    the world's bonds, collision flares, vibration glow
//   One Bond     the single big bond, and the squeeze glow
//   Sandbox      the glow between atoms with unpaired electrons
//
// Most of these have a slider in the dev panel (type "dev"); dial them in
// there, then copy the value back here. The drawing code is render/fields.js.

// ── Shared: the colour stages ─────────────────────────────────────────────────

const FIELD_STAGES = {
  // What the key describes. Stage 0 is the original blue-white, unchanged, so
  // an untouched world looks exactly as it did.
  energy: [
    // cold — the bond at rest
    [ { t: 0.0,  r: 0,   g: 0,   b: 0,   a: 0   },
      { t: 0.12, r: 10,  g: 35,  b: 170, a: 140 },
      { t: 0.40, r: 25,  g: 85,  b: 235, a: 210 },
      { t: 0.70, r: 70,  g: 165, b: 255, a: 245 },
      { t: 1.0,  r: 210, g: 238, b: 255, a: 255 } ],
    // working — purple. The core is a real purple, not a white with a purple
    // cast: the colour IS the signal now, so letting every stage blow out to
    // near-white at the core would throw away most of the range.
    [ { t: 0.0,  r: 20,  g: 0,   b: 54,  a: 0   },
      { t: 0.12, r: 62,  g: 16,  b: 148, a: 140 },
      { t: 0.40, r: 112, g: 36,  b: 214, a: 210 },
      { t: 0.70, r: 158, g: 70,  b: 240, a: 245 },
      { t: 1.0,  r: 196, g: 122, b: 255, a: 255 } ],
    // hot — pink, a bond near its capacity
    [ { t: 0.0,  r: 50,  g: 0,   b: 42,  a: 0   },
      { t: 0.12, r: 146, g: 10,  b: 112, a: 140 },
      { t: 0.40, r: 220, g: 28,  b: 166, a: 210 },
      { t: 0.70, r: 248, g: 58,  b: 192, a: 245 },
      { t: 1.0,  r: 255, g: 92,  b: 208, a: 255 } ],
  ],
  // The original, with no colour response to energy at all.
  blue: [
    [ { t: 0.0,  r: 0,   g: 0,   b: 0,   a: 0   },
      { t: 0.12, r: 10,  g: 35,  b: 170, a: 140 },
      { t: 0.4,  r: 25,  g: 85,  b: 235, a: 210 },
      { t: 0.7,  r: 70,  g: 165, b: 255, a: 245 },
      { t: 1.0,  r: 210, g: 238, b: 255, a: 255 } ],
  ],
};

// Where each stage sits on the load axis, and how sharply one gives way to the
// next. `FIELD_STAGE_GAMMA` above 1 holds the cold stage longer, so a bond has
// to be properly worked on before it stops looking like an ordinary bond —
// the "slight separation" between white and purple rather than a smooth wash
// from one into the other across the whole range.
let FIELD_STAGE_GAMMA = 1.6;

let fieldRamp = 'energy';

// One Bond's own colour stages — now the SAME three the Reactions world uses.
//
// The rest stage used to be grey, on the argument that the bottom of this
// tab's scale is a bond with nothing stored and should look like a bond rather
// than an event: a visible glow with no colour in it, so that hue carried the
// reading instead of decorating it. The argument is fine and the result was
// not. Grey at a given alpha reads as *dimmer* than a saturated blue at the
// same alpha, and a resting bond here sat beside a Reactions world full of
// bright blue ones — the same bond, the same energy, two brightnesses.
//
// Rest is blue-white now, exactly as it is in the world, so the three tabs
// make one claim about one quantity. The reading survives: a resting bond is
// still the coldest thing on the scale and stretching still carries it blue →
// purple → pink. Only the bottom of the ramp moved, and only to where the
// other tab already had it.
const BOND_FIELD_STAGES = [
  // nothing stored — the Reactions ramp's cold blue-white, kept in step
  [ { t: 0.0,  r: 0,   g: 0,   b: 0,   a: 0   },
    { t: 0.12, r: 10,  g: 35,  b: 170, a: 140 },
    { t: 0.40, r: 25,  g: 85,  b: 235, a: 210 },
    { t: 0.70, r: 70,  g: 165, b: 255, a: 245 },
    { t: 1.0,  r: 210, g: 238, b: 255, a: 255 } ],
  // working — purple
  [ { t: 0.0,  r: 20,  g: 0,   b: 54,  a: 0   },
    { t: 0.12, r: 62,  g: 16,  b: 148, a: 140 },
    { t: 0.40, r: 112, g: 36,  b: 214, a: 210 },
    { t: 0.70, r: 158, g: 70,  b: 240, a: 245 },
    { t: 1.0,  r: 196, g: 122, b: 255, a: 255 } ],
  // nearly broken — pink
  [ { t: 0.0,  r: 50,  g: 0,   b: 42,  a: 0   },
    { t: 0.12, r: 146, g: 10,  b: 112, a: 140 },
    { t: 0.40, r: 220, g: 28,  b: 166, a: 210 },
    { t: 0.70, r: 248, g: 58,  b: 192, a: 245 },
    { t: 1.0,  r: 255, g: 92,  b: 208, a: 255 } ],
];

// ── Reactions: the world's bonds ──────────────────────────────────────────────

let FIELD_WIDTH = 0.30;     // lobe half-width as a fraction of the bond length

// Lower is brighter: the accumulated value that maps to the top of the colormap.
// A bond at rest peaks at its own energy over the strongest bond — 0.88 for H-H,
// 1.00 for O=O — so 0.9 sits the resting bonds right at the top of the ramp
// without clipping (H2 saturates 0 pixels, O2 a bare 9 at its very core). A
// collision then drives the peak to 2.7-4.0, and because that is past the top of
// the ramp the flare reads as a white core SPREADING through the lobe rather
// than as the lobe simply getting brighter.
let FIELD_GAIN = 0.9;

// A collision flare: the struck bond brightens and squeezes for a moment, then
// relaxes. Driven by the collision impulse, so a hard hit flares harder. This is
// the only thing that moves until molecules can actually vibrate.
let FLARE_GAIN      = 3.0;   // extra brightness at flare = 1

const FLARE_SQUEEZE = 0.25;  // how much the lobe narrows at flare = 1

// How brightly held vibration reads, as a fraction of a full flare, when a bond
// is at the very edge of breaking. Below a flare on purpose — a collision
// should still be the brightest thing that happens to a bond.
let VIB_GLOW = 0.7;

const FLARE_TAU     = 0.30;  // seconds to decay

// ── One Bond: the single bond ─────────────────────────────────────────────────

// The main tab's numbers are set for a dozen small lobes glimpsed at once while
// molecules fly past. This tab has one lobe filling the screen, held still and
// read. Those are different jobs and they want different numbers, so none of
// these are shared.
let BOND_FIELD_WIDTH = 0.22;   // own copy of FIELD_WIDTH

let BOND_FIELD_GAIN  = 0.90;   // own copy of FIELD_GAIN

// A different taper of opacity, and the reason this is separate at all.
//
// The shared ramp climbs to alpha 140 within the first 12% of its range,
// because on the main tab a lobe has to register in a glance. Here that fast
// rise is what made the lobe read as a slab: it is culled flat at each nucleus
// (`along < 0 || along > L`), and with alpha already past half by the time the
// value is low, the cut has nothing to hide behind and shows as a straight
// vertical edge.
//
// The first fix REPLACED the stage alphas with a power curve, alpha = t^1.8.
// It dissolved the edge and it cost this tab its rest energy: the curve pulls
// EVERYTHING down, not just the bottom, so a bond at its natural length drew
// at alpha 55 where the same bond in the Reactions world draws at 220. One
// Bond's resting lobe was a grey smudge beside a world full of bright ones,
// and the Sandbox inherited it.
//
// So the curve now MULTIPLIES the stage alphas instead of replacing them, and
// only bites below the knee:
//
//     alpha(t) = stageAlpha(t) x min(1, (t / KNEE) ^ POW)
//
// Above the knee it is 1 and the ramp is the Reactions ramp exactly. Below it
// the lobe goes genuinely transparent before the cull reaches it, which is all
// the edge ever needed. Measured on a resting H–H, alpha at the peak / half /
// quarter of the lobe: Reactions 254 / 220 / 170, One Bond 250 / 213 / 54 —
// matched where the field is and still fading to nothing where it is not.
const BOND_ALPHA_KNEE = 0.42;

let BOND_ALPHA_POW = 1.6;

// The lobe is drawn bigger and brighter than a faithful reading would make it
// at that opening separation. `BOND_FIELD_BOOST` multiplies its magnitude and
// `BOND_FIELD_SQUEEZE` its width.
//
// The cost is real and worth stating: brightness IS the energy reading here, so
// boosting it means the top of the colour ramp is reached before the atoms are
// fully apart. The kJ/mol readout still separates those cases exactly; it is
// only the colour that runs out.
let BOND_FIELD_BOOST   = 1.30;

// SQUEEZED, THE GLOW HAS TO SHOUT. The lobe's width is a fraction of the bond's
// length, so squeezing a bond SHRANK its glow — the most energy-dense state on
// the tab drew as the smallest, dimmest thing on it. Under compression both are
// boosted, ramping from 0 at the natural length to full at BOND_MIN_MULT:
// the lobe's brightness x (1 + bondSquishGlow / 3) and width x (1 +
// bondSquishSize), and on top of it a steady white-hot core and halo
// (drawBondSquishCore), added light, as strong as bondSquishGlow says. The
// heatmap alone tops out at its pinkest and just goes flat; the core is what
// reads as energy with nowhere to go.
let bondSquishGlow = 3.0;

let bondSquishSize = 1.5;

const BOND_FIELD_SQUEEZE = 0.85;

// The lobe never starts from nothing. At the natural separation the stored
// energy is zero, and drawing that literally left a blank gap between the two
// atoms — which says "there is no bond here", the opposite of what a bond at
// rest is. The floor is the bond simply EXISTING; `work` is then what gets
// added on top of it by stretching or squeezing. It sits at the bottom of the
// colour ramp, so a bond at rest is the plain blue glow.
// 0.70, not 0.35. The floor is what a bond at its natural length looks like,
// and at 0.35 that was a dim smudge. At 0.70 the centre reads (168,168,179) —
// brightness 515, saturation 11 — a clearly visible glow with no colour in it,
// about as present as a 2x stretch used to be. The range above it is then
// carried by HUE rather than brightness, which is the right division of labour:
// saturation climbs 11 -> 126 -> 146 from 1x to 2x to 3x while brightness
// barely moves.
let BOND_FIELD_FLOOR = 0.855;   // = 1/(BOND_FIELD_GAIN x BOND_FIELD_BOOST); see bondShownGamma

// How hard a deep bond outshines a shallow one on the One Bond tab.
//
// The old list spanned 436 to 495 — a factor of 1.14, near enough uniform that
// brightness could be strictly proportional to the well depth and every bond
// still read. The carbon bonds span 358 to 745, a factor of 2.08, and at
// gamma 1 that puts a C–O at rest at rgb(33,30,40) against a background of
// rgb(5,4,15): measured, and all but invisible. Selecting a bond and seeing
// nothing is not a reading, it is a blank screen.
//
// So the depth term is compressed. The ORDER is untouched — a deeper well is
// always brighter — and the strongest bond in the list still lands exactly at
// the top of the ramp, so nothing clips. What changes is how far the bottom of
// the range falls. Dev slider `Depth contrast`; 1 restores strict proportion.
// Solved rather than dialled. Two conditions pin both numbers exactly:
//
//   the weakest bond at rest draws at the brightness REACTIONS gives it,
//     which is D / BOND_ENERGY_MAX with no flare — 358/495 = 0.723
//   the strongest bond at rest lands exactly on 1.0, the top of the ramp,
//     so nothing clips and the full range is used
//
// Those give BOND_FIELD_FLOOR = 1/(GAIN x BOOST) = 0.855 and this gamma. The
// weakest was drawing at 0.506 before, against Reactions' 0.723 for the same
// bond: selecting C-O gave a noticeably fainter lobe than meeting one in the
// world, which is the wrong way round for the tab whose whole job is to show
// you a bond up close.
//
// IT IS SOLVED, NOT DIALLED, so it has to be re-solved whenever the ceiling
// moves. The N≡N took BOND_SHOWN_MAX from 799 to 941, and the two conditions
// are unchanged: the weakest bond at rest draws at Reactions' own brightness
// (358/495 = 0.723) and the strongest lands exactly on 1.0. That gives
// gamma = ln(358/495) / ln(358/941) = 0.335, where the 799 ceiling gave 0.404.
// After: 358 -> 0.723, 391 -> 0.745, 436 -> 0.773, 463 -> 0.788, 495 -> 0.806,
// 799 -> 0.947, 941 -> 1.000. Still monotone, so a deeper well is still
// brighter, and every bond that was already here is a little dimmer than it was
// — the same cost the C=O's arrival charged, for the same reason.
let bondShownGamma = 0.335;

// ── Sandbox: between atoms with unpaired electrons ────────────────────────────

// THE SANDBOX'S FREE-PAIR LOBE, as a share of the gap it spans. A bond's 0.22
// is right for a bond, because bonds are all about one bond long; a free pair
// can be the width of the tab apart and paints a blob to match.
//
// 0.125 is the width asked for and it is a real trade, not a tuning preference:
//
//   WIDE is right for ONE pair. Two loose atoms get the big generous glow One
//   Bond shows at the end of its drag, which is the same claim about the same
//   energy and should look the same.
//   NARROW is the only way MANY pairs stay legible. Fifteen wide lobes sum and
//   clamp into one saturated sheet filling the hull of the atoms — every pair
//   is in there and not one can be told apart. At 0.03 each pair is a ribbon
//   and fifteen read as fifteen.
//
// There is no setting that does both: it is geometry, not a bug. `devFreeWidth`
// is in ACTIVE to move between the two readings.
//
// It lives up here, away from the Sandbox code that uses it, because the dev
// panel builds itself before that section runs and reading a `let` early is a
// ReferenceError, not an undefined. See `sbFreeFieldSegs`.
let sbFreeWidth = 0.125;

// Field pixels per canvas pixel for this pass, DERIVED FROM THE WIDTH rather
// than fixed, because the two pull in opposite directions and the slider has
// to stay usable across its whole range:
//
//   A NARROW ribbon needs pixels. At 0.085 a 10 px sigma fell under one buffer
//   pixel across and the ribbons drew dashed.
//   A WIDE lobe needs none — there is no detail in it anywhere — and cannot
//   afford them: it covers far more of the buffer, and the cost of this pass
//   is already the only one here that grows as the SQUARE of the scene.
//   Measured at 171 pairs, 0.03 wide cost 22 ms a frame and 0.125 wide cost
//   65 ms, at one fixed resolution.
//
// Holding `scale x width` constant keeps a lobe about the same number of
// buffer pixels across whatever the width is. That does not make the cost
// flat — a narrow ribbon still has a bounding box to walk, and measured at
// 171 pairs the range runs 26 / 13.6 / 8.3 / 5.9 ms at widths 0.03 / 0.07 /
// 0.125 / 0.22 — but it stops the wide end running away: 0.125 was 65 ms at
// the fixed resolution and is 8.3 here. The constant is the pair those two
// numbers were first fitted to, 0.28 x 0.03.
const SB_FREE_DETAIL = 0.0084;

// ── Energy colours: purple for fields, pink for motion ─────────────────────
// The bar chart's two bars.
const FIELDS_COLOR = '#c46cff', FIELDS_GLOW = 'rgba(196,108,255,0.9)';
const MOTION_COLOR = '#ff2060', MOTION_GLOW = 'rgba(255,20,80,0.9)';
// The line graph's two lines. Not quite the bars' pink: the graph's is a touch
// lighter so it holds up as a thin line. Screenshot mode swaps both for dark
// ink; see drawGraphFrame.
const GRAPH_MOTION_COLOR = '#ff3a6e', GRAPH_MOTION_GLOW = 'rgba(255,45,100,0.9)';
const GRAPH_FIELDS_COLOR = '#c46cff';
// Energy in fields is dotted on the line graph (zero-length dashes with round
// caps draw as dots), so it reads as a different kind of line from motion's.
const FIELDS_LINE_DASH = [0, 6];
