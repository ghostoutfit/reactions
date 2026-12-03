// ─── Line graph tuning ────────────────────────────────────────────────────────
// The knobs that shape the energy line graph under the Reactions tab. The
// graph is a picture, deliberately exaggerated so the shape reads; these set
// how. Per-reaction overrides (motionStartAt, fieldsStart, fieldsDrop,
// curveGain, ...) live on each reaction in config/reactions.js.
//
// Values are fractions of the graph's height unless they say otherwise. Most
// have a dev-panel slider (type "dev"). Drawing: graphs/line-graph.js;
// the curve's numbers: graphs/curve.js and graphs/curve-anchor.js.

// ── The frame ───────────────────────────────────────────────────────────────
// A SHELF BEFORE AND AFTER, which is what a reaction-coordinate diagram has.
// The reaction itself occupies the middle 60% of the axis and the outer 20%
// at each end is flat: the reactants sitting there before anything happens,
// and the products sitting there after it is over. Without them the line
// started and stopped against the frame, which reads as a graph that has
// been cropped rather than a reaction that has a before and an after.
const GRAPH_SHELF = 0.20;
// Headroom above the larger of motion-at-HIGH and all-atoms-free. `totalKJ`
// creeps above its spawn anchor as the ramp delivers, and at 1.2 hydrazine's
// HIGH line reached 99.3% of the panel and was one nudge from sitting flat on
// the ceiling.
const GRAPH_HEADROOM = 1.35;

// ── The scale ─────────────────────────────────────────────────────────────────

// THE LINE GRAPH WAS TUNED AT 500 AND IS KEPT THERE. It carries no numbers, and
// every offset on it (fieldsStart, motionStartAt, fieldsDrop) is a fraction of
// a panel whose scale was set by 500 per atom. Raising the base adds the same
// constant to every fields value and nothing to motion, so the picture is held
// exactly by keeping the scale at 500 and dropping the fields line by that
// constant — see graphAxisTopKJ and graphFieldsLift. The bars, which do carry
// numbers, read the real 600.
const GRAPH_FREE_ATOM = 500;

// ── Where the lines start, and how far they move ──────────────────────────────

// Dialled in against the picture, which is what these are for.
let graphFieldsStart = 0.25;  // where the fields line begins, +/- of the chart

let graphFieldsDelta = -0.10; // how much it has moved by the far end

let motionDrawStart  = 0;     // the MOTION line's own placement, independent

// 0.10 is what FITS. The flat line already sits at 0.68 of the panel with the
// reactants' fields under it, so there is 0.32 of headroom and the whole Low to
// High rise has to live in it: measured, 0.25 put High at 1.42 — clean off the
// top — and 0.10 lands Low 0.68, Med 0.80, High 0.98. The Low/Med difference is
// a modest eighth of the panel, and that is the honest most this frame has room
// for while the dip is still the same size as the hump.
let motionHeatShow = 0.10;          // how much of a temperature change lifts the line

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

// WHAT THE MOTION STUB IS DRAWN AT while the gate holds — see drawEnergyGraph,
// "what the motion line is drawn at". Out here so the bars can read it too.
const HELD_TOP = 0.55;        // the hottest held temperature, as a share of the bar

// ── Smoothing ─────────────────────────────────────────────────────────────────

// SMOOTHING THE LINE, which is smoothing the DATA and not the spline.
//
// The spline already has no corners — it is C1 through every landmark by
// construction — so the wiggles left in the line are not a drawing problem.
// They are in the numbers: each landmark is a single snapshot of a noisy world,
// taken at the one frame the reaction crossed that step, so neighbouring
// landmarks disagree by more than the reaction itself moved. Raising the
// spline's tension would only bulge those wiggles, not remove them.
//
// So a Laplacian pass over the landmark heights — each is pulled towards the
// average of its two neighbours — run more times the further the slider goes.
// At 0 the raw landmarks are drawn, which is where this started.
//
// SMOOTHING HARDER MEANS MORE PASSES, NEVER A HEAVIER ONE. The weight per pass
// is fixed at a half, because at a full weight a point is not pulled towards
// its neighbours' average, it is REPLACED by it — the odd and even landmarks
// stop talking to each other and the pass oscillates between two interleaved
// sets instead of diffusing. Measured on a finished water run, the wiggle in
// the line fell 36.7 → 14.0 → 12.2 → 11.6 → 11.0 as the weight was raised, and
// then jumped back to 22.6 at the very top. That last number is the oscillation
// and nothing else, and it is why the slider now buys passes.
//
// The ends are PINNED. The reactants' energy and the energy at the reaction's
// furthest point are both real readings about real states, and smoothing is
// here to take the noise out of the path between them, not to move them.
//
// Heights only, never the x positions: those are the progress levels, and 0.5
// means every molecule is in pieces. That one is not up for averaging.
//
// It cannot break the mirror, either: motion and fields sum to 1 at every
// landmark, and the pass is linear and identical on both, so the smoothed pair
// still sums to 1.
let graphSmooth = 0.35;

const SMOOTH_MAX_PASSES = 20;

const SMOOTH_W = 0.5;

// ── Display options ───────────────────────────────────────────────────────────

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

// TUNING ONLY. Draws the full curve — hump, dip and all — at every
// temperature, so the shape can be dialled in without heating the world first
// and without the gate's flat stub standing in the way. It changes nothing but
// the drawing: the clamp still holds, and nothing reacts that would not have.
let graphAlwaysFull = false;

// THE AXIS IS FIXED FOR THE RUN, and it is the per-atom twin of the bar chart's
// — `barFullKJ` shared out over the atoms in the scene — so switching
// THE AXIS FITS THE CURVE, with a little room either side.
//
// It used to be the per-atom twin of the bar chart's — `barFullKJ` shared out
// over the atoms — which was the right answer while the panel also carried this
// atom's MOTION, about 1,400 kJ/mol against the 100-500 a bond discount comes
// to. With the motion line gone there is nothing left on the panel that needs
// that much room, and an axis sized for it left the whole curve squashed into
// the bottom fifth of the frame.
//
// So the range is taken from the curve itself: its three anchor points and
// wherever the atom is now, padded by `followAxisPad` of the span. The anchors
// are FIXED for a given element in a given reaction — where it starts, free at
// the peak, where it ends up — so the axis does not move while the atom walks
// between them, and the reading stays a reading rather than a frame that
// breathes. Including the live value only ever expands it, and only in the one
// case that can exceed a free atom: stored vibration being shown.
let followAxisPad = 0.15;          // x the span, at each end
