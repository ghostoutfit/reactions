// ─── Space-filling view ───────────────────────────────────────────────────────
// The "Outline" mode. Each atom is a sphere at its van der Waals radius, so a
// molecule reads as one continuous layer of matter with its nuclei just showing
// through. Two edges are drawn: the molecule's outer silhouette, and the SEAM —
// the circle where two sphere surfaces actually intersect. Nothing is lit
// beyond a little limb darkening; there is no highlight.
//
// The spheres go into a scratch layer at full opacity and the WHOLE LAYER is
// blitted once at `sphereOpacity`. Drawing them straight onto the scene would
// composite the overlaps twice, so every place two atoms meet would come out
// darker than the rest and the molecule would look seamed instead of solid.

let sphereOpacity = 0.80;      // 1 = solid; 0.80 is "20% transparent\"

const _sphereLayer = document.createElement('canvas');
const _sphereCtx   = _sphereLayer.getContext('2d');

// One atom's body: the element's flat colour, then limb darkening — a gentle
// fade to dark at the rim, centred a little up and left. No specular highlight
// and no bright side; just enough falloff to say "ball" instead of "disc".
//
// No outline here. The edges are drawn afterwards, per molecule: the outer
// silhouette once, and then the seam (see `drawSeams`).
function drawSphere(c, p) {
  const e = elemOf(p);
  const r = ATOM_RADIUS * e.rScale;
  const TAU = Math.PI * 2;

  c.fillStyle = rgba(elemRgb(p.el), 1);
  c.beginPath(); c.arc(p.x, p.y, r, 0, TAU); c.fill();

  if (sphereDepth > 0 && !flatDraw()) {
    const g = c.createRadialGradient(p.x - r * 0.22, p.y - r * 0.22, r * 0.20,
                                     p.x, p.y, r * 1.02);
    g.addColorStop(0,    'rgba(0,0,0,0)');
    g.addColorStop(0.60, `rgba(0,0,0,${(0.08 * sphereDepth).toFixed(3)})`);
    g.addColorStop(1,    `rgba(0,0,0,${(0.52 * sphereDepth).toFixed(3)})`);
    c.fillStyle = g;
    c.beginPath(); c.arc(p.x, p.y, r, 0, TAU); c.fill();
  }
}

// Where two SPHERES meet, their surfaces cross in a CIRCLE — not in the lens
// the two flat discs make. That circle lies in the plane perpendicular to the
// bond, so on screen it is an ellipse: full width across the bond, squashed
// along it by however far the bond is tilted out of the screen.
//
//   d  = centre separation           a = (d² + rA² − rB²) / 2d   (A → chord)
//   h  = √(rA² − a²)                 the circle's true radius
//
// A bond lying exactly in the screen plane would project the circle to a bare
// line, which is the "overlap" look we are trying to get away from, so the view
// is given a fixed tilt and every seam is drawn at it.
let seamTilt = 0.34;     // 0 = edge-on (a line); 1 = face-on (a full circle)

function drawSeams(c, circles) {
  const TAU = Math.PI * 2;
  for (let i = 0; i < circles.length; i++) {
    for (let j = i + 1; j < circles.length; j++) {
      const A = circles[i], B = circles[j];
      const dx = B.x - A.x, dy = B.y - A.y;
      const d = Math.hypot(dx, dy);
      if (d >= A.r + B.r || d <= Math.abs(A.r - B.r) || d === 0) continue;  // apart, or one swallowed
      const a = (d * d + A.r * A.r - B.r * B.r) / (2 * d);
      const h2 = A.r * A.r - a * a;
      if (h2 <= 0) continue;
      const h = Math.sqrt(h2);
      const ux = dx / d, uy = dy / d;                 // along the bond
      const mx = A.x + ux * a, my = A.y + uy * a;     // chord midpoint
      const rot = Math.atan2(uy, ux);
      c.beginPath();
      c.ellipse(mx, my, h * seamTilt, h, rot, 0, TAU);
      c.stroke();
    }
  }
}

function atomCircles(atoms) {
  return atoms.map(p => ({ x: p.x, y: p.y, r: ATOM_RADIUS * elemOf(p).rScale }));
}

