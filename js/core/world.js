// ─── World ────────────────────────────────────────────────────────────────────
// A walled box filling the canvas between the toolbar and the energy bar.
// Molecules are rigid bodies: they translate, spin, and bounce elastically off
// one another and off the four walls.
//
// (This was a wrap-around "asteroids" box until walls replaced it, and the wrap
// is BACK as a dev toggle — see `toroidWorld`. The two ideas live side by side
// now rather than one having replaced the other.)

// ─── THE ASTEROIDS BOX ───────────────────────────────────────────────────────
//
// Off the right edge and on at the left. A torus has no walls, which changes
// two things about the physics and one about the picture:
//
//   COLLISIONS need the MINIMUM IMAGE — the shortest of the nine copies of the
//   separation, because a molecule at x=10 and one at x=w-10 are 20 apart, not
//   w-20. Both places that measure a distance between two bodies take one line
//   for it, because both already compute a single centre-to-centre delta and
//   work from that.
//
//   MOMENTUM IS NOW CONSERVED. Walls are external: they flip momentum, and that
//   is the only thing in the sim that ever removed a net drift. Without them a
//   gas that starts with any net momentum keeps it forever and the whole scene
//   slides. `dedriftWorld` already existed for a related reason and is what
//   answers this — see the note there.
//
//   A MOLECULE CAN STRADDLE AN EDGE, and half of it has to be drawn on the
//   other side or it looks like it is being eaten.
//
// IT IS NOW THE DEFAULT for the Reactions world. The walls were only ever the
// simpler thing to build: they are an outside object with no business in a
// picture of a gas reacting with itself, and every bounce off one is a
// momentum the box handed the world from nowhere. The torus has no outside, so
// what the scene does it does to itself. The dev checkbox keeps the walls
// available to compare against.
let toroidWorld = true;

// The shortest signed delta across a periodic axis.
function wrapDelta(d, span) {
  if (!toroidWorld || !(span > 0)) return d;
  if (d >  span / 2) return d - span;
  if (d < -span / 2) return d + span;
  return d;
}
// 'shells'  — a band at each occupied shell radius, the electrons as dots on it
// 'space'   — space-filling
//
// (There was a third, 'trails', which drew each valence electron's recent path
// as a fading streak. It was this sim's original picture and it is gone, along
// with the per-electron ring buffers that fed it and the view zoom that framed
// it; git has them.)
let viewMode = 'shells';
let running = false;

// Atomic masses, in units where H = 1. Used for collision impulses and for the
// kinetic-energy readout, so a bounce off an O2 behaves like a bounce off
// something 16× heavier per atom.
const ATOMIC_MASS = { H: 1, O: 16, He: 4, C: 12, N: 14 };

const world = {
  w: 0, h: 0,          // wrap dimensions
  top: 0,              // canvas y of the world's top edge
  bodies: [],
  breaking: [],        // molecules a collision pulled apart, pending replacement
  time: 0,             // seconds of simulated time since the last respawn
};

// THE BOTTOM ROW of the energy bar — the time wiper and the graph buttons —
// which is the same height whether or not the line graph is open. The world
// stops on top of it; the open graph lies over the world, see-through, rather
// than pushing the world up. 0 where the energy bar is not shown.
function energyBarBaseH() {
  const sbEl = document.getElementById('energyBar');
  if (!sbEl || sbEl.style.display === 'none' || !sbEl.classList.contains('visible')) return 0;
  const btns = document.getElementById('energyBarButtons');
  return btns.offsetHeight + (sbEl.offsetHeight - sbEl.clientHeight);
}

// The world fills the band of canvas between the toolbar and the energy bar's
// bottom row, so nothing can drift behind an opaque panel and look like it
// vanished. The graphs are not opaque: they lie over it.
function syncWorldBox() {
  const tbH  = document.getElementById('toolbar').offsetHeight;
  const sbH  = energyBarBaseH();
  const oldW = world.w, oldH = world.h;
  world.top = tbH;
  // The bar chart owns the right-hand strip on EVERY tab, so the walls stop
  // short of it. Same reason the box stops above the energy bar: a molecule
  // must never be behind an opaque panel looking like it vanished.
  // In WORLD units, which at a zoom under 1 is more than the band measures: the
  // visible strip of screen is a window onto a bigger box. See `sceneZoom`.
  world.w   = sceneW() / sceneZoom;
  world.h   = Math.max(120, canvas.height - tbH - sbH) / sceneZoom;
  syncBarPanel();
  return { oldW, oldH };
}

let nextBodyId = 0;
let nextAtomUid = 1;          // see `uid` in assembleBody — 0 is kept free

