// ─── Elements, bonds and the energy scale ─────────────────────────────────────
// The chemistry the sim is built on: which elements exist and how they look,
// the bond types with their energies (kJ/mol), the free-atom level every
// energy is counted from, and the shapes of the molecules.
//
// Species (what can be spawned) and the reactions themselves are in
// config/reactions.js.

// ── Elements ──────────────────────────────────────────────────────────────────

// ATOM_RADIUS is the drawn radius of one hydrogen atom. Nearly all the scene
// geometry — bond lengths, outlines, icon scaling — is expressed as a multiple
// of it, so bumping it here scales the whole scene.
const ATOM_RADIUS = 30;

// rScale ≈ van der Waals radius relative to hydrogen (H 1.20 Å, O 1.52 Å).
// No charge here: the field view draws bonds, not charges, so a partial charge
// per atom would be a number nothing reads. The charge-attraction work will
// want electronegativity (H 2.20, O 3.44) rather than a hand-set q.
// `light` is the same hue for LIGHT MODE, dark enough to read on white: each
// is at least 3:1 against it, the WCAG floor for graphics. The dark-mode
// colours are tuned for black and several vanish on white (hydrogen's grey,
// carbon's yellow). Read through `elemRgb`, never `.rgb` directly.
const ELEMENTS = {
  H:  { label: 'H',  rgb: '185,192,205', light: '84,96,116',  rScale: 1.00 },   // grey
  O:  { label: 'O',  rgb: '232,56,47',   light: '200,32,32',  rScale: 1.27 },   // red
  He: { label: 'He', rgb: '127,219,232', light: '0,124,144',  rScale: 1.17 },   // pale cyan — noble
  // CARBON IS YELLOW, and yellow can draw itself.
  //
  // It was CPK black, and black needed a pile of machinery no other element
  // here wants: a filled body to have somewhere to be black at all, a separate
  // `ink` so its shell and electrons were not black-on-black, and then that ink
  // split three ways. A light colour needs none of it. Carbon is now an
  // ordinary element in this table — one colour, used for everything — and the
  // three ink functions below all fall through to it.
  //
  // `layer` stays. Carbon is the centre of everything it is in, so it is always
  // the one with neighbours overlapping it, and the layer sort is what keeps a
  // C–O reading as a carbon in front of an oxygen rather than a blend of the
  // two. That was never about the colour being dark.
  //
  // `body` is gone, and with it `drawAtomBody` has no element to draw. The
  // function stays, dormant, because it is the general answer for any element
  // darker than the background and the next one may want it; its dev slider
  // does not, because a control that moves nothing is worse than no control.
  C:  { label: 'C',  rgb: '255,238,0', light: '150,112,0', rScale: 1.42, layer: 1 },   // #ffee00
  // NITROGEN IS LIGHT BLUE, and it is the centre of an ammonia the way carbon
  // is the centre of a methane, so it takes the same `layer`: three hydrogens
  // overlap it and the sort is what keeps it reading as a nitrogen in front of
  // them rather than a blend. Deliberately bluer and paler than helium's cyan,
  // which is the only other cool colour in the table.
  N:  { label: 'N',  rgb: '125,180,255', light: '30,90,200', rScale: 1.29, layer: 1 },   // 1.55 A vdW
};

const DEFAULT_ELEMENT = 'H';

// Centre-to-centre bond length, as a fraction of the two atoms' radii summed:
// < 1 so bonded atoms visibly overlap the way a space-filling model does.
const BOND_OVERLAP = 0.72;

// ── Bond types ────────────────────────────────────────────────────────────────

