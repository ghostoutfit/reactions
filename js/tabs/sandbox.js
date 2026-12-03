// ─── Sandbox tab ──────────────────────────────────────────────────────────────
// Atoms you place, pull apart and put back together in other combinations,
// with the total energy held in every field read out as you go. No motion at
// all: nothing moves unless you drag it.
//
// ENERGY. Free atoms are the baseline at HALF of One Bond's 1000, because that
// 1000 is two of them. So every atom carries 500 and every bond discounts its
// own dissociation energy by how bonded it is:
//
//     total = 500 x atoms  -  sum over bonds of  D x (1 - work)
//
// For two atoms that is exactly One Bond's reading — 1000 apart, 1000-436 for
// an H2 at rest — so the two tabs cannot disagree.
// SB_FREE_ATOM, the 500 kJ/mol a free atom carries, is declared up with
// BOND_ENERGY_MAX: the Reactions bar chart reads in the same currency, and one
// baseline in two places would be a bug waiting to happen.

// RANGE. The whole interaction profile is half One Bond's, so a pair is fully
// apart by about 2x its natural length instead of 4x. With a dozen atoms on one
// screen the long tail meant everything faintly bonded to everything; halving
// it makes a neighbour's neighbour stop counting.
const SB_RANGE = 0.5;
function sbWork(r, r0)    { return bondWorkFraction(r0 + (r - r0) / SB_RANGE, r0); }
function sbContact(r, r0) { return bondContact(r0 + (r - r0) / SB_RANGE, r0); }

// H2O_ANGLE is declared up with the bond energies: makeBody needs it to build a
// water in the world, so it cannot live down here in the sandbox.

const sandbox = {
  on: false,
  atoms: [],          // { el, x, y }  canvas coords
  bonds: [],          // { i, k, r0, D, work, bonded }  rebuilt every change
  drag: -1,
  dragMol: null,      // { idx[], ox[], oy[] } when a BOND is the handle
  hover: -1,
  hoverBond: -1,
  spawnAt: 0,         // walks the spawn point so molecules do not stack
  sel: null,          // { kind: 'mol' | 'atom', anchor }  what a click selected
  press: null,        // { x, y, hit }  where the pointer went down, to tell a
                      //                click from a drag
  xBox: null,         // the delete badge's box, in canvas px, when one is shown
};

// Atoms the pointer is currently holding: they are where your hand put them, so
// the separation pass below must never move them.
function sbPinned() {
  if (sandbox.dragMol) return new Set(sandbox.dragMol.idx);
  return sandbox.drag >= 0 ? new Set([sandbox.drag]) : new Set();
}

// How many bonds this element may hold, counted in BOND ORDER rather than in
// bonds: H takes one, O two — so an O already holding two H ignores a third,
// and an O=O, being a double bond, uses up both of each oxygen's slots the way
// it really does. The sandbox only ever makes real species.
function sbValence(el) { return VALENCE_SLOTS[el] || 0; }

// Which pairs are actually bonded. Nearest first, each taken only while both
// atoms have a slot free, so a crowd resolves into real molecules rather than
// everything faintly attached to everything.
function sbRebuildBonds() {
  const A = sandbox.atoms;
  const used = A.map(() => 0);
  const cand = [];
  for (let i = 0; i < A.length; i++) {
    for (let k = i + 1; k < A.length; k++) {
      // THE ORDER DECIDES THE NUMBERS, at the moment the skeleton is laid and
      // not only when a bond is promoted. The element-pair tables are a
      // shorthand that happens to hold for every pair whose one order is the
      // one they describe — an O-O really is the double's 495 at the double's
      // length — and it breaks on the first pair they do not describe. There
      // is no 'N-N' row at all, so a triple laid down this way read 400 kJ/mol
      // (the fallback) at the SINGLE's 55.7 px, and the relax pass then held it
      // out there. Asking `bondDFor`/`bondLenFor` for the order this bond
      // actually has gives 941 at 42.4, and returns exactly the old numbers for
      // every pair that was already here.
      // WHETHER A PAIR BONDS AT ALL IS A QUESTION ABOUT DISTANCE. WHICH ORDER
      // IT TAKES IS A QUESTION ABOUT SLOTS. Keeping those apart is the whole
      // of this, and nitrogen is what made it necessary: an N≡N is 941 kJ/mol
      // at 42 px and an N–N is 163 at 56, so asking the table for "the" N-N
      // order can only ever name one of them.
      //
      // Judged only as a single, a nitrogen molecule sitting at the triple's
      // length reads as a single crushed 25% past its own natural length — up
      // the repulsive wall, gain under the floor — and the two atoms came out
      // NOT BONDED AT ALL. So the test below asks for the best order the pair
      // could manage at this distance.
      //
      // But that best order must NOT be the one placed. Try it and hydrazine
      // comes apart on the spot: its N–N, costed as a triple stretched half as
      // far again, still scores 650 against an N–H's 391, so the triple is laid
      // first, takes all three slots on each nitrogen, and the four hydrogens
      // pair off with each other — N2 + 2 H2 instead of the molecule. A
      // stretched strong bond outscoring a perfect weak one is exactly the
      // trap the ranking note below describes, arriving from the other side.
      //
      // So the pair is PLACED at the table's order, takes one slot at each end,
      // and the promotion pass raises it only as far as the leftover valence
      // allows. Bare nitrogens have three slots each and go to a triple;
      // hydrazine's nitrogens have one each and stay a single. Every pair with
      // one order in the table is unaffected, placed and ranked exactly as
      // before.
      const el1 = A[i].el, el2 = A[k].el;
      const r  = Math.hypot(A[k].x - A[i].x, A[k].y - A[i].y);
      const orders = bondPromotable(el1, el2)
                   ? bondUpgradeOrders(el1, el2) : [bondOrder(el1, el2)];
      let reach = 0, best = -Infinity;
      for (const o of orders) {
        const or0 = bondLenFor(el1, el2, o);
        if (sbContact(r, or0) <= 0) continue;
        reach = 1;
        best = Math.max(best, bondDFor(el1, el2, o) * (1 - sbWork(r, or0)));
      }
      // Out of range at every order it could take: they do not interact.
      if (!reach) continue;
      const order = bondOrder(el1, el2);
      const r0 = bondLenFor(el1, el2, order);
      const D = bondDFor(el1, el2, order);
      const work = sbWork(r, r0);
      // Rank by the energy a pair would actually release, NOT by how close it
      // is. Closeness is the wrong measure: a pair squashed to 0.46 of its
      // natural length is nearer than one sitting exactly right, but it is up
      // the repulsive wall and releases almost nothing. Ranking by distance let
      // a crushed H-H outrank a perfect O-H and steal its atom — dropping a
      // third H beside a finished water pulled one of its bonds apart.
      cand.push({ i, k, r, r0, D, work, order, gain: best });
    }
  }
  cand.sort((a, b) => b.gain - a.gain);
  const pool = cand.filter(c => c.gain > 0.5);     // nothing less is a bond
  const picked = sbBestBondSet(pool, A.map(a => sbValence(a.el)));
  sandbox.bonds = [];
  for (const c of picked) {
    used[c.i] += c.order; used[c.k] += c.order;
    sandbox.bonds.push({ i: c.i, k: c.k, r0: c.r0, D: c.D, order: c.order,
      work: c.work, contact: sbContact(c.r, c.r0) });
  }
  sbPromoteBonds(used);
}

// THE BEST SET OF BONDS, NOT THE BEST BOND FIRST. Taking the strongest pair
// and then whatever still fits is right almost always, and wrong exactly where
// it matters: an H–H (436) beats an N–H (391), so an H brought back to a
// half-built hydrazine pulled the other H off its nitrogen to make H2 — 436 —
// when putting both on the nitrogen was worth 782. N2H4 could never be put back
// together.
//
// So the greedy set is only the start. Each pair it left out is then tried:
// make room by dropping the weakest bond on each end that is full, add the
// pair, refill greedily, and keep the result if the total went up. Repeat
// until nothing improves. That is what still lets an O dropped on an H2 make
// water (926 against 436), and what stops a third H beside a finished water
// from taking it apart (899 against 926).
function sbBestBondSet(pool, cap) {
  const fill = (set, used) => {
    for (const c of pool) {
      if (set.has(c)) continue;
      if (used[c.i] + c.order > cap[c.i] || used[c.k] + c.order > cap[c.k]) continue;
      set.add(c); used[c.i] += c.order; used[c.k] += c.order;
    }
  };
  const usage = set => {
    const u = cap.map(() => 0);
    for (const c of set) { u[c.i] += c.order; u[c.k] += c.order; }
    return u;
  };
  const total = set => { let t = 0; for (const c of set) t += c.gain; return t; };
  let best = new Set();
  fill(best, usage(best));
  let bestT = total(best);
  for (let pass = 0; pass < 8; pass++) {
    let improved = false;
    for (const c of pool) {
      if (best.has(c)) continue;
      const trial = new Set(best);
      const u = usage(trial);
      for (const end of [c.i, c.k]) {
        while (u[end] + c.order > cap[end]) {
          let weak = null;
          for (const b of trial) if ((b.i === end || b.k === end) && (!weak || b.gain < weak.gain)) weak = b;
          if (!weak) break;
          trial.delete(weak); u[weak.i] -= weak.order; u[weak.k] -= weak.order;
        }
      }
      if (u[c.i] + c.order > cap[c.i] || u[c.k] + c.order > cap[c.k]) continue;
      trial.add(c); u[c.i] += c.order; u[c.k] += c.order;
      fill(trial, u);
      const t = total(trial);
      if (t > bestT + 1e-6) { best = trial; bestT = t; improved = true; }
    }
    if (!improved) break;
  }
  return pool.filter(c => best.has(c));      // strongest first, as before
}