// Build a rigid body from a list of element symbols. Atom positions are stored
// once in body-local coordinates; world positions are derived each frame from
// (x, y, angle), so the molecule can never stretch or come apart.
// Where a species' atoms sit, in body-local coordinates before the centre of
// mass is taken out. A chain in a row, except for a BENT TRIATOMIC — water, the
// one the sandbox builds and recombination makes here — whose two outer atoms
// open to the real angle about the middle one instead of lying in a line.
// MOLECULES THAT ARE NOT A ROW, AND BONDS THAT ARE NOT A CHAIN.
//
// Two assumptions held while every species here had at most two atoms with one
// bond between them: atoms lie in a line, and atom k is bonded to atom k-1.
// Methane breaks both. It is a tree, not a chain — four hydrogens on one
// carbon, none of them bonded to each other — and CO2 beside it holds bonds
// whose ORDER no table keyed by the element pair can tell apart (see
// BOND_TYPES: C–O and C=O are the same two elements).
//
// So a species may bring its own geometry and its own bond list, and a bond may
// carry its ORDER as a third entry. Everything that reads a bond goes through
// `bondOrderOf` / `bondEnergyOf`, which fall back to the element-pair tables
// when no order is given — so H2, O2 and water are pixel-for-pixel unchanged.
const MOLECULE_SHAPES = {
  // METHANE IS A CROSS. Four bonds from one centre at CH4_ANGLE, which is the
  // only angle four equal directions can have on a plane; see CH4_ANGLE for why
  // the sim draws that rather than a flattened 109.47. Every bond is a plain
  // single, so no order is written and the element-pair table supplies it.
  CHHHH: {
    geometry: () => {
      const r = bondLen('C', 'H');
      return [{ el: 'C', lx: 0, ly: 0 }].concat([0, 1, 2, 3].map(k => ({
        el: 'H',
        lx: Math.cos(k * CH4_ANGLE) * r,
        ly: Math.sin(k * CH4_ANGLE) * r,
      })));
    },
    bonds: [[0, 1], [0, 2], [0, 3], [0, 4]],
  },
  // CARBON MONOXIDE, which exists here only as the half-built CO2 that
  // recombination passes through — the way OH is the half-built water. Its one
  // bond is written as a DOUBLE so that the carbon ends with two slots free and
  // the oxygen with none, which is what makes `recombSite` pick the carbon
  // without being told to. (A real CO is a triple; this is an intermediate that
  // lives for a few frames, and what it has to get right is which end is open.)
  CO: {
    geometry: () => {
      const r = bondLenFor('C', 'O', 2);
      return [{ el: 'C', lx: -r / 2, ly: 0 },
              { el: 'O', lx:  r / 2, ly: 0 }];
    },
    bonds: [[0, 1, 2]],
  },
  // CARBON DIOXIDE IS STRAIGHT, AND BOTH ITS BONDS ARE DOUBLE.
  //
  // Neither falls out of the generic path. A three-atom molecule with no shape
  // of its own gets water's bend, and `moleculeBonds` would leave the two C–O
  // orders to the element-pair table, which says single. Both have to be said
  // here. With them said, the carbon has spent all four of its electrons and
  // has no lone pairs to bend anything with, which is exactly why it is linear.
  OCO: {
    geometry: () => {
      const r = bondLenFor('C', 'O', 2);
      return [{ el: 'O', lx: -r, ly: 0 },
              { el: 'C', lx:  0, ly: 0 },
              { el: 'O', lx:  r, ly: 0 }];
    },
    bonds: [[0, 1, 2], [1, 2, 2]],
  },
  // AMMONIA. Three plain N-H singles off the nitrogen, fanned at NH3_ANGLE
  // about the +y direction so the open side — where the lone pair goes — faces
  // -y. The orders are left to the element-pair table, which says single, and
  // the nitrogen is then left with 5 - 3 = 2 outer electrons, so the renderer
  // draws it exactly one lone pair without being told to.
  NHHH: {
    geometry: () => {
      const r = bondLen('N', 'H');
      const mid = Math.PI / 2;                 // the fan's middle bond, +y
      return [{ el: 'N', lx: 0, ly: 0 }].concat([-1, 0, 1].map(k => ({
        el: 'H',
        lx: Math.cos(mid + k * NH3_ANGLE) * r,
        ly: Math.sin(mid + k * NH3_ANGLE) * r,
      })));
    },
    bonds: [[0, 1], [0, 2], [0, 3]],
  },
  // HYDRAZINE. Two nitrogens joined by the weakest bond in the sim, with two
  // hydrogens on each — and that single N–N is the whole reason this molecule
  // is the one that comes apart.
  //
  // IT IS TWO AMMONIAS BACK TO BACK, and drawn as exactly that. Each nitrogen
  // is a centre with three bonds fanned at NH3_ANGLE, one of which is the bond
  // to the other nitrogen; the two hydrogens take the other two directions and
  // the 146° gap left over is where that nitrogen's lone pair goes. So the
  // same fan that makes an ammonia read as a Lewis structure makes this one
  // read as two of them, with both lone pairs pointing out along the axis,
  // away from each other — which is what they do.
  //
  // THE ORDER IS WRITTEN HERE, 1. The element-pair table now says 1 for an N–N
  // as well, so this is belt and braces; but a molecule's shape saying what its
  // bonds are is what keeps the spawn, the sandbox and a join from ever
  // disagreeing, and this is the one bond in the sim where the same two
  // elements make either the weakest thing here or the strongest.
  NNHHHH: {
    geometry: () => {
      const rNN = bondLenFor('N', 'N', 1);
      const rNH = bondLen('N', 'H');
      const nx = rNN / 2;
      // side = +1 for the right-hand nitrogen, whose bonds fan about 180°.
      const arm = (side, k) => {
        const mid = side > 0 ? Math.PI : 0;     // towards the other nitrogen
        const a = mid + k * NH3_ANGLE;
        return { lx: side * nx + Math.cos(a) * rNH, ly: Math.sin(a) * rNH };
      };
      return [
        { el: 'N', lx: -nx, ly: 0 },
        { el: 'N', lx:  nx, ly: 0 },
        { el: 'H', ...arm(-1, -1) }, { el: 'H', ...arm(-1, 1) },
        { el: 'H', ...arm( 1, -1) }, { el: 'H', ...arm( 1, 1) },
      ];
    },
    bonds: [[0, 1, 1], [0, 2], [0, 3], [1, 4], [1, 5]],
  },
  // NITROGEN, AND ITS TRIPLE BOND. The order has to be written here for the
  // same reason CO2's doubles do — except that this one the element-pair table
  // would actually get right, since BOND_ORDER says 3 for an N-N. It is written
  // anyway, because a product's shape saying what its bonds are is what keeps
  // the sandbox, the spawn and a join from ever disagreeing about one molecule.
  // Six bonding electrons, one lone pair left on each N: the Lewis structure.
  NN: {
    geometry: () => {
      const r = bondLenFor('N', 'N', 3);
      return [{ el: 'N', lx: -r / 2, ly: 0 },
              { el: 'N', lx:  r / 2, ly: 0 }];
    },
    bonds: [[0, 1, 3]],
  },
};
function moleculeShape(els) { return MOLECULE_SHAPES[els.join('')] || null; }

