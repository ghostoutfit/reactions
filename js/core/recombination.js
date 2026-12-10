// ─── Recombination ────────────────────────────────────────────────────────────
// Atoms find each other again and make WATER, which is the reaction this whole
// sim is pointed at: 2 H2 + O2 -> 2 H2O, and now you can watch the second half
// of it instead of just the pulling-apart.
//
// IT ONLY STARTS ONCE EVERY ORIGINAL MOLECULE HAS COME APART. Until then the
// scene is about breaking bonds, and letting a stray H latch onto an O while
// three H2 are still intact would muddle the two halves. The condition is
// latched the first frame it is true — forming the first OH makes it false
// again, and the gate must not slam behind it.
//
// Only the two steps towards water pull on each other:
//     H + O  -> OH          OH + H -> H2O
// Not H + H, not O + O. Hydrogen and oxygen going back to H2 and O2 is the
// reaction running backwards, and there is nothing to see in it.
// DISTANCES ARE IN CONTACT WIDTHS, NOT BOND LENGTHS, and that is not a detail:
// a bond is 0.72 of the two radii summed, so bonded atoms OVERLAP, and the
// collision solver — which treats them as hard spheres right up until they are
// one body — will not let them anywhere near that. An O and an H touch at 68 px
// and their bond is 49 px, so waiting for bond length meant waiting forever.
// Capture therefore happens ON CONTACT: a slow enough touch sticks instead of
// bouncing, and the molecule's own geometry then pulls them to 49.
let recombineOn   = true;     // dev toggle
// Where the pull starts, in contact widths. It was 1.6 — about two atom radii,
// close enough that a pair was already touching by the time anything acted on
// them, so the attraction was real but invisible. 3.0 is roughly a whole atom
// of clear space between them, far enough to watch two atoms steer into each
// other and far short of the grabbing-across-the-box that the top of the
// slider's range allows.
//
// It does NOT make them join sooner, and the block below says why at length.
// What it buys is that the pull can be seen at all, and that `recombAlign`
// starts turning each open slot towards its partner earlier, so the pair
// arrives already shaped like the molecule it is about to be.
//
// Measured across 1.6, 3, 5 and 8, a water run at High: completion times
// indistinguishable (35.3, 47.3, 19.8, 63.8 s — that is the spread of the
// reaction, not of the reach), `totalKJ` drift exactly 0 at every one, and the
// tumble essentially untouched (mean |spin| 4.81 -> 4.12, bodies held facing a
// partner 0.1% -> 1.6% of the time). A wider well is a wider well, not free
// energy and not a seized-up scene.
let recombRange   = 3.0;      // x contact width: where the pull starts
let recombPull    = 420;      // force, px/s^2 x mass=1; an H feels it 16x an O
const RECOMB_SNAP = 1.03;     // x contact width: close enough to stick

// ── WIDENING THE REACH DOES NOTHING, and here is the arithmetic ──────────────
// This was tried, built and measured, and it is written down because the idea
// is an obvious one and will occur to the next person too.
//
// The thought: `recombRange` is about two atom radii, so the end of a run is a
// random walk and the last pair takes as long as it takes. Let the reach grow
// as the candidate pairs run out — three times as far with one pair left,
// three times the capture width, three times the rate — and leave a crowded
// box untouched. Measured over 14 runs of a world holding nothing but the
// final H and OH: 12.7 s at the normal reach, 18.9 s at three times it. No
// effect, and if anything the wrong sign.
//
// The reason is that the pull is nowhere near strong enough to bend anything.
// Its well is F x R deep: 420 x 109 px is about 46,000, against a relative
// kinetic energy at High of about 776,000. The well is SIX PER CENT of the
// energy of the thing crossing it, so a pair that was going to miss still
// misses — a wider reach buys more approaches and no more contacts. Capture
// here is geometric: the two sites have to actually touch.
//
// Nor does a deeper well help, and that is worth knowing too. A conservative
// well hands back on the way in exactly what it takes on the way out, so a
// deeper one simply delivers the pair to contact going FASTER, straight into
// the capture test. Two bodies cannot be bound by attraction alone; what binds
// them is the bond having somewhere to put the energy, which is the allowance
// the capture test already gives them.
//
// So the only lever on the endgame that can work is the capture test itself —
// see the closing-speed test down in stepRecombination — and after that, the
// density of the box, which is a question about how many molecules are in it
// and not about recombination at all.

// HOW THE JOIN LOOKS, which is a separate question from when it happens.
//
// Capture is on contact and the bond is shorter than contact — an O and an H
// touch at 68 px and bond at 49 — so the atoms have ~19 px to travel at the
// instant they stick. Teleporting them there is the jump. `joinFormSec` is how
// long they take to slide in instead.
//
// `recombAlign` turns a molecule that already has a bond so its open slot faces
// whatever is coming: the little rotation that makes the collision land where
// the geometry wants it. It is KINEMATIC — the body's `spin` is untouched and
// only its drawn rotation is redirected while the pull is acting, so a pair that
// drifts apart again resumes the tumble it had and nothing has leaked. Treat it
// the same way as the water pivot: the mechanics are nudged so the picture reads.
//
// `joinVibCap` is how much of the released bond energy may be parked in the new
// bond as vibration, as a fraction of what would break it. Under 1 by a margin:
// a freshly made OH that is holding its whole bond energy is one ordinary
// collision from coming apart again, and the reaction would never reach water.
let joinFormSec = 0.18;       // seconds for the atoms to slide into the shape
// 32 rad/s is measured, not guessed. The angle between an OH's open slot and
// the hydrogen arriving at it, over ten 90 s runs — 40 water joins — each:
//     off   35.4 deg mean, 80.7 worst (6 runs)
//     14     8.4 / 38.2 (6 runs)       20   5.6 / 44.7
//     32     3.7 /  9.2  <- this       40   5.7 / 72.7
//     60     3.3 /  7.2
// The mean is flat for anything past about 20 and the worst case is noise: it
// is the occasional hydrogen that enters the range already touching, which has
// no time to be turned towards whatever the rate. So the rate is chosen on how
// it LOOKS instead — at 32 a full 104 degree turn takes 57 ms, three and a half
// frames, which reads as a molecule turning. At 60 it is under two frames and
// the turn is no more visible than the jump it replaced.
//
// Every one of those 46 runs still ended with four waters, so none of this
// costs the reaction anything.
let recombAlign = 32;         // rad/s a molecule may turn to present its slot
let joinVibCap  = 0.4;        // x break threshold: the glow a new bond may hold

