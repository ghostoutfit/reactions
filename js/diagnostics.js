// ─── Console diagnostics ──────────────────────────────────────────────────────
// Calibration lives on `window`, not in the UI: run it from the browser console
// on demand. Each one prints the measured values next to the constants they are
// compared against, so a discrepancy is obvious at a glance.
//   runPerfTest()      both start-up checks (glow, draw), vs their thresholds
//   perfReport()       the adaptive tier's state (js/render/quality.js)
//   speedHistogram()   the speed distribution per species, vs SPEED_SIGMA
//   energySplit()      motion vs rotation, and what the speed band cost
//   fieldTest()        the field heatmap's draw cost, per quality tier

// Console diagnostic: `runPerfTest()` re-runs both start-up checks and prints
// them next to their thresholds, without changing the current tier. This is
// the number to collect from a real Chromebook.
window.runPerfTest = function (samples = 5) {
  const glow = Array.from({ length: samples }, () => _runGlowBenchmark());
  const draw = Array.from({ length: samples }, () => _runDrawBenchmark());
  const med = a => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
  const g = med(glow), d = med(draw);
  const gt = tierFor(g, GLOW_THRESHOLD_MS), dt = tierFor(d, DRAW_THRESHOLD_MS);
  const th = t => `hi-res < ${t['hi-res']}, detailed < ${t.detailed}, simple < ${t.simple}, else low`;
  console.table([
    { check: 'glow (graphics chip)', ms: +g.toFixed(2), tier: gt, thresholds: th(GLOW_THRESHOLD_MS) },
    { check: 'draw (this sim, Hi-res)', ms: +d.toFixed(2), tier: dt, thresholds: th(DRAW_THRESHOLD_MS) },
    { check: 'would pick (the worse)', ms: '', tier: worseTier(gt, dt), thresholds: '' },
    { check: 'at start-up', ms: '', tier: worseTier(benchScores.glowTier, benchScores.drawTier),
      thresholds: `glow ${benchScores.glowMs.toFixed(1)} ms, draw ${benchScores.drawMs.toFixed(1)} ms` },
    { check: 'now (adaptive)', ms: '', tier: _quality, thresholds: 'ceiling ' + _qualityCeiling },
  ]);
  console.log('glow runs (ms):', glow.map(r => +r.toFixed(2)).join(', '),
              '| draw runs (ms):', draw.map(r => +r.toFixed(2)).join(', '));
  return { glowMs: +g.toFixed(2), drawMs: +d.toFixed(2), wouldPick: worseTier(gt, dt), current: _quality };
};

// Console diagnostic: how the world's energy is split between moving and
// spinning, and how often the band could not be enforced without a real
// energy change.
window.energySplit = function () {
  let trans = 0, rot = 0, outOfBand = 0;
  for (const b of world.bodies) {
    trans += 0.5 * b.mass * (b.vx * b.vx + b.vy * b.vy);
    rot   += 0.5 * b.inertia * b.spin * b.spin;
    const v = Math.hypot(b.vx, b.vy);
    const vt = bandTarget(b);
    if (v < vt * (1 - SPEED_SIGMA) - 0.5 ||
        v > vt * (1 + SPEED_SIGMA) + 0.5) outOfBand++;
  }
  const fields = energyInFields();
  const total = trans + rot;
  const all = total + fields;
  console.table([
    { part: 'translation',      energy: +trans.toFixed(0),  share: +(trans  / all * 100).toFixed(1) + '%' },
    { part: 'rotation',         energy: +rot.toFixed(0),    share: +(rot    / all * 100).toFixed(1) + '%' },
    { part: 'motion (sum)',     energy: +total.toFixed(0),  share: +(total  / all * 100).toFixed(1) + '%' },
    { part: 'fields (bonds)',   energy: +fields.toFixed(0), share: +(fields / all * 100).toFixed(1) + '%' },
    { part: 'total held',       energy: +all.toFixed(0),    share: '100%' },
    { part: 'decay -> motion',  energy: +fieldsReturned.toFixed(0),
      share: +(fieldsReturned / Math.max(1, energyAtSpawn) * 100).toFixed(1) + '% of spawn' },
    { part: 'spent breaking',   energy: +breakCostPaid.toFixed(0),
      share: +(breakCostPaid / Math.max(1, energyAtSpawn) * 100).toFixed(1) + '% of spawn' },
  ]);
  console.log('collision -> bond conversion: ' + Math.round(fieldConvert * 100) + '%' +
    '  |  the transfer is exact both ways (restitution sqrt(1 - conv) in, ' +
    'relaxation back out). The only sink left is dissociation.');
  console.log('band ' + (speedBandOn ? 'on' : 'off') +
    ' \u00b1' + Math.round(SPEED_SIGMA * 100) + '%  |  out of band now: ' + outOfBand + '/' + world.bodies.length +
    '  |  spin capped ' + spinCapHits + '\u00d7, floor topped up ' + floorTopUps + '\u00d7' +
    ' (+' + (energyCreated / Math.max(1, energyAtSpawn) * 100).toFixed(1) + '% of spawn energy created)' +
    '  |  vs energy at spawn: ' + (total / energyAtSpawn * 100).toFixed(1) + '%');
  return { trans: +trans.toFixed(0), rot: +rot.toFixed(0), outOfBand,
           overflow: spinCapHits, underflow: floorTopUps };
};

