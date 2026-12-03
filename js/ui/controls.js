// ─── Controls ─────────────────────────────────────────────────────────────────
document.getElementById('goBtn').addEventListener('click', () => {
  setRunning(!running);
});

document.getElementById('clearBtn').addEventListener('click', () => {
  setRunning(false);
  spawnWorld();
  logAction('Reset world');
});


// ── The reaction picker ──────────────────────────────────────────────────────
// Choosing a reaction writes its whole composition and respawns, so the world
// on screen always matches what the picker says. The dev panel's per-species
// dials are then put back in step with it, since they are a view of the same
// numbers and a stale slider is a lie about what the next NEW will spawn.
function fillReactionPick() {
  const sel = document.getElementById('reactionPick');
  if (!sel) return;
  sel.innerHTML = '';
  for (const [id, r] of Object.entries(REACTIONS)) {
    const o = document.createElement('option');
    o.value = id; o.textContent = r.label;
    sel.appendChild(o);
  }
  sel.value = reaction;
}

// The curve-gain dial shows the reaction you are on, for the same reason the
// composition dials do: it writes that reaction's own number, so left stale it
// would be a lie about the one on screen.
function syncCurveGainSlider() {
  const sl  = document.getElementById('devCurveGain');
  const val = document.getElementById('devCurveGainVal');
  const g = reactionCurveGain();
  if (sl)  sl.value = g;
  if (val) val.textContent = g.toFixed(2) + '\u00d7';
  // The drop dial is the same kind of thing and goes the same way.
  const ds = document.getElementById('devGFDelta');
  const dv = document.getElementById('devGFDeltaVal');
  const d = reactionFieldsDrop();
  if (ds) ds.value = d;
  if (dv) dv.textContent = d === 0 ? 'measured'
                         : (d > 0 ? '+' : '') + Math.round(d * 100) + '% of chart';
  const fs = document.getElementById('devGFStart');
  const fv = document.getElementById('devGFStartVal');
  const f0 = reactionFieldsStart();
  if (fs) fs.value = f0;
  if (fv) fv.textContent = (f0 > 0 ? '+' : '') + Math.round(f0 * 100) + '% of chart';
  // The motion placement is per reaction AND per temperature, so this runs on
  // a temperature press too — see setTemperature.
  const ms = document.getElementById('devGMStart');
  const mv = document.getElementById('devGMStartVal');
  const m = reactionMotionStart();
  if (ms) ms.value = m;
  if (mv) mv.textContent = (m > 0 ? '+' : '') + Math.round(m * 100) + '% of chart';
}

// The dev panel's composition dials, put back in step with `composition`. The
// panel builds itself in an IIFE and may not exist at all, so this reaches for
// the elements by id and does nothing if they are not there.
function syncCompositionSliders() {
  for (const key of Object.keys(composition)) {
    const sl  = document.getElementById('dev' + key);
    const val = document.getElementById('dev' + key + 'Val');
    if (sl)  sl.value = composition[key];
    if (val) val.textContent = String(composition[key]);
  }
}

// ── WHAT A REACTION STARTS WITH ─────────────────────────────────────────────
// The species its composition actually puts in the world. Read from
// `composition` rather than written out a second time, so a reaction cannot
// show one thing on its button and spawn another. Ammonia has ONE reactant and
// the other two have two; nothing here assumes a number, it just draws what is
// there.
//
// THE REACTION'S OWN `icon` GOES FIRST, because `composition` is keyed in table
// order and that is not the order the equation is written in: combustion's
// composition lists O2 before CH4 while its label reads "CH₄ + O₂", so the
// pictures came out backwards from the line of text directly under them.
function reactantsOf(id) {
  const c = REACTIONS[id].composition;
  const first = REACTIONS[id].icon;
  const rest = Object.keys(c).filter(k => c[k] > 0 && k !== first);
  return (c[first] > 0 ? [first] : []).concat(rest);
}

// One species canvas, registered with the toolbar loop so its electrons move.
function liveSpeciesCanvas(key, w, h) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  cv.style.display = 'block';
  LIVE_SPECIES_CANVASES.push({ cv, key });
  return cv;
}

