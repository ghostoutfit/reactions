// ─── Energy bar chart ─────────────────────────────────────────────────────────
// Fusion's panel, with its UI kept and its contents changed: two bars, never
// three, because there is nothing here to split "energy in fields" into — a
// bond's field is one thing. Units are kJ/mol, One Bond's scale, not keV.
//
// Full scale is the run's own total, so the two bars always fill the chart
// between them and you read one going up as the other comes down.
function fmtKJ(v) { return Math.round(v) + ' kJ/mol'; }

// WHAT THE CHART SHOWS, PER TAB.
//
// All three tabs read the same quantity in the same units — kJ/mol, One Bond's
// scale, 500 to a free atom — so the same panel serves all three and a bar of a
// given height means the same thing wherever you are. What changes is the full
// scale, and in each case it is the state the tab is actually measuring against:
//
//   One Bond   two free atoms, 1000. The pair's reading is an absolute height
//              on that scale, so the bar is full when they are apart and sits
//              down by the depth of whichever well you picked.
//   Sandbox    every atom in the scene free, 500 each. The bar is what the
//              scene holds now; the gap to the top is what the bonds have
//              discounted. It moves as you add atoms, which is right — the
//              ceiling IS the number of atoms.
//   Reactions  unchanged: the run's constant total, two bars sharing it.
//
// Only Reactions has a motion bar, because only Reactions has motion. The other
// two are static instruments — nothing moves unless you drag it — so a second
// bar there would be a permanent zero.
function barChartSpec() {
  const fieldsBar = v => ({ label: 'Energy in Fields', value: v,
                            color: FIELDS_COLOR, glow: FIELDS_GLOW, dashed: true });
  if (bondTab.on) {
    const work = bondWorkFraction(bondTab.sep, bondTab.r0);
    const D = bondTabD();
    return {
      bars: [fieldsBar(bondShownFor(D, work))],
      max: SEPARATED_TOTAL,
      title: 'Free atoms ' + fmtKJ(SEPARATED_TOTAL),
      note: '',
      noData: false,
    };
  }
  if (sandbox.on) {
    const n = sandbox.atoms.length;
    return {
      bars: [fieldsBar(n ? sbTotalEnergy() : 0)],
      max: Math.max(1, n * SB_FREE_ATOM),
      title: n ? '' : 'Nothing in the scene',
      note: '',
      noData: n === 0,
    };
  }
  const noData = world.bodies.length === 0;
  const mZero  = motionZeroKJ();
  if (!motionAxisSpansSpeeds) {
    const fKJ = noData ? 0 : fieldsKJ();
    const mKJ = noData ? 0 : barMotionKJ();
    return {
      bars: [
        { label: 'Energy of Motion', value: mKJ, max: barAxisTopKJ,
          color: MOTION_COLOR, glow: MOTION_GLOW },
        Object.assign(fieldsBar(fKJ), { max: barAxisTopKJ }),
      ],
      max: barAxisTopKJ,
      title: noData ? 'No particles' : 'Total Energy ' + fmtKJ(mKJ + fKJ),
      note: '',
      noData,
    };
  }
  return {
    bars: (() => {
      // The fields bar is drawn on the LINE GRAPH's fields axis, so a bar half
      // way up and a line half way up are the same reading. Its own max and
      // zero, because that range is nothing like the run's total.
      const fa = fieldsAxisRange();
      const fb = fieldsBar(noData ? 0 : Math.max(0, fieldsKJ() - fieldsZeroKJ - fa.lo));
      fb.max = Math.max(1, fa.hi - fa.lo);
      fb.axisLo = fa.lo;
      const ma = motionAxisRange();
      const mb = { label: 'Energy of Motion',
                   value: noData ? 0 : Math.max(0, motionKJ() - mZero - ma.lo),
                   color: MOTION_COLOR, glow: MOTION_GLOW };
      mb.max = Math.max(1, ma.hi - ma.lo);
      mb.axisLo = ma.lo;
      return [mb, fb];
    })(),
    // Full scale is anchored at spawn from the hottest this world can get, NOT
    // from the temperature it is at — see anchorBarScale. So the two bars no
    // longer fill the chart between them at Low or Med, and that gap is the
    // point: it is the room the heat has left to take.
    max: Math.max(1, barFullKJ - mZero - fieldsZeroKJ),
    title: noData ? 'No particles' : 'Total Energy ' + fmtKJ(totalKJ - mZero - fieldsZeroKJ),
    // Say that the zero is raised, in fusion's own voice for its "not to scale"
    // line. A distorted axis that does not admit it is a lie; one that does is a
    // magnifying glass.
    // With motion sharing fields' span the two bars add back up to the chart,
    // and reading one going up as the other comes down works again — which is
    // what the panel was for before fields was given a scale it could be read
    // on. The note only has something to confess in the other mode.
    note: noData ? '' : 'each bar on its own scale — fields matches the line graph',
    noData,
  };
}