// How the speeds actually came out, per species. Run it after a spawn to see
// the intended bell; run it again after a minute to see what the collisions
// have made of it.
// What the bond-field heatmap costs to draw, at each tier, for the world as it
// stands right now. Printed against the frame budget it has to fit inside.
window.fieldTest = function (samples = 20) {
  const saved = _quality;
  const rows = [];
  for (const q of ['simple', 'detailed', 'hi-res']) {
    _quality = q;
    drawFieldHeatmap(ctx);                      // warm the buffers at this size
    const t0 = performance.now();
    for (let i = 0; i < samples; i++) drawFieldHeatmap(ctx);
    rows.push({ tier: q, grid: fieldW + 'x' + fieldH,
                ms: +((performance.now() - t0) / samples).toFixed(2),
                'of budget': ((performance.now() - t0) / samples / (1000 / TIER_FPS[q]) * 100).toFixed(1) + '%' });
  }
  _quality = saved;
  console.table(rows);
  console.log(world.bodies.length + ' molecules, ' + bondSegments().length +
    ' bond lobes (wrapped copies included)  |  frame budget ' +
    (1000 / TIER_FPS[saved]).toFixed(1) + ' ms at ' + saved);
  return rows;
};

window.speedHistogram = function (bins = 9) {
  const byType = new Map();
  for (const b of world.bodies) {
    const f = formulaOf(b.els);
    if (!byType.has(f)) byType.set(f, []);
    byType.get(f).push(Math.hypot(b.vx, b.vy));
  }
  const rows = [];
  for (const [f, v] of byType) {
    const n = v.length;
    const mean = v.reduce((a, x) => a + x, 0) / n;
    const sd = Math.sqrt(v.reduce((a, x) => a + (x - mean) ** 2, 0) / n);
    const lo = Math.min(...v), hi = Math.max(...v);
    rows.push({
      species: f, n,
      mean: +mean.toFixed(1), sd: +sd.toFixed(1),
      'sd/mean': +(sd / mean).toFixed(3),
      min: +lo.toFixed(1), max: +hi.toFixed(1),
      'spread in sd': +((hi - lo) / (sd || 1)).toFixed(2),
    });
  }
  console.table(rows);
  console.log('target sd/mean at spawn: ' + SPEED_SIGMA +
              '  (bounds are ±1σ, so a fresh spawn spans ~2σ)');
  // Crude bell check across everything
  const all = [...byType.values()].flat();
  if (all.length) {
    const lo = Math.min(...all), hi = Math.max(...all), w = (hi - lo) / bins || 1;
    const h = new Array(bins).fill(0);
    for (const x of all) h[Math.min(bins - 1, Math.floor((x - lo) / w))]++;
    h.forEach((c, i) => console.log(
      (lo + i * w).toFixed(0).padStart(5) + ' |' + '█'.repeat(c)));
  }
  return rows;
};