// The reactants of `id` as pictures with a + between them, into `host`.
function fillReactantPics(host, id, w, h) {
  host.innerHTML = '';
  // Anything this host owned is no longer on screen, so it should stop being
  // drawn. Without this the loop would keep painting every menu it has ever
  // built, and the array would grow every time the menu opened.
  for (let i = LIVE_SPECIES_CANVASES.length - 1; i >= 0; i--) {
    if (!LIVE_SPECIES_CANVASES[i].cv.isConnected) LIVE_SPECIES_CANVASES.splice(i, 1);
  }
  reactantsOf(id).forEach((key, n) => {
    if (n) {
      const plus = document.createElement('span');
      plus.className = 'opt-plus';
      plus.textContent = '+';
      host.appendChild(plus);
    }
    host.appendChild(liveSpeciesCanvas(key, w, h));
  });
}

// ── The menu the big button drops ───────────────────────────────────────────
const REACTION_MENU_PIC = { w: 54, h: 40 };
const REACTION_BTN_PIC  = { w: 62, h: 46 };

function buildReactionMenu() {
  const menu = document.getElementById('reactionMenu');
  if (!menu) return;
  menu.innerHTML = '';
  for (const id of Object.keys(REACTIONS)) {
    const opt = document.createElement('div');
    opt.className = 'reaction-opt';
    opt.setAttribute('role', 'option');
    opt.setAttribute('aria-selected', String(id === reaction));
    opt.dataset.id = id;
    const pics = document.createElement('span');
    pics.className = 'opt-pics';
    opt.appendChild(pics);
    const lbl = document.createElement('span');
    lbl.textContent = REACTIONS[id].label;
    opt.appendChild(lbl);
    menu.appendChild(opt);
    fillReactantPics(pics, id, REACTION_MENU_PIC.w, REACTION_MENU_PIC.h);
  }
}

function reactionMenuOpen() {
  return document.getElementById('reactionMenu').style.display === 'flex';
}

function setReactionMenu(open) {
  const menu = document.getElementById('reactionMenu');
  const btn  = document.getElementById('newBtn');
  if (!menu || !btn) return;
  if (open) buildReactionMenu();
  menu.style.display = open ? 'flex' : 'none';
  btn.setAttribute('aria-expanded', String(open));
}

// The button's own face: the reactants, then the whole equation under them.
function syncReactionButton() {
  const host = document.getElementById('newBtnReactants');
  if (host) fillReactantPics(host, reaction, REACTION_BTN_PIC.w, REACTION_BTN_PIC.h);
  const lbl = document.getElementById('newBtnLabel');
  if (lbl) lbl.textContent = REACTIONS[reaction].label;
}

// ── THE BUTTON IS SIZED FOR ITS WIDEST REACTION, ONCE ───────────────────────
// Its face changes with the reaction and the faces are not the same width: two
// reactants and "CH₄ + O₂ → CO₂ + H₂O" come to 163 px where a one-reactant
// picture and "NH₃ → N₂ + H₂" come to 102. Left to itself the group shrank by
// reaction's single picture came to 102, dragging TEMP and AMOUNT with it —
// the toolbar rearranging itself because of a choice made inside one control.
//
// So every face is built once, measured, and the widest wins. MEASURED rather
// than written down as a number, so a reaction added later sizes the button
// itself instead of quietly overflowing it.
function sizeReactionButton() {
  const grp = document.getElementById('respawnGroup');
  const host = document.getElementById('newBtnReactants');
  const lbl = document.getElementById('newBtnLabel');
  if (!grp || !host || !lbl) return;
  grp.style.minWidth = '';
  let widest = 0;
  for (const id of Object.keys(REACTIONS)) {
    fillReactantPics(host, id, REACTION_BTN_PIC.w, REACTION_BTN_PIC.h);
    lbl.textContent = REACTIONS[id].label;
    widest = Math.max(widest, grp.getBoundingClientRect().width);
  }
  syncReactionButton();                       // put the real one back
  grp.style.minWidth = Math.ceil(widest) + 'px';
}