function drawBarChart() {
  const c = barCtx;
  const W = BAR_PANEL_W, H = barChartCanvas.height;
  if (H < 2) return;
  c.clearRect(0, 0, W, H);
  const LIGHT = document.body.classList.contains('light-mode');

  c.save();
  // See-through on the Reactions tab, where it lies over the world.
  c.fillStyle = LIGHT ? (reactionsOn() ? 'rgba(255,255,255,0.88)' : '#fff')
                      : panelBg(reactionsOn() ? 0.6 : 0.88);
  c.fillRect(0, 0, W, H);

  // Left border glow
  c.save();
  c.shadowColor = LIGHT ? 'rgba(0,0,0,0)' : 'rgba(0,200,255,0.4)';
  c.shadowBlur = glowPx(12);
  c.strokeStyle = LIGHT ? 'rgba(0,0,0,0.20)' : 'rgba(0,180,255,0.25)';
  c.lineWidth   = 1;
  c.beginPath(); c.moveTo(0, 0); c.lineTo(0, H); c.stroke();
  c.restore();

  const spec = barChartSpec();
  const bars = spec.bars, noData = spec.noData;
  // LIGHT MODE KEEPS THE COLOUR CODE, darkened to read on white: motion red,
  // fields purple (the dashed one), the same pair the line graph and its key use.
  if (LIGHT) bars.forEach(b => {
    b.color = b.dashed ? LIGHT_FIELDS_COLOR : LIGHT_MOTION_COLOR;
    b.glow = 'rgba(0,0,0,0)';
  });

  // Layout — fusion's, with the kJ/mol axis gone. `yAxisW` is a plain gutter
  // now, not a column of numbers: each bar prints its own value on top of
  // itself, so reading one off the gridlines was the same figure a second time
  // and less exactly. titleH still leaves room for the title AND the note
  // under it, so the top gridline starts below both.
  const yAxisW = 10, padR = 10, labelH = 46, controlH = 8, titleH = 44;
  const chartH   = H - labelH - controlH - titleH;
  const baseline = H - labelH - controlH;
  const chartTop = titleH;
  const chartX   = yAxisW;
  const chartW   = W - yAxisW - padR;
  const maxVal   = spec.max;

  // Gridlines, five of them, with the axis labelled in kJ/mol
  c.save();
  for (let i = 0; i <= 5; i++) {
    const py = baseline - (i / 5) * chartH;
    const isBaseline = i === 0;
    c.strokeStyle = isBaseline
      ? (LIGHT ? 'rgba(0,0,0,0.55)' : 'rgba(0,200,255,0.7)')
      : (LIGHT ? 'rgba(0,0,0,0.15)' : 'rgba(0,200,255,0.2)');
    c.lineWidth = isBaseline ? 2 : 1.5;
    if (isBaseline) { c.shadowColor = LIGHT ? 'rgba(0,0,0,0)' : 'rgba(0,200,255,1)'; c.shadowBlur = glowPx(8); }
    else c.shadowBlur = glowPx(0);
    c.beginPath(); c.moveTo(0, py); c.lineTo(W, py); c.stroke();
    // The gridlines are KEPT and left unnumbered. They are what makes the two
    // bars comparable at a glance and what ties a bar's height to the line
    // graph's; the numbers down the side were the same quantity a third time,
    // read off less exactly than the figure printed on the bar itself.
  }
  c.restore();

  // A bar keeps the width it has in the two-bar layout however many there are,
  // so the single Fields bar on One Bond and the Sandbox is the same object as
  // the Fields bar on Reactions rather than a fat lone slab. One bar is centred
  // in the chart; two sit side by side as before.
  const barW   = chartW / 2;
  const groupX = chartX + (chartW - barW * bars.length) / 2;
  c.textAlign = 'center';

  bars.forEach((bar, i) => {
    const barPx  = Math.max(0, Math.min(1, bar.value / (bar.max || maxVal))) * chartH;
    const x      = groupX + i * barW + barW * 0.1;
    const bw     = barW * 0.8;
    const barTop = baseline - barPx;

    if (!noData && barPx > 0) {
      const r = Math.min(6, bw / 2, barPx / 2);

      c.save();                                   // dim fill
      c.fillStyle = bar.color; c.globalAlpha = 0.22;
      c.beginPath(); c.roundRect(x, barTop, bw, barPx, [r, r, 2, 2]); c.fill();
      c.restore();

      c.save();                                   // outer glow
      if (bar.dashed) c.setLineDash([5, 3]);
      c.shadowColor = bar.glow; c.shadowBlur = glowPx(22);
      c.strokeStyle = bar.color; c.lineWidth = 3; c.globalAlpha = 0.5;
      c.beginPath(); c.roundRect(x, barTop, bw, barPx, [r, r, 2, 2]); c.stroke();
      c.restore();

      c.save();                                   // crisp neon outline
      if (bar.dashed) c.setLineDash([5, 3]);
      c.shadowColor = bar.glow; c.shadowBlur = glowPx(6);
      c.strokeStyle = bar.color; c.lineWidth = 3;
      c.beginPath(); c.roundRect(x, barTop, bw, barPx, [r, r, 2, 2]); c.stroke();
      c.restore();

      c.save();                                   // value, always a whole number
      c.shadowColor = bar.glow; c.shadowBlur = glowPx(6);
      c.fillStyle = bar.color;
      c.font = 'bold 13px Inter, system-ui, sans-serif';
      const clipped = barTop < chartTop + 14;
      c.fillText(fmtKJ(bar.value), x + bw / 2, clipped ? chartTop + 14 : barTop - 5);
      c.restore();
    }

    // Label below the baseline, two lines, fusion's sizes
    c.save();
    c.shadowColor = bar.glow; c.shadowBlur = glowPx(6);
    c.fillStyle = bar.color;
    c.font = 'bold 16px Inter, system-ui, sans-serif';
    const words = bar.label.split(' ');
    c.fillText(words.slice(0, 2).join(' '), x + bw / 2, baseline + 20);
    c.fillText(words[2] || '',              x + bw / 2, baseline + 38);
    c.restore();
  });

  // Title: the total these two always add up to
  c.save();
  const tCol = LIGHT ? '#000' : 'rgba(0,200,255,0.75)';
  c.shadowColor = LIGHT ? 'rgba(0,0,0,0)' : tCol;
  c.shadowBlur = glowPx(14);
  c.fillStyle   = tCol;
  c.font        = 'bold 13px Inter, system-ui, sans-serif';
  c.textAlign   = 'center';
  c.fillText(spec.title, W / 2, 17);
  c.restore();

  if (spec.note) {
    c.save();
    c.fillStyle = LIGHT ? 'rgba(0,0,0,0.45)' : 'rgba(180,180,220,0.45)';
    c.font      = '9px Inter, system-ui, sans-serif';
    c.textAlign = 'center';
    c.fillText(spec.note, W / 2, 28);
    c.restore();
  }

  c.restore();
}

// The panel is on every tab now, and the scene is narrowed to leave its strip
// of canvas empty (see sceneW and syncWorldBox).
function syncBarPanel() {
  const panel = document.getElementById('barPanel');
  panel.style.display = barsVisible() ? '' : 'none';
  const tbH  = document.getElementById('toolbar').offsetHeight;
  const sbEl = document.getElementById('energyBar');
  // THE BARS DO NOT MOVE WHEN THE LINE GRAPH OPENS. The panel stops at the top
  // of the toggle's row, not at the top of the energy bar: that row is the same
  // height whether the graph is shown or not, so the bars keep their place and
  // the graph grows in beside them, into the empty column above the toggle.
  const sbH  = energyBarBaseH();
  panel.style.top    = tbH + 'px';
  panel.style.bottom = sbH + 'px';
  panel.style.width  = BAR_PANEL_W + 'px';
  // The energy bar's readout column is pinned to this same width, so the line
  // graph beside it ends exactly on the bar chart's left edge.
  document.documentElement.style.setProperty('--bar-panel-w', BAR_PANEL_W + 'px');
  barChartCanvas.width  = BAR_PANEL_W;
  barChartCanvas.height = Math.max(1, window.innerHeight - tbH - sbH);
}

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
