// The `sim` fixture: index.html opened with randomness and time under the
// test's control, so a run simulates and renders identically every time.
//
//   Math.random   seeded; sim.reseed() restarts the sequence
//   the clock     performance.now / Date.now / requestAnimationFrame only move
//                 on sim.tick(n), one 60 Hz frame per step
//   CSS motion    transitions and animations off (they run on the real clock)
const path = require('path');
const base = require('@playwright/test');

const PAGE_URL = 'file://' + path.resolve(__dirname, '..', 'index.html');

function controlledPage() {
  const SEED = 12345;
  let s = SEED;
  window.__reseed = () => { s = SEED; };
  Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };

  let now = 1000;
  const queue = [];
  let nextId = 1;
  performance.now = () => now;
  Date.now = () => 1700000000000 + now;
  window.requestAnimationFrame = cb => { const id = nextId++; queue.push({ id, cb }); return id; };
  window.cancelAnimationFrame = id => {
    const k = queue.findIndex(q => q.id === id);
    if (k >= 0) queue.splice(k, 1);
  };
  window.__tick = (frames = 1) => {
    for (let f = 0; f < frames; f++) {
      now += 1000 / 60;
      for (const q of queue.splice(0)) q.cb(now);
    }
  };
}

const test = base.test.extend({
  sim: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(controlledPage);
    await page.goto(PAGE_URL);
    await page.addStyleTag({ content:
      '*, *::before, *::after { transition: none !important; animation: none !important; }' });
    // EVERY WEIGHT OF LEXEND, LOADED UP FRONT. `fonts.ready` only waits for
    // fonts already being fetched, and the canvases ask for weights (700 at
    // 7 px, say) the page has not used yet, so those arrived mid-test, from the
    // network, at a time that varied with load. Text then rendered one way or
    // the other, and a screenshot or a measured layout differed between runs.
    await page.evaluate(() => Promise.all(['300', '400', '500', '600', '700']
      .map(w => document.fonts.load(w + ' 16px Lexend'))));
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => { __reseed(); __tick(30); });

    const sim = {
      page,
      errors,
      tick: (n = 1) => page.evaluate(n => __tick(n), n),
      reseed: () => page.evaluate(() => __reseed()),
      // Click a tab ('bond', 'reactions' or 'sandbox'), then park the mouse so
      // no hover glow is left behind.
      async tab(key) {
        await page.click(`.tab-btn[data-tab="${key}"]`);
        await page.mouse.move(0, 0);
        await page.evaluate(() => __tick(10));
      },
      // Canvas coordinates to page coordinates, for real mouse drags.
      toClient: (x, y) => page.evaluate(([x, y]) => {
        const r = canvas.getBoundingClientRect();
        return [r.left + x * r.width / canvas.width, r.top + y * r.height / canvas.height];
      }, [x, y]),
      async drag(from, to, steps = 15) {
        await page.mouse.move(from[0], from[1]);
        await page.mouse.down();
        for (let k = 1; k <= steps; k++) {
          await page.mouse.move(from[0] + (to[0] - from[0]) * k / steps,
                                from[1] + (to[1] - from[1]) * k / steps);
          await page.evaluate(() => __tick(1));
        }
        await page.mouse.up();
        await page.evaluate(() => __tick(20));
      },
    };
    await use(sim);
    base.expect(errors, 'page errors').toEqual([]);
  },
});

module.exports = { test, expect: base.expect };
