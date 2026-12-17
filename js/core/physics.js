// ─── Physics ──────────────────────────────────────────────────────────────────
const RESTITUTION = 1.0;   // 1 = perfectly elastic: total kinetic energy is conserved

// How much of a collision's energy goes into the bonds it lands on, instead of
// back into the molecules' motion. This is the ONE number that makes heating a
// bond cost something: at 0 the old behaviour, where a bond could glow while
// both molecules bounced off at full speed, which is the exact misconception
// the sim otherwise teaches against.
//
// It is applied as restitution, which is what makes it exact rather than
// approximate. A collision with restitution e loses (1 - e^2) of the normal
// centre-of-mass energy, so e = sqrt(1 - fieldConvert) removes PRECISELY the
// amount handed to the bonds. Nothing is created and nothing is rounded.
//
// Raising it does not slow the world down as much as it looks like it should,
// because the speed band tops molecules back up off their own spin — which is
// energy the band creates, and already counted in `energyCreated`.
let fieldConvert = 0.45;

// How visibly a molecule slows when it gives energy to its bond.
//
// The conversion is real — motion energy genuinely drops — but it was invisible
// on screen, and the reason is subtle. The speed band is NOT creating energy
// here: it sells the pair's SPIN to hold their linear speed inside the band. So
// the loss lands on rotation, which is far harder to see than speed. Measured
// over 507 collisions: the impulse alone took -13.5% of the pair's linear
// speed, and after the band it was +0.1%. On the hardest third, -37.6% became
// -2.4%. One hit went 1122 -> 531 -> 813.
//
// Tying the band's floor to the bond's accumulated load did not fix it either:
// a typical hit leaves `vibLoad` near 0.19, which moves the floor about 3%.
// What has to drive it is the energy THIS collision took.
//
// `sag` is that, per body: the share of its own kinetic energy that just went
// into its bond. It decays over SAG_TAU, so the molecule visibly slows on
// impact and winds back up over about a second. Energy goes as v^2, hence the
// square root.
let vibDrag = 0.6;
const SAG_TAU = 0.8;    // seconds for the slowdown to fade

// The speed the band should hold this body at right now.
function bandTarget(b) {
  const v = b.vTarget * motionSpeedScale;
  return b.sag > 1e-4 ? v * Math.sqrt(Math.max(0.05, 1 - vibDrag * b.sag)) : v;
}

// ─── THE WORLD SLOWS WITH THE GRAPH ──────────────────────────────────────────
// The motion line falls into a deep dip as the reactants come apart and rises
// past its start as products form. The atoms did not follow it. Measured on
// hydrazine at MED, the line implied 0.32x the starting speed at the dip and
// the atoms were running at 2.0x: free atoms are lighter, so their nominal
// speed is higher (`speciesSpeed`), and `stepSpeedPreferences` walks every
// fragment's target back up to that nominal within a few seconds, undoing
// `breakSlow`. The world sped up exactly when the graph said it slowed.
//
// So every band target is scaled by one number, worked out each frame:
//   - the speed the line implies, sqrt(line now / line at the start), taken
//     `motionSlowDepth` of the way from 1 (config/reactions.js);
//   - times the reactants' nominal speed over the nominal of what is in the
//     world now, which cancels the light-atoms-run-fast effect, so the average
//     atom lands on that speed rather than above it.
// Visual only: a collision's dose divides the scale back out, as it does
// `displayBoost`, so bonds break exactly as they would unscaled. What it costs
// is time: slower atoms meet less often, so the run is longer near the dip.
let motionSpeedScale = 1;

function atomMeanNominal(bodyEls) {
  let n = 0, v = 0;
  for (const [els, count] of bodyEls) { n += els.length * count; v += els.length * count * speciesSpeed(els); }
  return n ? v / n : 0;
}
function updateMotionSpeedScale() {
  if (!reactionsOn() || motionSlowDepth <= 0 || !reactionCanStart()) { motionSpeedScale = 1; return; }
  const m0 = motionLineShare(0);
  if (!(m0 > 1e-6)) { motionSpeedScale = 1; return; }
  const ratio = Math.max(0, motionLineShare(progressNow) / m0);
  const want = 1 + motionSlowDepth * (Math.sqrt(ratio) - 1);
  const comp = currentReaction().composition;
  const start = atomMeanNominal(Object.keys(comp).filter(k => comp[k] > 0 && SPECIES[k])
                                 .map(k => [SPECIES[k].els, comp[k]]));
  const now = atomMeanNominal(world.bodies.map(b => [b.els, 1]));
  motionSpeedScale = now > 0 && start > 0 ? want * start / now : want;
}

// Rotate towards an absolute angle by at most `max` radians, the short way round.
function turnToward(b, target, max) {
  let d = target - b.angle;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  b.angle += Math.abs(d) <= max ? d : Math.sign(d) * max;
}

// ─── THE TURN INTO POSITION ──────────────────────────────────────────────────
//
// An OH meeting its second hydrogen used to swing into line at a FLAT 32 rad/s
// and stop dead on arrival, which is three discontinuities in a row: the tumble
// stops and the slew starts at full speed, the slew runs at one rate however
// far it has to go, and it hits the target and halts. Clunky is exactly the
// right word for it — nothing in this scene moves like that.
//
// So it is a critically damped approach instead. The body carries an angular
// RATE, started from the tumble it already had, pulled towards the target and
// eased to rest on it. Critically damped means it never overshoots, so a
// molecule cannot wobble into place either.
const ALIGN_FADE = 0.22;      // s to hand over between tumbling and turning
let alignTau  = 0.30;         // s — how long the turn takes to settle
let alignLead = 1.9;          // x the pull range: it starts turning this early

// Unity's SmoothDampAngle, which is the closed-form critically damped step —
// exact for any dt rather than a spring integrated badly at low frame rates.
function smoothDampAngle(angle, target, w, tau, dt) {
  const omega = 2 / Math.max(1e-3, tau);
  const x = omega * dt;
  const expf = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  let err = angle - target;
  err = Math.atan2(Math.sin(err), Math.cos(err));
  const temp = (w + omega * err) * dt;
  return [target + (err + temp) * expf, (w - omega * temp) * expf];
}

// One frame of "turn to fit", blended against the tumble it replaces so that
// BOTH ends of the manoeuvre are smooth: a pair that drifts apart eases back
// into its spin instead of snapping back to it.
function stepAlign(b, dt) {
  if (b.alignTo != null) b.alignGoal = b.alignTo;
  const want = b.alignTo != null ? 1 : 0;
  b.alignMix += (want - b.alignMix) * Math.min(1, dt / ALIGN_FADE);
  if (b.alignGoal == null || b.alignMix <= 1e-3) {
    b.alignGoal = null;
    b.alignMix = 0;
    b.alignSlot = null;             // a fresh approach picks a slot fresh
    b.alignW = b.spin;              // primed, so taking over costs no jump
    b.angle += b.spin * dt;
    return;
  }
  const [na, nw] = smoothDampAngle(b.angle, b.alignGoal, b.alignW, alignTau, dt);
  b.alignW = nw;
  let d = na - b.angle;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  // `recombAlign` is now a CEILING on the rate rather than the rate itself, so
  // the slider still answers the same question: how fast may it turn at most.
  const cap = recombAlign * dt;
  if (Math.abs(d) > cap) d = Math.sign(d) * cap;
  b.angle += d * b.alignMix + b.spin * dt * (1 - b.alignMix);
}