// Which atom of a body is the one that would do the bonding: the oxygen if it
// has one (it has a slot free, being in an OH), otherwise its only atom.
// WHICH ATOM THE NEXT BOND LANDS ON, read off the valence rather than named.
//
// This used to be "find the O, else atom 0", which was right for every join
// water needs — a free H joins at its only atom, an OH joins at its oxygen —
// and wrong the moment a CO wants another oxygen, because the O is exactly the
// atom that has no room left. So the site is now THE ATOM WITH A FREE SLOT:
// its valence less the bond orders already on it. That gives the same answer it
// always gave for H, O and OH, and the right one for CO.
//
// Ties go to the lowest index, which never arises in practice: every
// intermediate here (H, O, C, OH, CO) has exactly one open atom.
function recombSite(b) {
  const used = b.atoms.map(() => 0);
  for (const bd of b.bonds) {
    const o = bondOrderOf(b, bd);
    used[bd[0]] += o; used[bd[1]] += o;
  }
  const free = b.atoms.findIndex((at, i) => used[i] < (VALENCE_SLOTS[at.el] || 0));
  return free >= 0 ? free : 0;
}

// What a and b would make together, or null if they would make nothing.
//
// THE WHOLE REACTION IS THIS TABLE. Each entry is the sorted elements of the
// two bodies on the left and the product's atom order on the right, and the
// product's order is what `moleculeShape` is keyed by — so 'COO' must come back
// as O,C,O to find `MOLECULE_SHAPES.OCO`, not as C,O,O.
//
// Combustion goes through two intermediates, one per product, and they are the
// reason this is a table of steps rather than of reactions: CO is the half-built
// CO2 exactly as OH is the half-built water. Two atoms meet, then a third joins
// what they made.
//
// What is NOT here matters as much as what is. There is no 'HH', so free
// hydrogens never make an H2 again; no 'OO', so the oxygen the reaction is
// spending cannot go back into an O2; no 'CH', so a stray H cannot start
// rebuilding the methane the world has just taken apart. The products are the
// only things that can be built, which is what makes the reaction run forwards.
const JOIN_STEPS = {
  HO:  ['O', 'H'],            // -> OH, the half-built water
  HHO: ['H', 'O', 'H'],       // -> H2O
  CO:  ['C', 'O'],            // -> CO, the half-built carbon dioxide
  COO: ['O', 'C', 'O'],       // -> CO2
  NN:  ['N', 'N'],            // -> N2, triple-bonded; see MOLECULE_SHAPES.NN
  HH:  ['H', 'H'],            // -> H2, and ONLY where H2 is a product
  // Ammonia is built one hydrogen at a time, the way water is: three steps
  // rather than water's two, because it has three to collect. NH and NH2 carry
  // no shape of their own and do not need one — a two-atom body is a row and a
  // three-atom body opens about its middle, which is what both of them are.
  HN:   ['N', 'H'],           // -> NH,  the first hydrogen on
  HHN:  ['N', 'H', 'H'],      // -> NH2, the second
  HHHN: ['N', 'H', 'H', 'H'], // -> NH3, and MOLECULE_SHAPES.NHHH has its fan
};
// WHICH OF THEM THIS REACTION MAY BUILD, which used to be the whole table.
//
// "What is not in the table matters as much as what is": no HH meant free
// hydrogens could never make an H2 again, which is what keeps the water
// reaction running forwards. Ammonia breaks that by making H2 its product, so
// the rule cannot be a property of the table any more — it is a property of
// the reaction, and each one names the steps it is allowed. A reaction that
// names none falls back to every step, which is what the two original
// reactions did before this existed.
function reactionSteps() {
  const st = currentReaction().steps;
  return st && st.length ? st : Object.keys(JOIN_STEPS);
}
function joinEls(a, b) {
  const n = [...a.els, ...b.els].sort().join('');
  if (!JOIN_STEPS[n] || !reactionSteps().includes(n)) return null;
  return JOIN_STEPS[n].slice();
}

