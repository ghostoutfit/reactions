# Reactions

A chemistry simulator for the classroom. Molecules collide, bonds break and
form, and the sim shows where the energy goes: **energy of motion** and
**energy in fields** (the glow between bonded atoms), as bars and as a line
graph along the reaction.

Three tabs:

- **One Bond**: pull two atoms apart or squeeze them together and watch the
  energy stored in the bond, with force arrows.
- **Reactions**: a box of reactants (H₂ + O₂, CH₄ + O₂, N₂H₄) at three
  temperatures, with the energy bars, the line graph, a scrub bar to replay the
  run, and an atom you can follow.
- **Sandbox**: build and break molecules by hand.

Live at **https://ghostoutfit.github.io/reactions/** (GitHub Pages, published
from `main`).

## Running it

There is no build step. Open `index.html` in a browser, either directly from
disk or through any static server (`npx serve .`).

Type **`dev`** anywhere on the page to open the dev panel: sliders for the
values being tuned by eye. Console diagnostics are on `window`: `runBarAudit()`,
`runBreakTests()`, `runPerfTest()`, `perfReport()`, `speedHistogram()`,
`energySplit()`, `fieldTest()`.

## Weak machines (Chromebooks)

Sims have crashed school Chromebooks, so `js/render/quality.js` errs towards
drawing less. In short:

- **Two start-up checks:**
  - a glow check, which tests the graphics chip; it is the bonds sim's test,
    so its Chromebook calibration carries over;
  - a draw check of this sim's own atoms.
  - The worse of the two sets the tier.
- **The tiers really differ.** Simple draws flat (no gradients, no
  `shadowBlur`) at 30 fps. Low goes further and shows a notice.
- **Hi-res and Detailed are removed from the menu** when the machine lands in
  Simple or Low.
- **Adaptive:** the tier steps down while running if frames take too long
  or arrive late.
- **No `backdrop-filter` anywhere.** A blur over the redrawing canvas costs
  the graphics chip every frame.

For a new Chromebook data point, open the live sim there and run
`runPerfTest()` in the console.

## Where things are

| You want to change… | Look in |
|---|---|
| The shared neon look (colours, Lexend, tabs, buttons, toggles, sliders, control boxes, the light/dark toggle) | `css/neon-ui.css` |
| This sim's layout (toolbar, energy bar, menus) and its light mode | `css/app.css` |
| The scrub bar (a reusable component) | `js/ui/scrub-bar.js` + `css/scrub-bar.css` |
| How energy in fields glows, for each tab side by side; the energy colours | `js/config/field-style.js` (drawing: `js/render/fields.js`) |
| The reaction types: equation, amounts, activation, per-reaction graph offsets | `js/config/reactions.js` |
| The line graph's knobs | `js/config/graph-tuning.js` |
| Elements, bond types, bond energies, the 600 kJ/mol free-atom level, molecule shapes | `js/config/elements.js` |
| Collisions, bond breaking, temperature | `js/core/physics.js`, `js/core/world.js` |
| Atoms re-forming into products | `js/core/recombination.js` |
| The energy bookkeeping (kJ/mol, what the bars count from) | `js/core/energy.js` |
| A tab's own behaviour | `js/tabs/one-bond.js`, `js/tabs/sandbox.js` (Reactions is the main world) |
| Quality tiers, the start-up checks, the adaptive controller | `js/render/quality.js` |

### The layout

```
index.html          markup only; links the CSS and loads the scripts in order
css/
  neon-ui.css       the look shared across the sims; copy it, don't fork it
  scrub-bar.css     the scrub bar component
  app.css           this sim only
js/
  config/           tuning and data, no behaviour: elements, field-style,
                    graph-tuning, reactions
  core/             the simulation: elements, bonds, world, physics,
                    recombination, energy
  render/           drawing the scene: canvas, quality (the tiers and the
                    weak-machine checks), fields (the glow), atoms, renderer
  graphs/           the energy displays: line graph and its curve, bar chart,
                    replay of a followed atom, the scrubbable story, atom graph
  ui/               controls, dev panel, themes, toolbar icons, action log,
                    the scrub bar component
  tabs/             One Bond and Sandbox
  diagnostics.js    the console functions above
  main.js           the main loop and start-up
tests/              browser tests (see below)
docs/notes.md       the design log: why things are the way they are
```

### How the scripts fit together

The scripts are plain `<script>` files, not modules, so the site runs from
disk with no build. They share one global scope, and **load order matters**:
it is the order of the `<script>` tags in `index.html`.

- Files under `config/` load first. They only declare values.
- Every other file defines functions and state, and may wire its own event
  listeners. Calling a function from another file is fine **inside** a
  function, since everything has loaded by the time it runs, but not at the
  top level of a file that loads before it.
- `main.js` loads last and starts everything.

A new file needs a `<script>` tag in the right place. The code comments are
long on purpose: most of them record a measurement or a decision that the
value next to them depends on. Read the comment before changing the value.

## Tests

```
npm install
npm test               # run them
npm run test:update    # accept an intended change, after reviewing the diff
```

The tests open the sim in Chrome with the random numbers seeded and the clock
driven by the test, so every run simulates and renders identically:

- **visual**: screenshots of each tab in key states, compared pixel for pixel
- **energy**: the seeded Reactions bar audit (every number must match, and
  energy must be conserved), Sandbox energies, One Bond readings
- **sandbox**: real mouse drags (rebuilding N₂H₄, dragging out of a button)
- **layout**: the toolbar height on each tab

Baseline screenshots are per platform (`-darwin.png`). On another OS, run
`npm run test:update` once to record that machine's baseline before relying
on the visual tests.

When a test fails after a change you meant to make, look at the diff images
in `tests/output/` before accepting it.