function stepWorld(dt) {
  updateReactantEase();        // see breakEaseMax — one scan, not one per hit
  updateMotionSpeedScale();    // the world slows and speeds with the graph's line
  stepSpeedPreferences(dt);    // see speedWander — a distribution, not one speed
  dedriftWorld(dt);            // see driftDamp — a gas, not a shoal
  // Move, spin, wrap
  for (const b of world.bodies) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    // While the recombination pull is drawing a molecule towards a partner, its
    // drawn rotation is spent turning its open slot to face it instead of
    // tumbling. `spin` is left exactly as it was, so this neither adds nor
    // removes energy and a pair that drifts apart picks its tumble back up.
    stepAlign(b, dt);
    // Atoms closing the last of the way into a bond that has just formed.
    if (b.form > 0) {
      b.form = Math.max(0, b.form - dt / Math.max(0.01, b.formSec));
      applyForm(b);
    }
    if (toroidWorld) {
      // Nothing to bounce off: the box is its own neighbour on all four sides.
      b.x = ((b.x % world.w) + world.w) % world.w;
      b.y = ((b.y % world.h) + world.h) % world.h;
    } else {
      collideWalls(b);
    }
    // Strong water's flash is a FLASH. An ordinary bond's flare fades
    // exponentially, which is right when the colour is also reporting the
    // energy the bond took in — the two tail off together. A strong water took
    // nothing in, so its colour has nothing to report once the contact is over,
    // and a slow exponential tail reads as a bond that is still holding
    // something. It goes out linearly instead, inside a fixed window, so
    // `strongFlareSec` is literally how long the pink can last.
    if (strongWater && isProduct(b)) {
      b.flare = Math.max(0, b.flare - dt / Math.max(0.05, strongFlareSec));
    } else if (b.flare > 1e-4) b.flare *= Math.exp(-dt / FLARE_TAU);
    else b.flare = 0;
    // A JOIN'S OWN FLASH, over the top of whatever the decay above left. Held
    // at full for the first part of the window, then linear to nothing — see
    // joinFlashSec. The max means a bond that is hit while it is still lit
    // keeps the brighter of the two rather than one cancelling the other.
    if (b.flash > 0) {
      b.flash = Math.max(0, b.flash - dt);
      const t = b.flash / Math.max(1e-6, joinFlashSec);
      b.flare = Math.max(b.flare, Math.min(1, t / (1 - JOIN_FLASH_HOLD)));
    }
    // A bond that is left alone cools back down. Without this every molecule
    // breaks eventually, however cold the world is, and Low stops being safe.
    if (b.sag > 1e-4) b.sag *= Math.exp(-dt / SAG_TAU); else b.sag = 0;
    // Vibrational relaxation: the bond hands its energy BACK to the molecule's
    // motion rather than dropping it out of the world. Energy goes as v^2,
    // hence the square root. This is what a bond actually does between
    // collisions — nothing is radiated away here, so the colour softening you
    // see is energy returning to motion, not energy disappearing.
    if (b.vib > 0) {
      const was = b.vib;
      // The last sliver is handed back too, not snapped to zero. Dropping it
      // cost exactly 1e-4 x doseUnit() = 13 energy units every time a molecule
      // was left alone long enough to decay that far — small, but it is the
      // "energy goes nowhere" this whole mechanism exists to not do.
      b.vib = b.vib > 1e-4 ? b.vib * Math.exp(-dt / VIB_TAU) : 0;
      returnFieldEnergy(b, (was - b.vib) * doseUnit());
      // Once what is left is negligible the stack is empty again, so a bond
      // left alone recovers its full capacity rather than staying full forever.
      if (b.vib < breakThreshold(b) * 0.04) b.vibN = 0;
    }
  }
  world.time += dt;

  // Collisions, atom against atom
  for (let i = 0; i < world.bodies.length; i++) {
    for (let j = i + 1; j < world.bodies.length; j++) {
      collidePair(world.bodies[i], world.bodies[j]);
    }
  }

  // Anything the collisions pulled apart is replaced here, after the pass —
  // never inside it, where splicing world.bodies would shift the loop's indices
  // out from under it and let a pair be missed or tested twice.
  // The collision pass can push a body a pixel or two back over an edge after
  // the move wrapped it. Measured, 5 times in a 60 s run — rare, harmless for a
  // frame, and free to tidy here.
  if (toroidWorld) for (const b of world.bodies) {
    b.x = ((b.x % world.w) + world.w) % world.w;
    b.y = ((b.y % world.h) + world.h) % world.h;
  }

  stepDissociation();
  // And the other direction: atoms that have found each other again. After the
  // dissociation pass, for the same reason — it splices world.bodies too.
  stepRecombination(dt);
}

// Velocity of a point on a rigid body, including its spin.
// In 2D the cross product ω × r is (-ω·ry, ω·rx).
function pointVel(b, rx, ry) {
  return [b.vx - b.spin * ry, b.vy + b.spin * rx];
}

// ─── Speed band ───────────────────────────────────────────────────────────────
// Deliberately not pure physics. A molecule leaving a collision is held inside
// the same ±SPEED_SIGMA band the spawn uses, so nothing ends up crawling across
// the screen or streaking off it.
//
// The energy that takes is not discarded — it moves between translation and
// rotation. Too fast and the surplus is spun up; too slow and the shortfall is
// paid for out of the spin. Rotation is the reservoir that lets the band be
// enforced while the body's total kinetic energy stays exactly what the
// collision gave it. Only when the spin would exceed MAX_SPIN, or when there is
// not enough spin to buy the speed-up, does any energy actually change.
let speedBandOn = true;        // dev toggle
let MAX_SPIN    = 14;          // rad/s — past this it is a blur, not a spin
let fieldsReturned = 0; // energy the vibration decay handed back to motion
let spinCapHits = 0;    // diagnostics: times the reservoir could not take it
let floorTopUps = 0;
let energyCreated = 0;   // energy conjured to hold the floor

// Settled across the colliding pair, not one body at a time. A slow molecule
// usually has little spin of its own to spend, but the molecule it just hit is
// normally the fast one — so the pair is the natural place to balance the books.
//
// The pair's total energy is measured first, translation is pulled into band,
// and whatever is left over is what the two spins are set to carry. That
// conserves the pair's energy exactly by construction; the only leaks are the
// spin cap and the case where the floor costs more than the pair has.
// Soft knee. A hard clamp parks every out-of-range molecule on the boundary —
// measured, 40% of the population ended up at exactly the floor speed, which is
// the same pile-up the spawn sampler goes out of its way to avoid.
//
// Instead the outer KNEE fraction of each half-band is compressed: speeds below
// it pass through untouched, speeds above it approach the limit asymptotically
// and never reach it. Continuous at the knee, monotonic, strictly bounded.
const KNEE = 0.35;

function softBand(v, vMin, vMax) {
  const d = (vMax - vMin) / 2 * KNEE;
  if (d <= 0) return v;
  if (v > vMax - d) return vMax - d * Math.exp(-(v - (vMax - d)) / d);
  if (v < vMin + d) return vMin + d * Math.exp(-((vMin + d) - v) / d);
  return v;
}

// A wall is not a partner that can take the surplus, so a bounce is settled
// against the body's own spin. That is less room than settlePairSpeeds has, and
// when there is not enough the shortfall is counted in the same two totals.
function settleBodySpeed(b) {
  if (!speedBandOn) return;
  const v = Math.hypot(b.vx, b.vy);
  if (v < 1e-9) return;
  const vt = bandTarget(b);
  const target = softBand(v, vt * (1 - SPEED_SIGMA), vt * (1 + SPEED_SIGMA));
  if (target === v) return;

  const E0 = 0.5 * b.mass * v * v + 0.5 * b.inertia * b.spin * b.spin;
  const k = target / v;
  b.vx *= k; b.vy *= k;
  const rotBudget = E0 - 0.5 * b.mass * (b.vx * b.vx + b.vy * b.vy);

  if (rotBudget < 0) {                      // floor costs more than the body owns
    b.spin = 0;
    energyCreated += -rotBudget;
    floorTopUps++;
    return;
  }
  let e = rotBudget;
  const cap = 0.5 * b.inertia * MAX_SPIN * MAX_SPIN;
  if (e > cap) { e = cap; spinCapHits++; }
  const dir = b.spin !== 0 ? Math.sign(b.spin) : (Math.random() < 0.5 ? -1 : 1);
  b.spin = dir * Math.sqrt(2 * e / b.inertia);
}

function settlePairSpeeds(A, B) {
  if (!speedBandOn) return;
  const pair = [A, B];
  const E0 = pair.reduce((a, b) =>
    a + 0.5 * b.mass * (b.vx * b.vx + b.vy * b.vy)
      + 0.5 * b.inertia * b.spin * b.spin, 0);

  // 1. Pull each body's speed into its own band
  let changed = false;
  for (const b of pair) {
    const v = Math.hypot(b.vx, b.vy);
    if (v < 1e-9) continue;
    const vt = bandTarget(b);
  const target = softBand(v, vt * (1 - SPEED_SIGMA), vt * (1 + SPEED_SIGMA));
    if (target === v) continue;
    const k = target / v;
    b.vx *= k; b.vy *= k;
    changed = true;
  }
  if (!changed) return;

  // 2. Everything the pair has that translation is not using belongs to spin
  const trans = pair.reduce((a, b) => a + 0.5 * b.mass * (b.vx * b.vx + b.vy * b.vy), 0);
  const rotBudget = E0 - trans;

  if (rotBudget < 0) {
    // The floor costs more than the pair owns — both are slow and neither has
    // spin left to sell. The band wins anyway: the speeds stand and the pair
    // gains the shortfall out of nowhere. This is the one place the sim creates
    // energy, it is counted, and `energySplit()` reports it.
    for (const b of pair) b.spin = 0;
    energyCreated += -rotBudget;
    floorTopUps++;
    return;
  }

  // 3. Hand the budget to the two spins, keeping their ratio and directions so
  //    the character of the collision survives being rebalanced.
  const rotNow = pair.map(b => 0.5 * b.inertia * b.spin * b.spin);
  const rotSum = rotNow[0] + rotNow[1];
  pair.forEach((b, i) => {
    let e = rotBudget * (rotSum > 1e-12 ? rotNow[i] / rotSum : 0.5);
    const cap = 0.5 * b.inertia * MAX_SPIN * MAX_SPIN;
    if (e > cap) { e = cap; spinCapHits++; }   // the one place energy leaves
    const dir = b.spin !== 0 ? Math.sign(b.spin) : (Math.random() < 0.5 ? -1 : 1);
    b.spin = dir * Math.sqrt(2 * e / b.inertia);
  });
}

// ─── Walls ────────────────────────────────────────────────────────────────────
// Perfectly elastic: a molecule leaves with exactly the energy it arrived with.
//
// The contact is at the ATOM that reaches the wall, not at the molecule's
// centre, so the same rigid-body impulse runs as for a molecule-molecule hit and
// a corner-on bounce sets the molecule spinning. Hitting a wall square on, with
// the bond axis along the normal, produces no spin at all — same as a head-on
// collision, and for the same reason: no torque arm.
const WALL_RESTITUTION = 1.0;