// WHAT A JOIN IS WORTH, kJ/mol: the bonds the product holds less the bonds the
// two pieces brought. Exact for every step by construction, and the same number
// `fieldsKJ` will see a frame later — which is the point, because the two used
// to be allowed to differ.
//
// It replaces `bondEnergy(siteA.el, siteB.el)`, a lookup in the element-pair
// table, which answers 358 for any C and O and so priced a forming C=O at less
// than half the 799 the bar chart was about to count. For an O–H the two agree
// exactly, so water's numbers do not move.
function elsBondEnergyKJ(els) {
  return moleculeBonds(els).reduce((t, bd) => {
    const x = els[bd[0]], y = els[bd[1]];
    return t + (bd[2] ? bondDFor(x, y, bd[2]) : bondEnergy(x, y));
  }, 0);
}
function bodyBondEnergyKJ(b) {
  return b.bonds.reduce((t, bd) => t + bondEnergyOf(b, bd), 0);
}
function joinReleaseKJ(a, b, els) {
  return elsBondEnergyKJ(els) - bodyBondEnergyKJ(a) - bodyBondEnergyKJ(b);
}

// ─── Oxygen is the thing there is not enough of ──────────────────────────────
//
// Combustion is the first reaction here where two products compete for the same
// atom, and a purely local rule deadlocks on it. Burning two methanes gives
// 2 C, 8 H and 8 O, which has to come out as 2 CO2 and 4 H2O — four oxygens to
// the carbons, four to the waters. But nothing stops the first eight meetings
// all being an H and an O: that makes eight OH, uses every hydrogen and every
// oxygen in the world, and leaves two carbons with nothing left to bond to and
// eight hydroxyls that can never finish. The run stops dead at 8 OH + 2 C.
// (Measured before this rule existed, and it is not a rare case — it is what
// happens, because there are four times as many H's and O's as C's.)
//
// So the oxygen a carbon still needs is RESERVED. A free O may not start an OH
// while the carbons in the world are still short, which is a local rule for a
// global shortage — and it is also the physics it stands in for: a C=O is 799
// and an O–H is 463, so the oxygen that has a carbon available really does have
// somewhere better to be. Nothing else is scheduled; every other meeting is
// still whoever happens to collide.
//
// A carbon-starved spawn (more C than the O can feed) simply reserves
// everything, the carbons take what oxygen there is, and the leftover hydrogens
// stay free — which is what an oxygen-starved burn actually does.
function oxygenReservedForCarbon() {
  let need = 0;
  for (const b of world.bodies) {
    if (!b.els.includes('C')) continue;
    need += 2 - b.els.filter(e => e === 'O').length;   // CO2 takes two
  }
  return Math.max(0, need);
}
// The H + O -> OH step specifically: the only join that spends a free oxygen on
// something other than a carbon. OH + H -> H2O spends no oxygen, so a water
// that has already started always finishes.
function startsAnOH(a, b) {
  return [...a.els, ...b.els].sort().join('') === 'HO';
}

// THE SAME SHORTAGE AGAIN, in nitrogen. 3 N2H4 comes apart into 6 N and 12 H,
// which has to end as 4 NH3 and 1 N2 — four of the nitrogens to the ammonias,
// two to the N2. Nothing local stops the first three meetings all being N + N:
// that makes three N2, which cannot break, and strands all twelve hydrogens
// with nothing to bond to.
//
// So a free N the ammonias still need may not start an N2. How many they need
// is read off the ATOM INVENTORY rather than from the reaction's own numbers —
// every three hydrogens in the world want one nitrogen, which is the whole of
// the stoichiometry and cannot drift out of step with the composition.
//
// It is also the physics it stands in for: this is where the energy is. An N≡N
// is 941 against three N–H at 1,173, so the nitrogen really does have somewhere
// better to be until the hydrogen is served.
// THE SHORTAGE CUTS BOTH WAYS, which took a stalled run to find out.
//
// `want` is how many ammonias the HYDROGEN can feed: every three hydrogens in
// the world want one nitrogen, which is the whole of the stoichiometry and
// cannot drift out of step with the composition. `started` is how many are
// already under way.
function ammoniaCensus() {
  let H = 0, started = 0;
  for (const b of world.bodies) {
    for (const e of b.els) if (e === 'H') H++;
    if (b.els.includes('N') && b.els.includes('H')) started++;
  }
  return { want: Math.floor(H / 3), started };
}

function ammoniaIsAProduct() {
  const prods = currentReaction().products;
  return !!prods && prods.includes('HHHN');
}

// N + N -> N2 is the only join that spends a free nitrogen on something other
// than an ammonia, so a nitrogen the ammonias still need may not start one.
// Without this the first three meetings can all be N + N: three N2, which
// cannot break, and twelve hydrogens stranded with nothing to bond to.
function startsAnNN(a, b) {
  return [...a.els, ...b.els].sort().join('') === 'NN';
}

// ...AND THE OTHER WAY. Capping N2 alone is not enough: nothing stopped all
// SIX nitrogens each starting an ammonia when the hydrogen can only feed four.
// Measured, that is exactly what happened — a run stalled at 0.962 holding
// 3 NH3 and 3 NH, every nitrogen committed, none left to pair, and the last
// hydrogens nowhere to go. So once `want` ammonias are under way a free
// nitrogen has to wait and become the N2 instead.
function startsAnNH(a, b) {
  return [...a.els, ...b.els].sort().join('') === 'HN';
}

function siteWorldPos(b, i) {
  const ca = Math.cos(b.angle), sa = Math.sin(b.angle), at = b.atoms[i];
  return [b.x + at.lx * ca - at.ly * sa, b.y + at.lx * sa + at.ly * ca];
}

function bodyKE(b) {
  return 0.5 * b.mass * (b.vx * b.vx + b.vy * b.vy)
       + 0.5 * b.inertia * b.spin * b.spin;
}