function setReaction(id, respawn = true) {
  if (!REACTIONS[id]) return;
  reaction = id;
  // EVERY REACTION ASKS FOR ITS OWN AMOUNT, because a unit is not a fixed size:
  // water's is 6 atoms and hydrazine's is 18, so the same x3 is three times the
  // world. They all name one, because as soon as ANY of them did, the ones that
  // did not were silently left on whatever the last reaction had set — picking
  // hydrazine and then water quietly shrank the water world to a third.
  const want = REACTIONS[id].amount;
  if (want != null && want !== reactantAmount) {
    reactantAmount = want;
    const sl = document.getElementById('amountSlider');
    if (sl) { sl.value = want; const v = document.getElementById('amountVal'); if (v) v.textContent = '\u00d7' + want; }
  }
  applyReactantAmount(false);          // the reaction's unit, taken reactantAmount times

  // A NEW REACTION STARTS COLD. Picking one is picking a new experiment, and
  // an experiment starts at the before — the calm Low the sim opens on, with
  // the heat something you then apply. Carrying the last run's HIGH over means
  // the new reaction is already going by the time you have read its equation.
  //
  // SET BEFORE THE SPAWN, and `tempCurrent` forced rather than left to ramp:
  // `spawnWorld` draws its launch speeds through `tempCurrent`, so a world
  // spawned while the ramp is still coming down is a world launched hot and
  // then slowed, which is not the same thing and anchors `totalKJ` to the
  // wrong number. This is the trap the diagnostics comment warns about, from
  // the other side.
  if (respawn) { setTemperature('low'); tempCurrent = TEMP_LOW; }

  const sel = document.getElementById('reactionPick');
  if (sel) sel.value = id;
  syncReactionButton();
  syncCompositionSliders();
  syncCurveGainSlider();
  // The rest of a run — the followed atom, the replay clips, the scrub
  // recording, the break and join counts, the temperature lock — is cleared by
  // `spawnWorld` itself, so a new reaction gets all of it for free.
  if (respawn) spawnWorld();
  logAction('Reaction: ' + id);
}

fillReactionPick();
setReaction(reaction, false);     // button and dials in step with the default
// After the fonts have settled, or the measurement is of the fallback face.
if (document.fonts && document.fonts.ready) document.fonts.ready.then(sizeReactionButton);
else sizeReactionButton();
document.getElementById('reactionPick').addEventListener('change', function () {
  setReaction(this.value);
});

// THE BUTTON IS THE PICKER, and it kept the respawn it always had: choosing
// the reaction already on screen gives you a fresh world of it, which is
// exactly what pressing NEW used to do. So nothing was lost by merging the
// two controls — one press, one decision.
document.getElementById('newBtn').addEventListener('click', e => {
  e.stopPropagation();
  setReactionMenu(!reactionMenuOpen());
});

document.getElementById('reactionMenu').addEventListener('click', e => {
  const opt = e.target.closest('.reaction-opt');
  if (!opt) return;
  e.stopPropagation();
  setReactionMenu(false);
  if (opt.dataset.id === reaction) { spawnWorld(); logAction('Respawned molecules'); }
  else setReaction(opt.dataset.id);
});

document.addEventListener('click', () => { if (reactionMenuOpen()) setReactionMenu(false); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && reactionMenuOpen()) setReactionMenu(false);
});


document.getElementById('showFields').addEventListener('change', function () {
  logAction('Energy in fields ' + (this.checked ? 'on' : 'off'));
});

document.getElementById('qualitySelect').addEventListener('change', function () {
  _applyQuality(this.value);
});

document.querySelectorAll('.temp-btn').forEach(btn => {
  btn.addEventListener('click', () => setTemperature(btn.dataset.temp));
});