// PROMOTION. The skeleton above is built from element pairs, which cannot say
// whether a given C–O is the single or the double. So the order is not read off
// a table; it FALLS OUT of what the atoms have left over.
//
// Once the singles are placed, any promotable bond takes the HIGHEST order its
// two atoms still have the slots for. On a CO2 that makes both bonds doubles:
// carbon has used 2 of 4 and each oxygen 1 of 2, so both promote and every atom
// ends full. On a methane it is none of them — carbon is already full at four
// singles and a hydrogen has nothing to give — so CH4 comes out untouched.
//
// NITROGEN IS WHY THIS ASKS FOR THE HIGHEST AND NOT THE NEXT. Two bare
// nitrogens have three slots each, so their bond goes straight from 1 to 3 and
// the pair is N≡N. Put two hydrogens on each nitrogen first and there is
// exactly one slot left on each, the jump does not fit, and the same two atoms
// stay a single: that is hydrazine. One rule, and the difference between the
// sim's strongest bond and its weakest falls out of what else is attached.
//
// It is the Lewis structure arrived at rather than hard-coded, which is also
// why it survives having an H pulled off: the remains re-bond under the same
// rule, and an N2H3 that loses its last two hydrogens becomes an N≡N by itself.
//
// Nothing else in the sim is promotable (see bondPromotable), so H2, O2 and
// water come out of this pass untouched.
function sbPromoteBonds(used) {
  const A = sandbox.atoms;
  for (const b of sandbox.bonds) {
    const ei = A[b.i].el, ek = A[b.k].el;
    if (!bondPromotable(ei, ek)) continue;
    for (const order of bondUpgradeOrders(ei, ek)) {
      const add = order - b.order;
      if (add <= 0) continue;
      if (used[b.i] + add > sbValence(ei) || used[b.k] + add > sbValence(ek)) continue;
      used[b.i] += add; used[b.k] += add;
      b.order = order;
      b.D  = bondDFor(ei, ek, order);
      b.r0 = bondLenFor(ei, ek, order);
      const r = Math.hypot(A[b.k].x - A[b.i].x, A[b.k].y - A[b.i].y);
      b.work = sbWork(r, b.r0);
      b.contact = sbContact(r, b.r0);
      break;
    }
  }
}

function sbTotalEnergy() {
  let e = sandbox.atoms.length * SB_FREE_ATOM;
  for (const b of sandbox.bonds) e -= b.D * (1 - b.work);
  return e;
}

// ── SHOW ENERGY BETWEEN UNPAIRED ELECTRONS──────────────────────────────────────────
// The readout has always counted SB_FREE_ATOM for every atom in the scene,
// bonded or not, and the picture has only ever drawn the bonds. So a screen of
// loose atoms read "6,000 kJ/mol" over an empty black field, which is the one
// place this tab could be accused of hiding its own arithmetic.
//
// ENERGY IS BETWEEN TWO ATOMS, NEVER INSIDE ONE. This is the whole point and
// it is worth being exact about, because the first version of this drew a ring
// around each free atom and that was wrong — it said an atom carries its energy
// the way it carries its mass. It does not. `SB_FREE_ATOM` is half of One
// Bond's 1000, and that 1000 is the height of a PAIR; a lone atom in an empty
// universe has nothing to be 500 kJ/mol away from.
//
// So this is exactly the picture One Bond now shows at the end of its drag,
// extended to the loose atoms on this tab: a LOBE BETWEEN TWO ATOMS, at the top
// of the scale and full pink, because a pair too far apart to be bonded is
// storing the most it ever will. Pull a bond past breaking in One Bond and you
// get one of these; the Sandbox just has more than one pair of atoms in it.
//
// EVERY PAIR, not a chosen few. Each unbonded atom is joined to every other
// unbonded atom, because each of those pairs really is holding that energy and
// picking a favourite would be drawing a different, smaller claim. An earlier
// version joined each atom only to its nearest neighbour, which read as a
// chain and quietly said the other pairs did not exist.
//
// It costs n(n-1)/2 lobes, the only pass here whose work grows as the square
// of the scene, and each lobe is as wide as the gap it spans — so at the
// ordinary field resolution a dozen loose atoms would rasterise most of the
// canvas sixty-odd times a frame. `sbFreeScale` is the answer: this field has
// no fine detail in it anywhere, so it gets a buffer of its own at a fraction
// of a pixel per pixel and the upscale is free. See `opts.scale` in
// drawFieldHeatmap, the only caller that passes it.
//
// AN ATOM IN A MOLECULE IS NOT IN THIS. Its field is drawn where its bonds
// are, relative to the atoms it is bonded to, because that is what its energy
// is relative to.
//
// Off by default: the tab opens as the scene you built, and this is the extra
// reading rather than the first one.
let sbFreeFields = false;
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
function sbFreeScale() {
  return Math.max(0.03, Math.min(0.4, SB_FREE_DETAIL / Math.max(0.005, sbFreeWidth)));
}

// The lobe is narrower than a bond's — `sbFreeWidth`, declared up with the
// other field tuning because the dev panel reads it before this line runs.

function sbFreeFieldSegs() {
  const A = sandbox.atoms;
  // UNPAIRED ELECTRONS, NOT JUST LOOSE ATOMS. An atom counts if it holds fewer bonds
  // than it can (VALENCE_SLOTS): a lone H or O, but also the O of an OH or the
  // C of a CH3, whose missing partner is out there somewhere storing the same
  // energy a loose atom is. Pairs within one molecule are skipped — whatever
  // is between them is the molecule's own bonds, already drawn.
  const used = new Array(A.length).fill(0);
  for (const b of sandbox.bonds) { const o = b.order || 1; used[b.i] += o; used[b.k] += o; }
  const molOf = new Array(A.length).fill(-1);
  sbMolecules().forEach((m, n) => m.idx.forEach(i => { molOf[i] = n; }));
  const open = [];
  for (let i = 0; i < A.length; i++) if (used[i] < sbValence(A[i].el)) open.push(i);
  if (open.length < 2) return [];          // nothing to be apart FROM

  const segs = [];
  for (let a = 0; a < open.length; a++) {
    for (let b = a + 1; b < open.length; b++) {
      const i = open[a], k = open[b];
      if (molOf[i] === molOf[k]) continue;
      segs.push({
        x1: A[i].x, y1: A[i].y, x2: A[k].x, y2: A[k].y,
        // The top of the ramp. `bondShownMag` of the deepest well is 1 by
        // construction, and One Bond's strongest pair reaches exactly this at
        // the end of its drag — so "the most it can hold" is one brightness
        // across both tabs.
        mag: BOND_FIELD_GAIN * BOND_FIELD_BOOST,
        squeeze: BOND_FIELD_SQUEEZE,
        load: 1,        // full pink: nothing is holding more than this
      });
    }
  }
  return segs;
}

// Connected components of the bond graph — the molecules.
function sbMolecules() {
  const n = sandbox.atoms.length;
  const adj = Array.from({ length: n }, () => []);
  for (const b of sandbox.bonds) { adj[b.i].push(b.k); adj[b.k].push(b.i); }
  const seen = new Array(n).fill(false), out = [];
  for (let i = 0; i < n; i++) {
    if (seen[i]) continue;
    const comp = [], stack = [i];
    seen[i] = true;
    while (stack.length) {
      const j = stack.pop(); comp.push(j);
      for (const q of adj[j]) if (!seen[q]) { seen[q] = true; stack.push(q); }
    }
    out.push({ idx: comp, adj });
  }
  return out;
}


