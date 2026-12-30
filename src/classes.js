/* classes.js: which class has its own review. A class's checks are only used when both players are that class. No page code.
   Each module gives: id (defaults to cls), cls, tab (its tab's name), T, FOR, textOf, talents(tree), SPELLS, cost (Mana or Energy), sheet(p), play(p), add([plays]), rows, slim(play), intro, log(play), advice(p, sheet, play). */
const Classes = (() => {
  const ALL = {}, H = typeof Hunter !== 'undefined' ? Hunter : require('./hunter.js'), R = typeof Rogue !== 'undefined' ? Rogue : require('./rogue.js'), P = typeof Paladin !== 'undefined' ? Paladin : require('./paladin.js');
  for (const m of [H, R, ...Object.values(P.SPECS)]) ALL[m.id || m.cls] = m;
  // Paladins have one review per spec, because a healer, a tank and a damage dealer have nothing in common to judge.
  const of = p => p?.cls === 'Paladin' ? P.of(p) : ALL[p?.cls] || null;
  return { ALL, of, both: (p, q) => { const m = p && q && p.cls === q.cls ? of(p) : null; return m && m === of(q) ? m : null; } };
})();
if (typeof module !== 'undefined') module.exports = Classes;
