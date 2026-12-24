const test = require('node:test'), assert = require('node:assert'), C = require('../src/core.js'), R = require('../src/rogue.js'), Ro = require('../src/rotation.js'), CL = require('../src/classes.js'), W = require('../src/whole.js'), B = require('../src/base.js'), D = require('../src/rogue-data.js'), F = require('./rogue.fixture.js');
const { SS, EV, SD, SH } = F, N = o => C.normalize(F.log(o)), near = (a, b, e = 1) => assert.ok(Math.abs(a - b) <= e, a + ' vs ' + b), says = p => R.advice(p, R.sheet(p), R.play(p)).map(t => t.title);
test('every Rogue talent has a number, a tree and texts', () => { assert.equal(R.T.size, 54); for (const t of R.T.values()) assert.ok(t.tree && (t.text.length === t.max || t.text.length === 1) && t.text.every(x => x && !x.includes('\0')) && Object.values(D.IDS).includes(t.name), t.name); for (const n of Object.keys(R.FOR)) assert.ok(R.T.has(n), n); });
test('energy and combo points come out of the log', () => { const p = N({ plan: [[SS, 1000], [SS, 2100], [SS, 3200], [SS, 7000], [SS, 9000], [EV, 12000, 5]] }), c = p.casts; assert.deepEqual(c[0].energy, { now: 100, max: 100 }); assert.equal(c.at(-1).cp, 5); assert.equal(c[0].cp, undefined); });
test('a full bar is measured, and waiting for energy is not', () => {
  // 100, spend 40 at 0 s: full again after 4 s. Pressing at 10 s wastes about 6 s, or 60 energy less half a step.
  const p = N({ plan: [[SS, 0], [SS, 9900], [SS, 11000], [SS, 12100], [SS, 16500], [SS, 20500], [SS, 24500]] }), w = R.play(p); assert.equal(w.full.length, 1); near(w.lost, 49, 1); assert.ok(w.full[0].t > 4500 && w.full[0].t < 5500);
  const r = Ro.both(p, p).a; assert.ok(r.pool); assert.equal(r.list.filter(x => x.kind === 'gap' || x.kind === 'small').length, 0); assert.equal(r.list.filter(x => x.kind === 'cap').length, 1); assert.ok(r.list.find(x => x.kind === 'cap').cost > 0); assert.equal(Ro.totals(r, 0, p.dur).missed, 1);
});
test('Slice and Dice, low finishers, early refreshes and wasted points', () => {
  const plan = [[SS, 1000], [SS, 2000], [SD, 3000, 2], [SS, 6000], [SD, 8000, 1], [SS, 12000], [SS, 14000], [EV, 16000, 2], ...[18, 21, 24, 27, 30, 33, 36].map(s => [SS, s * 1000]), [EV, 39000, 5]], w = R.play(N({ plan, snd: [[3000, 33000]] }));
  near(w.snd.up / w.snd.of, .5, .01); assert.ok(w.sLost > 0); assert.equal(w.low.length, 1); assert.equal(w.low[0].t, 16000); assert.equal(w.early.length, 1); near(w.early[0].early, 12400, 5); assert.equal(w.over, 2); assert.equal(w.points.length, 2);
});
test('cooldowns are known, not guessed', () => { const p = C.normalize(F.good()), q = C.normalize(F.poor()), r = Ro.both(q, p); assert.equal(r.cd['Shank (Rank 2)'], 8000); assert.equal(r.cd[EV], 0); assert.ok(!r.a.use.some(x => /Eviscerate/.test(x.key))); });
test('a dodged builder gives no point', () => { const plan = [...[1, 3, 5, 7, 10, 13].map((s, i) => [SS, s * 1000, null, { miss: i < 2 }]), [EV, 16000, 4]]; assert.equal(R.play(N({ plan })).over, 0); });
test('parries are only counted from the front, and priced', () => { const p = N({ plan: [[SS, 1000], [SS, 3000], [SS, 6000], [SS, 9000], [SS, 12000], [EV, 15000, 5]], parry: 6 }), w = R.play(p); assert.equal(w.parry.n, 6); near(w.parryLost, 1200); assert.ok(says(p).includes('Stay behind the target')); });
test('advice follows the build', () => {
  const plan = [...Array.from({ length: 12 }, (_, i) => [SS, 1000 + i * 4000]), ['Rupture (Rank 6)', 20500, 5], ['Rupture (Rank 6)', 42500, 5]], fe = N({ plan, build: { ...F.BUILD, 'Flawless Execution': 1 } }), bs = N({ plan, build: { ...F.BUILD, 'Blood Splatter': 1 } });
  assert.ok(says(fe).includes('Use Eviscerate instead of Rupture')); assert.ok(!says(fe).includes('Keep Rupture running')); assert.ok(!says(bs).includes('Use Eviscerate instead of Rupture')); assert.ok(says(bs).includes('Keep Rupture running')); near(R.play(bs).rup.up, 32150, 200);
  const dm = { 'Death Mark': 1, Hemorrhage: 1, 'Ghostly Strike': 1, 'Serrated Blades': 3 }; assert.equal(R.play(N({ plan, build: dm })).snd, null); assert.ok(says(N({ plan, build: dm })).includes('Use Death Mark every 10 seconds'));
});
test('spell sizes follow the tooltip, attack power, weapon speed and talents', () => {
  const p = N({ plan: [[SS, 1000], [SS, 3000], [SS, 6000], [SS, 9000], [SS, 12000], [EV, 15000, 5]] }), s = R.sheet(p), w = require('../src/weapons.js')[15806], a = (w[0] + w[1]) / 2, ap = 1723 - Math.floor(14 * a / 2.4); near(s.ap, ap, .01);
  near(s.rows['Sinister Strike'].should, (a + 2.4 * ap / 14 + 68) * 1.3, .01); near(s.rows.Eviscerate.should, (947 + .1613850 * ap) * 1.2 * 1.3, .01); assert.equal(s.rows['Sinister Strike'].mana, 40); assert.equal(s.rows.Mutilate.should, null);
});
test('a good fight reads better than a poor one', () => {
  const g = R.play(C.normalize(F.good())), b = R.play(C.normalize(F.poor())); assert.ok(g.lost < 40, 'good wasted ' + g.lost); assert.ok(b.lost > 150); assert.ok(g.snd.up / g.snd.of > .8); assert.ok(b.snd.up / b.snd.of < .25); assert.ok(b.low.length >= 2 && !g.low.length);
  const t = says(C.normalize(F.poor())); for (const x of ['Don\'t sit at full energy', 'Keep Slice and Dice up', 'Press Shank whenever it\'s ready', 'Build more points before you finish', 'Stay behind the target', 'Use Adrenaline Rush']) assert.ok(t.includes(x), x + ' not in ' + t);
});
test('class checks are only used when both players share the class', () => {
  const r = C.normalize(F.good()), h = { ...r, cls: 'Hunter' }, m = { ...r, cls: 'Mage' }; assert.equal(CL.both(r, r).cls, 'Rogue'); assert.equal(CL.both(h, h).cls, 'Hunter'); assert.equal(CL.both(r, h), null); assert.equal(CL.both(m, m), null);
  const mix = W.summary([W.pack([F.good(), { ...F.poor(), report: { ...F.poor().report, masterData: { ...F.poor().report.masterData, actors: F.poor().report.masterData.actors.map(a => a.id === 6 ? { ...a, subType: 'Hunter' } : a) } } }])]); assert.equal(mix.failed.length, 0); assert.equal(mix.cls, null); assert.deepEqual(mix.tips, []); assert.deepEqual(mix.play, [null, null]);
  const two = W.summary([W.pack([F.poor(), F.good()])]); assert.equal(two.cls, 'Rogue'); assert.ok(two.tips.length > 3); assert.ok(two.play[0].lost > two.play[1].lost);
});
test('no gap advice for a class that waits for energy', () => { const [p, q] = [F.poor(), F.good()].map(x => C.normalize(x)), a = C.measure(p, 0, p.dur), b = C.measure(q, 0, q.dur); assert.ok(!C.advise(p, q, a, b, C.explain(a, b)).todo.some(t => /gaps between casts/.test(t.title))); });
test('a top 100 of Rogues compares energy and finishers', () => {
  const l = [100000, 105000, 110000, 115000, 120000, 125000].map(dur => B.summarize(C.normalize(F.good({ dur })))), a = B.aggregate(l), g = B.goals(B.summarize(C.normalize(F.poor())), a).todo.map(t => t.title); assert.equal(a.play.cls, 'Rogue');
  for (const t of ['Stop sitting at full energy', 'Keep Slice and Dice up', 'Press Shank more often', 'Build more combo points before you finish']) assert.ok(g.includes(t), t + ' not in ' + g); assert.ok(!g.includes('Leave fewer gaps between casts'));
});