// Which atoms are bonded to which, as index pairs, with an optional order.
// Atoms with no shape of their own are laid out in a row and each one bonds to
// the previous: a diatomic is [[0,1]], water [[0,1],[1,2]].
function moleculeBonds(els) {
  const shape = moleculeShape(els);
  if (shape) return shape.bonds.map(bd => bd.slice());
  return els.slice(1).map((_, k) => [k, k + 1]);
}

// A bond's order and its dissociation energy, from the bond itself when it says
// so and from the element pair when it does not.
function bondOrderOf(b, bd) {
  return bd[2] || bondOrder(b.atoms[bd[0]].el, b.atoms[bd[1]].el);
}
function bondEnergyOf(b, bd) {
  const elA = b.atoms[bd[0]].el, elB = b.atoms[bd[1]].el;
  return bd[2] ? bondDFor(elA, elB, bd[2]) : bondEnergy(elA, elB);
}

function moleculeGeometry(els) {
  const shape = moleculeShape(els);
  if (shape) return shape.geometry();
  if (els.length === 3) {
    const h = H2O_ANGLE / 2;
    const r1 = bondLen(els[0], els[1]), r2 = bondLen(els[1], els[2]);
    return [
      { el: els[0], lx: Math.cos(h) * r1, ly:  Math.sin(h) * r1 },
      { el: els[1], lx: 0,                ly:  0 },
      { el: els[2], lx: Math.cos(h) * r2, ly: -Math.sin(h) * r2 },
    ];
  }
  const offs = [0];
  for (let k = 1; k < els.length; k++) offs.push(offs[k - 1] + bondLen(els[k - 1], els[k]));
  return els.map((el, k) => ({ el, lx: offs[k], ly: 0 }));
}

// WATER'S PIVOT, EXAGGERATED ON PURPOSE.
//
// A water's true centre of mass sits 3.3 px from the oxygen's nucleus towards
// the two hydrogens — oxygen is 16 of the molecule's 18, so the real answer is
// 11% of the way to the midpoint between the H's, and a spin about it is
// indistinguishable on screen from a spin about the O itself. The point of
// showing a water tumbling is that it does NOT turn about the big atom, so the
// pivot is walked further out until you can see the oxygen itself going round.
//
// This is a deliberate distortion, like the bar chart's raised zero: the number
// is wrong and the behaviour it shows is right. 0.11 on the slider is the
// honest value if you want to see what it really looks like.
let waterPivot = 0.35;             // of the way from O to the midpoint of the H's
const WATER_PIVOT_TRUE = 0.111;

