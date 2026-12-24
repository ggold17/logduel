const test = require('node:test'), assert = require('node:assert'), H = require('../src/hunter.js'), D = require('../src/hunter-data.js');
const cast = (key, t, begin = t) => ({ key, t, begin, id: 1, ap: 2726, target: 'Boss' });
const player = (o = {}) => ({ cls: 'Hunter', dur: 60000, casts: [], dmg: [], buffs: { 'Lone Wolf': { bands: [[0, 60000]] } }, debuffs: {}, deaths: [], gear: Object.assign([], { 15: { id: 11931 }, 17: { id: 2099, enchant: 'Scope (+7 Damage)' } }), tree: { 129660: 5, 137868: 3, 129647: 2 }, ...o });
test('every talent has a number, a tree and a text for each point', () => {
  assert.equal(H.T.size, 50); for (const t of H.T.values()) { assert.ok(t.tree && t.max >= 1 && (t.text.length === t.max || t.text.length === 1), t.name); assert.ok(Object.values(D.IDS).includes(t.name), t.name); }
  for (const n of Object.keys(H.FOR)) assert.ok(H.T.has(n), n);
});
test('talents are read by number, and unknown ones are kept apart', () => { const t = H.talents({ 129647: 2, 129668: 1, 5: 3 }); assert.equal(t.has('Resourcefulness'), 2); assert.equal(t.has('Trueshot Aura'), 1); assert.deepEqual(t.unknown, [[5, 3]]); assert.equal(H.talents(null), null); });
test('spell sizes follow the tooltip, attack power and talents', () => {
  const s = H.sheet(player({ casts: [cast('Arcane Shot (Rank 8)', 1000)] })), rap = s.rap, near = (a, b) => assert.ok(Math.abs(a - b) < .01, a + ' vs ' + b); assert.ok(rap > 1900 && rap < 1960);
  near(s.rows['Arcane Shot'].should, (196 + .105 * rap) * 1.15 * 1.05); near(s.rows['Serpent Sting'].should, (100 + .05 * rap) * 1.15 * 1.05 * 1.2); near(s.rows['Raptor Strike'].mana, 40); near(s.rows['Aimed Shot'].mana, 310); assert.equal(H.sheet(player()), null);
});
test('a good weave and a poor one are told apart', () => {
  const c = []; for (let i = 0; i < 6; i++) { const b = i * 8000; c.push(cast('Arcane Shot (Rank 8)', b), cast('Multi-Shot', b + 1900, b + 1500), cast('Auto Shot', b + 3000), cast('Raptor Strike (Rank 8)', b + 4300), cast('Wing Clip (Rank 3)', b + 4300), cast('Auto Shot', b + 7000)); }
  const g = H.weave(player({ casts: c })); assert.equal(g.trips.length, 6); assert.equal(g.early.length, 0); assert.equal(g.wait, 1300); assert.equal(g.bare.length, 0); assert.equal(g.lateCost, 0);
  const b = []; for (let i = 0; i < 6; i++) { const z = i * 12000; b.push(cast('Aimed Shot (Rank 6)', z + 1700, z), cast('Auto Shot', z + 2000), cast('Raptor Strike (Rank 8)', z + 5000), cast('Auto Shot', z + 8000)); }
  const w = H.weave(player({ casts: b, dmg: [{ key: 'Auto Shot', amt: 700, t: 1, target: 'Boss' }] })); assert.equal(w.slow.length, 6); assert.equal(w.wait, 3000); assert.equal(w.early.length, 6); assert.equal(w.bare.length, 6); assert.ok(w.lateCost > 0); assert.equal(H.weaves([w, g, null]).trips, 12); assert.equal(H.weave(player()), null);
});
test('losing Trueshot Aura while alive means it was someone else\'s', () => {
  const p = (bands, tree = { 129668: 1 }) => player({ tree, casts: [cast('Arcane Shot (Rank 8)', 1000)], buffs: { 'Trueshot Aura (Rank 5)': { bands } } }), said = q => H.advice(q, H.sheet(q), null).some(t => /own Trueshot/.test(t.title));
  assert.ok(said(p([[0, 20000]]))); assert.ok(!said(p([[0, 60000]]))); assert.ok(!said(p([[0, 20000]], { 129666: 5 })));
});
test("a top 100 compares weaving, and still reads baselines saved under the old name", () => {
  const Base = require('../src/base.js'), log = (tpm, multi) => ({ weave: { tpm, wait: 1500, early: .1, slow: .2, bare: 0, multi }, amt: 900, dur: 60000, cpm: 30, idle: .1, crit: .3, swaps: 1, ab: {}, buffs: {}, seq: [], gear: [] });
  const a = Base.aggregate([4, 4.5, 5, 5, 5.5, 6].map(x => log(x, .8))); assert.equal(a.play.n, 6); assert.equal(a.play.cls, "Hunter"); assert.equal(a.play.tpm.med, 5);
  const g = Base.goals({ ...log(2, .3), weave: { tpm: 2, wait: 2500, early: .5, slow: .5, bare: .3, multi: .3 } }, a).todo.map(t => t.title);
  for (const t of ['Weave into melee more often', 'Swing sooner after Auto Shot', 'Shoot before you walk in', 'Swap some Aimed Shots for Multi-Shot']) assert.ok(g.includes(t), t);
  assert.equal(Base.aggregate([1, 2].map(x => log(x, .8))).play, undefined);
});
