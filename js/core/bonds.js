// ─── Bond types ───────────────────────────────────────────────────────────────
// The tables above are keyed by an ELEMENT PAIR, sorted — one entry per pair,
// so a pair has exactly one energy, one length and one order. That held while
// every pair in the sim had only one bond worth drawing, and it stops holding
// the moment carbon arrives: **C–O and C=O are the same two elements**. Nothing
// keyed by `[a,b].sort()` can tell them apart.
//
// So the One Bond tab now picks a bond TYPE, not a pair. Each type carries its
// own order, its own dissociation energy and its own length, and that is what
// the tab reads. The element-pair tables are untouched and still serve the
// Reactions and Sandbox tabs, which have no carbon in them: those tabs model
// molecules that form and break by collision, and adding an element there is a
// much bigger piece of work than adding a row here.
//
// C=O IS 799, WHICH IS CO2'S OWN. It was briefly 745, the general carbonyl,
// while carbonic acid was the molecule that had one. Carbonic acid is gone and
// CO2 is the only thing here with a C=O, so the table carries CO2's number:
// methane's combustion reads -808 against a real -802.5 at 799, and -700 at
// 745. If a carbonyl ever comes back it needs its own row, not this one.
//
// `lenMult` multiplies the length `bondLen` gives for the pair. The three
// original types sit at 1 so they are pixel-for-pixel what they were. A double
// bond is genuinely shorter than its single — C–O is 1.43 Å and C=O is 1.23 —
// and that ratio IS the reading when both are in the same list: 0.86.
const BOND_TYPES = {
  'H-H': { els: ['H', 'H'], order: 1, D: 436, lenMult: 1,    label: 'H – H' },
  'O=O': { els: ['O', 'O'], order: 2, D: 495, lenMult: 1,    label: 'O = O' },
  'O-H': { els: ['O', 'H'], order: 1, D: 463, lenMult: 1,    label: 'O – H' },
  'C-O': { els: ['C', 'O'], order: 1, D: 358, lenMult: 1,    label: 'C – O' },
  'C=O': { els: ['C', 'O'], order: 2, D: 799, lenMult: 0.86, label: 'C = O' },
  'C-H': { els: ['C', 'H'], order: 1, D: 413, lenMult: 1,    label: 'C – H' },
  'N-H': { els: ['N', 'H'], order: 1, D: 391, lenMult: 1,    label: 'N – H' },
  // THE WEAKEST BOND IN THE SIM, and the reason hydrazine comes apart at all:
  // 163 kJ/mol, less than half an N-H and a sixth of the triple the same two
  // atoms make when they are free to. A molecule built around one is a molecule
  // holding a loose thread, which is the whole of why N2H4 decomposes where
  // ammonia will not.
  'N-N': { els: ['N', 'N'], order: 1, D: 163, lenMult: 1,    label: 'N – N' },
  // THE STRONGEST BOND IN THE SIM, and a TRIPLE — the first one here. A real
  // N≡N is 1.10 A against an N-N single's 1.45, so it is much the shortest
  // thing on this list for its atoms: 0.76.
  'N#N': { els: ['N', 'N'], order: 3, D: 941, lenMult: 0.76, label: 'N ≡ N' },
};
const DEFAULT_BOND = 'H-H';
function bondType(id) { return BOND_TYPES[id] || BOND_TYPES[DEFAULT_BOND]; }

// The rows for a pair of elements, in either order.
function bondTypesFor(elA, elB) {
  const want = [elA, elB].slice().sort().join('');
  return Object.values(BOND_TYPES).filter(t => t.els.slice().sort().join('') === want);
}
// The row for a pair AT A GIVEN ORDER, which is the lookup the element-pair
// tables cannot do. Used by the Sandbox so a C=O is 745 kJ/mol and short while
// the C–O beside it in the same molecule is 358 and long.
function bondRowFor(elA, elB, order) {
  return bondTypesFor(elA, elB).find(t => t.order === order) || null;
}
function bondDFor(elA, elB, order) {
  const t = bondRowFor(elA, elB, order);
  return t ? t.D : bondEnergy(elA, elB);
}
function bondLenFor(elA, elB, order) {
  const t = bondRowFor(elA, elB, order);
  return bondLen(elA, elB) * (t ? t.lenMult : 1);
}
// A pair is promotable when the table holds MORE THAN ONE order for it — i.e.
// when the order is a real choice rather than a property of the pair. C–O is
// (single 358, double 799) and N–N is (single 163, triple 941). O=O has only
// the double in the table and so is never promoted: it is made one up front by
// BOND_ORDER, exactly as it was.
//
// Note the N–N skips straight from 1 to 3. Nothing here assumes the orders are
// consecutive — `bondUpgradeOrders` just hands back what the table actually
// holds, highest first, and the promotion takes the best one that fits.
function bondPromotable(elA, elB) {
  return bondTypesFor(elA, elB).length > 1;
}
function bondUpgradeOrders(elA, elB) {
  return bondTypesFor(elA, elB).map(t => t.order).sort((a, b) => b - a);
}

