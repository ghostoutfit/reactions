// ─── One Bond tab ─────────────────────────────────────────────────────────────
// A single bond, big, with nothing else on screen. No electrons, no molecules,
// no collisions — pull the two nuclei apart and watch the energy in the bond
// drain away. It is the field lobe from the main tab, used as an instrument
// rather than as scenery.
//
// What the glow shows is the energy STORED by moving the atoms off their
// natural separation — the work you have done pulling them apart to here. It is
// the Morse potential itself:
//
//     V(r) = D (1 - exp(-a (r - r0)))^2       0 at r0, rising to D far out
//
// An earlier version had this backwards, showing `D - V`, the energy still held
// in the bond, which falls as you pull. That is a real quantity but it is not
// what a stretching bond looks like it is doing: the thing that grows as you
// pull is the work, and the glow should grow with it.
//
// The asymmetry comes free: stretching has a long tail, squeezing climbs a wall,
// because exp(-a(r-r0)) runs away below r0. So compressing stores energy too,
// which is right — you are pushing against repulsion. A spring would have given
// a symmetric parabola and said something false about short range.
//
// At the natural length the stored energy is ZERO, and the lobe is at its
// dimmest. That follows from the model rather than being a bug: nothing has
// been done to the bond yet.
const BOND_MORSE_A = 1.5;   // x 1/r0 — how quickly the well opens out

// How far apart two atoms can be and still count as interacting: 1 while they
// feel each other, smoothly 0 once they do not. It reaches zero just past where
// the stored-energy reading says 100%, so the boundary lands exactly where the
// bond is called broken.
//
// IT IS NO LONGER A BRIGHTNESS ENVELOPE. One Bond used to multiply its lobe by
// this, on the argument that the glow is the INTERACTION while the number is
// the ENERGY, and that their disagreement at long range was the point. In
// practice it read as the picture giving up: the readout said all of the bond
// energy was in the field and the field had vanished. The energy is what these
// tabs are for, so the lobe now holds at full out to the end of the drag — see
// `drawBondTab`, and `sbFreeFields` for the same claim about free atoms.
//
// What it still does is decide WHERE A BOND IS. The Sandbox asks `sbContact`
// whether a pair is close enough to be bonded at all (`<= 0` and there is no
// bond), and it is still the fade on a stretched Sandbox bond's lobe — which is
// consistent, because at the moment that fade completes the pair becomes two
// unbonded atoms and the free-atom fields take over the telling.
const BOND_CONTACT_HOLD = 3.79;  // x r0 — reads 99% here
const BOND_CONTACT_GONE = 4.07;  // x r0 — reads 100% here, and is gone

// ── Real nuclei, ported from the bonds repo ─────────────────────────────────
// Protons and neutrons, packed into a sphere, not a "+" sprite. Same algorithm
// bonds uses: random rejection-sampled points inside a sphere with a minimum
// separation, then protons assigned to the sites with the fewest proton
// neighbours first so like charges end up spread rather than clumped.
//
// SIZE. The honest proportion is hopeless here: a nucleus in bonds is 2.6-3.3%
// of its valence shell, so even at 3x that an oxygen would be 6.1 px across and
// its sixteen nucleons about 1.5 px each — invisible, which defeats the point
// of drawing them at all. So the NUCLEON is the fixed size, and the nucleus is
// however big the packing makes it. An O ends up ~19 px of radius against a
// ~65 px valence shell, roughly 9x life, and you can count the particles.
const NUC_PARTICLE_R = 10;    // bonds' PARTICLE_RADIUS, the packing's own unit
const NUC_NUCLEON_R  = 6;     // drawn radius in canvas px — the legibility knob
const NUCLEONS = { H: [1, 0], O: [8, 8], He: [2, 2], C: [6, 6], N: [7, 7] };   // [protons, neutrons]

const _nucCache = new Map();
function nucleusFor(el) {
  if (_nucCache.has(el)) return _nucCache.get(el);
  const [nP, nN] = NUCLEONS[el] || [1, 0];
  const n = nP + nN;
  // Seeded so an element's nucleus is the same arrangement every time — it is
  // a diagram, and it should not reshuffle when you switch pairs and back.
  let seed = (el.charCodeAt(0) * 7919 + n) >>> 0;
  const rand = () => { seed = (seed * 1664525 + 1013904223) & 0xffffffff; return (seed >>> 0) / 0xffffffff; };

  const packFrac = 0.62;
  const vol = n * (4/3 * Math.PI * NUC_PARTICLE_R ** 3) / packFrac;
  const sphereR = Math.cbrt(vol * 3 / (4 * Math.PI)) * 1.05;
  const minDistSq = (NUC_PARTICLE_R * 2.08) ** 2;

  const pts = [];
  for (let i = 0; i < n; i++) {
    let placed = false;
    for (let attempt = 0; attempt < 8000 && !placed; attempt++) {
      const r = sphereR * Math.cbrt(rand());
      const th = Math.acos(2 * rand() - 1), phi = 2 * Math.PI * rand();
      const lx = r*Math.sin(th)*Math.cos(phi), ly = r*Math.sin(th)*Math.sin(phi), lz = r*Math.cos(th);
      if (pts.every(q => (q.lx-lx)**2 + (q.ly-ly)**2 + (q.lz-lz)**2 >= minDistSq)) {
        pts.push({ lx, ly, lz }); placed = true;
      }
    }
    if (!placed) {   // rather than stack them at the centre
      const r = sphereR * 0.6 * rand();
      const th = Math.acos(2 * rand() - 1), phi = 2 * Math.PI * rand();
      pts.push({ lx: r*Math.sin(th)*Math.cos(phi), ly: r*Math.sin(th)*Math.sin(phi), lz: r*Math.cos(th) });
    }
  }

  // Protons to the least-crowded sites first, the way bonds does it.
  const adjT2 = (NUC_PARTICLE_R * 2.9) ** 2;
  const adj = pts.map(() => []);
  for (let i = 0; i < n; i++) for (let j = i+1; j < n; j++) {
    const d2 = (pts[i].lx-pts[j].lx)**2 + (pts[i].ly-pts[j].ly)**2 + (pts[i].lz-pts[j].lz)**2;
    if (d2 < adjT2) { adj[i].push(j); adj[j].push(i); }
  }
  const types = new Array(n).fill('neutron');
  const nbCount = new Array(n).fill(0);
  const order = Array.from({ length: n }, (_, i) => i).sort(() => rand() - 0.5);
  let placedP = 0;
  for (let priority = 0; priority <= 6 && placedP < nP; priority++) {
    for (const i of order) {
      if (placedP >= nP) break;
      if (types[i] === 'proton' || nbCount[i] !== priority) continue;
      types[i] = 'proton'; placedP++;
      for (const nb of adj[i]) nbCount[nb]++;
    }
  }

  const nuc = { pts: pts.map((q, i) => ({ ...q, type: types[i], i })), sphereR, nP, nN };
  _nucCache.set(el, nuc);
  return nuc;
}

