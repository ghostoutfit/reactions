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
  // here, and the weak tiers settle for 30 (less again while paused — see
  // frameBudgetNow). Returning before `lastFrame` is touched means the skipped
  // time still counts towards the next step's dt.
  const asked = frameBudgetNow();
  if (now - lastDrawn < asked - 1) return;
  lastDrawn = now;
  if (!lastFrame) lastFrame = now;
  // Clamp dt so a backgrounded tab does not resume with one enormous step that
  // tunnels molecules straight through each other.
  const rawDt = Math.min(0.05, (now - lastFrame) / 1000);
  const dt = rawDt * timeScale();
  lastFrame = now;
  // Every drawn frame is timed for the adaptive tier (js/render/quality.js).
  const w0 = performance.now();
  worldFrame(rawDt, dt);
  noteFrame(now, performance.now() - w0, asked);
}

function worldFrame(rawDt, dt) {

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
      // At the turtle/rabbit speed, as the live world runs. The frames were
      // sampled per SIM second, so at the slider's setting playback looks
      // just as the run did live.
      story.idx += dt * STORY_HZ;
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
    // tier is put straight back when the clip ends.
    // NOT ON THE FLAT TIERS. A zoomed close-up at Hi-res is the most glow per
    // pixel this sim ever draws, which is the last thing a machine already in
    // Simple or Low should be handed.
    const tier = _quality;
    if (!flatDraw()) _quality = 'hi-res';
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
function stopWorldLoop() {
  if (worldRAF !== null) { cancelAnimationFrame(worldRAF); worldRAF = null; }
}

function setRunning(on) {
  running = on;
  const btn = document.getElementById('goBtn');
  btn.innerHTML = on ? '&#10073;&#10073; PAUSE' : '&#9654; GO';
  btn.classList.toggle('running', on);
  if (on) lastFrame = 0;
  logAction(on ? 'Started' : 'Paused');
}

// ─── Init ─────────────────────────────────────────────────────────────────────
// Start-up, in order. Every other file only defines things (and wires its own
// event listeners); this one sets the sim going.

toolbarIconLoop(0);      // the animated toolbar icons

// Pick a quality tier from what this machine can actually draw. `runPerfTest()`
// in the console re-measures and shows the numbers; the dropdown overrides it.
runStartupChecks();      // both checks; see js/render/quality.js

setViewModeActive(document.querySelector('.awheel-item[data-view="shells"]'));

// The ADD buttons' pictures, painted once. They have to come after the quality
// tier is picked: the field buffer's resolution is read from it, and the
// heatmap resizes that shared buffer to whatever box it is handed, so this also
// has to happen before the world loop starts rather than between its frames.
for (const [id, , build] of SB_ADDABLE) {
  const cv = document.querySelector('#' + id + ' .sb-thumb');
  if (cv) sbThumb(cv, build());
}
sbSyncAddButtons();
// The sim opens on REACTIONS. It opened on One Bond for a long stretch, on the
// argument that a world of bonds is easier to read once you have pulled one
// apart by hand; the opposite argument won, which is that the thing this sim is
// is a reaction, and the tab that shows one should be the tab you land on.
// applyTab does the whole switch — rows, energy bar, world box — so there is
// one path into that state rather than a second copy of it here. The markup's
// `active` class on the ONE BOND button is corrected by that same call.
applyTab('reactions');
syncReplayBtn();
updateGraphBtn();
document.getElementById('energyBar').classList.add('visible');
spawnWorld();
// IT OPENS MOVING, at Low. The world used to open paused, which meant the first
// thing anyone saw was a still picture that had to be started before it was a
// sim at all. Low is slow enough that opening in motion is still the calm
// "before" the temperature buttons are there to break — nothing breaks at Low,
// measured, however long it is left — so this costs the cold open nothing and
// buys a page that is alive when it arrives.
setRunning(true);
startWorldLoop();        // the loop draws even while paused, so the world is visible at rest

// ── Bug report button ─────────────────────────────────────────────────────
function getBugState() {
  return {
    sim:        'reactions',
    running,
    composition: { ...composition },
    species:    world.bodies.map(b => formulaOf(b.els)),
    worldTime:  +world.time.toFixed(2),
    motionFraction: +(energyOfMotion() / energyAtSpawn).toFixed(4),
    // Which tier, and why: the first thing to know about a report from a
    // Chromebook.
    quality:    { tier: _quality, ceiling: _qualityCeiling,
                  glowMs: +benchScores.glowMs.toFixed(1), drawMs: +benchScores.drawMs.toFixed(1) },
    actionLog:  actionLog.slice(),
  };
}
document.getElementById('bugReportBtn').addEventListener('click', e => {
  e.preventDefault();
  const state = encodeURIComponent(JSON.stringify(getBugState()));
  const url   = `https://ghostoutfit.github.io/protons/dev/bug-report.html?sim=reactions&sourceUrl=${encodeURIComponent(location.href)}&state=${state}`;
  document.getElementById('bugModalFrame').src = url;
  document.getElementById('bugModal').style.display = 'flex';
});
function closeBugModal() {
  document.getElementById('bugModal').style.display = 'none';
  document.getElementById('bugModalFrame').src = 'about:blank';
}
document.getElementById('bugModal').addEventListener('click', e => {
  if (e.target === document.getElementById('bugModal')) closeBugModal();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && document.getElementById('bugModal').style.display === 'flex') closeBugModal();
});
