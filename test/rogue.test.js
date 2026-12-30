const test = require('node:test'), assert = require('node:assert'), C = require('../src/core.js'), R = require('../src/rogue.js'), Ro = require('../src/rotation.js'), CL = require('../src/classes.js'), W = require('../src/whole.js'), B = require('../src/base.js'), D = require('../src/rogue-data.js'), F = require('./rogue.fixture.js');
const { SS, EV, SD, SH } = F, N = o => C.normalize(F.log(o)), near = (a, b, e = 1) => assert.ok(Math.abs(a - b) <= e, a + ' vs ' + b), says = p => R.advice(p, R.sheet(p), R.play(p)).map(t => t.title);
test('every Rogue talent has a number, a tree and texts', () => { assert.equal(R.T.size, 54); for (const t of R.T.values()) assert.ok(t.tree && (t.text.length === t.max || t.text.length === 1) && t.text.every(x => x && !x.includes('\0')) && Object.values(D.IDS).includes(t.name), t.name); for (const n of Object.keys(R.FOR)) assert.ok(R.T.has(n), n); });
test('energy and combo points come out of the log', () => { const p = N({ plan: [[SS, 1000], [SS, 2100], [SS, 3200], [SS, 7000], [SS, 9000], [EV, 12000, 5]] }), c = p.casts; assert.deepEqual(c[0].energy, { now: 100, max: 100 }); assert.equal(c.at(-1).cp, 5); assert.equal(c[0].cp, undefined); });
test('a full bar is measured, and waiting for energy is not', () => {
  // 100, spend 40 at 0 s: full again after 4 s. Pressing at 10 s wastes 5.9 s, or 59 energy, less a small margin.
  const p = N({ plan: [[SS, 0], [SS, 9900], [SS, 11000], [SS, 12100], [SS, 16500], [SS, 20500], [SS, 24500]] }), w = R.play(p); assert.equal(w.full.length, 1); near(w.lost, 56, 1); assert.ok(w.full[0].t > 3900 && w.full[0].t < 4700);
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

/* What two real Subtlety logs showed on 30 December 2026, rebuilt here with made-up players. */
const SUB = { 'Death Mark': 1, 'Boot Knife': 5, Hemorrhage: 1, 'Efficient Strikes': 2, 'Dirty Deeds': 2, 'Ghostly Strike': 1, 'Coup de Grace': 3, 'Blood Splatter': 1, 'Serrated Blades': 3, Opportunity: 5, Initiative: 3 }, HE = 'Hemorrhage', DM = 'Death Mark (Rank 4)', RU = 'Rupture (Rank 6)', sub = o => N({ build: SUB, boot: 25, white: 1e9, dur: 60000, ...o });
const led = (p, i) => { const k = R.pool(p), l = [...k.ledger(p).values()]; return l[i]; };
test('energy: Shank and Thistle Tea are logged after the energy they give', () => {
  const p = sub({ plan: [[HE, 1000], [HE, 2000], [HE, 3000], ['Restore Energy', 3500], [HE, 9000], [SH, 9500], [HE, 10500], [HE, 12000]] });
  assert.equal(p.casts[3].energy.now, 100, 'the log says 100'); near(led(p, 3).before, 35, 1); assert.deepEqual(R.play(p).teaFull, [], 'so it was drunk at the right time'); const full = sub({ plan: [[HE, 1000], [HE, 2000], ['Restore Energy', 6000], [HE, 9000], [HE, 10000], [HE, 11000]] }); near(R.play(full).teaFull[0].had, 90, 1);
  near(led(p, 5).before, p.casts[5].energy.now === 100 ? led(p, 5).before : p.casts[5].energy.now - 25, .5); near(led(p, 6).before, p.casts[6].energy.now, 0);
});
test('energy: Boot Knife, the raid set, Poised and avoided attacks', () => {
  const set = '1.60.0 - Item - Tier 1 - Rogue 5P Bonus - Eviscerate and Death Mark', plan = [[HE, 1000], [SH, 2000], [HE, 3000], [DM, 4000, 4], [HE, 15000], [DM, 16000, 4], [HE, 20000, null, { miss: true }], [HE, 30000]], pay = p => [...R.pool(p).ledger(p).values()].map(x => x.pay);
  assert.deepEqual(pay(sub({ plan })), [30, 5, 30, 15, 30, 25, 6, 30]); assert.deepEqual(pay(sub({ plan, pull: [set, 'Poised'] })), [20, 5, 30, 10, 30, 20, 6, 30]);
});
test('combo points stay on the target they were built on', () => {
  const w = R.play(sub({ plan: [[HE, 1000], [HE, 2000], [HE, 3000], [HE, 5000, null, { on: 91 }], [HE, 6000, null, { on: 91 }], [HE, 8000, null, { on: 91 }], [RU, 9000, 3, { on: 91 }], [HE, 12000, null, { on: 91 }], [HE, 20000, null, { on: 91 }]] })); assert.deepEqual(w.moved, [{ t: 5000, n: 3 }]); assert.equal(w.over, 0, 'not called wasted by going past five');
  assert.ok(says(sub({ plan: [[HE, 1000], [HE, 2000], [HE, 3000], [HE, 5000, null, { on: 91 }], [HE, 6000, null, { on: 91 }], [HE, 8000, null, { on: 91 }]] })).includes('Spend your points before you change target'));
});
test('Death Mark: what it stores, its cap, and marks that pay nothing', () => {
  // 5 points store 12% x 1.2 x 5 = 72% of physical damage: four Hemorrhages of 500 make 1,440.
  const four = t => [0, 1, 2, 3].map(i => [HE, t + 1000 + i * 1200]), run = pays => R.play(sub({ plan: [[DM, 1000, 5, { pays }], ...four(1000), [HE, 12000], [HE, 20000]] })), f = pays => run(pays).fin[0];
  near(f(1440).stored, 1440, 1); assert.equal(f(1440).full, false); assert.equal(f(1100).full, true); assert.equal(f(1).dud, true); assert.deepEqual(run(1100).capped, { n: 1, room: 1 }); assert.equal(run(1).mark.duds.length, 1); assert.equal(run(1).capped, null);
  assert.ok(says(sub({ plan: [[DM, 1000, 5, { pays: 1 }], ...four(1000), [DM, 13000, 5], ...four(13000)] })).includes('Don\'t mark a target that\'s about to go'));
});
test('Death Mark goes before Rupture, and Rupture before Eviscerate', () => {
  const plan = [[HE, 1000], [DM, 4000, 5], [RU, 8000, 4], [HE, 12000], [RU, 20000, 4], [DM, 22000, 4], [HE, 30000], [EV, 45000, 5]], p = sub({ plan }), w = R.play(p); assert.deepEqual(w.jumped.map(x => x.t), [20000, 45000]); assert.deepEqual(w.fatEvis, [45000]); const t = says(p); assert.ok(t.includes('Death Mark first, then your other finishers') && t.includes('Rupture before Eviscerate'));
});
test('bleeds are judged only when you could have kept them up', () => {
  const plan = [...Array.from({ length: 19 }, (_, i) => [HE, 1000 + i * 3000]), [RU, 8000, 4]], swap = plan.map(([n, t, cp, o]) => [n, t, cp, t > 21000 ? { on: 91 } : o]); const stay = R.play(sub({ plan })).lapse.rup, moved = R.play(sub({ plan: swap })).lapse.rup; assert.ok(stay > 20000 && moved < stay - 8000, stay + ' ' + moved);
});
test('hits: bleeds without Hemorrhage\'s bonus, Rupture at your usual points, poisons by any rank', () => {
  const p = sub({ plan: [[RU, 1000, 4], [RU, 22000, 4], [HE, 30000], [HE, 33000], [HE, 36000]], white: 1000 }), s = R.sheet(p); near(s.rows.Rupture.should, (41 + 5.58 * 4 + .03 * 1.175 * s.ap) * 1.3, .01); near(s.rows.Garrote.mult, 1.2, 1e-9); assert.ok(s.rows['Instant Poison'].did > 0, 'Instant Poison VI is found');
});
test('the seconds after the last enemy is beaten are not held against you', () => {
  const raw = F.twoWeapons({ dur: 120000, away: [110000, 125000] }); assert.ok(R.play(C.normalize(raw)).near2.lost > 8000, 'without enemy casts it could be you standing still');
  const foe = t => ({ type: 'cast', timestamp: 5000 + t, sourceID: 90, abilityGameID: 11294 }); raw.foes = [foe(30000), foe(108000)]; const p = C.normalize(raw), w = R.play(p); assert.ok(C.over(p) < 111500 && C.over(p) > 108000); assert.ok(w.near2.lost < 1500, String(w.near2.lost)); assert.equal(w.shank.room, 14, 'one every 8 seconds until 1:50');
  raw.foes.push(foe(117500)); assert.equal(C.over(C.normalize(raw)), 120000, 'an enemy was still fighting');
});
test('Eviscerate is right when the target is about to go', () => {
  const plan = [[HE, 1000], [DM, 4000, 5], [HE, 15000], [HE, 18000], [EV, 30000, 5], ...[36, 39, 42, 45, 48].map(s => [HE, s * 1000, null, { on: 91 }])]; assert.deepEqual(R.play(sub({ plan })).fatEvis, [], 'changed target 6 s later'); assert.deepEqual(R.play(sub({ plan: plan.map(([n, t, cp]) => [n, t, cp]) })).fatEvis, [30000], 'still the same target');
});
test('waiting for Death Mark with a full bar', () => {
  const plan = [[HE, 1000], [HE, 2000], [HE, 3000], [DM, 4000, 4], [HE, 9000], [DM, 18900, 4], [HE, 20000], [HE, 24000]], p = sub({ plan }), w = R.play(p); assert.equal(w.held.length, 1); assert.ok(says(p).includes('Don\'t save points for Death Mark with a full bar'));
});
