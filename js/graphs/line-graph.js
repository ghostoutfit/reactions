// ─── The line graph ───────────────────────────────────────────────────────────
// The energy line graph under the Reactions tab: its frame and axis
// (drawGraphFrame, shared with the followed atom's graph), then the world's
// two lines (drawEnergyGraph). Its knobs are in config/graph-tuning.js; the
// curve's numbers in graphs/curve.js and graphs/curve-anchor.js.

function drawGraphFrame(title) {
  const W = graphCanvas.width, H = graphCanvas.height;
  const PADX = 12, TOP = 6, AXIS = H - 34, gH = AXIS - TOP;
  graphCtx.clearRect(0, 0, W, H);

  const LIGHT = document.body.classList.contains('light-mode');
  const gridCol = LIGHT ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.06)';
  const axisCol = LIGHT ? 'rgba(0,0,0,0.55)' : 'rgba(0,200,255,0.35)';
  const textCol = LIGHT ? 'rgba(0,0,0,0.70)' : 'rgba(150,220,255,0.65)';
  const dimCol  = LIGHT ? 'rgba(0,0,0,0.42)' : 'rgba(150,220,255,0.38)';
  const motionCol   = LIGHT ? LIGHT_MOTION_COLOR : GRAPH_MOTION_COLOR;
  // The field series takes the hot end of the lobe ramp, so the line and the
  // thing it measures are the same colour on screen.
  const fieldsCol   = LIGHT ? LIGHT_FIELDS_COLOR : GRAPH_FIELDS_COLOR;
  const motionGlow  = LIGHT ? 'rgba(0,0,0,0)'    : GRAPH_MOTION_GLOW;

  const LEAD = GRAPH_SHELF;          // see config/graph-tuning.js
  const px = (p) => PADX + (LEAD + p * (1 - 2 * LEAD)) * (W - PADX * 2);
  const pxL = PADX, pxR = W - PADX;

  graphCtx.strokeStyle = gridCol;
  graphCtx.lineWidth = 1;
  for (let i = 1; i <= 3; i++) {
    const y = TOP + gH * (1 - i / 4);
    graphCtx.beginPath(); graphCtx.moveTo(0, y); graphCtx.lineTo(W, y); graphCtx.stroke();
  }

  // The halfway mark, where every molecule is in pieces and the reaction turns
  // around. It is the one landmark on this axis worth drawing.
  graphCtx.save();
  graphCtx.setLineDash([3, 4]);
  graphCtx.strokeStyle = dimCol;
  graphCtx.lineWidth = 1;
  graphCtx.beginPath();
  graphCtx.moveTo(px(0.5), TOP); graphCtx.lineTo(px(0.5), AXIS);
  graphCtx.stroke();
  graphCtx.restore();

  graphCtx.save();
  graphCtx.shadowBlur = LIGHT ? 0 : 6;
  graphCtx.shadowColor = LIGHT ? 'rgba(0,0,0,0)' : 'rgba(0,200,255,0.5)';
  graphCtx.strokeStyle = axisCol;
  graphCtx.lineWidth = 1;
  graphCtx.beginPath(); graphCtx.moveTo(0, AXIS); graphCtx.lineTo(W, AXIS); graphCtx.stroke();
  graphCtx.restore();

  // The axis says what it is. A reaction coordinate with no words on it is just
  // a squiggle, and the two ends are the whole reason for drawing it this way.
  //
  // Only ONE label is centred under the axis — the title. The halfway mark
  // carries no words at all: the dashed line is enough to show where it is, and
  // every version that named it — stacked under the title, running up the line,
  // sitting on the line in a backed pill — was a label looking for somewhere to
  // not be in the way.
  graphCtx.save();
  graphCtx.fillStyle = textCol;
  graphCtx.font = '700 18px Lexend, sans-serif';
  graphCtx.textBaseline = 'middle';
  graphCtx.textAlign = 'left';
  graphCtx.fillText('REACTANTS', PADX, AXIS + 15);
  graphCtx.textAlign = 'right';
  graphCtx.fillText('PRODUCTS', W - PADX, AXIS + 15);
  graphCtx.textAlign = 'center';
  graphCtx.fillStyle = dimCol;
  graphCtx.font = '700 12px Lexend, sans-serif';
  graphCtx.fillText(title, W / 2, AXIS + 25);
  graphCtx.restore();

  return { W, H, PADX, TOP, AXIS, gH, px, pxL, pxR, LIGHT,
           gridCol, axisCol, textCol, dimCol, motionCol, fieldsCol, motionGlow };
}