// Water's pivot in the geometry's own coordinates, or null for anything else.
// moleculeGeometry puts the oxygen at the origin with both hydrogens out at
// +lx, so the bisector IS the x axis and the midpoint of the H's is their mean.
function waterPivotLocal(els, geo) {
  if (els.length !== 3 || els[0] !== 'H' || els[1] !== 'O' || els[2] !== 'H') return null;
  return { x: waterPivot * (geo[0].lx + geo[2].lx) / 2,
           y: waterPivot * (geo[0].ly + geo[2].ly) / 2 };
}

// Move the pivot of every water already in the world, so the slider can be
// judged by eye instead of taking effect at the next join. The atoms stay
// exactly where they are on screen: the body's position absorbs the shift of
// its own origin, rotated into world space.
function rebuildWaterPivots() {
  for (const b of world.bodies) {
    const geo = moleculeGeometry(b.els);
    const wp = waterPivotLocal(b.els, geo);
    if (!wp) continue;
    const ox = geo[0].lx - b.atoms[0].lx, oy = geo[0].ly - b.atoms[0].ly;
    const dx = wp.x - ox, dy = wp.y - oy;
    const c = Math.cos(b.angle), s = Math.sin(b.angle);
    b.x += dx * c - dy * s;
    b.y += dx * s + dy * c;
    b.atoms.forEach((at, i) => { at.lx = geo[i].lx - wp.x; at.ly = geo[i].ly - wp.y; });
    // A water caught mid-slide keeps sliding, towards the shape the new pivot
    // gives it — otherwise moving the slider would freeze its atoms wherever
    // the rebuild happened to put them.
    if (b.form > 0) {
      b.atoms.forEach(at => { at.ilx = at.lx; at.ily = at.ly; });
      applyForm(b);
    }
    b.inertia = b.atoms.reduce((a, at) => a + at.m * (at.lx * at.lx + at.ly * at.ly), 0) || 1;
    b.radius = Math.max(...b.atoms.map(at => Math.hypot(at.lx, at.ly) + at.r));
  }
}

// Centre of mass of a list of {el, lx, ly}, in the coordinates it is given in.
function comOf(geo) {
  let mx = 0, my = 0, mt = 0;
  for (const g of geo) {
    const m = ATOMIC_MASS[g.el] || 1;
    mx += g.lx * m; my += g.ly * m; mt += m;
  }
  return { x: mx / (mt || 1), y: my / (mt || 1) };
}

// Build a body from an explicit geometry and bond list. `makeBody` below is the
// species path into this — geometry and bonds from the tables — and a FRAGMENT
// is the other: a molecule that has just lost an atom keeps the coordinates its
// remaining atoms already had, rather than being rebuilt from any table. There
// is no table that could rebuild it: an HCO3 is not a species, it is whatever is
// left, and its atoms have not moved.
function assembleBody(geo, bonds, x, y, heading, speed, spin, nominal = speed) {
  const els = geo.map(g => g.el);
  // Taken out about the CENTRE OF MASS, not the midpoint of the row. For an H2
  // or an O2 they are the same point, so nothing that existed before this moves;
  // for an OH or a water they are not, and the recombination energy below is
  // split between drift and spin about exactly this point.
  let { x: mx, y: my } = comOf(geo);

  const wp = waterPivotLocal(els, geo);
  if (wp) { mx = wp.x; my = wp.y; }

  const atoms = geo.map((g) => ({
    el: g.el,
    lx: g.lx - mx,
    ly: g.ly - my,
    r: ATOM_RADIUS * ELEMENTS[g.el].rScale,
    m: ATOMIC_MASS[g.el] || 1,
    // AN ATOM'S OWN NAME, which outlives every body it is ever part of.
    //
    // Bodies are not edited in place — a break and a join both throw the old
    // ones away and build new ones from `moleculeGeometry`, so an atom object
    // never survives a bond changing. That is fine for the physics, which only
    // ever asks what is in the world now, and useless for FOLLOW ONE ATOM,
    // which has to ask the same question of the same atom across exactly those
    // moments. So the identity is a number carried in the geometry: given here
    // when an atom is first made, and passed along by hand at the three places
    // that take a body apart or put one together (`peelPieces`,
    // `shatterPieces`, `joinBodies`). Anywhere else a body is built the atoms
    // really are new, and a fresh uid is the right answer.
    uid: g.uid != null ? g.uid : nextAtomUid++,
  }));

  const mass = atoms.reduce((a, at) => a + at.m, 0);
  // Moment of inertia about the centre of mass, treating atoms as point masses
  const inertia = atoms.reduce((a, at) => a + at.m * (at.lx * at.lx + at.ly * at.ly), 0) || 1;

  return {
    id: nextBodyId++,
    els, atoms, mass, inertia,
    // Which atoms are bonded to which, as [i, k] or [i, k, order] — see
    // moleculeBonds. The centre-of-mass shift above does not touch the indices,
    // so the list arrives as given.
    bonds,
    alignW: 0,               // angular rate while turning to fit — see stepAlign
    alignSlot: null,         // which of the two slots it settled on
    alignMix: 0,             // how far the turn has taken over from the tumble
    alignGoal: null,
    flare: 0,                // collision brightness, decays towards 0
    flash: 0,                // seconds left of a JOIN's pink — see joinFlashSec
    vib: 0,                  // energy held in the bond; past breakThreshold it lets go
    vibN: 0,                 // collisions' worth currently stacked, up to bondLevels
    sag: 0,                  // share of its motion just given to the bond; fades
    vTarget: nominal,        // nominal speed for this species, tracks temp + dial
    x, y,
    vx: Math.cos(heading) * speed,
    vy: Math.sin(heading) * speed,
    angle: Math.random() * Math.PI * 2,
    spin,                                              // radians per second
    radius: Math.max(...atoms.map(at => Math.hypot(at.lx, at.ly) + at.r)),
    electrons: null,        // filled by buildElectrons just below
  };
}

