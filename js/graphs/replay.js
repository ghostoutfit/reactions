// ─── THE REPLAY ──────────────────────────────────────────────────────────────
//
// The moment the followed atom joins something or comes apart from it is the
// moment the whole feature is for, and at High it is over in two frames. So it
// is taken again, slowly and close up, the way a game shows you the goal: the
// sim holds, the clip runs at a quarter speed zoomed in on the atom, and then
// everything carries straight on from where it was.
//
// IT IS A RECORDING, NOT A RE-SIMULATION. Nothing here can rewind the physics —
// collisions are resolved in place and the scatter and the speed band both draw
// random numbers — so a ring buffer of frames is kept while an atom is being
// followed and the clip is played back out of it. Playback therefore cannot
// disagree with what happened, because it IS what happened.
//
// A frame is a shallow clone of every body, with its atoms cloned too because
// `applyForm` mutates their local coordinates while a bond closes. `els`,
// `bonds` and `electrons` are shared rather than copied: the first two are
// replaced wholesale when a body changes rather than edited, and the electrons
// are a picture that may as well go on living. Recording only happens while an
// atom is actually being followed, which is what keeps it free the rest of the
// time.
let replayOn       = true;    // the dev toggle
let replayRate     = 0.25;    // how fast the clip runs, x real time
let replayZoom     = 1.9;     // x the scene zoom, while it plays
// THE WORD "REPLAY" over the scene while a clip plays, so a held, zoomed-in
// world is never mistaken for the live one. Outlined Lexend, slowly fading in
// and out; see drawReplayBanner.
let replayBannerPx = 120;     // font size, px
let replayBlinkSec = 2.0;     // one full fade out and back in, s
// A JOIN IS USUALLY THE SECOND HALF OF SOMETHING. A followed oxygen goes free,
// then makes an OH, then makes a water — three moments inside a few seconds —
// and at 2.5 s the cooldown swallowed two of them. It is here to stop the sim
// replaying itself into a slideshow, not to pick which moment matters, so it is
// short enough now to let a sequence through.
let replayCooldown = 0.8;     // s of play before another one may trigger
// SHORT. The approach is interesting for about a quarter of a second; past that
// it is two particles travelling, which the sim shows all the time anyway.
const REPLAY_KEEP = 12;       // clips held for the reel
const REPLAY_PRE  = 0.28;     // s of clip before the moment
const REPLAY_POST = 0.35;     // ...and after it
// A MOMENT CAN BE MORE THAN ONE EVENT. Measured on a followed hydrogen: it met
// an oxygen to make an OH and that OH met its second hydrogen ONE FRAME LATER,
// and the post-roll — which returns early, because it is busy finishing the
// clip it has — never registered the second. So the replay showed the half of
// the reaction that had just happened and not the water that was the point of
// watching, which reads exactly like the atom never bonding at all. A run of
// events now extends the same clip rather than being dropped.
const REPLAY_RUN = 1.2;       // s a sequence may keep extending for

const replay = {
  frames: [],       // the ring: { t, cam, bodies }
  t: 0,             // the recording clock
  eventAt: null,    // the LAST moment of the sequence being caught
  eventStart: 0,    // ...and the first, which is where the clip begins
  clip: null,       // what the button replays
  clips: [],        // ...and every one so far, for the reel
  reel: false,      // cycling through them all
  reelAt: 0,
  playing: false,
  clock: 0,
  loop: false,      // the button's own mode: run it again and again
  holdUntil: 0,     // no new replay before here — see the cooldown
  partners: null,   // who the followed atom shared a body with last frame
  kind: null,       // 'break' or 'join': what the sequence being caught is
  lastKind: null,   // ...and what the last clip was, for the cooldown
  pending: null,    // { t, kind }: a moment of the other kind, caught next
};

// The camera during playback, in world coordinates, or null for the ordinary
// view. Everything that draws a world length reads the zoom through
// `drawZoom()`, so the close-up costs the renderer nothing.
let replayCam = null;
function drawZoom() { return replayCam ? sceneZoom * replayZoom : sceneZoom; }

// What the close-up actually shows, in world units — the same rectangle
// `drawWorld` clips to, solved back through the camera's transform. It is NOT
// clamped to the box: the camera is not either, so a moment near a wall shows
// the space past it. Used by the field heatmap, which has no reason to compute
// a lobe nobody can see.
function replayView() {
  const z = sceneZoom * replayZoom;
  const vw = sceneW() / z, vh = (world.h * sceneZoom) / z;
  return { x: replayCam.x - vw / 2, y: replayCam.y - vh / 2, w: vw, h: vh };
}

