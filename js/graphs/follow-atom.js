// ─── FOLLOW ONE ATOM ─────────────────────────────────────────────────────────
//
// Click an atom and the panel stops being about the world and starts being
// about that atom: where IT is between reactant and product, and what it is
// carrying. Dev toggle, in ACTIVE.
//
// IT IS NOT A TIME TRACE. The world's graph is a path — landmarks recorded as
// the reaction passes them, never rewritten. This one has no path at all: the
// atom's own fields energy says where on the reactant-to-product axis it is,
// and the marker JUMPS there the moment a bond forms or goes. There is nothing
// in between to draw, because for one atom there is nothing in between: it is
// bonded or it is not.
let followOn    = true;    // the dev toggle — ships ON
let followUid   = 0;       // which atom, by its own uid; 0 = none picked
let followGlow  = 1.3;     // how brightly the followed atom is lit


function reactionsOn() { return !bondTab.on && !sandbox.on; }

// The atom, wherever it has ended up. Every body in the world is searched, not
// a remembered one, because the body it was in a second ago may not exist: this
// is the whole reason atoms carry a uid. Returns null once it is picked up by
// nothing, which is what a respawn looks like from here.
function followTarget() {
  if (!followOn || !followUid || !reactionsOn()) return null;
  for (const b of world.bodies) {
    const i = b.atoms.findIndex(at => at.uid === followUid);
    if (i >= 0) {
      const p = bodyAtoms(b)[i];
      return { body: b, i, x: p.x, y: p.y, el: p.el, bodyId: b.id, z: 0 };
    }
  }
  return null;
}

// ONE ATOM'S SHARE OF THE FIELDS, by exactly the reckoning `fieldsKJ` uses for
// the world: a free atom carries SB_FREE_ATOM and each bond discounts its
// dissociation energy. A bond belongs to two atoms, so each is charged HALF of
// it — which is what makes the per-atom numbers add back up to the world's.
// The molecule's stored vibration is split evenly across its atoms for the same
// reason, and is counted only when the display is allowed to know about it.
function atomFieldsKJ(body, i) {
  let e = SB_FREE_ATOM, n = 0;
  for (const bd of body.bonds) {
    if (bd[0] !== i && bd[1] !== i) continue;
    e -= bondEnergyOf(body, bd) / 2;
    n++;
  }
  if (n && vibVisible()) e += body.vib * doseUnit() * kjPerSim() / body.els.length;
  return e;
}

// ...and its motion. `pointVel` is the velocity that atom actually has — the
// body's drift plus what the spin contributes at its offset — so a tumbling
// molecule's outer atoms read faster than its centre, which is true. The
// display boost is divided back out, the same correction `trueMotionEnergy`
// makes, so this number does not move when the drawing is retuned.
function atomMotionKJ(body, i) {
  const at = body.atoms[i];
  const ca = Math.cos(body.angle), sa = Math.sin(body.angle);
  const rx = at.lx * ca - at.ly * sa, ry = at.lx * sa + at.ly * ca;
  const [vx, vy] = pointVel(body, rx, ry);
  const s = displayBoost(body);
  return 0.5 * at.m * (vx * vx + vy * vy) / (s * s) * kjPerSim();
}

// The same per-atom reckoning applied to a SPECIES rather than to a body in the
// world: what an atom of this element carries once it is sitting in this
// molecule. These are the two ends of the axis — where the atom started and
// where it is going — and they come off the same tables the molecules
// themselves are built from, so nothing here has to be written down twice.
function speciesAtomFieldsKJ(els, el) {
  const idx = els.indexOf(el);
  if (idx < 0) return null;
  let e = SB_FREE_ATOM;
  for (const bd of moleculeBonds(els)) {
    if (bd[0] !== idx && bd[1] !== idx) continue;
    const a = els[bd[0]], c = els[bd[1]];
    e -= (bd[2] ? bondDFor(a, c, bd[2]) : bondEnergy(a, c)) / 2;
  }
  return e;
}

function reactantSpeciesList() {
  const u = currentReaction().composition;
  return Object.keys(u).filter(k => (u[k] || 0) > 0 && SPECIES[k]).map(k => SPECIES[k].els);
}
function productSpeciesList() {
  return (currentReaction().products || []).map(k => JOIN_STEPS[k]).filter(Boolean);
}