// THE BARS AGAINST THE GRAPH, at the three moments that carry the story:
// BEFORE (spawn), MID (the top of the hump — the most fields the run reaches)
// and AFTER (products made, or the end of the run). Headless, like
// runBreakTests: stepWorld is driven directly, then the world is respawned as
// it was.
//
// What to read: `fields` must be the bond energy (it is `fieldsKJ()` — there
// is nothing else it could be), `total` must not move within a run (drift 0),
// `motion` must never pin at zero, and the bar shares (`bar F`, `bar M`, of the
// bars' shared scale) should tell the same story as the line shares (`line F`,
// `line M`, of the graph's band) — which is taller, and which way each moved.
window.runBarAudit = function (seconds = 120) {
  const save = { r: reaction, L: tempLevel, T: tempTarget, C: tempCurrent, run: running };
  setRunning(false);
  const lineShares = p => {
    const top = graphAxisTopKJ();
    const held = belowStartTemp() ? heldMotionKJ() - motionDrawnKJ(0) : 0;
    const fAt = q => fieldsDrawnKJ(q) / top + fieldsDrawOffset(q);
    const pts = fn => [-1, 0, 0.5, 1, 2].map(x => ({ x, y: fn(Math.max(0, Math.min(1, x))) }));
    return { f: splineYAt(pts(fAt), p), m: motionLineShare(p) };
  };
  const rows = [];
  for (const r of Object.keys(REACTIONS)) {
    const temps = [...new Set([REACTIONS[r].startsAt || 'high', 'high'])];
    for (const T of temps) {
      setReaction(r, false);
      tempLevel = T; tempTarget = tempCurrent = TEMP_LEVELS[T];
      spawnWorld();
      setTemperature(T);
      const snap = (moment, p) => {
        const f = fieldsKJ(), m = barMotionKJ(), l = lineShares(p);
        return { reaction: r, temp: T, moment, p: +p.toFixed(2),
                 fields: Math.round(f), motion: Math.round(m), total: Math.round(f + m),
                 'bar F': +(f / barAxisTopKJ).toFixed(2), 'bar M': +(m / barAxisTopKJ).toFixed(2),
                 'line F': +l.f.toFixed(2), 'line M': +l.m.toFixed(2) };
      };
      const before = snap('before', 0);
      let mid = null, after = null, peakF = -Infinity;
      for (let i = 0; i < seconds * 60 && !after; i++) {
        stepWorld(1 / 60);
        const p = reactionProgress(), f = fieldsKJ();
        if (p <= 0.5 + 1e-6 && f > peakF) { peakF = f; mid = snap('mid', p); }
        if (p >= 0.99) after = snap('after', p);
      }
      if (!after) after = snap('end (' + seconds + ' s)', reactionProgress());
      for (const row of [before, mid || before, after]) {
        row.drift = row.total - before.total;
        rows.push(row);
      }
    }
  }
  setReaction(save.r, false);
  tempLevel = save.L; tempTarget = save.T; tempCurrent = save.C;
  spawnWorld(); setTemperature(save.L); setRunning(save.run);
  console.table(rows);
  return rows;
};