// A body of a known SPECIES: geometry and bonds both come from the tables.
function makeBody(els, x, y, heading, speed, spin, nominal = speed) {
  return assembleBody(moleculeGeometry(els), moleculeBonds(els),
                      x, y, heading, speed, spin, nominal);
}

// World positions of a body's atoms, optionally offset (used to draw wrapped copies)
// makeBody returns before the bonds list exists on the object it is building,
// so the valence shell is attached here, once the body is complete.
function withElectrons(b) { buildElectrons(b); return b; }

// THE COPIES OF THE BOX A BODY SHOWS UP IN. On the torus a molecule sitting on
// an edge is half outside the box, and the half that is outside belongs on the
// other side — otherwise it looks like it is being eaten. Returns the offsets
// to draw it at, always including (0,0), and only ever more than one for a body
// close enough to an edge to cross it.
const NO_GHOSTS = [[0, 0]];
function bodyGhosts(b) {
  if (!toroidWorld) return NO_GHOSTS;
  const r = b.radius + ATOM_RADIUS;      // a little slack for halos and lobes
  const xs = [0], ys = [0];
  if (b.x - r < 0)       xs.push(world.w);
  if (b.x + r > world.w) xs.push(-world.w);
  if (b.y - r < 0)       ys.push(world.h);
  if (b.y + r > world.h) ys.push(-world.h);
  if (xs.length === 1 && ys.length === 1) return NO_GHOSTS;
  const out = [];
  for (const x of xs) for (const y of ys) out.push([x, y]);
  return out;
}

// ── A HIT SHOWS IN THE LENGTH, NOT ONLY IN THE COLOUR ───────────────────────
// Energy going into a bond's field is energy going into pulling its atoms
// apart, so a loaded bond is a LONGER bond. It was only ever a colour before,
// which left the picture saying that a bond about to break is the same shape
// as one at rest, in a sim whose whole other tab is about watching a bond
// lengthen as you put energy into it.
//
// IT IS DRAWING ONLY. The body stays rigid: its mass, inertia, radius and
// every collision it takes are computed from `b.atoms`, which this never
// touches. Letting the atoms really move would mean real intramolecular
// dynamics and a new energy account to keep, and the books here balance to a
// drift of exactly 0 — this buys the reading without reopening them.
//
// IT TRACKS THE SAME NUMBER THE COLOUR DOES, through one function both call,
// so the stretch and the hue cannot disagree: a bond cannot be drawn stretched
// and cold, or pink and short. With BOND STORAGE on 'hidden' the load is the
// collision flare alone, so a hit still shows and the hidden accumulation stays
// hidden — the stretch keeps that secret exactly as the ramp does.
// 0.30 of its own length at full load, and it is meant to be OBVIOUS. The
// first value here was 0.12, which looked right next to a cold molecule and
// was invisible in play: measured, a hit's peak load is about 0.7 at every
// temperature (median 0.73 / 0.71 / 0.65 at Low / Med / High over 200 events),
// so 0.12 was spending its range on a stretch of 8% that lasted the 0.3 s of
// the flare's decay. At 0.30 the same ordinary hit opens the bond by a fifth
// and the hard ones by a third.
// HOW FAR APART, IN UNITS OF "THEIR CIRCLES JUST STOP OVERLAPPING".
//
// It was a flat 0.30 of the bond's own length, a number with nothing behind
// it, and at a typical hit that moved the atoms about a fifth — real,
// measurable, and nearly impossible to SEE, because the two valence circles
// went on overlapping the whole time. Nothing appears between them, so nothing
// reads as having happened.
//
// At 1.0 a fully loaded bond opens until its two circles are exactly TANGENT.
// The moment a gap appears is the moment the bond is at its limit, which the
// eye catches without being told. Above 1 the gap opens further.
//
// EVERY MOLECULE HERE CAN DO THIS EXACTLY, which is luck worth recording. The
// scale a pair needs is (rA + rB) / r0, and `bondLen` makes every SINGLE bond
// the same fraction of its atoms' radii — so all of them want 1.389. CO2's two
// doubles both want 1.615 and N2's triple wants 1.827, and each of those
// molecules is all one kind of bond. Even hydrazine, whose N–N and N–H are
// different bonds, has both of them single and so both at 1.389. One scale per
// molecule therefore makes EVERY bonded pair tangent at once, with nothing
// left over and no compromise to pick.
let bondStretchGain = 1.0;      // 1 = circles exactly touching, at load 1