// Snap a molecule into the shape it actually has. The centre is whichever atom
// holds the most bonds; its neighbours go at the natural length, and two of
// them open to water's 104.5 degrees rather than lying in a line. The whole
// arrangement is rotated to sit closest to where you dragged it, so snapping
// moves the atoms as little as it can.
function sbBondOrderMap() {
  const m = new Map();
  for (const b of sandbox.bonds) {
    m.set(b.i + ',' + b.k, b.order || 1);
    m.set(b.k + ',' + b.i, b.order || 1);
  }
  return m;
}
const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));

function sbSnapMolecule(mol) {
  const A = sandbox.atoms, idx = mol.idx;
  if (idx.length < 2) return;
  let c = idx[0];
  for (const i of idx) if (mol.adj[i].length > mol.adj[c].length) c = i;
  const nb = mol.adj[c];
  if (!nb.length) return;
  const ord = sbBondOrderMap();
  const angOf = i => Math.atan2(A[i].y - A[c].y, A[i].x - A[c].x);

  // Mean direction of the neighbours now, so the snap keeps the orientation.
  let ax = 0, ay = 0;
  for (const i of nb) { ax += A[i].x - A[c].x; ay += A[i].y - A[c].y; }
  let base = (ax || ay) ? Math.atan2(ay, ax) : 0;

  // Keep each neighbour on the side it is already on, so they do not swap.
  const order = nb.slice().sort((p, q) =>
    wrapAngle(angOf(p) - base) - wrapAngle(angOf(q) - base));

  // Where each neighbour belongs, as an offset from `base`.
  //
  // (There was a fourth case here, a trigonal centre with one double bond at
  // 125.5/125.5/109. It existed for carbonic acid's carbon and for nothing
  // else, and it went with the molecule. Methane's carbon has four neighbours
  // and no double, so it falls through to the even share below, which is
  // exactly the cross it should be.)
  let offs;
  {
    // TWO NEIGHBOURS: BENT OR STRAIGHT, and the atom's own electrons decide.
    //
    // Water's oxygen keeps two lone pairs after its two bonds, and those pairs
    // take up room — they push the hydrogens down to 104.5°. Carbon dioxide's
    // carbon has spent all four of its electrons on the two double bonds, has
    // nothing left over to push with, and is straight. Same rule, two answers.
    //
    // Read off the leftover electrons rather than by naming CO2, so it is the
    // same arithmetic that already decides how many lone pairs get drawn on the
    // atom — the picture and the shape cannot disagree about what is left.
    //
    // THREE NEIGHBOURS ARE THE SAME QUESTION AGAIN. An ammonia's nitrogen
    // keeps a lone pair after its three bonds, so the three hydrogens fan at
    // NH3_ANGLE and the pair gets the gap; a centre with nothing left over has
    // no reason to leave a gap and shares the circle evenly, which is what a
    // methane's four bonds do one case further down. One rule, read off the
    // leftover electrons, three molecules' worth of answers.
    const sharedAtC = order.reduce((s, i) => s + (ord.get(c + ',' + i) || 1), 0);
    const loneAtC   = Math.max(0, (VALENCE[A[c].el] || 0) - sharedAtC);
    const even      = Math.PI * 2 * (order.length - 1) / order.length;
    const spread = order.length === 2 ? (loneAtC > 0 ? H2O_ANGLE : Math.PI)
                 : order.length === 3 ? (loneAtC > 0 ? 2 * NH3_ANGLE : even)
                 : order.length > 3   ? even
                 : 0;
    offs = new Map(order.map((i, k) =>
      [i, order.length === 1 ? 0 : (k / (order.length - 1) - 0.5) * spread]));
  }

  for (const i of order) {
    const ang = base + offs.get(i);
    const r = bondLenFor(A[c].el, A[i].el, ord.get(c + ',' + i) || 1);
    A[i].x = A[c].x + Math.cos(ang) * r;
    A[i].y = A[c].y + Math.sin(ang) * r;
  }

  // THE SECOND SHELL: a neighbour that carries neighbours of its own, one bond
  // further out. Nothing the ADD buttons build reaches this far — methane,
  // CO2, water and the diatomics are all a centre and its neighbours — but the
  // tab lets you drag any atoms together, so a molecule that does reach it is
  // one drag away and would otherwise leave those outer atoms wherever they lay.
  //
  // Each is placed off its neighbour's direction back to the centre and turned
  // to the OUTSIDE — the side that neighbour already sits on — so branches open
  // away from one another instead of folding into the middle of the molecule,
  // which is what a bend toward the centre would do.
  for (const i of order) {
    const sub = mol.adj[i].filter(j => j !== c);
    if (!sub.length) continue;
    const toC = Math.atan2(A[c].y - A[i].y, A[c].x - A[i].x);
    const rel = wrapAngle(angOf(i) - base);
    const s = rel < 0 ? -1 : 1;
    sub.forEach((j, k) => {
      const bend = H2O_ANGLE;
      const fan = sub.length > 1 ? (k - (sub.length - 1) / 2) * 0.6 : 0;
      const r = bondLenFor(A[i].el, A[j].el, ord.get(i + ',' + j) || 1);
      A[j].x = A[i].x + Math.cos(toC + s * bend + fan) * r;
      A[j].y = A[i].y + Math.sin(toC + s * bend + fan) * r;
    });
  }
  // Anything further out still than that is left where it is rather than
  // guessed at: nothing in this sim reaches a third shell.
}

function sbSnapAll() {
  sbRebuildBonds();
  for (const m of sbMolecules()) sbSnapMolecule(m);
  sbRebuildBonds();
}

// SEPARATION. Nothing here has momentum, but atoms still cannot be squashed
// into one another: any pair closer than its natural length pushes apart a
// share of the overlap every frame until it sits exactly there. So shoving two
// atoms together does not pile them up — they spring back out and settle at the
// neutral distance, which is also how a dragged atom ends up bonded at the
// right length instead of buried in its partner.
//
// Whatever the pointer is holding is pinned: the push goes entirely into the
// free end, so the hand always wins and the other atom slides away from it.
const SB_PUSH = 0.35;              // share of the overlap removed per sweep
const SB_SETTLED = 0.05;           // px; below this the pair counts as settled
const SB_RELAX_ITERS = 3;          // sweeps per frame
const SB_STUCK = 0.3;              // px of net push below which an atom is stuck
const SB_EJECT = 2.5;              // px per sweep for an atom pushed out of a trap
function sbRelax() {
  const A = sandbox.atoms;
  if (A.length < 2) return false;
  const pinned = sbPinned();
  // A BONDED pair's floor is that bond's own natural length, not the one the
  // element pair gives. A C=O is genuinely shorter than a C–O — 50.0 px against
  // 58.1 — and judging it by the pair would read the double as "too close" and
  // push it back out to single length on every sweep, every frame. Unbonded
  // pairs keep the element-pair distance: that is the hard-sphere floor, and it
  // has nothing to do with what either atom happens to be bonded to.
  const bonded = new Map();
  for (const b of sandbox.bonds) bonded.set(Math.min(b.i, b.k) + ',' + Math.max(b.i, b.k), b.r0);
  let any = false;
  for (let it = 0; it < SB_RELAX_ITERS; it++) {
    // Accumulate every pair's correction first, then move: a sequential sweep
    // lets the order of the pairs decide where a crowded atom ends up.
    const mx = new Float64Array(A.length), my = new Float64Array(A.length);
    const hits = new Int32Array(A.length);
    const sx = new Float64Array(A.length), sy = new Float64Array(A.length);
    let moved = false;
    for (let i = 0; i < A.length; i++) {
      for (let k = i + 1; k < A.length; k++) {
        const target = bonded.get(i + ',' + k) || bondLen(A[i].el, A[k].el);
        let dx = A[k].x - A[i].x, dy = A[k].y - A[i].y;
        let d = Math.hypot(dx, dy);
        if (d >= target - SB_SETTLED) continue;
        const pi = pinned.has(i), pk = pinned.has(k);
        if (pi && pk) continue;               // both in hand: leave them be
        if (d < 1e-3) {                       // exactly stacked: any direction
          const a = Math.random() * Math.PI * 2;
          dx = Math.cos(a); dy = Math.sin(a); d = 1;
        }
        const ux = dx / d, uy = dy / d;
        const push = (target - d) * SB_PUSH;
        // One free end takes the whole correction; two free ends split it.
        const si = pi ? 0 : (pk ? 1 : 0.5), sk = pk ? 0 : (pi ? 1 : 0.5);
        if (!pi) { mx[i] -= ux * push * si * 2; my[i] -= uy * push * si * 2;
                   hits[i]++; sx[i] += A[k].x; sy[i] += A[k].y; }
        if (!pk) { mx[k] += ux * push * sk * 2; my[k] += uy * push * sk * 2;
                   hits[k]++; sx[k] += A[i].x; sy[k] += A[i].y; }
        moved = true;
      }
    }
    if (!moved) break;
    any = true;
    for (let i = 0; i < A.length; i++) {
      if (!hits[i]) continue;
      let dx = mx[i], dy = my[i];
      // An atom shoved into the middle of a held molecule gets pushes from
      // several sides that nearly cancel, and would sit there squashed. When
      // the net is that small, eject it away from the crowd instead, which is
      // always a way out.
      if (hits[i] > 1 && Math.hypot(dx, dy) < SB_STUCK) {
        const ox = A[i].x - sx[i] / hits[i], oy = A[i].y - sy[i] / hits[i];
        const L = Math.hypot(ox, oy);
        const a = L > 1e-3 ? Math.atan2(oy, ox) : Math.random() * Math.PI * 2;
        dx = Math.cos(a) * SB_EJECT; dy = Math.sin(a) * SB_EJECT;
      }
      A[i].x = Math.max(12, Math.min(sceneW() - 12, A[i].x + dx));
      A[i].y = Math.max(world.top + 12, Math.min(canvas.height - 12, A[i].y + dy));
    }
  }
  return any;
}

