// '#rrggbb' or 'r,g,b' -> 'r,g,b', for building rgba() strings.
function _rgbOf(col) {
  return col[0] === '#'
    ? col.match(/\w\w/g).map(h => parseInt(h, 16)).join(',')
    : col;
}

// ─── Colormaps ────────────────────────────────────────────────────────────────
function buildColorstops(stops, out) {
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let s0 = stops[0], s1 = stops[1];
    for (let s = 0; s < stops.length - 1; s++) {
      if (t >= stops[s].t && t <= stops[s+1].t) { s0 = stops[s]; s1 = stops[s+1]; break; }
    }
    const f   = (s1.t === s0.t) ? 0 : (t - s0.t) / (s1.t - s0.t);
    const idx = i * 4;
    out[idx]   = s0.r + (s1.r - s0.r) * f;
    out[idx+1] = s0.g + (s1.g - s0.g) * f;
    out[idx+2] = s0.b + (s1.b - s0.b) * f;
    out[idx+3] = s0.a + (s1.a - s0.a) * f;
  }
}

// The field ramp is TWO dimensional.
//
//   `t`    — where a pixel sits on the lobe. The top is a bond's core, the
//            bottom its outer fringe. A resting bond already peaks at t ~= 1.
//   `load` — how much energy THAT BOND is holding, 0..1. This is the axis the
//            "Energy in fields" key describes: an untouched bond is whitish,
//            a worked-on one goes purple, and a bond near breaking goes pink.
//
// So the key is not a gradient across one lobe — it is the sequence one bond
// moves through over time as it takes hits. Low and High are a cold bond and a
// hot one, not the fringe and the core.
//
// Two rules hold across every stage, and neither may be given up:
//
//   The alpha column is identical in all three. That falloff is the glow: it
//   fades the fringe to nothing so the lobe has no edge.
//
//   The fringe stays DARKER than the page. The lobe is culled flat at each
//   nucleus and at a box a couple of sigma out, and those straight edges are
//   invisible only while the fringe is darker than what is behind it. A pale
//   fringe was measured at (232,232,243) on alpha 22 and turned every bond into
//   a visible grey rectangle. The key's "whitish" belongs at the CORE of a cold
//   bond, which is where it already was, not at the bottom of the ramp.
const LOAD_BINS = 17;

// LOAD_BINS stacked 256-entry ramps, indexed [bin * 1024 + t * 4].
const COLORMAP = new Uint8Array(LOAD_BINS * 256 * 4);
const _rampA = new Uint8Array(256 * 4), _rampB = new Uint8Array(256 * 4);

// Build a LOAD_BINS-deep stack of 256-entry ramps from a stage list.
// `alphaFn(t)` overrides the stages' own alpha column when given — which is the
// whole reason this is a function: the ramp's hues and its opacity taper are
// independent choices, and two views of the same field can want different ones.
// `alphaGate` SCALES the stage alphas rather than replacing them, so a caller
// can fade one end of the ramp without flattening the brightness of the rest.
// See BOND_ALPHA_KNEE for why that distinction is the whole point.
function buildRampStack(stages, gamma, out, alphaGate) {
  for (let bin = 0; bin < LOAD_BINS; bin++) {
    const load = Math.pow(bin / (LOAD_BINS - 1), gamma);
    const f  = load * (stages.length - 1);
    const i0 = Math.min(stages.length - 1, Math.floor(f));
    const i1 = Math.min(stages.length - 1, i0 + 1);
    const k  = f - i0;
    buildColorstops(stages[i0], _rampA);
    buildColorstops(stages[i1], _rampB);
    const base = bin * 1024;
    for (let j = 0; j < 1024; j++) {
      out[base + j] = _rampA[j] + (_rampB[j] - _rampA[j]) * k;
    }
    if (alphaGate) {
      for (let i = 0; i < 256; i++) {
        const a = out[base + i * 4 + 3] * alphaGate(i / 255);
        out[base + i * 4 + 3] = Math.max(0, Math.min(255, a));
      }
    }
  }
}

function setFieldRamp(name) {
  fieldRamp = FIELD_STAGES[name] ? name : 'energy';
  const stages = FIELD_STAGES[fieldRamp];
  buildRampStack(stages, FIELD_STAGE_GAMMA, COLORMAP);
  buildBondColormap();
}

// ── The One Bond tab's own field tuning ─────────────────────────────────────

const BOND_COLORMAP  = new Uint8Array(LOAD_BINS * 256 * 4);

// Where the tab opens, as a multiple of the natural bond length. Not 1.0: at
// the natural length the two nuclei and their shells nearly touch, there is no
// visible gap for the shared pair to live in, and the first thing the tab says
// should be "two atoms with something between them".
const BOND_START_MULT = 1.0;

// How far apart the pair can be dragged, as a multiple of the natural length.
// 4.8 rather than 3.2 because that is where the stored energy finally reads
// as the whole bond: the Morse form gives 93% at 3.2 and 99.3% at 4.8, so the
// extra half of the range is what turns "nearly" into "that is the bond".
const BOND_MAX_MULT = 4.8;
const BOND_MIN_MULT = 0.6;

// Everything is drawn 20% larger than fitting three natural bond lengths across
// the view would give.
const BOND_ZOOM = 1.2;

// How hard a bonding electron is held to the middle of the bond, as a per-frame
// velocity anchor on the One Bond tab's wandering dots.
//
// The Reactions shells view does not use it: it seats its bonding electrons
// beside the midpoint outright rather than pulling them there from wherever the
// figure-8 has them. A positional pull left them swinging round the molecule at
// anything short of 1, which is the thing that needed fixing.
let bondCentreHold = 0.4;
// One Bond's force arrows: the longest an attraction arrow gets, as a share of
// the natural bond length. Repulsion is allowed up to BOND_ARROW_PUSH_CAP times
// that, since a squeezed bond pushes far harder than a stretched one pulls.
let bondArrowLen = 0.45;
const BOND_ARROW_PUSH_CAP = 2.5;

function buildBondColormap() {
  buildRampStack(BOND_FIELD_STAGES, FIELD_STAGE_GAMMA, BOND_COLORMAP,
                 t => Math.min(1, Math.pow(t / BOND_ALPHA_KNEE, BOND_ALPHA_POW)));
}

setFieldRamp(fieldRamp);

// ─── Energy in fields — the lobe between two bonded atoms ───────────────────
// Deliberately a picture, not a calculation. The reasoning it has to carry is
// one sentence: a bond is two nuclei both pulled toward the space between them,
// because that is where the shared electrons spend their time. So the lobe is
// drawn BETWEEN the atoms, zero at each nucleus and brightest at the midpoint.
//
// No partial charges, no test probe, no electron cloud. Anything more detailed
// would be modelling, and this is here to explain, not to compute. When the bar
// charts arrive they do their own arithmetic; the two are the same idea, not the
// same numbers.
//
// (This replaces fission's pair heatmap, which drew a tube between every pair of
// protons in a nucleus. The lens shape survived the port almost unchanged — it
// was already a good picture of a bond, pointed at the wrong thing.)

// ── Drawing the glow ──────────────────────────────────────────────────────────

const FIELD_SCALE = { 'hi-res': 0.30, 'detailed': 0.20, 'simple': 0.12, 'low': 0.08 };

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
  // The clip's own resolution does not depend on the tier, except on the flat
  // tiers, which keep their own (see js/render/quality.js). Playback forces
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
                (view ? (flatDraw() ? FIELD_SCALE[_quality] : FIELD_SCALE['hi-res'] * replayDetail)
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
