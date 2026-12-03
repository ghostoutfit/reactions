// ─── Init ─────────────────────────────────────────────────────────────────────
// Start-up, in order. Every other file only defines things (and wires its own
// event listeners); this one sets the sim going.

toolbarIconLoop(0);      // the animated toolbar icons

// Pick a quality tier from what this machine can actually draw. `runPerfTest()`
// in the console re-measures and shows the numbers; the dropdown overrides it.
(function _startupBenchmark() {
  const ms = _runPerfBenchmark();
  const tier = pickTier(ms);
  _applyQuality(tier);
  console.log(`[perf] worst-case frame ${ms.toFixed(2)} ms -> ${tier} @ ${TIER_FPS[tier]} fps` +
              ' (call runPerfTest() for the full table)');
})();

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
