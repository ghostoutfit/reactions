// ─── THE BARS' NUMBERS ───────────────────────────────────────────────────────
//
// FIELDS IS THE BONDS, EXACTLY: `fieldsKJ()`, printed as it is. It used to be
// printed less the bar axis's floor, which put it 607 low on hydrogen and 2,721
// high on methane — a number that came from the bonds and then did not say so.
//
// MOTION'S STARTING POINT IS A CHOICE; ITS CHANGES ARE NOT. Nobody can check
// how much motion a world "has" — the number is on no scale a student knows —
// so it is set where the picture puts it: the motion number starts at the same
// ratio to the fields number as the KE line's start is to the fields line's on
// the graph. From there it moves by exactly what fields gives up or takes,
// kJ for kJ, which is the one thing about it that is not arbitrary: the two
// always add to the same total.
//
// The start reads the reactants' NOMINAL fields (`curveReactKJ`, fixed at
// spawn) and the drawn line, so like the line it does not reroll on RESET, and
// it moves to its new place the moment a temperature is pressed.
//
// BUT NEVER LESS THAN THE CLIMB A RUN ACTUALLY MAKES, wherever the reaction can
// run. Motion pays for every bond that breaks, so a bar that starts below the
// climb hits zero part way up and stops paying — the total stops being a total.
//
// THE CLIMB IS ONE PRODUCT BOND SHORT OF EVERY ATOM FREE. The first product
// bond forms before the last reactant bond goes, so the fields peak stops that
// bond short of all-free. Measured, 30 hydrazine runs: the peak never passed
// 4,790 = 5,181 less one N-H (391); methane's peaked at 7,463 = 7,926 less one
// O-H (463). Floored at all-free instead, hydrazine's MED bar stood 5,672
// against fields' 3,819 where the graph has them level; at this floor it is
// as close to level as it can be without running out. A run that does come
// fully apart is clamped at zero for that last bond's worth — none of the 30
// did. The bar otherwise follows the graph: `fromStart` wins wherever it is
// already above the floor, which is every HIGH.
function weakestProductBondKJ() {
  let least = Infinity;
  for (const k of currentReaction().products || []) {
    const els = JOIN_STEPS[k];
    if (!els) continue;
    for (const bd of moleculeBonds(els)) {
      const a = els[bd[0]], c = els[bd[1]];
      least = Math.min(least, bd[2] ? bondDFor(a, c, bd[2]) : bondEnergy(a, c));
    }
  }
  return isFinite(least) ? least : 0;
}
function barMotionStartKJ() {
  const s = graphStartShares();
  // Scales with fields: at 600 per atom fields is bigger, and motion grows by
  // the same factor so the two bars keep the line graph's ratio at the start.
  const fromStart = curveReactKJ * Math.max(0, s.m) / Math.max(1e-6, s.f);
  if (belowStartTemp()) return fromStart;      // the gate holds: no hump to pay for
  const climb = Math.max(0, curveFreeKJ - curveReactKJ - weakestProductBondKJ());
  return Math.max(fromStart, climb);
}
function barMotionKJ() {
  return Math.max(0, barMotionStartKJ() + curveReactKJ - fieldsKJ());
}

// ONE SCALE FOR BOTH BARS, so the taller bar is the bigger number. Fixed at
// spawn and tall enough for anything the run can show at any temperature:
// fields at its peak (every atom free), or motion at its most (the hottest
// setting, with the products made).
let barAxisTopKJ = 1;
function anchorBarAxis() {
  const save = { L: tempLevel, T: tempTarget, C: tempCurrent };
  let most = curveFreeKJ;
  for (const level of Object.keys(TEMP_LEVELS)) {
    tempLevel = level; tempTarget = tempCurrent = TEMP_LEVELS[level];
    most = Math.max(most,
      barMotionStartKJ() + curveReactKJ - Math.min(curveReactKJ, curveProductKJ));
  }
  tempLevel = save.L; tempTarget = save.T; tempCurrent = save.C;
  barAxisTopKJ = Math.max(1, most * 1.1);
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
  const DOTS = [0, 6];   // zero-length dashes with round caps draw as dots
  stroke(fieldsPts, fieldsCol, fieldsCol, 6, 20, 0.22, DOTS);
  stroke(fieldsPts, fieldsCol, fieldsCol, 3, 8,  0.9,  DOTS);
  stroke(motionPts, motionCol, motionGlow, 8, 28, 0.25);
  stroke(motionPts, motionCol, motionGlow, 3, 10, 0.55);
  stroke(motionPts, motionCol, motionGlow, 1.5, 0, 1.0);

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