// The strongest bond ON OFFER in the One Bond list, which is what that tab's
// glow is normalised against — deliberately NOT BOND_ENERGY_MAX. That constant
// is the Reactions currency: `kjPerSim()` is defined in terms of it and every
// field brightness on the main tab is scaled by it, so moving it to 745 would
// silently re-denominate a tab nobody asked me to touch. One Bond must not clip
// (there, brightness is the reading), so it gets its own ceiling.
const BOND_SHOWN_MAX = Math.max(...Object.values(BOND_TYPES).map(t => t.D));

// How hard a deep bond outshines a shallow one on the One Bond tab.
//
// The old list spanned 436 to 495 — a factor of 1.14, near enough uniform that
// brightness could be strictly proportional to the well depth and every bond
// still read. The carbon bonds span 358 to 745, a factor of 2.08, and at
// gamma 1 that puts a C–O at rest at rgb(33,30,40) against a background of
// rgb(5,4,15): measured, and all but invisible. Selecting a bond and seeing
// nothing is not a reading, it is a blank screen.
//
// So the depth term is compressed. The ORDER is untouched — a deeper well is
// always brighter — and the strongest bond in the list still lands exactly at
// the top of the ramp, so nothing clips. What changes is how far the bottom of
// the range falls. Dev slider `Depth contrast`; 1 restores strict proportion.
// Solved rather than dialled. Two conditions pin both numbers exactly:
//
//   the weakest bond at rest draws at the brightness REACTIONS gives it,
//     which is D / BOND_ENERGY_MAX with no flare — 358/495 = 0.723
//   the strongest bond at rest lands exactly on 1.0, the top of the ramp,
//     so nothing clips and the full range is used
//
// Those give BOND_FIELD_FLOOR = 1/(GAIN x BOOST) = 0.855 and this gamma. The
// weakest was drawing at 0.506 before, against Reactions' 0.723 for the same
// bond: selecting C-O gave a noticeably fainter lobe than meeting one in the
// world, which is the wrong way round for the tab whose whole job is to show
// you a bond up close.
//
// IT IS SOLVED, NOT DIALLED, so it has to be re-solved whenever the ceiling
// moves. The N≡N took BOND_SHOWN_MAX from 799 to 941, and the two conditions
// are unchanged: the weakest bond at rest draws at Reactions' own brightness
// (358/495 = 0.723) and the strongest lands exactly on 1.0. That gives
// gamma = ln(358/495) / ln(358/941) = 0.335, where the 799 ceiling gave 0.404.
// After: 358 -> 0.723, 391 -> 0.745, 436 -> 0.773, 463 -> 0.788, 495 -> 0.806,
// 799 -> 0.947, 941 -> 1.000. Still monotone, so a deeper well is still
// brighter, and every bond that was already here is a little dimmer than it was
// — the same cost the C=O's arrival charged, for the same reason.
let bondShownGamma = 0.335;
function bondShownMag(D) { return Math.pow(D / BOND_SHOWN_MAX, bondShownGamma); }

const FIELD_SCALE = { 'hi-res': 0.30, 'detailed': 0.20, 'simple': 0.12 };
// THE REPLAY CAN AFFORD MORE. While a clip runs the physics is stopped dead —
// no sub-steps, no collision pass, no electron walk — so the frame budget the
// sim normally spends is sitting there unused, and the one thing on screen is a
// close-up held still for the viewer to look at. That is exactly the picture
// worth spending it on: the lobe between two atoms about to bond is the whole
// subject of the shot, and at the ordinary buffer resolution it is being
// magnified about twice before it is blitted.
// 1 / FIELD_SCALE['hi-res'] is the setting at which a buffer pixel is exactly a
// screen pixel, since the buffer is cut to the viewport — see drawFieldHeatmap.
let replayDetail = 3.33;       // x the field buffer resolution, while replaying
let FIELD_WIDTH = 0.30;     // lobe half-width as a fraction of the bond length
// Lower is brighter: the accumulated value that maps to the top of the colormap.
// A bond at rest peaks at its own energy over the strongest bond — 0.88 for H-H,
// 1.00 for O=O — so 0.9 sits the resting bonds right at the top of the ramp
// without clipping (H2 saturates 0 pixels, O2 a bare 9 at its very core). A
// collision then drives the peak to 2.7-4.0, and because that is past the top of
// the ramp the flare reads as a white core SPREADING through the lobe rather
// than as the lobe simply getting brighter.
let FIELD_GAIN = 0.9;