function wallImpulse(b, rx, ry, nx, ny, depth) {
  const [vx, vy] = pointVel(b, rx, ry);
  const vn = vx * nx + vy * ny;
  if (vn < 0) {                             // moving into the wall, not already leaving
    const rn = rx * ny - ry * nx;
    const invMassSum = 1 / b.mass + rn * rn / b.inertia;
    const jImp = -(1 + WALL_RESTITUTION) * vn / invMassSum;
    b.vx += jImp * nx / b.mass;
    b.vy += jImp * ny / b.mass;
    b.spin += rn * jImp / b.inertia;
    // A wall does NOT touch the bond. It deposits no energy into it (walls
    // never call queueIfBroken), so it must not light it up either: `flare`
    // feeds the colour's load, and a bond flashing towards pink off a wall
    // would read as the wall having put energy into it. The wall is scenery,
    // not a molecule — it changes where this one is going, nothing else.
    settleBodySpeed(b);
  }
  b.x += nx * depth;                        // lift clear so it cannot stick
  b.y += ny * depth;
}

// Each atom is tested against all four walls. b.x moves as contacts resolve, so
// the atom's world position is recomputed for every one of them — a molecule in
// a corner is touching two walls at once.
function collideWalls(b) {
  const ca = Math.cos(b.angle), sa = Math.sin(b.angle);
  for (const at of b.atoms) {
    const rx = at.lx * ca - at.ly * sa, ry = at.lx * sa + at.ly * ca;
    let d;
    if ((d = at.r - (b.x + rx))           > 0) wallImpulse(b, rx, ry,  1,  0, d);
    if ((d = (b.x + rx) + at.r - world.w) > 0) wallImpulse(b, rx, ry, -1,  0, d);
    if ((d = at.r - (b.y + ry))           > 0) wallImpulse(b, rx, ry,  0,  1, d);
    if ((d = (b.y + ry) + at.r - world.h) > 0) wallImpulse(b, rx, ry,  0, -1, d);
  }
}

function collidePair(A, B) {
  // The whole pair is measured from this one delta, so wrapping it here is the
  // whole of minimum-image collision on the torus.
  const cdx = wrapDelta(B.x - A.x, world.w), cdy = wrapDelta(B.y - A.y, world.h);
  if (Math.hypot(cdx, cdy) > A.radius + B.radius) return;   // broad phase

  const ca = Math.cos(A.angle), sa = Math.sin(A.angle);
  const cb = Math.cos(B.angle), sb = Math.sin(B.angle);

  for (const pa of A.atoms) {
    // Atom offsets from each body's centre, in world axes
    const rax = pa.lx * ca - pa.ly * sa, ray = pa.lx * sa + pa.ly * ca;
    for (const pb of B.atoms) {
      const rbx = pb.lx * cb - pb.ly * sb, rby = pb.lx * sb + pb.ly * cb;

      // Vector from atom a to atom b, across the wrap
      const dx = cdx + rbx - rax, dy = cdy + rby - ray;
      const dist = Math.hypot(dx, dy);
      const minDist = pa.r + pb.r;
      if (dist >= minDist || dist === 0) continue;

      const nx = dx / dist, ny = dy / dist;   // contact normal, A → B

      const [vax, vay] = pointVel(A, rax, ray);
      const [vbx, vby] = pointVel(B, rbx, rby);
      const vn = (vbx - vax) * nx + (vby - vay) * ny;
      if (vn > 0) continue;                   // already separating

      // Rigid-body impulse: the rotational terms are what make a glancing hit
      // set the molecule spinning instead of just shoving it sideways.
      const rnA = rax * ny - ray * nx;
      const rnB = rbx * ny - rby * nx;
      const invMassSum = 1 / A.mass + 1 / B.mass
                       + rnA * rnA / A.inertia + rnB * rnB / B.inertia;

      // Only a molecule can hold vibration; a free atom has no bond to put it
      // in, so a hit on one stays perfectly elastic and the pair keeps all of
      // its motion. With nobody to take it, converting would just delete it.
      // Strong water counts as having nowhere to put it, exactly like a free
      // atom, so the hit stays elastic rather than quietly destroying energy.
      const storers = (canStoreVib(A) ? 1 : 0) + (canStoreVib(B) ? 1 : 0);
      const conv    = storers ? fieldConvert : 0;
      const rest    = Math.sqrt(Math.max(0, 1 - conv));
      const jImp = -(1 + rest) * vn / invMassSum;

      A.vx -= jImp * nx / A.mass;  A.vy -= jImp * ny / A.mass;
      B.vx += jImp * nx / B.mass;  B.vy += jImp * ny / B.mass;
      A.spin -= rnA * jImp / A.inertia;
      B.spin += rnB * jImp / B.inertia;

      // Light the bond up for a moment. jImp / (mass x nominal speed) is near 1
      // for a square hit at the speed this species normally travels, so a hard
      // collision flares and a graze barely registers.
      A.flare = Math.min(1, A.flare + jImp / (A.mass * Math.max(1, bandTarget(A))));
      B.flare = Math.min(1, B.flare + jImp / (B.mass * Math.max(1, bandTarget(B))));

      // Exactly the energy the restitution above took out of the motion,
      // shared between the bonds that can hold it. 1/invMassSum is the
      // contact's effective mass, rotation included, so a glancing hit that
      // mostly spins the pair deposits correspondingly less.
      if (storers) {
        // What the hit was worth is read in TRUE speeds, not drawn ones. The
        // dose a collision deposits goes as the square of the closing speed, so
        // drawing the heavy molecules faster makes every hit they are in land
        // harder — measured, at `massVisual` 0 the world broke 4.3 times as
        // many bonds in 90 s as it did at 0.5. A slider that rewrites the
        // reaction's dynamics is not a visual slider, so the boost comes back
        // out here. Exact when the pair are boosted alike, since then the
        // closing speed is boosted by exactly that much; the geometric mean in
        // between, which is the right shape and the honest approximation.
        // `motionSpeedScale` comes back out the same way, and exactly: it
        // scales every body alike. See updateMotionSpeedScale.
        const taken = conv * 0.5 * (1 / invMassSum) * vn * vn
                    / (displayBoost(A) * displayBoost(B))
                    / (motionSpeedScale * motionSpeedScale);
        queueIfBroken(A, taken / storers);
        queueIfBroken(B, taken / storers);
      }

      // Push the pair apart so they do not stay interlocked and re-collide
      const overlap = minDist - dist;
      const push = overlap / (1 / A.mass + 1 / B.mass) * 0.8;
      A.x -= push * nx / A.mass;  A.y -= push * ny / A.mass;
      B.x += push * nx / B.mass;  B.y += push * ny / B.mass;

      scatterPair(A, B);
      settlePairSpeeds(A, B);
      return;   // one contact per pair per frame keeps the response stable
    }
  }
}

// ─── A COLLISION IS NOT AS DETERMINED AS THIS ONE IS ─────────────────────────
// Two rigid bodies in a plane, hit by a hard-sphere impulse along the contact
// normal, come out of a collision with an outcome fixed entirely by how they
// went in. Do that a few thousand times with molecules the band is already
// holding to one speed and the population organises itself: measured on a
// finished water world, the mean unit velocity had a magnitude of 0.70, where
// fourteen independently aimed molecules would sit near 1/sqrt(14) = 0.27.
// That is a flock, and it is why the products looked like they were moving
// about mechanically together rather than as a gas.
//
// The missing ingredient is real. A molecule here is a disc in a plane; the
// thing it stands for is a shape in three dimensions, and every collision it
// has deflects it out of the plane we are drawing. Flattening that away does
// not just lose a direction, it loses the DECORRELATION — in 2D the same two
// shapes meeting at the same angle always leave the same way.
//
// So each contact rotates the pair's relative velocity by a small random
// angle. It is put back exactly where the lost degree of freedom would have
// taken it, and it costs nothing at all:
//
//   momentum  sum m*v = M*vcom + R(sum m*(v - vcom)) = M*vcom + R(0) = M*vcom
//   energy    KE = 1/2 M|vcom|^2 + sum 1/2 m|v - vcom|^2, and |R(u)| = |u|
//
// A rotation about the pair's own centre of mass leaves both sums untouched —
// not approximately, identically — so this cannot appear in the audit however
// hard it is turned up. It is the one way to add randomness here that the
// energy books cannot notice.
let collisionScatter = 0.35;        // radians, 1 sigma, on each contact

function scatterPair(A, B) {
  if (collisionScatter <= 0) return;
  const M = A.mass + B.mass;
  const cvx = (A.mass * A.vx + B.mass * B.vx) / M;
  const cvy = (A.mass * A.vy + B.mass * B.vy) / M;
  const th = truncNormal() * collisionScatter;
  const c = Math.cos(th), sn = Math.sin(th);
  for (const b of [A, B]) {
    const ux = b.vx - cvx, uy = b.vy - cvy;
    b.vx = cvx + ux * c - uy * sn;
    b.vy = cvy + ux * sn + uy * c;
  }
}

// ─── THE WHOLE GAS DRIFTING AS ONE ───────────────────────────────────────────
// Chasing the swarm turned up something simpler than flocking. Measured on a
// finished water world, the mean unit velocity had magnitude 0.70 against the
// 0.27 fourteen independent molecules would give — and the NET MOMENTUM, as a
// share of the summed |momentum|, was 0.69. The two track each other across
// every setting tried. So the products were not aligning with each other; the
// entire gas was drifting bodily across the box, and that is what reads as a
// shoal, because a shoal is exactly a population with a common velocity.
//
// Where it comes from: collisions conserve momentum exactly, so whatever net
// momentum the spawn happens to hand out stays. The walls flip it rather than
// remove it, and the speed band scales velocities without touching direction,
// so nothing in here ever damped it out. A real gas in a box that is sitting
// still has no net momentum, and neither should this one.
//
// So the drift is damped towards zero, and its energy is handed straight back
// as speed. The subtraction removes 1/2 M |vcom|^2; the rescale that follows
// puts exactly that much back into the molecules' own motion, which is where
// it should have been. Energy is conserved to the arithmetic, direction is
// untouched by the rescale, and what is left is the thermal motion without the
// bulk slide.
let driftDamp = 1.5;                // per second; 0 leaves the drift alone

