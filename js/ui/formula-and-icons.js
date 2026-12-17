// ─── Formula readout ──────────────────────────────────────────────────────────
const SUBS = '\u2080\u2081\u2082\u2083\u2084\u2085\u2086\u2087\u2088\u2089';
const sub = (n) => String(n).split('').map(d => SUBS[+d]).join('');

// ['H','H'] -> 'H₂';  ['H','O','H'] -> 'H₂O'.  Carbon first, then hydrogen, then
// the rest alphabetically — the usual Hill ordering for a formula.
function formulaOf(els) {
  const count = {};
  for (const e of els) count[e] = (count[e] || 0) + 1;
  // The hydroxyl radical is written OH by everyone, though strict Hill ordering
  // would make it HO. Water stays H2O, which Hill gets right.
  if (els.length === 2 && count.H === 1 && count.O === 1) return 'OH';
  // THE HYDRIDES ARE WRITTEN THE OTHER WAY ROUND, and ammonia is the one here:
  // strict Hill gives H₃N, and nobody writes that. The same goes for the
  // fragments a decomposing ammonia leaves on the way down — NH₂ and NH — so
  // the rule is "nitrogen leads any molecule that is only nitrogen and
  // hydrogen", which carries all three without naming any of them. Carbon
  // already leads by Hill, so methane needs nothing.
  if (count.N && Object.keys(count).every(e => e === 'N' || e === 'H')) {
    return 'N' + (count.N > 1 ? sub(count.N) : '') +
           (count.H ? 'H' + (count.H > 1 ? sub(count.H) : '') : '');
  }
  const rank = (e) => e === 'C' ? 0 : e === 'H' ? 1 : 2;
  return Object.keys(count)
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
    .map(e => e + (count[e] > 1 ? sub(count[e]) : ''))
    .join('');
}

// Shows what is in the world, counted against the reaction's own equation: the
// reactants stacked in the left column and the products in the right, a "xN"
// count beside each formula. Every species of the equation always has its chip,
// so the products read x0 before anything has formed. Free single atoms are
// counted between the two sides, one chip per element in the reaction (H and O
// for water); other intermediates (OH, CO, ...) are not counted. The chips are
// rebuilt only when the reaction changes; a count changing just rewrites its
// text.
let speciesCounterReaction = null;
function updateSpeciesCounters() {
  const rowR = document.getElementById('reactantCounters');
  const rowP = document.getElementById('productCounters');
  const rowA = document.getElementById('atomCounters');
  if (!rowR || !rowP || !rowA) return;

  // In the order the equation writes them: each side sorted by where its
  // formula first appears on that side of the label's arrow.
  const [lhs, rhs] = currentReaction().label.split('\u2192');
  const inOrder = (list, side) => list.slice().sort((a, b) =>
    side.indexOf(formulaOf(a)) - side.indexOf(formulaOf(b)));
  const sides = [[rowR, inOrder(reactantSpeciesList(), lhs), 'var(--accent1)'],
                 [rowP, inOrder(productSpeciesList(),  rhs), 'var(--text-bright)']];
  if (speciesCounterReaction !== reaction) {
    speciesCounterReaction = reaction;
    for (const [row, list, colour] of sides) {
      row.innerHTML = '';
      for (const els of list) {
        const chip = document.createElement('div');
        chip.style.cssText = 'background:rgba(255,255,255,0.05);' +
          'border-radius:6px;padding:2px 4px;text-align:center;line-height:1.2;white-space:nowrap;';
        chip.innerHTML =
          '<span class="sp-count" style="font-size:16px;font-weight:700;color:var(--text-dim);"></span>' +
          '<span style="font-size:16px;font-weight:700;color:' + colour + '">' + formulaOf(els) + '</span>';
        chip.dataset.key = speciesKey(els);
        row.appendChild(chip);
      }
    }
    // The elements in formula order (C, H, then the rest). The chips share
    // the height the side columns set; three of them (combustion's C, H, O)
    // are a size smaller and closer together to fit it.
    const rank = (e) => e === 'C' ? 0 : e === 'H' ? 1 : 2;
    const els = [...new Set(reactantSpeciesList().flat())]
      .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
    const small = els.length > 2;
    rowA.style.gap = small ? '1px' : '4px';
    rowA.innerHTML = '';
    for (const el of els) {
      const chip = document.createElement('div');
      chip.style.cssText = 'background:rgba(255,255,255,0.05);border-radius:6px;' +
        'flex:1 1 0;min-height:0;display:flex;align-items:center;justify-content:center;' +
        'padding:0 4px;line-height:1;white-space:nowrap;';
      const fs = small ? '13px' : '16px';
      chip.innerHTML =
        '<span class="sp-count" style="font-size:' + fs + ';font-weight:700;color:var(--text-dim);"></span>' +
        '<span style="font-size:' + fs + ';font-weight:700;color:var(--text-dim);">' + el + '</span>';
      chip.dataset.el = el;
      rowA.appendChild(chip);
    }
  }

  const tally = new Map(), free = new Map();
  for (const b of world.bodies) {
    const k = speciesKey(b.els);
    tally.set(k, (tally.get(k) || 0) + 1);
    if (b.els.length === 1) free.set(b.els[0], (free.get(b.els[0]) || 0) + 1);
  }
  for (const chip of rowA.children) {
    chip.querySelector('.sp-count').textContent = '\u00d7' + (free.get(chip.dataset.el) || 0) + '\u00a0';
  }
  for (const [row] of sides) {
    for (const chip of row.children) {
      chip.querySelector('.sp-count').textContent = '\u00d7' + (tally.get(chip.dataset.key) || 0) + '\u00a0';
    }
  }
}