// Radius in canvas px of this tab's nucleus for `el`.
function bondTabNucleusR(el, nucleonR) {
  return nucleusFor(el).sphereR / NUC_PARTICLE_R * (nucleonR || NUC_NUCLEON_R);
}

// bonds' particle look: soft-edged base, a glowing core, and a + on protons.
// Drawn back to front by z so the ball reads as a ball.
function drawNucleons(c, cx, cy, el, wobble, nucleonR) {
  const nuc = nucleusFor(el);
  const R = nucleonR || NUC_NUCLEON_R;
  const k = R / NUC_PARTICLE_R;
  const sorted = [...nuc.pts].sort((a, b) =>
    (a.lz - b.lz) || ((a.type === 'proton') - (b.type === 'proton')));
  // THE COSTLIEST THING IN THE SCENE. Every nucleon is two gradients and a
  // shadowBlur, per frame, and a combustion world has ~240 of them: more glow
  // than the whole of the glow check in js/render/quality.js. So the tiers
  // take it apart in steps: Detailed drops the shadowBlur, Simple draws flat,
  // and Low drops the jitter and the + as well.
  const flat = flatDraw(), low = _quality === 'low', glow = nucleonGlow();
  for (const p of sorted) {
    // A little life, so a nucleus is not a dead diagram. Per-particle phase.
    const jx = low ? 0 : Math.sin(wobble * 1.7 + p.i * 2.3) * R * 0.09;
    const jy = low ? 0 : Math.cos(wobble * 1.3 + p.i * 1.7) * R * 0.09;
    const px = cx + p.lx * k + jx, py = cy + p.ly * k + jy;
    const isP = p.type === 'proton';
    const mid  = isP ? '#ff1a65' : '#70707f';
    const core = isP ? '#ff80b0' : '#b0b0c4';

    if (flat) {
      c.fillStyle = mid;
      c.beginPath(); c.arc(px, py, R, 0, Math.PI * 2); c.fill();
      c.fillStyle = core;
      c.beginPath(); c.arc(px, py, R * 0.5, 0, Math.PI * 2); c.fill();
      if (isP && !low) {
        c.fillStyle = 'rgba(255,255,255,0.88)';
        c.font = 'bold ' + Math.max(6, Math.round(11 * R / 10)) + 'px Lexend, sans-serif';
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText('+', px, py + 1);
      }
      continue;
    }

    const base = c.createRadialGradient(px, py, 0, px, py, R * 1.1);
    base.addColorStop(0, mid); base.addColorStop(0.82, mid);
    base.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = base;
    c.beginPath(); c.arc(px, py, R * 1.1, 0, Math.PI * 2); c.fill();

    const inner = c.createRadialGradient(px, py, 0, px, py, R);
    inner.addColorStop(0, core); inner.addColorStop(0.5, core);
    inner.addColorStop(1, 'rgba(0,0,0,0)');
    c.save();
    c.shadowColor = core; c.shadowBlur = glow ? 8 : 0; c.globalAlpha = 0.82;
    c.fillStyle = inner;
    c.beginPath(); c.arc(px, py, R, 0, Math.PI * 2); c.fill();
    c.restore();

    if (isP) {
      c.fillStyle = 'rgba(255,255,255,0.88)';
      c.font = 'bold ' + Math.max(6, Math.round(11 * R / 10)) + 'px Lexend, sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('+', px, py + 1);
    }
  }
  c.textAlign = 'left'; c.textBaseline = 'alphabetic';
}

// ── The shells view, ported from the bonds repo ─────────────────────────────
// Every electron each atom has, on its shell, not just the bonding pair: a
// gradient band at each occupied shell radius and a glowing dot per electron.
// Reactions has never needed inner shells — the main tab is all valence — so
// the configurations live here.
const ATOM_SHELLS = { H: [1], He: [2], O: [2, 6], C: [2, 4], N: [2, 5] };   // electrons per shell
// Shell radii as a fraction of the atom's valence radius. The inner figure is
// bonds' own ratio for oxygen: shell 0 at 7 pm against shell 1 at 47.
const SHELL_FRAC  = { H: [1], He: [1], O: [0.149, 1], C: [0.18, 1], N: [0.16, 1] };

// Radius of shell `sh` on `el`, in canvas px. The lifelike inner fraction is
// not enough on its own: this tab draws nuclei about 9x life so the nucleons
// are countable, and at 0.149 an oxygen's inner shell lands at 13 px inside an
// 18.6 px nucleus — its two inner electrons buried. bonds hits the same problem
// and solves it the same way, clamping shell 0 out to 1.4x the nucleus radius.
function shellRadius(el, sh, z, nucR) {
  const vr = valenceRadius(el) * z;
  const r = vr * ((SHELL_FRAC[el] || [1])[sh] ?? 1);
  const last = (ATOM_SHELLS[el] || [1]).length - 1;
  // `nucR` defaults to the One Bond tab's enlarged nucleus. The main tab's is
  // the plain 6 px sprite, so it passes its own and the inner shell is not
  // shoved outwards for a clearance it does not need.
  // 1.8, not bonds' 1.4. With a real packed nucleus rather than a sprite there
  // is more to clear, and an inner shell sitting 4 px off the nucleons read as
  // part of them rather than as a shell of its own.
  const nr = nucR != null ? nucR : bondTabNucleusR(el);
  return sh === last ? r : Math.max(r, nr * 1.8);
}

// Accepts '#rrggbb' or an 'r,g,b' triple, returns 'r,g,b'.

// Colour by ELEMENT, the same as everywhere else in the sim: H is the pale grey
// of ELEMENTS.H, O is its red. An earlier version coloured the two atoms apart
// — blue left, amber right — so you could tell whose electrons were whose as
// they separated. That reads well on an O-O and is a lie everywhere else: the
// same oxygen was a different colour depending on which side it sat, and
// nothing else in the sim speaks that language. Consistency wins; on an O-O you
// now tell them apart by watching which way they go, not by hue.
const INNER_E_COLOUR = '#6e6e7d';               // inner shells, like bonds' grey

// bonds' own wander constants for a shared pair, unchanged.
const BOND_DOT_UD   = 0.012;   // vertical jitter
const BOND_DOT_LR   = 0.005;   // less sideways, so they drift up and down
const BOND_DOT_DAMP = 0.93;    // velocity damping per frame
const BOND_DOT_CONF = 1.55;    // confinement radius, x the valence radius. In
                               // bonds this is the outer edge of the thick
                               // valence band, measured at 1.49x the shell
                               // radius on O and 1.68x on H.