// ─── THE TEMPERATURE LOCKS ONCE THE REACTION IS UNDER WAY ────────────────────
//
// Changing it mid-reaction puts the panel in a state nothing else accounts
// for: the drawn KE line is placed per temperature, the reaction's own heat
// show is referenced to its start temperature, and the scrub recording treats
// dropping below the gate as a thing that can only happen before the first
// break. All three are written for a run that picks a temperature and keeps
// it, which is also what a run IS — you set the conditions, then you watch.
//
// THE LOCK IS THE FIRST BREAK, not the press. Pressing HIGH and watching
// nothing happen is a legitimate thing to do and must stay undoable; it is
// the bond actually going that commits the run. RESET and a new reaction both
// respawn, which clears `breakCount` and opens the buttons again — that is
// the way back, and it is the honest one, because what it gives you is a new
// run rather than a changed one.
function syncTempButtons() {
  const lock = breakCount > 0;
  document.querySelectorAll('.temp-btn').forEach(b => { b.disabled = lock; });
}

// STRONG PRODUCTS IS ALWAYS ON NOW, and its switch is a dev checkbox rather
// than a toolbar button. It was measured at 100% hold on both reactions and
// 68% without it, so it is not a thing to be choosing between during a lesson —
// it is the behaviour, and the switch survives only so the two can be compared
// side by side. See `setStrongProducts`, called by the dev panel.
function setStrongProducts(on) {
  strongWater = on;
  // Whatever the products are already holding goes back to their motion as the
  // switch flips, rather than sitting in a field that can no longer be refilled
  // or released. The energy moves between the two bars; the total does not
  // change, which is the same contract returnFieldEnergy keeps everywhere else.
  if (strongWater) {
    for (const b of world.bodies) {
      if (!isProduct(b) || !(b.vib > 0)) continue;
      returnFieldEnergy(b, b.vib * doseUnit());
      b.vib = 0; b.vibN = 0;
    }
  }
  logAction('Strong products ' + (strongWater ? 'on' : 'off'));
}

// ── The amount slider ───────────────────────────────────────────────────────
(function bindAmount() {
  const sl  = document.getElementById('amountSlider');
  const val = document.getElementById('amountVal');
  if (!sl) return;
  sl.max = REACTANT_AMOUNT_MAX;
  sl.value = reactantAmount;
  val.textContent = '\u00d7' + reactantAmount;
  sl.addEventListener('input', () => {
    reactantAmount = parseInt(sl.value, 10);
    val.textContent = '\u00d7' + reactantAmount;
    applyReactantAmount();            // rewrites composition, syncs dev dials, respawns
    logAction('Amount \u00d7' + reactantAmount);
  });
})();

function setViewModeActive(targetBtn) {
  document.querySelectorAll('.awheel-item[data-view]').forEach(b =>
    b.classList.toggle('active', b === targetBtn));
}
document.querySelectorAll('.awheel-item[data-view]').forEach(btn => {
  btn.addEventListener('click', () => {
    viewMode = btn.dataset.view;
    setViewModeActive(btn);
    logAction('View: ' + btn.dataset.view);
  });
});

// Playback-speed slider: blue tick at 1.0, snaps when released nearby
// 15% towards the turtle. The world moves at the speed the physics says; this
// is the one dial that is openly about how fast it is comfortable to WATCH, and
// a scene you are following one atom through wants a little more time in it.
const PBSPEED_DEFAULT = 0.85;
const PBSPEED_SNAP = 0.10;
(function _posPbSpeedTick() {
  const sl = document.getElementById('playbackSpeed');
  const tick = document.getElementById('pbSpeedDefaultTick');
  if (!sl || !tick) return;
  const min = parseFloat(sl.min), max = parseFloat(sl.max);
  const frac = (PBSPEED_DEFAULT - min) / (max - min);
  tick.style.left = `calc(${frac * 100}% + ${(0.5 - frac) * 14}px)`;
})();
document.getElementById('playbackSpeed').addEventListener('change', function () {
  if (Math.abs(parseFloat(this.value) - PBSPEED_DEFAULT) < PBSPEED_SNAP) {
    this.value = PBSPEED_DEFAULT;
  }
});

// Energy graph show/hide. The key, the graph and the percentage appear together,
// each via its own `.visible` class (they are display:none by default).
const GRAPH_PARTS = ['energyGraphKey', 'energyGraphBox'];
// ON by default. It was off on the argument that the sim is the thing to look
// at; with the fields line now fitted to its own axis it is a reaction curve
// rather than a flat thing along the bottom, and it is worth arriving to.
let graphShown = true;

