// '#rrggbb' or 'r,g,b' -> 'r,g,b', for building rgba() strings.
function _rgbOf(col) {
  return col[0] === '#'
    ? col.match(/\w\w/g).map(h => parseInt(h, 16)).join(',')
    : col;
}

// ─── Colormaps ────────────────────────────────────────────────────────────────
function buildColorstops(stops, out) {
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let s0 = stops[0], s1 = stops[1];
    for (let s = 0; s < stops.length - 1; s++) {
      if (t >= stops[s].t && t <= stops[s+1].t) { s0 = stops[s]; s1 = stops[s+1]; break; }
    }
    const f   = (s1.t === s0.t) ? 0 : (t - s0.t) / (s1.t - s0.t);
    const idx = i * 4;
    out[idx]   = s0.r + (s1.r - s0.r) * f;
    out[idx+1] = s0.g + (s1.g - s0.g) * f;
    out[idx+2] = s0.b + (s1.b - s0.b) * f;
    out[idx+3] = s0.a + (s1.a - s0.a) * f;
  }
}

// The field ramp is TWO dimensional.
//
//   `t`    — where a pixel sits on the lobe. The top is a bond's core, the
//            bottom its outer fringe. A resting bond already peaks at t ~= 1.
//   `load` — how much energy THAT BOND is holding, 0..1. This is the axis the
//            "Energy in fields" key describes: an untouched bond is whitish,
//            a worked-on one goes purple, and a bond near breaking goes pink.
//
// So the key is not a gradient across one lobe — it is the sequence one bond
// moves through over time as it takes hits. Low and High are a cold bond and a
// hot one, not the fringe and the core.
//
// Two rules hold across every stage, and neither may be given up:
//
//   The alpha column is identical in all three. That falloff is the glow: it
//   fades the fringe to nothing so the lobe has no edge.
//
//   The fringe stays DARKER than the page. The lobe is culled flat at each
//   nucleus and at a box a couple of sigma out, and those straight edges are
//   invisible only while the fringe is darker than what is behind it. A pale
//   fringe was measured at (232,232,243) on alpha 22 and turned every bond into
//   a visible grey rectangle. The key's "whitish" belongs at the CORE of a cold
//   bond, which is where it already was, not at the bottom of the ramp.
const LOAD_BINS = 17;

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
// LOAD_BINS stacked 256-entry ramps, indexed [bin * 1024 + t * 4].
const COLORMAP = new Uint8Array(LOAD_BINS * 256 * 4);
const _rampA = new Uint8Array(256 * 4), _rampB = new Uint8Array(256 * 4);

// Build a LOAD_BINS-deep stack of 256-entry ramps from a stage list.
// `alphaFn(t)` overrides the stages' own alpha column when given — which is the
// whole reason this is a function: the ramp's hues and its opacity taper are
// independent choices, and two views of the same field can want different ones.
// `alphaGate` SCALES the stage alphas rather than replacing them, so a caller
// can fade one end of the ramp without flattening the brightness of the rest.
// See BOND_ALPHA_KNEE for why that distinction is the whole point.
function buildRampStack(stages, gamma, out, alphaGate) {
  for (let bin = 0; bin < LOAD_BINS; bin++) {
    const load = Math.pow(bin / (LOAD_BINS - 1), gamma);
    const f  = load * (stages.length - 1);
    const i0 = Math.min(stages.length - 1, Math.floor(f));
    const i1 = Math.min(stages.length - 1, i0 + 1);
    const k  = f - i0;
    buildColorstops(stages[i0], _rampA);
    buildColorstops(stages[i1], _rampB);
    const base = bin * 1024;
    for (let j = 0; j < 1024; j++) {
      out[base + j] = _rampA[j] + (_rampB[j] - _rampA[j]) * k;
    }
    if (alphaGate) {
      for (let i = 0; i < 256; i++) {
        const a = out[base + i * 4 + 3] * alphaGate(i / 255);
        out[base + i * 4 + 3] = Math.max(0, Math.min(255, a));
      }
    }
  }
}

