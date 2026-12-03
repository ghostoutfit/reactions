// The toolbar's height on each tab. A change here moves the whole scene, so it
// is stored as a snapshot and must be accepted on purpose.
const { test, expect } = require('./fixtures');

test('toolbar height on each tab', async ({ sim }) => {
  const heights = {};
  for (const tab of ['reactions', 'bond', 'sandbox']) {
    await sim.tab(tab);
    heights[tab] = await sim.page.evaluate(() => document.getElementById('toolbar').offsetHeight);
  }
  expect(JSON.stringify(heights) + '\n').toMatchSnapshot('toolbar-heights.txt');
});