function dedriftWorld(dt) {
  if (driftDamp <= 0 || world.bodies.length < 2) return;
  let M = 0, px = 0, py = 0, E0 = 0;
  for (const b of world.bodies) {
    M += b.mass; px += b.mass * b.vx; py += b.mass * b.vy;
    E0 += 0.5 * b.mass * (b.vx * b.vx + b.vy * b.vy);
  }
  if (M <= 0 || E0 <= 1e-9) return;
  const k = Math.min(1, driftDamp * dt);
  const cvx = px / M * k, cvy = py / M * k;
  if (Math.hypot(cvx, cvy) < 1e-9) return;
  let E1 = 0;
  for (const b of world.bodies) {
    b.vx -= cvx; b.vy -= cvy;
    E1 += 0.5 * b.mass * (b.vx * b.vx + b.vy * b.vy);
  }
  if (E1 <= 1e-9) return;
  const sc = Math.sqrt(E0 / E1);
  for (const b of world.bodies) { b.vx *= sc; b.vy *= sc; }
}

// ─── EVERY MOLECULE ITS OWN PREFERRED SPEED ──────────────────────────────────
// `spawnWorld` spreads the speeds it launches with — `spreadSpeed`, +/-
// SPEED_SIGMA — and then hands the band the UNSPREAD nominal as `vTarget`, so
// the band spends the next few seconds undoing exactly the variety the spawn
// went to the trouble of creating. Measured on a finished water world: the
// spread of `vTarget` across fourteen waters was **0**, every one of them 624,
// and eight of the fourteen had piled up within 50 px/s of the band's lower
// knee at 468. One speed, shared by everything, which is the other half of why
// they moved like a shoal.
//
// A real gas does not have one speed, it has a distribution, and an individual
// molecule does not keep its place in that distribution — it is fast for a
// while and then slow. So each body's target wanders: pulled back towards its
// species' nominal, kicked every frame, which is an Ornstein-Uhlenbeck walk
// with a stationary spread of `SPEED_SIGMA * speedWander` and a crossing time
// of VTARGET_TAU.
//
// This one DOES touch the energy books, unlike the scatter above, because the
// band enforces whatever target it is given. It is close to neutral across the
// population — the targets it raises and lowers are drawn from one distribution
// about the same mean — but it is not exactly neutral, and `energyCreated` is
// the number to watch when changing it.
let speedWander = 1;                // x SPEED_SIGMA; 0 = one shared target
const VTARGET_TAU = 3.0;            // seconds to wander across the distribution

function stepSpeedPreferences(dt) {
  if (!speedBandOn || speedWander <= 0) return;
  // exactBreakCost pins each fragment's target to the speed it actually left
  // with, on purpose, so that nothing gets topped up out of nowhere. Wandering
  // the targets would walk straight back into what that mode exists to avoid.
  if (exactBreakCost) return;
  const k = Math.min(1, dt / VTARGET_TAU);
  const sd = SPEED_SIGMA * speedWander;
  for (const b of world.bodies) {
    const nom = speciesSpeed(b.els);
    b.vTarget += (nom - b.vTarget) * k + nom * sd * Math.sqrt(2 * k) * truncNormal();
    b.vTarget = Math.max(nom * 0.3, Math.min(nom * 1.9, b.vTarget));
  }
}

// ─── Dissociation ─────────────────────────────────────────────────────────────
// Collisions pump energy into a molecule's bond, the bond holds it for a while,
// and when it holds more than the bond is worth the molecule comes apart. One-
// way, for now: the halves drift off as free atoms and nothing puts them back,
// so a hot world gradually comes apart until there is nothing left to break.
//
// This replaced a single-hit test — break if one collision is harder than X —
// which had two problems, both measured rather than guessed:
//
//   1. It threw away every hit but the biggest. In 600 s an O2 took 190 hits
//      from free H atoms and none of them counted for anything.
//   2. It could not be satisfied by a light atom at all. Hardness was
//      jImp / (mass x speed), with the mass being the TARGET's, so an H
//      (mass 1) hitting an O2 (mass 32) peaked at 1.50 over those 190 hits
//      against a threshold of 4.0. Only another O2 could ever break an O2,
//      which made a part-broken world a dead end: once the O2s had missed each
//      other, nothing left in the world could touch them.
//
// The honest quantity is the kinetic energy in the centre-of-mass frame, which
// is what a collision actually has available to deposit:
//
//     E = 1/2 x mu x vn^2,  mu = 1 / invMassSum, the contact's effective mass
//
// and that fixes (2) on its own. Equipartition gives every species the same
// kinetic energy, so a light atom moves fast enough to carry as much energy as
// a heavy one — a free H at High carries about half what an O2-on-O2 hit does,
// instead of a fortieth. A fast H can break an O2 now because it genuinely has
// the energy to, not because anything was special-cased for it.
let breakBonds  = true;    // dev toggle
let breakEnergy = 1.5;     // vibration a bond can hold before it lets go
let colourFull  = 0.8;     // full pink at this FRACTION of capacity — see vibLoad
let VIB_TAU     = 2.2;     // seconds — how long a bond holds what it was given
let breakKick   = 0.22;    // separation speed given to the halves, x nominal

// How much slower a free atom runs than equipartition alone would have it.
//
// Breaking a bond ABSORBS energy — 436 kJ/mol for an H-H — so a gas that has
// dissociated is colder than the one it came from. Without this the sim says
// the opposite: equipartition gives a fragment sqrt(2) x its parent's nominal
// speed, because it has half the mass, so both species sped UP by about 41% on
// breaking and `breakKick` added more on top. A fully broken world ran faster
// than an intact one, which is exactly backwards.
//
// The speed band is why this has to be a change of NOMINAL speed and not just
// a one-off scaling of the velocities: the band would pull a slowed fragment
// straight back up to whatever vTarget says. 0.5 against equipartition's
// sqrt(2) leaves a free atom at 0.71 x its parent's nominal — a ~29% drop, the
// same for H and for O, so the whole world slows together.
let breakSlow   = 0.25;
let breakCostPaid = 0;     // energy the dissociation absorbed, for the books
let breakCount  = 0;       // diagnostics: molecules broken this run
let vibPeak     = 0;       // diagnostics: most vibration held this run

// One dose unit is the kinetic energy of a nominal H2 at temperature 1. The
// dial cancels out of that ratio; the temperature does not — deliberately, the
// same way the old measure worked. Energy goes as speed squared, so High is
// about 9x the dose per hit and about 3x as many hits: ~27x the pumping rate
// for ~3x the speed. That is the whole separation between Low and High, and it
// is why no tempLevel test appears anywhere in here.
function doseUnit() {
  const v = Math.max(1, launchSpeed());
  return 0.5 * H2_MASS * v * v;
}

// How many bonds each atom is in. A molecule here is a TREE, so an atom with
// exactly one is a leaf: the bond holding it is the one that can take a single
// atom off the end.
function bondDegrees(b) {
  const deg = b.atoms.map(() => 0);
  for (const [i, k] of b.bonds) { deg[i]++; deg[k]++; }
  return deg;
}

// THE BOND THAT WOULD ACTUALLY LET GO: the weakest bond with a free end.
//
// With two atoms there was only ever one candidate and this question did not
// exist. With a tree there can be several, and the weakest of them is not
// necessarily one that breaking would take an atom off: in a molecule whose
// weakest bond sits in the middle, pulling it would throw off a fragment rather
// than an atom. The weakest bond with a LEAF on one end is the one that goes.
// Methane is the easy case — every one of its four bonds is a leaf — and the
// rule is here for the moment one is not.
//
// Every number the break uses comes from this one bond: the threshold it has to
// clear, how many hits it can stack, and what the dissociation costs. A tree
// with any bonds at all has a leaf, so this is never null for a molecule.
function breakableBond(b) {
  let best = null, bestD = Infinity;
  if (!b.bonds.length) return null;
  const deg = bondDegrees(b);
  for (const bd of b.bonds) {
    if (deg[bd[0]] !== 1 && deg[bd[1]] !== 1) continue;
    const D = bondEnergyOf(b, bd);
    if (D < bestD) { bestD = D; best = bd; }
  }
  return best;
}

// What the bond is worth, in those same units, scaled by its real dissociation
// energy — so an O=O holds 495/436 as much as an H-H before it goes.
function bondEnergyFactor(b) {
  if (b.els.length < 2) return 0;
  const bd = breakableBond(b);
  return bd ? bondEnergyOf(b, bd) / BOND_ENERGY_MAX : 0;
}