// Where a body's free bonding slot should point, in its OWN frame: the direction
// the incoming atom has to arrive from for the product's shape to fit without
// anything else having to move. An OH's oxygen already holds one hydrogen, so
// the slot is water's bond angle round from it — either way round, and the
// caller takes whichever is the shorter turn.
//
// A lone atom gets nothing: an H + O makes a straight molecule, so every
// orientation fits it equally and there is nothing to turn.
function slotLocalDirs(b) {
  if (b.atoms.length < 2) return null;
  const s = recombSite(b);
  let ax = 0, ay = 0;
  for (const [i, k] of b.bonds) {
    const other = i === s ? k : k === s ? i : -1;
    if (other < 0) continue;
    ax += b.atoms[other].lx - b.atoms[s].lx;
    ay += b.atoms[other].ly - b.atoms[s].ly;
  }
  if (!ax && !ay) return null;
  const base = Math.atan2(ay, ax);
  return [base + H2O_ANGLE, base - H2O_ANGLE];
}

// The body angle that would have that slot facing `worldDir`, picking the one of
// the two that is the shorter turn from where the body is now.
// THE CHOSEN SLOT IS LATCHED, with hysteresis. A water's oxygen has two slots
// and "whichever is the shorter turn" flips between them as the pair drifts
// round each other — so the target would teleport by a bond angle and the turn
// would snap after it. Measured before this: 13.9 rad/s of honest turning with
// 19 rad/s of jump on the frames it changed its mind. Once a slot is picked it
// is kept unless the other is better by ALIGN_SWITCH, which is most of a right
// angle and far more than the wobble that caused the flapping.
const ALIGN_SWITCH = 1.2;     // rad the other slot must beat it by
function alignTarget(b, worldDir) {
  const dirs = slotLocalDirs(b);
  if (!dirs) return null;
  const away = (th) =>
    Math.abs(Math.atan2(Math.sin(th - b.angle), Math.cos(th - b.angle)));
  const d0 = away(worldDir - dirs[0]), d1 = away(worldDir - dirs[1]);
  let pick = b.alignSlot;
  if (pick !== 0 && pick !== 1) pick = d0 <= d1 ? 0 : 1;
  else {
    const mine = pick === 0 ? d0 : d1, other = pick === 0 ? d1 : d0;
    if (other < mine - ALIGN_SWITCH) pick = 1 - pick;
  }
  b.alignSlot = pick;
  return worldDir - dirs[pick];
}

// WHERE THE NEW MOLECULE GOES: the placement that moves the atoms least.
//
// The angle used to come from the line between the two bonding sites, which is
// right for nothing. For an H + O the product's local O->H runs along +x, so
// whenever the H happened to come first in `world.bodies` the molecule was built
// with its hydrogen on the FAR side of the oxygen — a 180 degree flip, decided
// by array order. For a water it cannot be right at all: the bisector is +x and
// both hydrogens sit H2O_ANGLE/2 off it, so pointing the bisector at the
// incoming H threw that H 52 degrees from where it was and swung the OH's
// existing one 104 degrees across the molecule. That is the rotation that made
// no sense — it was not a rotation of anything, just a new heading.
//
// Solve for it instead. Given the product's local atom coordinates p, the world
// positions q those atoms are actually at, and weights w, the rotation and
// offset that minimise the weighted sum of squared movement are exact and
// closed form — the 2D case of Kabsch, two sums and an atan2:
//
//     theta = atan2( SUM w (px*qy - py*qx), SUM w (px*qx + py*qy) )
//
// once both sets are centred on their weighted means, and the offset is then
// the difference between the two centres. Weighting by MASS is what keeps the
// oxygen still and moves the hydrogens: it is sixteen times harder to shift.
function fitPlacement(pts) {
  let W = 0, pcx = 0, pcy = 0, qcx = 0, qcy = 0;
  for (const t of pts) {
    W += t.w;
    pcx += t.w * t.px; pcy += t.w * t.py;
    qcx += t.w * t.qx; qcy += t.w * t.qy;
  }
  W = W || 1;
  pcx /= W; pcy /= W; qcx /= W; qcy /= W;
  let sin = 0, cos = 0;
  for (const t of pts) {
    const px = t.px - pcx, py = t.py - pcy;
    const qx = t.qx - qcx, qy = t.qy - qcy;
    sin += t.w * (px * qy - py * qx);
    cos += t.w * (px * qx + py * qy);
  }
  const angle = (sin === 0 && cos === 0) ? 0 : Math.atan2(sin, cos);
  const c = Math.cos(angle), s = Math.sin(angle);
  return { angle, x: qcx - (pcx * c - pcy * s), y: qcy - (pcx * s + pcy * c) };
}

// Every way of matching the product's atoms to the ones actually there. For
// H + O there is one; for OH + H there are two, because either hydrogen could
// take either of water's two slots and those are genuinely different placements
// — the molecule is bent. Both get fitted and the closer one wins, which is what
// leaves the OH's own hydrogen about where it already was.
function joinAssignments(els, src) {
  const out = [];
  const used = src.map(() => false);
  const pick = [];
  (function walk(i) {
    if (out.length >= 8) return;          // nothing here needs more than two
    if (i === els.length) { out.push(pick.slice()); return; }
    for (let k = 0; k < src.length; k++) {
      if (used[k] || src[k].el !== els[i]) continue;
      used[k] = true; pick.push(src[k]);
      walk(i + 1);
      pick.pop(); used[k] = false;
    }
  })(0);
  return out;
}