function replayFrameOf() {
  const t = followTarget();
  if (!t) return null;
  return {
    t: replay.t,
    cam: { x: t.x, y: t.y },
    // The run's total as it stood on this frame, so the bars can be read off
    // the clip without consulting a `totalKJ` that has moved since.
    total: totalKJ,
    p: reactionProgress(),
    bodies: world.bodies.map(b => {
      const c = Object.assign({}, b);
      c.atoms = b.atoms.map(a => Object.assign({}, a));
      return c;
    }),
  };
}

// WHO THE ATOM IS IN A BODY WITH. Not who it is BONDED to: a water finishing
// around an OH does not change that hydrogen's own bond at all, and "combines
// with other atoms" plainly includes it. The body's membership catches a join,
// a peel and a shatter with one test and no special cases.
function replayPartnersOf(t) {
  return t.body.atoms.map(a => a.uid).sort().join(',');
}

// BREAKS AND JOINS ARE SEPARATE MOMENTS. The atom's body getting bigger is a
// join; anything else that changes who it is with is a break.
function replayKindOf(now, was) {
  return now.split(',').length > was.split(',').length ? 'join' : 'break';
}

function recordReplay(dt) {
  if (!replayOn || !followOn || replay.playing) { replay.partners = null; return; }
  const t = followTarget();
  if (!t) { replay.frames.length = 0; replay.partners = null; return; }

  replay.t += dt;
  const f = replayFrameOf();
  if (f) replay.frames.push(f);
  // Keep only what a clip can use — the lead-in, a sequence at its longest, and
  // the post-roll after it.
  const keep = REPLAY_PRE + REPLAY_RUN + REPLAY_POST + 0.1;
  while (replay.frames.length > 1 && replay.t - replay.frames[0].t > keep) {
    replay.frames.shift();
  }

  const now = replayPartnersOf(t);
  const was = replay.partners;
  replay.partners = now;
  const changed = was !== null && now !== was;
  const kind = changed ? replayKindOf(now, was) : null;

  // A moment of the other kind cut the last clip short; it is caught now that
  // the clip has played, and the cooldown does not apply to it. Its frames are
  // still in the ring, which does not move while a clip plays.
  if (replay.pending && replay.eventAt === null) {
    replay.eventAt = replay.eventStart = replay.pending.t;
    replay.kind = replay.pending.kind;
    replay.pending = null;
  }

  // POST-ROLL. The moment is only half the clip; a replay that stops dead on
  // the frame the bond changed shows you the approach and not the result.
  if (replay.eventAt !== null) {
    // Still changing. An H meeting an O and that OH meeting its second H are
    // one thing to watch, not two, and they can land a single frame apart — so
    // the clip grows to hold the whole sequence and the camera settles on the
    // LAST of them, which is where the atoms have converged.
    //
    // ONLY THE SAME KIND EXTENDS IT. A break followed by a join is two moments
    // and gets two clips: the clip so far ends on the frame before the join,
    // and the join is caught as soon as it has played.
    if (changed && kind !== replay.kind) {
      const at = replay.eventAt, from = replay.eventStart;
      replay.eventAt = null;
      replay.pending = { t: replay.t, kind };
      startReplay(replay.frames.filter(x => x.t >= from - REPLAY_PRE && x.t < replay.t),
                  at, replay.kind);
      return;
    }
    if (changed && replay.t - replay.eventStart < REPLAY_RUN) {
      replay.eventAt = replay.t;
      return;
    }
    if (replay.t - replay.eventAt >= REPLAY_POST) {
      const at = replay.eventAt, from = replay.eventStart;
      replay.eventAt = null;
      startReplay(replay.frames.filter(x => x.t >= from - REPLAY_PRE), at, replay.kind);
    }
    return;
  }
  if (!changed) return;
  // One moment at a time — but only against a clip of the same kind. The
  // first join after a break is the next half of the story, not a repeat.
  if (replay.t < replay.holdUntil && kind === replay.lastKind) return;
  replay.eventAt = replay.t;
  replay.eventStart = replay.t;
  replay.kind = kind;
}

function startReplay(frames, eventAt, kind = null) {
  if (!frames || frames.length < 2) return;
  replay.lastKind = kind;
  // Where the atom is ON the frame it happens, not where it is now — see
  // replayCamAt. Falls back to the last frame if the moment is somehow not in
  // the clip, which cannot happen while the post-roll is what builds it.
  const at = frames.find(f => f.t >= eventAt) || frames[frames.length - 1];
  // ON THE TORUS, MOVE THE WORLD RATHER THAN THE CAMERA. A box with no edges
  // can be slid anywhere without changing anything about it, so the clip is
  // shifted to put the moment in the middle of the box. The close-up then sits
  // in the middle of a box it is entirely inside, and nothing is cut off at a
  // seam the camera happens to be looking over — which is the one thing a
  // pinned camera near an edge cannot avoid when the edges are real.
  const shift = toroidWorld
    ? { x: world.w / 2 - at.cam.x, y: world.h / 2 - at.cam.y }
    : null;
  replay.clip = { frames: frames.slice(), eventAt, shift, kind,
                  at: shift ? { x: world.w / 2, y: world.h / 2 }
                            : { x: at.cam.x, y: at.cam.y } };
  // KEPT, ALL OF THEM, so the run can be played back as a reel. Bounded, because
  // a long run at High is a lot of frames and each one holds every body in the
  // world; the oldest goes first, which is also the order you would stop caring.
  replay.clips.push(replay.clip);
  while (replay.clips.length > REPLAY_KEEP) replay.clips.shift();
  replay.playing = true;
  replay.clock = frames[0].t;
  // The button is dead until there is something to replay, and this is the one
  // moment that stops being true.
  syncReplayBtn();
}