// The molecule's outer edge, as arc runs: each atom's circle only where it is
// not buried inside another. Overlapping atoms give one outline rather than a
// pile of rings, and nothing is ever drawn where two atoms cross.
function silhouetteRuns(circles) {
  const runs = [];
  const STEPS = 96;
  for (const a of circles) {
    let runStart = null;
    for (let k = 0; k <= STEPS; k++) {
      const th = k / STEPS * Math.PI * 2;
      const px = a.x + a.r * Math.cos(th), py = a.y + a.r * Math.sin(th);
      // The closing sample is always treated as "inside" so the last run flushes
      const buried = k === STEPS || circles.some(b =>
        b !== a && Math.hypot(px - b.x, py - b.y) < b.r);
      if (!buried && runStart === null) runStart = th;
      else if (buried && runStart !== null) {
        runs.push({ x: a.x, y: a.y, r: a.r, a0: runStart, a1: th });
        runStart = null;
      }
    }
  }
  return runs;
}

function strokeRuns(c, runs) {
  for (const r of runs) { c.beginPath(); c.arc(r.x, r.y, r.r, r.a0, r.a1); c.stroke(); }
}

// How much the spheres are modelled: limb darkening and edge strength. 0 is a
// perfectly flat disc.
let sphereDepth = 0.40;

// A thin rim for definition. No glow: shadowBlur in a per-atom path is what
// cost 8.3 ms a frame here.
function drawMoleculeRim(c, runs) {
  const LIGHT = document.body.classList.contains('light-mode');
  c.save();
  c.strokeStyle = LIGHT ? 'rgba(0,0,0,0.50)' : 'rgba(255,255,255,0.22)';
  c.lineWidth   = 1.5;
  strokeRuns(c, runs);
  c.restore();
}

function drawSpaceFilling() {
  // Nuclei first: the sphere layer lands on top of them, so what shows through
  // is exactly 1 - sphereOpacity of each. That is the "slightly visible" part.
  for (const b of world.bodies)
    for (const [gx, gy] of bodyGhosts(b))
      for (const p of bodyAtoms(b, gx, gy)) drawNucleus(ctx, p.x, p.y);

  if (_sphereLayer.width !== canvas.width || _sphereLayer.height !== canvas.height) {
    _sphereLayer.width = canvas.width; _sphereLayer.height = canvas.height;
  }
  _sphereCtx.setTransform(1, 0, 0, 1, 0, 0);
  _sphereCtx.clearRect(0, 0, _sphereLayer.width, _sphereLayer.height);
  _sphereCtx.setTransform(ctx.getTransform());     // match the world's transform
  const runsFor = [];
  const ghosted = world.bodies.flatMap(b =>
    bodyGhosts(b).map(([gx, gy]) => ({ b, gx, gy })));
  for (const { b, gx, gy } of ghosted) {
    const atoms = bodyAtoms(b, gx, gy);
    const circles = atomCircles(atoms);
    const runs = silhouetteRuns(circles);
    runsFor.push(runs);
    // Bodies first, then the edges on top of them — all inside the layer, so
    // every part is covered by the same uniform alpha as the matter it belongs
    // to. The outer edge is the silhouette only: no arc runs through an
    // overlap, because what belongs there is the seam circle, not two arcs.
    for (const p of atoms) drawSphere(_sphereCtx, p);
    _sphereCtx.strokeStyle = `rgba(0,0,0,${(0.30 + 0.25 * sphereDepth).toFixed(3)})`;
    _sphereCtx.lineWidth   = 1.2;
    strokeRuns(_sphereCtx, runs);
    _sphereCtx.strokeStyle = `rgba(0,0,0,${(0.22 + 0.20 * sphereDepth).toFixed(3)})`;
    _sphereCtx.lineWidth   = 1.0;
    drawSeams(_sphereCtx, circles);
  }

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);              // the layer is already in place
  ctx.globalAlpha = sphereOpacity;
  ctx.drawImage(_sphereLayer, 0, 0);
  ctx.restore();

  runsFor.forEach(runs => drawMoleculeRim(ctx, runs));
}

// ─── Atom glow sprite ─────────────────────────────────────────────────────────
// Arrowhead glow. Canvas shadowBlur costs ~8 ms a frame at a full world — it was
// 88% of the whole hi-res draw — so the halo is a radial-gradient sprite baked
// once per element and colour and then just blitted.
const _glowCache = new Map();
function glowSprite(rgb, R) {
  const size = Math.max(8, Math.round(R * 3));
  const key = rgb + '|' + size;
  let c = _glowCache.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = c.height = size;
  const gc = c.getContext('2d');
  const grad = gc.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.00, rgba(rgb, 0.50));
  grad.addColorStop(0.40, rgba(rgb, 0.20));
  grad.addColorStop(1.00, rgba(rgb, 0));
  gc.fillStyle = grad;
  gc.fillRect(0, 0, size, size);
  _glowCache.set(key, c);
  return c;
}

