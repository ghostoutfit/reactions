// ─── Species ──────────────────────────────────────────────────────────────────
// What the world can be populated with. `composition` says how many of each to
// spawn — every dial lives in the dev panel, and the REACTION picker in the red
// box sets them all at once.
const SPECIES = {
  H2:    { els: ['H', 'H'] },
  O2:    { els: ['O', 'O'] },
  He:    { els: ['He'] },        // monatomic: no bond, two lone electrons
  CH4:   { els: ['C', 'H', 'H', 'H', 'H'] },   // shape in MOLECULE_SHAPES
  NH3:   { els: ['N', 'H', 'H', 'H'] },        // shape in MOLECULE_SHAPES
  N2H4:  { els: ['N', 'N', 'H', 'H', 'H', 'H'] },   // hydrazine; shape below
};
// HOW MANY, AS A MULTIPLE OF THE BALANCED EQUATION.
//
// `REACTIONS[*].composition` now holds ONE unit of the reaction — 2 H2 to 1 O2,
// 1 CH4 to 2 O2 — and `reactantAmount` says how many of those units to spawn.
// That is the only way a single toolbar control can add reactants without ever
// unbalancing them: 2:1 taken four times is still 2:1, and leftovers at the end
// of a run would otherwise be an artefact of the slider rather than of the
// chemistry.
//
// The amount is 7 by default and reaches 8 — the figure that restores the pre-zoom DENSITY, since
// `sceneZoom` 0.5 gave the box four times the area. See `productBondTarget`:
// the progress graph's target is derived from the amount rather than written
// down beside it, because two numbers that have to agree eventually do not.
let reactantAmount = 3;
const REACTANT_AMOUNT_MAX = 8;
// The per-species dev dials still exist underneath, and they can make a world
// the amount slider never would — an unbalanced one, on purpose. Their ceiling
// is the most any balanced world needs: 8 units of water is 16 H2.
const COMPOSITION_MAX = REACTANT_AMOUNT_MAX * 2;

// A BREAK AND A JOIN ARE SEPARATE MOMENTS. Two places used to merge them:
//   - Products may only form once every reactant has come apart, and that
//     check passed in the same physics step as the last break, so its
//     fragments could join whatever they had just hit on the very next frame
//     (gap 0 in 5 of 9 seeded HIGH runs).
//   - After that, an intermediate (OH, NH2) that broke left its pieces still
//     touching, and they were captured again in the same step: a break and a
//     rejoin on one frame, most of the breaks in a run.
// So recombination opens `recombOpenDelay` seconds of sim time after the last
// reactant breaks, and any fragment of a later break waits `fragmentHold`
// seconds before it can join again. Anything over REPLAY_POST (0.35 s) keeps
// the join out of the break's replay clip.
// THE WORLD SLOWS WITH THE GRAPH'S MOTION LINE. Every body's target speed is
// scaled so the average atom moves at the speed the motion line implies at the
// reaction's current progress (energy goes as speed squared, so speed goes as
// the square root of the line's height over its start), taken only this share
// of the way. 0 = speeds ignore the graph; 1 = the full implied change, which
// at the dip of the curve is about a third of the starting speed. 0.5 splits
// the difference: 0.32x predicted is 0.66x seen. Visual only; collisions still
// break bonds as if unscaled. See updateMotionSpeedScale in physics.js.
let motionSlowDepth = 0.5;

let recombOpenDelay = 0.6;   // s of sim time from the last break to the first join
let fragmentHold    = 0;     // s a fragment of a later break waits; 0 = off
const COMPOSITION_DEFAULT = { H2: 2 * 3, O2: 1 * 3, He: 0, CH4: 0, NH3: 0, N2H4: 0 };
const composition = { ...COMPOSITION_DEFAULT };