// ─── THE LAST FEW REACTANTS GO EASIER ────────────────────────────────────────
// A reaction that is nearly done drags. The last intact O2 has twenty-odd free
// atoms to be hit by and most of them are light, so it sits there taking small
// doses that leak away between them while the scene looks finished and is not.
// This makes a reactant's bond progressively cheaper to break as its own kind
// runs out: at full population nothing changes at all, and by the last one the
// threshold is divided by `breakEaseMax`.
//
// IT CHANGES WHEN, NOT WHAT. The energy a break puts into fields is set by the
// bond that stopped existing — `fieldsKJ` is free atoms less the D of every
// bond still standing — and D is not in this. Lowering the threshold only means
// the bond lets go holding less stacked vibration; the step in the fields bar
// is the same size whenever it comes. This is a kinetic nudge, nothing else,
// and the numbers below were measured to confirm it.
//
// REACTANTS ONLY. A product must not become easier to pull apart as the run
// goes on — that is the opposite of what the run is for — and an intermediate
// like OH is not a reactant either. `isReactant` asks the current reaction's
// own composition what it spawned, so nothing here names a molecule.
let breakEaseMax = 3;        // divide the last reactant's threshold by this
let reactantsAtSpawn = 0;    // how many there were, set by spawnWorld
let reactantEase = 1;        // recomputed once a frame, not per collision

function isReactant(b) {
  if (b.els.length < 2) return false;
  const unit = currentReaction().composition;
  const key = speciesKey(b.els);
  for (const k of Object.keys(unit)) {
    if ((unit[k] || 0) > 0 && SPECIES[k] && speciesKey(SPECIES[k].els) === key) return true;
  }
  return false;
}

function countReactants() {
  let n = 0;
  for (const b of world.bodies) if (isReactant(b)) n++;
  return n;
}

// Once per frame rather than per call: `breakThreshold` is asked on every
// collision, and a scan of the world inside that would be a loop inside a loop
// for a number that cannot change between two collisions in the same frame.
function updateReactantEase() {
  if (reactantsAtSpawn <= 0 || breakEaseMax <= 1) { reactantEase = 1; return; }
  const gone = 1 - countReactants() / reactantsAtSpawn;
  reactantEase = 1 + (breakEaseMax - 1) * Math.max(0, Math.min(1, gone));
}

// ── ACTIVATION ENERGY, PER REACTION ─────────────────────────────────────────
// A multiplier on what this reaction's own reactants have to take before a
// bond lets go. It is the activation energy and nothing else: 1 is the dial's
// own tuning, above 1 means a hotter world is needed to start it, below 1
// means a cooler one will do.
//
// IT CHANGES WHEN, NOT WHAT, exactly as `breakEaseMax` does. The energy a
// break puts into the fields is set by the bond that stopped existing, and D is
// not in this — so the bars, the curve and the totals are untouched and only
// the temperature at which anything happens moves. That is what an activation
// energy IS, and it is why a catalysed reaction and an uncatalysed one end up
// at the same place by different roads.
//
// REACTANTS ONLY, like the ease it sits beside: a product is not what the
// activation energy is about, and an intermediate is not a reactant.
//
// IT IS SET IN THE TABLE AND THERE IS NO DIAL FOR IT. There was, and it wrote
// whichever reaction happened to be loaded, which puts every dialled-in value
// in `REACTIONS` one stray drag from being something else. These are measured
// numbers; they belong beside the reaction they were measured for.
//
// Hydrogen and methane ship at 1.6, the uncatalysed road that
// `ACTIVATION_UNCATALYSED` is named for and that the drawn barrier is scaled
// against. Hydrazine ships at 0.55 — under a quarter of it — which is the
// catalyst, and what puts it within reach of MED where the other two need
// HIGH. Since `startsAt` holds MED shut by rule, these are free to be set
// purely on how PROMPTLY a reaction starts once its temperature is pressed.
function reactionActivation() {
  const a = currentReaction().activation;
  return a == null ? 1 : a;
}

function breakThreshold(b) {
  if (reactantBlocked(b)) return Infinity;
  const f = bondEnergyFactor(b);
  if (!f) return Infinity;
  const r = isReactant(b);
  return breakEnergy * f * (r ? reactionActivation() : 1) / (r ? reactantEase : 1);
}

// Fraction of a body's held vibration, 0..1 — what the bond's COLOUR reads.
//
// Measured as a FRACTION of the break threshold, not as an absolute amount of
// vibration, so the full white-purple-pink range survives any retuning of how
// easily bonds break. An absolute scale cannot: set it above the threshold and
// bonds break before the ramp runs out, below it and they sit pink for ages.
//
// `colourFull` is under 1 on purpose. At exactly 1 the ramp only reaches pink
// in the same frame the bond breaks — the dose that saturates the colour is the
// dose that breaks it — so the pink is never actually drawn. Topping out at 0.8
// of capacity leaves a real window where the bond is fully pink and still
// whole, which is the "about to go" the colour is for.
function vibLoad(b) {
  // 'hidden' keeps the accumulation and blinds the colour to it — this is the
  // single place the ramp reads the field, so nothing else has to know.
  if (!vibVisible()) return 0;
  // Below the reaction's own temperature nothing can break, so "full pink means
  // about to go" has nothing to mean — a bond glowing its way to pink and then
  // sitting there is a worse lie than showing nothing. The stored energy is
  // still counted in the fields bar; this is the same bargain `hidden` makes.
  if (reactantBlocked(b)) return 0;
  const f = bondEnergyFactor(b);
  // Divided by the same ease the threshold is, so "full pink" still means
  // "about to go". Left undivided, an eased reactant would break while its
  // colour was still climbing — exactly the failure the note above describes,
  // arriving by a different door.
  const r = isReactant(b);
  const cap = breakEnergy * colourFull * f * (r ? reactionActivation() : 1)
            / (r ? reactantEase : 1);
  return cap > 0 ? Math.min(1, b.vib / cap) : 0;
}

// Deposit this collision's energy, then break if the bond cannot hold it.
// A single hit big enough to clear the threshold on its own still breaks
// immediately — accumulation does not replace that case, it includes it.
// Hand energy from a bond back to the molecule it belongs to. Energy goes as
// v^2, hence the square root. A body at a dead stop has no velocity to scale,
// so it goes to spin instead — still motion, and nothing is dropped.
function returnFieldEnergy(b, amount) {
  if (!(amount > 0)) return;
  const ke = 0.5 * b.mass * (b.vx * b.vx + b.vy * b.vy);
  if (ke > 1e-9) {
    const k = Math.sqrt((ke + amount) / ke);
    b.vx *= k; b.vy *= k;
  } else {
    b.spin = Math.sign(b.spin || 1) * Math.sqrt(b.spin * b.spin + 2 * amount / b.inertia);
  }
  fieldsReturned += amount;
}

// How many collisions' worth a molecule can stack before it has to resolve.
// A double bond is two bonds, so an O=O can hold two where an H-H holds one:
// the second hit lands on a bond that is already carrying the first, and the
// two add up rather than the first being handed back.
//
// This is the thing that makes a double bond feel like a double bond. Without
// it an O=O was simply a stronger single bond — harder to break and otherwise
// identical. With it, it has somewhere to put a second knock.
//
// It is the BREAKING bond's order, not the molecule's biggest. A molecule can
// hold a double and still be losing a single — the bond under load is the one
// that is going to go, and a single bond has one level wherever it sits. Taking
// the maximum would hand that single the double's second level, which belongs
// to a bond that is not breaking.
// HOW MANY COLLISIONS A REACTANT BOND MAY STACK, over and above its order.
//
// ── THE TEMPERATURE A REACTION NEEDS ────────────────────────────────────────
//
// A HARD GATE, not a statistical one: below its own temperature a reaction's
// reactants cannot break at all, whatever the collisions do.
//
// This is a modelling decision and worth being honest about in here, because
// what it replaces is the thing most of this section is about. The dose ladder
// gives HIGH about 2.25x MED, and across eight-run samples the spread of what a
// world actually manages is wider than that gap — so "MED never starts and HIGH
// always does" is not something the ladder can deliver by tuning. Every setting
// that made HIGH prompt also let MED through (see `reactantStack`).
//
// Real kinetics gets its sharpness from the Arrhenius factor: the SHARE of
// collisions clearing the barrier falls off far faster with temperature than
// their mean size does. This gate is that cliff, drawn as a step instead of a
// steep curve. It is less true in its mechanism and much truer in its result,
// which is the same bargain `waterPivot` and the bar chart's raised zero make.
//
// With MED held by rule, the activation energy is free to be set purely on how
// promptly HIGH starts — the two requirements stop fighting because only one of
// them is still being asked of the ladder.
const TEMP_RANK = { low: 1, med: 2, high: 3 };
function reactionStartsAt() { return currentReaction().startsAt || 'high'; }
function belowStartTemp() {
  // The BUTTON, not `tempCurrent`: the gate lifts the instant it is pressed, so
  // the ramp is part of the wait rather than coming after it.
  return (TEMP_RANK[tempLevel] || 1) < (TEMP_RANK[reactionStartsAt()] || 3);
}
function reactantBlocked(b) { return belowStartTemp() && isReactant(b); }