function bestPlacement(nb, src) {
  let best = null;
  for (const asg of joinAssignments(nb.els, src)) {
    const pts = nb.atoms.map((at, i) => ({
      w: at.m, px: at.lx, py: at.ly, qx: asg[i].x, qy: asg[i].y, uid: asg[i].uid,
    }));
    const p = fitPlacement(pts);
    const c = Math.cos(p.angle), s = Math.sin(p.angle);
    let res = 0;
    for (const t of pts) {
      const dx = p.x + t.px * c - t.py * s - t.qx;
      const dy = p.y + t.px * s + t.py * c - t.qy;
      res += t.w * (dx * dx + dy * dy);
    }
    if (!best || res < best.res) best = { res, p,
      q: pts.map(t => ({ x: t.qx, y: t.qy, uid: t.uid })) };
  }
  return best;
}

// THE SLIDE IN. Best fit or not, the atoms still have to close from contact to
// bond length, and that distance is the jump. So the body is born holding each
// atom's leftover gap as an offset in its own frame, and the offsets decay to
// zero over `joinFormSec`.
//
// They are applied by MUTATING the atoms' local coordinates, which is the whole
// trick: the bond segments, the valence shells, the collision radius and the
// drawing all read those coordinates, so every one of them follows the closing
// bond without knowing anything about it. Smoothstep rather than linear, so the
// atoms arrive with no velocity rather than stopping dead.
//
// `inertia` is left at the finished molecule's value for the ~0.2 s this lasts.
// It is wrong by about a third at the first frame and exactly right by the last,
// and correcting it would make the spin the join just handed over wrong instead.
function applyForm(b) {
  const t = b.form, e = t * t * (3 - 2 * t);
  for (const at of b.atoms) {
    at.lx = at.ilx + e * at.fx;
    at.ly = at.ily + e * at.fy;
  }
  b.radius = Math.max(...b.atoms.map(at => Math.hypot(at.lx, at.ly) + at.r));
}

function startForm(b, q) {
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  let gap = 0;
  b.atoms.forEach((at, i) => {
    at.ilx = at.lx; at.ily = at.ly;
    const dx = q[i].x - (b.x + at.lx * c - at.ly * s);
    const dy = q[i].y - (b.y + at.lx * s + at.ly * c);
    at.fx =  dx * c + dy * s;             // the gap, rotated into the body frame
    at.fy = -dx * s + dy * c;
    gap = Math.max(gap, Math.hypot(dx, dy));
  });
  // Already in place, or the animation is switched off: no need to carry any of
  // this, and `form` undefined is how every other body says it is not forming.
  if (gap < 0.5 || !(joinFormSec > 0)) {
    for (const at of b.atoms) { at.fx = 0; at.fy = 0; }
    b.form = 0;
    return;
  }
  b.form = 1;
  b.formSec = joinFormSec;
  applyForm(b);
}