// ── Drawing ─────────────────────────────────────────────────────────────────
// Reactions' scale and its shells picture, atom for atom, so a sandbox oxygen
// is the same object as one in the world: real nucleus, grey inner shell, its
// valence electrons seated on the outer ring.
function drawSandbox() {
  const W = canvas.width, H = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = sceneBg();
  ctx.fillRect(0, 0, W, H);
  const A = sandbox.atoms;

  // The free-atom field goes down FIRST and in a pass of its own, at its own
  // much lower resolution (see sbFreeScale). Its own pass because one buffer
  // cannot be two resolutions, and first because the bonds are the detail: a
  // bond lobe is a few tens of pixels across and has to stay crisp on top of
  // whatever wash is behind it.
  if (sbFreeFields && A.length) {
    const free = sbFreeFieldSegs();
    if (free.length) {
      drawFieldHeatmap(ctx, free, W, H, { width: sbFreeWidth,
        gain: BOND_FIELD_GAIN, colormap: BOND_COLORMAP, scale: sbFreeScale() });
    }
  }

  // One lobe per bond, through the same heatmap everything else uses.
  if (sandbox.bonds.length) {
    const segs = sandbox.bonds.map(b => ({
      x1: A[b.i].x, y1: A[b.i].y, x2: A[b.k].x, y2: A[b.k].y,
      // Through bondShownMag, the same compressed depth scale the One Bond tab
      // uses, because this tab now shows the same mixed set of strengths: a
      // 745 kJ/mol C=O sits in the scene beside a 358 C–O, and against a
      // BOND_ENERGY_MAX of 495 the double would have been a permanent clipped
      // white blob while the single went nearly dark.
      mag: bondShownMag(b.D)
           * (BOND_FIELD_FLOOR + (1 - BOND_FIELD_FLOOR) * b.work)
           * b.contact * BOND_FIELD_GAIN * BOND_FIELD_BOOST,
      squeeze: BOND_FIELD_SQUEEZE,
      load: b.work,
    }));
    drawFieldHeatmap(ctx, segs, W, H,
      { width: BOND_FIELD_WIDTH, gain: BOND_FIELD_GAIN, colormap: BOND_COLORMAP });
  }

  // Painted in layer order, so carbon lands on top of the oxygens it sits
  // between rather than under them. The ELECTRONS are not in this: they go on
  // after every body, because the shared pair in a C–O gap falls INSIDE the
  // carbon's own radius, and a carbon painted over them would hide the very
  // dots the Lewis reading is made of.
  const P = byLayer(A);
  for (const p of P) {
    drawAtomBody(ctx, p.x, p.y, p.el, valenceRadius(p.el));
    drawShellBands(ctx, p.x, p.y, p.el, valenceRadius(p.el),
                   elemShellInk(p.el), worldNucleusR(p.el));
  }
  for (const p of P) drawInnerElectrons(ctx, p);
  for (const p of P) drawNucleons(ctx, p.x, p.y, p.el, shellWobble, WORLD_NUCLEON_R);
  sbDrawValenceElectrons(ctx, A, sandbox.bonds);

  // A line along the bond under the pointer says the whole molecule is the
  // handle; a ring says the single atom is.
  const hb = sandbox.bonds[sandbox.hoverBond];
  if (sandbox.hoverBond >= 0 && hb && A[hb.i] && A[hb.k]) {
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    const a1 = A[hb.i], a2 = A[hb.k];
    ctx.beginPath();
    ctx.moveTo(a1.x + (a2.x - a1.x) * 0.3, a1.y + (a2.y - a1.y) * 0.3);
    ctx.lineTo(a1.x + (a2.x - a1.x) * 0.7, a1.y + (a2.y - a1.y) * 0.7);
    ctx.stroke();
    ctx.lineCap = 'butt';
  }
  if (sandbox.hover >= 0 && A[sandbox.hover]) {
    const p = A[sandbox.hover];
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, valenceRadius(p.el) * 0.55, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = '600 13px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  // The label goes below its atom, unless the rest of the molecule is below it —
  // then it goes above. Methane's top hydrogen sits directly over the carbon,
  // and a label always-below put its H inside the carbon's nucleus, where it
  // simply could not be read. A diatomic's two atoms are level, so the test
  // ties and they keep the label they always had.
  const midY = new Array(A.length).fill(null);
  for (const m of sbMolecules()) {
    if (m.idx.length < 2) continue;
    const cy = m.idx.reduce((s, i) => s + A[i].y, 0) / m.idx.length;
    for (const i of m.idx) midY[i] = cy;
  }
  A.forEach((p, i) => {
    const up = midY[i] !== null && midY[i] > p.y + 1;
    ctx.fillText(p.el, p.x, p.y + (up ? -valenceRadius(p.el) - 10 : valenceRadius(p.el) + 18));
  });
  ctx.textAlign = 'left';

  sbDrawSelection(ctx);
}

// Valence electrons: the bonding ones seated in each bond's gap, the rest
// fanned on the far side from whatever the atom is bonded to — the same two
// rules the Reactions shells view follows.
function sbDrawValenceElectrons(c, A, bonds) {
  const bondsOf = A.map(() => []);
  for (const b of bonds) { bondsOf[b.i].push(b); bondsOf[b.k].push(b); }

  // One shared PAIR per unit of bond order, each pair one electron from either
  // atom in that atom's colour: two dots in an H-H, four in an O=O — two from
  // each oxygen. The pairs are stepped along the bond axis so a double bond
  // reads as two pairs side by side rather than four dots in a line.
  for (const b of bonds) {
    const pi = A[b.i], pk = A[b.k];
    const mx = (pi.x + pk.x) / 2, my = (pi.y + pk.y) / 2;
    const dx = pk.x - pi.x, dy = pk.y - pi.y, L = Math.hypot(dx, dy) || 1;
    const ux = dx / L, uy = dy / L;
    const px = -uy, py = ux;
    const spread = (valenceRadius(pi.el) + valenceRadius(pk.el)) / 2 * 0.3;
    const n = b.order || 1;
    for (let pr = 0; pr < n; pr++) {
      const along = n === 1 ? 0 : (pr / (n - 1) - 0.5) * spread * 1.8;
      for (let q = 0; q < 2; q++) {
        const off = spread * (q ? 1 : -1);
        const [wx, wy] = shellWobbleAt(b.i * 3.3 + b.k * 1.7 + pr * 5.9 + q * 2.1, spread);
        drawElectronDot(c, mx + ux * along + px * off + wx,
                             my + uy * along + py * off + wy,
                        elemEInk(q ? pk.el : pi.el), false, SHELL_DOT_R,
                        bondDotGain);
      }
    }
  }

  A.forEach((p, i) => {
    const mine = bondsOf[i];
    // What is left after the sharing: an electron per unit of bond order has
    // gone into the gap, so an O in an O=O keeps four, not five.
    const shared = mine.reduce((s, b) => s + (b.order || 1), 0);
    const lone = Math.max(0, (VALENCE[p.el] || 0) - shared);
    if (!lone) return;
    let ax = 0, ay = 0;
    for (const b of mine) {
      const o = A[b.i === i ? b.k : b.i];
      ax += p.x - o.x; ay += p.y - o.y;
    }
    const facing = (ax || ay) ? Math.atan2(ay, ax) : 0;
    const arc = mine.length ? loneArcFrac * Math.PI * 2 : Math.PI * 2;
    const r = shellRadius(p.el, (ATOM_SHELLS[p.el] || [1]).length - 1, 1, worldNucleusR(p.el));
    for (let q = 0; q < lone; q++) {
      const ang = mine.length
        ? facing + (lone === 1 ? 0 : (q / (lone - 1) - 0.5) * arc)
        : facing + q * Math.PI * 2 * 0.6180339887498949;
      const [wx, wy] = shellWobbleAt(ang * 3.1 + i, r, p.el);
      drawElectronDot(c, p.x + Math.cos(ang) * r + wx, p.y + Math.sin(ang) * r + wy,
                      elemEInk(p.el), false, SHELL_DOT_R);
    }
  });
}

// ── The ADD buttons' pictures ───────────────────────────────────────────────
// Each button carries a picture of the molecule it places, drawn by the same
// renderer the scene uses — field lobe, real nucleus, shells and electrons —
// rather than a drawing of its own, so the button and the thing it makes cannot
// drift apart. An O2 at rest is 131 px wide including both halos, so the
// thumbnail is drawn 1:1 into a box that size and shown at half, which gives it
// the crispness of a 2x asset for free.
// Methane is far wider and taller than an O2, so the thumbnail FITS the
// shape rather than assuming it is a horizontal pair: the scale is whatever
// makes the molecule and its halos sit inside the box with a margin. A diatomic
// comes out at the same size it always did, because at that size it is the fit
// that binds and the result is the old 0.8.
const SB_THUMB_W = 164, SB_THUMB_H = 104, SB_THUMB_SHRINK = 0.8;
function sbThumb(cv, shape) {
  cv.width = SB_THUMB_W; cv.height = SB_THUMB_H;
  const c = cv.getContext('2d');
  if (!shape || !shape.length) return;

  // The molecule's own extent, halos included, about its origin.
  let L = 0, R = 0, T = 0, B = 0;
  for (const a of shape) {
    const r = valenceRadius(a.el);
    L = Math.max(L, r - a.lx); R = Math.max(R, r + a.lx);
    T = Math.max(T, r - a.ly); B = Math.max(B, r + a.ly);
  }
  const k = Math.min(SB_THUMB_SHRINK,
                     SB_THUMB_W / Math.max(1, L + R), SB_THUMB_H / Math.max(1, T + B));
  // The atoms stay in BOX coordinates and the transform only scales about the
  // box centre, exactly as the diatomic version did. The field buffer is indexed
  // in the box's own pixels and clamps at 0, so an atom at a negative coordinate
  // would simply lose its lobe — centring the shape here rather than in the
  // transform is what keeps every atom inside the buffer.
  //
  // Centre the shape's BOX, not its origin: a molecule that reaches further one
  // way than the other gets cropped if you centre on its central atom.
  const cx = SB_THUMB_W / 2 + (L - R) / 2, cy = SB_THUMB_H / 2 + (T - B) / 2;
  c.setTransform(k, 0, 0, k, (1 - k) * SB_THUMB_W / 2, (1 - k) * SB_THUMB_H / 2);

  const A = shape.map(a => ({ el: a.el, x: cx + a.lx, y: cy + a.ly }));
  // The scene's own bonding rules, run on this shape in isolation, so the
  // picture shows exactly the bonds — and the orders — the button will place.
  const saved = sandbox.atoms;
  sandbox.atoms = A;
  sbRebuildBonds();
  const bonds = sandbox.bonds;
  sandbox.atoms = saved;
  sbRebuildBonds();

  // The scene's own lobes for bonds at rest: work 0, so the floor of the ramp.
  drawFieldHeatmap(c, bonds.map(b => ({
    x1: A[b.i].x, y1: A[b.i].y, x2: A[b.k].x, y2: A[b.k].y,
    mag: bondShownMag(b.D) * BOND_FIELD_FLOOR * b.contact
         * BOND_FIELD_GAIN * BOND_FIELD_BOOST,
    squeeze: BOND_FIELD_SQUEEZE, load: 0,
  })), SB_THUMB_W, SB_THUMB_H,
    { width: BOND_FIELD_WIDTH, gain: BOND_FIELD_GAIN, colormap: BOND_COLORMAP });

  const P = byLayer(A);                       // same layer order as the scene
  for (const p of P) {
    drawAtomBody(c, p.x, p.y, p.el, valenceRadius(p.el));
    drawShellBands(c, p.x, p.y, p.el, valenceRadius(p.el),
                   elemShellInk(p.el), worldNucleusR(p.el));
  }
  for (const p of P) drawInnerElectrons(c, p);
  for (const p of P) drawNucleons(c, p.x, p.y, p.el, 0, WORLD_NUCLEON_R);
  sbDrawValenceElectrons(c, A, bonds);
}

// ── Placing, dragging, reading out ──────────────────────────────────────────
// ROOM. A new molecule never lands on top of what is already there, or even
// near it: every one of its atoms must sit SB_ROOM radii clear of every atom in
// the scene, measured against the LARGER of the two so an oxygen demands the
// gap an oxygen needs. Three radii is about 90 px for a pair of hydrogens —
// twice their own bond length — so a fresh molecule is unmistakably its own
// thing and the interaction profile (which has faded out by 2x the natural
// length, see SB_RANGE) reads zero across the gap.
//
// The spot is found by scanning the whole legal area rather than by guessing
// and retrying, so "there is nowhere left" is a fact about the scene and not
// about how many times we rolled the dice. When the scan comes up empty the ADD
// buttons grey out, which is the only honest thing to do: the alternative is a
// button that silently does nothing.
const SB_ROOM = 3;                 // clear space, in the larger atom's radii
const SB_EDGE = 14;                // px kept between any atom and the edge
const SB_ROOM_STEP = 12;           // px grid the scan walks

// How much more than the required gap this spot has. Negative means too close.
// `ignore` is a Set of atom indices that do not count as obstacles — what the
// pointer is holding cannot be in its own way.
function sbClearance(x, y, el, ignore) {
  let worst = Infinity;
  for (let i = 0; i < sandbox.atoms.length; i++) {
    if (ignore && ignore.has(i)) continue;
    const a = sandbox.atoms[i];
    const need = SB_ROOM * Math.max(valenceRadius(el), valenceRadius(a.el));
    worst = Math.min(worst, Math.hypot(x - a.x, y - a.y) - need);
  }
  return worst;
}

// Where a new els[0]-els[1] pair can go, laid out horizontally, or null if
// nowhere can. Among the spots that clear, the one nearest a walking ring
// position wins, so repeated presses still fan out around the middle instead of
// all piling into the same corner of the scan order.
// Where a whole SHAPE can go, or null if nowhere can. The legal band for the
// origin is the scene inset by the shape's own reach on each side, so a lopsided
// molecule — one that reaches further one way than the other — gets the room it
// actually needs rather than a square guess.
function sbRoomFor(shape) {
  if (!shape || !shape.length) return null;
  let L = 0, R = 0, T = 0, B = 0;
  for (const a of shape) {
    const r = valenceRadius(a.el);
    L = Math.max(L, r - a.lx); R = Math.max(R, r + a.lx);
    T = Math.max(T, r - a.ly); B = Math.max(B, r + a.ly);
  }
  const x0 = SB_EDGE + L, x1 = sceneW() - SB_EDGE - R;
  const y0 = world.top + SB_EDGE + T, y1 = canvas.height - SB_EDGE - B;
  if (x1 < x0 || y1 < y0) return null;

  const a = sandbox.spawnAt * 1.1;
  const RR = Math.min(sceneW(), canvas.height - world.top) * 0.28;
  const px = (x0 + x1) / 2 + Math.cos(a) * RR;
  const py = (y0 + y1) / 2 + Math.sin(a) * RR;
  return sbScanForRoom(shape, px, py, null);
}

// THE SAME SCAN, AIMED SOMEWHERE ELSE. The ADD buttons want the spot nearest a
// walking ring position so repeated presses fan out; a dropped atom wants the
// spot nearest WHERE IT WAS DROPPED, which is the only difference between the
// two. One scan, two targets, so a dragged atom lands by exactly the rule a
// placed one does and the tab has a single idea of what "there is room" means.
function sbRoomNear(shape, tx, ty, ignore) {
  if (!shape || !shape.length) return null;
  let L = 0, R = 0, T = 0, B = 0;
  for (const a of shape) {
    const r = valenceRadius(a.el);
    L = Math.max(L, r - a.lx); R = Math.max(R, r + a.lx);
    T = Math.max(T, r - a.ly); B = Math.max(B, r + a.ly);
  }
  return sbScanForRoom(shape, tx, ty, ignore,
                       SB_EDGE + L, sceneW() - SB_EDGE - R,
                       world.top + SB_EDGE + T, canvas.height - SB_EDGE - B);
}

function sbScanForRoom(shape, px, py, ignore, X0, X1, Y0, Y1) {
  let x0 = X0, x1 = X1, y0 = Y0, y1 = Y1;
  if (x0 === undefined) {
    let L = 0, R = 0, T = 0, B = 0;
    for (const a of shape) {
      const r = valenceRadius(a.el);
      L = Math.max(L, r - a.lx); R = Math.max(R, r + a.lx);
      T = Math.max(T, r - a.ly); B = Math.max(B, r + a.ly);
    }
    x0 = SB_EDGE + L; x1 = sceneW() - SB_EDGE - R;
    y0 = world.top + SB_EDGE + T; y1 = canvas.height - SB_EDGE - B;
  }
  if (x1 < x0 || y1 < y0) return null;
  let best = null, bestD = Infinity;
  for (let y = y0; y <= y1; y += SB_ROOM_STEP) {
    for (let x = x0; x <= x1; x += SB_ROOM_STEP) {
      let ok = true;
      for (const at of shape) {
        if (sbClearance(x + at.lx, y + at.ly, at.el, ignore) < 0) { ok = false; break; }
      }
      if (!ok) continue;
      const d = Math.hypot(x - px, y - py);
      if (d < bestD) { best = { x, y }; bestD = d; }
    }
  }
  return best;
}

// ── What the ADD buttons place ──────────────────────────────────────────────
// A species is a SHAPE, not a pair of elements: a list of atoms at offsets from
// the molecule's own origin. The diatomics were two atoms laid out horizontally
// in three different places (the spawn, the room scan, the button picture), and
// a five-atom methane does not fit any of them. One list drives all three
// now, so the button's picture is necessarily the thing the button places.
function sbDiatomic(a, b) {
  const r0 = bondLen(a, b);
  return [{ el: a, lx: -r0 / 2, ly: 0 }, { el: b, lx: r0 / 2, ly: 0 }];
}

// The two carbon molecules, both taken straight from MOLECULE_SHAPES so the
// Sandbox and the world cannot draw the same molecule differently. The geometry
// used to live here and be read by the world; it now lives in the shape table
// and is read by this tab, which is the better direction — a molecule's shape
// belongs with the other molecules' shapes, and a tab just asks for one.
function sbMethane()       { return MOLECULE_SHAPES.CHHHH.geometry(); }
function sbCarbonDioxide() { return MOLECULE_SHAPES.OCO.geometry(); }

function sbAmmonia() { return MOLECULE_SHAPES.NHHH.geometry(); }

// HYDRAZINE, and the molecule this tab can now actually build. Its N–N is the
// one bond in the sim whose order is decided by what else is attached, so
// before `sbPromoteBonds` learned to look past the double, two nitrogens laid
// down here always came out as a triple and the four hydrogens paired off
// alone. Pull the hydrogens off one of these and the nitrogens left over find
// the triple by themselves — which is the reaction, done by hand.
function sbHydrazine() { return MOLECULE_SHAPES.NNHHHH.geometry(); }

// METHANE HAS NO OXYGEN, so with it as the only carbon source there would be no
// way to build a C–O on this tab at all. CO2 is the other half of combustion
// and it puts both carbon-oxygen bonds back within reach, which is why the list
// holds the reactants and the products, one button each.
//
// AMMONIA IS THE ONLY WAY NITROGEN GETS IN HERE, and it is the one molecule in
// the sim whose lone pair decides its shape, so this tab — where you can pull
// it apart and put it back — is exactly where it belongs. There is no N2
// button and it needs none: take the hydrogens off two ammonias and the two
// nitrogens left over bond into one, triple and all, by the same rule every
// other molecule here is built by.
const SB_ADDABLE = [
  ['sbAddH2',  'H2',  () => sbDiatomic('H', 'H')],
  ['sbAddO2',  'O2',  () => sbDiatomic('O', 'O')],
  ['sbAddCH4', 'CH4', sbMethane],
  ['sbAddCO2', 'CO2', sbCarbonDioxide],
  ['sbAddNH3', 'NH3', sbAmmonia],
  ['sbAddN2H4', 'N2H4', sbHydrazine],
];
function sbShapeOf(key) {
  const row = SB_ADDABLE.find(r => r[1] === key);
  return row ? row[2]() : null;
}
function sbSyncAddButtons() {
  for (const [id, key, build] of SB_ADDABLE) {
    const b = document.getElementById(id);
    if (!b) continue;
    const shape = build();
    const ok = !!sbRoomFor(shape);
    b.disabled = !ok;
    b.title = ok ? 'Add ' + sbSpeciesName(shape)
                 : 'No room left — delete or clear something first';
  }
}
function sbSpeciesName(shape) { return formulaOf(shape.map(a => a.el)); }

function sbSpawn(key) {
  const shape = typeof key === 'string' ? sbShapeOf(key) : key;
  if (!shape) return;
  const spot = sbRoomFor(shape);
  if (!spot) { sbSyncAddButtons(); return; }
  sandbox.spawnAt++;
  for (const a of shape) sandbox.atoms.push({ el: a.el, x: spot.x + a.lx, y: spot.y + a.ly });
  sbRebuildBonds();
  sbUpdateReadout();
  sbSyncAddButtons();
}

// ── Selection: a dotted outline, the arrow keys, and the X ──────────────────
// A click that does not drag selects instead of moving. Click the middle of a
// molecule — the same band that makes the bond a drag handle — and the whole
// molecule is outlined; click one atom's nucleus and only that atom is. Either
// way the arrow keys then nudge what is outlined, which is the only way to
// place something to the pixel: a drag is as precise as your hand.
//
// The X only appears on a molecule you ADDED and have not changed: an intact H2
// or O2. Products are not deletable, and neither is a lone atom — a reaction
// cannot lose atoms halfway through, and letting one vanish would quietly break
// the energy accounting the whole tab is about. Clearing out a reactant you
// decided you did not want is a different thing, and that is what this is for.
const SB_CLICK_SLOP = 4;           // px of travel still counted as a click
const SB_NUDGE = 4;                // px per arrow press (16 with shift)
const SB_NUDGE_FAST = 16;
const SB_SEL_PAD = 12;             // px between the outline and the atoms
const SB_X_R = 11;                 // px radius of the delete badge

// The atoms the current selection covers, or null if there is no selection.
// A molecule is resolved from its anchor atom every time rather than stored, so
// pulling an atom off a selected water re-reads as the smaller molecule instead
// of outlining a group that no longer exists.
function sbSelAtoms() {
  const s = sandbox.sel;
  if (!s || !sandbox.atoms[s.anchor]) return null;
  if (s.kind === 'atom') return [s.anchor];
  const m = sbMolecules().find(q => q.idx.includes(s.anchor));
  return m ? m.idx : [s.anchor];
}

// Deletable: a whole molecule, two atoms, both the same element, bonded to each
// other. That is exactly an untouched H2 or O2 — what the ADD buttons make.
// Deletable: a whole molecule whose formula is one an ADD button makes — an
// untouched H2, O2, CH4 or CO2. Comparing formulas rather than "two atoms, same
// element" is what lets the polyatomics be deleted too, and it still refuses a
// lone atom and anything the scene built for itself.
function sbSelDeletable(idx) {
  if (!sandbox.sel || sandbox.sel.kind !== 'mol' || !idx || idx.length < 2) return false;
  const f = formulaOf(idx.map(i => sandbox.atoms[i] && sandbox.atoms[i].el).filter(Boolean));
  return SB_ADDABLE.some(([, , build]) => sbSpeciesName(build()) === f);
}

function sbClearSel() { sandbox.sel = null; sandbox.xBox = null; }

function sbDeleteSelection() {
  const idx = sbSelAtoms();
  if (!sbSelDeletable(idx)) return;
  const name = formulaOf(idx.map(i => sandbox.atoms[i].el));
  const kill = new Set(idx);
  sandbox.atoms = sandbox.atoms.filter((_, i) => !kill.has(i));
  sbClearSel();
  sbRebuildBonds();
  sbUpdateReadout();
  sbSyncAddButtons();
  logAction('Sandbox: deleted an ' + name);
}

// Move the selection by whole pixels, clamped as a group so a molecule keeps
// its shape against an edge — the same rule the rigid drag follows. No snap:
// nudging an atom a few px off its natural length is a legitimate thing to
// want, and it is what makes the energy readout move under your hand.
function sbNudge(dx, dy) {
  const idx = sbSelAtoms();
  if (!idx) return;
  const A = sandbox.atoms;
  let lo = -Infinity, hi = Infinity, top = -Infinity, bot = Infinity;
  for (const i of idx) {
    lo = Math.max(lo, 12 - A[i].x);
    hi = Math.min(hi, sceneW() - 12 - A[i].x);
    top = Math.max(top, world.top + 12 - A[i].y);
    bot = Math.min(bot, canvas.height - 12 - A[i].y);
  }
  const mx = hi >= lo ? Math.min(hi, Math.max(lo, dx)) : 0;
  const my = bot >= top ? Math.min(bot, Math.max(top, dy)) : 0;
  for (const i of idx) { A[i].x += mx; A[i].y += my; }
  sbRebuildBonds();
  sbUpdateReadout();
  sbSyncAddButtons();
}

// The outline and its badge. Drawn last so it sits over the field and the
// electrons, and the badge's box is recorded here — where its geometry already
// is — so the click test cannot drift from what is on screen.
function sbDrawSelection(c) {
  sandbox.xBox = null;
  const idx = sbSelAtoms();
  if (!idx) return;
  const A = sandbox.atoms;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const i of idx) {
    const r = valenceRadius(A[i].el) + SB_SEL_PAD;
    x0 = Math.min(x0, A[i].x - r); x1 = Math.max(x1, A[i].x + r);
    y0 = Math.min(y0, A[i].y - r);
    // The element letters hang below each atom, so the box has to clear them
    // too or the outline cuts straight through the labels.
    y1 = Math.max(y1, A[i].y + valenceRadius(A[i].el) + 24);
  }
  c.save();
  c.setLineDash([5, 4]);
  c.lineWidth = 1.5;
  c.strokeStyle = 'rgba(255,255,255,0.72)';
  if (idx.length === 1) {
    // One atom: a ring reads as "this atom", where a box would read as "this
    // little molecule".
    c.beginPath();
    c.arc(A[idx[0]].x, A[idx[0]].y, valenceRadius(A[idx[0]].el) + SB_SEL_PAD, 0, Math.PI * 2);
    c.stroke();
  } else {
    const r = 10;
    c.beginPath();
    c.moveTo(x0 + r, y0);
    c.arcTo(x1, y0, x1, y1, r);
    c.arcTo(x1, y1, x0, y1, r);
    c.arcTo(x0, y1, x0, y0, r);
    c.arcTo(x0, y0, x1, y0, r);
    c.closePath();
    c.stroke();
  }
  c.setLineDash([]);

  if (sbSelDeletable(idx)) {
    const cx = Math.min(sceneW() - SB_X_R - 2, x1);
    const cy = Math.max(world.top + SB_X_R + 2, y0);
    sandbox.xBox = { x: cx, y: cy, r: SB_X_R };
    c.fillStyle = 'rgba(12,10,20,0.92)';
    c.beginPath(); c.arc(cx, cy, SB_X_R, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.8)';
    c.lineWidth = 1.5;
    c.stroke();
    const k = SB_X_R * 0.42;
    c.beginPath();
    c.moveTo(cx - k, cy - k); c.lineTo(cx + k, cy + k);
    c.moveTo(cx + k, cy - k); c.lineTo(cx - k, cy + k);
    c.stroke();
  }
  c.restore();
}