// How many collisions a reactant bond may stack, over and above its order.
//
// SHIPS AT 3. On its own it could not be used at all: it fixes HIGH's starting
// tail and unblocks MED by the very same mechanism. With the hard gate above
// holding MED by rule, it is free to do the one thing it is good at.
//
// At 1 — one hit's worth for a single bond — the ladder between the temperature
// buttons is carried almost entirely by the SIZE of the biggest hit, which goes
// as T². The RATE of hits goes as T as well, and at a cap of one the rate has
// nowhere to express itself: a second hit must resolve the bond or be handed
// back, so a thousand ordinary hits a second count for no more than two.
//
// Deeper, the level a bond settles at is about dose × rate × VIB_TAU, which
// goes as T³, so HIGH gains more than MED does. It genuinely fixes the tail —
// and it unblocks MED at the same time, which is the thing it cannot do.
// Measured from the TEMPERATURE PRESS (see the note below on why that is the
// only honest clock), water and combustion:
//
//   stack  activation   HIGH over 2 s      MED broke (must be 0)
//     1       2.4       water 1/10,  comb 3/10      0/4
//     3       2.4       water 0/12,  comb 1/12      3/4   <- MED leaks
//     3       3.0       comb 5/16                   2/4   <- and still leaks
//     4       3.0       comb 3/16                   3/4
//     4       3.5       comb 4/16                   1/4
//
// No setting of the LADDER does both. Raising the bar to re-block MED costs
// HIGH its prompt start at about the same rate as the deeper stack bought it,
// which is what "the two temperatures are not far enough apart" looks like from
// the outside — and is why MED is now held by the gate instead.
//
// MEASURE IT FROM THE PRESS. An earlier pass ran the temperature ramp to
// completion and started the clock after it, which scored every run that broke
// DURING the ramp as a run that never broke at all — and produced a confident,
// entirely false picture of a bimodal failure. The ramp is part of the wait the
// user is timing, so it belongs inside the measurement.
//
// REACTANTS ONLY, like every other dial the temperature buttons are tuned on. A
// product stores nothing under STRONG PRODUCTS, and an intermediate is not what
// a temperature button is being set against.
let reactantStack = 3;

function bondLevels(b) {
  const bd = breakableBond(b);
  const o  = bd ? bondOrderOf(b, bd) : 1;
  return isReactant(b) ? o * reactantStack : o;
}

// A bond holds at most `bondLevels(b)` collisions' worth of energy.
//
// A collision adds its dose to whatever is already stacked. Once the stack is
// full, the next collision has to resolve it: together they either break the
// bond, or the lot is handed straight back to the molecule's motion on the way
// out and the bond restarts from the new dose alone. Energy never rides along
// through more hits than the bond has levels for.
//
// That is a deliberate simplification, and it is the one that makes the picture
// readable: what a glowing bond shows is the hit that just happened, not a
// running total nobody can see the history of. It also means a bond breaks
// because ONE collision was nearly enough and the bond was already loaded —
// which is a story you can watch — rather than because a sixth mild knock
// happened to tip a hidden accumulator over.
// STRONG WATER. With it on, a water molecule is the end of the line: it cannot
// break, and it cannot take energy into its fields either, so a hit on one is
// perfectly elastic and bounces away with everything it arrived with.
//
// Those two halves are one rule, not two. A bond only breaks because its field
// filled up past the threshold, so a molecule that never stores anything can
// never break — and a molecule that could not break but still stored would be a
// sink that swallows motion and never gives it back, which would drag the whole
// world cold. Water is therefore excluded from the collision's `storers` count
// in exactly the way a free atom already is: nobody there to take it, so the
// restitution stays at 1 and the energy never leaves the motion in the first
// place. Nothing is deleted and the bar chart's total still holds.
// On by default: a water that has formed stays formed, which is the reading the
// Reactions tab wants — the reaction runs one way and the product accumulates.
// IT IS THE REACTION'S PRODUCTS, not water. The rule was written when water was
// the only product any reaction here had, and `isWater` was the whole of it.
// Combustion has two, and protecting one of them and not the other is not a
// modelling choice, it is a leftover: measured, a finished 2 CO2 + 4 H2O world
// held together only 68% of the time at High, because the CO2 kept being
// knocked back to CO + O while the waters beside it were untouchable.
//
// So each reaction names its products and the rule reads that list. Water's
// list is one entry and its behaviour is bit-for-bit what it was.
let strongWater = true;
let strongFlareSec = 0.5;          // how long a strong product may stay pink

// ─── A BOND BEING MADE HAS TO BE SEEN BEING MADE ─────────────────────────────
// Forming a bond is the moment the whole Reactions tab is about, and it was
// being reported by the same `flare` a collision uses: set to 1 at the join and
// then straight into an exponential with FLARE_TAU of 0.3 s, so the bond was
// past full pink within about four frames. Measured on a real join, `load` ran
// 1.00, 0.95, 0.89, 0.85 — a blink. The camera pulling back made it worse, as a
// half-second pink on a bond half the size on screen is easy to look away from.
//
// So a join gets its own flash, and unlike a collision's it HOLDS before it
// fades. `flash` counts down in seconds; the first `JOIN_FLASH_HOLD` of it is
// pinned at full pink and the rest ramps off linearly, which is what makes it
// read as "that bond just formed" rather than "something happened there".
//
// It is applied over the top of the ordinary decay rather than instead of it,
// with a max, so nothing has to know which kind of body it is on: a product, an
// OH halfway to being water, a molecule that is also being hit — all of them
// take whichever is brighter this frame.
//
// Purely cosmetic. `flare` only ever scales brightness and picks a colour; no
// energy is read from it, so lengthening it cannot move a single number in the
// bars.
let joinFlashSec = 0.4;            // how long a new bond stays lit, in all
const JOIN_FLASH_HOLD = 0.45;      // the fraction of that spent at FULL pink
// Sorted element string, the same key `joinEls` matches on, so a product cannot
// be named here in a form the join table could not produce.
function speciesKey(els) { return els.slice().sort().join(''); }
function isProduct(b) {
  const list = currentReaction().products;
  return !!list && list.includes(speciesKey(b.els));
}
// Whether this body has a bond that can hold collision energy at all.
function canStoreVib(b) {
  return b.els.length > 1 && !(strongWater && isProduct(b));
}

// ─── HOW A BOND HOLDS WHAT IT IS GIVEN ───────────────────────────────────────
// Three ways, on one dev-panel control, because the stack above is a modelling
// CHOICE and the other two choices are worth being able to see beside it.
//
//   'shown'  — what ships, and everything above describes it. A bond stacks up
//              to `bondLevels` collisions' worth, the colour ramp reads it, and
//              the bar chart counts it as energy that has gone into the field.
//              A bond breaks because one hit was nearly enough and the bond was
//              already loaded, which is a story you can watch.
//
//   'none'   — no stack at all. A hit either carries a whole dissociation
//              energy on its own or the bond shrugs it off: the dose goes
//              straight back into the motion it came out of, in the same step,
//              and the bond is exactly as it was. Nothing is ever stored, so
//              there is nothing to colour and nothing for the bars to count.
//              This is the honest hard-sphere reading — a bond breaks because
//              ONE collision was violent enough, full stop — and it makes
//              breaking much rarer, which is the point of having it.
//
//   'hidden' — stacks and breaks EXACTLY like 'shown', and shows nothing. The
//              colour ramp reads zero and the bar chart never counts it, so a
//              bond gives no warning and the bars do not move until it goes.
//              The accumulation is real and is doing all the same work; it is
//              only the two displays that are blind to it. For asking whether
//              the ramp and the rising fields bar are what make the breaking
//              legible, or whether the world reads the same without them.
//
// The dev diagnostics (`energySplit`, `vibPeak`, `runBreakTests`) stay honest in
// all three: the secret is kept from the picture, not from the instruments.
let vibMode = 'hidden';
const VIB_MODES = {
  shown:  'stepped, shown',
  none:   'one hit or nothing',
  hidden: 'stepped, hidden',
};
function vibStacks()  { return vibMode !== 'none'; }
function vibVisible() { return vibMode !== 'hidden'; }

// Changing the mode hands back whatever the world is holding, rather than
// leaving it in a field that the new mode cannot fill, release or show. The
// energy moves between the two bars and the total does not change — the same
// contract the strong-water toggle keeps, and it is what stops the bars jumping
// as the switch is thrown.
function setVibMode(name) {
  if (!VIB_MODES[name] || name === vibMode) return;
  vibMode = name;
  for (const b of world.bodies) {
    if (!(b.vib > 0)) continue;
    returnFieldEnergy(b, b.vib * doseUnit());
    b.vib = 0; b.vibN = 0;
  }
  logAction('Bond storage: ' + VIB_MODES[name]);
}

