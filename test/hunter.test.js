const test = require('node:test'), assert = require('node:assert'), H = require('../src/hunter.js'), D = require('../src/hunter-data.js');
const cast = (key, t, begin = t) => ({ key, t, begin, id: 1, ap: 2726, target: 'Boss', auto: key === 'Auto Shot' });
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
  // Aimed Shot with Raptor Strike ready, a slow walk in, and Arcane Shot never fired first.
  const b = []; for (let i = 0; i < 5; i++) { const z = i * 12000; b.push(cast('Aimed Shot (Rank 6)', z + 1700, z), cast('Auto Shot', z + 2000), cast('Raptor Strike (Rank 8)', z + 5000), cast('Auto Shot', z + 9000), cast('Arcane Shot (Rank 8)', z + 9100)); }
  const w = H.weave(player({ casts: b, dmg: [{ key: 'Auto Shot', amt: 700, t: 1, target: 'Boss' }, ...b.filter(x => /Arcane|Aimed/.test(x.key)).map(x => ({ key: x.key, amt: 600, t: x.t, target: 'Boss' }))] })); assert.equal(w.slow.length, 5); assert.equal(w.wait, 3000); assert.equal(w.early.length, 5); assert.equal(w.back.length, 0); assert.equal(w.bare.length, 5); assert.ok(w.lateCost > 0); assert.equal(H.weaves([w, g, null]).trips, 11); assert.equal(H.weave(player()), null);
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
// A 60 s fight: every 12 s a full set of shots, then one trip into melee. shift moves the trip, back is when you next shoot.
const Ro = require('../src/rotation.js'), C = require('../src/core.js');
const fight = (trip, o = {}) => { const casts = [], dmg = [], add = (k, t, amt, begin = t) => { casts.push(cast(k, t, begin)); if (amt) dmg.push({ key: k, amt, t, target: 'Boss' }); };
  for (let i = 0; i < 5; i++) { const z = i * 12000; add('Arcane Shot (Rank 8)', z, 600); add('Multi-Shot', z + 1950, 800, z + 1500); add('Auto Shot', z + 3000, 700); for (const t of trip) t(z, add); add('Arcane Shot (Rank 8)', z + 6100, 600); add('Multi-Shot', z + 8050, 800, z + 7600); add('Auto Shot', z + 8500, 700); add('Serpent Sting (Rank 8)', z + 9100, 0); add('Auto Shot', z + 11300, 700); }
  return player({ casts, dmg, stopped: [], pull: [], pos: [], foePos: [], targets: [], ...o }); };