function sbHitX(p) {
  const b = sandbox.xBox;
  return !!b && Math.hypot(p.x - b.x, p.y - b.y) <= b.r + 3;
}

function sbPointer(ev) {
  const r = canvas.getBoundingClientRect();
  return { x: (ev.clientX - r.left) * (canvas.width / r.width),
           y: (ev.clientY - r.top)  * (canvas.height / r.height) };
}

function sbHit(p, frac) {
  const f = frac == null ? 0.8 : frac;
  let best = -1, bestD = Infinity;
  sandbox.atoms.forEach((a, i) => {
    const d = Math.hypot(p.x - a.x, p.y - a.y);
    if (d < valenceRadius(a.el) * f && d < bestD) { best = i; bestD = d; }
  });
  return best;
}

// The bond itself is a handle: grab the gap between two atoms and the whole
// molecule they belong to moves as one rigid piece, so you can rearrange a
// finished water without pulling it apart one atom at a time.
//
// Bonded atoms overlap heavily — a bond is 0.72 of the two radii summed — so an
// atom's own grab disc covers the entire bond, and testing atoms first made the
// bond unreachable: the midpoint of water's O-H grabbed the oxygen. Each
// nucleus therefore keeps a tight disc that wins outright, the middle of the
// bond claims the band between them, and the atom's wide disc is the fallback.
const SB_BOND_GRAB = 16;          // px from the segment that counts as a hit
const SB_ATOM_NEAR = 0.45;        // of the valence radius: the nucleus's own disc
const SB_BOND_BAND = 0.3;         // the middle 40% of the bond is the bond's
function sbHitBond(p) {
  const A = sandbox.atoms;
  let best = -1, bestD = SB_BOND_GRAB;
  sandbox.bonds.forEach((b, n) => {
    const a1 = A[b.i], a2 = A[b.k];
    const dx = a2.x - a1.x, dy = a2.y - a1.y, L2 = dx * dx + dy * dy;
    if (!L2) return;
    // Nearest point on the segment, kept off the ends so the atoms keep theirs.
    let t = ((p.x - a1.x) * dx + (p.y - a1.y) * dy) / L2;
    t = Math.max(SB_BOND_BAND, Math.min(1 - SB_BOND_BAND, t));
    const d = Math.hypot(p.x - (a1.x + dx * t), p.y - (a1.y + dy * t));
    if (d < bestD) { best = n; bestD = d; }
  });
  return best;
}