// ─── HOW HARD A HIT COUNTS, FOR A REACTANT ───────────────────────────────────
//
// Press HIGH and the whole scene comes apart at once. Measured at the old
// defaults: 18 to 21 of the 21 reactants gone inside HALF a SECOND, all 21
// within one. So the three temperature buttons are not three rates — Low is
// nothing, High is everything, and only Med is a reaction you can watch.
//
// WHAT IS ACTUALLY HAPPENING, measured, because two plausible dials were built
// on a wrong picture of it first. At High a reactant is hit about **15 times a
// second**, and a hit's dose is **0.06 median, 0.22 mean, 0.67 at the ninetieth
// percentile, 2.78 at the very worst**, against an H-H threshold of **1.32**.
// So a break is almost never one big hit. It is ACCUMULATION: fifteen small
// deposits a second into a stack that holds about two of them, and with that
// many throws a pair adding to 1.32 comes along several times a second.
//
// Two dials that were built, measured and thrown away, so they are not built
// again:
//
//   A POWER ON THE DOSE did nothing at all — all 21 still gone inside a second
//   at every exponent down to 0.3 — because `dose^x` is still above 1 whenever
//   the dose is, and the threshold sits just above 1. It cannot move a hit from
//   one side of the threshold to the other, which is the only thing that would
//   have mattered if single hits were the mechanism.
//
//   A CAP ON ONE HIT barely helped (19-20 of 21 inside a second at 0.4x the
//   threshold) for the reason the measurement above gives: hardly any hit is
//   over the cap in the first place, so capping trims a handful of outliers and
//   leaves the fifteen-a-second drizzle that does the actual work. On its own it
//   also has a cliff — a single bond stacks one level, so it can never take
//   more than twice the cap however long it is hit, and 0.5 cleared the scene in
//   five seconds while 0.35 stalled at 7 of 21 in twenty and 0.25 broke nothing
//   ever.
//
// So both dials act on the ACCUMULATION, which is the mechanism:
//
//   TAKES IN      the share of each hit a reactant's bond keeps. Linear, and
//                 linear is what works here precisely because almost every dose
//                 is already below the threshold: halving what is kept halves
//                 the rate the stack fills at, and the bond needs twice as long
//                 to get there. This is the dial that says WHICH temperature
//                 starts breaking things.
//   HOLDS FOR     a multiple of `VIB_TAU` for a reactant — how long its stack
//                 keeps what it was given before leaking it back to motion. The
//                 stack sits at about (what it keeps) x (hits per second) x
//                 (this), and hits per second goes as the speed while a dose
//                 goes as the speed squared, so a shorter hold cuts the reward
//                 for being hit often and brings the three temperatures TOGETHER;
//                 a longer one spreads them apart. This is the dial that says
//                 how SHARP the transition is.
//
// NEITHER DIAL DELETES ENERGY. What the bond does not take goes straight back
// into the molecule's motion in the same step, by the path that already exists
// for a hit a bond shrugs off, and the leak already hands its energy back
// through `returnFieldEnergy`. The books do not move; only the timing does.
//
// REACTANTS ONLY. This is for dialling in what the temperature buttons do to
// the scene you start with. A product is already protected by STRONG PRODUCTS,
// and an intermediate is not something a temperature button should be tuned on.
let reactantTakes    = 1;  // share of each hit a reactant's bond keeps; 1 = off
let reactantRelative = 0;     // judge a hit against the molecule's own pace; 0 = off

// HOW BIG WAS THAT HIT — ABSOLUTELY, OR FOR A MOLECULE GOING THIS FAST?
//
// `doseUnit()` is a nominal H2 at temperature 1 and carries no temperature, so
// the dose is an ABSOLUTE measure and High's hits really are about nine times
// Low's. That is the 27x pumping ladder, and it is why the temperatures are a
// cliff rather than three rates.
//
// This dial blends that reading towards a RELATIVE one: how big the hit was
// against what a molecule moving at this one's own nominal pace carries. At 1 a
// contact at High counts exactly what the same contact at Low would, and the
// only separation left between the temperatures is the collision RATE, which
// goes as the speed rather than its square — a 3:2:1 ladder instead of 27:8:1.
// Between them the ladder is whatever power of the temperature you choose.
//
// IT READS THE MOLECULE, NOT THE THERMOSTAT. There is no `tempLevel` test
// anywhere in the breaking mechanism and this does not add one: `vTarget` is
// the speed the band is holding this body at, which is its own property, and
// with equipartition 0.5*m*vTarget^2 is the same for every species at a given
// temperature. So the reference falls out of the body itself.
//
// It can only ever REDUCE, since the reference is 1 at temperature 1 and rises
// from there, so Low is untouched at every setting and the surplus is handed
// back to motion as always.
// IT SHIPS AT 0 NOW — every reaction is judged absolutely — and the reason is
// the three-temperature ladder the sim is drawn as.
//
// The dial was 0.35, put there because water's reactants all broke on frame
// zero at High: it is there to stretch a reaction whose temperatures are a
// cliff. What it also does is FLATTEN THEM, and once MED had to mean "nothing
// happens" there was no room left. At 0.35 the dose goes as T^1.3, so the gap
// between Med and High is only 1.69x: measured, water's peak dose against its
// threshold ran 0.62 / 1.53 / 2.59 at Low / Med / High. An activation energy
// that blocks Med has to sit above 1.53, and one that lets High run has to sit
// below 2.59 — and in that narrow band combustion would not start at High AT
// ALL, no break in 60 s at 2.0 while the predictor said it could.
//
// At 0 the dose goes as T squared, the Med-to-High gap is 2.25x, and the same
// three numbers become 0.62 / 2.48 / 5.58. Measured at an activation of 3.0,
// High's first break comes at 0.4 s for water and 9.6 s for combustion, where
// 3.4 put combustion back to nothing in 30 s. The ladder is a ladder again.
//
// A REACTION MAY STILL NAME ITS OWN VALUE and none now needs to: the dial is
// what every reaction uses, so moving it moves all three together, which is
// the honest behaviour for a dial that is about how hits are judged rather
// than about any one reaction.
function judgedRelative() {
  const r = currentReaction().judgedRelative;
  return r == null ? reactantRelative : r;
}
function reactantPaceRef(b) {
  const rel = judgedRelative();
  if (rel <= 0) return 1;
  const nom = 0.5 * b.mass * b.vTarget * b.vTarget / doseUnit();
  return nom > 1 ? Math.pow(nom, rel) : 1;
}

function queueIfBroken(b, energy) {
  if (!canStoreVib(b) || b.broken) return;
  let dose = energy / doseUnit();
  if ((reactantTakes < 1 || judgedRelative() > 0) && isReactant(b)) {
    const kept = dose * reactantTakes / reactantPaceRef(b);
    if (kept < dose) {
      returnFieldEnergy(b, (dose - kept) * doseUnit());
      dose = kept;
      energy = kept * doseUnit();
    }
  }

  // NO STACK: this hit breaks the bond on its own or it does not. What does not
  // break goes straight back into the motion the restitution took it out of, in
  // the same step, so the bond is left exactly as it was and nothing is lost.
  // No bite out of the motion either, so no `sag` — the band has nothing to
  // make allowances for when the energy never actually left.
  if (!vibStacks()) {
    if (dose > vibPeak) vibPeak = dose;
    if (breakBonds && dose >= breakThreshold(b)) {
      const ke0 = 0.5 * b.mass * (b.vx * b.vx + b.vy * b.vy);
      b.sag = Math.min(1, b.sag + energy / Math.max(1e-6, ke0 + energy));
      b.vib = dose;
      b.broken = dose;
      world.breaking.push(b);
      return;
    }
    returnFieldEnergy(b, energy);
    return;
  }

  // Record how big a bite this was out of THIS body's motion, so the band lets
  // it run slow for a moment instead of buying the speed back off its spin.
  const ke = 0.5 * b.mass * (b.vx * b.vx + b.vy * b.vy);
  b.sag = Math.min(1, b.sag + energy / Math.max(1e-6, ke + energy));

  const sum  = b.vib + dose;
  if (sum > vibPeak) vibPeak = sum;

  // Enough, together, to pull the bond apart. Pumped whether or not breaking is
  // on, so the toggle only decides whether a full bond lets go — the heat still
  // shows, and the diagnostics can measure what the world WOULD have done.
  if (breakBonds && sum >= breakThreshold(b)) {
    b.vib = sum;
    b.broken = sum;                    // collected after the collision pass
    world.breaking.push(b);
    return;
  }

  // Room on the stack: keep it. A double bond gets a second hit before it has
  // to give anything back.
  if (b.vibN < bondLevels(b)) {
    b.vib = sum;
    b.vibN++;
    return;
  }

  // Stack full and still not enough: the lot goes back into the motion leaving
  // this collision, and the bond starts again from this hit alone.
  returnFieldEnergy(b, b.vib * doseUnit());
  b.vib = dose;
  b.vibN = 1;
}

// DISSOCIATION COSTS EXACTLY WHAT THE BOND WAS WORTH.
//
// The bar chart reads energy in kJ/mol and its total is a constant, so the
// fragments have to leave with precisely the energy the books say. In sim units
// the bond needs `breakThreshold(b)` doses — that is what one dissociation
// energy IS on this scale, see kjPerSim() — and the collision that triggered the
// break has already handed over `b.vib`, which is at or past that. So:
//
//     fragments carry = the molecule's energy + (what was handed over - what the
//                       bond needed)
//
// i.e. the over-delivery comes straight back out as motion, and the net loss is
// one dissociation energy, no more.
//
// The fragments are built with their inherited velocities and the outward kick,
// then only the velocities RELATIVE to the pair's centre of mass are scaled to
// land on that figure. Scaling the whole velocities instead would change the
// pair's momentum, which the collision already settled.
//
// OFF BY DEFAULT, and that is a decision, not an oversight. `breakSlow` runs
// instead: fragments drop to a quarter of their speed, which at High is about
// six times what the bond was worth. That dramatisation was asked for — the
// slowdown has to be unmissable on screen — and it is why the molecules hold
// LESS energy than the bar chart says they do once bonds start going. The bars
// are the accounting and stay exact either way; this switch is what makes the
// molecules agree with them, at the price of a much gentler slowdown.
//
// The speed band is the other half of that gap: it tops slow fragments back up
// to their species' nominal speed, which is energy from nowhere (counted in
// `energyCreated`). Turning this on without turning the band off closes most of
// the gap but not all of it.
let exactBreakCost = false;   // dev panel: "Dissociation costs exactly D"