// The button, and the loop. Replaying by hand does not touch the cooldown —
// that is there to stop the sim replaying itself every two seconds, and a
// press is not the sim doing anything.
function replayAgain() {
  if (!replay.clip) return;
  replay.playing = true;
  replay.clock = replay.clip.frames[0].t;
  syncReplayBtn();
}

// A CLIP BELONGS TO ONE ATOM IN ONE WORLD. Respawning, or picking a different
// atom, leaves a clip full of bodies that no longer exist and a uid that is not
// in any of them — which is not an empty replay, it is a replay of somebody
// else, with the atom graph quietly falling back to the world's because the
// atom it wants is nowhere in the frame. Measured exactly that before this
// existed: a clip of uids 63-89 played against a world holding 227-281.
function forgetReplay() {
  replay.frames.length = 0;
  replay.clips.length = 0;
  replay.reel = false;
  replay.reelAt = 0;
  replay.t = 0;
  replay.eventAt = null;
  replay.clip = null;
  replay.playing = false;
  replay.loop = false;
  replay.holdUntil = 0;
  replay.partners = null;
  replay.kind = replay.lastKind = null;
  replay.pending = null;
  replayCam = null;
  replayShown = null;
  replayShownP = null;
  if (typeof syncReplayBtn === 'function') syncReplayBtn();
}

function stopReplay() {
  replay.playing = false;
  replay.loop = false;
  replay.reel = false;
  replayCam = null;
  replayShown = null;          // the bars go back to the live world
  replayShownP = null;

  replay.holdUntil = replay.t + replayCooldown;
  syncReplayBtn();
}

// THE REEL: every moment this run has caught, one after another, round and
// round. Switching it off hands the world straight back — the sim was paused,
// not rewound, so there is nothing to catch up on and it carries on from the
// frame it stopped at.
function toggleReel() {
  if (replay.reel) { stopReplay(); return; }
  if (!replay.clips.length) return;
  // And the other way round from storyEnter: starting the reel hands the time
  // slider back to live, or the clip would play hidden behind the scrub view.
  if (story.scrub) storyLive();
  replay.reel = true;
  replay.loop = false;
  replay.reelAt = 0;
  replay.clip = replay.clips[0];
  replay.playing = true;
  replay.clock = replay.clip.frames[0].t;
  syncReplayBtn();
}

function reelNext() {
  replay.reelAt = (replay.reelAt + 1) % replay.clips.length;
  replay.clip = replay.clips[replay.reelAt];
  replay.clock = replay.clip.frames[0].t;
}

// THE CAMERA IS PINNED TO WHERE IT IS ABOUT TO HAPPEN, FROM THE FIRST FRAME.
//
// It tracked the followed atom first, and that is the wrong shot: a camera
// locked to a thing is a camera in which that thing never moves, so the one
// reading the clip exists to give — these two came together — was the only
// thing on screen you could not see. Everything else swept past it instead.
//
// So the point is taken ONCE, from the frame the moment happens on, and held
// for the whole clip. The pre-roll is then a still frame of the place it is
// going to happen, with both particles flying into it. That is the shot.
//
// NOT CLAMPED TO THE WALLS. It was, so that the close-up never showed anything
// outside the box — and the cost was that a moment happening near an edge was
// pushed off-centre by exactly the amount the clamp moved the camera, which is
// the moments where being centred matters most. The camera now goes where it
// happened, carries on as though the wall were not there, and whatever empty
// background comes with that is a fair price; the wall itself is still drawn,
// so it is obvious what you are looking past. The world is untouched either
// way — this is a camera, and it picks up exactly where it left off.
function replayCamAt(p) { return { x: p.x, y: p.y }; }

