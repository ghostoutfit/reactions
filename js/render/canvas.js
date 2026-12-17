// ─── Canvas ───────────────────────────────────────────────────────────────────
const canvas   = document.getElementById('canvas');
const ctx      = canvas.getContext('2d');
const graphCanvas = document.getElementById('energyGraph');
const graphCtx    = graphCanvas.getContext('2d');
// The energy bar chart's own canvas, over the right-hand strip. Declared here
// with the other canvases because `syncWorldBox` measures the panel's width
// when it places the walls, and that runs long before the drawing code.
// 224, down 30% from the 320 it was. The panel was sized around a kJ/mol axis
// down its left edge, and that axis is gone: the bars carry their own figures
// on top of them, so the column of numbers beside the gridlines was a second
// reading of the same quantity taking a sixth of the panel to say it.
const BAR_PANEL_W = 224;
const barChartCanvas = document.getElementById('barChartCanvas');
const barCtx         = barChartCanvas.getContext('2d');

// The canvas is the full window, but the chart's panel sits over its right-hand
// strip on every tab, so everything that places something in the SCENE — walls,
// the One Bond pair, where a sandbox molecule may be dropped — measures against
// this width rather than the canvas's own. Drawing that fills the whole canvas
// (the background, the field buffer) still uses canvas.width: the panel is
// painted over it.
//
// ON THE REACTIONS TAB THE GRAPHS SIT IN FRONT OF THE WORLD instead. The bars
// can be shown or hidden there (beside the line graph's button), and showing
// them must not shrink the world: the box keeps the full width and the bar
// panel lies over its right-hand strip, see-through. The other tabs have no
// such button and keep the bars beside the scene.
let barsShown = false;      // off by default, like the line graph
function barsVisible() { return barsShown || !reactionsOn(); }
function sceneW() { return Math.max(200, canvas.width - (reactionsOn() ? 0 : BAR_PANEL_W)); }

// ─── The camera, on the Reactions tab only ───────────────────────────────────
// ZOOMING OUT IS A CAMERA MOVE, NOT A SMALLER ATOM.
//
// The obvious way to see more of the world is to shrink ATOM_RADIUS, and the
// comment on that constant even invites it. It is the wrong way. ATOM_RADIUS
// scales bond lengths and shell radii because those are written as multiples of
// it, but the scene is also full of lengths that are not: WORLD_NUCLEON_R,
// SHELL_DOT_R, BOND_DOT_GLOW, every stroke width. Halve the atom and all of
// those stay put, so the nucleons grow relative to the atom they are inside and
// the glows swell into blobs. Worse, speed is in px/s: shrink the atoms and the
// molecules cross twice as many atom-widths a second, which is not a zoom, it
// is a heatwave.
//
// So nothing about an atom changes. The WORLD BOX gets bigger — `syncWorldBox`
// divides the visible band by the zoom to get its size in world units — and
// `drawWorld` puts a single ctx.scale on the whole scene. Every length in the
// renderer follows for free, because every one of them is now a world length
// being drawn through the same transform. LAUNCH_SPEED is untouched, so a
// molecule still covers the same ground per second in world units and covers
// proportionally less of the screen: the camera pulled back, nothing got hot.
//
// And because not one physics constant moves, `doseUnit`, `kjPerSim` and every
// break threshold read exactly as they did. The only things the zoom changes
// are the two it should: there is more room, and (see COMPOSITION_DEFAULT) more
// in it.
//
// Reactions only. The One Bond tab has its own zoom and the sandbox is laid out
// against the canvas, so both stay at 1 — `drawWorld` is the Reactions tab's
// draw and nothing else calls it.
let sceneZoom = 0.8;

// ─── Field heatmap buffers ────────────────────────────────────────────────────
// The field is accumulated as floats at low resolution, then colour-mapped once
// and blitted up to world size. There is no cache: every molecule moves every
// frame, so a cached composite could never be reused.
const fieldCanvas = document.createElement('canvas');
const fieldCtx    = fieldCanvas.getContext('2d');

let fieldW = 0, fieldH = 0;
let fieldAcc = null;    // Float32Array, the summed lobes
let fieldLoad = null;   // Float32Array, the same sum weighted by each bond's energy load
let fieldPix = null;    // Uint8ClampedArray behind fieldImg
let fieldImg = null;

// The quality tiers, the start-up checks and the adaptive controller are in
// js/render/quality.js.

function resize() {
  canvas.width   = window.innerWidth;
  canvas.height  = window.innerHeight;
  graphCanvas.width  = Math.max(1, graphCanvas.offsetWidth || (window.innerWidth - 112));
  // The CSS height and the backing store are set together, here and nowhere
  // else. Left to the stylesheet alone the element stayed at its original
  // height while the canvas drew at another, which is a squashed graph.
  graphCanvas.style.height = graphHeight + 'px';
  graphCanvas.height = graphHeight;
}

// HOW TALL THE LINE GRAPH IS, dragged by its own top edge. It is not a dev
// slider: a teacher wants the curve bigger mid-lesson, and the thing to grab
// is the edge that moves.
//
// The ceiling is a share of the WINDOW, not a constant, because the energy bar
// grows upward into the scene — past about half the window there is no world
// left to react in. The floor is the height it shipped at.
const GRAPH_H_MIN = 110;          // the floor, and the height it first shipped at
// 20% above the floor. The floor is still the floor — the grip drags back down
// to it — this is only where the graph opens.
let graphHeight = Math.round(GRAPH_H_MIN * 1.2);
function graphHMax() { return Math.max(GRAPH_H_MIN, Math.round(window.innerHeight * 0.52)); }
resize();
// Re-fit the walled box to the band between the toolbar and the energy bar,
// carrying the molecules with it so nothing is left outside a wall or stacked
// on top of something else. Needed whenever that band changes height — a window
// resize, or showing/hiding the line graph, which makes the energy bar taller
// or shorter.
function restretchWorld() {
  const { oldW, oldH } = syncWorldBox();
  if (oldW <= 0 || oldH <= 0) return;
  // Unchanged within half a pixel: leave every molecule exactly where it is.
  // Rescaling by a ratio of 1 still rounds, and still clamps anything a hair
  // past a wall, which nudges a run for no reason.
  if (Math.abs(world.w - oldW) < 0.5 && Math.abs(world.h - oldH) < 0.5) return;
  for (const b of world.bodies) {
    b.x = Math.min(world.w - b.radius, Math.max(b.radius, b.x * world.w / oldW));
    b.y = Math.min(world.h - b.radius, Math.max(b.radius, b.y * world.h / oldH));
  }
}

window.addEventListener('resize', () => {
  resize();
  document.getElementById('energyBar').classList.add('visible');
  restretchWorld();
  // The snapshot column is sized against the canvas, so it has to be re-fitted
  // too. Declared later in the file; guard for the call that fires during load.
  if (typeof syncSnapPanel === 'function') syncSnapPanel();
  // A narrower canvas can run the sandbox out of room, so the ADD buttons are
  // re-tested against the new size. Declared later; guard the load-time call.
  if (typeof sbSyncAddButtons === 'function') sbSyncAddButtons();
  // The chart's canvas is sized against the window too, and on the two static
  // tabs nothing else would repaint it until the next interaction.
  if (typeof drawBarChart === 'function') drawBarChart();
});