function setGraphShown(on) {
  graphShown = on;
  for (const id of GRAPH_PARTS) document.getElementById(id).classList.toggle('visible', on);
  document.getElementById('energyGraphToggle').innerHTML =
    (on ? 'HIDE' : 'SHOW') + ' LINE<br>GRAPH';
  // The canvas has no width while hidden, so re-measure once it is back
  if (on) resize();
  // Showing or hiding the graph changes the energy bar's height, which moves
  // the bottom wall. Without this the world keeps its old box and leaves a gap.
  restretchWorld();
  syncScrub();
}
function updateGraphBtn() { setGraphShown(graphShown); }

document.getElementById('energyGraphToggle').addEventListener('click', () => {
  setGraphShown(!graphShown);
});

// THE TOOLBAR SETTLES AFTER THE FIRST LAYOUT — its fonts arrive late and it
// grows 2 px — and the bar panel hangs off its bottom edge. Measured once at
// load, the panel kept the stale 184 until something else re-synced it, which
// was the first press of the graph toggle: the bars jumped 2 px on that press.
if (window.ResizeObserver) {
  new ResizeObserver(() => syncBarPanel()).observe(document.getElementById('toolbar'));
}

// ── Dragging the graph's top edge ───────────────────────────────────────────
// The energy bar is anchored to the bottom of the window, so a taller graph
// grows UPWARD and takes the room out of the scene. That is the same move
// showing the graph already makes, so it goes through the same two calls:
// `syncBarPanel` re-fits the bar chart beside it, and `restretchWorld` carries
// the molecules with the bottom wall rather than leaving them outside it.
function applyGraphHeight() {
  graphHeight = Math.max(GRAPH_H_MIN, Math.min(graphHMax(), Math.round(graphHeight)));
  resize();                       // sets both the CSS height and the canvas
  syncBarPanel();
  restretchWorld();
  drawEnergyGraph();
}
{
  const grip = document.getElementById('graphGrip');
  // The drag is tracked by a flag of our own, not by asking whether the pointer
  // is captured. Capture is what keeps the pointer answering to the grip once
  // it has left the 7px strip, which it does immediately — but it is a request
  // the browser can refuse, and a refusal would leave the grip dead rather
  // than merely jumpy.
  let dragging = false, startY = 0, startH = 0;
  grip.addEventListener('pointerdown', e => {
    dragging = true; startY = e.clientY; startH = graphHeight;
    try { grip.setPointerCapture(e.pointerId); } catch (_) {}
    grip.classList.add('dragging');
    e.preventDefault();
  });
  grip.addEventListener('pointermove', e => {
    if (!dragging) return;
    // Up is taller, so the delta is subtracted.
    graphHeight = startH + (startY - e.clientY);
    applyGraphHeight();
  });
  const end = e => {
    dragging = false;
    try { grip.releasePointerCapture(e.pointerId); } catch (_) {}
    grip.classList.remove('dragging');
  };
  grip.addEventListener('pointerup', end);
  grip.addEventListener('pointercancel', end);
  // A window that shrinks can leave the graph taller than the ceiling allows.
  window.addEventListener('resize', () => { if (graphShown) applyGraphHeight(); });
}

// ── The scrub bar ───────────────────────────────────────────────────────────
// Looked up per call rather than held in consts: `storyReset` runs from
// `spawnWorld`, which is reached during init before any const down here has
// been initialised, and a const read in its dead zone throws.
function syncScrubValue() {
  const bar = document.getElementById('scrubBar');
  if (bar) bar.value = Math.round(story.idx);
}