// ─── Molecule icons (NEW button, speed dial, Atoms mode button) ─────────────
// Same hollow-shell look as drawAtom, at icon scale and independent of the
// quality setting (these canvases are tiny and redraw at ~15 fps).
function drawAtomIcon(c, px, py, el, R) {
  const e = ELEMENTS[el];
  const r = R * e.rScale;
  // A plain ring with a faint wash — the scene's travelling arrow is unreadable
  // at icon size, so the icons just carry the element's colour and relative size.
  // An element with a body is opaque — that is the whole of what makes carbon
  // read as black — so the wash is solid for it and a tenth for everyone else.
  c.fillStyle = rgba(elemRgb(el), e.body ? 1 : 0.10);
  c.beginPath(); c.arc(px, py, r, 0, Math.PI * 2); c.fill();
  // The ring is drawn in the element's INK, which for carbon is not its colour:
  // a black ring on a black disc is not a ring.
  c.strokeStyle = rgba(elemInk(el), 0.95);
  c.lineWidth   = Math.max(1, r * 0.14);
  c.beginPath(); c.arc(px, py, r * 0.95, 0, Math.PI * 2); c.stroke();
}

// Atom offsets in units of one H radius, re-centred, plus the half-extents
// needed to fit the molecule to a canvas.
//
// Read from `moleculeGeometry`, the same layout the world is built from, so a
// molecule that is not a row draws as the shape it actually is. Dividing by
// ATOM_RADIUS is what puts it in H-radius units; for a diatomic that comes back
// to the same two numbers this used to compute from the bond length directly.
function moleculeIconLayout(els) {
  const geo = moleculeGeometry(els);
  const xs = geo.map(g => g.lx / ATOM_RADIUS), ys = geo.map(g => g.ly / ATOM_RADIUS);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const rel = geo.map((g, k) => ({ x: xs[k] - cx, y: ys[k] - cy }));
  return {
    rel,
    halfW: Math.max(...els.map((e, k) => Math.abs(rel[k].x) + ELEMENTS[e].rScale)),
    halfH: Math.max(...els.map((e, k) => Math.abs(rel[k].y) + ELEMENTS[e].rScale)),
  };
}

// Draws `els` as a molecule centred in `canvas`, scaled to fit. `jitter` is an
// optional shared {x, y} wobble so the icon looks alive.
function drawMoleculeIcon(canvas, els, jitter = null, pad = 3) {
  if (!canvas) return;
  const c = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  c.clearRect(0, 0, w, h);
  const { rel, halfW, halfH } = moleculeIconLayout(els);
  const R  = Math.min((w / 2 - pad) / halfW, (h / 2 - pad) / halfH);
  const cx = w / 2 + (jitter ? jitter.x : 0);
  const cy = h / 2 + (jitter ? jitter.y : 0);
  // Layer order here too, so carbon lands on top of the oxygens around it
  // rather than under them — the same reason the scene sorts.
  byLayer(els.map((el, k) => ({ el, k })))
    .forEach(p => drawAtomIcon(c, cx + rel[p.k].x * R, cy + rel[p.k].y * R, p.el, R));
}


// One loop for every live toolbar icon, at ~15 fps. Each gets its own wobble so
// they do not all drift in lockstep. (The speed dial used to run a second rAF
// loop of its own at the full frame rate, for an icon 46 px across.)
const ICON_CANVASES = [
  // The reaction button's molecules are no longer in here: they are the real
  // renderer now, with electrons that move — see LIVE_SPECIES_CANVASES.
  // Both view buttons carry the same icon. They are two pictures of the same
  // thing, so the button should say which VIEW you get, not pretend the
  // molecule differs between them. Each keeps its own jitter so they do not
  // wobble in lockstep.
  { id: 'shellsModeIcon',      pad: 1, wobble: 0.4, jitter: { x: 0, y: 0 } },
  { id: 'spaceModeIcon',       pad: 1, wobble: 0.4, jitter: { x: 0, y: 0 } },
];

