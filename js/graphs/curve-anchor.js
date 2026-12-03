// ─── THE CURVE IS KNOWN BEFORE THE REACTION RUNS ─────────────────────────────
//
// The graph used to be a TRACE: landmarks recorded as the reaction reached
// them, so the line grew rightwards and the right-hand side of the panel was
// empty until the run got there. That is an honest record and a poor diagram.
// A reaction-coordinate diagram is a statement about STATES — here is what the
// reactants are worth, here is what it costs to pull them apart, here is what
// the products are worth — and all three are known from the bond tables the
// moment the world is spawned. So the whole curve is drawn up front and the
// reaction's own position runs along it.
//
// Fields is exact, not a fit: `fieldsKJ` is free atoms less the dissociation
// energy of every bond still standing, and `reactionProgress` is the share of
// atoms freed on the left and the share of product bonds formed on the right.
// So fields is linear in progress on each half, with its peak exactly at the
// middle, where every atom is free and nothing is discounting anything.
//
//   p = 0     every reactant bond intact     free - (what the reactants hold)
//   p = 0.5   every atom loose               free
//   p = 1     every product bond made        free - (what the products hold)
let motionAxisSpansSpeeds = false;  // see motionAxisRange — the either/or
// 0.10 is what FITS. The flat line already sits at 0.68 of the panel with the
// reactants' fields under it, so there is 0.32 of headroom and the whole Low to
// High rise has to live in it: measured, 0.25 put High at 1.42 — clean off the
// top — and 0.10 lands Low 0.68, Med 0.80, High 0.98. The Low/Med difference is
// a modest eighth of the panel, and that is the honest most this frame has room
// for while the dip is still the same size as the hump.
let motionHeatShow = 0.10;          // how much of a temperature change lifts the line
let curveTotalRefKJ = 0;            // the total this world spawned with
let curveKeRefKJ    = 0;            // the KE line's fixed point, anchored at spawn
let curveTotalLoKJ  = 0;   // the run's total at LOW, for the motion frame
let curveTotalHiKJ  = 0;   // ...and at HIGH
let curveFreeKJ     = 0;   // SB_FREE_ATOM x every atom in the world
let curveReactKJ    = 0;   // ...less the reactants' bonds
let curveProductKJ  = 0;   // ...less the products'

// WHAT THE PRODUCTS WILL BE WORTH, solved from the atom inventory rather than
// written down beside the reaction. A number written twice is a number that
// eventually disagrees with itself — the same reason `productBondTarget`
// derives its total instead of carrying one. The counts of each product are
// whatever uses up exactly the atoms the scene was spawned with, which for both
// reactions here has one answer; the search is bounded by the atom count and
// runs once per spawn.
function speciesBondKJ(els) {
  let sum = 0;
  for (const bd of moleculeBonds(els)) {
    const a = els[bd[0]], c = els[bd[1]];
    sum += bd[2] ? bondDFor(a, c, bd[2]) : bondEnergy(a, c);
  }
  return sum;
}
function elementTally(list) {
  const t = {};
  for (const el of list) t[el] = (t[el] || 0) + 1;
  return t;
}
function solveProductBondKJ() {
  const prods = (currentReaction().products || [])
    .map(k => JOIN_STEPS[k]).filter(Boolean);
  if (!prods.length) return 0;
  const have = elementTally(world.bodies.flatMap(b => b.els));
  const keys = Object.keys(have);
  const per  = prods.map(els => elementTally(els));
  const cap  = prods.map(els => Math.min(...els.map(e => Math.floor((have[e] || 0) /
                  per[prods.indexOf(els)][e]))));
  let best = null;
  const n = new Array(prods.length).fill(0);
  (function walk(j) {
    if (best !== null) return;
    if (j === prods.length) {
      for (const k of keys) {
        let used = 0;
        for (let q = 0; q < prods.length; q++) used += n[q] * (per[q][k] || 0);
        if (used !== have[k]) return;
      }
      best = n.slice();
      return;
    }
    for (let v = cap[j]; v >= 0 && best === null; v--) { n[j] = v; walk(j + 1); }
    n[j] = 0;
  })(0);
  if (!best) return 0;
  return best.reduce((a, v, j) => a + v * speciesBondKJ(prods[j]), 0);
}

