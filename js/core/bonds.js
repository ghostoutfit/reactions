// ─── Bond types ───────────────────────────────────────────────────────────────
function bondType(id) { return BOND_TYPES[id] || BOND_TYPES[DEFAULT_BOND]; }

// The rows for a pair of elements, in either order.
function bondTypesFor(elA, elB) {
  const want = [elA, elB].slice().sort().join('');
  return Object.values(BOND_TYPES).filter(t => t.els.slice().sort().join('') === want);
}
// The row for a pair AT A GIVEN ORDER, which is the lookup the element-pair
// tables cannot do. Used by the Sandbox so a C=O is 745 kJ/mol and short while
// the C–O beside it in the same molecule is 358 and long.
function bondRowFor(elA, elB, order) {
  return bondTypesFor(elA, elB).find(t => t.order === order) || null;
}
function bondDFor(elA, elB, order) {
  const t = bondRowFor(elA, elB, order);
  return t ? t.D : bondEnergy(elA, elB);
}
function bondLenFor(elA, elB, order) {
  const t = bondRowFor(elA, elB, order);
  return bondLen(elA, elB) * (t ? t.lenMult : 1);
}
// A pair is promotable when the table holds MORE THAN ONE order for it — i.e.
// when the order is a real choice rather than a property of the pair. C–O is
// (single 358, double 799) and N–N is (single 163, triple 941). O=O has only
// the double in the table and so is never promoted: it is made one up front by
// BOND_ORDER, exactly as it was.
//
// Note the N–N skips straight from 1 to 3. Nothing here assumes the orders are
// consecutive — `bondUpgradeOrders` just hands back what the table actually
// holds, highest first, and the promotion takes the best one that fits.
function bondPromotable(elA, elB) {
  return bondTypesFor(elA, elB).length > 1;
}
function bondUpgradeOrders(elA, elB) {
  return bondTypesFor(elA, elB).map(t => t.order).sort((a, b) => b - a);
}

// The strongest bond ON OFFER in the One Bond list, which is what that tab's
// glow is normalised against — deliberately NOT BOND_ENERGY_MAX. That constant
// is the Reactions currency: `kjPerSim()` is defined in terms of it and every
// field brightness on the main tab is scaled by it, so moving it to 745 would
// silently re-denominate a tab nobody asked me to touch. One Bond must not clip
// (there, brightness is the reading), so it gets its own ceiling.
const BOND_SHOWN_MAX = Math.max(...Object.values(BOND_TYPES).map(t => t.D));

function bondShownMag(D) { return Math.pow(D / BOND_SHOWN_MAX, bondShownGamma); }

// ── Bond energy lookup ────────────────────────────────────────────────────────

// THE N-N IN THIS TABLE IS THE SINGLE, 163 — the one a hydrazine is built
// around, and the one a fragment with no shape of its own falls back to.
//
// N≡N IS 941 AND IT IS NOT IN THE TABLE ABOVE, on purpose. This table is
// where `BOND_ENERGY_MAX` comes from, and 941 would nearly double it —
// re-denominating `kjPerSim` and every field brightness in Reactions for the
// sake of one bond. The triple carries its own order instead, so every lookup
// goes through `bondDFor` into BOND_TYPES and finds the 941 there. The same
// division of labour the C=O's 799 already uses. Adding the 163 changes
// nothing about the maximum, which is still O=O's 495.
const BOND_ENERGY_MAX = Math.max(...Object.values(BOND_ENERGY));   // 495, O=O

function bondEnergy(elA, elB) {
  return BOND_ENERGY[[elA, elB].sort().join('-')] || 400;
}
