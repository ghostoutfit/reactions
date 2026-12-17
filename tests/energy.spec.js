// The energy bookkeeping. The bar audit is stored as a snapshot: any change to
// a fields, motion, bar or line number shows up as a diff to review.
const { test, expect } = require('./fixtures');

test('Reactions bar audit: numbers unchanged, energy conserved', async ({ sim }) => {
  const rows = await sim.page.evaluate(() => {
    __reseed();
    const table = console.table; console.table = () => {};
    // 90 s: the Reactions world runs full width now (its graphs lie over it),
    // and the seeded hydrazine run at HIGH needs longer than 60 s to finish.
    const r = runBarAudit(90);
    console.table = table;
    return r;
  });
  for (const row of rows) expect(row.drift, `${row.reaction} ${row.temp} ${row.moment}`).toBe(0);
  expect(rows.map(r => JSON.stringify(r)).join('\n') + '\n').toMatchSnapshot('bar-audit.txt');
});

test('Sandbox: every species stores positive energy in fields', async ({ sim }) => {
  await sim.tab('sandbox');
  const rows = await sim.page.evaluate(() => SB_ADDABLE.map(([, key]) => {
    sandbox.atoms = []; sandbox.bonds = [];
    sbSpawn(key); sbSnapAll();
    return { key, kJ: Math.round(sbTotalEnergy()) };
  }));
  for (const r of rows) expect(r.kJ, r.key).toBeGreaterThan(0);
  expect(rows).toEqual([
    { key: 'H2', kJ: 764 }, { key: 'O2', kJ: 705 }, { key: 'CH4', kJ: 1348 },
    { key: 'N2H4', kJ: 1873 },
  ].sort((a, b) => rows.findIndex(r => r.key === a.key) - rows.findIndex(r => r.key === b.key)));
});

test('One Bond: every bond at rest reads below the free-atom level', async ({ sim }) => {
  await sim.tab('bond');
  const rows = await sim.page.evaluate(() => [...document.querySelectorAll('#bondPick option')].map(o => {
    const s = document.getElementById('bondPick');
    s.value = o.value; s.dispatchEvent(new Event('change'));
    bondTab.sep = bondTab.r0; updateBondReadout();
    return { bond: o.value, kJ: parseInt(document.getElementById('bondEnergyVal').textContent), free: SEPARATED_TOTAL };
  }));
  for (const r of rows) {
    expect(r.free).toBe(1200);
    expect(r.kJ, r.bond).toBeGreaterThan(0);
    expect(r.kJ, r.bond).toBeLessThan(1200);
  }
});