// A collision flare: the struck bond brightens and squeezes for a moment, then
// relaxes. Driven by the collision impulse, so a hard hit flares harder. This is
// the only thing that moves until molecules can actually vibrate.
let FLARE_GAIN      = 3.0;   // extra brightness at flare = 1
const FLARE_SQUEEZE = 0.25;  // how much the lobe narrows at flare = 1
// How brightly held vibration reads, as a fraction of a full flare, when a bond
// is at the very edge of breaking. Below a flare on purpose — a collision
// should still be the brightest thing that happens to a bond.
let VIB_GLOW = 0.7;
const FLARE_TAU     = 0.30;  // seconds to decay

function ensureFieldBuffers(w, h) {
  if (fieldW === w && fieldH === h) return;
  fieldW = w; fieldH = h;
  fieldCanvas.width = w; fieldCanvas.height = h;
  fieldAcc = new Float32Array(w * h);
  fieldLoad = new Float32Array(w * h);
  fieldPix = new Uint8ClampedArray(w * h * 4);
  fieldImg = new ImageData(fieldPix, w, h);
}

// Every bond in the world as a world-space segment.
function bondSegments() {
  const segs = [];
  for (const b of world.bodies) {
    // A bond about to go is visibly holding energy, not just flashing when it
    // is hit: flare is the instant of a collision, vibration is the load that
    // built up and has not drained away yet.
    const heat    = Math.max(b.flare, VIB_GLOW * vibLoad(b));
    const bright  = 1 + FLARE_GAIN * heat;
    const squeeze = 1 - FLARE_SQUEEZE * heat;
    // How loaded this bond is, 0..1 — what COLOURS it, and through
    // `bondDrawLoad` the same number that STRETCHES it. Vibration is the energy
    // it is holding; flare is the collision that just landed. The larger of the
    // two, so a hit shows immediately and a bond that has been worked on stays
    // coloured between hits.
    const load = bondDrawLoad(b);
    // One copy per box the molecule shows up in, so a bond on the seam glows on
    // both sides exactly as its atoms are drawn on both sides. A copy that
    // lands outside the buffer is clipped there and costs nothing.
    for (const [gx, gy] of bodyGhosts(b)) {
      const at = bodyAtoms(b, gx, gy);
      for (const bd of b.bonds) {
        const [i, k] = bd;
        segs.push({
          x1: at[i].x, y1: at[i].y, x2: at[k].x, y2: at[k].y,
          mag: bondEnergyOf(b, bd) / BOND_ENERGY_MAX * bright,
          squeeze, load,
        });
      }
    }
  }
  return segs;
}

