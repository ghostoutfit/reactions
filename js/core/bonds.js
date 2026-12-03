// ─── Bond types ───────────────────────────────────────────────────────────────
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