// Anchored once per spawn, beside the bar scale, from the world as it was given.
function anchorCurve() {
  const atoms = world.bodies.reduce((a, b) => a + b.els.length, 0);
  curveFreeKJ = atoms * SB_FREE_ATOM;
  let held = 0;
  for (const b of world.bodies) for (const bd of b.bonds) held += bondEnergyOf(b, bd);
  curveReactKJ   = curveFreeKJ - held;
  curveProductKJ = curveFreeKJ - solveProductBondKJ();
  // The two ends of the thermostat, from the world as spawned — `barFullKJ` is
  // already the hot one, anchored a line earlier by `anchorBarScale`.
  curveTotalHiKJ = barFullKJ;
  curveTotalLoKJ = fieldsKJ() + nominalMotionKJ(TEMP_LOW);
  curveTotalRefKJ = totalKJ;     // where the motion line sits before any heating
  // THE KE REFERENCE IS ANCHORED HERE TOO, and it has to be: `nominalMotionKJ`
  // sums over `world.bodies`, and the body list is the one thing in this sim
  // that changes constantly — molecules peel into fragments and fragments join
  // into products, so a reference recomputed per frame DRIFTS AS THE REACTION
  // RUNS, and takes the whole drawn KE line with it. That is a shifting
  // baseline under the one line that is supposed to hold still.
  curveKeRefKJ = nominalTotalAtKJ(TEMP_LEVELS[reactionStartsAt()] || TEMP_HIGH);
}

// ─── IS THE WORLD HOT ENOUGH FOR ANY OF THIS TO HAPPEN? ──────────────────────
//
// Below the temperature that can break a reactant bond, the diagram is a lie by
// anticipation: it draws a hump the world is never going to climb and a product
// shelf it is never going to reach, and the marker sits at the far left of a
// picture that is entirely about somewhere else. A cold world has one state and
// one energy, and the honest drawing of that is a FLAT LINE — the reaction
// coordinate only means something once the reaction can move along it.
//
// THE TEST IS THE BIGGEST HIT GOING, not the average one. Breaking here is
// accumulation — measured, a reactant at High takes about 15 hits a second with
// a median dose of 0.06 against a threshold of 1.32 — but what gets a bond over
// the line is the tail, and the stack is what lets a couple of those add up.
// So: can the hardest contact this temperature produces, taken as many times as
// the bond can hold, reach the threshold?
//
// `DOSE_PEAK_AT_T1` is the one measured number in it: the hardest contact seen
// in a world at temperature 1, in dose units. It was read off a High run —
// biggest of 1,572 contacts was 2.78 — and divided back by the 9 that T=3
// carries, since the dose goes as the square of the speed.
const DOSE_PEAK_AT_T1 = 0.31;
let activationGuess = 1;      // x the threshold the test has to clear

function reactionCanStart() {
  // Once anything has actually broken the question is settled by observation,
  // and observation beats any estimate of it.
  if (breakCount > 0 || progressNow > 1e-6 || recombLatched) return true;
  const b = world.bodies.find(isReactant);
  if (!b) return false;
  const T = Math.max(0.01, tempCurrent);
  let dose = DOSE_PEAK_AT_T1 * T * T * reactantTakes;
  // The same correction `reactantPaceRef` makes, which is a power of T squared.
  // Through the same accessor, so the prediction cannot read one dial while the
  // collisions read another.
  const rel = judgedRelative();
  if (rel > 0) dose /= Math.pow(T * T, rel);
  return (bondLevels(b) + 1) * dose >= breakThreshold(b) * activationGuess;
}

// The predicted curve, in kJ/mol, at any point on the axis.
// THE PEAK IS THE BARRIER THIS REACTION ACTUALLY CLIMBS, which is not always
// the height of every atom pulled free.
//
// A catalyst gives a cheaper road, and on a reaction coordinate a cheaper road
// is A LOWER PEAK. Drawing every reaction up to the all-atoms-free height said
// they all climb the same hill and merely differ in what they are allowed to
// do — and it left hydrazine's dotted barrier at 15% of the panel under a hump
// of 44%, the one place the three readings of the activation energy did not
// agree with each other.
//
// With the peak set from the same number the bar is, the hump, the dip and the
// bar are the same size for EVERY reaction, and hydrazine's smaller hill is the
// catalyst — drawn, never named.
function curvePeakKJ() { return curveReactKJ + drawnBarrierKJ(); }

