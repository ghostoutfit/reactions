// ─── Renderer ─────────────────────────────────────────────────────────────────
// One body, one place. The wrap-around world drew up to four copies of anything
// overhanging an edge; with walls a molecule can never straddle one.
// The four walls. The box lines up with the toolbar, the energy bar, the bar
// chart's panel and the screen edges, so the only line that really shows is the
// one against the panel — which is the one worth having, since nothing beyond
// it is part of the world. Kept faint on purpose; delete the call in drawWorld
// if it reads as clutter.
function drawWalls() {
  const LIGHT = document.body.classList.contains('screenshot-mode');
  ctx.save();
  ctx.strokeStyle = LIGHT ? 'rgba(0,0,0,0.22)' : 'rgba(150,190,255,0.16)';
  // One SCREEN pixel. The scene is drawn through the zoom, so a lineWidth of 1
  // would come out at the zoom's width — a hairline that dithers in and out.
  ctx.lineWidth = 1 / drawZoom();
  ctx.strokeRect(0.5, 0.5, world.w - 1, world.h - 1);
  ctx.restore();
}

function drawWorld() {
  ctx.fillStyle = document.body.classList.contains('screenshot-mode') ? getBgColor() : sceneBg();
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  // World (0,0) sits at the top-left of the visible band. The translate is in
  // screen px — it lines the box up with the toolbar — so it comes before the
  // zoom, and everything inside is a world length from here on.
  ctx.translate(0, world.top);
  // THE REPLAY'S CLOSE-UP IS THE SAME CAMERA, MOVED. The ordinary view is a
  // scale about the box's top-left; the replay is a scale about the followed
  // atom, put in the middle of the visible band. Everything inside is a world
  // length either way, so no drawing function below here knows which it is.
  if (replayCam) {
    const z = sceneZoom * replayZoom;
    // CLIPPED TO THE BAND, which the ordinary view never needed: at the scene
    // zoom everything is inside the walls by construction, and at the close-up
    // the parts of the scene outside the viewport land on the toolbar and the
    // bar panel. Set in screen pixels, before the zoom, because the band is a
    // piece of the canvas and not a piece of the world.
    ctx.beginPath();
    ctx.rect(0, 0, sceneW(), world.h * sceneZoom);
    ctx.clip();
    ctx.translate(sceneW() / 2, (world.h * sceneZoom) / 2);
    ctx.scale(z, z);
    ctx.translate(-replayCam.x, -replayCam.y);
  } else {
    ctx.scale(sceneZoom, sceneZoom);
  }

  drawWalls();
  if (document.getElementById('showFields').checked) drawFieldHeatmap(ctx);

  if (viewMode === 'space') {
    drawSpaceFilling();   // all bodies at once: the layer is shared
  } else {
    // Shells. Bands first, under everything, then the electrons as dots on them.
    //
    // Every atom in the world in ONE layer-sorted list, not per body: carbon has
    // to come out above the oxygens it is surrounded by, and in a world of six
    // molecules those oxygens can belong to a different body than the carbon
    // does. `byLayer` is stable, so every atom that is not carbon stays in the
    // order it was already drawn in.
    //
    // On the torus a body on an edge is drawn in every copy of the box it
    // reaches into — see bodyGhosts — and the ghosts join the SAME sorted list,
    // so a carbon's ghost still comes out above an oxygen's.
    const P = byLayer(world.bodies.flatMap(b =>
      bodyGhosts(b).flatMap(([gx, gy]) => bodyAtoms(b, gx, gy))));
    for (const p of P) {
      drawAtomBody(ctx, p.x, p.y, p.el, valenceRadius(p.el));
      drawAtomShells(ctx, p);
    }
    for (const p of P) drawInnerElectrons(ctx, p);
    for (const b of world.bodies)
      for (const [gx, gy] of bodyGhosts(b)) drawElectronsAsDots(b, ctx, gx, gy);
    for (const p of P) drawNucleons(ctx, p.x, p.y, p.el, shellWobble, WORLD_NUCLEON_R);
  }

  drawFollowHighlight();

  ctx.restore();
  drawEnergyGraph();
}

// ── Shells view, on the main tab ────────────────────────────────────────────
// The same picture the One Bond tab draws, applied to every atom in the world:
// a band at each occupied shell and the electrons as dots sitting on it. This
// is the main tab's picture now; the trails it replaced are gone.
//
// Colour is by ELEMENT here, not by atom. The One Bond tab colours its two
// atoms apart because the whole question there is whose electrons are whose;
// with a dozen molecules on screen that would be noise, and the element colours
// are what the rest of the sim already speaks.
const SHELL_DOT_R = 9;    // smaller than the One Bond tab's 17 — a world of
                          // molecules, not one bond filling the screen