const BOND_DOT_GLOW = 17;   // px — bonds draws these at electronDotR 16.5
const BOND_DOT_CORE = 3;    // its core is a sixth of that
// The One Bond tab's shells turn at the same rate the main tab's do, from the
// same slider — a shell is a shell on both. `bondCentreHold` lives up with the
// other One Bond constants, above devPanel, which reads it at load.

// How shared the bonding electrons are: 1 sitting between the two atoms, 0 gone
// home to their own. They let go as the bond is pulled apart, which is the
// thing worth watching — a bond breaking is its electrons going home.
const BOND_SHARE_HOLD = 1.4;   // x r0 — fully shared in to here
const BOND_SHARE_GONE = 3.0;   // x r0 — fully home by here
function bondShare(r, r0) {
  const t = (r - BOND_SHARE_HOLD * r0) / ((BOND_SHARE_GONE - BOND_SHARE_HOLD) * r0);
  if (t <= 0) return 1;
  if (t >= 1) return 0;
  return 1 - (t * t * (3 - 2 * t));
}

const bondTab = {
  on: false,
  type: DEFAULT_BOND,   // a key into BOND_TYPES, NOT an element pair: see there
  sep: 0,            // px between the nuclei, measured, not nominal
  r0: 0,             // natural length for this pair
  dragging: false,
  dots: [],          // the bonding electrons, shared between the nuclei
  shellE: [],        // every other electron, sitting on its own atom's shell
  wobble: 0,         // drives the nucleons' small per-particle jitter
  spin: 0,           // the shells turn slowly
  grabD0: 0,         // pointer distance from the centre when the grab landed
  grabSep: 0,        // separation at that moment — the drag works from these two
  hoverBoth: null,   // pointer position while it is inside BOTH atoms, else null
};

function bondTabEls()   { return bondType(bondTab.type).els; }
function bondTabOrder() { return bondType(bondTab.type).order; }
function bondTabD()     { return bondType(bondTab.type).D; }

// The natural length for the SELECTED type, not for its element pair: the
// double is drawn shorter than the single it sits next to in the list.
function bondTabR0() {
  const t = bondType(bondTab.type);
  return bondLen(t.els[0], t.els[1]) * t.lenMult;
}

// How this bond is written: an en dash for a single, an equals for a double.
function bondTabSymbol() {
  const t = bondType(bondTab.type);
  // One glyph per order, so a triple reads as a triple. The table's own `label`
  // spaces them out for the dropdown; this is the tight form the readouts use.
  const bar = t.order === 3 ? '≡' : t.order === 2 ? '=' : '–';
  return t.els[0] + bar + t.els[1];
}

// The raw Morse form only APPROACHES 1 — it is still at 99.3% even at the end
// of the drag, so the reading never quite says "this is the whole bond". The
// last couple of percent is also the flattest part of the curve, where a lot of
// pulling buys almost nothing. Dividing by the fraction that counts as whole
// fixes both: the scale reaches 100% while there is still something to see, and
// the natural length still reads 0 because it is a scale, not an offset.
//
// 0.98 is chosen from the two separations asked for: raw 97% sits at 3.79 r0
// and raw 98% at 4.07 r0, and 1/0.98 maps those to 99% and 100% exactly.
const WORK_FULL_AT = 0.98;

// One scale, with its zero placed so free atoms sit at SEPARATED_TOTAL for
// EVERY pair. The reading is an absolute height, and what differs between pairs
// is how far DOWN the bonded state sits: an O=O rests at 502 against an H-H's
// 564, because the O=O well is deeper.
//
// There was briefly a toggle offering the other convention — zero at each
// bond's own natural length, so the reading was the work you had done. It is a
// real way to measure and it answers a different question, but on it every bond
// starts at 0 and they all look alike, which is the one thing this tab should
// not say. The shared scale is the one that lets two pairs be compared, so it
// is now the only one.
//
// The glow never depended on this: the lobe's colour follows the work done,
// which is the same quantity wherever the zero sits. Only the number moves.
const SEPARATED_TOTAL = 2 * SB_FREE_ATOM;   // kJ/mol, the common height of free atoms

function bondShownFor(D, work) {
  return (SEPARATED_TOTAL - D) + D * work;
}

// Energy stored by being at r instead of r0, as a fraction of the full bond
// energy. 0 at the natural length, 1 once it is as good as broken.
function bondWorkFraction(r, r0) {
  const x = 1 - Math.exp(-(BOND_MORSE_A / r0) * (r - r0));
  return Math.min(1, x * x / WORK_FULL_AT);
}

// How much the two atoms still interact at all: 1 close in, smoothly 0 far out.
function bondContact(r, r0) {
  const t = (r - BOND_CONTACT_HOLD * r0) / ((BOND_CONTACT_GONE - BOND_CONTACT_HOLD) * r0);
  if (t <= 0) return 1;
  if (t >= 1) return 0;
  return 1 - (t * t * (3 - 2 * t));     // smoothstep out
}

function bondTabReset() {
  bondTab.r0  = bondTabR0();
  bondTab.sep = bondTab.r0 * BOND_START_MULT;
  bondTab.spin = 0;
  initBondElectrons();
}

// The midpoint the pair is built around. One function, used by BOTH the layout
// and the drag: they were computed separately once, and the drag's copy still
// said canvas.width/2 after the bar panel took a slice off the right. The two
// centres were half a panel apart, so the first pointer-move snapped the
// separation to match the wrong centre — the bug that read as the atom jumping
// out of your hand the moment you grabbed it.
function bondCentre() {
  return { x: sceneW() / 2, y: (world.top + canvas.height) / 2 };
}

// The two nuclei, in canvas coordinates, always symmetric about the centre.
function bondTabAtoms() {
  const [ea, eb] = bondTabEls();
  const { x: cx, y: cy } = bondCentre();
  const half = bondTab.sep * bondTabZoom() / 2;
  return [
    { x: cx - half, y: cy, el: ea },
    { x: cx + half, y: cy, el: eb },
  ];
}

// Everything is drawn big. The zoom is chosen so a bond at its natural length
// spans a comfortable share of the canvas, then held fixed while you drag — so
// what grows on screen is the separation, not the scale.
//
// The fit term is computed from the MAXIMUM separation, never the current one.
// Clamping against the current separation would shrink the view as you pulled,
// which is the one thing this must not do: the whole reading is that the gap
// gets bigger. Sizing for the extreme up front costs a little scale on a narrow
// window and keeps the scale honest while dragging.
function bondTabZoom() {
  if (bondTab.r0 <= 0) return 1;
  const span = Math.min(sceneW() * 0.62, (canvas.height - world.top) * 0.62);
  const base = span / (bondTab.r0 * 3) * BOND_ZOOM;
  const [ea, eb] = bondTabEls();
  const reach = bondTab.r0 * BOND_MAX_MULT / 2
              + Math.max(valenceRadius(ea), valenceRadius(eb));
  const fit = sceneW() * 0.46 / reach;
  return Math.min(base, fit);
}

