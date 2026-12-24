/* classes.js: which class has its own review. A class's checks are only used when both players are that class. No page code.
   Each module gives: cls, tab (its tab's name), T, FOR, textOf, talents(tree), SPELLS, cost (Mana or Energy), sheet(p), play(p), add([plays]), rows, slim(play), intro, log(play), advice(p, sheet, play). */
const Classes = (() => {
  const ALL = {}, H = typeof Hunter !== 'undefined' ? Hunter : require('./hunter.js'), R = typeof Rogue !== 'undefined' ? Rogue : require('./rogue.js');
  for (const m of [H, R]) ALL[m.cls] = m;
  const of = p => ALL[p?.cls] || null;
  return { ALL, of, both: (p, q) => p && q && p.cls === q.cls ? of(p) : null };
})();
if (typeof module !== 'undefined') module.exports = Classes;