// THE GRAPH'S VERTICAL SCALE, for the graph and for anything that has to agree
// with it — the bar chart reads the same number. FIXED AT SPAWN, from
// `curveTotalHiKJ`; see drawEnergyGraph for why it is shared by both lines.
function graphAxisTopKJ() {
  const motionAtHigh = Math.max(1, curveTotalHiKJ - curveReactKJ);
  // At the graph's own 500 per atom, not the bars' 600: see GRAPH_FREE_ATOM.
  const free = curveFreeKJ * GRAPH_FREE_ATOM / SB_FREE_ATOM;
  return Math.max(1, Math.max(motionAtHigh, free) * GRAPH_HEADROOM);
}

function heldMotionKJ() {
  if (!belowStartTemp()) return curveMotionKJ(0);
  const needKJ = drawnBarrierKJ() * reactionCurveGain();
  const rank = TEMP_RANK[reactionStartsAt()] || 3;
  const held = Math.max(1, rank - 1);                // the step below the gate
  const here = TEMP_LEVELS[tempLevel] || TEMP_LOW;
  const rel  = Math.min(1, (here / held) * (here / held));   // energy goes as T²
  return needKJ * HELD_TOP * rel;
}

// WHERE THE MOTION LINE SITS at progress p, as a share of the graph's band:
// the same arithmetic and the same spline drawEnergyGraph lays down, so the
// world's speed (updateMotionSpeedScale) and the audit read the line itself.
function motionLineShare(p) {
  const top = graphAxisTopKJ();
  const held = belowStartTemp() ? heldMotionKJ() - motionDrawnKJ(0) : 0;
  const mAt = q => (motionDrawnKJ(q) + held) / top
                 + reactionMotionStart() - fieldsDropOffset(q);
  const pts = [-1, 0, 0.5, 1, 2].map(x => ({ x, y: mAt(Math.max(0, Math.min(1, x))) }));
  return splineYAt(pts, p);
}

// WHERE THE TWO LINES START, as shares of the graph's band — the same
// arithmetic drawEnergyGraph does at p = 0, offsets and all. The bars take the
// motion number's starting point from this; see barMotionKJ.
function graphStartShares() {
  const top = graphAxisTopKJ();
  const f = fieldsDrawnKJ(0) / top + fieldsDrawOffset(0);
  const cold = graphAlwaysFull ? false : !reactionCanStart();
  let m;
  if (cold) m = heldMotionKJ() / top;
  else m = (belowStartTemp() ? heldMotionKJ() : motionDrawnKJ(0)) / top
         + reactionMotionStart() - fieldsDropOffset(0);
  return { f, m };
}