// Blend two recorded frames, when and only when they describe the same molecules
// — same count, same ids, same atoms in each. Anything else is a frame in which
// the world changed shape, and those are cut to rather than crossed.
function tweenBodies(A, B, u) {
  if (A.length !== B.length) return A;
  const out = [];
  for (let n = 0; n < A.length; n++) {
    const a = A[n], b = B[n];
    if (a.id !== b.id || a.atoms.length !== b.atoms.length) return A;
    const c = Object.assign({}, a);
    // SHORTEST WAY ROUND THE TORUS TOO. A molecule that crossed an edge between
    // two recorded frames is at x = 5 in one and x = w - 5 in the next, and a
    // straight blend sent it across the whole box for the frames in between —
    // a stray particle flashing up mid-clip. Measured over 13 clips before
    // this: 77 blended positions, up to 734 px from where it ever was.
    let dx = b.x - a.x, dy = b.y - a.y;
    if (toroidWorld) {
      if (Math.abs(dx) > world.w / 2) dx -= Math.sign(dx) * world.w;
      if (Math.abs(dy) > world.h / 2) dy -= Math.sign(dy) * world.h;
    }
    c.x = a.x + dx * u;
    c.y = a.y + dy * u;
    if (toroidWorld) {
      c.x = (c.x % world.w + world.w) % world.w;
      c.y = (c.y % world.h + world.h) % world.h;
    }
    // Shortest way round, so a molecule crossing +/-PI does not unwind.
    let d = b.angle - a.angle;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    c.angle = a.angle + d * u;
    c.flare = a.flare + (b.flare - a.flare) * u;
    c.atoms = a.atoms.map((at, i) => {
      const bt = b.atoms[i];
      if (!bt || bt.uid !== at.uid) return at;
      const q = Object.assign({}, at);
      q.lx = at.lx + (bt.lx - at.lx) * u;
      q.ly = at.ly + (bt.ly - at.ly) * u;
      return q;
    });
    out.push(c);
  }
  return out;
}

// Slide a recorded frame round the torus. The copies are shallow — only the
// position moves — and they are thrown away with the frame, so the ring buffer
// the clip was built from is never touched.
function shiftBodies(list, shift) {
  return list.map(b => {
    const c = Object.assign({}, b);
    c.x = ((b.x + shift.x) % world.w + world.w) % world.w;
    c.y = ((b.y + shift.y) % world.h + world.h) % world.h;
    return c;
  });
}

function stepReplay(dtWall) {
  const clip = replay.clip;
  if (!clip) { stopReplay(); return; }
  const frames = clip.frames;
  const end = frames[frames.length - 1].t;
  replay.clock += dtWall * Math.max(0.02, replayRate);
  if (replay.clock > end) {
    if (replay.reel) { reelNext(); return; }
    if (replay.loop) replay.clock = frames[0].t;
    else { stopReplay(); return; }
  }
  // THE IN-BETWEEN FRAMES ARE CALCULATED, which is what makes it slow motion
  // rather than a slideshow. At a quarter speed each recorded frame would
  // otherwise be held for four display frames and the molecules would step.
  //
  // Only POSITIONS are blended — body placement, body angle, and the atoms'
  // local coordinates while a bond is closing. Everything structural is taken
  // from the earlier of the two frames, because there is no honest way to blend
  // across the frame a molecule stopped being two molecules: bonds appear,
  // atoms change hands, electrons are rebuilt. So the blend runs everywhere
  // except over the single frame where that happens, which is the one place a
  // hard cut is the truthful picture.
  let a = frames[0], b = frames[0], u = 0;
  for (let n = 0; n < frames.length; n++) {
    if (frames[n].t <= replay.clock) { a = frames[n]; b = frames[n + 1] || frames[n]; }
    else break;
  }
  if (b !== a && b.t > a.t) u = Math.max(0, Math.min(1, (replay.clock - a.t) / (b.t - a.t)));

  const live = world.bodies;
  let shown = u > 0 ? tweenBodies(a.bodies, b.bodies, u) : a.bodies;
  if (clip.shift) shown = shiftBodies(shown, clip.shift);
  world.bodies = shown;

  /* THE BARS READ THIS FRAME. Left set after the swap is restored, because the
     bar chart is drawn by the caller a line later and has to see the frame too;
     stopReplay clears it. Structural things are taken from the EARLIER of the
     two frames while positions blend, so fields — which is bonds, not
     positions — steps exactly when the clip steps and never halfway through a
     bond appearing. The total is interpolated because it is a smooth quantity,
     not a structural one. */
  replayShown = shown;
  replayShownTotal = (b !== a && b.total != null && a.total != null)
    ? a.total + (b.total - a.total) * u
    : (a.total != null ? a.total : totalKJ);
  // Structural, like the bonds it is counted from, so it steps with the clip
  // rather than sliding between two frames that describe different molecules.
  replayShownP = a.p != null ? a.p : progressNow;

  // Recomputed each frame but from the SAME point, so the shot is still and
  // the clamp still answers to the zoom slider while a clip is looping.
  replayCam = replayCamAt(clip.at);
  drawWorld();
  replayCam = null;
  world.bodies = live;
}