// ─── Nucleus — one proton, from the fission renderer ────────────────────────
// Lifted from fission's drawParticles: the same pink sphere (#ff1a65 shell,
// #ff80b0 core) with a white "+", shrunk to a dot in the middle of each atom.
// One proton stands in for the whole nucleus — an oxygen really has eight, but
// this is a marker saying "the positive charge lives here", not a count.
//
// Fission drew it live with a radial gradient and shadowBlur per particle.
// shadowBlur in a per-atom path is what cost 8.3 ms a frame here, so the whole
// thing — halo, sphere and "+" — is baked once into a sprite and blitted. The
// blur happens at bake time, where paying for it once is fine.
const NUCLEUS_DIAMETER = 12;      // px; dev slider
let nucleusDiameter = NUCLEUS_DIAMETER;

const _protonCache = new Map();
function protonSprite(d) {
  const key = d.toFixed(1);
  let c = _protonCache.get(key);
  if (c) return c;
  const R = d / 2;
  const pad = Math.ceil(R * 1.6);               // room for the halo
  const size = Math.ceil(d + pad * 2);
  c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const m = size / 2;

  // Shell, fading out at the rim
  const shell = g.createRadialGradient(m, m, 0, m, m, R * 1.1);
  shell.addColorStop(0,    '#ff1a65');
  shell.addColorStop(0.82, '#ff1a65');
  shell.addColorStop(1,    'rgba(0,0,0,0)');
  g.fillStyle = shell;
  g.beginPath(); g.arc(m, m, R * 1.1, 0, Math.PI * 2); g.fill();

  // Bright core with its halo — the one shadowBlur, paid once per size
  const core = g.createRadialGradient(m, m, 0, m, m, R);
  core.addColorStop(0,   '#ff80b0');
  core.addColorStop(0.5, '#ff80b0');
  core.addColorStop(1,   'rgba(0,0,0,0)');
  g.save();
  g.shadowColor = '#ff80b0';
  g.shadowBlur  = Math.max(3, R * 1.6);
  g.globalAlpha = 0.82;
  g.fillStyle = core;
  g.beginPath(); g.arc(m, m, R, 0, Math.PI * 2); g.fill();
  g.restore();

  // The "+" that marks it positive. Below about 4 px it is a smudge, so at that
  // size it is left off rather than drawn as noise.
  if (d >= 8) {
    g.fillStyle = 'rgba(255,255,255,0.88)';
    g.font = `bold ${Math.max(6, Math.round(d * 1.1))}px Lexend, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('+', m, m + d * 0.1);
  }

  _protonCache.set(key, c);
  return c;
}

function drawNucleus(dc, px, py, scale = 1, alpha = 1) {
  const d = nucleusDiameter * scale;
  if (d < 1.5) return;
  const sp = protonSprite(d);
  dc.save();
  dc.globalAlpha = alpha;
  dc.drawImage(sp, px - sp.width / 2, py - sp.height / 2);
  dc.restore();
}

// ─── Valence electrons ────────────────────────────────────────────────────────
// Ported from the `bonds` repo's Trails view, which drew each valence electron
// as a moving point paying out a fading trail. The trail is gone; the MOTION
// is not. Every electron still walks its figure-8 or its ring every frame,
// because where it is on that path is what the shells view seats it by and what
// the One Bond tab animates.
//
// ONLY the valence shell is modelled. Inner shells are ignored entirely: they
// take no part in bonding and would be a crowd of circles around every nucleus.
//
// Two kinds of electron, which is the whole idea:
//
//   BONDING  — shared by two atoms, running a lemniscate (figure-8) whose two
//              lobes wrap the two nuclei and whose crossing is the bond midpoint.
//              This is what makes a bond look like a bond: one path, two atoms.
//   LONE     — not in any bond, orbiting its own nucleus on the valence shell.
//              Two helium atoms have nothing but these, and never bond.
//
// Everything is held in BODY-LOCAL coordinates and transformed at draw time, so
// a molecule can translate and spin without its electrons being recomputed.

// Helium's shell is full, so it bonds with nothing: a He body has no bonds and
// its two electrons stay lone. That is the non-bonding case the renderer has to
// handle, and the reason He is here at all.
const VALENCE   = { H: 1, O: 6, He: 2, C: 4, N: 5 };    // outer-shell electrons

// HOW MANY BONDS AN ATOM CAN HOLD, which is a different question from how many
// outer-shell electrons it has: oxygen has six of those and makes two bonds.
// The Sandbox has always known this (it was three inline ternaries in
// `sbValence`) and recombination now needs the same answer to decide which end
// of a CO is still open, so it is one table both read.
const VALENCE_SLOTS = { H: 1, O: 2, He: 0, C: 4, N: 3 };
// The order a pair takes when nothing else decides. N-N IS 1 HERE, not 3: two
// nitrogens make a triple when they have three slots each going spare and a
// SINGLE when they do not, and hydrazine is the molecule where they do not.
// Which one it is falls out of the leftover valence in `sbPromoteBonds`, the
// same way a C–O finds out whether it is the single or the double.
const BOND_ORDER = { 'H-H': 1, 'H-O': 1, 'O-O': 2, 'H-N': 1, 'N-N': 1 };   // 2 = double
function bondOrder(elA, elB) {
  return BOND_ORDER[[elA, elB].sort().join('-')] || 1;
}

// Tuning, carried over from bonds and kept adjustable (dev sliders)
let eSpeed      = 0.60;   // phase advance per frame at 60 fps
// 1 = no lag at all: the electron sits on the ideal point every frame. The
// trail's spread then comes entirely from the per-lobe wobbles below, not from
// steering lag, which is why eWander carries so much of it.
let eSteer      = 0.10;   // how hard the electron is pulled onto the ideal path
let eCrossSlow  = 0.50;   // speed multiplier at the bond midpoint crossing
let showLonePairs = true; // non-bonding valence electrons on/off
let lonePairsOnBonded = true;   // false: a bonded atom draws only its bonding electrons

// A bare lemniscate is a narrow bow tie: its widest half-width is a/(2*sqrt 2),
// about 0.354 of the lobe's reach. `eWidth` stretches it across the bond, and
// 1.41 is the value that makes a lobe exactly as wide as it is long.
//
// INERT at eRound 1, which is where this ships — the blend below lands fully on
// the circle, which is already as wide as it is long, so this value is only
// reached on the way down the roundness slider. Left at the bottom of its range
// because that is where it was set; 1.41 is the value to come back to if the
// lemniscate lobe is ever wanted on its own.
let eWidth      = 2.40;   // perpendicular stretch; 1 = bare lemniscate

// Stretching a lemniscate can only get a lobe so round: even at the width that
// makes it as wide as it is long, it still pinches into the crossing, so the
// shape reads as a bow tie rather than as the electron going round an atom.
// `eRound` morphs each lobe towards a TRUE circle instead — the one tangent to
// the bond's perpendicular at the midpoint, radius a/2, so it starts at the
// crossing and its far edge lands on the same valence shell the lemniscate
// reached. Two of them, one per atom, touching at the midpoint: still a
// figure-8, still one path with one crossing, but the bulk of every lap is now
// circular round a nucleus — the same picture the H2 rings give, in the shape
// that can also carry four electrons.
let eRound      = 1.0;    // 0 = bare lemniscate lobes, 1 = tangent circles

// Pass-to-pass variability. All three are re-rolled at every lobe, so no two
// laps of the figure-8 lie on top of each other and the trail reads as a cloud
// rather than a wire. They are plus-or-minus fractions, applied directly.
//
// With eSteer at 1 there is no lag to blur the laps, so the cloud is these
// alone — hence the wide eWander. The swing is off: the lobes are circles now,
// and swinging a circle off the bond axis only moves it, it does not change
// what it looks like, so it bought nothing but a drifting crossing.
let eRadial     = 0.26;   // +-: how far the lobe reaches past the nucleus
let eWander     = 0.80;   // +-: how wide the lobe is
let eTilt       = 0.54;   // +- radians: lobe swing off the bond axis
let eRoll       = 0.12;   // how fast a re-rolled target is taken up (per frame)

// ── Two overlapping circles, instead of one figure-8 ─────────────────────────
// How an H-H bond runs by default: each of the bond's two electrons runs a
// closed circle around its OWN nucleus rather than the pair sharing one
// lemniscate, so an H2 reads as two overlapping rings — the shape an O2 already
// shows, where each O carries a ring of its own lone electrons. The dev toggle
// switches back to the figure-8 above.
//
// They overlap because a bond is shorter than two valence radii: H-H sits
// 2 x 30 x BOND_OVERLAP = 43.2 px apart while each ring is 30 px, so the rings
// cross and share a 16.8 px lens over the bond. That lens is the picture — it
// is where both electrons are, which is the same thing the figure-8's crossing
// says with one line instead of two.
//
// Scoped to H-H because "two circles" only describes a single bond. An O=O has
// four bonding electrons and would come out as four stacked rings, so it keeps
// the figure-8; widening this is the element test in bondIsCircled().
// On by default: an H2 reads as two genuinely independent rings, one closed
// curve per nucleus, rather than two lobes of one curve meeting at the bond
// midpoint. eRound 1 makes the figure-8's own lobes circular too, so the two
// look close — but only this gives each H a ring of its own, which is the
// picture an O2's lone pairs already show.
let bondCircles = false;  // on: a ring per atom, instead of the figure-8 above
let bondCircleR = 0.80;   // ring radius, multiple of the atom's valence radius

function valenceRadius(el) { return ATOM_RADIUS * ELEMENTS[el].rScale; }

function makeElectron(kind, el) {
  return {
    kind, el,
    // live position and velocity, body-local
    x: 0, y: 0, vx: 0, vy: 0,
    phase: 0, visit: 0,
    effR: 0, effW: 0, effT: 0, targetR: 0, targetW: 0, targetT: 0, prevVisit: -1,
    // circle mode: which atom this electron rings, and where it is on that ring.
    // cAngle is kept apart from `phase` so switching the toggle either way never
    // feeds one path's angle into the other's.
    home: -1, cAngle: 0,
    // false until this electron has been stepped once; the first step snaps to
    // the ideal point instead of steering towards it.
    started: false,
    // lone-electron state: just where it is on its circle
    angle: 0,
  };
}

// Build the valence shell for one body: bonding electrons on each bond, then
// whatever each atom has left over orbiting on its own.
function buildElectrons(b) {
  const list = [];
  const spent = b.atoms.map(() => 0);     // electrons each atom has put into bonds
  const anyBond = b.atoms.map(() => false);
  for (const [i, k] of b.bonds) { anyBond[i] = true; anyBond[k] = true; }

  for (const bd of b.bonds) {
    const [i, k] = bd;
    const order = bondOrderOf(b, bd);
    spent[i] += order; spent[k] += order;
    const count = order * 2;              // a bond is pairs: 2 electrons per order
    for (let q = 0; q < count; q++) {
      const e = makeElectron('bond', q % 2 ? b.atoms[k].el : b.atoms[i].el);
      e.i = i; e.k = k;
      // The atom this electron belongs to — the lobe it starts on, and the one
      // it rings in circle mode. Alternating q gives a single bond one electron
      // per atom, and a double bond two.
      e.home = q % 2 ? k : i;
      // The shells view seats bond electrons beside the bond's midpoint rather
      // than running them round the figure-8: alternating sides of the axis,
      // tiered outwards so a double bond's four do not stack. Same arrangement
      // the One Bond tab settles into, so the two views agree.
      e.seatDir = q % 2 ? 1 : -1;
      e.seatTier = Math.floor(q / 2);
      // Spread the pair (or the four of a double bond) around the figure-8 so
      // they are not stacked on top of one another.
      const t = q / count;
      e.visit = t < 0.5 ? 0 : 1;
      e.phase = (t % 0.5) * 2 * Math.PI;
      // Same job on the rings: a single bond's two sit opposite each other.
      e.cAngle = t * 2 * Math.PI;
      list.push(e);
    }
  }

  for (let i = 0; i < b.atoms.length; i++) {
    const at = b.atoms[i];
    // A BONDED atom shows only its bonding electrons. An O2's four lone pairs
    // drew as two rings of circling dots around the figure-8, and with the bond
    // itself now a pair of round lobes they read as the same kind of mark —
    // four rings of electrons on one molecule, only two of which mean anything
    // about the bond. The picture is the bond, so the rest comes off.
    //
    // Scoped to bonded atoms, not to oxygen: a FREE atom keeps its full shell,
    // which is what makes a broken-off O look like a radical with six electrons
    // where the O2 it came from showed four bonding ones.
    //
    // Chemically this is a real omission — an O2 does have lone pairs, and an
    // H2O's bent shape is usually explained by the two on its oxygen. When
    // water arrives, that explanation needs them back; `lonePairsOnBonded`
    // turns them on again.
    const lone = (!lonePairsOnBonded && anyBond[i])
      ? 0
      : Math.max(0, (VALENCE[at.el] || 0) - spent[i]);
    // Point the lone electrons away from whatever this atom is bonded to
    let awayX = 0, awayY = 0;
    const toward = [];
    for (const [p, q] of b.bonds) {
      const other = p === i ? q : q === i ? p : -1;
      if (other < 0) continue;
      awayX += at.lx - b.atoms[other].lx;
      awayY += at.ly - b.atoms[other].ly;
      toward.push(Math.atan2(b.atoms[other].ly - at.ly, b.atoms[other].lx - at.lx));
    }
    const facing = (awayX !== 0 || awayY !== 0) ? Math.atan2(awayY, awayX) : 0;
    // HOW MUCH ROOM THERE ACTUALLY IS. The arc below is a fixed share of the
    // whole ring, which was measured on an oxygen and is right wherever the
    // atom has one or two bonds: water's O leaves 255 degrees open on the lone
    // side and the arc only wants 162 of it.
    //
    // An ammonia's nitrogen has THREE, and leaves 146. The fixed arc then
    // overhangs its own gap by 7 degrees at each end, putting each lone
    // electron just past the bond beside it — which is the one place the arc
    // exists to keep them out of. So it is capped at what is open. Needs two
    // bonds to mean anything: with one there is no gap to speak of, and that is
    // every diatomic and every OH, none of which move.
    let openGap = Math.PI * 2;
    if (toward.length > 1) {
      const srt = toward.slice().sort((x, y) => x - y);
      openGap = 0;
      for (let q = 0; q < srt.length; q++) {
        const g = (srt[(q + 1) % srt.length] - srt[q] + Math.PI * 2) % (Math.PI * 2);
        if (g > openGap) openGap = g;
      }
    }
    // Evenly spaced round the circle — EXCEPT on a free atom, which runs its
    // ring many times faster. An even ring of n repeats every 2pi/n, so once
    // the per-frame advance approaches that spacing the whole ring appears to
    // stall or crawl backwards: the wagon-wheel effect, and on an O (six lone
    // electrons, spacing 1.047 rad) it bites at a per-frame advance of only
    // about 0.52. Measured: at 6x the ring genuinely turns at 7.16 laps/s and
    // reads as going BACKWARDS at 0.30 rad/frame.
    //
    // The golden angle has no k-fold symmetry at all, so there is no repeat to
    // alias against and the only limit left is half a lap per frame, which no
    // setting on the slider reaches. It still spreads six points well — that is
    // what the golden angle is for — so the ring stays a ring, just not a
    // symmetric one. Bonded atoms keep the even spacing: they are slow, they
    // never alias, and the even ring is the cleaner picture.
    const GOLDEN = 0.6180339887498949;
    const free = b.bonds.length === 0;
    // A BONDED atom's non-bonding electrons sit on the far side from the bond,
    // spread over `loneArcFrac` of the ring centred on `facing` — the direction
    // away from whatever it is bonded to. Evenly round the whole circle they
    // swept straight through the bond region, which is where the bonding pair
    // already is and the one place a lone pair should not be.
    //
    // A free atom keeps the full circle (golden-angle spaced): nothing is
    // pushing its electrons anywhere, so they have no reason to bunch.
    const arc = anyBond[i]
      ? Math.min(loneArcFrac * Math.PI * 2, LONE_GAP_KEEP * openGap)
      : Math.PI * 2;
    for (let q = 0; q < lone; q++) {
      const e = makeElectron('lone', at.el);
      e.i = i;
      // Whether this atom has bonds is fixed for the life of the body, so it is
      // settled here rather than searched for on every electron every frame.
      e.bonded = anyBond[i];
      e.angle = free
        ? facing + q * Math.PI * 2 * GOLDEN
        : facing + (lone === 1 ? 0 : (q / (lone - 1) - 0.5) * arc);
      // Where this electron sits on its ring, fixed. `angle` advances every
      // frame; the shells view wants a seat, not an orbit, so it draws from
      // this instead and the electron stays where it was put.
      e.angle0 = e.angle;
      const r0 = valenceRadius(at.el) * loneRadius * (e.bonded ? loneRadiusBonded : 1);
      e.x = at.lx + r0 * Math.cos(e.angle);
      e.y = at.ly + r0 * Math.sin(e.angle);
      list.push(e);
    }
  }
  b.electrons = list;
}

// Non-bonding electrons just run a circle at a fixed radius — no jitter, no
// damping, no sector. Evenly spaced and all going the same way round, so an
// atom's lone electrons read as one ring at one radius rather than a scribble.
//
// They do pass through the bond region on the way round, which a real lone pair
// would not; the plain circle is the point here, not the lobe geometry.
let loneRadius = 0.9;     // multiple of the atom's valence radius
// A bonded atom's lone pairs ride closer in. At the full radius they sit right
// where the bonding lobes are and the molecule reads as one tangle of rings;
// pulled in, they are clearly a second, inner shell and the bond stays the
// thing you look at. Free atoms are unaffected — nothing is competing for the
// space out there, so they keep the honest radius.
let loneRadiusBonded = 0.6;   // x loneRadius, for an atom that has bonds
// Share of the ring a BONDED atom's non-bonding electrons occupy, centred on
// the direction away from the bond. 1 is the whole circle.
// Under 0.5 on purpose. At 0.55 the arc spans 198 degrees, so the outermost
// pair sits at +-99 and tips just past the halfway line onto the bond's side
// (cos -0.16). 0.45 spans 162, putting every one of them strictly outward.
let loneArcFrac = 0.45;
// The share of an atom's OPEN gap its lone electrons may use, when the gap is
// the binding constraint rather than the arc above. Under 1 so the outermost
// electron keeps clear of the bond beside it instead of sitting on it: on an
// ammonia's nitrogen the gap is 146 degrees and the pair lands at +-58.
const LONE_GAP_KEEP = 0.8;
let loneSpeed  = 0.125;   // radians per frame at 60 fps
let loneSpeedFree = 6.0;  // x loneSpeed for an atom with no bonds at all

// Ideal position for a bond electron, in body-local coordinates.
// `a = r + d` puts the far edge of each lobe exactly on that atom's valence
// shell: d carries it to the nucleus, r wraps it around.
//
// The two visits are the two lobes of ONE figure-8 — visit 0 is t in [0, pi],
// visit 1 is t in [pi, 2pi] — so the electron crosses the bond midpoint between
// them, which is the point of the whole shape.
//
// Each lobe is a blend of two curves with the same reach, mixed by `eRound`:
// the lemniscate's leaf, and a circle of radius a/2 centred a/2 along the axis.
// Both are written in axis coordinates (+lx towards atom k, origin at the
// crossing) and both start and finish a lobe at the origin with the velocity
// purely perpendicular to the bond, so the blend is smooth at every mix and the
// path stays closed and crossing-centred whatever eRound is.
function bondPath(e, b, phase, visit) {
  const ai = b.atoms[e.i], ak = b.atoms[e.k];
  const mx = (ai.lx + ak.lx) / 2, my = (ai.ly + ak.ly) / 2;
  const bx = ak.lx - ai.lx, by = ak.ly - ai.ly;
  const sep = Math.hypot(bx, by) || 1;
  const ux = bx / sep, uy = by / sep;
  const d = sep / 2;
  const r = valenceRadius(visit === 0 ? ai.el : ak.el);
  const a = r * (1 + e.effR) + d;

  const t = visit === 0 ? phase + Math.PI : phase;
  const denom = 1 + Math.cos(t) ** 2;
  const wob = 1 + e.effW;
  const lemX = a * Math.sin(t) / denom;
  const lemY = eWidth * wob * a * Math.sin(t) * Math.cos(t) / denom;

  // The circular lobe. `s` is which atom it wraps — the same choice the
  // lemniscate makes by the sign of sin(t), stated outright. The lap angle is
  // pi - 2*phase, which runs from the crossing out round the nucleus and back
  // the same way round as the leaf, so the two never fight through the blend.
  // The wobble is kept on the perpendicular only, so the lobe breathes without
  // the width slider's job coming back: on average it stays a circle.
  const rho = a / 2;
  const s   = visit === 0 ? -1 : 1;
  const cirX = s * rho * (1 - Math.cos(2 * phase));
  const cirY = rho * wob * Math.sin(2 * phase);

  const lx = lemX + (cirX - lemX) * eRound;
  const ly = lemY + (cirY - lemY) * eRound;
  // swing the whole lobe off the bond axis, about the crossing point
  const ct = Math.cos(e.effT), st = Math.sin(e.effT);
  const px = lx * ct - ly * st, py = lx * st + ly * ct;
  // rotate from bond axis into body-local
  return { x: mx + px * ux - py * uy, y: my + px * uy + py * ux, a, d };
}

function stepBondElectron(e, b, k) {
  if (e.visit !== e.prevVisit) {          // new lobe: re-roll all three wobbles
    e.prevVisit = e.visit;
    e.targetR = (Math.random() * 2 - 1) * eRadial;
    e.targetW = (Math.random() * 2 - 1) * eWander;
    e.targetT = (Math.random() * 2 - 1) * eTilt;
  }
  e.effR += (e.targetR - e.effR) * eRoll;
  e.effW += (e.targetW - e.effW) * eRoll;
  e.effT += (e.targetT - e.effT) * eRoll;

  const p0 = bondPath(e, b, e.phase, e.visit);
  // Normalise by d/a so the speed at the crossing is the same on both sides.
  // Without this a bond between a big atom and a small one kinks at the
  // midpoint, because the two lobes have different amplitudes.
  let spd = eSpeed * k * (p0.d / p0.a);
  const localT = e.visit === 0 ? e.phase + Math.PI : e.phase;
  spd *= eCrossSlow + (1 - eCrossSlow) * Math.abs(Math.sin(localT));

  let nextPhase = e.phase + spd, nextVisit = e.visit;
  if (nextPhase >= Math.PI) { nextPhase -= Math.PI; nextVisit = (e.visit + 1) % 2; }
  const p1 = bondPath(e, b, nextPhase, nextVisit);
  e.phase = nextPhase; e.visit = nextVisit;

  // Steer towards the ideal velocity rather than snapping to the ideal point.
  // The lag is what keeps the orbit from being a perfectly repeated curve; the
  // first step has nothing to lag behind, so it lands on the point.
  const sr = e.started ? eSteer : 1;
  e.vx += sr * ((p1.x - p0.x) - e.vx);
  e.vy += sr * ((p1.y - p0.y) - e.vy);
  e.x += e.vx + 0.06 * (p0.x - e.x);
  e.y += e.vy + 0.06 * (p0.y - e.y);
}

// Does this bond run as two rings rather than one figure-8? See bondCircles.
function bondIsCircled(b, e) {
  return bondCircles && b.atoms[e.i].el === 'H' && b.atoms[e.k].el === 'H';
}

// Ideal position on this electron's own ring, in body-local coordinates.
// `d` (half the bond separation) comes back with it for the speed normalisation
// below, exactly as the lemniscate hands back its own.
function bondCircleAt(e, b, angle) {
  const at    = b.atoms[e.home];
  const other = b.atoms[e.home === e.i ? e.k : e.i];
  const d = Math.hypot(other.lx - at.lx, other.ly - at.ly) / 2;
  const R = valenceRadius(at.el) * bondCircleR * (1 + e.effR);
  return { x: at.lx + R * Math.cos(angle), y: at.ly + R * Math.sin(angle), R, d };
}

// One lap of one ring. Position is set straight onto the circle, the way a lone
// electron's is — NOT steered onto it like the figure-8's.
//
// Steering was tried first, for consistency with the lemniscate, and it does not
// survive a closed curve: velocity steering lags, and on a circle that lag cuts
// the corner inward every frame instead of being absorbed by a changing shape.
// Measured over 900 frames it pulled the ring to a mean radius of 25.6 px
// against a nominal 30, dipping to 15.6 — a wobbling blob, not the clean ring
// an O2 shows. So eSteer has no effect here, and the note under the toggle
// says so.
function stepBondCircle(e, b, k) {
  const TAU = Math.PI * 2;
  e.effR += (e.targetR - e.effR) * eRoll;

  const p0 = bondCircleAt(e, b, e.cAngle);
  // omega = eSpeed * d / R, the ring twin of the lemniscate's eSpeed * d / a:
  // it holds LINEAR pace, so a wider ring turns more slowly instead of racing.
  const w = eSpeed * k * (p0.d / Math.max(1e-6, p0.R));

  e.cAngle += w;
  // Re-roll the radius once a lap — the ring twin of the per-lobe roll, so the
  // laps breathe instead of lying exactly on each other. Reach jitter at 0
  // gives a perfectly repeating ring.
  if (e.cAngle >= TAU) { e.cAngle -= TAU; e.targetR = (Math.random() * 2 - 1) * eRadial; }

  const p1 = bondCircleAt(e, b, e.cAngle);
  e.vx = p1.x - p0.x; e.vy = p1.y - p0.y;   // kept honest for anything reading it
  e.x = p1.x; e.y = p1.y;
}

// Straight round the circle, same speed every frame. The radius is read fresh
// each step so the dev slider moves the ring live.
function stepLoneElectron(e, b, k) {
  const at = b.atoms[e.i];
  const r = valenceRadius(at.el) * loneRadius * (e.bonded ? loneRadiusBonded : 1);
  // A free atom's electrons race. Nothing is bonded, nothing is paired off into
  // a shared lobe, and the speed is the tell: a loose atom reads as unsettled
  // and looking for a partner, against the steady orbits of an intact molecule.
  // It is the one thing on screen that says "this came apart" from across the
  // canvas, long after the halves have drifted apart.
  e.angle += loneSpeed * k * (b.bonds.length === 0 ? loneSpeedFree : 1);
  e.x = at.lx + r * Math.cos(e.angle);
  e.y = at.ly + r * Math.sin(e.angle);
}

// One step per FRAME, not per physics sub-step: the phase logic is tuned in
// per-frame units and breaks up with a large or uneven step.
function stepElectrons(frameDt) {
  const k = Math.min(2, frameDt * 60);        // 1.0 at 60 fps, clamped
  for (const b of world.bodies) {
    if (!b.electrons) continue;
    for (const e of b.electrons) {
      if (e.kind === 'bond') {
        if (bondIsCircled(b, e)) stepBondCircle(e, b, k);
        else stepBondElectron(e, b, k);
      }
      else if (showLonePairs) stepLoneElectron(e, b, k);
      else continue;
      e.started = true;
    }
  }
}
