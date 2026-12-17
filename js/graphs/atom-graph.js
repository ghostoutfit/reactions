// ── The atom's own graph ────────────────────────────────────────────────────
function drawAtomGraph(t) {
  const body = t.body, i = t.i, el = body.atoms[i].el;
  const E    = atomFieldsKJ(body, i);
  const p    = followProgress(t);
  const E0   = reactantLevelKJ(el);
  const E1   = productLevelKJ(el, body.els);
  // "H in H" is what a lone atom came out as, which reads as a mistake rather
  // than as the thing it is.
  const name = body.els.length > 1 ? el + ' in ' + formulaOf(body.els) : 'free ' + el;

  const G = drawGraphFrame(name.toUpperCase());
  const { W, TOP, AXIS, gH, px, pxL, pxR, LIGHT, dimCol, fieldsCol } = G;

  // Pinned at the reactants and the peak, exactly as the world's curve is — see
  // curveAxisPinned — so taking the motion line away by selecting an atom
  // leaves the fields curve where it was instead of moving it somewhere else.
  //
  // Fitted to the whole curve even while only the flat part is drawn, so the
  // line does not jump to a new height the instant the heat goes up — the
  // frame is the same frame before and after, which is what lets you see the
  // curve appear rather than the picture being replaced.
  const { lo, hi } = (E0 != null && curveAxisPinned(E0, SB_FREE_ATOM))
                  || atomAxisRange([E0, SB_FREE_ATOM, E1, E]);
  const span = Math.max(1, hi - lo);
  const py = (kj) => TOP + gH * (1 - clamp01((kj - lo) / span));

  // THE ATOM'S OWN REACTION CURVE: its energy where it started, free at the
  // peak, and where it ends up. Three points, which is the whole of what one
  // atom's reaction coordinate has to say, drawn through the same monotone
  // spline the world's line uses so the two read as the same kind of object.
  // DRAWN COLD TOO. It used to go flat when the world was too cold to react,
  // but the world's own fields curve is drawn whatever the temperature — it is
  // the reaction's map, not a record of what has happened — so the atom's is
  // too. Only motion is held back in the cold, and this graph has no motion.
  const pts = [];
  if (E0 != null) pts.push({ x: px(0),   y: py(E0) });
  pts.push({ x: px(0.5), y: py(SB_FREE_ATOM) });
  if (E1 != null) pts.push({ x: px(1),   y: py(E1) });
  if (pts.length > 1) {
    // Shelves at both ends, as the world's graph has: this curve is a statement
    // about states, not a path being walked, so both ends are known from the
    // start and there is no future to leave blank.
    const line = [{ x: pxL, y: pts[0].y }, ...pts,
                  { x: pxR, y: pts[pts.length - 1].y }];
    // Dotted, the same dots and passes as the world's fields line.
    for (const [lw, blur, alpha] of [[6, 20, 0.22], [3, 8, 0.9]]) {
      graphCtx.save();
      graphCtx.setLineDash(FIELDS_LINE_DASH);
      graphCtx.globalAlpha = alpha;
      graphCtx.shadowBlur = LIGHT ? 0 : blur;
      graphCtx.shadowColor = fieldsCol;
      graphCtx.strokeStyle = fieldsCol;
      graphCtx.lineWidth = lw;
      graphCtx.lineJoin = 'round'; graphCtx.lineCap = 'round';
      graphCtx.beginPath(); splineThrough(graphCtx, line); graphCtx.stroke();
      graphCtx.restore();
    }
  }

  // NO MOTION LINE HERE. The world's graph carries both because the two share
  // one total and you read one going up as the other comes down. One atom's
  // kinetic energy shares nothing with its bonds — it has no reaction
  // coordinate at all, so it could only ever be a level sitting flat across the
  // panel — and beside a curve that means something, it read as a second
  // reading rather than as a different kind of thing. This graph is the fields
  // alone, going back and forth along the atom's own reaction coordinate, which
  // is the one question it was built to answer. `atomMotionKJ` stays; it is a
  // true per-atom number and the next thing that wants one will want it.
  // WHERE THE ATOM IS. The marker rides the curve by construction: its height
  // IS the energy its position was read from, so it cannot drift off the line
  // it is supposed to be sitting on.
  const mx = px(p);
  graphCtx.save();
  graphCtx.setLineDash([2, 3]);
  graphCtx.strokeStyle = dimCol;
  graphCtx.lineWidth = 1;
  graphCtx.beginPath(); graphCtx.moveTo(mx, TOP); graphCtx.lineTo(mx, AXIS);
  graphCtx.stroke();
  graphCtx.restore();

  graphCtx.save();
  graphCtx.shadowBlur = LIGHT ? 0 : 10;
  graphCtx.shadowColor = fieldsCol;
  graphCtx.fillStyle = fieldsCol;
  graphCtx.beginPath(); graphCtx.arc(mx, py(E), 3.6, 0, Math.PI * 2); graphCtx.fill();
  graphCtx.restore();
}

