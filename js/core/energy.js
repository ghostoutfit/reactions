// ─── The kJ/mol scale ─────────────────────────────────────────────────────────
// Everything above is in sim units — pixels, masses where H = 1. The bar chart
// reads in kJ/mol, One Bond's scale, and the conversion is pinned at the one
// place where the two scales actually touch:
//
//   A collision that JUST breaks a bond has, by definition, delivered exactly
//   that bond's dissociation energy. `breakThreshold(b)` dose units <-> D kJ/mol.
//
// The threshold is itself `breakEnergy x D / BOND_ENERGY_MAX`, so D cancels and
// a single rate serves every pair — which it has to, or an O=O and an H-H would
// disagree about what a kJ is:
//
//   D = kJ x breakEnergy x (D / BOND_ENERGY_MAX) x doseUnit()
//   =>  kJ per sim unit = BOND_ENERGY_MAX / (breakEnergy x doseUnit())
//
// `doseUnit()` is a nominal H2's kinetic energy at temperature 1 and
// `launchSpeed()` carries no temperature, so this rate is a constant: changing
// the temperature moves the energy, never the exchange rate.
function kjPerSim() { return BOND_ENERGY_MAX / (breakEnergy * doseUnit()); }

// Energy in fields, in kJ/mol, by One Bond's reckoning exactly: every atom
// carries SB_FREE_ATOM on its own, and each bond discounts its dissociation
// energy by however much of it the bond is still owed. A bond at rest owes all
// of D; one holding collision energy owes less, because that energy has already
// been put in; breaking it pays the remainder, which is why fields RISES when a
// molecule comes apart.
function fieldsKJ() {
  let e = 0;
  for (const b of energyBodies()) {
    e += b.els.length * SB_FREE_ATOM;
    for (const bd of b.bonds) e -= bondEnergyOf(b, bd);
  }
  // Motion is read off the total as the remainder, so leaving the stored term
  // out does not lose it: 'hidden' simply reports it as still being in motion,
  // which is exactly the secret being kept. Breaking still moves the bars by
  // the whole dissociation energy at the moment it happens.
  return e + shownFieldEnergy() * kjPerSim();
}

// THE TOTAL IS A CONSTANT, and motion is read off it as the remainder.
//
// It is anchored once per spawn from what the world actually has — the atoms it
// was given and the speed they were given — and moved only when energy is
// genuinely put in or taken out from outside the physics, which here means the
// temperature buttons. So for a given collection of molecules at a given
// starting speed the two bars always add up to the same number, which is the
// whole point of showing them side by side.
//
// Motion is the derived one rather than the measured one on purpose. Measured,
// it does not balance: `breakSlow` drops a fragment to a quarter of its speed —
// about 94% of its kinetic energy — where the bond it just lost was only worth
// 436 of the ~2990 kJ/mol an H2 carries at High. That dramatisation was asked
// for and is still exactly what the molecules on screen do; what it is not is
// energy accounting, and the bars are the accounting. Measured motion also
// carries the speed band's floor top-ups, which are energy from nowhere.
let totalKJ = 0;
// Anchored from the TRUE motion, so the run's total is the same number whatever
// `massVisual` is set to — the slider moves the picture and never the books.
function anchorEnergyTotal() { totalKJ = fieldsKJ() + kjPerSim() * trueMotionEnergy(); }
// The frame's own total while a clip runs, because a clip held from earlier in
// the run may predate a temperature press, and motion is read off the total as
// the remainder — a stale total would put the whole difference into motion.
function motionKJ() {
  return Math.max(0, (replayShown ? replayShownTotal : totalKJ) - fieldsKJ());
}

// ─── Where the bars count from ────────────────────────────────────────────────
// Honest bars, honestly useless: at High a molecule carries about 2990 kJ/mol of
// motion and its bond is worth 436, so breaking every bond in the scene moves
// 2740 of 20,649 — the motion bar twitches by a tenth and the story is lost.
//
// So both bars are drawn from a RAISED ZERO. This is a deliberate distortion and
// it is labelled as one on the panel.
//
// The motion zero is a fraction of the motion the run would still have with
// EVERY bond broken — `totalKJ` less a free atom each — which is the lowest the
// bar can go while bonds are the only thing spending. So the fraction is also a
// promise about what survives: at 0.96 the bar keeps 4% of that floor, and no
// composition or temperature can push it through zero. Being defined off
// `totalKJ` it needs no anchoring of its own; the temperature carries it.
//
// With the default scene at High that turns a 16% drop into an 82% one:
//   motion 17,389 -> 14,649  becomes  3,326 -> 586
//   fields  3,260 ->  6,000  unchanged, it needs no help
// and the two bars start level instead of six to one, which is the ratio being
// asked for. The sum of the two is still a constant, because what is taken off
// is a constant.
let barZeroAt   = 0;      // of the motion the world holds at the COLDEST setting
let fieldsZeroKJ = 0;     // kJ/mol taken off the field bar; it reads big already

