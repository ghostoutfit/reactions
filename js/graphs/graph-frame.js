function drawGraphFrame(title) {
  const W = graphCanvas.width, H = graphCanvas.height;
  const PADX = 12, TOP = 6, AXIS = H - 34, gH = AXIS - TOP;
  graphCtx.clearRect(0, 0, W, H);

  const LIGHT = document.body.classList.contains('screenshot-mode');
  const gridCol = LIGHT ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.06)';
  const axisCol = LIGHT ? 'rgba(0,0,0,0.55)' : 'rgba(0,200,255,0.35)';
  const textCol = LIGHT ? 'rgba(0,0,0,0.70)' : 'rgba(150,220,255,0.65)';
  const dimCol  = LIGHT ? 'rgba(0,0,0,0.42)' : 'rgba(150,220,255,0.38)';
  const motionCol   = LIGHT ? '#000'             : '#ff3a6e';
  // The field series takes the hot end of the lobe ramp, so the line and the
  // thing it measures are the same colour on screen.
  const fieldsCol   = LIGHT ? '#8a3fa8'          : '#c46cff';
  const motionGlow  = LIGHT ? 'rgba(0,0,0,0)'    : 'rgba(255,45,100,0.9)';

  // A SHELF BEFORE AND AFTER, which is what a reaction-coordinate diagram has.
  // The reaction itself occupies the middle 60% of the axis and the outer 20%
  // at each end is flat: the reactants sitting there before anything happens,
  // and the products sitting there after it is over. Without them the line
  // started and stopped against the frame, which reads as a graph that has
  // been cropped rather than a reaction that has a before and an after.
  const LEAD = 0.20;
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
  graphCtx.font = '700 8px Lexend, sans-serif';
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
  // 1.35 of headroom: `totalKJ` creeps above its spawn anchor as the ramp
  // delivers, and at 1.2 hydrazine's HIGH line reached 99.3% of the panel and
  // was one nudge from sitting flat on the ceiling.
  // At the graph's own 500 per atom, not the bars' 600: see GRAPH_FREE_ATOM.
  const free = curveFreeKJ * GRAPH_FREE_ATOM / SB_FREE_ATOM;
  return Math.max(1, Math.max(motionAtHigh, free) * 1.35);
}

// WHAT THE MOTION STUB IS DRAWN AT while the gate holds — see drawEnergyGraph,
// "what the motion line is drawn at". Out here so the bars can read it too.
const HELD_TOP = 0.55;        // the hottest held temperature, as a share of the bar
function heldMotionKJ() {
  if (!belowStartTemp()) return curveMotionKJ(0);
  const needKJ = drawnBarrierKJ() * reactionCurveGain();
  const rank = TEMP_RANK[reactionStartsAt()] || 3;
  const held = Math.max(1, rank - 1);                // the step below the gate
  const here = TEMP_LEVELS[tempLevel] || TEMP_LOW;
  const rel  = Math.min(1, (here / held) * (here / held));   // energy goes as T²
  return needKJ * HELD_TOP * rel;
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