function setFieldRamp(name) {
  fieldRamp = FIELD_STAGES[name] ? name : 'energy';
  const stages = FIELD_STAGES[fieldRamp];
  buildRampStack(stages, FIELD_STAGE_GAMMA, COLORMAP);
  buildBondColormap();
}

// ── The One Bond tab's own field tuning ─────────────────────────────────────
// The main tab's numbers are set for a dozen small lobes glimpsed at once while
// molecules fly past. This tab has one lobe filling the screen, held still and
// read. Those are different jobs and they want different numbers, so none of
// these are shared.
let BOND_FIELD_WIDTH = 0.22;   // own copy of FIELD_WIDTH
let BOND_FIELD_GAIN  = 0.90;   // own copy of FIELD_GAIN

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
const BOND_COLORMAP  = new Uint8Array(LOAD_BINS * 256 * 4);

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

// Where the tab opens, as a multiple of the natural bond length. Not 1.0: at
// the natural length the two nuclei and their shells nearly touch, there is no
// visible gap for the shared pair to live in, and the first thing the tab says
// should be "two atoms with something between them".
const BOND_START_MULT = 1.0;

// How far apart the pair can be dragged, as a multiple of the natural length.
// 4.8 rather than 3.2 because that is where the stored energy finally reads
// as the whole bond: the Morse form gives 93% at 3.2 and 99.3% at 4.8, so the
// extra half of the range is what turns "nearly" into "that is the bond".
const BOND_MAX_MULT = 4.8;
const BOND_MIN_MULT = 0.6;

// Everything is drawn 20% larger than fitting three natural bond lengths across
// the view would give.
const BOND_ZOOM = 1.2;

// How hard a bonding electron is held to the middle of the bond, as a per-frame
// velocity anchor on the One Bond tab's wandering dots.
//
// The Reactions shells view does not use it: it seats its bonding electrons
// beside the midpoint outright rather than pulling them there from wherever the
// figure-8 has them. A positional pull left them swinging round the molecule at
// anything short of 1, which is the thing that needed fixing.
let bondCentreHold = 0.4;
// One Bond's force arrows: the longest an attraction arrow gets, as a share of
// the natural bond length. Repulsion is allowed up to BOND_ARROW_PUSH_CAP times
// that, since a squeezed bond pushes far harder than a stretched one pulls.
let bondArrowLen = 0.45;
const BOND_ARROW_PUSH_CAP = 2.5;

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

function buildBondColormap() {
  buildRampStack(BOND_FIELD_STAGES, FIELD_STAGE_GAMMA, BOND_COLORMAP,
                 t => Math.min(1, Math.pow(t / BOND_ALPHA_KNEE, BOND_ALPHA_POW)));
}

setFieldRamp(fieldRamp);

// ─── Energy in fields — the lobe between two bonded atoms ───────────────────
// Deliberately a picture, not a calculation. The reasoning it has to carry is
// one sentence: a bond is two nuclei both pulled toward the space between them,
// because that is where the shared electrons spend their time. So the lobe is
// drawn BETWEEN the atoms, zero at each nucleus and brightest at the midpoint.
//
// No partial charges, no test probe, no electron cloud. Anything more detailed
// would be modelling, and this is here to explain, not to compute. When the bar
// charts arrive they do their own arithmetic; the two are the same idea, not the
// same numbers.
//
// (This replaces fission's pair heatmap, which drew a tube between every pair of
// protons in a nucleus. The lens shape survived the port almost unchanged — it
// was already a good picture of a bond, pointed at the wrong thing.)

// Bond dissociation energies, kJ/mol. Brightness is scaled by these, so O=O sits
// slightly above H–H. Break mode will want exactly this table to decide what an
// impact is strong enough to pull apart.
// 'C-O' is the SINGLE here. The double lives in BOND_TYPES, which is the only
// table that can hold both — see there.
//
// BOND_ENERGY_MAX is the strongest bond IN THIS TABLE, and it is derived rather
// than written down so the two can never drift apart. It is the Reactions
// currency — `kjPerSim()` is defined in terms of it — and the C=O must stay out
// of it: deriving from this table and not from BOND_TYPES is what guarantees
// that. (It was a literal 498 while that happened to be O=O's number, which is
// exactly the kind of agreement that quietly stops being true.)
const BOND_ENERGY = { 'H-H': 436, 'H-O': 463, 'O-O': 495, 'C-O': 358, 'C-H': 413,
                      'H-N': 391, 'N-N': 163 };