function bondDrawLoad(b) { return Math.min(1, Math.max(b.flare, vibLoad(b))); }

// The atoms' local coordinates with that stretch applied: the molecule is
// SCALED UP about its own centre, which is the point it rotates about.
//
// A uniform scale is the only rule that grows EVERY bond by the same share,
// whatever the molecule is shaped like. The obvious alternative — push each
// bond's two ends apart along itself — does not: a methane's carbon is pulled
// equally by four bonds and cannot move at all, so its C–H came out at half
// the stretch a diatomic's bond got from the same load. Measured, 3.14 px on a
// 52.3 px bond where an H–H grew 12%. One load has to mean one stretch or the
// picture is not a reading, and scaling is affine — every pairwise distance
// grows by exactly the same fraction — so it means one stretch everywhere.
//
// It also happens to be what a hot molecule does: breathe.
//
// Returns `b.atoms` untouched when there is nothing to show, which is what
// most bodies on most frames want.
// The scale at which this body's valence circles are exactly touching: the MAX
// over its bonds, so no bonded pair is still overlapping once the tightest one
// has separated. As the note on `bondStretchGain` says, every molecule in the
// sim today has one answer for all of its bonds, so the max is never a
// compromise — it is there for the first molecule that mixes bond orders.
function bondTangentK(b) {
  let k = 1;
  for (const bd of b.bonds) {
    const ai = b.atoms[bd[0]], ak = b.atoms[bd[1]];
    const d = Math.hypot(ak.lx - ai.lx, ak.ly - ai.ly);
    if (d < 1e-6) continue;
    k = Math.max(k, (valenceRadius(ai.el) + valenceRadius(ak.el)) / d);
  }
  return k;
}

function drawLocals(b) {
  const load = bondStretchGain > 0 && b.bonds && b.bonds.length ? bondDrawLoad(b) : 0;
  if (load <= 0) return b.atoms;
  const k = 1 + (bondTangentK(b) - 1) * load * bondStretchGain;
  return b.atoms.map(at => ({ ...at, lx: at.lx * k, ly: at.ly * k }));
}

function bodyAtoms(b, dx = 0, dy = 0) {
  const ca = Math.cos(b.angle), sa = Math.sin(b.angle);
  return drawLocals(b).map((at, i) => ({
    x: b.x + at.lx * ca - at.ly * sa + dx,
    y: b.y + at.lx * sa + at.ly * ca + dy,
    z: 0, el: at.el, i, bodyId: b.id,
  }));
}

// Launch speed in px/s for H2. Fixed, since the speed dial is gone: temperature
// is the only speed control now, which is the honest one — a gas does not have
// a speed knob separate from how hot it is.
//
// 360 is what the dial shipped at (8.0 of 12 x 45), chosen because the world
// has to START fast enough to break its own bonds.
//
// The dose a hit deposits is scale-free in this number by design — the break
// threshold means the same whatever it is — but the collision RATE is not, and
// `VIB_TAU` is fixed in seconds, so the pumping rate (dose x hits per second)
// scales with it. Measured at capacity 3.5, in the old dial's units: 2 broke
// 3/6/4 of six, 4 took 24–85 s, 8 took 34–45 s.
const LAUNCH_SPEED = 360;
function launchSpeed() {
  return LAUNCH_SPEED;
}

// Equipartition: heavier molecules start slower, so every species begins with
// the same kinetic energy — the way a real gas mixture at one temperature does.
// An O2 is 16× the mass of an H2, so it sets off at a quarter the speed.
// Off, every species starts at the dial speed regardless of mass. Dev toggle.
let equipartition = true;
const H2_MASS = 2 * ATOMIC_MASS.H;