// The real packed nucleus here too, not the "+" sprite — an oxygen should look
// like eight protons and eight neutrons wherever you meet it. Drawn with a
// smaller nucleon than the One Bond tab's 6 px, because this view has a dozen
// molecules in it rather than one bond filling the screen: 3.2 puts an oxygen's
// nucleus at 9.9 px of radius against a 38.1 px valence shell, big enough to
// count the particles and small enough to still be an atom.
const WORLD_NUCLEON_R = 3.2;
function worldNucleusR(el) { return bondTabNucleusR(el, WORLD_NUCLEON_R); }

// ── Shells-view tuning ──────────────────────────────────────────────────────
// A shell is a place an electron lives, not a racetrack. The trails view needed
// motion — a stationary electron left no trail — but drawn as dots that same
// motion read as the electrons whizzing round the ring, which says something
// false about what a shell is. So the shells view draws from `angle0`, the seat
// each electron was given, and does not turn it at all.
// The only thing that moves them is the molecule itself rotating, which is
// right, and falls out of these being body-local coordinates.
const shellSpin = 0;      // rad/s round the ring — none

// ...but still alive. With the ring spin off and the bonding electrons seated,
// the shells view had nothing moving in it at all: paused, it looked switched
// off rather than held. This is the life that was lost when the view changed
// from trails to shells.
//
// It is a wobble about the seat, not a lap of the ring — each electron drifts a
// little around where it lives. That is the distinction the spin got wrong: an
// electron is somewhere, imprecisely, rather than racing round a track.
//
// Driven by its own accumulator, advanced every frame whether or not the sim is
// running, because an atom does not stop being an atom when you press pause.
//
// Both numbers are dev sliders, in the ACTIVE group at the top of the panel,
// because this is the ONLY motion in the default view of the default tab: with
// the ring spin off and the sim paused, these two are the difference between a
// picture and a thing that is alive. Nothing else in the panel can be judged
// without watching them for a few seconds, which is exactly what a slider is
// for and exactly what a constant buried here was not.
let shellWobble = 0;
let shellWobbleAmp = 0.12;    // x the shell radius — the slow DRIFT
let shellWobbleHz  = 1.75;
// ...and the SHAKE on top of it: a second, much faster term at a fraction of
// the drift's amplitude. Two words, two things. The drift alone traces a slow
// smooth Lissajous — the electron strolling round its seat — and at rest that
// reads as a calm orbit rather than as a particle whose position is a
// probability. The shake is what makes it unsettled rather than merely moving.
let shellShake = 0.45;             // x the drift amplitude

// A BONDING PAIR HAS TO WIN AGAINST THE LOBE IT SITS IN.
//
// The shared pair sits at the middle of the bond, which is exactly where the
// field lobe is brightest, so the one dot the Lewis reading is made of was the
// one competing hardest for its pixels. `gain` lifts the bonding electrons and
// leaves the lone pairs where they were: they sit out on the shell with nothing
// behind them and need no help, and raising everything equally would only move
// the whole picture up and keep the contrast exactly where it was.
//
// It buys BOTH alpha and a bigger core, because against a bright background
// alpha alone saturates — past about 1 the halo has nowhere left to go and only
// the solid middle still reads.
let bondDotGain = 1.8;
const SHELL_SHAKE_HZ = 8.5;        // rad/s, no round ratio to the drift

// The Reactions shells view pulls its bonding electrons towards the middle of
// the bond by `bondCentreHold`, the same number the One Bond tab holds its
// shared pair with. 0 leaves them wherever the figure-8 has them, which in this
// view reads as two dots swinging around the whole molecule; 1 pins them to the
// midpoint.

let shellPhase = 0;       // kept so the draw path needs no special case

// Offset of one electron from its seat this frame. The two frequencies are
// deliberately not a round ratio, so a pair never settles into lockstep, and
// `seed` keeps every electron on its own schedule.
// SOME ELEMENTS ARE BUSIER THAN OTHERS. An oxygen carries six valence
// electrons to a hydrogen's one, so the same reach on each of them reads as a
// crowd milling about rather than as a shell; tighter and quicker is what makes
// six of them look like a full shell instead of a scribble. Per element, and
// only on the valence shell — the inner shells are there to say the atom has an
// inside and have no business being the liveliest thing on screen.
const ELEM_WOBBLE = {
  O: { amp: 0.7, rate: 2 },
};
function shellWobbleAt(seed, r, el) {
  const e = (el && ELEM_WOBBLE[el]) || null;
  const a = shellWobbleAmp * r * (e ? e.amp : 1);
  const rate = e ? e.rate : 1;
  const k = a * shellShake;
  const t = shellWobble;
  return [a * Math.sin(t * shellWobbleHz * rate + seed) +
          k * Math.sin(t * SHELL_SHAKE_HZ * rate + seed * 3.1),
          a * Math.cos(t * shellWobbleHz * 1.37 * rate + seed * 2.3) +
          k * Math.cos(t * SHELL_SHAKE_HZ * 1.19 * rate + seed * 1.7)];
}

