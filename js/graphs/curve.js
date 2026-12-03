// ─── Reaction progress, and the trace along it ───────────────────────────────
// THE X AXIS IS NOT TIME. It was, and a scrolling time trace is the wrong
// picture for this: what the two bars are doing is a reaction, and a reaction's
// natural axis is how far along it is. Reactants on the left, products on the
// right, and the energy hump in between — the diagram every chemistry course
// draws, which this sim happens to produce for free, because `fieldsKJ` really
// does rise as bonds come apart and fall as they go back together.
//
// Progress is in two halves with ALL ATOMS FREE pinned at the middle, because
// that is genuinely the shape of the thing: the recombination gate will not open
// until every molecule has come apart, so the breaking finishes before the
// joining starts.
//
//   LEFT   0 → 0.5   the share of the world's atoms that are loose.
//   RIGHT  0.5 → 1   the share of the products' bonds that have formed.
//
// The left half counts ATOMS rather than break events on purpose: a peel frees
// one, a shatter frees several, a double bond takes two hits, and counting
// atoms gets all of that right without a table of how many breaks a molecule
// is supposed to take. The right half counts bonds for the same reason — every
// bond in the world after the latch is a product bond, since everything was a
// free atom a moment before.
//
// A reaction with no product half simply stops at 0.5. Its curve climbs to the
// peak and ends there, which is the honest picture of a model that knows how to
// take the molecule apart and not yet how to rebuild it. Both reactions here
// have a product half; the case is kept because writing the breaking half first
// is how a reaction gets added.
function reactionProgress() {
  const bodies = world.bodies;
  if (!bodies.length) return 0;
  let atoms = 0, free = 0, bonds = 0;
  for (const b of bodies) {
    atoms += b.els.length;
    bonds += b.bonds.length;
    if (b.els.length === 1) free++;
  }
  if (!atoms) return 0;
  if (!recombLatched) return 0.5 * (free / atoms);
  const target = productBondTarget();
  return target ? 0.5 + 0.5 * Math.min(1, bonds / target) : 0.5;
}

// ONE SAMPLE PER STEP, TAKEN THE FIRST TIME THE REACTION GETS THERE.
//
// Progress moves in steps — an atom comes loose, a bond forms — so the trace is
// a short list of landmarks, not a stream. Each is recorded once, when the
// reaction first reaches it, and never rewritten: the curve is the path the
// reaction took, and a path does not change behind you. Between the landmarks
// the line is drawn as a smooth spline, which is what makes a discrete process
// read as a reaction curve.
//
// Nothing is ever removed, so the drawn curve only grows rightward. When the
// reaction falls back — a water breaks again — the curve stands and the marker
// slides back down it.
// The furthest the reaction has been is just the last landmark in the trace,
// since nothing is ever removed from it — there is no separate high-water mark
// to keep in step.
let progressTrace = [];        // [{ p, motion, fields }], sorted by p
let progressNow   = 0;         // where the reaction is, which can go down
let energyAtSpawn = 1;         // energy at spawn, the 100% line

function resetEnergyTrace() {
  progressTrace = [];
  progressNow = 0;
  energyAtSpawn = Math.max(1e-6, energyOfMotion());
  anchorEnergyTotal();         // the run's constant total
  anchorBarScale();            // and the axis, which the temperature must not move
  anchorCurve();               // ...and the curve the whole run will walk along
  anchorBarAxis();             // ...and the bars' shared scale, which reads the curve
  sampleEnergy();              // the reactants, at x = 0
}

function sampleEnergy() {
  const p = reactionProgress();
  progressNow = p;
  for (const s of progressTrace) if (Math.abs(s.p - p) < 1e-6) return;
  // STORED AS THE BAR'S OWN FRACTION OF ITS CHART, not as kJ/mol. The two are
  // the same picture only while the scale holds still, and it does not: the
  // temperature buttons move `totalKJ` for the whole world at once, so a
  // landmark recorded at Low and one recorded at High are drawn against
  // different scales. Absolute kJ puts a step in the line that is about the
  // thermostat rather than about the reaction. A fraction of the bar's own
  // chart is what "follows the bar chart positions" actually means.
  //
  // The two lines no longer sum to 1, and that is the fixed axis showing
  // through: at Low the pair fills a fraction of the chart and the rest is the
  // room the heat has not taken. The MEASURED pair still sums to the run's
  // total; it is the drawn one that has somewhere left to go.
  const mZero = motionZeroKJ();
  const full  = Math.max(1, barFullKJ - mZero - fieldsZeroKJ);
  const clamp = (v) => Math.max(0, Math.min(1, v));
  progressTrace.push({
    p,
    motion: clamp((motionKJ() - mZero) / full),
    fields: clamp((fieldsKJ() - fieldsZeroKJ) / full),
    mKJ: Math.max(0, motionKJ() - mZero),      // diagnostics only
    fKJ: Math.max(0, fieldsKJ() - fieldsZeroKJ),
  });
  progressTrace.sort((a, b) => a.p - b.p);
}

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