// THE PULL IS HANDED OVER AS SPIN.
//
// Momentum fixes the drift, so the drift's share of the energy is not ours to
// give. Everything else — what the two bodies had, plus the bond's own energy,
// less that drift — goes into the new molecule's rotation, which is exactly
// where the approach was always heading: two atoms falling together about a
// common centre ARE a rotation once something holds them at a fixed distance.
//
// The speed band then sells that spin for linear speed at the next collision,
// which is the existing machinery doing precisely what is wanted here, so there
// is no new path for it to leave by.
//
// `pullWork` is subtracted because the pull put it in: without that the sim
// would gain the approach AND the bond energy, and the bars only grant the bond.
function joinBodies(a, b, els) {
  const ia = world.bodies.indexOf(a), ib = world.bodies.indexOf(b);
  if (ia < 0 || ib < 0) return null;
  const M = a.mass + b.mass;
  const cvx = (a.mass * a.vx + b.mass * b.vx) / M;
  const cvy = (a.mass * a.vy + b.mass * b.vy) / M;
  // UNWRAPPED FIRST, on the torus. A pair meeting across the seam has one body
  // at x=5 and the other at x=w-5, and the mass-weighted average of those two
  // numbers is the middle of the box — the opposite side of the world from
  // where the join is actually happening. So b is taken at the copy of itself
  // that is nearest a, every position below is measured from that, and the
  // finished molecule is wrapped back at the end.
  const bx = a.x + wrapDelta(b.x - a.x, world.w);
  const by = a.y + wrapDelta(b.y - a.y, world.h);
  const cx  = (a.mass * a.x  + b.mass * bx) / M;
  const cy  = (a.mass * a.y  + b.mass * by) / M;

  const nb = withElectrons(makeBody(els, cx, cy, 0, 0, 0, speciesSpeed(els)));
  nb.vx = cvx; nb.vy = cvy;

  // Put it where its atoms already are, and let the rest of the way be animated.
  const src = [];
  for (const [s, sx, sy] of [[a, a.x, a.y], [b, bx, by]]) {
    const sc = Math.cos(s.angle), ss = Math.sin(s.angle);
    for (const at of s.atoms) {
      src.push({ el: at.el, uid: at.uid,
                 x: sx + at.lx * sc - at.ly * ss,
                 y: sy + at.lx * ss + at.ly * sc });
    }
  }
  const fit = bestPlacement(nb, src);
  if (fit) {
    nb.angle = fit.p.angle;
    nb.x = fit.p.x;
    nb.y = fit.p.y;
    // The fit already decided WHICH source atom goes in which slot — that is
    // the whole of what `joinAssignments` enumerates — so the identities come
    // along with it for free. Without the fit the slots were never matched to
    // anything, and the order `src` was built in is the best there is.
    nb.atoms.forEach((at, i) => { if (fit.q[i].uid != null) at.uid = fit.q[i].uid; });
    startForm(nb, fit.q);
  } else {
    nb.atoms.forEach((at, i) => { if (src[i] && src[i].uid != null) at.uid = src[i].uid; });
  }

  const released = joinReleaseKJ(a, b, nb.els) / kjPerSim();
  const keCom = 0.5 * M * (cvx * cvx + cvy * cvy);
  // A bond that is already there keeps what it was holding. Nothing used to put
  // vibration into an OH, so dropping it here cost nothing and nobody noticed;
  // now that a join hands some over, the OH arrives at the water step with about
  // 185 kJ/mol of its own and that was going out of the world every time.
  const inherited = (a.vib + b.vib) * doseUnit();
  const spinE = Math.max(0, bodyKE(a) + bodyKE(b) + released + inherited - keCom
                            - (a.pullWork || 0) - (b.pullWork || 0));

  // THE TUMBLE IS THE ONE THE APPROACH ACTUALLY HAD.
  //
  // The direction used to come from `a.spin + b.spin >= 0`, which for two free
  // atoms is zero and so decided nothing: a water could be built turning the
  // opposite way from the pair that made it, and at a rate — all of `spinE`,
  // bond energy included — well past MAX_SPIN, which the comment on that
  // constant calls a blur rather than a spin. Both are the jumpiness.
  //
  // So take the rate and the sign from the angular momentum the two bodies have
  // about their common centre of mass, which is the quantity a join cannot
  // change, and clamp it where every other spin in the sim is clamped.
  let L = 0;
  for (const s of [a, b]) {
    L += s.inertia * s.spin
       + s.mass * ((s.x - cx) * (s.vy - cvy) - (s.y - cy) * (s.vx - cvx));
  }
  let w = L / nb.inertia;
  if (Math.abs(w) > MAX_SPIN) w = Math.sign(w) * MAX_SPIN;
  let rotE = 0.5 * nb.inertia * w * w;
  // Angular momentum cannot ask for more energy than the pair brought.
  if (rotE > spinE) { rotE = spinE; w = Math.sign(w || 1) * Math.sqrt(2 * rotE / nb.inertia); }
  nb.spin = w;

  // Everything the tumble did not take goes into the bond as vibration, up to
  // `joinVibCap` of what would break it: a molecule that has just formed is hot
  // and glows, and VIB_TAU hands it back to motion over the next couple of
  // seconds through the path that already exists for it. Past that cap it goes
  // straight back as speed, so nothing is created and nothing is lost either
  // way — fieldsKJ counts `vib`, so the bars balance whichever of the two it is.
  let left = spinE - rotE;
  // A bond that cannot hold a collision's energy cannot hold a join's either,
  // so with the stack off the whole lot goes to speed instead of a glow.
  const room = vibStacks() ? joinVibCap * breakThreshold(nb) * doseUnit() : 0;
  if (left > 0 && room > 0) {
    const take = Math.min(left, room);
    nb.vib = take / doseUnit();
    left -= take;
  }
  // The last of it as speed. Scaled, not added, so the direction the pair was
  // already drifting survives; `energyOfMotion` counts it here exactly as it
  // counted it when the whole lot went to spin, so the audit needs no new term.
  if (left > 1e-9) {
    const ke = 0.5 * nb.mass * (nb.vx * nb.vx + nb.vy * nb.vy);
    if (ke > 1e-9) {
      const k = Math.sqrt((ke + left) / ke);
      nb.vx *= k; nb.vy *= k;
    } else {
      nb.spin = Math.sign(nb.spin || 1) * Math.sqrt(nb.spin * nb.spin + 2 * left / nb.inertia);
    }
  }

  nb.flare = Math.max(a.flare, b.flare, 1);     // it lights up as it forms
  nb.flash = joinFlashSec;                      // ...and STAYS lit, long enough to see

  if (toroidWorld) {
    nb.x = ((nb.x % world.w) + world.w) % world.w;
    nb.y = ((nb.y % world.h) + world.h) % world.h;
  }

  world.bodies.splice(Math.max(ia, ib), 1);
  world.bodies.splice(Math.min(ia, ib), 1, nb);
  joinCount++;
  return nb;
}

let joinCount = 0;            // diagnostics: molecules put back together
let recombLatched = false;    // every original molecule has come apart
let recombOpenAt  = 0;        // world.time joins may start; see recombOpenDelay
// How far apart each pair was when it came into range, so the pull's work can
// be read off as a potential difference. Keyed by the two body ids; an entry
// lives exactly as long as the pair is in range.
const pullEnter = new Map();

