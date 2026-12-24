/* talents.js: reads a log's talent numbers into names. Every class with a data file uses it. No page code. */
const Talents = {
  from({ TALENTS, IDS }, trees) {
    const T = new Map(TALENTS.map(([name, tree, max, text]) => [name, { name, tree: trees[tree], max, text }]));
    // tree: {talent number: points}. unknown holds the numbers that aren't in the list.
    function read(tree) {
      if (!tree) return null; const pts = {}, unknown = []; let total = 0;
      for (const [id, n] of Object.entries(tree)) { total += n; const t = T.get(IDS[id]); if (t) pts[t.name] = Math.min(t.max, (pts[t.name] || 0) + n); else unknown.push([+id, n]); }
      return { pts, unknown, total, has: n => pts[n] || 0 };
    }
    return { T, IDS, read, textOf: (name, n) => { const t = T.get(name); return t.text[Math.min(Math.max(n, 1), t.text.length) - 1]; } };
  },
  // The share of the logged attack power that comes from the main hand: 14 x its average hit / its normalised speed. The rule and the dagger and one-hand speeds come from the WoWSims Forever evidence note EV-0086. The others are Classic's, checked against a real Hunter log.
  NORM: { 0: 2.8, 1: 2.4, 2: 3.3, D: 1.7 },
  fromWeapon(w, flat = 0) { return Math.floor(14 * ((w[0] + w[1]) / 2 + flat) / Talents.NORM[w[3]]); }
};
if (typeof module !== 'undefined') module.exports = Talents;