// ─── THE GRAPH'S OWN FIELDS LINE, WHICH IS NOT THE BAR ───────────────────────
// Two dials that move the FIELDS line on the reaction-coordinate graph and
// nothing else. The bar chart, the readouts and every number in the audit go
// on reporting the measured truth; this is the teaching diagram, and a diagram
// is allowed to be drawn to make its point legible.
//
// They are an OFFSET and a TILT, not a pair of endpoints, and that is the whole
// design. Endpoints would have to be hit by rescaling the measured curve
// between them, which means dividing by how far it happens to have moved so
// far — a number that is near zero early in a run and changes as the run goes
// on, so the line would stretch and squash under its own data while you were
// trying to set it. An offset and a tilt are added, never divided by: the hump
// keeps its exact measured shape, and what you set is where the two ends sit.
//
//   drawn(i) = measured(i) + graphFieldsStart + p(i) * graphFieldsDelta
//
// Both are fractions of the chart's height, the same units the trace is stored
// in, because that is what the graph actually draws. Both default to 0, so an
// untouched sim draws exactly what it drew before these existed — a dial whose
// default is not a no-op is a silent change to every screenshot ever taken.
//
// THE TWO DIALS ARE DIFFERENT KINDS OF THING, and are treated differently.
//
// `graphFieldsStart` is a PLACEMENT: it slides the whole fields line up the
// panel and changes the size of nothing on it, so motion is left alone and has
// `motionDrawStart` of its own. Tying the two together leaves no way to place
// either without displacing the other, which is the opposite of what a
// placement dial is for.
//
// `graphFieldsDelta` is a SIZE: how much lower the products are drawn than the
// reactants. The total is a constant, so that is also how much HIGHER motion
// ends than it started, and it is drawn on both — see fieldsDropOffset.
//
// One consequence, from the placement dials alone: off zero the two drawn
// lines no longer sum to 1. The measured pair still does, and the bars and the
// percentages still report it.
// WHAT THE BARRIER IS DRAWN AT.
//
// The hump is what the BONDS cost — how far energy in fields climbs from the
// reactants to every atom free. What a reaction actually has to clear is that
// lowered by whatever cheaper route it has, and `reactionActivation()` is that
// number and nothing else. So the drawn bar is the hump in proportion to it:
// full height for a reaction taking the plain road, and a third of it for one
// that is not.
//
// THE CATALYST IS NEVER NAMED ON SCREEN. What there is to notice is that one
// reaction goes at a temperature its bonds say it should not; what is doing
// that is the next question, and not one this panel answers.
//
// It is also what makes the drawing agree with the world. Measured, hydrazine's
// bare hump is 5,181 against 3,603 of motion at MED — the bar uncleared while
// the reaction plainly runs. Lowered, it is 1,781, cleared at MED and not at
// LOW, which is exactly when it goes.
const ACTIVATION_UNCATALYSED = 1.6;   // what hydrogen and methane both ship at
function drawnBarrierKJ() {
  return (curveFreeKJ - curveReactKJ) *
         (reactionActivation() / ACTIVATION_UNCATALYSED);
}

// Dialled in against the picture, which is what these are for.
let graphFieldsStart = 0.25;  // where the fields line begins, +/- of the chart
let graphFieldsDelta = -0.10; // how much it has moved by the far end
let motionDrawStart  = 0;     // the MOTION line's own placement, independent

// ...AND A REACTION MAY PLACE IT PER TEMPERATURE. This is the one dial that
// needs that, because it is the only one whose line MOVES with the heat: the
// fields curve is the same shape at every temperature, while the KE line
// climbs through the frame, so where it needs nudging is a question with a
// different answer at LOW than at HIGH. `motionStartAt: { high: -0.10 }` is
// read by the BUTTON, not by `tempCurrent`, so it takes effect on the press
// rather than drifting in over the ramp.
function reactionMotionStart() {
  const m = currentReaction().motionStartAt;
  const v = m && m[tempLevel];
  return v == null ? motionDrawStart : v;
}