// ─── THE SPEED THE DATA MEANS, AND THE SPEED YOU SEE ─────────────────────────
//
// Equipartition says v goes as 1/sqrt(m), and that is true and it tells the
// wrong story. A water is 18 to an H2's 2, so a finished water crosses the
// screen at a THIRD of the speed the hydrogen it was made from did — and it
// arrives there carrying MORE energy, because forming the bond released some.
// The bars say the motion went up and the screen says everything slowed down,
// and a student believes the screen.
//
// So the mass dependence is split in two. `massVisual` is the exponent the
// DRAWING uses; the accounting keeps the true 1/2 whatever the drawing does.
//
//     drawn speed = base x (H2_MASS / m) ^ massVisual
//     true  speed = base x (H2_MASS / m) ^ 0.5
//
// At 0.5 the two are the same and nothing has changed. At 0 every species is
// drawn at the same speed, so the only thing left that can make the screen
// faster or slower is the temperature — which is the reading we want. Between
// them the mass spread is compressed rather than removed.
//
// It is a deliberate distortion of the same kind as water's exaggerated pivot
// and the bar chart's raised zero: the number is wrong and the behaviour it
// shows is right. What keeps it honest is that it is confined to the drawing —
// see `trueMotionEnergy`, which is what the bars' total is anchored from.
// 0.25 is measured, not guessed. Mean body speed on screen two seconds in,
// against the same once the reaction has finished — four runs each at High:
//
//     massVisual   start   end    end/start
//     0.5 (true)    389    302      0.77   <- the complaint: it slows down
//     0.35          368    427      1.16
//     0.25          306    500      1.63   <- this
//     0.15          405    620      1.53
//     0             390    848      2.17
//
// The crossover is just under 0.35. At 0.25 the world plainly ends faster than
// it started, which is the reading the reaction deserves, and a real mass
// difference survives on screen: a water at 0.58 of an H2 rather than 0.33, an
// O2 at half rather than a quarter. At 0 the mass spread is gone altogether.
const MASS_EXP_TRUE = 0.5;
let massVisual = 0.25;       // dev slider; 0.5 = draw the truth

function massRatio(els) {
  const m = els.reduce((a, el) => a + (ATOMIC_MASS[el] || 1), 0);
  return H2_MASS / Math.max(1e-9, m);
}

function speciesSpeed(els) {
  const base = launchSpeed() * tempCurrent;
  if (!equipartition) return base;
  return base * Math.pow(massRatio(els), massVisual);
}

// The same thing with the mass dependence the data means, which is what the
// energy total is anchored from and what the temperature step moves.
function speciesSpeedTrue(els) {
  const base = launchSpeed() * tempCurrent;
  if (!equipartition) return base;
  return base * Math.pow(massRatio(els), MASS_EXP_TRUE);
}

// How much faster than the truth a body is DRAWN. 1 when the two exponents
// agree, and 1 for an H2 at any setting, since the ratio is its own yardstick.
function displayBoost(b) {
  if (!equipartition || massVisual === MASS_EXP_TRUE) return 1;
  return Math.pow(massRatio(b.els), massVisual - MASS_EXP_TRUE);
}

// THE MOTION ENERGY THE DATA MEANS. Measured energy with the drawing's
// distortion taken back out of it: a body drawn s times too fast is carrying
// s^2 times too much, so dividing by s^2 recovers what equipartition would have
// given it. This is the one function that lets the bars stay true while the
// screen is tuned, and it is the reason `massVisual` can be moved at all.
//
// TRANSLATION ONLY. Spin is not set from `speciesSpeed` and carries no display
// boost, so correcting it would be inventing a distortion to undo. Dividing the
// rotational term as well moved the anchored total by a third across the
// slider's range, which is the whole thing this function exists to prevent.
function trueMotionEnergy() {
  return world.bodies.reduce((a, b) => {
    const s = displayBoost(b);
    return a + 0.5 * b.mass * (b.vx * b.vx + b.vy * b.vy) / (s * s)
             + 0.5 * b.inertia * b.spin * b.spin;
  }, 0);
}

// ─── Temperature ──────────────────────────────────────────────────────────────
// A two-state dial on the main toolbar. Switching it does not teleport the world
// to a new speed — `tempCurrent` chases `tempTarget` over about a second, and
// every molecule is rescaled by the per-frame ratio, so you watch the whole
// world accelerate. 3× the speed is 9× the kinetic energy, which the energy
// graph shows honestly.
const TEMP_LOW  = 1;        // the coldest setting, and the bar axis's zero
const TEMP_HIGH = 3;        // High runs at 3× Low
const TEMP_MED  = 2;        // Medium between them. Energy goes as speed squared,
                            // so Low/Med/High is 1x / 4x / 9x the kinetic energy.
const TEMP_LEVELS = { low: TEMP_LOW, med: TEMP_MED, high: TEMP_HIGH };
const TEMP_TAU  = 0.26;     // seconds — exponential approach, quick then settling
// Starts LOW, with strong water on. At Low nothing breaks — that is the
// measured, deliberate design of the threshold, not a shortfall — so the world
// opens calm, and the first thing you do is turn the heat up and watch bonds
// start to go. The old default was HIGH, which opened mid-event; opening cold
// means the breaking is something the student causes rather than arrives into.
let tempLevel   = 'low';
let tempTarget  = TEMP_LEVELS.low;
let tempCurrent = TEMP_LEVELS.low;

