// ─── Quality: what a weak machine is spared ──────────────────────────────────
//
// SIMS HAVE CRASHED CHROMEBOOKS. A school Chromebook's graphics chip is the
// thing that gives out, not its CPU, and the glow work this sim is built from
// (radial gradients, shadowBlur) is exactly what loads it. So this file errs
// one way: when in doubt, draw less.
//
// Three layers, the same as the bonds sim (f1cc254) arrived at:
//
//  1. TWO START-UP CHECKS, and the worse one sets the tier.
//     - THE GLOW CHECK: bonds' own test, unchanged, so its Chromebook numbers
//       carry over (a clean Chromebook scored 14.5 ms, a loaded one 30). It is
//       the graphics-chip test. Reactions used to have it (from fission) and it
//       was replaced on Nov 8 by the draw check alone, which mostly measures
//       the CPU. That left nothing watching the graphics chip.
//     - THE DRAW CHECK: what this sim actually draws per atom, at Hi-res.
//  2. TIERS THAT REALLY DIFFER. Simple draws flat: no gradients and no
//     shadowBlur anywhere, at 30 fps. Low is Simple with less again, and says
//     so on screen.
//  3. ADAPTIVE, WHILE RUNNING. Capacity drifts mid-lesson (heat, battery saver,
//     other tabs). The real frames are timed and the tier steps down when they
//     do not keep up. It steps up again only to the start-up result (the
//     ceiling), and only with plenty of room to spare.
//
// Console: runPerfTest() for both checks against their thresholds,
// perfReport() for the adaptive state, setAutoQuality(false) to hold a tier.

const TIERS = ['low', 'simple', 'detailed', 'hi-res'];      // worst to best
const TIER_FPS = { 'hi-res': 60, 'detailed': 60, 'simple': 30, 'low': 30 };
// Paused on the Reactions tab, only the electrons' wobble moves. On the weak
// tiers that is not worth a full frame rate (bonds: 5 fps, 2.5 on Low).
const TIER_PAUSED_FPS = { 'hi-res': 60, 'detailed': 60, 'simple': 10, 'low': 5 };

let _quality = 'hi-res';
let frameBudgetMs = 1000 / 60;      // minimum wall time between drawn frames

// What each tier draws. Read by the renderers at draw time.
//   hi-res    everything
//   detailed  gradients, but no shadowBlur on the nucleons; coarser field glow
//   simple    flat fills, no shadowBlur anywhere, coarser field glow, 30 fps
//   low       simple, plus: no + on protons, no nucleon jitter, coarsest glow
function flatDraw()    { return _quality === 'simple' || _quality === 'low'; }
function nucleonGlow() { return _quality === 'hi-res'; }
// A shadowBlur radius, or 0 where it should not be paid for: light mode has no
// glow by design, and the flat tiers none for cost.
function glowPx(n)     { return (flatDraw() || isLightMode()) ? 0 : n; }

function _applyQuality(level) {
  const wasLow = _quality === 'low';
  _quality = TIERS.includes(level) ? level : 'simple';
  frameBudgetMs = 1000 / TIER_FPS[_quality];
  const el = document.getElementById('qualitySelect');
  if (el) { el.value = _quality; el.classList.toggle('q-low', _quality === 'low'); }
  if (_quality === 'low' && !wasLow)
    showPerfMsg('Model features are limited. Close tabs or restart your browser for better performance.');
}

// The frame interval to hold to right now: the paused heartbeat when nothing
// but the wobble is moving, the tier's own rate otherwise.
function frameBudgetNow() {
  const still = reactionsOn() && !running && !story.playing && !replay.playing;
  return still ? 1000 / TIER_PAUSED_FPS[_quality] : frameBudgetMs;
}