// ─── Reactions ────────────────────────────────────────────────────────────────
// WHAT IS IN THE WORLD, AS ONE CHOICE. The dev panel has a dial per species,
// which is the right tool for tuning and the wrong one for teaching: a reaction
// is a set of molecules that belong together, and picking one should not mean
// setting three numbers in the right order. The picker in the red box sets the
// whole composition, and the NEW button shows what it will spawn.
//
// `recombine` is part of the reaction, not a global: a reaction that only comes
// apart sets it false and its atoms go free and stay free.
//
// `bondsPerUnit` is how many bonds ONE unit of the finished products holds,
// and `productBondTarget()` multiplies it by `reactantAmount` to get what the
// right half of the reaction-progress graph counts up to — see
// `reactionProgress`. It is per unit rather than a total so that it cannot fall
// out of step with the amount slider: a reaction that spawns twice as much
// makes twice as many bonds, and saying that once is safer than writing the
// product down twice. A reaction whose product half is not written leaves
// `bondsPerUnit` out, and the graph stops its curve at the peak, which is then
// the honest picture of the model rather than a missing feature.
//
// COMBUSTION IS BALANCED, and the composition is where that is said: one CH4
// wants exactly two O2, so the entry is 4 and 8 rather than any two numbers
// that happen to look reasonable. Spawn it unbalanced and the leftovers simply
// stay free at the end, which is also true of the real thing.
const REACTIONS = {
  // ACTIVATION 2.4 — it takes HIGH, and MED leaves it alone.
  //
  // THE BAR IS SET AGAINST THE DOSE A HIT ACTUALLY DELIVERS, not against the
  // predictor, because the two disagree and the collisions are the ones that
  // decide. Sampled over 30 s with breaking off, a reactant's hits run:
  //
  //   MED   992 hits, p99 1.01, hardest 1.24  — best possible stack of two: 2.47
  //   HIGH 2290 hits, p99 1.76, hardest 3.35  — best possible stack of two: 6.70
  //
  // A bond holds at most `bondLevels` hits' worth before the next one has to
  // resolve it, so TWICE THE HARDEST HIT is the ceiling at a temperature, and
  // that ceiling is what MED has to fail to reach. 2.4 puts the bar at 3.17:
  // above Med's 2.47 by a quarter, and below High's hardest SINGLE hit — so at
  // High ordinary play breaks bonds instead of waiting on a coincidence.
  //
  // IT WAS 3.0 AND THAT WAS TOO HIGH, by a margin that only showed in use. The
  // bar sat at 3.96, above every single hit High produces, so a break needed
  // two big ones on the same bond inside the vibration's decay — and whether a
  // given spawn could manage that at all was luck. Measured over 12 runs,
  // about five never started in 45 s while the rest started inside a second.
  // At 2.4, six of six started within 0.4 s, and Med held for 120 s untouched
  // with the graph flat. Raising VIB_TAU was tried first and does nothing for
  // it: 2.2 / 5 / 8 all produced the same mix of instant starts and duds.
  hydrogen: {
    activationLabelAbove: true,   // the room under the bar is the KE line's
    motionStartAt: { high: -0.25 },   // HIGH only; LOW and MED take the default
    label: '2 H₂ + O₂  →  2 H₂O',
    activation: 1.6, startsAt: 'high',
    composition: { H2: 2, O2: 1, He: 0, CH4: 0 },   // ONE unit; x reactantAmount
    icon: 'H2', recombine: true,
    amount: 3,                  // 6 atoms a unit
    bondsPerUnit: 4,            // 2 waters, two O–H each
    products: ['HHO'],
    steps: ['HO', 'HHO'],       // NOT 'HH': see joinEls
  },
  // The same 2.4, and the same numbers: measured, combustion's reactants sit on
  // exactly water's ladder, so one value does for both. Its MED was held for
  // 120 s at this setting with every reactant intact.
  methane: {
    activationLabelAbove: true,   // the room under the bar is the KE line's
    // Dialled in against the picture. 4.0 put this curve's peak 20px through
    // the ceiling; 2.5 is inside the 2.71 its own start height allows.
    curveGain: 2.5,
    fieldsDrop: -0.05,
    motionStartAt: { high: -0.15 },   // HIGH only; LOW and MED take the default
    label: 'CH₄ + 2 O₂  →  CO₂ + 2 H₂O',
    activation: 1.6, startsAt: 'high',
    composition: { H2: 0, O2: 2, He: 0, CH4: 1 },   // ONE unit; x reactantAmount
    icon: 'CH4', recombine: true,
    amount: 3,                  // 9 atoms a unit
    bondsPerUnit: 6,            // 1 CO2 at two bonds, 2 waters at two
    products: ['HHO', 'COO'],
    steps: ['HO', 'HHO', 'CO', 'COO'],
  },
  // HYDRAZINE DECOMPOSING — the CATALYSED reaction, which is the whole point of
  // it being here. What a catalyst does is lower the activation energy: it
  // opens a cheaper route to the same products without changing how much energy
  // they hold. So this is the reaction that goes at MEDIUM, where the other two
  // need HIGH, and `activation` is the one number that says so.
  //
  // N2H4 -> N2 + 2 H2, THE FULL DECOMPOSITION. It used to be 3 N2H4 ->
  // 4 NH3 + N2, the first stage a thruster runs, chosen because it releases
  // more: 151 per mole of N2H4 (real gas phase 157) against this one's 86, a
  // fields drop of about 2% of the panel. Changed to the full decomposition on
  // request: one molecule in, nitrogen and hydrogen out, is the simpler story.
  // The graph draws its real, small drop; see `fieldsDrop` below.
  //
  // WATCH THE PHASE on any figure quoted for this. The commonly cited 112
  // kJ/mol for the ammonia route is for LIQUID hydrazine; every molecule in
  // this sim is a gas.
  //
  // ITS UNIT IS ONE MOLECULE. Six atoms a unit; the default world is four
  // units (24 atoms), cut from six on request.
  hydrazine: {
    label: 'N₂H₄  →  N₂ + 2 H₂',
    composition: { H2: 0, O2: 0, He: 0, CH4: 0, NH3: 0, N2H4: 1 },   // ONE unit
    icon: 'N2H4', recombine: true,
    amount: 4,                  // 6 atoms a unit, four molecules
    bondsPerUnit: 3,            // one N≡N counted once, and two H–H
    // THE DROP IS THE REAL ONE. Gas-phase N2H4 -> N2 + 2 H2 releases 95.4
    // kJ/mol (the heat of formation of gaseous hydrazine). The bond table gives
    // 86, which is what the line draws with no offset at all (4.9% of the
    // graph); -0.005 adds the last 0.5% so the line shows the real 95.4. It was
    // -0.23, an exaggeration tuned for the ammonia route, which drew this
    // reaction's drop at about 16x its real share of the hump. The gain is its
    // own because 4.0 puts this curve's peak through the ceiling; the heat show
    // halves the rise from MED, where this reaction starts, to HIGH.
    fieldsDrop: -0.005,         // see fieldsDrawOffset
    curveGain: 2.3,
    keHeatShow: 0.5,
    motionStartAt: { med: 0.05, high: 0 },   // LOW takes the default
    fieldsStart: 0.06,          // the fields line's placement; others take graphFieldsStart
    products: ['NN', 'HH'],
    steps: ['NN', 'HH'],
    // CATALYSED, and under a FIFTH of what the other two need. Against the 3.0
    // water and combustion want, that is the catalyst — in the one number that
    // means activation energy and nothing else.
    //
    // 0.55 is pinned from both sides by measurement. Its reactants' hardest hit
    // runs about 0.28 at Low and 0.80 at Med against a threshold of 1.185 at
    // 1.0, so the bar at 0.65 sits above Low's hardest hit taken twice (0.56)
    // and below Med's taken once. It was 0.42 first, which had Low intact over
    // 75 s — and drew the full curve over it anyway, because `reactionCanStart`
    // predicts from a nominal peak dose of 0.62 at Low and 0.42 put the bar
    // under that. A graph promising a reaction to a world where nothing is
    // happening is worse than either answer on its own, so the bar goes above
    // the prediction too and Low is flat in both senses.
    activation: 0.55, startsAt: 'med',
  },
};
const DEFAULT_REACTION = 'hydrogen';
let reaction = DEFAULT_REACTION;
function currentReaction() { return REACTIONS[reaction] || REACTIONS[DEFAULT_REACTION]; }

// Bonds the finished products hold, for THIS many units of the reaction. Null
// when the product half is not modelled — see the note on `bondsPerUnit`.
function productBondTarget() {
  const per = currentReaction().bondsPerUnit;
  return per ? per * reactantAmount : null;
}

// Write `reactantAmount` units of the current reaction into `composition`, and
// put the per-species dev dials back in step — a stale dial is a lie about what
// the next NEW will spawn, which is the same reason `setReaction` syncs them.
function applyReactantAmount(respawn = true) {
  const unit = currentReaction().composition;
  for (const k of Object.keys(composition)) composition[k] = (unit[k] || 0) * reactantAmount;
  if (typeof syncCompositionSliders === 'function') syncCompositionSliders();
  if (respawn) spawnWorld();
}