// The tables above are keyed by an ELEMENT PAIR, sorted — one entry per pair,
// so a pair has exactly one energy, one length and one order. That held while
// every pair in the sim had only one bond worth drawing, and it stops holding
// the moment carbon arrives: **C–O and C=O are the same two elements**. Nothing
// keyed by `[a,b].sort()` can tell them apart.
//
// So the One Bond tab now picks a bond TYPE, not a pair. Each type carries its
// own order, its own dissociation energy and its own length, and that is what
// the tab reads. The element-pair tables are untouched and still serve the
// Reactions and Sandbox tabs, which have no carbon in them: those tabs model
// molecules that form and break by collision, and adding an element there is a
// much bigger piece of work than adding a row here.
//
// C=O IS 799, WHICH IS CO2'S OWN. It was briefly 745, the general carbonyl,
// while carbonic acid was the molecule that had one. Carbonic acid is gone and
// CO2 is the only thing here with a C=O, so the table carries CO2's number:
// methane's combustion reads -808 against a real -802.5 at 799, and -700 at
// 745. If a carbonyl ever comes back it needs its own row, not this one.
//
// `lenMult` multiplies the length `bondLen` gives for the pair. The three
// original types sit at 1 so they are pixel-for-pixel what they were. A double
// bond is genuinely shorter than its single — C–O is 1.43 Å and C=O is 1.23 —
// and that ratio IS the reading when both are in the same list: 0.86.
const BOND_TYPES = {
  'H-H': { els: ['H', 'H'], order: 1, D: 436, lenMult: 1,    label: 'H – H' },
  'O=O': { els: ['O', 'O'], order: 2, D: 495, lenMult: 1,    label: 'O = O' },
  'O-H': { els: ['O', 'H'], order: 1, D: 463, lenMult: 1,    label: 'O – H' },
  'C-O': { els: ['C', 'O'], order: 1, D: 358, lenMult: 1,    label: 'C – O' },
  'C=O': { els: ['C', 'O'], order: 2, D: 799, lenMult: 0.86, label: 'C = O' },
  'C-H': { els: ['C', 'H'], order: 1, D: 413, lenMult: 1,    label: 'C – H' },
  'N-H': { els: ['N', 'H'], order: 1, D: 391, lenMult: 1,    label: 'N – H' },
  // THE WEAKEST BOND IN THE SIM, and the reason hydrazine comes apart at all:
  // 163 kJ/mol, less than half an N-H and a sixth of the triple the same two
  // atoms make when they are free to. A molecule built around one is a molecule
  // holding a loose thread, which is the whole of why N2H4 decomposes where
  // ammonia will not.
  'N-N': { els: ['N', 'N'], order: 1, D: 163, lenMult: 1,    label: 'N – N' },
  // THE STRONGEST BOND IN THE SIM, and a TRIPLE — the first one here. A real
  // N≡N is 1.10 A against an N-N single's 1.45, so it is much the shortest
  // thing on this list for its atoms: 0.76.
  'N#N': { els: ['N', 'N'], order: 3, D: 941, lenMult: 0.76, label: 'N ≡ N' },
};

const DEFAULT_BOND = 'H-H';

// ── Bond energies and the free-atom level ─────────────────────────────────────

// Bond dissociation energies, kJ/mol. Brightness is scaled by these, so O=O sits
// slightly above H–H. Break mode will want exactly this table to decide what an
// impact is strong enough to pull apart.
// 'C-O' is the SINGLE here. The double lives in BOND_TYPES, which is the only
// table that can hold both — see there.
//
// BOND_ENERGY_MAX is the strongest bond IN THIS TABLE, and it is derived rather
// than written down so the two can never drift apart. It is the Reactions
// currency — `kjPerSim()` is defined in terms of it — and the C=O must stay out
// of it: deriving from this table and not from BOND_TYPES is what guarantees
// that. (It was a literal 498 while that happened to be O=O's number, which is
// exactly the kind of agreement that quietly stops being true.)
const BOND_ENERGY = { 'H-H': 436, 'H-O': 463, 'O-O': 495, 'C-O': 358, 'C-H': 413,
                      'H-N': 391, 'N-N': 163 };

// What a free atom carries on its own, kJ/mol, so that a pair fully apart reads
// 1200 and a bonded one reads 1200 - D. One Bond set this scale; the Sandbox and
// the Reactions bar chart both read in it, so it lives here with the energies
// rather than inside any one tab.
//
// 600, NOT 500. At 500 a CO2 read -98 in the Sandbox: three atoms are 1500 and
// its two C=O hold 1598. The zero is arbitrary — only changes in energy are
// physical — but energy in fields below zero is not a thing, and 600 clears
// the deepest molecule here with room (CO2 +202, N2 +259).
const SB_FREE_ATOM = 600;

// ── Molecule shapes ───────────────────────────────────────────────────────────

// Water's bend, as water actually is. Both the sandbox's snap and makeBody's
// bent triatomic use it, so there is one angle, not two.
const H2O_ANGLE = 104.5 * Math.PI / 180;

// Methane's bond angle, flattened. A real CH4 is tetrahedral at 109.47 and
// that number cannot be drawn on a plane: four directions from one centre, all
// equal, is 90 in 2D and nothing else. So the sim draws the honest 2D answer —
// a cross — rather than a squashed perspective view that would have two bonds
// looking shorter than the other two for no reason the model knows about.
// (The generic ">= 3 neighbours share the circle evenly" rule in sbSnapMolecule
// already produces exactly this, so there is no methane special case anywhere.)
const CH4_ANGLE = Math.PI / 2;

// AMMONIA'S FAN, AND THE GAP ITS LONE PAIR SITS IN.
//
// A real NH3 is trigonal pyramidal, three bonds at 107 degrees with the lone
// pair above them; the pyramid is exactly as undrawable on a plane as
// methane's tetrahedron. The generic rule for a centre with three neighbours
// shares the circle evenly, which would give 120 each and leave the lone pair
// nowhere to be — and on an ammonia the lone pair is the whole Lewis reading,
// the thing that makes it a base and the thing that squeezes the hydrogens
// below 120 in the first place.
//
// So the three bonds keep their real 107 and are drawn as a FAN: they span
// 214 degrees and leave 146 open, and the lone pair goes in the gap. That is
// the honest 2D projection of the pyramid seen from the side, and it reads as
// a Lewis structure rather than as a propeller.
const NH3_ANGLE = 107 * Math.PI / 180;
