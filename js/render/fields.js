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

const BOND_COLORMAP  = new Uint8Array(LOAD_BINS * 256 * 4);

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

function bondEnergy(elA, elB) {
  return BOND_ENERGY[[elA, elB].sort().join('-')] || 400;
}