function stepRecombination(dt) {
  // Both have to say yes: the dev toggle, and the reaction itself. A reaction
  // that runs the breaking half only sets `recombine: false` and its atoms go
  // free and stay free — without this gate the strays left over from it would
  // start building products nobody asked that world for.
  if (!recombineOn || !currentReaction().recombine) return;
  if (!recombLatched) {
    if (!world.bodies.length || !world.bodies.every(b => b.els.length === 1)) return;
    recombLatched = true;
    recombOpenAt = world.time + recombOpenDelay;
    logAction('All atoms separated — recombination opens in ' + recombOpenDelay.toFixed(1) + ' s');
  }
  // No pull and no turning either while it waits: the fragments of the last
  // break are meant to be seen flying apart, not already steering together.
  if (world.time < recombOpenAt) return;

  const B = world.bodies;
  for (const b of B) { b.pullNear = false; b.alignNear = false; b.pullWork = 0; }
  const joins = [];
  const seen = new Set();
  const reserved = oxygenReservedForCarbon();
  let freeO = B.reduce((n, b) => n + (b.els.length === 1 && b.els[0] === 'O' ? 1 : 0), 0);
  const nh3 = ammoniaIsAProduct() ? ammoniaCensus() : null;
  let freeN = B.reduce((n, b) => n + (b.els.length === 1 && b.els[0] === 'N' ? 1 : 0), 0);

  // A fragment of a break that has only just happened sits the wait out: no
  // pull, no turning, no capture. See fragmentHold.
  const held = (b) => b.brokeAt != null && world.time - b.brokeAt < fragmentHold;
  for (let i = 0; i < B.length; i++) {
    if (held(B[i])) continue;
    for (let k = i + 1; k < B.length; k++) {
      if (held(B[k])) continue;
      const els = joinEls(B[i], B[k]);
      if (!els) continue;
      // OXYGEN GOES WHERE IT RELEASES MOST. See oxygenReservedForCarbon: a free
      // O that the carbons still need is not available to start an OH, and is
      // not even attracted to a hydrogen, because `continue` here skips the
      // pull as well as the capture.
      if (startsAnOH(B[i], B[k]) && freeO <= reserved) continue;
      // ...and the nitrogen twin of it, in both directions. See startsAnNN.
      // Recomputed from the live census each pair, because both counters move
      // as joins are captured below.
      if (nh3 && startsAnNN(B[i], B[k]) && freeN <= Math.max(0, nh3.want - nh3.started)) continue;
      if (nh3 && startsAnNH(B[i], B[k]) && nh3.started >= nh3.want) continue;
      const si = recombSite(B[i]), sk = recombSite(B[k]);
      const [x1, y1] = siteWorldPos(B[i], si);
      const [x2, y2] = siteWorldPos(B[k], sk);
      const touch = B[i].atoms[si].r + B[k].atoms[sk].r;
      let dx = wrapDelta(x2 - x1, world.w), dy = wrapDelta(y2 - y1, world.h);
      const d = Math.hypot(dx, dy) || 1e-6;
      // IT SEES IT COMING. The turn starts further out than the pull does, so a
      // molecule has time to come round gently instead of being asked to do the
      // whole rotation in the last few frames before contact. Turning early
      // costs nothing: `spin` is untouched, so this is drawn rotation only, and
      // a pair that never meets eases back into its tumble.
      if (d > recombRange * alignLead * touch) continue;
      const ux = dx / d, uy = dy / d;
      B[i].alignTo = alignTarget(B[i], Math.atan2(uy, ux));
      B[k].alignTo = alignTarget(B[k], Math.atan2(-uy, -ux));
      // Its OWN flag. `pullNear` is set inside the pull range, and the sweep at
      // the end of the pass clears `alignTo` on anything that is not pullNear —
      // so with only that flag the early turn was set and wiped in the same
      // frame and the whole lead did nothing at all.
      B[i].alignNear = B[k].alignNear = true;
      // Past here is the PULL, which keeps its own range — widening that was
      // measured to do nothing (see "Widening the reach does nothing") and the
      // energy tally below is defined on it.
      if (d > recombRange * touch) continue;

      // WHAT THE PULL HAS PUT IN, as a potential difference rather than a path
      // integral. A constant inward force is conservative, so its work depends
      // only on how much closer the pair is than when it entered the range —
      // which is what the tally is for, and what the comment above has always
      // said it was. It used to be accumulated as F x (distance closed) every
      // frame the pair was approaching, and never given back: a pair that came
      // in, drifted out a little, came in again and finally stuck was charged
      // for the same ground twice. The surplus then ran `spinE` down to its
      // `max(0, ...)` floor and the difference left the world. Harmless while
      // pairs flew straight through; not harmless now that `recombAlign` keeps
      // them in range long enough to wander.
      //
      // What is left after this is the pull's own energy, which the sim grants
      // the molecules no more than the bars do — that is the point of the tally
      // and it is intended. Measured over three 90 s runs, the anchored total
      // and the measured one now disagree by 4,900-6,500 kJ/mol over a whole
      // run where the old tally put that at 6,900-10,200.
      const key = B[i].id < B[k].id ? B[i].id + ':' + B[k].id
                                    : B[k].id + ':' + B[i].id;
      let enter = pullEnter.get(key);
      if (enter == null) { enter = d; pullEnter.set(key, d); }
      seen.add(key);
      const pw = recombPull * Math.max(0, enter - d);
      B[i].pullWork += pw / 2;
      B[k].pullWork += pw / 2;
      B[i].pullNear = B[k].pullNear = true;

      if (d <= RECOMB_SNAP * touch) {
        // Capture only if the bond could actually hold them. Two atoms crashing
        // together faster than the bond is worth do not stick in the real world
        // either — they need somewhere to put the excess, and there is nowhere.
        // In TRUE speeds, not drawn ones — the same correction the collision
        // dose makes, and for the same reason. The velocities here are the
        // drawn ones, and `massVisual` draws a heavy body faster than it is: a
        // CO and an O come in at 3.25x the energy they actually have, and the
        // test below then refuses a capture the physics allows. Measured: with
        // the boost left in, carbon stalled at CO — 2 CO + 2 free O still
        // sitting there after 240 s, having been inside capture range for 4458
        // frames and as close as 41 px with a snap threshold of 83.
        //
        // AND ONLY THE CLOSING SPEED, not the whole relative velocity. The part
        // of the approach along the line between the two sites is what the bond
        // has to arrest; the part across it does not need arresting at all,
        // because it becomes the product's ROTATION. `joinBodies` already
        // handles that exactly: it takes the new spin from the angular momentum
        // of the pair about their common centre of mass — the one quantity a
        // join cannot change — clamps it at MAX_SPIN, and puts everything left
        // over into vibration and then speed, with fieldsKJ counting all of it.
        // So admitting a glancing pair costs the audit nothing; the energy has
        // a place to go that was built before this test existed.
        //
        // Judging a glancing pair on its full relative speed was the only
        // energy refusal in here that was simply wrong, and it refused exactly
        // the pairs that circle each other at the end of a run rather than
        // meeting head on.
        const mu = (B[i].mass * B[k].mass) / (B[i].mass + B[k].mass);
        const rvx = B[k].vx - B[i].vx, rvy = B[k].vy - B[i].vy;
        const vClose = rvx * ux + rvy * uy;
        const keRel = 0.5 * mu * vClose * vClose
                    / (displayBoost(B[i]) * displayBoost(B[k]));
        // The same figure the join will release, not the element-pair table's
        // guess at it: a C=O that is worth 799 must be allowed to capture a
        // pair carrying up to 799, or carbon would need a gentler approach than
        // the bond it is making can account for.
        const bondSim = joinReleaseKJ(B[i], B[k], els) / kjPerSim();
        if (keRel <= bondSim) {
          // Spend the oxygen against this frame's count too, not just against
          // the next frame's recount: two hydroxyls captured in the same frame
          // would otherwise both be measured against the same free O.
          if (startsAnOH(B[i], B[k])) freeO--;
          // The same for nitrogen, and for the same reason: two N2 captured in
          // one frame were both measured against the same free count, and one
          // too many formed — measured, a HIGH run stalled at 0.808 holding
          // 2 NH3, 2 N2 and six hydrogens with nowhere to go.
          if (nh3 && startsAnNN(B[i], B[k])) freeN -= 2;
          if (nh3 && startsAnNH(B[i], B[k])) { freeN--; nh3.started++; }
          joins.push([B[i], B[k], els]);
          continue;
        }
      }

      // Otherwise pull, equal and opposite, a constant force inside the range.
      // Constant means the field is conservative: whatever the pull puts in on
      // the way down it takes back on the way out, so a near miss costs nothing.
      const F = recombPull;
      B[i].vx += ux * F / B[i].mass * dt;  B[i].vy += uy * F / B[i].mass * dt;
      B[k].vx -= ux * F / B[k].mass * dt;  B[k].vy -= uy * F / B[k].mass * dt;
    }
  }

  // A pair that drifted apart again owes nothing: the force took its own work
  // back on the way out, so the entry distance goes with it and the next
  // approach starts from scratch. The tumble comes back at the same moment,
  // from the `spin` the alignment never touched.
  for (const b of B) if (!b.alignNear) b.alignTo = null;
  for (const key of pullEnter.keys()) if (!seen.has(key)) pullEnter.delete(key);

  for (const [a, b, els] of joins) joinBodies(a, b, els);
  if (joins.length) updateSpeciesCounters();
}

