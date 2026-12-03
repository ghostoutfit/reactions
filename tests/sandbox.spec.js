// Sandbox interactions, done with real mouse drags.
const { test, expect } = require('./fixtures');

async function state(page) {
  return page.evaluate(() => ({
    atoms: sandbox.atoms.map((a, i) => [i, a.el, a.x, a.y]),
    bonds: sandbox.bonds.map(b => [b.i, b.k, b.order]),
    mols: sbMolecules().map(m => m.idx.map(i => sandbox.atoms[i].el).sort().join('')).sort(),
  }));
}

// Drop an H just outside a nitrogen, on the side away from what it already holds.
async function dropOnOpenSide(sim, hIndex) {
  const s = await state(sim.page);
  const hCount = n => s.bonds.filter(b => (b[0] === n || b[1] === n) &&
    s.atoms[b[0] === n ? b[1] : b[0]][1] === 'H').length;
  const N = s.atoms.filter(a => a[1] === 'N').sort((a, b) => hCount(a[0]) - hCount(b[0]))[0];
  let vx = 0, vy = 0;
  for (const b of s.bonds) {
    const o = b[0] === N[0] ? b[1] : b[1] === N[0] ? b[0] : -1;
    if (o < 0) continue;
    const dx = s.atoms[o][2] - N[2], dy = s.atoms[o][3] - N[3], l = Math.hypot(dx, dy);
    vx -= dx / l; vy -= dy / l;
  }
  const L = Math.hypot(vx, vy) || 1, h = s.atoms[hIndex];
  await sim.drag(await sim.toClient(h[2], h[3]),
                 await sim.toClient(N[2] + vx / L * 42, N[3] + vy / L * 42));
}

test('N2H4 goes back together after its hydrogens are pulled off', async ({ sim }) => {
  const { page } = sim;
  await sim.tab('sandbox');
  await page.click('#sbAddN2H4');
  await sim.tick(5);
  const H = (await state(page)).atoms.filter(a => a[1] === 'H').map(a => a[0]);
  for (let k = 0; k < H.length; k++) {
    const h = (await state(page)).atoms[H[k]];
    await sim.drag(await sim.toClient(h[2], h[3]), await sim.toClient(150 + k * 90, 750));
  }
  expect((await state(page)).mols).not.toContain('HHHHNN');
  for (const k of H) await dropOnOpenSide(sim, k);
  expect((await state(page)).mols).toEqual(['HHHHNN']);
});

test('a molecule can be dragged out of its button, or dropped back to cancel', async ({ sim }) => {
  const { page } = sim;
  await sim.tab('sandbox');
  const box = async id => { const r = await page.locator('#' + id).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  await sim.drag(await box('sbAddN2H4'), await sim.toClient(300, 600), 20);
  let s = await state(page);
  expect(s.mols).toEqual(['HHHHNN']);
  await sim.drag(await box('sbAddH2'), [700, 120], 20);          // let go over the toolbar
  expect((await state(page)).atoms.length).toBe(6);
  await page.click('#sbAddO2');                                  // a plain click still adds one
  expect((await state(page)).mols).toEqual(['HHHHNN', 'OO']);
});