// HOW MUCH BIGGER THE WHOLE SHAPE IS DRAWN THAN IT IS.
//
// The reaction's energies are a small part of what the world is carrying: at
// HIGH the motion is several times the entire fields range, and sharing one
// scale with it — which is what makes the mirror visible at all — left the
// hump at 11-21% of the panel. True, symmetrical, and too shallow to read.
//
// So everything the curve says is magnified about the REACTANT level, which
// is the one point that must not move: the hump, the exothermic drop, the
// motion dip and the activation bar all grow by the same factor, so the three
// readings stay exactly equal to each other and the mirror is untouched. What
// is lost is the absolute height of the curve against the axis, which was
// never the reading — the comparisons are.
//
// Same bargain as the water pivot, the bar chart's raised zero and massVisual:
// the number is wrong and the behaviour it shows is right. Nothing physical
// reads any of this; `curveFieldsKJ` feeds the drawing and nothing else.
// 1.8 is the largest that keeps every curve inside the frame. Measured, the
// binding case is hydrazine at MED: a catalysed world running cold has little
// motion to spend, so an over-magnified dip goes through the floor and the
// mirror breaks where it most needs to hold. At 1.8 the worst fields end sits
// at 3.1% of the panel and the worst dip bottoms at 5.9%; at 2.6 they were
// -2.2% and -14.4%, both clipped. It is being dialled in above that now,
// against the full curve at every temperature (see graphAlwaysFull), so the
// clipping figures above are the old frame, not a ceiling that still holds.
let CURVE_GAIN = 4.0;

// ...AND A REACTION MAY SET ITS OWN. The exaggeration that makes one curve
// read puts another through the ceiling: at 4.0 hydrogen's peak has 11px of
// headroom while methane's is 20px past the top. The gain is a property of the
// shape being drawn, so it belongs beside the reaction, and `CURVE_GAIN` is
// the default for any that does not name one. The dev slider writes the
// reaction on screen — see syncCurveGainSlider — because a global dial that a
// reaction overrode would move nothing and say nothing about why.
function reactionCurveGain() {
  const g = currentReaction().curveGain;
  return g == null ? CURVE_GAIN : g;
}

// HOW MUCH OF THE HEAT THE KE LINE SHOWS, per reaction. 1 draws the energy the
// world actually gained; 0.5 draws half of it. The reference is the reaction's
// OWN start temperature, so the line is untouched where the reaction begins
// and only the steps above it are compressed — a reaction whose MED is its
// first working temperature keeps MED exactly where it was and HIGH comes down
// towards it. Deterministic: the reference is a nominal, not this world's roll.
function reactionKeHeatShow() {
  const k = currentReaction().keHeatShow;
  return k == null ? 1 : k;
}
// THE DRAWN TOTAL IS NOMINAL, NOT MEASURED, and this is the last place the
// spawn's dice were still reaching the picture.
//
// `totalKJ` is anchored from the world as it was actually launched, and the
// launch speeds come off a truncated bell and the spins off another — so the
// same reaction at the same temperature carries a different total on every
// refresh, and the KE line, which is that total less the fields curve, started
// somewhere different every time. Nothing can be dialled in against a line
// that moves when you reload.
//
// So the line is drawn from what this composition WOULD hold at this
// temperature: the nominal motion at HIGH, anchored at spawn in
// `curveTotalHiKJ`, scaled as T squared. It still rises as the world is
// heated and still mirrors the fields curve exactly — it just does not reroll.
//
// AT THE BUTTON'S TEMPERATURE, NOT THE RAMP'S. `tempTarget`, so pressing a
// temperature puts the line straight at its new place instead of sliding it
// there over the ramp; the world's own speeds still ramp through `tempCurrent`.
//
// WHAT STAYS MEASURED: the bars, the percentages and every number in the
// audit. This is the drawing, and the drawing is about the reaction rather
// than about which particular world you happened to spawn.
function nominalTotalAtKJ(T) {
  const hi = Math.max(1, curveTotalHiKJ - curveReactKJ);   // nominal motion at HIGH
  const f = T / TEMP_HIGH;
  return curveReactKJ + hi * f * f;
}
function drawnTotalKJ() {
  const base = nominalTotalAtKJ(tempTarget);
  const k = reactionKeHeatShow();
  if (k === 1) return base;
  // `curveKeRefKJ` is anchored at spawn — see anchorCurve.
  return curveKeRefKJ + (base - curveKeRefKJ) * k;
}