function worldAtomCount() {
  return world.bodies.reduce((a, b) => a + b.els.length, 0);
}

// ─── ONE AXIS FOR EVERY SPEED ────────────────────────────────────────────────
// The chart used to take its full scale from `totalKJ`, and `totalKJ` is
// re-anchored whenever the temperature changes. So the axis moved with the
// thing it was measuring: motion filled about the same share of the chart at
// Low as at High, because at High the chart was bigger. The one fact the panel
// most needs to carry — High is FASTER — was the one thing it could not show,
// and the bars jumped under you as the axis rescaled.
//
// Both ends are now anchored once, at spawn, and left alone:
//
//   the top     the energy this world would hold AT HIGH — the hottest it can
//               get — so Low and Med sit visibly short of the top and the bars
//               grow as you heat it. Within a run motion and fields still trade
//               one for one, so an exothermic reaction is the motion bar
//               growing into the room the fields bar gives up.
//   the zero    a fraction of the motion at LOW, and that fraction ships at 0.
//               The raised zero existed to magnify a small change on an axis
//               that was only ever as tall as the current temperature; with
//               the top now anchored at High there is already room above Low
//               to show the change in, and raising the zero on top of that
//               only squeezes Low towards nothing. Measured with it at 0.85,
//               Low read 2% of the chart; at 0 it reads 10%, which is what
//               "just above zero" should look like. The slider is still there
//               (ACTIVE / "Motion zero at") and it is now a fraction of LOW's
//               motion rather than of the all-bonds-broken motion, so 1 would
//               put the displayed zero exactly at Low.
//
// Neither depends on `tempCurrent`, so changing the temperature now moves the
// BARS and never the axis. Both depend on the composition, which they must —
// twenty-one molecules hold seven times what three do.
let barFullKJ   = 1;      // top of the axis, anchored at spawn
let barMotionZeroKJ = 0;  // displayed zero for the motion bar, anchored at spawn

function motionAtTemp(T) {
  const now = Math.max(0, totalKJ - fieldsKJ());
  const k = T / Math.max(0.01, tempCurrent);
  return now * k * k;                     // energy goes as speed squared
}

// THE SAME NUMBER WITH THE DICE TAKEN OUT, and it is what every ANCHOR uses.
//
// `motionAtTemp` reads the world's measured motion, which at spawn is a roll:
// the launch speeds come off a truncated bell and the spins off another, so
// two worlds of the same reaction at the same temperature do not carry the
// same energy. Anchoring a SCALE to that means the scale is rerolled by every
// press of RESET — measured across ten spawns each, the anchor swung 24.4% for
// hydrogen, 26.6% for methane and 40.1% for hydrazine, and the drawn hump went
// with it: the same reaction came out anywhere from 16.4px to 23.7px tall.
// Nothing can be dialled in against a frame that resizes when you respawn.
//
// So the anchors use the NOMINAL energy instead: every body at its species'
// own speed for that temperature, no spread and no spin. It is deterministic
// — measured spread 0.000% over ten spawns — and it lands within 1.3% to 4.7%
// of the measured average, so the scale it sets is the same scale as before,
// just without the dice. The world's actual motion still varies, and the line
// still sits where that world's energy puts it; what no longer moves is the
// frame it is drawn in.
function nominalMotionKJ(T) {
  const k = T / Math.max(0.01, tempCurrent);
  let e = 0;
  for (const b of world.bodies) {
    const v = speciesSpeedTrue(b.els) * k;
    e += 0.5 * b.mass * v * v;
  }
  return e * kjPerSim();
}

function anchorBarScale() {
  const fieldsNow = fieldsKJ();
  barFullKJ = Math.max(1, fieldsNow + nominalMotionKJ(TEMP_HIGH));
  barMotionZeroKJ = Math.max(0, barZeroAt * nominalMotionKJ(TEMP_LOW));
}

function motionZeroKJ() { return barMotionZeroKJ; }