function payExactBreakCost(b, made) {
  const keBefore = 0.5 * b.mass * (b.vx * b.vx + b.vy * b.vy)
                 + 0.5 * b.inertia * b.spin * b.spin;
  const over   = Math.max(0, b.vib - breakThreshold(b)) * doseUnit();
  const target = Math.max(0, keBefore + over);

  const M = made.reduce((a, f) => a + f.mass, 0) || 1;
  const cvx = made.reduce((a, f) => a + f.mass * f.vx, 0) / M;
  const cvy = made.reduce((a, f) => a + f.mass * f.vy, 0) / M;
  const keCom = 0.5 * M * (cvx * cvx + cvy * cvy);
  const keRel = made.reduce((a, f) =>
    a + 0.5 * f.mass * ((f.vx - cvx) ** 2 + (f.vy - cvy) ** 2), 0);

  if (target >= keCom && keRel > 1e-9) {
    // Normal case: the drift is left alone and the fly-apart carries the rest.
    const s = Math.sqrt((target - keCom) / keRel);
    for (const f of made) {
      f.vx = cvx + (f.vx - cvx) * s;
      f.vy = cvy + (f.vy - cvy) * s;
    }
  } else {
    // The bond cost more than the pair's drift is worth, so the drift has to
    // pay as well: scale everything, momentum included. Rare, and the only way
    // to keep the total honest when a slow molecule loses a strong bond.
    const keNow = keCom + keRel;
    const s = keNow > 1e-9 ? Math.sqrt(Math.max(0, target) / keNow) : 0;
    for (const f of made) { f.vx *= s; f.vy *= s; }
  }
}

// SHATTER OR PEEL, and the dividing line is how many bonds the molecule has.
//
// A molecule with one or two bonds SHATTERS: every atom goes free at once. That
// is what breaking has always done here, it is exactly right for a diatomic —
// there is nothing else one bond could do — and water depends on it, because the
// recombination gate waits for every body in the world to be a single atom
// before it opens. Peel a water into H + OH and that gate never opens again.
//
// A molecule with three or more PEELS: one bond lets go, one atom leaves, and
// what is left is still a molecule. Six atoms vaporising on one knock says the
// wrong thing — a collision does not undo a molecule, it takes a piece off it —
// and the piece coming off one at a time is the thing worth watching. A
// methane goes H, then H, then the last two together once CH2 is down to two
// bonds and the shatter takes over — which is still every atom free in the end.
// Measured in a combustion world at High: CH4 -> CH3 -> CH2 -> C.
const PEEL_MIN_BONDS = 3;

// Peel: the leaf atom on the breakable bond leaves, and the rest stays whole.
//
// The residue is NOT rebuilt from any table — there is no table it could come
// from. It is assembled from the coordinates its atoms already had, so nothing
// on screen moves at the instant the bond goes except the atom that left.
//
// The kick is momentum-neutral here, unlike the shatter's: with two pieces there
// is a right answer, and it is the light one that visibly flies off while the
// heavy residue barely recoils.
//
// THE SLOWDOWN GOES ON THE ATOM THAT LEAVES, NOT ON WHAT IS LEFT, and that is
// the one place this departs from the shatter. `breakSlow` cuts a fragment to a
// quarter of its speed — a sixteenth of its energy — and the speed band then
// holds it there for good, since `vTarget` goes down with it. One break, one
// cooling: fine for a diatomic, which has nothing left to break. A methane
// needs four, and measured with the residue slowed too the second never came:
// both residues sat at 54 px/s with a threshold of 1.08 dose units, a hit
// between them deposited 0.7 into each, and in 117 s of High nothing else broke.
// A molecule that can only ever lose its first atom is not a molecule coming
// apart.
//
// So the dissociation's cost is paid by the piece you watch fly off, and the
// molecule left behind carries on at the speed it was going. The world still
// cools as it dissociates — every freed atom is slow, and in the end that is
// all there is — but it cools as the atoms leave rather than all at once.
function peelPieces(b, slow) {
  const bd = breakableBond(b);
  const deg = bondDegrees(b);
  const leaf = deg[bd[0]] === 1 ? bd[0] : bd[1];
  const ca = Math.cos(b.angle), sa = Math.sin(b.angle);

  const at = b.atoms[leaf];
  const rx = at.lx * ca - at.ly * sa, ry = at.lx * sa + at.ly * ca;

  // The atoms that stay, in the body-local coordinates they are already in, and
  // the bonds between them with their indices renumbered.
  const keep = b.atoms.map((_, i) => i).filter(i => i !== leaf);
  const geo  = keep.map(i => ({ el: b.atoms[i].el, lx: b.atoms[i].lx, ly: b.atoms[i].ly,
                                uid: b.atoms[i].uid }));
  const remap = new Map(keep.map((i, k) => [i, k]));
  const bonds = b.bonds.filter(x => x !== bd).map(x =>
    x[2] ? [remap.get(x[0]), remap.get(x[1]), x[2]] : [remap.get(x[0]), remap.get(x[1])]);

  // Where the residue's centre of mass sits, in the world and in the parent's
  // own frame — the second is what its inherited velocity is read at.
  const com = comOf(geo);
  const crx = com.x * ca - com.y * sa, cry = com.x * sa + com.y * ca;
  const cx = b.x + crx, cy = b.y + cry;

  // Separation axis: residue centre of mass out to the atom leaving.
  let ux = (b.x + rx) - cx, uy = (b.y + ry) - cy;
  const ul = Math.hypot(ux, uy) || 1;
  ux /= ul; uy /= ul;

  const freeNom = speciesSpeed([at.el]) * slow;
  const [fvx, fvy] = pointVel(b, rx, ry);
  const free = withElectrons(makeBody([at.el], b.x + rx, b.y + ry, 0, 0, 0, freeNom));
  free.atoms[0].uid = at.uid;           // the atom that left is the atom that left
  const kick = breakKick * freeNom;
  free.vx = fvx * slow + kick * ux;
  free.vy = fvy * slow + kick * uy;
  free.spin  = 0;                 // a lone atom has nothing to spin about
  free.flare = b.flare;
  free.fromBreak = true;

  const resEls = geo.map(g => g.el);
  const [rvx, rvy] = pointVel(b, crx, cry);
  const res = withElectrons(assembleBody(geo, bonds, cx, cy, 0, 0,
                                         exactBreakCost ? 0 : b.spin,
                                         speciesSpeed(resEls)));
  // Its atoms are where they were, so its heading is what the parent's was.
  res.angle = b.angle;
  const back = kick * free.mass / res.mass;
  res.vx = rvx - back * ux;
  res.vy = rvy - back * uy;
  res.flare = b.flare;
  res.fromBreak = true;

  return [free, res];
}

// Replace one body with one free atom per atom it had. Each fragment keeps the
// velocity that its own atom actually had at that instant — the body's velocity
// plus the spin's contribution at that offset — so a molecule that was spinning
// fast throws its halves apart harder, without any of it being invented.
function shatterPieces(b, slow) {
  const ca = Math.cos(b.angle), sa = Math.sin(b.angle);
  // Outward unit vector per atom, from the molecule's centre: the direction the
  // bond was holding it in against.
  return b.atoms.map((at, k) => {
    const rx = at.lx * ca - at.ly * sa, ry = at.lx * sa + at.ly * ca;
    const [vx, vy] = pointVel(b, rx, ry);
    const len = Math.hypot(rx, ry) || 1;
    // Both the nominal AND the inherited velocity are slowed. The nominal is
    // what the speed band will hold it at from now on; the scaling is what
    // makes the drop happen at the instant the bond goes rather than over the
    // next few collisions.
    const nominal = speciesSpeed([at.el]) * slow;
    const kick = breakKick * nominal;

    const f = withElectrons(makeBody([at.el], b.x + rx, b.y + ry, 0, 0, 0, nominal));
    f.atoms[0].uid = at.uid;
    f.vx = vx * slow + kick * rx / len;
    f.vy = vy * slow + kick * ry / len;
    f.spin = 0;                 // a lone atom has nothing to spin about
    f.flare = b.flare;
    f.fromBreak = true;
    return f;
  });
}

function breakBody(b) {
  const idx = world.bodies.indexOf(b);
  if (idx < 0) return [];
  // With exactBreakCost on, the fragments are not slowed by a tuned factor;
  // they are slowed by exactly what the bond cost, below.
  const slow = exactBreakCost ? 1 : breakSlow;
  const made = b.bonds.length >= PEEL_MIN_BONDS
    ? peelPieces(b, slow)
    : shatterPieces(b, slow);

  if (exactBreakCost) {
    payExactBreakCost(b, made);
    // And the band must hold each fragment at the speed it actually leaves
    // with. Left at its species' nominal, the band treats every free atom as
    // under-speed and tops it up out of nowhere — measured at 28,000 kJ/mol
    // across one run, which is worse than the dramatisation this mode exists
    // to remove.
    for (const f of made) f.vTarget = Math.hypot(f.vx, f.vy);
  }

  // What the dissociation took out of the world, counted the way the speed
  // band's invention and the vibration leak are.
  const keBefore = 0.5 * b.mass * (b.vx * b.vx + b.vy * b.vy)
                 + 0.5 * b.inertia * b.spin * b.spin;
  // A peeled residue is still a molecule and can still be spinning, so the
  // rotation counts on both sides of this subtraction.
  const keAfter = made.reduce((a, f) => a + 0.5 * f.mass * (f.vx * f.vx + f.vy * f.vy)
                                          + 0.5 * f.inertia * f.spin * f.spin, 0);
  breakCostPaid += Math.max(0, keBefore - keAfter) + b.vib * doseUnit();

  // Stamped so recombination can hold the pieces apart for a moment: see
  // recombOpenDelay. Without it a broken OH's O and H, still touching, were
  // captured again in the same step they came apart.
  for (const f of made) f.brokeAt = world.time;
  world.bodies.splice(idx, 1, ...made);
  breakCount++;
  if (breakCount === 1) syncTempButtons();   // the run is committed; see above
  return made;
}