function setTemperature(level) {
  tempLevel  = level;
  tempTarget = TEMP_LEVELS[level] || 1;
  document.querySelectorAll('.temp-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.temp === level));
  syncCurveGainSlider();   // the motion placement is per temperature
  logAction('Temperature: ' + level);
}

// Called once per frame with WALL-clock dt, so the ramp takes the same time on
// screen no matter where the playback-speed slider is.
function stepTemperature(rawDt) {
  if (Math.abs(tempTarget - tempCurrent) < 1e-4) { tempCurrent = tempTarget; return; }
  const next = tempCurrent + (tempTarget - tempCurrent) * (1 - Math.exp(-rawDt / TEMP_TAU));
  const k = next / tempCurrent;
  // Turning the temperature up puts energy into the world from outside the
  // physics, so the bar chart's total has to follow it. This is the only thing
  // that moves that total between spawns.
  // Read in TRUE energy, not drawn energy: the thermostat must put the same
  // amount into the books whatever the drawing is doing, or moving the visual
  // slider would quietly change how much a temperature button is worth.
  const before = trueMotionEnergy();
  for (const b of world.bodies) { b.vx *= k; b.vy *= k; b.spin *= k; b.vTarget *= k; }
  totalKJ += kjPerSim() * (trueMotionEnergy() - before);
  tempCurrent = next;
}

// ─── Spawn speed spread ───────────────────────────────────────────────────────
// Speeds are spread around the target with a bell shape rather than a flat
// range: a standard normal resampled until it lands inside ±1σ, so the fastest
// and slowest molecules sit exactly one standard deviation from the peak.
// Rejection, not clamping — clamping would pile molecules onto the two end
// values and put bumps where the distribution should be thinnest.
//
// n is small enough that "Gaussian" is an intent rather than a measurable fact;
// the point is that middling speeds are common and extremes are rare.
const SPEED_SIGMA = 0.25;   // 1σ as a fraction of the mean
const SPIN_SIGMA  = 0.25;

function gaussianUnit() {
  // Box–Muller
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// A standard normal truncated to ±1: the bell between the two bounds.
function truncNormal() {
  let z;
  do { z = gaussianUnit(); } while (z < -1 || z > 1);
  return z;
}

function spreadSpeed(mean) {
  return mean * (1 + truncNormal() * SPEED_SIGMA);
}

function spawnWorld() {
  syncWorldBox();
  // Nothing in the new world is the atom that was being followed, so the panel
  // goes back to the reaction's own graph rather than silently following
  // whatever happens to be handed the same uid later.
  followUid = 0;
  forgetReplay();
  // A new world is a new run: the recorded reaction belonged to the old one.
  if (typeof storyReset === 'function') storyReset();
  world.bodies = [];
  world.breaking.length = 0;
  world.time = 0;

  // Interleave the species so a crowded world does not end up with all the H2
  // crammed into whatever space the O2 left over.
  const queue = [];
  for (const [key, n] of Object.entries(composition)) {
    for (let i = 0; i < n; i++) queue.push(SPECIES[key].els);
  }
  for (let i = queue.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [queue[i], queue[j]] = [queue[j], queue[i]];
  }

  for (const els of queue) {
    const speed = speciesSpeed(els);
    let placed = null;
    // Try for a spot clear of everything already down; after enough tries take
    // what we can get rather than loop forever in a crowded world.
    for (let attempt = 0; attempt < 400; attempt++) {
      const b = withElectrons(makeBody(els, 0, 0,
        Math.random() * Math.PI * 2,
        spreadSpeed(speed),
        truncNormal() * SPIN_SIGMA * 4.8,    // same bell, signed — spin either way
        speed));
      // Placed clear of the walls, so nothing starts the run already embedded
      // in one and gets shoved out on the first step.
      b.x = b.radius + Math.random() * Math.max(1, world.w - 2 * b.radius);
      b.y = b.radius + Math.random() * Math.max(1, world.h - 2 * b.radius);
      const clear = world.bodies.every(o =>
        Math.hypot(o.x - b.x, o.y - b.y) > (o.radius + b.radius) * 1.35);
      placed = b;
      if (clear) break;
    }
    world.bodies.push(placed);
  }
  reactantsAtSpawn = countReactants();   // the denominator for reactantEase
  reactantEase = 1;
  spinCapHits = 0; floorTopUps = 0; energyCreated = 0; fieldsReturned = 0;
  breakCount = 0; vibPeak = 0; breakCostPaid = 0;
  joinCount = 0; recombLatched = false; recombOpenAt = 0;
  syncTempButtons();            // a new run opens the temperature back up
  pullEnter.clear();            // no pair from the old world is still in range
  resetEnergyTrace();
  updateSpeciesCounters();
}