// The notice, as bonds shows it: under the quality selector, for six seconds.
let _perfMsgTimer = null;
function showPerfMsg(text) {
  let el = document.getElementById('perfMsg');
  if (!el) { el = document.createElement('div'); el.id = 'perfMsg'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.textContent = text;
  const q = document.getElementById('qualitySelect');
  if (q) {
    const r = q.getBoundingClientRect();
    el.style.top = (r.bottom + 6) + 'px';
    el.style.right = Math.max(8, window.innerWidth - r.right) + 'px';
  }
  void el.offsetWidth;            // replay the transition even if already shown
  el.classList.add('show');
  clearTimeout(_perfMsgTimer);
  _perfMsgTimer = setTimeout(() => el.classList.remove('show'), 6000);
}

// ── 1a. The glow check ──────────────────────────────────────────────────────
// bonds' _runPerfBenchmark, line for line: 100 particles, each two radial
// gradients and one shadowBlur, on a 300 px canvas. getImageData() forces the
// graphics chip to finish, so the time is its time. Warm-up first, then two
// timed passes and the faster one, so a cold start does not count.
const GLOW_R = 10;              // bonds' PARTICLE_RADIUS; keep it, or the
                                // Chromebook calibration no longer applies
function _runGlowBenchmark() {
  const oc = document.createElement('canvas');
  oc.width = 300; oc.height = 300;
  const dc = oc.getContext('2d');
  const R = GLOW_R;
  function draw100() {
    for (let i = 0; i < 100; i++) {
      const x = 15 + (i % 10) * 27, y = 15 + Math.floor(i / 10) * 27;
      const g1 = dc.createRadialGradient(x, y, 0, x, y, R * 1.1);
      g1.addColorStop(0, '#ff1a65'); g1.addColorStop(0.82, '#ff1a65'); g1.addColorStop(1, 'rgba(0,0,0,0)');
      dc.fillStyle = g1; dc.beginPath(); dc.arc(x, y, R * 1.1, 0, Math.PI * 2); dc.fill();
      const g2 = dc.createRadialGradient(x, y, 0, x, y, R);
      g2.addColorStop(0, '#ff80b0'); g2.addColorStop(0.5, '#ff80b0'); g2.addColorStop(1, 'rgba(0,0,0,0)');
      dc.save(); dc.shadowColor = '#ff80b0'; dc.shadowBlur = 8; dc.globalAlpha = 0.82;
      dc.fillStyle = g2; dc.beginPath(); dc.arc(x, y, R, 0, Math.PI * 2); dc.fill();
      dc.restore(); dc.globalAlpha = 1;
    }
    dc.getImageData(0, 0, 1, 1);
  }
  for (let i = 0; i < 40; i++) {                 // warm-up: shaders, readback path
    const x = 15 + (i % 8) * 35, y = 15 + Math.floor(i / 8) * 35;
    const g = dc.createRadialGradient(x, y, 0, x, y, R);
    g.addColorStop(0, '#ff1a65'); g.addColorStop(1, 'rgba(0,0,0,0)');
    dc.fillStyle = g; dc.beginPath(); dc.arc(x, y, R, 0, Math.PI * 2); dc.fill();
  }
  dc.getImageData(0, 0, 1, 1);
  const t0 = performance.now(); draw100(); const r0 = performance.now() - t0;
  const t1 = performance.now(); draw100(); const r1 = performance.now() - t1;
  return Math.min(r0, r1);
}

// ── 1b. The draw check ──────────────────────────────────────────────────────
// What this sim draws, at Hi-res: a band per occupied shell, the inner
// electrons, the valence dots and a packed nucleus per atom, for 6 H2 + 6 O2.
// It used to warm up once and average three passes, and read 4-5 ms on a
// machine whose real frame draws in 1.2: the start-up overhead was in the
// number. Now two warm-up passes, then the faster of two timed ones.
const BENCH_WORLD = [['H', 'H'], ['O', 'O']];   // 6 of each

function _runDrawBenchmark() {
  const oc = document.createElement('canvas');
  oc.width = 640; oc.height = 420;
  const dc = oc.getContext('2d');
  const saved = _quality;
  _quality = 'hi-res';                 // always price the heaviest tier
  const bodies = Array.from({ length: 12 }, (_, i) => {
    const b = withElectrons(makeBody(BENCH_WORLD[i % 2], 0, 0, 0, 0, 0, 1));
    b.x = 60 + (i % 4) * 150; b.y = 70 + Math.floor(i / 4) * 130;
    b.angle = i * 0.7;
    return b;
  });
  const pass = () => {
    for (const b of bodies) for (const p of bodyAtoms(b)) drawAtomShells(dc, p);
    for (const b of bodies) for (const p of bodyAtoms(b)) drawInnerElectrons(dc, p);
    for (const b of bodies) drawElectronsAsDots(b, dc);
    for (const b of bodies) for (const p of bodyAtoms(b))
      drawNucleons(dc, p.x, p.y, p.el, 0, WORLD_NUCLEON_R);
    dc.getImageData(0, 0, 1, 1);
  };
  pass(); pass();
  const t0 = performance.now(); pass(); const r0 = performance.now() - t0;
  const t1 = performance.now(); pass(); const r1 = performance.now() - t1;
  _quality = saved;
  return Math.min(r0, r1);
}

// ── The thresholds ──────────────────────────────────────────────────────────
// GLOW, from bonds' Chromebook data (cb58404, 012fde9): a clean Chromebook at
// 14.5 ms must land in Simple, a loaded one at 30 in Low. This sim draws more
// glow per frame than bonds' test does (a combustion world is ~240 nucleons
// against its 100), so Hi-res is kept for machines well clear of that: this
// Mac reads 2.3-3.5 ms.
// DRAW, from the earlier calibration (1.7 ms Hi-res frame on a 2024 laptop),
// plus a Low cut.
const GLOW_THRESHOLD_MS = { 'hi-res': 5, 'detailed': 8, 'simple': 30 };
const DRAW_THRESHOLD_MS = { 'hi-res': 7.9, 'detailed': 18.3, 'simple': 40 };

function tierFor(ms, th) {
  if (ms < th['hi-res'])   return 'hi-res';
  if (ms < th['detailed']) return 'detailed';
  if (ms < th['simple'])   return 'simple';
  return 'low';
}
function worseTier(a, b) { return TIERS[Math.min(TIERS.indexOf(a), TIERS.indexOf(b))]; }

let benchScores = { glowMs: NaN, drawMs: NaN, glowTier: '', drawTier: '' };

function runStartupChecks() {
  const glowMs = _runGlowBenchmark();
  const drawMs = _runDrawBenchmark();
  const glowTier = tierFor(glowMs, GLOW_THRESHOLD_MS);
  const drawTier = tierFor(drawMs, DRAW_THRESHOLD_MS);
  benchScores = { glowMs, drawMs, glowTier, drawTier };
  const tier = worseTier(glowTier, drawTier);
  // A machine that lands in Simple or Low is not offered the heavy tiers at
  // all: a teacher picking Hi-res on a Chromebook is how a crash happens.
  // (electrons and bonds both remove Hi-res the same way.)
  if (flatTier(tier)) {
    for (const v of ['hi-res', 'detailed']) {
      const o = document.querySelector(`#qualitySelect option[value="${v}"]`);
      if (o) o.remove();
    }
  }
  _applyQuality(tier);
  _qualityCeiling = tier;
  console.log(`[perf] glow ${glowMs.toFixed(1)} ms -> ${glowTier}, draw ${drawMs.toFixed(1)} ms -> ${drawTier}` +
              ` => ${tier} @ ${TIER_FPS[tier]} fps (runPerfTest() for the table)`);
  return tier;
}
function flatTier(t) { return t === 'simple' || t === 'low'; }

// ── 3. Adaptive, while running ──────────────────────────────────────────────
// Ported from bonds. Two signals, from the frames actually drawn:
//   WORK      the JavaScript time a frame took (physics and drawing)
//   INTERVAL  the time between drawn frames, against the interval asked for.
//             Canvas calls return before the graphics chip has done them, so
//             a chip that cannot keep up shows here and not in WORK.
// Medians over a window, a cooldown between moves, and a lockout so it cannot
// flap: a tier entered on the way UP that fails within 12 s lowers the ceiling.
let _qualityCeiling = 'hi-res';
let _autoQuality = true;
const _workMs = [], _intervalRatio = [];
const ADAPT_WINDOW = 40, ADAPT_MIN_SAMPLES = 20, ADAPT_COOLDOWN_MS = 2500, OSC_WINDOW_MS = 12000;
const DOWN_WORK = 0.9;          // x the frame budget: over this, step down
const DOWN_INTERVAL = 1.5;      // x the asked-for interval: over this, step down
// SEVERE: frames at twice the budget, or arriving at a third of the rate asked
// for. One tier per cooldown took ~7 s to get from Hi-res to Low, which is a
// long time to keep a struggling chip at full load, so this goes straight to
// Simple (or below it, if already there).
const SEVERE_WORK = 2, SEVERE_INTERVAL = 2.5;
let _lastAdaptAt = 0, _tierEnteredVia = 'start', _tierEnteredAt = 0, _lastDrawnAt = 0;

function _median(a) { const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }

function resetQualitySamples() { _workMs.length = 0; _intervalRatio.length = 0; _lastDrawnAt = 0; }

// Called once per drawn frame by the main loop. `now` is the frame's rAF time,
// `work` the ms the frame took, `asked` the interval it was meant to hold to.
function noteFrame(now, work, asked) {
  if (_lastDrawnAt) {
    // A gap over a quarter second is a hiccup or a hidden tab, not a rate.
    _intervalRatio.push(Math.min(250, now - _lastDrawnAt) / asked);
    _workMs.push(work);
    if (_workMs.length > ADAPT_WINDOW) { _workMs.shift(); _intervalRatio.shift(); }
  }
  _lastDrawnAt = now;
  if (!_autoQuality || _workMs.length < ADAPT_MIN_SAMPLES || now - _lastAdaptAt < ADAPT_COOLDOWN_MS) return;

  const work_ = _median(_workMs), ratio = _median(_intervalRatio);
  const cur = TIERS.indexOf(_quality), ceil = TIERS.indexOf(_qualityCeiling);
  if ((work_ > frameBudgetMs * DOWN_WORK || ratio > DOWN_INTERVAL) && cur > 0) {
    const severe = work_ > frameBudgetMs * SEVERE_WORK || ratio > SEVERE_INTERVAL;
    const to = severe ? Math.min(cur - 1, TIERS.indexOf('simple')) : cur - 1;
    if (_tierEnteredVia === 'up' && now - _tierEnteredAt < OSC_WINDOW_MS) _qualityCeiling = TIERS[to];
    _setAutoQuality(TIERS[to], severe ? 'down (severe)' : 'down', now, work_, ratio);
  } else if (cur < ceil) {
    const upFactor = TIERS[cur + 1] === 'hi-res' ? 0.15 : 0.40;
    if (work_ < frameBudgetMs * upFactor && ratio < 1.15) _setAutoQuality(TIERS[cur + 1], 'up', now, work_, ratio);
  }
}

function _setAutoQuality(level, via, now, work, ratio) {
  _applyQuality(level);
  _tierEnteredVia = via; _tierEnteredAt = now; _lastAdaptAt = now;
  resetQualitySamples();
  console.log(`[perf] ${via} -> ${level} (frame work ${work.toFixed(1)} ms, interval x${ratio.toFixed(2)})`);
}

// The dropdown: the pick is the new ceiling. Adaptive may still step below it.
function setQualityByHand(level) {
  _applyQuality(level);
  _qualityCeiling = level;
  _tierEnteredVia = 'hand'; _lastAdaptAt = performance.now();
  resetQualitySamples();
}

// Nothing is drawn while the tab is hidden, and the gap must not be read as a
// slow frame when it comes back.
document.addEventListener('visibilitychange', () => {
  resetQualitySamples();
  if (document.hidden) stopWorldLoop(); else startWorldLoop();
});

window.setAutoQuality = function (on) { _autoQuality = !!on; resetQualitySamples(); return _autoQuality; };
window.perfReport = function () {
  const row = {
    tier: _quality, ceiling: _qualityCeiling, auto: _autoQuality, enteredVia: _tierEnteredVia,
    'frame work (median)': _workMs.length ? _median(_workMs).toFixed(1) + ' ms' : '-',
    'frame budget': frameBudgetMs.toFixed(1) + ' ms',
    'interval (median)': _intervalRatio.length ? 'x' + _median(_intervalRatio).toFixed(2) : '-',
    samples: _workMs.length,
  };
  console.table(row);
  return row;
};
