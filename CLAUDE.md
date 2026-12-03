# Working on reactions

Start with **README.md**: what the sim is, where each part lives, how the
scripts load, and how to run the tests. **docs/notes.md** is the long design
log. Search it for a name before changing a tuned value; most values there
come with the measurement behind them.

## Rules for this repo

- **Commit and push only when asked.** `main` is what GitHub Pages serves, so
  larger work goes on a branch until the user has seen it.
- **Run `npm test` before calling a change done.** A visual or numeric diff
  that was intended gets accepted with `npm run test:update`, and only after
  looking at the diff images in `tests/output/`.
- **Don't break the Reactions graphs.** The line graph and bars were tuned by
  eye, reaction by reaction. After touching anything energy-related, the seeded
  bar audit in `tests/energy.spec.js` must still pass: line values unchanged
  unless the change is meant to move them, and drift 0.
- **The energy rules:** energy in fields comes from the bonds and is never
  adjusted. The starting amount of energy of motion is arbitrary, chosen so
  the picture reads. Changes in motion must mirror changes in fields exactly
  (conservation).
- **Tuned values go in `js/config/`**, with a dev-panel slider while they are
  being dialled in. Hard-code them once the right value is found.
- **Load order is the `<script>` order in index.html.** A top-level statement
  can only use what has loaded before it. Start-up code belongs in `main.js`.
- **Shared look goes in `css/neon-ui.css`** and stays free of anything
  reactions-specific, so the other sims (nucleus, bonds, fission, valence, ...)
  can copy it.
- **Keep layout landmarks fixed:** buttons are sized for their widest label,
  toolbar heights don't change between states, and toggling a control never
  shifts its neighbours.
- **Record new decisions in docs/notes.md**, with the measurement that
  justified them.
