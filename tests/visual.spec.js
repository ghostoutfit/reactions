// Screenshots of each tab in the states that matter. They must match the
// stored images exactly; see playwright.config.js.
const { test, expect } = require('./fixtures');

test.describe('Reactions', () => {
  for (const r of ['hydrogen', 'methane', 'hydrazine']) {
    test(`${r}: graph and bars, before / during / after`, async ({ sim }) => {
      const { page } = sim;
      await sim.tab('reactions');
      await page.evaluate(r => { setReaction(r); }, r);
      if (!(await page.evaluate(() => graphShown))) await page.click('#energyGraphToggle');
      if (!(await page.evaluate(() => barsShown))) await page.click('#barGraphToggle');
      await page.mouse.move(0, 0);
      await sim.reseed(); await sim.tick(30);
      await expect(page).toHaveScreenshot(`${r}-low.png`);

      await page.evaluate(() => { setTemperature('high'); });
      await sim.reseed(); await sim.tick(240);
      await expect(page).toHaveScreenshot(`${r}-high-4s.png`);
      await sim.tick(600);
      await expect(page).toHaveScreenshot(`${r}-high-14s.png`);
    });
  }

  test('reaction menu and dev panel', async ({ sim }) => {
    const { page } = sim;
    await sim.tab('reactions');
    await page.click('#newBtn').catch(() => {});
    await sim.tick(5);
    await expect(page).toHaveScreenshot('reaction-menu.png');
    await page.keyboard.press('Escape');
    await page.mouse.click(700, 600);
    await page.keyboard.type('dev');
    await sim.tick(5);
    await expect(page).toHaveScreenshot('dev-panel.png');
  });

  test('following an atom', async ({ sim }) => {
    const { page } = sim;
    await sim.tab('reactions');
    await page.evaluate(() => {
      setReaction('hydrazine');
      if (!graphShown) document.getElementById('energyGraphToggle').click();
      if (!barsShown) document.getElementById('barGraphToggle').click();
      followOn = true; followUid = world.bodies[0].atoms[0].uid;
    });
    await page.mouse.move(0, 0);
    await sim.reseed(); await sim.tick(30);
    await expect(page).toHaveScreenshot('follow-atom.png');
  });
});

test.describe('One Bond', () => {
  for (const [type, stretch] of [['H-H', 1], ['H-H', 1.46], ['H-H', 4], ['H-H', 0.6],
                                 ['O=O', 1], ['O=O', 4], ['C=O', 0.6]]) {
    test(`${type} at ${stretch}x`, async ({ sim }) => {
      const { page } = sim;
      await sim.tab('bond');
      await page.selectOption('#bondPick', type);
      await page.evaluate(m => { bondTab.sep = bondTab.r0 * m; updateBondReadout(); }, stretch);
      await page.mouse.move(0, 0);
      await sim.reseed(); await sim.tick(120);
      await expect(page).toHaveScreenshot(`bond-${type.replace(/\W/g, '_')}-${stretch}.png`);
    });
  }
});

test.describe('Sandbox', () => {
  test('a mixed scene, energy glow off and on', async ({ sim }) => {
    const { page } = sim;
    await sim.tab('sandbox');
    for (const id of ['sbAddH2', 'sbAddO2', 'sbAddCH4', 'sbAddN2H4']) {
      await page.click('#' + id);
    }
    await page.mouse.move(0, 0);
    await sim.reseed(); await sim.tick(60);
    await expect(page).toHaveScreenshot('sandbox-scene.png');
    await page.click('#sbFreeFields');
    await page.mouse.move(0, 0);
    await sim.tick(10);
    await expect(page).toHaveScreenshot('sandbox-scene-glow.png');
  });
});