// ── THE REACTION BUTTON'S PICTURES ──────────────────────────────────────────
// Not the flat rings `drawMoleculeIcon` makes. These are the scene's own
// renderer — nucleus, shells, inner electrons, valence electrons in their
// Lewis seats, and the bond's field lobe — at thumbnail size, with the
// electrons MOVING, because the molecule on the button should be the same
// object as the molecule in the world rather than a diagram of it.
//
// THE LOBES ARE DRAWN ONCE AND KEPT. Nothing about them changes: a reactant on
// a button is always at rest, so its field is always the floor of the ramp.
// Only the electrons move. Re-running `drawFieldHeatmap` every frame would
// also mean resizing the shared field buffer twice a frame — the world's is
// ~993x435 of Float32 and the thumbnails' is tiny — which is megabytes of
// churn a frame for a picture that does not change.
const _speciesPicCache = new Map();

function speciesPic(key, w, h) {
  const ck = key + ':' + w + 'x' + h;
  let pic = _speciesPicCache.get(ck);
  if (pic) return pic;

  const shape = moleculeGeometry(SPECIES[key].els);
  // The molecule's extent, halos included, then the scale that fits it.
  let L = 0, R = 0, T = 0, B = 0;
  for (const a of shape) {
    const r = valenceRadius(a.el);
    L = Math.max(L, r - a.lx); R = Math.max(R, r + a.lx);
    T = Math.max(T, r - a.ly); B = Math.max(B, r + a.ly);
  }
  const k = Math.min(w / Math.max(1, L + R), h / Math.max(1, T + B)) * 0.94;
  // Atoms stay in BOX coordinates and the transform only scales about the
  // centre — the field buffer is indexed in the box's own pixels and clamps at
  // 0, so an atom at a negative coordinate would lose its lobe.
  const cx = w / 2 / k + (L - R) / 2, cy = h / 2 / k + (T - B) / 2;
  const A = shape.map(a => ({ el: a.el, x: cx + a.lx, y: cy + a.ly }));

  // The scene's own bonding rules, run on this shape in isolation, so the
  // picture shows the bonds and the ORDERS the reaction will actually spawn.
  const saved = sandbox.atoms;
  sandbox.atoms = A;
  sbRebuildBonds();
  const bonds = sandbox.bonds;
  sandbox.atoms = saved;
  sbRebuildBonds();

  const lobes = document.createElement('canvas');
  lobes.width = Math.ceil(w / k); lobes.height = Math.ceil(h / k);
  if (bonds.length) {
    drawFieldHeatmap(lobes.getContext('2d'), bonds.map(b => ({
      x1: A[b.i].x, y1: A[b.i].y, x2: A[b.k].x, y2: A[b.k].y,
      mag: bondShownMag(b.D) * BOND_FIELD_FLOOR * b.contact
           * BOND_FIELD_GAIN * BOND_FIELD_BOOST,
      squeeze: BOND_FIELD_SQUEEZE, load: 0,
    })), lobes.width, lobes.height,
      { width: BOND_FIELD_WIDTH, gain: BOND_FIELD_GAIN, colormap: BOND_COLORMAP });
  }

  pic = { A, bonds, k, lobes };
  _speciesPicCache.set(ck, pic);
  return pic;
}

// One frame of one species. The electrons read the world's own `shellWobble`
// and `shellPhase`, so the buttons breathe in time with the scene.
function drawSpeciesLive(cv, key) {
  if (!cv) return;
  const w = cv.width, h = cv.height;
  const c = cv.getContext('2d');
  const pic = speciesPic(key, w, h);
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, w, h);
  c.setTransform(pic.k, 0, 0, pic.k, 0, 0);
  c.drawImage(pic.lobes, 0, 0);
  const P = byLayer(pic.A);
  for (const p of P) {
    drawAtomBody(c, p.x, p.y, p.el, valenceRadius(p.el));
    drawShellBands(c, p.x, p.y, p.el, valenceRadius(p.el),
                   elemShellInk(p.el), worldNucleusR(p.el));
  }
  for (const p of P) drawInnerElectrons(c, p);
  for (const p of P) drawNucleons(c, p.x, p.y, p.el, shellWobble, WORLD_NUCLEON_R);
  sbDrawValenceElectrons(c, pic.A, pic.bonds);
  c.setTransform(1, 0, 0, 1, 0, 0);
}

// Every live species canvas on the toolbar, rebuilt whenever the button or the
// menu is. Each carries the species it draws, so the loop needs to know nothing
// about which is which.
const LIVE_SPECIES_CANVASES = [];

let _iconLast = -67;
function toolbarIconLoop(now) {
  if (now - _iconLast >= 67) {   // ~15 fps
    _iconLast = now;
    for (const ic of ICON_CANVASES) {
      ic.jitter.x = (ic.jitter.x + (Math.random() - 0.5) * ic.wobble) * 0.78;
      ic.jitter.y = (ic.jitter.y + (Math.random() - 0.5) * ic.wobble) * 0.78;
      drawMoleculeIcon(document.getElementById(ic.id), SPECIES.H2.els, ic.jitter, ic.pad);
    }
    for (const lc of LIVE_SPECIES_CANVASES) {
      if (lc.cv.isConnected && lc.cv.offsetParent !== null) drawSpeciesLive(lc.cv, lc.key);
    }
  }
  requestAnimationFrame(toolbarIconLoop);
}
