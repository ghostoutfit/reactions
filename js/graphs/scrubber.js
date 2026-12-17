// ═══ THE WHOLE REACTION, SCRUBBABLE ═════════════════════════════════════════
//
// The replay clips are a second or two around one moment. This is the other
// thing you want to look at again: the run itself, from the temperature that
// set it off to the products, on a bar you can drag.
//
// WHERE IT STARTS AND STOPS is not "when recording was switched on" — it is the
// reaction's own two ends. Recording begins at the press that LIFTS THE GATE,
// because that press is the cause of everything that follows; it keeps only the
// last STORY_PAD seconds before the first bond actually goes, because the gap
// between pressing and the first break is dead air of no fixed length; and it
// stops STORY_PAD seconds after the last product forms. What is left is the
// reaction and a breath either side of it.
//
// SAMPLED AT STORY_HZ, not every frame. A run is tens of seconds where a clip
// is two, and the frames hold a clone of every body; at 30 Hz a 30-second run
// is about 900 frames, which is the same order as the clip buffer already
// carries. Scrubbing does not need more resolution than the eye does.
const STORY_PAD = 2;      // seconds kept before the first break and after the end
const STORY_HZ  = 30;     // samples a second

// ENOUGH IS NOT ALL. The bar used to arrive only when the LAST product formed,
// and the last product is the slowest thing in the run: the reaction is
// visibly over at about three quarters, and then one straggler takes as long
// again to find its partner — measured in **Recombination**, half the products
// at 19-22 s and all of them at 66. Waiting for that to hand over the scrub bar
// means waiting out the dullest part of the run to be allowed to replay the
// interesting part.
//
// So the bar is released once this share of the product bonds has formed.
//
// RELEASED IS NOT FINISHED. Recording used to stop at the release, so a run
// left going until every product had formed could not be scrubbed to the end
// it had plainly reached. It now carries on past the release — the bar
// growing as it goes — until the LAST product forms, plus the same STORY_PAD
// tail. A straggler that never finds its partner is capped at STORY_TAIL_MAX
// past the release, so a world left running does not record forever.
const STORY_ENOUGH = 0.75;   // share of the product bonds that releases the bar
const STORY_TAIL_MAX = 90;   // seconds recorded past the release, at most

// THE LEAD IS RECORDED BEFORE THE PRESS, which is the only place it can come
// from. It used to be the dead air between lifting the gate and the first bond
// going — and at HIGH there is barely any: the first break lands a fifth of a
// second after the press, so the bar opened with the reaction already under
// way and there was nothing level to scrub across.
//
// So the rolling window runs while the world is still cold, and the gate press
// no longer starts the recording — it just happens partway along one already
// in progress. What that buys is a stretch of FLAT KE before the heat goes in,
// which is the thing worth being able to park on: the line is level, the bar
// is above it, and nothing has happened yet.
const STORY_LEAD = 3.5;      // seconds kept before the first break

const story = {
  frames: [], t: 0, acc: 0,
  recording: false, done: false, released: false,
  firstBreak: null, complete: null, finished: null,
  scrub: false, playing: false, idx: 0,
};

function storyFrameNow() {
  return {
    t: story.t,
    total: totalKJ,
    // Recorded, not recomputed: reactionProgress() reads globals that have
    // since moved on — `recombLatched` is true now and was false then, which
    // would rescale the whole left half of the axis under a scrubbed frame.
    p: reactionProgress(),
    bodies: world.bodies.map(b => {
      const c = Object.assign({}, b);
      c.atoms = b.atoms.map(a => Object.assign({}, a));
      return c;
    }),
  };
}

function storyReset() {
  story.frames.length = 0;
  story.t = 0; story.acc = 0;
  story.recording = false; story.done = false; story.released = false;
  story.firstBreak = null; story.complete = null; story.finished = null;
  story.scrub = false; story.playing = false; story.idx = 0;
  replayShown = null; replayShownP = null;
  if (typeof syncScrub === 'function') syncScrub();
}