// A REACTION MAY ADD A TILT OF ITS OWN, on top of the two dials.
//
// This exists for hydrazine and the reason is worth stating plainly, because it
// is a drawn exaggeration and those have to be declared. Its drop is honest and
// small: 452 kJ/mol against a hump of 5,181, because a rearrangement has to
// break every bond it owns to gain a little, where a combustion breaks a few to
// gain a lot. Measured as a share of the panel that is 3.8% against water's
// 15.3% — four pixels, which is not a reading.
//
// The share is also SCALE-INVARIANT: raising the amount scales the drop and the
// hump together and the fitted axis cancels both, so there is no honest spawn
// that makes it bigger. Only the drawing can.
//
// So hydrazine is drawn with its product end pushed down by 5% of the panel,
// which takes the drop to about 9% — plainly visible, and still plainly less
// than water's 15%, so the ORDERING survives. The bars, the percentages and
// every number in the audit are untouched; this moves pixels on one line.
// THE DIFFERENCE IS MOVED AT THE PRODUCT END, NOT AS A TILT OF THE WHOLE LINE.
//
// It used to ramp from the first point, `p * delta`, which moves the PEAK by
// half of whatever it moves the products by — and the peak is the activation
// energy, which is also the motion dip and also the dotted bar. Setting the
// drop would quietly have changed the hump out from under the three readings
// that have to stay equal. Held off until the midpoint, the dial does exactly
// one thing: how far the products sit below the reactants.
// THE DROP IS A SIZE, SO IT MIRRORS. THE PLACEMENT IS NOT, SO IT DOES NOT.
//
// That is the whole division between the two dials, and it is why one of them
// moves the motion line and the other leaves it alone. A drop is a quantity on
// the curve — how much lower the products are than the reactants — and the
// total is a constant, so every kJ the fields line ends below where it started
// is a kJ the motion line ends ABOVE where it started. Drawing a drop on one
// line and not the other would say the energy went nowhere. The start is the
// opposite kind of thing: sliding a whole line up the panel changes the size
// of nothing on it, so each line is free to be placed where it reads best.
// A REACTION STATES ITS DROP OUTRIGHT, it does not nudge a global one. It used
// to be `graphTilt`, added on top of `graphFieldsDelta` — which meant a
// reaction wanting LESS drop than the default had to carry a POSITIVE number
// to get a negative result, and the figure in the table was never the figure
// on the screen. `graphFieldsDelta` is now just the default for a reaction
// that names none.
function reactionFieldsDrop() {
  const d = currentReaction().fieldsDrop;
  return d == null ? graphFieldsDelta : d;
}
function fieldsDropOffset(p) {
  return reactionFieldsDrop() * Math.max(0, (p - 0.5) * 2);
}
// THE START IS PER REACTION TOO, like the drop and the motion placement:
// `graphFieldsStart` is the default for a reaction that names none.
function reactionFieldsStart() {
  const f = currentReaction().fieldsStart;
  return f == null ? graphFieldsStart : f;
}
function fieldsDrawOffset(p) { return reactionFieldsStart() + fieldsDropOffset(p) - graphFieldsLift(); }
// What raising SB_FREE_ATOM above GRAPH_FREE_ATOM added to every fields value,
// as a share of the graph — taken back off so the fields line sits where it was
// tuned. The motion line needs nothing: it is the total less fields, and the
// constant cancels out of it.
function graphFieldsLift() {
  const lift = curveFreeKJ * (1 - GRAPH_FREE_ATOM / SB_FREE_ATOM);
  return lift / graphAxisTopKJ();
}
const SMOOTH_MAX_PASSES = 20;
const SMOOTH_W = 0.5;

function smoothedSeries(key) {
  const v = progressTrace.map(s => s[key]);
  if (v.length < 3 || graphSmooth <= 0) return v;
  const total = Math.max(0, graphSmooth) * SMOOTH_MAX_PASSES;
  const whole = Math.floor(total);
  for (let pass = 0; pass <= whole; pass++) {
    // The last one is a PART pass, so the slider slides instead of clicking
    // from one whole pass to the next.
    const w = SMOOTH_W * (pass < whole ? 1 : total - whole);
    if (w <= 0) break;
    const was = v.slice();
    for (let i = 1; i < v.length - 1; i++) {
      v[i] = was[i] + w * ((was[i - 1] + was[i + 1]) / 2 - was[i]);
    }
  }
  return v;
}