// How hard do collisions hit, who lands them, and what does that do to the
// world? Runs headless — stepWorld is driven directly, so this does not wait on
// real time or on the GO button — then puts the world back as it found it.
//
// Table 1 is the dose distribution with breaking OFF, split by WHO was hit and
// by what, which is the table that matters: the old single-hit measure looked
// fine in aggregate while being impossible for a light atom to satisfy, and
// only a by-partner split showed it. Table 2 is the vibration actually held,
// which is what the threshold is chosen against — `breakEnergy` wants to sit
// above Low's plateau and inside High's. Table 3 is what that does.
window.runBreakTests = function (seconds = 180) {
  const save = { on: breakBonds, t: tempCurrent, tt: tempTarget,
                 n: breakCount, pk: vibPeak };
  // Set the temperature FIRST, then spawn: speciesSpeed already multiplies by
  // tempCurrent, so spawning and then scaling applies it twice — and leaves the
  // next run spawning from whatever temperature the last one finished at.
  const freshAt = temp => { tempTarget = tempCurrent = temp; spawnWorld(); };
  const stat = a => ({ n: a.length,
    mean: +(a.reduce((s, v) => s + v, 0) / (a.length || 1)).toFixed(2),
    max: +Math.max(0, ...a).toFixed(2) });

  // 1 + 2: doses by partner, and the vibration they add up to, breaking off
  const doses = [];
  const realQ = window.queueIfBroken, realCP = window.collidePair;
  let pA = null, pB = null;
  window.collidePair = function (A, B) { pA = A; pB = B; return realCP.call(this, A, B); };
  window.queueIfBroken = function (b, muEff, vn) {
    if (b.els.length >= 2) {
      const other = b === pA ? pB : pA;
      doses.push({ me: formulaOf(b.els), by: other ? formulaOf(other.els) : '?',
                   d: 0.5 * muEff * vn * vn / doseUnit() });
    }
    return realQ.call(this, b, muEff, vn);
  };
  breakBonds = false;
  const byPartner = [], held = [];
  for (const temp of [1, TEMP_HIGH]) {
    freshAt(temp); doses.length = 0;
    const peak = new Map();
    for (let i = 0; i < seconds * 60; i++) {
      stepWorld(1 / 60);
      for (const b of world.bodies) {
        if (b.els.length < 2) continue;
        const f = formulaOf(b.els);
        peak.set(f, Math.max(peak.get(f) || 0, b.vib));
      }
    }
    const groups = new Map();
    for (const r of doses) {
      const k = r.me + ' hit by ' + r.by;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r.d);
    }
    for (const [k, v] of groups) byPartner.push({ temp: temp + '\u00d7', pair: k, ...stat(v) });
    for (const [f, v] of peak) {
      const els = (Object.values(SPECIES).find(sp => formulaOf(sp.els) === f) || {}).els;
      const cap = els ? breakThreshold({ els, bonds: [[0, 1]],
                                         atoms: els.map(e => ({ el: e })) }) : NaN;
      held.push({ temp: temp + '\u00d7', species: f, 'peak vib': +v.toFixed(1),
                  capacity: +cap.toFixed(1), 'frac': +(v / cap).toFixed(2) });
    }
  }
  window.queueIfBroken = realQ; window.collidePair = realCP;

  // 3: what the threshold does
  breakBonds = true;
  const runs = [1, TEMP_HIGH].map(temp => {
    freshAt(temp);
    const started = world.bodies.length;
    const at = []; let seen = 0;
    for (let i = 0; i < seconds * 60; i++) {
      stepWorld(1 / 60);
      while (seen < breakCount) { at.push(+(i / 60).toFixed(1)); seen++; }
    }
    return { temp: temp + '\u00d7', 'of': started, broke: breakCount,
             'still whole': world.bodies.filter(b => b.els.length > 1).length,
             'broke at (s)': at.join(' ') || '\u2014' };
  });

  console.log('dose per hit over ' + seconds + 's, breaking off (1 dose = an H2\'s '
            + 'kinetic energy at temp 1)');
  console.table(byPartner);
  console.log('vibration actually held, against each bond\'s capacity '
            + '(breakEnergy ' + breakEnergy + ', hold ' + VIB_TAU + 's)');
  console.table(held);
  console.log('what that does, over ' + seconds + 's');
  console.table(runs);

  breakBonds = save.on; tempCurrent = save.t; tempTarget = save.tt;
  spawnWorld();
  breakCount = save.n; vibPeak = save.pk;
  return { byPartner, held, runs };
};