// `opts` lets a caller bring its own tuning — width, gain and colour ramp. The
// One Bond tab does, because the main tab's numbers are set for a dozen small
// lobes glimpsed at once and that is a different job from one lobe filling the
// screen and being read.
function drawFieldHeatmap(destCtx, segsIn, boxW, boxH, opts) {
  const segs = segsIn || bondSegments();
  if (!segs.length) return;
  const widthK = (opts && opts.width) || FIELD_WIDTH;
  const gain   = (opts && opts.gain)  || FIELD_GAIN;
  const cmap   = (opts && opts.colormap) || COLORMAP;

  // The buffer is sized in SCREEN pixels, not world ones: a caller that brings
  // its own box is already working in screen units, and the world box is in
  // world units, so the world's scale carries the zoom. Without that factor a
  // zoomed-out world would allocate a buffer four times the area to be blitted
  // down into the same strip of screen — paying for resolution the display
  // cannot show.
  //
  // AND IT ONLY COVERS WHAT IS ON SCREEN. The ordinary view shows the whole
  // box, so a world-sized buffer is a screen-sized buffer. The replay's
  // close-up shows about a third of the box's area and throws the rest away —
  // so the buffer is cut to the viewport instead, which buys the visible part
  // 3-4x the pixels for the same cost. `view` is in world units, like
  // everything else below the zoom.
  // The clip's own resolution does not depend on the tier. Playback forces
  // hi-res for the frames it steps, but a clip starts and ends on frames that
  // are not inside that swap, and a buffer that changes size mid-clip is a
  // visible softening on the first frame of every replay.
  // `opts.scale` overrides all of that. One caller uses it: the Sandbox's
  // free-atom field, which is the smoothest thing drawn anywhere here — a few
  // enormous soft blobs — and so needs the fewest pixels of anything. It is
  // also the only pass whose cost grows as the SQUARE of what is on screen, so
  // it is the one place where buying resolution back is worth real money.
  const view = (replayCam && !boxW) ? replayView() : null;
  const scale = (opts && opts.scale) ||
                (view ? FIELD_SCALE['hi-res'] * replayDetail
                      : (FIELD_SCALE[_quality] || 0.2))
              * (boxW ? 1 : drawZoom());
  const bw = view ? view.w : (boxW || world.w);
  const bh = view ? view.h : (boxH || world.h);
  const ox = view ? view.x : 0, oy = view ? view.y : 0;
  const w = Math.max(1, Math.ceil(bw * scale));
  const h = Math.max(1, Math.ceil(bh * scale));
  ensureFieldBuffers(w, h);
  fieldAcc.fill(0);
  fieldLoad.fill(0);
  const inv = 1 / scale;

  for (const s of segs) {
    // In BUFFER world coordinates: the same world units, with the buffer's own
    // origin subtracted off. Zero for everything but the replay's viewport.
    const ax = s.x1 - ox, ay = s.y1 - oy, bx2 = s.x2 - ox, by2 = s.y2 - oy;
    const sdx = s.x2 - s.x1, sdy = s.y2 - s.y1;
    const L = Math.hypot(sdx, sdy);
    // EVERY lobe here is between two nuclei, including the Sandbox's
    // free-atom pairs: a field is something two atoms have between them, so a
    // one-nucleus lobe would be drawing a quantity that does not exist.
    if (L < 1e-6) continue;
    const ux = sdx / L, uy = sdy / L;
    const sigma  = L * widthK * s.squeeze;
    const twoSig = 2 * sigma * sigma;
    const cullSq = twoSig * 3;                 // past here the gaussian is < 5%
    const reach  = sigma * 2.5;

    // Only the pixels this one lobe can reach — a box about a bond long
    const x0 = Math.max(0,     Math.floor((Math.min(ax, bx2) - reach) * scale));
    const x1 = Math.min(w - 1, Math.ceil ((Math.max(ax, bx2) + reach) * scale));
    const y0 = Math.max(0,     Math.floor((Math.min(ay, by2) - reach) * scale));
    const y1 = Math.min(h - 1, Math.ceil ((Math.max(ay, by2) + reach) * scale));

    for (let py = y0; py <= y1; py++) {
      const wy = py * inv - ay;
      for (let px = x0; px <= x1; px++) {
        const wx = px * inv - ax;
        const along = wx * ux + wy * uy;        // distance along the bond axis
        if (along < 0 || along > L) continue;   // nothing outside the two nuclei
        const perpSq = wx * wx + wy * wy - along * along;
        if (perpSq > cullSq) continue;
        // sin() puts zero at each nucleus and the peak exactly between them
        const lobe = Math.sin(Math.PI * (along / L));
        const add = s.mag * lobe * Math.exp(-perpSq / twoSig);
        fieldAcc[py * w + px]  += add;
        fieldLoad[py * w + px] += add * s.load;
      }
    }
  }

  for (let i = 0, n = w * h; i < n; i++) {
    const v = fieldAcc[i];
    if (v <= 0.002) { fieldPix[i * 4 + 3] = 0; continue; }
    // Where this pixel sits on the lobe, and how loaded the bonds that built it
    // are — the load is contribution-weighted, so where two bonds overlap the
    // colour follows whichever is putting more field there.
    const c  = Math.min(255, (v / gain * 255) | 0) * 4;
    const ld = Math.min(LOAD_BINS - 1, (fieldLoad[i] / v * (LOAD_BINS - 1) + 0.5) | 0);
    const m  = ld * 1024 + c;
    const d  = i * 4;
    fieldPix[d] = cmap[m]; fieldPix[d + 1] = cmap[m + 1];
    fieldPix[d + 2] = cmap[m + 2]; fieldPix[d + 3] = cmap[m + 3];
  }

  fieldCtx.putImageData(fieldImg, 0, 0);
  destCtx.save();
  destCtx.imageSmoothingEnabled = true;        // the upscale is what softens it
  destCtx.imageSmoothingQuality = 'high';
  destCtx.drawImage(fieldCanvas, ox, oy, bw, bh);
  destCtx.restore();
}