function drawAtomShells(c, p) {
  drawShellBands(c, p.x, p.y, p.el, valenceRadius(p.el),
                 elemShellInk(p.el), worldNucleusR(p.el));
}

// The inner shells' electrons. Reactions models only valence electrons — the
// bonding and the lone pairs are all it ever needs — so an inner shell had a
// band drawn round it and nothing on it. These are drawn straight from the
// configuration rather than simulated, because nothing is ever going to happen
// to them: they are there to say the atom has an inside.
function drawInnerElectrons(c, p) {
  const shells = ATOM_SHELLS[p.el] || [1];
  const vr = valenceRadius(p.el);
  const nucR = worldNucleusR(p.el);
  for (let sh = 0; sh < shells.length - 1; sh++) {
    const r = shellRadius(p.el, sh, 1, nucR);
    const n = shells[sh];
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + sh * 0.7;
      const [wx, wy] = shellWobbleAt(ang * 2.7 + sh * 1.3, r);
      drawElectronDot(c, p.x + Math.cos(ang) * r + wx,
                         p.y + Math.sin(ang) * r + wy,
                      INNER_E_COLOUR, true, SHELL_DOT_R * 0.8);
    }
  }
}

function drawElectronsAsDots(b, dc = ctx, gx = 0, gy = 0) {
  if (!b.electrons) return;
  const ca = Math.cos(b.angle), sa = Math.sin(b.angle);
  // The SAME stretched frame the nuclei are drawn in. Read from `b.atoms`
  // instead, a shared pair would stay at the rest midpoint while the two atoms
  // it belongs to moved out from under it — and a lone pair would sit off its
  // own shell. The whole molecule moves together or none of it does.
  const LA = drawLocals(b);
  for (const e of b.electrons) {
    if (e.kind === 'lone' && !showLonePairs) continue;
    let lx, ly;
    if (e.kind === 'bond') {
      // Seated beside the midpoint of its own bond, perpendicular to the axis.
      // NOT the figure-8 position, which the electron still walks every frame:
      // drawing THAT as a dot made the bonding electrons look like they were
      // perpetually swinging round the molecule — the "dance". A shared pair
      // sits in the gap.
      const ai = LA[e.i], ak = LA[e.k];
      const mx = (ai.lx + ak.lx) / 2, my = (ai.ly + ak.ly) / 2;
      const dx = ak.lx - ai.lx, dy = ak.ly - ai.ly;
      const L = Math.hypot(dx, dy) || 1;
      const px = -dy / L, py = dx / L;                 // across the bond
      const spread = (valenceRadius(ai.el) + valenceRadius(ak.el)) / 2 * 0.3;
      const off = spread * e.seatDir * (1 + e.seatTier * 0.6);
      const [wx, wy] = shellWobbleAt(e.seatDir * 2.1 + e.seatTier * 1.3 + e.i, spread);
      lx = mx + px * off + wx;
      ly = my + py * off + wy;
    } else {
      // Sitting in its seat ON the shell, not running round it and not floating
      // inside it. The radius comes from `shellRadius`, the same function that
      // draws the band and the same one the One Bond tab places its electrons
      // with, so the two views agree about where a shell is.
      //
      // NOT `loneRadius * loneRadiusBonded`: those size the figure-8 picture —
      // 0.6 exists so a lone-pair ring does not collide with the bonding lobes
      // in it. There are no lobes here, and applying it anyway put
      // the electron at 0.54 of its own band, 17.5 px adrift on an oxygen.
      const at = LA[e.i];
      const outer = (ATOM_SHELLS[at.el] || [1]).length - 1;
      const r = shellRadius(at.el, outer, 1, worldNucleusR(at.el));
      const ang = e.angle0 + shellPhase * (b.bonds.length === 0 ? loneSpeedFree : 1);
      const [wx, wy] = shellWobbleAt(e.angle0 * 3.1 + e.i, r, at.el);
      lx = at.lx + r * Math.cos(ang) + wx;
      ly = at.ly + r * Math.sin(ang) + wy;
    }
    drawElectronDot(dc, b.x + gx + lx * ca - ly * sa, b.y + gy + lx * sa + ly * ca,
                    elemEInk(e.el), false, SHELL_DOT_R,
                    e.kind === 'bond' ? bondDotGain : 1);
  }
}

