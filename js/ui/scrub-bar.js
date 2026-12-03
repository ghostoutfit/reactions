// ─── Scrub bar ────────────────────────────────────────────────────────────────
// A timeline control, the same one fission uses: a play/pause button, the neon
// range slider (styled by neon-ui.css), a LIVE button, and a frame counter.
// It knows nothing about what is being scrubbed. The sim owns the frames and
// tells the bar where things stand; the bar reports what the user did.
//
//   const bar = createScrubBar({
//     row, slider, play, live, counter,       // elements; live and counter optional
//     onScrub(index) {},                      // dragged to a frame
//     onPlay() {},                            // play/pause pressed
//     onLive() {},                            // LIVE pressed
//   });
//   bar.update({ frames, index, playing, scrubbing, visible });
//   bar.setIndex(index);                      // cheap: just the thumb and counter
//
// Styles: css/scrub-bar.css (.scrub-row, .scrub-btn, .scrub-live, .scrub-counter).

function createScrubBar({ row, slider, play, live, counter, onScrub, onPlay, onLive }) {
  const state = { frames: 0, index: 0, playing: false, scrubbing: false, visible: true };

  slider.addEventListener('input', () => onScrub && onScrub(+slider.value));
  play.addEventListener('click', () => onPlay && onPlay());
  if (live) live.addEventListener('click', () => onLive && onLive());

  // The frame counter, as fission writes it: nothing before the first frame,
  // the running frame while playing, "n / total" while parked part-way, and
  // the total once at the end.
  function drawCounter() {
    if (!counter) return;
    const v = Math.round(state.index), tot = Math.max(0, state.frames - 1);
    counter.textContent = !state.visible || v <= 0 ? ''
      : state.playing ? String(v)
      : v >= tot ? String(tot)
      : v + ' / ' + tot;
  }

  function setIndex(index) {
    state.index = index;
    slider.value = Math.round(index);
    drawCounter();
  }

  function update(next) {
    Object.assign(state, next);
    const n = state.frames;
    row.classList.toggle('visible', state.visible);
    slider.max = Math.max(0, n - 1);
    slider.disabled = n < 2;
    play.disabled = n < 2;
    play.innerHTML = state.playing ? '&#10073;&#10073;' : '&#9654;';
    if (live) {
      live.classList.toggle('on', state.scrubbing);
      live.disabled = !state.scrubbing;
    }
    // Live, the thumb sits at the newest frame; scrubbing, wherever the sim is.
    setIndex(state.scrubbing ? state.index : Math.max(0, n - 1));
  }

  return { update, setIndex };
}