// What the pointer is over: at most one of an atom and a bond, by the order of
// precedence above.
function sbResolve(p) {
  const near = sbHit(p, SB_ATOM_NEAR);
  if (near >= 0) return { atom: near, bond: -1 };
  const bond = sbHitBond(p);
  if (bond >= 0) return { atom: -1, bond };
  return { atom: sbHit(p), bond: -1 };
}

// The molecule a given bond sits in, as a rigid group pinned to the pointer.
function sbGrabMolecule(bondN, p) {
  const b = sandbox.bonds[bondN];
  const mol = sbMolecules().find(m => m.idx.includes(b.i));
  const idx = mol ? mol.idx : [b.i, b.k];
  return { idx,
    ox: idx.map(i => sandbox.atoms[i].x - p.x),
    oy: idx.map(i => sandbox.atoms[i].y - p.y) };
}

function sbDown(ev) {
  if (!sandbox.on) return;
  const p = sbPointer(ev);
  // The badge takes the click before anything under it does, so the X is
  // clickable even though it sits over the molecule's own grab area.
  if (sbHitX(p)) { sbDeleteSelection(); ev.preventDefault(); return; }
  const h = sbResolve(p);
  sandbox.press = { x: p.x, y: p.y, hit: h };
  if (h.atom >= 0) sandbox.drag = h.atom;
  else if (h.bond >= 0) sandbox.dragMol = sbGrabMolecule(h.bond, p);
  if (sandbox.drag >= 0 || sandbox.dragMol) canvas.style.cursor = 'grabbing';
  ev.preventDefault();
}