// Build every electron on both atoms. Each knows which atom it belongs to, so
// it keeps that atom's colour wherever it ends up.
function initBondElectrons() {
  const [ea, eb] = bondTabEls();
  // The TYPE's order, not the element pair's: that is the whole difference
  // between the C–O and the C=O in the list — two shared electrons or four.
  const order = bondTabOrder();
  bondTab.shellE = [];
  bondTab.dots = [];

  [ea, eb].forEach((el, side) => {
    const shells = ATOM_SHELLS[el] || [1];
    const outer  = shells.length - 1;
    // The ones this atom puts into the bond come off its outer shell.
    let toBond = order;
    shells.forEach((count, sh) => {
      const spare = (sh === outer) ? Math.max(0, count - toBond) : count;
      const bonding = (sh === outer) ? count - spare : 0;
      // The non-bonding ones sit on the far side from the bond, over
      // `loneArcFrac` of the ring centred on `away` — left for the left atom,
      // right for the right one. The bonding ones start on the inward side,
      // facing their partner, so they do not have to cross their own nucleus
      // to get to the gap.
      const away = side ? 0 : Math.PI;
      const arc  = loneArcFrac * Math.PI * 2;
      for (let i = 0; i < count; i++) {
        let ang;
        if (i < bonding) {
          ang = away + Math.PI + (bonding === 1 ? 0 : (i / (bonding - 1) - 0.5) * 1.2);
        } else {
          const j = i - bonding, n = count - bonding;
          ang = away + (n === 1 ? 0 : (j / (n - 1) - 0.5) * arc);
        }
        const e = { side, shell: sh, outer: sh === outer, ang,
                    inner: sh !== outer };
        if (i < bonding) bondTab.dots.push({ ...e, x: 0, y: 0, vx: 0, vy: 0,
                                             slot: bondTab.dots.length });
        else bondTab.shellE.push(e);
      }
      if (sh === outer) toBond = 0;
    });
  });
  // WHERE EACH OUTER ELECTRON GOES ONCE THE BOND HAS LET GO: evenly round the
  // valence shell, as on any free atom. Bonded, the shared ones face the
  // partner and the rest crowd the far side; pulled past BOND_SHARE_GONE there
  // is no partner left to face, and a ring still lopsided towards the other atom
  // says they are interacting. Order round the ring is kept.
  [0, 1].forEach(side => {
    const away = side ? 0 : Math.PI;
    const ring = bondTab.shellE.filter(e => e.side === side && e.outer)
      .concat(bondTab.dots.filter(d => d.side === side));
    const rel = e => { let a = (e.ang - away) % (Math.PI * 2);
      if (a > Math.PI) a -= Math.PI * 2; if (a <= -Math.PI) a += Math.PI * 2; return a; };
    ring.sort((p, q) => rel(p) - rel(q));
    // The even ring turned to whatever angle moves them least (a circular
    // mean): a lone H electron stays about where it was rather than swinging
    // half way round its atom to the far side.
    const n = ring.length, step = Math.PI * 2 / n;
    let sx = 0, sy = 0;
    ring.forEach((e, k) => { sx += Math.cos(e.ang - k * step); sy += Math.sin(e.ang - k * step); });
    const phi = Math.atan2(sy, sx);
    ring.forEach((e, k) => {
      e.evenAng = phi + k * step;
      // Unwrapped next to its own angle, so the blend turns the short way.
      while (e.evenAng - e.ang > Math.PI) e.evenAng -= Math.PI * 2;
      while (e.evenAng - e.ang < -Math.PI) e.evenAng += Math.PI * 2;
    });
  });

  // Each bonding electron gets a side of the axis and a tier, so four of them
  // on a double bond do not pile up.
  bondTab.dots.forEach((d, i) => { d.dir = i % 2 ? 1 : -1; d.tier = Math.floor(i / 2); });
  placeBondDots();
}

// Where a bonding electron would sit if it had gone home: on its own atom's
// outer shell, at the angle its slot gives it.
// How far the bond has let go: 0 while shared, 1 once the electrons are home.
function bondFree() { return 1 - bondShare(bondTab.sep, bondTab.r0); }

// The angle an outer electron sits at, sliding from its bonded spot to its
// even free-atom spot as the bond lets go.
function bondRingAng(e, f) {
  return (e.evenAng == null ? e.ang : e.ang + (e.evenAng - e.ang) * f) + bondTab.spin;
}

// Exactly where a shell electron is drawn — same radius, same wobble — so a
// bonding electron that has gone home cannot be told from the others.
function bondShellSpot(e, at, z, f) {
  const r = shellRadius(at.el, e.shell, z);
  const ang = bondRingAng(e, f);
  const [wx, wy] = shellWobbleAt(e.ang * 3.1 + e.side * 1.9 + e.shell, r,
                                 e.inner ? null : at.el);
  return { x: at.x + Math.cos(ang) * r + wx, y: at.y + Math.sin(ang) * r + wy };
}

function bondDotHome(d, atoms, z) {
  return bondShellSpot(d, atoms[d.side], z, bondFree());
}

// Start the dots where they will END UP, not on their own atoms. Placing them
// home and letting the anchor haul them into the gap meant the tab opened with
// a visible scramble — the first second of every load was electrons flying
// across the bond, which is not a thing bonds do and not what the tab is about.
//
// They are settled by running the step they would have run anyway: a few
// hundred silent frames, so the opening frame shows the arrangement you would
// have seen after a few seconds of watching. Cheap — four dots, no drawing.
const BOND_SETTLE_FRAMES = 300;

function placeBondDots() {
  const atoms = bondTabAtoms(), z = bondTabZoom();
  for (const d of bondTab.dots) {
    const h = bondDotHome(d, atoms, z);
    d.x = h.x; d.y = h.y; d.vx = 0; d.vy = 0;
  }
  for (let i = 0; i < BOND_SETTLE_FRAMES; i++) stepBondDots();
}