// TUNING ONLY. Draws the full curve — hump, dip and all — at every
// temperature, so the shape can be dialled in without heating the world first
// and without the gate's flat stub standing in the way. It changes nothing but
// the drawing: the clamp still holds, and nothing reacts that would not have.
let graphAlwaysFull = false;

// The fields curve as DRAWN, magnified about the reactants.
function fieldsDrawnKJ(p) {
  return curveReactKJ + (curveFieldsKJ(p) - curveReactKJ) * reactionCurveGain();
}
// ...and motion as drawn, which is the total less it — so the dip is the hump
// turned over, pixel for pixel, whatever the gain is.
function motionDrawnKJ(p) { return drawnTotalKJ() - fieldsDrawnKJ(p); }

// A measured reading placed on the magnified curve, so a marker sits ON its
// own line instead of beside it.
function drawnFromMeasured(kj) {
  return curveReactKJ + (kj - curveReactKJ) * reactionCurveGain();
}

function curveFieldsKJ(p) {
  const q = Math.max(0, Math.min(1, p));
  const peak = curvePeakKJ();
  return q <= 0.5
    ? curveReactKJ + (peak - curveReactKJ)         * (q / 0.5)
    : peak         + (curveProductKJ - peak)       * ((q - 0.5) / 0.5);
}
// ...and motion, which is the same curve upside down, because the total is a
// constant: a hump in fields IS a dip in motion. The temperature moves
// `totalKJ`, so turning the heat up lifts the whole motion line — the flat
// stretch before the reaction starts along with the rest of it.
// Nominal too — see drawnTotalKJ. This is what the cold stub is drawn at, and
// a stub that is being compared with a fixed bar must not jitter either.
function curveMotionKJ(p) {
  return Math.max(0, nominalTotalAtKJ(tempTarget) - curveFieldsKJ(p));
}

// ONE SHAPE, TWO SUBJECTS, THE SAME PLACE ON THE PANEL.
//
// Selecting a particle takes the motion line away and leaves the fields curve —
// and the fields curve JUMPED, because each one was fitted to its own minimum
// and maximum. A whole world's reactants sit 4,101 kJ/mol below free atoms and
// its products 5,556; one hydrogen's sit 218 and 231 below, because an H-H bond
// and an O-H bond are nearly the same depth. Fitted to its own extremes, the
// world's curve started at 0.32 of the panel and the atom's at 0.16 — the same
// curve about a different subject, drawn somewhere else, which is the one thing
// that stops you seeing it IS the same curve.
//
// So both are pinned at the two points that carry the shape: where the line
// STARTS (the reactants) and where it PEAKS (every atom free). Those land at
// the same two heights whatever the subject. The product end is then wherever
// the chemistry puts it, which is the half of the picture that should differ,
// and the one worth looking at when you switch.
// THE TWO HEIGHTS ARE SET BY THE DEEPEST FALL ANY SUBJECT HAS. Pinning the
// start and the peak fixes the scale, so where the products land is then data —
// and an OXYGEN falls furthest of anything here, because in a water it carries
// TWO O-H bonds at half each where a hydrogen carries one. Measured: an O goes
// from 251 in an O2 to 37 in a water, a drop of 214 against a rise to free of
// 249, so its products sit 0.86 of the climb BELOW where it started. At a start
// of 0.35 that ran off the bottom of the panel at -0.09. 0.45 is what holds it.
const CURVE_START = 0.45;     // the reactants' height, as a share of the panel
const CURVE_PEAK  = 0.88;     // ...and the peak's
function curveAxisPinned(reactant, free) {
  const rise = free - reactant;
  if (!(Math.abs(rise) > 1e-6)) return null;
  const span = rise / (CURVE_PEAK - CURVE_START);
  const lo = reactant - CURVE_START * span;
  return { lo, hi: lo + span };
}