function sbMove(ev) {
  if (!sandbox.on) return;
  const p = sbPointer(ev);
  if (sandbox.drag < 0 && !sandbox.dragMol) {
    const h = sbResolve(p);
    sandbox.hover = h.atom;
    sandbox.hoverBond = h.bond;
    canvas.style.cursor = sbHitX(p) ? 'pointer'
                        : (h.atom >= 0 || h.bond >= 0) ? 'grab' : '';
    return;
  }
  if (sandbox.dragMol) {
    // Rigid: the group keeps its shape, and the clamp is applied to the group
    // as a whole so a molecule never deforms against an edge.
    const g = sandbox.dragMol;
    let lo = -Infinity, hi = Infinity, top = -Infinity, bot = Infinity;
    g.idx.forEach((_, q) => {
      lo = Math.max(lo, 12 - g.ox[q]);
      hi = Math.min(hi, sceneW() - 12 - g.ox[q]);
      top = Math.max(top, world.top + 12 - g.oy[q]);
      bot = Math.min(bot, canvas.height - 12 - g.oy[q]);
    });
    // A molecule wider than the canvas has no legal spot, so it just follows.
    const cx = hi >= lo ? Math.min(hi, Math.max(lo, p.x)) : p.x;
    const cy = bot >= top ? Math.min(bot, Math.max(top, p.y)) : p.y;
    g.idx.forEach((i, q) => {
      sandbox.atoms[i].x = cx + g.ox[q];
      sandbox.atoms[i].y = cy + g.oy[q];
    });
  } else {
    const a = sandbox.atoms[sandbox.drag];
    a.x = Math.max(12, Math.min(sceneW() - 12, p.x));
    a.y = Math.max(world.top + 12, Math.min(canvas.height - 12, p.y));
  }
  sbRebuildBonds();     // live, so the number moves with your hand
  sbUpdateReadout();
}