function stepBondDots() {
  const atoms = bondTabAtoms();
  const [A, B] = atoms;
  const z = bondTabZoom();
  const cy = A.y, midX = (A.x + B.x) / 2;
  const share = bondShare(bondTab.sep, bondTab.r0);
  const confA = valenceRadius(A.el) * z * BOND_DOT_CONF;
  const confB = valenceRadius(B.el) * z * BOND_DOT_CONF;
  const avgConf = (confA + confB) / 2;
  const spread = (valenceRadius(A.el) + valenceRadius(B.el)) / 2 * z * 0.3;

  for (const d of bondTab.dots) {
    // Target is a blend: shared in the gap, or home on its own shell. `share`
    // slides it from one to the other as the bond is pulled apart.
    const home = bondDotHome(d, atoms, z);
    const tx = midX * share + home.x * (1 - share);
    const ty = (cy + d.dir * spread * (1 + d.tier * 0.6)) * share + home.y * (1 - share);

    // bonds' wander, scaled down as the electron settles onto its own atom —
    // a shared electron roams, a returned one sits on its shell.
    d.vx += (Math.random() - 0.5) * avgConf * BOND_DOT_LR * share;
    d.vy += (Math.random() - 0.5) * avgConf * BOND_DOT_UD * share;
    d.vx += (tx - d.x) * (bondCentreHold + 0.14 * (1 - share));
    d.vy += (ty - d.y) * (0.08  + 0.10 * (1 - share));
    for (const o of bondTab.dots) {
      if (o === d) continue;
      const dx = d.x - o.x, dy = d.y - o.y, d2 = dx*dx + dy*dy + 1;
      const rep = avgConf * avgConf * 0.04 / d2 * share;
      d.vx += rep * dx / Math.sqrt(d2);
      d.vy += rep * dy / Math.sqrt(d2);
    }
    d.vx *= BOND_DOT_DAMP; d.vy *= BOND_DOT_DAMP;
    d.x += d.vx; d.y += d.vy;

    // Confined to the union of the two valence shells, as in bonds.
    const dA2 = (d.x - A.x) ** 2 + (d.y - cy) ** 2;
    const dB2 = (d.x - B.x) ** 2 + (d.y - cy) ** 2;
    if (dA2 > confA * confA && dB2 > confB * confB) {
      const nearA = dA2 < dB2;
      const ax = nearA ? A.x : B.x, conf = nearA ? confA : confB;
      const dd = Math.sqrt(nearA ? dA2 : dB2);
      d.x = ax + (d.x - ax) / dd * conf * 0.97;
      d.y = cy + (d.y - cy) / dd * conf * 0.97;
      d.vx *= 0.2; d.vy *= 0.2;
    }
  }
}

// One glowing dot: soft halo, tinted core. Inner-shell electrons are dimmer,
// the way bonds draws them.
function drawElectronDot(c, x, y, hex, dim, R, gain) {
  const rgb = _rgbOf(hex);
  const k = gain == null ? 1 : gain;
  const a = (v) => Math.min(1, v * k).toFixed(3);
  R = R || BOND_DOT_GLOW;
  const core = Math.max(1.5, R / 5.7) * (1 + 0.35 * Math.max(0, k - 1));
  // Flat tiers: a faint disc for the halo (none on Low) and the solid core.
  if (flatDraw()) {
    if (_quality !== 'low') {
      c.fillStyle = 'rgba(' + rgb + ',' + a(dim ? 0.10 : 0.2) + ')';
      c.beginPath(); c.arc(x, y, R * 0.55, 0, Math.PI * 2); c.fill();
    }
    c.fillStyle = 'rgba(' + rgb + ',' + a(dim ? 0.4 : 0.92) + ')';
    c.beginPath(); c.arc(x, y, core, 0, Math.PI * 2); c.fill();
    return;
  }
  const g = c.createRadialGradient(x, y, 0, x, y, R);
  g.addColorStop(0,    'rgba(' + rgb + ',' + a(dim ? 0.26 : 0.55) + ')');
  g.addColorStop(0.45, 'rgba(' + rgb + ',' + a(dim ? 0.10 : 0.22) + ')');
  g.addColorStop(1,    'rgba(' + rgb + ',0)');
  c.fillStyle = g;
  c.beginPath(); c.arc(x, y, R, 0, Math.PI * 2); c.fill();
  c.fillStyle = 'rgba(' + rgb + ',' + a(dim ? 0.4 : 0.92) + ')';
  c.beginPath(); c.arc(x, y, core, 0, Math.PI * 2); c.fill();
}

// The shell bands: a gradient ring peaking at each occupied shell radius. The
// outer shell's band is three times as wide, which is what makes the valence
// shell read as the thick one the bond happens in.
// A gradient band at each occupied shell radius, from the bonds sim's shells
// view. The outer shell's band is three times as wide, which is what makes the
// valence shell read as the thick one the bonding happens in.
function drawShellBands(c, x, y, el, vr, outerHex, nucR) {
  const shells = ATOM_SHELLS[el] || [1];
  for (let sh = 0; sh < shells.length; sh++) {
    const isOuter = sh === shells.length - 1;
    const r = shellRadius(el, sh, vr / valenceRadius(el), nucR);
    const hwBase = vr * 0.13;
    const hw = isOuter ? hwBase * 3 : hwBase;
    const rgb = _rgbOf(isOuter ? outerHex : INNER_E_COLOUR);
    // Stronger in light mode: a band at 0.30 reads on black and all but
    // vanishes on white. 0.6 made hydrogen's wide outer band a grey smudge.
    const peak = isLightMode() ? 0.45 : 0.30;
    const cc = t => 'rgba(' + rgb + ',' + (t * peak).toFixed(3) + ')';
    // Flat tiers: one stroked ring where the band peaks, about as wide as the
    // part of the gradient that reads, instead of a gradient per band.
    if (flatDraw()) {
      c.strokeStyle = cc(0.6);
      c.lineWidth = hw * 0.7;
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke();
      continue;
    }
    const g = c.createRadialGradient(x, y, Math.max(0, r - hw), x, y, r + hw);
    g.addColorStop(0.00, cc(0));    g.addColorStop(0.25, cc(0.08));
    g.addColorStop(0.38, cc(0.65)); g.addColorStop(0.50, cc(1.00));
    g.addColorStop(0.62, cc(0.65)); g.addColorStop(0.75, cc(0.08));
    g.addColorStop(1.00, cc(0));
    c.fillStyle = g;
    c.beginPath(); c.arc(x, y, r + hw, 0, Math.PI * 2); c.fill();
  }
}

function stepBondTab(dt) {
  if (!bondTab.dots.length && !bondTab.shellE.length) initBondElectrons();
  bondTab.wobble += dt;
  bondTab.spin += shellSpin * dt;
  shellWobble += dt;      // the shells breathe on this tab too
  stepBondDots();
}