// ─── Main loop ────────────────────────────────────────────────────────────────
let worldRAF   = null;
let lastFrame  = 0;
let lastDrawn  = 0;

function timeScale() {
  return parseFloat(document.getElementById('playbackSpeed').value);
}

function worldLoop(now) {
  worldRAF = requestAnimationFrame(worldLoop);
  // Hold to the tier's frame rate. rAF may fire at 120 Hz or more; 60 is plenty
  // here, and the light tier settles for 30. Returning before `lastFrame` is
  // touched means the skipped time still counts towards the next step's dt.
  if (now - lastDrawn < frameBudgetMs - 1) return;
  lastDrawn = now;
  if (!lastFrame) lastFrame = now;
  // Clamp dt so a backgrounded tab does not resume with one enormous step that
  // tunnels molecules straight through each other.
  const rawDt = Math.min(0.05, (now - lastFrame) / 1000);
  const dt = rawDt * timeScale();
  lastFrame = now;

  // The One Bond tab is a static instrument: no physics, no electrons, nothing
  // moving unless a nucleus is being dragged. It still runs through this loop
  // so a drag repaints and the quality tier still governs the frame rate.
  if (bondTab.on) { stepBondTab(dt); drawBondTab(); drawBarChart(); return; }
  // The sandbox has no physics at all — only the shells' wobble, so a scene
  // you are not touching still looks alive.
  if (sandbox.on) {
    shellWobble += dt;
    // Squashed pairs spring apart here, so the scene keeps resolving itself
    // whether or not you are touching it.
    if (sbRelax()) { sbRebuildBonds(); sbUpdateReadout(); }
    drawSandbox();
    drawBarChart();
    return;
  }

  // THE SIM HOLDS WHILE THE CLIP RUNS. Nothing steps, nothing is recorded, and
  // the world is exactly where it was when the replay ends — the clip is a
  // recording, so there is nothing for the physics to catch up on.
  // SCRUBBING HOLDS THE WORLD, exactly as a clip does. The frames are a
  // recording, so there is nothing for the physics to catch up on afterwards.
  if (story.scrub) {
    if (story.playing) {
      story.idx += rawDt * STORY_HZ;
      if (story.idx >= story.frames.length - 1) {
        story.idx = story.frames.length - 1;
        story.playing = false;
        syncScrub();
      }
      syncScrubValue();
    }
    storyShow(story.idx);
    drawBarChart();
    return;
  }

  if (replay.playing) {
    // THE HEAVIEST TIER, for the length of the clip. The physics is stopped, so
    // the budget the sub-steps and the collision pass normally take is free,
    // and the thing on screen is a close-up held still to be looked at. The
    // tier is put straight back, so a machine that benchmarked into `simple`
    // keeps `simple` the moment the clip ends.
    const tier = _quality;
    _quality = 'hi-res';
    stepReplay(rawDt);
    _quality = tier;
    drawBarChart();
    return;
  }

  stepTemperature(rawDt);
  if (running) {
    // Sub-step so fast molecules cannot pass through one another in one frame
    const steps = Math.max(1, Math.ceil(dt / 0.004));
    for (let k = 0; k < steps; k++) stepWorld(dt / steps);
    sampleEnergy();
  }
  // Electrons run whether or not the sim does. Pause stops the molecules moving
  // and spinning; it does not stop an atom being an atom, and a frozen electron
  // reads as a broken picture rather than a paused one. It also means the
  // molecules are alive on page load, before GO is ever pressed.
  // Once a frame, never per sub-step: the phase logic is tuned in per-frame units.
  stepElectrons(dt);
  shellPhase  += shellSpin * dt;
  shellWobble += dt;
  // After the step, so a recorded frame is the world as it ended up, and
  // before the draw, so the replay a moment triggers starts on the next frame
  // rather than a frame late.
  if (running) recordReplay(dt);
  if (running) recordStory(dt);
  if (replay.playing) { stepReplay(0); drawBarChart(); return; }
  drawWorld();
  drawBarChart();
}

function startWorldLoop() {
  if (worldRAF === null) { lastFrame = 0; lastDrawn = 0; worldRAF = requestAnimationFrame(worldLoop); }
}

function setRunning(on) {
  running = on;
  const btn = document.getElementById('goBtn');
  btn.innerHTML = on ? '&#10073;&#10073; PAUSE' : '&#9654; GO';
  btn.classList.toggle('running', on);
  if (on) lastFrame = 0;
  logAction(on ? 'Started' : 'Paused');
}