function drawEnergyGraph() {
  // FOLLOW ONE ATOM TAKES THE PANEL. The two graphs answer the same question at
  // two scales and there is one panel to answer it in, so the atom's reading
  // replaces the world's rather than being squeezed in beside it.
  const followed = followTarget();
  // The key beside the panel names both lines. With one atom's graph up there
  // is only one line, so the motion entry would be naming something that is not
  // on screen.
  const mKey = document.querySelector('#energyGraphKey .graph-key-motion');
  if (mKey) mKey.style.display = followed ? 'none' : '';
  if (followed) { drawAtomGraph(followed); return; }

  const G = drawGraphFrame('REACTION PROGRESS');
  const { W, H, PADX, TOP, AXIS, gH, px, pxL, pxR, LIGHT,
          gridCol, axisCol, textCol, dimCol, motionCol, fieldsCol, motionGlow } = G;

  // THE WHOLE CURVE, UP FRONT. Both lines are drawn from the bond tables the
  // moment the world is spawned — see "the curve is known before the reaction
  // runs" — so the panel is a reaction diagram you can read before anything
  // happens, and the run's job is to walk along it rather than to draw it.
  //
  // Each line is on its OWN fitted axis, the same ones the two bars use, so a
  // line half way up and a bar half way up are the same reading. That is also
  // what lets the mirror be visible at all: motion is `totalKJ` less fields and
  // five times its size, so on one shared axis the dip would be a wobble at the
  // top of the frame.
  // ONE LINEAR SCALE FOR BOTH LINES, FROM TRUE ZERO, FIXED AT SPAWN.
  //
  // This is forced, and it took three wrong axes to see why. The total is a
  // constant, so every kJ the fields line climbs is a kJ the motion line falls.
  // That is only VISIBLE if the two share one kilojoule-per-pixel — on separate
  // fitted axes the hump and the dip are different sizes on screen and the
  // mirror, which is the whole claim, cannot be read. A root axis breaks it
  // worse: it is not even linear, so a dip and a hump of the same energy are
  // different heights depending on where on the panel they happen to sit.
  //
  // And the ACTIVATION ENERGY is that same quantity a third time — the height
  // of the bump, the depth of the dip, and the height of the dotted line above
  // the axis floor are one number. On one linear scale they are drawn the same
  // size automatically, which is the only way that reads as one fact rather
  // than three coincidences.
  //
  // FIXED AT SPAWN, from `curveTotalHiKJ`, so nothing on the panel moves when
  // the temperature does — the motion line rises through a frame that is
  // holding still, which is what makes the crossing worth watching for.
  //
  // The cost is real and is the right one to pay: motion at HIGH is several
  // times the whole fields range, so sharing a scale with it leaves the fields
  // curve smaller than it was on an axis of its own. Symmetry is what the panel
  // is FOR; a big hump that cannot be compared with its own dip is decoration.
  const axisTop = graphAxisTopKJ();
  // NOT CLAMPED. It used to pin anything outside the panel to the edge, and a
  // pinned curve is a FLATTENED one: wherever the motion dip went below the
  // floor it was drawn shallower than the hump it is supposed to mirror.
  // Measured before this, drawn hump against drawn dip — methane at MED 52.8
  // against 32.9, hydrazine at its own MED 36.6 against 31.3, and every LOW
  // 25.9-51.7 against a floored 8.2. The arithmetic was symmetric the whole
  // time; the drawing was not, and the drawing is what anyone sees.
  //
  // A curve that does not fit is SLID until it does — see fitShift — because
  // a translation is the one transform that changes the size of nothing.
  const pyOne = (kj) => TOP + gH * (1 - kj / axisTop);
  const pyF = pyOne, pyM = pyOne;

  // NOTHING IS MOVED TO MAKE IT FIT, EITHER. Sliding a curve into the panel
  // was tried and it is wrong for a different reason than clamping was: the
  // shift depends on where the curve's lowest point lands, so turning the
  // full-curve switch on — which is what puts a dip on the panel at all —
  // MOVED THE FLAT KE LINE. A dial that is supposed to reveal the curve must
  // not relocate the reading beside it.
  //
  // So each line is drawn at its true place and whatever falls outside the
  // band is CLIPPED, not folded back in. A dip that runs off the bottom at a
  // cold temperature is the honest picture: that world cannot pay for the
  // barrier, which is the same thing the flat line failing to clear the dotted
  // bar says.
  const clipToBand = () => {
    graphCtx.beginPath();
    graphCtx.rect(0, TOP, W, gH);
    graphCtx.clip();
  };

  // THROUGH THE THREE ANCHORS, ON A SPLINE — the same curve, drawn the same
  // way, as the one an atom's own graph draws. Sampling the piecewise-linear
  // prediction instead gave two straight runs meeting in a point, which is
  // arithmetically what the model says and is not what a reaction curve looks
  // like: the apex is where breaking hands over to joining, and a reaction
  // rounds that corner because the last bonds to break and the first to form
  // overlap in time. The monotone spline rounds it without overshooting, so the
  // peak stays exactly at the middle and neither end moves.
  const build = (fn, py) => [
    { x: pxL,      y: py(fn(0))   },
    { x: px(0),    y: py(fn(0))   },
    { x: px(0.5),  y: py(fn(0.5)) },
    { x: px(1),    y: py(fn(1))   },
    { x: pxR,      y: py(fn(1))   },
  ];

  // TOO COLD TO GO: THE TWO LINES SAY DIFFERENT THINGS, so they are drawn
  // differently.
  //
  // FIELDS IS ALWAYS THE WHOLE CURVE. What the reactants are worth, what it
  // costs to pull them apart and what the products are worth are facts about
  // the bonds, true at any temperature — the reaction diagram does not stop
  // being the reaction's diagram because this world is not hot enough to walk
  // along it. (It used to go flat with motion, which said the chemistry itself
  // was somehow absent.)
  //
  // MOTION IS A STUB ON THE SHELF. Motion is what this world actually has, and
  // a cold world has one state at one energy — there is no hump in it, because
  // nothing climbs one. So it is drawn only across the flat reactant stretch,
  // and stops where the reaction would have begun.
  const cold = graphAlwaysFull ? false : !reactionCanStart();

  // Drawn at their TRUE kilojoules on the shared axis — no per-line zero shift,
  // because a shift is a different origin and two lines with different origins
  // cannot be read against each other.
  const fieldsPts = build(fieldsDrawnKJ, pyOne);

  // THE ACTIVATION ENERGY, THREE TIMES OVER. It is the height of the fields
  // bump, the depth of the motion dip, and the height of this dotted line above
  // the axis floor — one number, and on one linear scale all three come out the
  // same size on screen without being made to.
  //
  // The reading is whether the flat motion line clears it, and that is the same
  // statement as "the dip would not go below zero": a world with less motion
  // than the barrier cannot pay for it.
  const needKJ = drawnBarrierKJ() * reactionCurveGain();

  // WHAT THE MOTION LINE IS DRAWN AT, which while the gate holds is not what it
  // is. A world held below its reaction's own temperature must not be shown
  // with more motion than the barrier it is failing to clear — a red line above
  // the dotted one says "this should be going" about a world that is
  // deliberately inert, which is the clamp contradicting itself in public.
  //
  // So while the gate holds, the drawn motion is compressed to land the hottest
  // held temperature below the bar and every colder one in proportion. The
  // ordering survives, and the moment the gate lifts the compression is gone
  // and the line is true — which is also the only state in which the dip is
  // drawn, so SYMMETRY IS NEVER COMPROMISED: it is a flat stub that is nerfed,
  // never a curve.
  const shownMotionKJ = heldMotionKJ;

  const yM0 = pyOne(shownMotionKJ());

  // THE FULL-CURVE SWITCH ADDS A CURVE; IT DOES NOT MOVE THE LINE. While the
  // gate holds, the flat KE line is drawn compressed below the bar, and that
  // is where it has to stay whether or not the rest of the curve is being
  // shown — a tuning switch that relocated the reading beside it would make
  // every setting judged against it suspect. So the curve is hung off the same
  // baseline the stub uses, and the dip simply goes as far below the floor as
  // it goes. That IS the reading at a cold temperature: this world cannot pay
  // for the barrier, which is the same thing the flat line failing to clear
  // the dotted bar says.
  const heldDrop = belowStartTemp() ? shownMotionKJ() - motionDrawnKJ(0) : 0;
  const motionPts = cold
    ? [{ x: pxL, y: yM0 }, { x: px(0), y: yM0 }]
    : build(p => motionDrawnKJ(p) + heldDrop, pyOne);
  // PLACEMENT IS PER LINE; THE DROP IS SHARED — see fieldsDropOffset.
  //
  // Each line is placed by its own dial, so neither drags the other about. The
  // drop is the opposite: it is a size on the curve, and the total is a
  // constant, so the kJ the fields line ends below its start is the kJ the
  // motion line ends above its own. It is applied to both, upside down on
  // motion, and the mirror holds however far it is turned.
  //
  // The COLD STUB takes neither. That line's whole reading is whether it clears
  // the activation bar, and a dial that slid it would be setting the answer to the
  // question the picture is asking.
  const atP = [0, 0, 0.5, 1, 1];
  fieldsPts.forEach((pt, n) => { pt.y -= gH * fieldsDrawOffset(atP[n]); });
  if (!cold) motionPts.forEach((pt, n) => {
    pt.y -= gH * (reactionMotionStart() - fieldsDropOffset(atP[n]));
  });

  // `dash` makes a dotted line: the fields curve is dotted so it reads as a
  // different kind of thing from motion's solid one, not just a different colour.
  const stroke = (pts, col, glow, lw, blur, alpha, dash) => {
    graphCtx.save();
    clipToBand();
    if (dash) graphCtx.setLineDash(dash);
    graphCtx.globalAlpha = alpha;
    graphCtx.shadowBlur = LIGHT ? 0 : blur;
    graphCtx.shadowColor = glow;
    graphCtx.strokeStyle = col;
    graphCtx.lineWidth = lw;
    graphCtx.lineJoin = 'round';
    graphCtx.lineCap = 'round';
    graphCtx.beginPath();
    splineThrough(graphCtx, pts);
    graphCtx.stroke();
    graphCtx.restore();
  };
  // THE BAR THIS WORLD HAS TO CLEAR — the activation energy, in motion's own
  // red, on motion's own scale. Fixed: it is a property of the reaction's bonds
  // and does not move when the temperature does, so the flat line rises towards
  // it as the world is heated and the crossing is the thing to watch for.
  //
  // It runs exactly as far as the stub. Carried across the whole panel it read
  // as a threshold on the REACTION rather than on this world's motion, which is
  // the one thing it is not.
  {
    const yAct = pyOne(needKJ);
    graphCtx.save();
    graphCtx.strokeStyle = motionCol;
    graphCtx.globalAlpha = 0.75;
    graphCtx.lineWidth = 1.5;
    graphCtx.beginPath();
    graphCtx.moveTo(pxL, yAct);
    graphCtx.lineTo(px(0), yAct);
    graphCtx.stroke();
    graphCtx.globalAlpha = 0.85;
    graphCtx.fillStyle = motionCol;
    graphCtx.font = '700 7px Lexend, sans-serif';
    graphCtx.textAlign = 'left';
    // ABOVE OR BELOW THE BAR, PER REACTION. It used to be below always, on the
    // argument that above it would land on the fields curve — true when the
    // fields line ran low, and no longer true at the shipped exaggeration,
    // where the space under the bar is where the KE line is. Which side is
    // clear depends on the reaction's own numbers, so the reaction says:
    // `activationLabelAbove` for the two that need the room underneath.
    const above = !!currentReaction().activationLabelAbove;
    // 6px of clearance above, not 3: at 3 the caps were sitting on the line.
    graphCtx.textBaseline = above ? 'bottom' : 'top';
    graphCtx.fillText('ACTIVATION ENERGY', pxL, yAct + (above ? -6 : 3));
    graphCtx.restore();
  }

  // Fields underneath, so the motion line stays the one that reads first.
  const DOTS = FIELDS_LINE_DASH;
  // The wide, faint strokes are the glow; on white they read as a grey halo,
  // so light mode draws only the line itself.
  if (!LIGHT) stroke(fieldsPts, fieldsCol, fieldsCol, 6, 20, 0.22, DOTS);
  stroke(fieldsPts, fieldsCol, fieldsCol, 3, 8,  LIGHT ? 1 : 0.9,  DOTS);

  // THE ACTIVATION ENERGY ON THE FIELDS CURVE: the climb from the reactants'
  // fields up to the peak, as a textbook draws it. The same number as the red
  // bar above, read a different way: the peak is the reactants plus
  // `drawnBarrierKJ() x gain` (= needKJ), and the drawn offsets are the same at
  // p = 0 and p = 0.5, so this arrow and the bar's height above the floor are
  // one length on the one scale.
  {
    const x = fieldsPts[2].x, y0 = fieldsPts[1].y, y1 = fieldsPts[2].y;
    if (y0 - y1 > 14) {
      graphCtx.save();
      clipToBand();
      graphCtx.strokeStyle = fieldsCol;
      graphCtx.fillStyle = fieldsCol;
      // the reactants' level, carried along to under the peak
      graphCtx.globalAlpha = 0.45;
      graphCtx.lineWidth = 1;
      graphCtx.setLineDash([2, 3]);
      graphCtx.beginPath(); graphCtx.moveTo(fieldsPts[1].x, y0); graphCtx.lineTo(x, y0); graphCtx.stroke();
      graphCtx.setLineDash([]);
      // the climb, headed at both ends
      graphCtx.globalAlpha = 0.85;
      graphCtx.lineWidth = 1.5;
      const head = 4;
      graphCtx.beginPath(); graphCtx.moveTo(x, y0 - head); graphCtx.lineTo(x, y1 + head); graphCtx.stroke();
      for (const [y, dir] of [[y1, 1], [y0, -1]]) {
        graphCtx.beginPath();
        graphCtx.moveTo(x, y);
        graphCtx.lineTo(x - 3, y + dir * head);
        graphCtx.lineTo(x + 3, y + dir * head);
        graphCtx.closePath(); graphCtx.fill();
      }
      // Inside the hump, left of the arrow: the motion line is down in its
      // dip there, so the space is clear.
      graphCtx.font = '700 7px Lexend, sans-serif';
      graphCtx.textAlign = 'right';
      graphCtx.textBaseline = 'middle';
      graphCtx.fillText('ACTIVATION ENERGY', x - 6, y0 - (y0 - y1) * 0.35);
      graphCtx.restore();
    }
  }
  if (!LIGHT) {
    stroke(motionPts, motionCol, motionGlow, 8, 28, 0.25);
    stroke(motionPts, motionCol, motionGlow, 3, 10, 0.55);
  }
  stroke(motionPts, motionCol, motionGlow, LIGHT ? 2.5 : 1.5, 0, 1.0);

  // WHERE THE REACTION IS NOW: a dashed line down the panel, with a marker on
  // each curve. The curve no longer grows, so this is the only thing on the
  // graph that moves, and it has to be unmistakable. It goes BACKWARDS when a
  // product is knocked apart again, which it could not do while the line was a
  // record of the furthest the run had been.
  // THE MARKER FOLLOWS WHATEVER IS ON SCREEN. Scrubbing or replaying shows a
  // recorded frame, and the dashed line has to walk the axis with it — left
  // reading `progressNow` it stood still at the live value while the world
  // behind it ran backwards and forwards.
  const pShown = replayShownP != null ? replayShownP : progressNow;
  const mx = px(pShown);
  graphCtx.save();
  graphCtx.setLineDash([4, 4]);
  graphCtx.strokeStyle = LIGHT ? 'rgba(0,0,0,0.65)' : 'rgba(210,240,255,0.75)';
  graphCtx.lineWidth = 1.5;
  graphCtx.shadowBlur = LIGHT ? 0 : 8;
  graphCtx.shadowColor = 'rgba(160,220,255,0.7)';
  graphCtx.beginPath(); graphCtx.moveTo(mx, TOP); graphCtx.lineTo(mx, AXIS);
  graphCtx.stroke();
  graphCtx.restore();

  // EACH MARKER SITS ON ITS OWN LINE, EXACTLY. `splineYAt` evaluates the same
  // Hermite the renderer laid down, at the same x the dashed line is at, so
  // the dot is read off the drawn curve rather than computed alongside it.
  //
  // THIS IS A DELIBERATE TRADE and it is worth writing down, because the
  // markers used to do the opposite on purpose. They read the MEASURED energy,
  // so when the world departed from the diagram — a hot bond holding energy
  // the curve knows nothing about — the dot sat off the line and said so.
  // That reading is gone. What it cost in practice was that the dot sat beside
  // its curve most of the time, and with the drawn gain, offsets and drop all
  // in play the gap no longer meant what it used to: much of it was the
  // drawing, not the world. A marker whose only job is "you are here" is worth
  // more than one that is permanently off by an amount nobody can decompose.
  // The audit, the bars and the percentages all still report the measured
  // truth, which is where that question belongs.
  for (const [y, col, glow] of [
    [splineYAt(fieldsPts, mx), fieldsCol, fieldsCol],
    [splineYAt(motionPts, mx), motionCol, motionGlow]]) {
    graphCtx.save();
    clipToBand();
    graphCtx.shadowBlur = LIGHT ? 0 : 10;
    graphCtx.shadowColor = glow;
    graphCtx.fillStyle = col;
    graphCtx.beginPath(); graphCtx.arc(mx, y, 3.6, 0, Math.PI * 2); graphCtx.fill();
    graphCtx.restore();
  }
}