function stepDissociation() {
  if (!world.breaking.length) return;
  for (const b of world.breaking) breakBody(b);
  world.breaking.length = 0;
  updateSpeciesCounters();
}

// Energy held in the bonds, in the same units as energyOfMotion so the two can
// be added and graphed together. `vib` is carried in dose units (one dose = a
// nominal H2's kinetic energy at temp 1), so it is scaled back up here.
//
// This is deliberately NOT part of energyOfMotion. Real vibrational energy
// sloshes between kinetic and potential, half each on average — but these
// molecules are rigid, so there is no kinetic half to account for and all of it
// sits in the bond. The rigidity and the accounting agree.
// WHOSE ENERGY THE READOUTS ARE READING. The live world, except while a clip is
// running — then it is the frame on screen, so the bars move with the replay
// instead of sitting on the state the world happened to be paused in. Without
// this the bars showed the AFTER for the whole clip, including the approach,
// which is the one stretch where what they say should still be the before.
//
// Safe because the physics is stopped dead for the length of a clip: nothing
// below the drawing calls these while `replayShown` is set.
let replayShown = null;        // the bodies currently on screen, or null
let replayShownTotal = 0;      // totalKJ as it stood when that frame was taken
let replayShownP = null;       // ...and how far along the reaction had got

function energyBodies() { return replayShown || world.bodies; }

function energyInFields() {
  const u = doseUnit();
  return energyBodies().reduce((a, b) => a + b.vib * u, 0);
}

// What the DISPLAYS are allowed to know about it. 'hidden' reports nothing
// stored, so the line graph's fields trace and the bar chart both sit still
// while a bond loads up, and move only when it actually breaks. The function
// above stays honest, and the dev diagnostics read that one.
function shownFieldEnergy() {
  return vibVisible() ? energyInFields() : 0;
}

function energyOfMotion() {
  return world.bodies.reduce((a, b) =>
    a + 0.5 * b.mass * (b.vx * b.vx + b.vy * b.vy)
      + 0.5 * b.inertia * b.spin * b.spin, 0);
}