// THE N-N IN THIS TABLE IS THE SINGLE, 163 — the one a hydrazine is built
// around, and the one a fragment with no shape of its own falls back to.
//
// N≡N IS 941 AND IT IS NOT IN THE TABLE ABOVE, on purpose. This table is
// where `BOND_ENERGY_MAX` comes from, and 941 would nearly double it —
// re-denominating `kjPerSim` and every field brightness in Reactions for the
// sake of one bond. The triple carries its own order instead, so every lookup
// goes through `bondDFor` into BOND_TYPES and finds the 941 there. The same
// division of labour the C=O's 799 already uses. Adding the 163 changes
// nothing about the maximum, which is still O=O's 495.
const BOND_ENERGY_MAX = Math.max(...Object.values(BOND_ENERGY));   // 495, O=O

// What a free atom carries on its own, kJ/mol, so that a pair fully apart reads
// 1200 and a bonded one reads 1200 - D. One Bond set this scale; the Sandbox and
// the Reactions bar chart both read in it, so it lives here with the energies
// rather than inside any one tab.
//
// 600, NOT 500. At 500 a CO2 read -98 in the Sandbox: three atoms are 1500 and
// its two C=O hold 1598. The zero is arbitrary — only changes in energy are
// physical — but energy in fields below zero is not a thing, and 600 clears
// the deepest molecule here with room (CO2 +202, N2 +259).
const SB_FREE_ATOM = 600;

// THE LINE GRAPH WAS TUNED AT 500 AND IS KEPT THERE. It carries no numbers, and
// every offset on it (fieldsStart, motionStartAt, fieldsDrop) is a fraction of
// a panel whose scale was set by 500 per atom. Raising the base adds the same
// constant to every fields value and nothing to motion, so the picture is held
// exactly by keeping the scale at 500 and dropping the fields line by that
// constant — see graphAxisTopKJ and graphFieldsLift. The bars, which do carry
// numbers, read the real 600.
const GRAPH_FREE_ATOM = 500;

// Water's bend, as water actually is. Both the sandbox's snap and makeBody's
// bent triatomic use it, so there is one angle, not two.
const H2O_ANGLE = 104.5 * Math.PI / 180;

// Methane's bond angle, flattened. A real CH4 is tetrahedral at 109.47 and
// that number cannot be drawn on a plane: four directions from one centre, all
// equal, is 90 in 2D and nothing else. So the sim draws the honest 2D answer —
// a cross — rather than a squashed perspective view that would have two bonds
// looking shorter than the other two for no reason the model knows about.
// (The generic ">= 3 neighbours share the circle evenly" rule in sbSnapMolecule
// already produces exactly this, so there is no methane special case anywhere.)
const CH4_ANGLE = Math.PI / 2;

// AMMONIA'S FAN, AND THE GAP ITS LONE PAIR SITS IN.
//
// A real NH3 is trigonal pyramidal, three bonds at 107 degrees with the lone
// pair above them; the pyramid is exactly as undrawable on a plane as
// methane's tetrahedron. The generic rule for a centre with three neighbours
// shares the circle evenly, which would give 120 each and leave the lone pair
// nowhere to be — and on an ammonia the lone pair is the whole Lewis reading,
// the thing that makes it a base and the thing that squeezes the hydrogens
// below 120 in the first place.
//
// So the three bonds keep their real 107 and are drawn as a FAN: they span
// 214 degrees and leave 146 open, and the lone pair goes in the gap. That is
// the honest 2D projection of the pyramid seen from the side, and it reads as
// a Lewis structure rather than as a propeller.
const NH3_ANGLE = 107 * Math.PI / 180;
function bondEnergy(elA, elB) {
  return BOND_ENERGY[[elA, elB].sort().join('-')] || 400;
}
