// The weak-machine safety net (js/render/quality.js). It was lost once, when
// the glow check was replaced in Nov 2026, and nothing noticed; these fail if
// it goes again.
const { test, expect } = require('./fixtures');

test('bonds Chromebook scores land in Simple and Low', async ({ sim }) => {
  const r = await sim.page.evaluate(() => ({
    mac: tierFor(3, GLOW_THRESHOLD_MS),
    cleanChromebook: tierFor(14.5, GLOW_THRESHOLD_MS),   // bonds cb58404
    loadedChromebook: tierFor(30, GLOW_THRESHOLD_MS),
    worse: worseTier('hi-res', 'simple'),
  }));
  expect(r).toEqual({ mac: 'hi-res', cleanChromebook: 'simple', loadedChromebook: 'low', worse: 'simple' });
});

test('every tier draws every tab without an error', async ({ sim }) => {
  for (const q of ['hi-res', 'detailed', 'simple', 'low']) {
    await sim.page.evaluate(q => setQualityByHand(q), q);
    for (const tab of ['reactions', 'bond', 'sandbox']) {
      await sim.tab(tab);
      await sim.tick(5);
    }
  }
  expect(sim.errors).toEqual([]);
});

test('late frames step the tier down to a flat one, and not above the ceiling', async ({ sim }) => {
  const r = await sim.page.evaluate(() => {
    setQualityByHand('hi-res');
    stopWorldLoop();                         // feed the controller by hand
    let t = 100000;
    // Frames asked for every 16.7 ms arriving every 50: a chip that cannot keep up.
    for (let i = 0; i < 40; i++) { t += 50; noteFrame(t, 1, 1000 / 60); }
    const down = _quality;
    // Then plenty of room, for long enough to climb back.
    for (let i = 0; i < 400; i++) { t += 1000 / TIER_FPS[_quality]; noteFrame(t, 0.1, 1000 / TIER_FPS[_quality]); }
    return { down, back: _quality, ceiling: _qualityCeiling };
  });
  expect(['simple', 'low']).toContain(r.down);
  expect(r.ceiling).toBe('hi-res');
  expect(r.back).toBe('hi-res');
});
