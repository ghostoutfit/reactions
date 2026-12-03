// Browser tests for the sim. Run `npm test`; after an intended visual or
// numeric change, review it and run `npm run test:update` to accept it.
const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: 'tests',
  outputDir: 'tests/output',
  timeout: 180_000,
  fullyParallel: true,
  reporter: [['list']],
  use: {
    channel: 'chrome',               // the installed Chrome; no browser download
    viewport: { width: 1400, height: 900 },
  },
  expect: {
    // Rendering is made fully deterministic (see tests/fixtures.js), so a
    // screenshot must match exactly.
    toHaveScreenshot: { maxDiffPixels: 0 },
  },
});