// ── Picking one, and showing which ─────────────────────────────────────────
// The pointer is in screen pixels and the world is behind a translate and a
// zoom, so both come back out. Nothing else on this tab answers to a click, so
// there is nobody to take precedence over.
function followPick(ev) {
  if (!followOn || !reactionsOn()) return;
  const r = canvas.getBoundingClientRect();
  const sx = (ev.clientX - r.left) * (canvas.width / r.width);
  const sy = (ev.clientY - r.top)  * (canvas.height / r.height);
  const wx = sx / sceneZoom, wy = (sy - world.top) / sceneZoom;
  let best = 0, bestD = Infinity;
  for (const b of world.bodies) {
    for (const a of bodyAtoms(b)) {
      const d = Math.hypot(wx - a.x, wy - a.y);
      if (d < valenceRadius(a.el) && d < bestD) { bestD = d; best = b.atoms[a.i].uid; }
    }
  }
  // A click on nothing CLEARS it, and so does a click on the atom already
  // selected — picking is a toggle, so the way back to the world's graph is the
  // same gesture that got you here rather than a trip to the dev panel.
  const next = (best && best === followUid) ? 0 : best;
  if (next !== followUid) { followUid = next; forgetReplay(); }
  ev.preventDefault();
}

// HIGHLIGHT, NOT A RING AND NOT A DIM. The scene is already full of circles —
// valence shells, shell bands, nuclei — so another one round the followed atom
// would read as one more piece of the diagram. Pushing the rest of the world
// behind a scrim was tried instead and it was worse: it darkened the thing the
// tab is for in order to point at a corner of it.
//
// So nothing is taken away and the atom is simply given MORE: a pulsing halo in
// its own element colour, drawn under it so it reads as light coming off the
// atom rather than a disc stuck on top, and then the atom redrawn over that at
// full strength. Its own accumulator drives the pulse, so it keeps going while
// the sim is paused — the same reason the shell drift has one.
//
// Drawn inside the world transform, after everything else, so no drawing
// function has to know this feature exists.
function drawFollowHighlight() {
  const t = followTarget();
  if (!t || followGlow <= 0) return;

  const vr = valenceRadius(t.el);
  const e  = { rgb: elemRgb(t.el) };
  // Light ADDED is invisible on a white scene, so light mode paints it instead.
  const blend = isLightMode() ? 'source-over' : 'lighter';
  const pulse = 0.72 + 0.28 * Math.sin(shellWobble * 2.1);
  const g1 = followGlow * pulse;

  // ONE: the halo, wide and soft, UNDER the atom, so the atom reads as the
  // thing giving off the light rather than as a disc with a sticker on it.
  const R = vr * (1.9 + 1.3 * followGlow);
  ctx.save();
  ctx.globalCompositeOperation = blend;   // light added, never matter hidden
  const g = ctx.createRadialGradient(t.x, t.y, vr * 0.3, t.x, t.y, R);
  g.addColorStop(0,    'rgba(' + e.rgb + ',' + (0.95 * g1).toFixed(3) + ')');
  g.addColorStop(0.35, 'rgba(' + e.rgb + ',' + (0.45 * g1).toFixed(3) + ')');
  g.addColorStop(0.7,  'rgba(' + e.rgb + ',' + (0.16 * g1).toFixed(3) + ')');
  g.addColorStop(1,    'rgba(' + e.rgb + ',0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(t.x, t.y, R, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  // TWO: the atom itself, at full strength, over its own halo.
  drawAtomBody(ctx, t.x, t.y, t.el, vr);
  if (viewMode !== 'space') {
    drawAtomShells(ctx, t);
    drawInnerElectrons(ctx, t);
  }
  drawNucleons(ctx, t.x, t.y, t.el, shellWobble, WORLD_NUCLEON_R);

  // THREE: a last pass of light OVER the atom, tight and white-hot at the
  // centre. The halo alone put the brightness in the space around the atom,
  // where there is nothing to look at; this lifts the atom itself, which is the
  // thing being pointed at. Still additive, so every shell, dot and nucleon
  // drawn above is still there underneath it, just hotter.
  ctx.save();
  ctx.globalCompositeOperation = blend;
  const c = ctx.createRadialGradient(t.x, t.y, 0, t.x, t.y, vr * 1.05);
  c.addColorStop(0,    isLightMode() ? 'rgba(' + e.rgb + ',' + (0.30 * g1).toFixed(3) + ')'
                                     : 'rgba(255,255,255,' + (0.42 * g1).toFixed(3) + ')');
  c.addColorStop(0.5,  'rgba(' + e.rgb + ',' + (0.38 * g1).toFixed(3) + ')');
  c.addColorStop(1,    'rgba(' + e.rgb + ',0)');
  ctx.fillStyle = c;
  ctx.beginPath(); ctx.arc(t.x, t.y, vr * 1.05, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// THE FRAME, SHARED BY BOTH GRAPHS IN THIS PANEL.
//
// The reaction-coordinate axis — the grid, the halfway mark, the baseline, the
// REACTANTS/PRODUCTS ends — is the same picture whether the line on it is the
// whole world's or one atom's, and FOLLOW ONE ATOM exists precisely so the two
// can be read against each other. Two copies of it would drift apart on the
// first tweak, so it is drawn once here and both callers take the geometry back
// out of it.
//
// `title` is the only part that differs, because it is the only part that is
// about what is being plotted rather than about the axis.