function sbUp(ev) {
  // Dragged out of an ADD button and let go anywhere but the scene: the
  // molecule goes back where it came from instead of landing on the edge.
  if (sbFromButton) {
    sbFromButton = false;
    const held = sandbox.dragMol ? sandbox.dragMol.idx : [];
    const p = ev ? sbPointer(ev) : null;
    const inScene = p && p.x >= 0 && p.x <= sceneW() && p.y >= world.top && p.y <= canvas.height;
    if (!inScene && held.length) {
      sandbox.atoms.length -= held.length;      // they were pushed last
      sandbox.dragMol = null;
      canvas.style.cursor = '';
      sbSnapAll();        // whatever it shoved on the way through settles back
      sbUpdateReadout(); sbSyncAddButtons();
      return;
    }
  }
  const pr = sandbox.press;
  const dragging = sandbox.drag >= 0 || !!sandbox.dragMol;
  // What the hand was holding, kept past the reset below so the drop can be
  // placed. A single atom is a set of one; a grabbed molecule is all of it.
  const held = sandbox.dragMol ? sandbox.dragMol.idx.slice()
             : sandbox.drag >= 0 ? [sandbox.drag] : [];
  sandbox.press = null;
  sandbox.drag = -1;
  sandbox.dragMol = null;
  canvas.style.cursor = '';

  // A press that went nowhere is a click: it selects what it landed on, or
  // clears the selection if it landed on nothing. A press that moved was a
  // drag, and a drag leaves the selection alone.
  if (pr && ev) {
    const p = sbPointer(ev);
    if (Math.hypot(p.x - pr.x, p.y - pr.y) <= SB_CLICK_SLOP) {
      if (pr.hit.atom >= 0) sandbox.sel = { kind: 'atom', anchor: pr.hit.atom };
      else if (pr.hit.bond >= 0) {
        const b = sandbox.bonds[pr.hit.bond];
        if (b) sandbox.sel = { kind: 'mol', anchor: b.i };
      } else sbClearSel();
    }
  }
  if (!dragging) { sbSyncAddButtons(); return; }
  // Settle into the real shape only once you let go: snapping mid-drag would
  // fight the hand.
  sbSnapAll();
  sbPlaceDropped(held);
  sbUpdateReadout();
  sbSyncAddButtons();
}

// ── WHERE A DRAGGED ATOM ACTUALLY LANDS ─────────────────────────────────────
// Dragging an atom out of a molecule already detaches it — `sbRebuildBonds`
// decides bonds by what is near what, so pulling it away is enough. What was
// missing is the other half: letting go in a spot that is already occupied
// left it buried in whatever was there, and `sbRelax` then spent the next
// second shoving the two apart to somewhere neither of them was put.
//
// So a drop that made NO BOND is placed: it keeps the spot it was dropped on
// if that spot is clear, and otherwise slides to the nearest clear one by the
// same scan the ADD buttons use. Only the target differs — the drop point
// instead of the spawn ring — so a dropped atom and a placed one obey one rule.
//
// A drop that DID make a bond is left exactly where the snap put it. That drop
// was the point of the drag: you brought an atom up to a partner to build
// something, and sliding it away to find room would undo the thing you just
// did. Overlap inside a molecule is not overlap, it is a bond.
function sbPlaceDropped(held) {
  if (!held || !held.length) return;
  const A = sandbox.atoms;
  if (held.some(i => i >= A.length)) return;        // the scene changed under us
  const set = new Set(held);
  // Bonded to anything outside the hand? Then it joined something, and it
  // stays where it joined.
  for (const b of sandbox.bonds) {
    if (set.has(b.i) !== set.has(b.k)) return;
  }
  // The dropped thing as a shape about its own centre, which is what the scan
  // takes, plus the centre it is currently sitting at.
  const cx = held.reduce((t, i) => t + A[i].x, 0) / held.length;
  const cy = held.reduce((t, i) => t + A[i].y, 0) / held.length;
  const shape = held.map(i => ({ el: A[i].el, lx: A[i].x - cx, ly: A[i].y - cy }));
  // Already clear where it was let go: that is the spot, and nothing moves.
  const clear = shape.every(at =>
    sbClearance(cx + at.lx, cy + at.ly, at.el, set) >= 0);
  if (clear) return;
  const spot = sbRoomNear(shape, cx, cy, set);
  if (!spot) return;                                // nowhere to go; leave it
  held.forEach((i, q) => { A[i].x = spot.x + shape[q].lx; A[i].y = spot.y + shape[q].ly; });
  sbRebuildBonds();
}

canvas.addEventListener('pointerdown', sbDown);
window.addEventListener('pointermove', sbMove);
window.addEventListener('pointerup', sbUp);

function sbUpdateReadout() {
  const n = sandbox.atoms.length;
  const eEl = document.getElementById('sbEnergy');
  const cEl = document.getElementById('sbCount');
  if (!eEl) return;
  eEl.textContent = Math.round(sbTotalEnergy());
  cEl.textContent = n ? n + (n === 1 ? ' atom' : ' atoms') : 'nothing yet';
}


// DRAG OUT OF A BUTTON. A click still places the molecule wherever there is
// room; press and drag instead and a new one comes out under the pointer and
// rides it like any grabbed molecule, so it can be dropped exactly where you
// want it. It only appears once the pointer has moved, so a click that wobbles
// a pixel is still a click. Let go outside the scene and it is put back.
const SB_BTN_DRAG = 6;             // px of travel before a press becomes a drag
let sbBtnPress = null;             // { key, x, y } while a button is held
let sbFromButton = false;          // the current drag came out of a button
let sbEatClick = false;            // the drag's own click, which must not add one
for (const [id, key] of SB_ADDABLE) {
  const b = document.getElementById(id);
  if (!b) continue;
  b.addEventListener('click', () => {
    if (sbEatClick) { sbEatClick = false; return; }
    sbSpawn(key);
  });
  b.addEventListener('pointerdown', ev => {
    if (b.disabled || ev.button !== 0) return;
    sbBtnPress = { key, x: ev.clientX, y: ev.clientY };
  });
}
window.addEventListener('pointermove', ev => {
  if (!sbBtnPress || !sandbox.on) return;
  if (Math.hypot(ev.clientX - sbBtnPress.x, ev.clientY - sbBtnPress.y) < SB_BTN_DRAG) return;
  const shape = sbShapeOf(sbBtnPress.key);
  sbBtnPress = null;
  if (!shape) return;
  const p = sbPointer(ev);
  const start = sandbox.atoms.length;
  for (const a of shape) sandbox.atoms.push({ el: a.el, x: p.x + a.lx, y: p.y + a.ly });
  const idx = shape.map((_, q) => start + q);
  sandbox.dragMol = { idx, ox: shape.map(a => a.lx), oy: shape.map(a => a.ly) };
  sandbox.press = null;
  sbFromButton = true;
  sbEatClick = true;
  canvas.style.cursor = 'grabbing';
  sbRebuildBonds();
  sbUpdateReadout();
});
window.addEventListener('pointerup', () => {
  sbBtnPress = null;
  // A click only follows if the button was released over itself; clear the
  // flag on the next tick so it cannot swallow a later, genuine click.
  if (sbEatClick) setTimeout(() => { sbEatClick = false; }, 0);
});
document.getElementById('sbClear').addEventListener('click', () => {
  sandbox.atoms = []; sandbox.bonds = []; sandbox.spawnAt = 0;
  sbClearSel();
  sbUpdateReadout(); sbSyncAddButtons(); logAction('Sandbox cleared');
});

{
  const ff = document.getElementById('sbFreeFields');
  ff.checked = sbFreeFields;
  ff.addEventListener('change', () => {
    sbFreeFields = ff.checked;
    sbUpdateReadout();
    logAction('Unbonded atom fields ' + (sbFreeFields ? 'on' : 'off'));
  });
}

// The arrow keys drive whatever is outlined; Escape drops the outline and
// Delete removes a deletable molecule, so the X has a keyboard twin.
document.addEventListener('keydown', e => {
  if (!sandbox.on || !sandbox.sel) return;
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0],
              ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (d) {
    const step = e.shiftKey ? SB_NUDGE_FAST : SB_NUDGE;
    sbNudge(d[0] * step, d[1] * step);
  } else if (e.key === 'Escape') {
    sbClearSel();
  } else if (e.key === 'Delete' || e.key === 'Backspace') {
    sbDeleteSelection();
  } else return;
  e.preventDefault();
});