function syncScrub() {
  const row = document.getElementById('scrubRow');
  const bar = document.getElementById('scrubBar');
  const play = document.getElementById('scrubPlay');
  const live = document.getElementById('scrubLive');
  if (!row || !bar || !play || !live) return;
  const n = story.frames.length;
  // Reactions only, and only with the graph open, because it sits under it.
  row.classList.toggle('visible', reactionsOn() && graphShown);
  bar.max = Math.max(0, n - 1);
  bar.disabled = n < 2;
  play.disabled = n < 2;
  play.innerHTML = story.playing ? '&#10073;&#10073;' : '&#9654;';
  live.classList.toggle('on', story.scrub);
  live.disabled = !story.scrub;
  if (!story.scrub) bar.value = Math.max(0, n - 1); else syncScrubValue();
}

document.getElementById('scrubBar').addEventListener('input', (e) => {
  story.playing = false;
  storyEnter(+e.target.value);
});

document.getElementById('scrubPlay').addEventListener('click', () => {
  if (!story.frames.length) return;
  if (story.playing) { story.playing = false; syncScrub(); return; }
  // From the top if it is sitting at the end, which is what a second press of
  // a finished playback should obviously do.
  if (!story.scrub || story.idx >= story.frames.length - 1) storyEnter(0);
  story.playing = true;
  syncScrub();
});

document.getElementById('scrubLive').addEventListener('click', storyLive);

// THE BUTTON IS ONLY THERE WHEN IT CAN DO SOMETHING. It appears with FOLLOW ONE
// ATOM, since a clip is a clip of the followed atom and there is nothing to
// replay without one, and it is disabled until a moment has actually been
// caught. A press plays the last one; a second press while it is running sets
// it looping, which is the "over and over" — press again to stop.
function syncReplayBtn() {
  const on = !!(replayOn && followOn && !bondTab.on && !sandbox.on);
  const reel = document.getElementById('reelBtn');
  if (reel) {
    reel.disabled = !on || !replay.clips.length;
    reel.classList.toggle('active', replay.reel);
    reel.textContent = replay.reel ? 'STOP' : 'ALL ' + (replay.clips.length || '');
  }
  const loop = document.getElementById('loopBtn');
  if (loop) {
    loop.disabled = !on || !replay.clip;
    loop.classList.toggle('active', replay.loop);
    loop.textContent = replay.loop ? 'STOP' : 'LOCK';
  }
  // NOTHING TO REPLAY UNTIL AN ATOM IS BEING FOLLOWED. The clips are moments
  // in one atom's life — a join or a break it was part of — so until one is
  // picked the switch has no subject and is held greyed with the hint beside
  // it saying what to do. The hint takes the buttons' place rather than
  // sitting beside them, so the row is one thing or the other and the VISUALS
  // box does not change width (see #replayRow's min-width).
  const following = followOn && followUid !== 0;
  const box = document.getElementById('replayOnBox');
  if (box) {
    if (box.checked !== replayOn) box.checked = replayOn;
    box.disabled = !following;
  }
  const lab = document.getElementById('replayLabel');
  if (lab) lab.style.opacity = following ? '' : '0.4';
  const hint = document.getElementById('replayHint');
  if (hint) hint.style.display = following ? 'none' : '';
  // LOCK and ALL only exist once the replay is switched on and has something
  // to be about.
  const showBtns = following && replayOn;
  if (loop) loop.style.display = showBtns ? '' : 'none';
  if (reel) reel.style.display = showBtns ? '' : 'none';
  const row = document.getElementById('replayRow');
  if (row) row.style.opacity = followOn ? '' : '0.45';
}

document.getElementById('reelBtn').addEventListener('click', toggleReel);

// LOCK holds the last moment on screen, round and round, so it can be watched
// as many times as it takes. It is the loop that used to live only as a second
// press of REPLAY AGAIN, which is a thing nobody would find.
document.getElementById('loopBtn').addEventListener('click', () => {
  if (replay.loop) { stopReplay(); return; }
  if (!replay.clip) return;
  replay.reel = false;
  replay.loop = true;
  if (!replay.playing) replayAgain();
  syncReplayBtn();
});

const replayOnBox = document.getElementById('replayOnBox');
replayOnBox.checked = replayOn;
replayOnBox.addEventListener('change', () => {
  replayOn = replayOnBox.checked;
  if (!replayOn && replay.playing) stopReplay();
  syncReplayBtn();
});