function fieldsAxisRange() {
  if (!curveFreeKJ) return { lo: 0, hi: 1 };
  const z = fieldsZeroKJ;
  return curveAxisPinned(curveReactKJ - z, curveFreeKJ - z)
      || atomAxisRange([curveReactKJ - z, curveFreeKJ - z, curveProductKJ - z,
                        Math.max(0, fieldsKJ() - z)]);
}
// MOTION'S AXIS IS ANCHORED ACROSS ALL THREE SPEEDS, not fitted to the curve in
// front of it. Fitted, a temperature change would have scaled straight back out
// again — the curve would move and the frame would move with it, and the line
// would sit in exactly the same place on screen at Low as at High. That is the
// one thing it most needs not to do: turning the heat up has to visibly LIFT
// the whole motion line, the flat stretch before the reaction starts included.
//
// So the frame spans the coldest this world can be at its lowest (Low, at the
// peak, where fields has taken the most) to the hottest at its highest (High,
// with the products made). Same principle as `barFullKJ` — see "one axis for
// every speed" — and anchored at the same moment.
function motionAxisRange() {
  if (!curveFreeKJ) return { lo: 0, hi: 1 };
  const z = motionZeroKJ();
  // THE DIP IS THE HUMP, THE SAME SIZE, BECAUSE IT IS THE SAME ENERGY.
  //
  // Motion is `totalKJ` less fields and the total is a constant, so every
  // kJ/mol the hump climbs is a kJ/mol the dip falls — exactly, not roughly.
  // Drawing them on the same SPAN is what makes that visible: the two lines
  // then sum to one on the panel at every point, so the total you can see
  // across the two of them never changes and the dip is congruent with the
  // hump rather than a shallow sag under it.
  //
  // The offset is what positions it, and it follows `totalKJ` — which is why a
  // temperature change no longer moves this line. It cannot: a line that moved
  // while the other stayed would change the total on screen, which is the thing
  // this is here to hold still. `motionAxisSpansSpeeds` is the other choice and
  // the note on it says what it costs.
  if (!motionAxisSpansSpeeds) {
    const fa = fieldsAxisRange();
    const span = Math.max(1, fa.hi - fa.lo);
    // ...AND IT STILL HAS TO SHOW THE HEAT GOING IN. Tying the offset to
    // `totalKJ` outright held the motion line in exactly the same place at
    // Low as at Med, which hides the one thing the temperature buttons do:
    // the flat line before a reaction starts should sit HIGHER when the world
    // is hotter, because it is.
    //
    // So the offset follows only part of the change. `motionHeatShow` is the
    // part: 0 is fully compensated and the line never moves, 1 is raw and Low
    // to Med alone is a whole panel height (measured, the two differ by about
    // 7,800 kJ/mol against a fields span of 7,200). The SHAPE is untouched at
    // any setting, because only `totalKJ` enters here and `totalKJ` does not
    // vary along the axis — so the dip stays exactly as deep as the hump.
    const lift = (totalKJ - curveTotalRefKJ) * motionHeatShow;
    const lo = (totalKJ - lift - z - fieldsZeroKJ) - span - fa.lo;
    return { lo, hi: lo + span };
  }

  const r = atomAxisRange([
    Math.max(0, curveTotalLoKJ - curveFreeKJ - z),
    Math.max(0, curveTotalHiKJ - Math.min(curveReactKJ, curveProductKJ) - z),
  ]);
  // A cold world at the peak has barely any motion left, so the padded floor
  // runs below zero — which is not a quantity and is a fifth of the panel spent
  // on nothing. Motion cannot be negative; the axis should not pretend it can.
  r.lo = Math.max(0, r.lo);
  return r;
}

function atomAxisRange(vals) {
  const v = vals.filter(x => x != null && isFinite(x));
  if (!v.length) return { lo: 0, hi: SB_FREE_ATOM };
  let lo = Math.min(...v), hi = Math.max(...v);
  const pad = Math.max(1, (hi - lo)) * Math.max(0, followAxisPad);
  return { lo: lo - pad, hi: hi + pad };
}
