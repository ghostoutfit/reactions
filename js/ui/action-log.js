// ── Action log (for bug reports) ─────────────────────────────────────────────
const actionLog = [];
function logAction(msg) {
  actionLog.push(msg);
  if (actionLog.length > 25) actionLog.shift();
}
