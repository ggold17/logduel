/* classes.js: which class has its own review. A class's checks are only used when both players are that class. No page code.
   Each module gives: id (defaults to cls), cls, tab (its tab's name), T, FOR, textOf, talents(tree), SPELLS, cost (Mana or Energy), sheet(p), play(p), add([plays]), rows, slim(play), intro, log(play), advice(p, sheet, play). */
const Classes = (() => {
  const ALL = {}, H = typeof HunterStyles !== 'undefined' ? HunterStyles : require('./hunter-styles.js'), R = typeof Rogue !== 'undefined' ? Rogue : require('./rogue.js'), P = typeof Paladin !== 'undefined' ? Paladin : require('./paladin.js');
  for (const m of [...Object.values(H.SPECS), R, ...Object.values(P.SPECS)]) ALL[m.id || m.cls] = m;
  // Paladins have one review per spec, because a healer, a tank and a damage dealer have nothing in common to judge.
  // Hunters have one per style: weaving, at range, or in melee.
  const of = p => p?.cls === 'Paladin' ? P.of(p) : p?.cls === 'Hunter' ? H.of(p) : ALL[p?.cls] || null;
  // Two styles of one class can't share a review, but may still share the tab that explains spells and talents.
  const kin = (p, q) => { const a = of(p), b = of(q); return a && b && p.cls === q.cls && a.sheet === b.sheet ? a : null; };
  return { ALL, of, kin, both: (p, q) => { const m = p && q && p.cls === q.cls ? of(p) : null; return m && m === of(q) ? m : null; } };
})();
if (typeof module !== 'undefined') module.exports = Classes;
