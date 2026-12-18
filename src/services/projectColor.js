// The colour a NEW project gets, now that the editor has no colour picker
// (removed on request). A project's colour is data — the dot beside its name,
// its band on the Gantt — so every new project being the same colour would
// make two projects indistinguishable. It takes the palette colour the
// workspace uses least, earliest in the palette on a tie: the first eight
// projects are all different, and after that the colours stay evenly spread.

export const PROJECT_COLORS = ['#6366f1', '#ec4899', '#10b981', '#f59e0b', '#8b5cf6', '#06b6d4', '#ef4444', '#3b82f6'];

export function nextProjectColor(projects = [], palette = PROJECT_COLORS) {
  if (!palette.length) return null;
  const uses = new Map(palette.map((c) => [c.toLowerCase(), 0]));
  for (const p of projects) {
    if (!p || p.deleted) continue;
    const c = String(p.color || '').toLowerCase();
    if (uses.has(c)) uses.set(c, uses.get(c) + 1);
  }
  let best = palette[0];
  let bestN = Infinity;
  for (const c of palette) {
    const n = uses.get(c.toLowerCase());
    if (n < bestN) { best = c; bestN = n; }
  }
  return best;
}