function reactantLevelKJ(el) {
  for (const els of reactantSpeciesList()) {
    const v = speciesAtomFieldsKJ(els, el);
    if (v != null) return v;
  }
  return null;
}
// The product this atom is actually in, when it is in one — an O can end up in
// a water or in a CO2 and those are different depths — and otherwise the
// deepest product that could take it, which is where it is headed.
function productLevelKJ(el, bodyEls) {
  const here = speciesKey(bodyEls);
  let best = null;
  for (const els of productSpeciesList()) {
    const v = speciesAtomFieldsKJ(els, el);
    if (v == null) continue;
    if (speciesKey(els) === here) return v;
    if (best == null || v < best) best = v;
  }
  return best;
}

// WHICH HALF OF THE AXIS, decided by the bonds the atom is actually holding
// rather than by what molecule it is in. A bond type that appears in one of the
// reaction's reactants is reactant-side; one that appears in a product is
// product-side. That is what gets an INTERMEDIATE right, and intermediates are
// most of the interesting part of a run: the H in an OH is in a finished O-H
// bond, so it belongs on the product side even though OH is not a product, and
// an O still in an O2 belongs on the reactant side even once half the world has
// moved on. Weighted by bond energy, so a carbon part-way through combustion —
// two H left and an O arrived — lands where the balance of its bonds puts it.
function pairInSpeciesList(list, elA, elB) {
  for (const els of list) {
    for (const bd of moleculeBonds(els)) {
      const a = els[bd[0]], c = els[bd[1]];
      if ((a === elA && c === elB) || (a === elB && c === elA)) return true;
    }
  }
  return false;
}
function atomSideWeight(body, i) {
  const R = reactantSpeciesList(), P = productSpeciesList();
  // A WHOLE REACTANT OR PRODUCT IS THAT, whatever its bonds look like. Bond
  // types are shared between the two sides — hydrazine's N–H is also
  // ammonia's, and its N–N matched N2 — so the bond count put an N in an
  // untouched N2H4 three-quarters of the way to the products before anything
  // had happened. The bond count is for intermediates, which are neither.
  const key = speciesKey(body.els);
  if (R.some(els => speciesKey(els) === key)) return -1;
  if (P.some(els => speciesKey(els) === key)) return 1;
  let w = 0;
  for (const bd of body.bonds) {
    if (bd[0] !== i && bd[1] !== i) continue;
    const other = bd[0] === i ? bd[1] : bd[0];
    const elA = body.atoms[i].el, elB = body.atoms[other].el;
    const D = bondEnergyOf(body, bd);
    if (pairInSpeciesList(P, elA, elB)) w += D;
    else if (pairInSpeciesList(R, elA, elB)) w -= D;
  }
  return w;
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));

// WHERE ON THE AXIS, from the energy and nothing else. A free atom carries the
// most it can and sits at the peak, 0.5, which is exactly where the world's own
// axis puts ALL ATOMS FREE — so the two graphs agree about the middle. From
// there each half is linear in how much of its own bonding it has done.
function followProgress(t) {
  const body = t.body, i = t.i, el = body.atoms[i].el;
  if (!body.bonds.some(bd => bd[0] === i || bd[1] === i)) return 0.5;
  const E = atomFieldsKJ(body, i);
  const FREE = SB_FREE_ATOM;
  const side = atomSideWeight(body, i);
  const ref = side > 0 ? productLevelKJ(el, body.els) : reactantLevelKJ(el);
  if (ref == null || ref >= FREE) return 0.5;
  const done = clamp01((FREE - E) / (FREE - ref));
  return side > 0 ? 0.5 + 0.5 * done : 0.5 - 0.5 * done;
}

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

// ONE SCALE FOR ENERGY IN FIELDS, used by the line graph and by the bar.
//
// The fields bar was drawn against the run's whole total — motion included —
// and motion is most of it, so at Low the fields bar filled about a seventh of
// the chart and the fields LINE was a nearly flat thing along the bottom of the
// panel. Neither was wrong and neither was legible.
//
// So fields gets an axis of its own, fitted to the curve it actually draws:
// the lowest and highest the run has been, padded. The LINE and the BAR read
// the same numbers off the same range, so a bar half way up and a line half way
// up mean the same thing — which is the whole reason to share it.
//
// THE CONSEQUENCE, and it is a real one: the two bars no longer share a scale,
// so they no longer sum to the chart and you can no longer read one going up as
// the other comes down. The panel says so under its title.