const items = p => Ro.both(p, p).a, swing = t => (z, add) => { add('Raptor Strike (Rank 8)', z + t, 700); };
test('walking in with every shot on cooldown costs nothing', () => {
  const p = fight([swing(4200)]), r = items(p), Z = H.zones(p); assert.equal(Z.length, 5); assert.equal(Z[0].a, 3250); assert.equal(Z[0].b, 6100); assert.ok(!r.list.some(x => x.kind === 'zone' || x.kind === 'gap' && (x.cost > 1 || x.t % 12000 < 9000)), JSON.stringify(r.list.slice(0, 3))); assert.equal(Ro.totals(r, 0, p.dur).missed, 0); assert.ok(r.list.filter(x => x.kind === 'gap').every(x => x.swing)); assert.ok(r.woven > 8000);
  const m = C.measure(p, 0, p.dur); assert.ok(!m.holes.some(([a, b]) => a < 4200 && b > 4200));
});
test('a shot that comes back while you are still in is charged from when it was ready', () => {
  // Raptor at 5.8 s keeps you out until Arcane at 7.7 s, but Arcane was ready at 6 s.
  const late = (z, add) => { add('Raptor Strike (Rank 8)', z + 5800, 700); }, p = fight([late]); for (const c of p.casts) if (/Arcane/.test(c.key) && c.t % 12000 === 6100) { c.t += 1600; c.begin += 1600; } for (const c of p.casts) if (/Multi/.test(c.key) && c.t % 12000 === 8050) { c.t += 1600; c.begin += 1600; }
  const z = items(p).list.filter(x => x.kind === 'zone'); assert.equal(z.length, 5); assert.ok(z.every(x => x.how === 'late' && x.keys[0].startsWith('Arcane'))); assert.ok(Math.abs(z[0].len - 1550) < 200, z[0].len); const w = H.weave(p); assert.equal(w.back.length, 5); assert.equal(w.early.length, 0); assert.ok(w.backCost > 0);
});
test('leaving with a shot ready is charged once, though Aimed and Multi-Shot are both ready', () => {
  const p = fight([swing(4200)]); p.casts = p.casts.filter(c => !(/Multi/.test(c.key) && c.t === 25950)); p.casts.push(cast('Aimed Shot (Rank 6)', 57000, 55300)); p.dmg.push({ key: 'Aimed Shot (Rank 6)', amt: 800, t: 57000, target: 'Boss' });
  const z = items(p).list.filter(x => x.kind === 'zone' && x.how === 'early'); assert.equal(z.length, 1); assert.equal(z[0].keys.length, 1); assert.ok(Math.abs(z[0].t - 27250) < 5); assert.equal(H.weave(p).early.length, 1);
});
test('after the walk out, a gap counts only once a shot is ready', () => {
  const p = fight([swing(4200)]); p.casts = p.casts.filter(c => !(c.t > 28300 && c.t < 34000)); const g = items(p).list.filter(x => x.kind === 'gap' && x.up.length); assert.equal(g.length, 1); assert.ok(g[0].t >= 30600 && g[0].t <= 30800, g[0].t); assert.ok(g[0].up.some(k => /Arcane/.test(k)));
});
test('traps are not called ready while you stand at range', () => {
  const p = fight([swing(4200), (z, add) => { if (!(z % 24000)) add('Explosive Trap (Rank 3)', z + 4300, 4000); }]), r = items(p); assert.ok(!r.list.some(x => x.kind === 'choice' && /Trap/.test(x.x)), JSON.stringify(r.list)); assert.equal(H.reach('Explosive Trap'), 'near'); assert.equal(H.reach('Hunter\'s Mark'), 'any');
});
test('a position inside the dead zone counts even without a swing', () => {
  const p = fight([]), at = d => t => ({ t, x: d, y: 0 }); p.targets = p.dmg.map(e => ({ t: e.t, id: 9, n: 0, boss: true })); p.foePos = Array.from({ length: 121 }, (_, i) => ({ t: i * 500, id: 9, x: 0, y: 0 })); for (const c of p.casts) Object.assign(c, { tid: 9, x: 15, y: 0 }); p.pos = [...p.casts.map(c => at(15)(c.t)), at(8)(28500)].sort((a, b) => a.t - b.t);
  const Z = H.zones(p); assert.equal(Z.length, 1); assert.equal(Z[0].first, null); assert.ok(Z[0].a < 28500 && Z[0].b > 28500);
});
test('a shot both players neglect is still judged', () => { const p = fight([swing(4200)]); p.casts = p.casts.filter(c => !(/Arcane/.test(c.key) && c.t % 24000)); const r = Ro.both(p, p); assert.ok(!r.facts[0]['Arcane Shot (Rank 8)'].situational); assert.ok(r.a.list.some(x => (x.up || x.keys || []).includes('Arcane Shot (Rank 8)'))); });
test('a shot that comes back before the swing means you went in too soon, not that you left too late', () => {
  const p = fight([swing(6400)]); for (const c of p.casts) if (/Arcane|Multi/.test(c.key) && [6100, 8050].includes(c.t % 12000)) { c.t += 2600; c.begin += 2600; }
  const z = items(p).list.filter(x => x.kind === 'zone'), of = k => z.filter(x => x.keys.some(y => y.startsWith(k))); assert.equal(of('Arcane').length, 5); assert.ok(of('Arcane').every(x => x.how === 'early')); assert.ok(of('Multi').every(x => x.how === 'late'));      // Multi-Shot is back at 7.95 s, after the swing
  const w = H.weave(p); assert.equal(w.early.length, 5); assert.ok(w.early.every(x => x.up[0][0] === 'Arcane Shot')); assert.equal(H.log(w).rows[0].length, 6);
});