function recordStory(dt) {
  if (story.done || story.scrub) return;

  // BELOW THE GATE IT STILL RECORDS, as a rolling window — that is where the
  // lead comes from, and a cold world holding still is exactly the level
  // stretch the bar wants to open on. Nothing accumulates: until the first
  // bond goes, the trim below keeps only the last STORY_LEAD seconds, so a
  // world left sitting cold for ten minutes costs the same 105 frames as one
  // left for ten seconds.
  //
  // It no longer throws the recording away on dropping below the gate either.
  // That reset existed because recording STARTED at the press, so being below
  // it meant a run that never began; now the cold stretch is the thing being
  // collected, and the only reset is a new world.
  if (!story.recording) {
    story.recording = true;
    story.t = 0; story.acc = 0;
    story.frames.length = 0;
  }

  story.t += dt;
  story.acc += dt;
  const step = 1 / STORY_HZ;
  const had = story.frames.length;
  while (story.acc >= step) { story.acc -= step; story.frames.push(storyFrameNow()); }

  if (story.firstBreak === null && breakCount > 0) story.firstBreak = story.t;

  // Before anything has broken this is a rolling window, so however long the
  // world sits cold and however long it then takes to catch, the recording
  // opens STORY_LEAD seconds before the first break.
  if (story.firstBreak === null) {
    while (story.frames.length > 1 && story.frames[0].t < story.t - STORY_LEAD) story.frames.shift();
  }

  // `reactionProgress` is two halves with ALL ATOMS FREE pinned at 0.5, so the
  // share of the PRODUCTS made is the right half of it — not the whole.
  const p = reactionProgress();
  if (story.complete === null && p >= 0.5 + 0.5 * STORY_ENOUGH) story.complete = story.t;
  if (story.finished === null && p >= 1 - 1e-9) story.finished = story.t;
  if (!story.released && story.complete !== null && story.t > story.complete + STORY_PAD) {
    story.released = true;
    syncScrub();
  }
  if (story.released &&
      ((story.finished !== null && story.t > story.finished + STORY_PAD) ||
       story.t > story.complete + STORY_PAD + STORY_TAIL_MAX)) {
    story.recording = false;
    story.done = true;
  }
  // Past the release the bar is live, so it grows with every frame recorded.
  if (story.released && story.frames.length !== had) syncScrub();
}

// Draw one recorded frame. The same swap the replay uses, so the bar chart and
// the percentages follow the frame too — see `energyBodies`.
function storyShow(i) {
  const n = story.frames.length;
  if (!n) return;
  const f = story.frames[Math.max(0, Math.min(n - 1, Math.round(i)))];
  const live = world.bodies;
  world.bodies = f.bodies;
  replayShown = f.bodies;
  replayShownTotal = f.total;
  replayShownP = f.p != null ? f.p : progressNow;
  drawWorld();
  world.bodies = live;
}

function storyEnter(i) {
  if (!story.frames.length) return;
  // Taking the time slider stops a replay clip, as its own Stop would. The
  // scrub view draws ahead of the replay in the main loop, so a clip left
  // running kept its REPLAY banner blinking over the scrubbed frames.
  if (replay.playing) stopReplay();
  story.scrub = true;
  story.idx = Math.max(0, Math.min(story.frames.length - 1, i));
  syncScrub();
}

function storyLive() {
  story.scrub = false;
  story.playing = false;
  replayShown = null;
  replayShownP = null;
  syncScrub();
}

// ── The scrub bar ───────────────────────────────────────────────────────────
// The control itself is js/ui/scrub-bar.js; this is the reactions tab driving
// it from the story. Created on first use rather than at load: `storyReset`
// runs from `spawnWorld`, which is reached during start-up.
function storyScrubBar() {
  return storyScrubBar.bar || (storyScrubBar.bar = createScrubBar({
    row:     document.getElementById('scrubRow'),
    slider:  document.getElementById('scrubBar'),
    play:    document.getElementById('scrubPlay'),
    live:    document.getElementById('scrubLive'),
    counter: document.getElementById('frameCounter'),
    onScrub(i) { story.playing = false; storyEnter(i); },
    onPlay() {
      if (!story.frames.length) return;
      if (story.playing) { story.playing = false; syncScrub(); return; }
      // From the top if it is sitting at the end, which is what a second press
      // of a finished playback should obviously do.
      if (!story.scrub || story.idx >= story.frames.length - 1) storyEnter(0);
      if (replay.playing) stopReplay();       // as storyEnter does
      story.playing = true;
      syncScrub();
    },
    onLive: storyLive,
  }));
}
function syncScrubValue() { storyScrubBar().setIndex(story.idx); }
function syncScrub() {
  storyScrubBar().update({
    frames: story.frames.length, index: story.idx,
    playing: story.playing, scrubbing: story.scrub,
    // Reactions only. It stays with the line graph hidden: the run is still
    // worth scrubbing without the curve.
    visible: reactionsOn(),
  });
}