// The drawn height at some progress, interpolated between landmarks when a step
// was jumped over — a shatter can free three atoms at once, so the level between
// them was never visited and has nothing recorded at it. Reads the smoothed
// heights, so the marker sits on the line rather than beside it.
function traceAt(vals, p) {
  const T = progressTrace;
  if (!T.length || !vals.length) return 0;
  if (p <= T[0].p) return vals[0];
  if (p >= T[T.length - 1].p) return vals[vals.length - 1];
  for (let i = 0; i < T.length - 1; i++) {
    if (p >= T[i].p && p <= T[i + 1].p) {
      const span = T[i + 1].p - T[i].p;
      const f = span > 1e-9 ? (p - T[i].p) / span : 0;
      return vals[i] + f * (vals[i + 1] - vals[i]);
    }
  }
  return vals[vals.length - 1];
}

// A Catmull-Rom spline laid down as beziers: the curve passes through every
// landmark and has no corner at any of them, which is the whole point —
// the reaction moves in steps and the line that shows it should not look like
// it does. Tension is the standard 1/6, and the end segments reuse their own
// endpoint for the missing neighbour so the curve starts and ends cleanly.
// A SPLINE THAT CANNOT OVERSHOOT ITS OWN DATA.
//
// This was a uniform Catmull-Rom: the tangent at each point taken as
// (next - previous) / 6, with no regard for how far apart in x the points
// actually are. That is fine for evenly spaced samples and these are not —
// landmarks land at whatever progress the reaction happened to reach, so two
// can be a pixel apart and the next two a third of the chart apart. Given
// that, a uniform tangent is far too long for the short intervals, and the
// curve bulges past the points it is supposed to pass through: the little
// hooks and ledges that appeared near the leading end of the line, where the
// landmarks bunch up.
//
// Fritsch-Carlson instead. Each tangent is the weighted harmonic mean of the
// two neighbouring secant slopes, which is zero whenever the data turns and
// never steep enough to leave the interval it is in. The curve is therefore
// monotone wherever the data is, passes through every point, and — this is the
// one that matters for the shelves — a run of equal values is drawn perfectly
// flat instead of rippling between them.
// The tangents, Fritsch-Carlson, shared by the drawing and by `splineYAt` so
// the two cannot describe different curves.
function splineTangents(pts) {
  const n = pts.length, dx = [], m = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1].x - pts[i].x;
    m[i]  = dx[i] !== 0 ? (pts[i + 1].y - pts[i].y) / dx[i] : 0;
  }
  const t = new Array(n);
  t[0] = m[0];
  t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) {
    // A turning point, or a flat on either side, gets a flat tangent — that is
    // what stops the curve sailing past a peak and coming back.
    if (m[i - 1] * m[i] <= 0) { t[i] = 0; continue; }
    const w1 = 2 * dx[i] + dx[i - 1];
    const w2 = dx[i] + 2 * dx[i - 1];
    t[i] = (w1 + w2) / (w1 / m[i - 1] + w2 / m[i]);
  }
  return { dx, t };
}

function splineThrough(ctx, pts) {
  ctx.moveTo(pts[0].x, pts[0].y);
  const n = pts.length;
  if (n === 2) { ctx.lineTo(pts[1].x, pts[1].y); return; }

  const { dx, t } = splineTangents(pts);
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i];
    ctx.bezierCurveTo(
      pts[i].x + h / 3,     pts[i].y + t[i] * h / 3,
      pts[i + 1].x - h / 3, pts[i + 1].y - t[i + 1] * h / 3,
      pts[i + 1].x, pts[i + 1].y);
  }
}

// WHERE THAT CURVE IS AT ONE x, exactly. A bezier laid down with control
// points at ±h/3 and slopes t IS the cubic Hermite on that interval, so
// evaluating the Hermite does not approximate the drawn line — it reads it.
// Outside the ends it clamps, which is what a flat shelf does anyway.
function splineYAt(pts, x) {
  const n = pts.length;
  if (!n) return 0;
  if (n === 1 || x <= pts[0].x) return pts[0].y;
  if (x >= pts[n - 1].x) return pts[n - 1].y;
  let i = 0;
  while (i < n - 2 && x > pts[i + 1].x) i++;
  const h = pts[i + 1].x - pts[i].x;
  if (h === 0) return pts[i].y;
  if (n === 2) return pts[0].y + (pts[1].y - pts[0].y) * (x - pts[0].x) / h;
  const { t } = splineTangents(pts);
  const s = (x - pts[i].x) / h, s2 = s * s, s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * pts[i].y
       + (s3 - 2 * s2 + s) * h * t[i]
       + (-2 * s3 + 3 * s2) * pts[i + 1].y
       + (s3 - s2) * h * t[i + 1];
}