function drawBondTab() {
  const W = canvas.width, H = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = sceneBg();
  ctx.fillRect(0, 0, W, H);

  const [A, B] = bondTabAtoms();
  const z = bondTabZoom();
  const work    = bondWorkFraction(bondTab.sep, bondTab.r0);
  // 0 at the natural length or wider, 1 squeezed all the way to BOND_MIN_MULT.
  const squish  = Math.max(0, Math.min(1,
    (1 - bondTab.sep / bondTab.r0) / (1 - BOND_MIN_MULT)));

  // The field lobe, through the same heatmap the main tab uses. Brightness is
  // the stored energy, so the lobe GROWS as you pull — ALL THE WAY OUT, and it
  // stays at its brightest once the stored energy tops out.
  //
  // `bondContact` is deliberately NOT in this. It used to be, and the note on
  // that constant argues for it: past about four natural lengths the two atoms
  // no longer interact, so there is no interaction left to draw. True, and it
  // made the lobe fade to nothing over the last fifth of the drag — the one
  // place on this tab where the picture and the number flatly contradicted
  // each other. The readout said 100% of the bond energy was in the field and
  // the field was invisible.
  //
  // THIS TAB IS THE ENERGY PICTURE, so the energy wins. Pull them apart and
  // the glow keeps climbing and then holds at full: two separated atoms are
  // storing the most they ever will, and that is what maximum brightness is
  // for. The Sandbox makes the same claim for every unbonded atom — see
  // `sbFreeFields` — so the two tabs now say one thing instead of two.
  const seg = [{
    x1: A.x, y1: A.y, x2: B.x, y2: B.y,
    // Scaled so the strongest bond at its natural length peaks EXACTLY at the
    // top of the colour ramp and never clips. On the main tab clipping is a
    // feature — it is what makes a collision flare read as a white core
    // spreading — but here the brightness is the reading, and a clipped core
    // throws away the top of the range just where the bond is most interesting.
    // Against BOND_SHOWN_MAX, the deepest well in the dropdown, so the top of
    // the ramp is the strongest bond ON THIS TAB and nothing clips.
    mag: bondShownMag(bondTabD())
         * (BOND_FIELD_FLOOR + (1 - BOND_FIELD_FLOOR) * work)
         * BOND_FIELD_GAIN * BOND_FIELD_BOOST * (1 + bondSquishGlow / 3 * squish),
    // Narrower than the main tab's lobe. FIELD_WIDTH is a fraction of the bond
    // LENGTH and the gaussian reaches 2.5 sigma, so a squeeze of 1 gave a lobe
    // reaching ~193 px either side of a 257 px bond — taller than the bond is
    // long, which reads as a blob with two nuclei in it. 0.5 puts the reach at
    // about a third of the length, and the bond is the shape again.
    squeeze: BOND_FIELD_SQUEEZE,
    // Colour follows the stored energy: a bond pulled to the end of its travel
    // is full pink and stays there. This used to read "not the fade", back when
    // there was a fade for it to disagree with.
    load: Math.max(work, squish),
  }];
  drawFieldHeatmap(ctx, seg, W, H,
    { width: BOND_FIELD_WIDTH * (1 + bondSquishSize * squish),
      gain: BOND_FIELD_GAIN, colormap: BOND_COLORMAP });
  if (squish > 0) drawBondSquishCore(A, B, z, squish);

  // Shell bands under everything, so the electrons sit on top of their shells —
  // and in layer order, so a C–O squeezed to where the two discs overlap shows
  // the carbon in front of the oxygen rather than tinted by it.
  for (const at of byLayer([A, B])) {
    drawAtomBody(ctx, at.x, at.y, at.el, valenceRadius(at.el) * z);
    drawShellBands(ctx, at.x, at.y, at.el, valenceRadius(at.el) * z, elemShellInk(at.el));
  }

  // The two nuclei. No halo around them: the only glow on this screen should
  // be the bond's. An atom-coloured cloud at the valence radius read as a
  // second field, and the eye could not tell which of the two it was meant to
  // be watching.
  for (const at of [A, B]) {
    const r = valenceRadius(at.el) * z;
    drawNucleons(ctx, at.x, at.y, at.el, bondTab.wobble);
    ctx.fillStyle = ink(0.75);
    ctx.font = '600 ' + Math.round(13 * Math.min(2, z)) + 'px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(at.el, at.x, at.y + r + 20);
  }

  // Every non-bonding electron, on its own atom's shell, in that atom's colour.
  const free = bondFree();
  for (const e of bondTab.shellE) {
    const at = [A, B][e.side];
    const s = bondShellSpot(e, at, z, e.outer ? free : 0);
    drawElectronDot(ctx, s.x, s.y, e.inner ? INNER_E_COLOUR : elemEInk(at.el), e.inner);
  }

  // The bonding electrons last, over everything. Each keeps the colour of the
  // atom it came from, wherever on the bond it currently is — which is what
  // makes pulling them apart legible: you watch each one go home.
  //
  // AS THE BOND LETS GO THEY BECOME ORDINARY SHELL ELECTRONS. Left to the
  // spring alone they parked on the point facing the partner, brighter than
  // their neighbours and dead still — pinned in place, which reads as still
  // held by the other atom. So position, colour and glow all blend into the
  // shell electron's by `free`, and by BOND_SHARE_GONE they are the same.
  for (const dot of bondTab.dots) {
    const at = [A, B][dot.side];
    const s = bondShellSpot(dot, at, z, free);
    const mix = (u, v) => u + (v - u) * free;
    const c1 = _rgbOf(elemRgb(at.el)).split(',').map(Number);
    const c2 = _rgbOf(elemEInk(at.el)).split(',').map(Number);
    const rgb = c1.map((v, n) => Math.round(mix(v, c2[n]))).join(',');
    drawElectronDot(ctx, mix(dot.x, s.x), mix(dot.y, s.y), rgb, false,
                    null, mix(bondDotGain, 1));
  }

  // A ring on each atom says "this is the handle". It is drawn at the GRAB
  // radius, not at a fixed 26 px, so the affordance is the truth: the ring is
  // exactly the area that answers to a pointer.
  if (!bondTab.dragging) {
    ctx.strokeStyle = ink(0.16);
    ctx.lineWidth = 1.5;
    for (const at of [A, B]) {
      ctx.beginPath();
      ctx.arc(at.x, at.y, bondGrabR(at.el, z), 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  if (document.getElementById('bondShowForces')?.checked) drawBondForces(A, B, z);

  // Where the two handles overlap, neither atom owns the pointer, so say what to
  // do instead of picking one arbitrarily.
  if (bondTab.hoverBoth) drawBondTip(bondTab.hoverBoth);

  ctx.textAlign = 'left';
}

// The squeezed bond's white-hot core: a radial glow between the nuclei, added
// light, growing with the squeeze. Steady — a shimmer was tried and read as a
// pulse, which says something is happening over time when nothing is.
function drawBondSquishCore(A, B, z, squish) {
  const cx = (A.x + B.x) / 2, cy = (A.y + B.y) / 2;
  const base = Math.max(valenceRadius(A.el), valenceRadius(B.el)) * z;
  const R = base * (0.5 + 0.9 * (1 + bondSquishSize / 3) * squish);
  const k = Math.min(1, squish * bondSquishGlow / 3);
  ctx.save();
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
  if (isLightMode()) {
    // Added light is invisible on white: paint the same magenta instead.
    g.addColorStop(0,    'rgba(200,20,140,' + (0.55 * k).toFixed(3) + ')');
    g.addColorStop(0.45, 'rgba(200,20,140,' + (0.25 * k).toFixed(3) + ')');
    g.addColorStop(1,    'rgba(200,20,140,0)');
  } else {
    ctx.globalCompositeOperation = 'lighter';
    g.addColorStop(0,    'rgba(255,255,255,' + (0.95 * k).toFixed(3) + ')');
    g.addColorStop(0.18, 'rgba(255,225,250,' + (0.75 * k).toFixed(3) + ')');
    g.addColorStop(0.45, 'rgba(255,90,210,'  + (0.40 * k).toFixed(3) + ')');
    g.addColorStop(1,    'rgba(255,40,180,0)');
  }
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// The force each atom feels from the bond, as -dU/dr of the same Morse well the
// energy readout comes from. With s = r/r0 and u = e^(-A(s-1)), U/D = (1-u)^2,
// so the pull is 2A·u(1-u), largest at u = 1/2. `f` is that pull over its peak:
// 1 at the strongest attraction, 0 at the natural length, negative (a push) when
// squeezed. Equal and opposite on the two atoms, because it is one force.
function bondForceShare(r, r0) {
  const u = Math.exp(-BOND_MORSE_A * (r / r0 - 1));
  return 4 * u * (1 - u);
}

function drawBondForces(A, B, z) {
  const f = bondForceShare(bondTab.sep, bondTab.r0);
  const unit = bondArrowLen * bondTab.r0 * z;
  const len = unit * Math.max(-BOND_ARROW_PUSH_CAP, Math.min(1, f));
  if (Math.abs(len) < 4) return;             // at rest: no force, no arrow
  // +len points each atom at the other (a pull); -len points them apart.
  drawForceArrow(A.x, A.y,  len);
  drawForceArrow(B.x, B.y, -len);
}

function drawForceArrow(x, y, dx) {
  const dir = Math.sign(dx), head = Math.min(14, Math.abs(dx) * 0.6);
  const tip = x + dx, neck = tip - dir * head;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(x, y); ctx.lineTo(neck, y);
    ctx.moveTo(tip, y);
    ctx.lineTo(neck, y - head * 0.6); ctx.lineTo(neck, y + head * 0.6); ctx.closePath();
  };
  ctx.strokeStyle = 'rgba(0,0,0,0.7)';       // dark rim so it reads over the glow
  ctx.lineWidth = 8;
  path(); ctx.stroke();
  ctx.strokeStyle = ctx.fillStyle = '#ffd84d';
  ctx.shadowBlur = glowPx(8);
  ctx.shadowColor = 'rgba(255,216,77,0.6)';
  ctx.lineWidth = 4;
  path(); ctx.stroke(); ctx.fill();
  ctx.restore();
}

// A small label that follows the pointer, kept inside the scene so it never
// slides under the bar panel or off the bottom.
function drawBondTip(p) {
  const text = 'grab one atom or the other, drag to separate';
  ctx.font = '500 13px Inter, system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const padX = 9, h = 24, w = ctx.measureText(text).width + padX * 2;
  let x = p.x + 16, y = p.y - 22;
  x = Math.min(x, sceneW() - w - 8);
  x = Math.max(8, x);
  y = Math.max(world.top + h / 2 + 4, Math.min(canvas.height - h / 2 - 4, y));
  ctx.fillStyle = 'rgba(10,8,24,0.92)';
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y - h / 2, w, h, 6);
  else ctx.rect(x, y - h / 2, w, h);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.fillText(text, x + padX, y + 0.5);
  ctx.textBaseline = 'alphabetic';
}

function updateBondReadout() {
  const work = bondWorkFraction(bondTab.sep, bondTab.r0);
  const full = bondTabD();
  const sepEl = document.getElementById('bondSep');
  const valEl = document.getElementById('bondEnergyVal');
  if (sepEl) sepEl.textContent = (bondTab.sep / bondTab.r0).toFixed(1) + '\u00d7 bond length';
  if (valEl) valEl.textContent = Math.round(bondShownFor(full, work)) + ' kJ/mol';
}

// ── Dragging ──────────────────────────────────────────────────────────────────
// Grab either nucleus; BOTH move, symmetrically about the centre, so the bond
// stretches about its midpoint instead of one atom chasing the pointer. The
// separation is twice the pointer's distance from the centre.
function bondTabPointer(ev) {
  const r = canvas.getBoundingClientRect();
  return { x: (ev.clientX - r.left) * (canvas.width / r.width),
           y: (ev.clientY - r.top)  * (canvas.height / r.height) };
}

// The WHOLE atom is the handle, not a fixed 40 px disc around the nucleus: the
// grab radius is the drawn valence radius, with a floor so a small atom at a low
// zoom is still comfortably hittable.
const BOND_GRAB_MIN = 26;
function bondGrabR(el, z) { return Math.max(BOND_GRAB_MIN, valenceRadius(el) * z); }

// Which atom the pointer is on: 0, 1, 'both', or null. Squeezed in close the two
// discs overlap, and in the overlap there is no honest answer to "which one did
// you mean" — so that case is reported, not guessed, and the hover says so.
function bondTabHit(p) {
  const atoms = bondTabAtoms(), z = bondTabZoom();
  const inside = atoms.map(at =>
    Math.hypot(p.x - at.x, p.y - at.y) <= bondGrabR(at.el, z));
  if (inside[0] && inside[1]) return 'both';
  if (inside[0]) return 0;
  if (inside[1]) return 1;
  return null;
}

function bondTabGrab(ev) {
  if (!bondTab.on) return;
  const p = bondTabPointer(ev);
  const hit = bondTabHit(p);
  if (hit === null || hit === 'both') return;
  // Anchor the drag: remember the pointer's distance from the centre AND the
  // separation at that instant, so what follows moves the bond BY the pointer's
  // travel. Setting sep to twice the raw distance instead meant grabbing
  // anywhere but the exact nucleus jumped the separation by twice the offset —
  // grab the outer edge of an atom and the bond snapped open before you had
  // moved at all.
  bondTab.dragging = true;
  bondTab.grabD0 = Math.hypot(p.x - bondCentre().x, p.y - bondCentre().y);
  bondTab.grabSep = bondTab.sep;
  bondTab.hoverBoth = null;
  canvas.style.cursor = 'grabbing';
  ev.preventDefault();
}

function bondTabMove(ev) {
  if (!bondTab.on) return;
  const p = bondTabPointer(ev);
  if (!bondTab.dragging) {
    const hit = bondTabHit(p);
    bondTab.hoverBoth = hit === 'both' ? p : null;
    canvas.style.cursor = hit === null ? '' : hit === 'both' ? 'help' : 'grab';
    return;
  }
  const c = bondCentre(), z = bondTabZoom();
  const d = Math.hypot(p.x - c.x, p.y - c.y);
  const want = bondTab.grabSep + 2 * (d - bondTab.grabD0) / z;
  // The squeeze floor is 0.6 of the natural length, not 0.5: the Morse form
  // reaches zero stored energy at 0.538 on the compression side, so a 0.5 floor
  // put the bottom of the range inside a dead zone that read the same however
  // hard you pushed.
  const sep = Math.min(bondTab.r0 * BOND_MAX_MULT,
              Math.max(bondTab.r0 * BOND_MIN_MULT, want));
  // Re-anchor while pinned at an end stop. Without this, pulling 200 px past
  // the limit banks 200 px of dead travel that has to be given back before the
  // bond answers again.
  if (sep !== want) { bondTab.grabSep = sep; bondTab.grabD0 = d; }
  bondTab.sep = sep;
  updateBondReadout();
}

function bondTabRelease() {
  if (!bondTab.dragging) return;
  bondTab.dragging = false;
  canvas.style.cursor = '';
}

canvas.addEventListener('pointerdown', followPick);
canvas.addEventListener('pointerdown', bondTabGrab);
window.addEventListener('pointermove', bondTabMove);
window.addEventListener('pointerup', bondTabRelease);

// ── Tab switching ─────────────────────────────────────────────────────────────
function applyTab(tab) {
  bondTab.on = (tab === 'bond');
  sandbox.on = (tab === 'sandbox');
  document.querySelectorAll('.tab-btn[data-tab]').forEach(b =>
    b.classList.toggle('active', b.dataset.tab === tab));
  document.getElementById('reactionsControls').style.display = tab === 'reactions' ? '' : 'none';
  document.getElementById('bondControls').style.display = bondTab.on ? '' : 'none';
  document.getElementById('sandboxControls').style.display = sandbox.on ? '' : 'none';
  document.getElementById('energyBar').style.display = tab === 'reactions' ? '' : 'none';
  // Leaving Reactions while scrubbing would hand the other tab a held world.
  if (tab !== 'reactions' && story.scrub) storyLive();
  syncScrub();
  if (bondTab.on) {
    setRunning(false);
    bondTabReset();
    updateBondReadout();
  } else if (sandbox.on) {
    setRunning(false);
    sbRebuildBonds();
    sbUpdateReadout();
    sbSyncAddButtons();   // the canvas may have resized while we were away
  } else {
    canvas.style.cursor = '';
  }
  // The Reactions box runs the full width (its bars lie over it) and the other
  // tabs stop short of the bars, so a switch can move the right wall; the
  // molecules go with it. An unchanged box is left alone (see restretchWorld).
  restretchWorld();
  syncSnapPanel();
  syncReplayBtn();
  drawBarChart();
  logAction('Switched to ' + tab.toUpperCase() + ' tab');
}

document.querySelectorAll('.tab-btn[data-tab]').forEach(btn => {
  btn.addEventListener('click', () => applyTab(btn.dataset.tab));
});
// One flat list, in the order BOND_TYPES declares them.
(function fillBondPick() {
  const sel = document.getElementById('bondPick');
  if (!sel) return;
  for (const [id, t] of Object.entries(BOND_TYPES)) {
    const o = document.createElement('option');
    o.value = id;
    o.textContent = t.label;
    sel.appendChild(o);
  }
  sel.value = bondTab.type;
})();
document.getElementById('bondPick').addEventListener('change', function () {
  bondTab.type = this.value;
  bondTabReset();
  updateBondReadout();
  logAction('One Bond: ' + this.value);
});
// ── Snapshots ────────────────────────────────────────────────────────────────
// A still of the bond as it is now, with its reading beside it, stacked newest
// last so the column reads top to bottom as the order you took them in.
//
// The crop is a FIXED fraction of the canvas, not a box fitted round the two
// atoms. Fitting would scale every thumbnail to fill its frame and so hide the
// one thing the series is for: a snapshot at 3x should look wider apart than
// one at 1x, and it only does if they share a scale. The view zoom already
// sizes the scene for the widest separation, so a fixed crop always contains it.
const SNAP_CROP_W = 0.78;    // of canvas width
const SNAP_ASPECT = 2.6;     // crop width over height

function takeBondSnapshot() {
  const list = document.getElementById('bondSnapsList');
  if (!list) return;
  const work = bondWorkFraction(bondTab.sep, bondTab.r0);

  const cw = Math.round(sceneW() * SNAP_CROP_W);
  const ch = Math.round(cw / SNAP_ASPECT);
  const sx = Math.round(sceneW() / 2 - cw / 2);
  const sy = Math.round((world.top + canvas.height) / 2 - ch / 2);

  const row = document.createElement('div');
  row.className = 'bond-snap';
  const thumb = document.createElement('canvas');
  thumb.width = 192; thumb.height = Math.round(192 / SNAP_ASPECT);
  const tc = thumb.getContext('2d');
  tc.fillStyle = sceneBg();
  tc.fillRect(0, 0, thumb.width, thumb.height);
  // drawBondTab has already painted this frame, so the canvas is current.
  tc.drawImage(canvas, sx, sy, cw, ch, 0, 0, thumb.width, thumb.height);

  const info = document.createElement('div');
  info.className = 'snap-row';
  const e = document.createElement('span');
  e.className = 'snap-e';
  e.textContent = Math.round(bondShownFor(bondTabD(), work)) + ' kJ/mol';
  const sep = document.createElement('span');
  sep.className = 'snap-sep';
  // The symbol, so a C\u2013O snapshot and a C=O one are told apart in the column.
  sep.textContent = bondTabSymbol() + '  ' + (bondTab.sep / bondTab.r0).toFixed(2) + '\u00d7';
  info.appendChild(e); info.appendChild(sep);

  row.appendChild(thumb); row.appendChild(info);
  list.appendChild(row);
  const panel = document.getElementById('bondSnaps');
  panel.scrollTop = panel.scrollHeight;
  logAction('Snapshot: ' + bondTabSymbol() + ' at ' + (bondTab.sep / bondTab.r0).toFixed(2) + 'x');
}

// The panel is sized and shown here rather than in CSS because its height
// depends on the toolbar's, which changes with the tab.
function syncSnapPanel() {
  const panel = document.getElementById('bondSnaps');
  if (!panel) return;
  panel.classList.toggle('visible', bondTab.on);
  if (!bondTab.on) return;
  panel.style.top = (world.top + 12) + 'px';
  panel.style.maxHeight = (canvas.height - world.top - 28) + 'px';
  // Clear of the bar chart, which owns the right-hand strip on this tab too.
  panel.style.right = (BAR_PANEL_W + 14) + 'px';
}

document.getElementById('bondSnapBtn').addEventListener('click', takeBondSnapshot);
document.getElementById('bondSnapsClear').addEventListener('click', () => {
  document.getElementById('bondSnapsList').innerHTML = '';
  logAction('Snapshots cleared');
});

document.getElementById('bondReset').addEventListener('click', () => {
  bondTabReset(); updateBondReadout();
});
