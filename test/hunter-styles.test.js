const test = require('node:test'), assert = require('node:assert/strict');
const C = require('../src/core.js'), CL = require('../src/classes.js'), S = require('../src/hunter-styles.js'), R = require('../src/rotation.js'), W = require('../src/whole.js'), B = require('../src/base.js'), D = require('../src/demo.js'), F = require('./hunter-styles.fixture.js'), G = require('./rogue.fixture.js');
// Rank 9 of Serpent Sting is fair advice for everyone still on Rank 8, so it's left out of what's compared here.
const N = C.normalize, look = raw => { const p = N(raw), m = CL.of(p), x = m.play(p), l = m.advice(p, m.sheet(p), x); return { p, m, x, l, titles: l.map(t => t.title).filter(t => !/Rank 9/.test(t)).join('\n'), show: k => m.rows.find(r => r.k === k).show(m.add([x])) }; };

test('how a Hunter played decides the review', () => {
  assert.equal(S.styleOf(N(F.mmGood())), 'Ranged'); assert.equal(S.styleOf(N(F.bmGood())), 'Ranged'); assert.equal(S.styleOf(N(F.meleeGood())), 'Melee');
  assert.equal(S.styleOf(N(F.ranged({ build: 'sv' }))), 'Ranged', 'Survival can stand still too'); assert.equal(S.styleOf(N(F.ranged({ build: 'weave' }))), 'Weave', 'a weaving build that never went in is still a weaver'); assert.equal(S.styleOf(N(F.ranged({ build: 'weave', hands: 'dual' }))), 'Ranged');
  assert.equal(CL.ALL.Hunter, S.SPECS.Weave); assert.equal(CL.of({ cls: 'Hunter' }), CL.ALL.Hunter, 'saved top 100 logs from before');
});
test('different styles are never judged by each other\'s rules', () => {
  const p = N(F.mmGood()), q = N(F.meleeGood()); assert.equal(CL.both(p, q), null); assert.ok(CL.kin(p, q), 'spells and talents still apply to both'); assert.equal(CL.both(p, N(F.bmGood())).id, 'Hunter Ranged');
  const a = C.measure(p, 0, p.dur), b = C.measure(q, 0, q.dur); assert.ok(C.advise(p, q, a, b, C.explain(a, b)).notes.some(n => /You stay at range and Fletch stays in melee/.test(n.text)));
});
test('at range: nothing about weaving, and a good fight has little to fix', () => {
  for (const f of [F.mmGood, F.bmGood]) { const g = look(f()); assert.doesNotMatch(JSON.stringify([g.l, g.m.intro.replace('asks you to weave', ''), g.m.rows]), /weav|Raptor|melee/i); assert.equal(g.titles, '', g.titles); }
  const g = look(F.bmGood()); assert.equal(g.show('hawks'), '1.8'); assert.equal(g.show('wrath'), '1 of 2'); assert.equal(look(F.mmGood()).show('hawks'), null);
});
test('at range: finds what was missed', () => {
  const b = look(F.mmPoor()); for (const t of [/Aimed Shot or Multi-Shot more often/, /Press Arcane Shot more often/, /Keep Auto Shot firing/, /Keep Serpent Sting on the boss/, /Use Rapid Fire/, /Keep your pet attacking/, /Multi-Shot on two or more/]) assert.match(b.titles, t);
  assert.ok(Math.abs(b.x.auto.lost - 14000) < 3000, 'Auto Shot stopped for about 14 s, ' + b.x.auto.lost); assert.ok(b.l[0].dps > 0); assert.match(look(F.bmPoor()).titles, /Keep two hawks out/); assert.match(look(F.bmPoor()).titles, /Bestial Wrath/);
  assert.match(look(F.mmGood({ mark: false })).titles, /Hunter's Mark/); assert.match(look(F.ranged({ build: 'sv' })).titles, /Send your pet away/);
});
test('at range: hawks share Arcane Shot\'s cooldown', () => { const p = N(F.bmGood()), r = R.both(p, N(F.bmPoor())); assert.ok(r.share['Arcane Shot (Rank 8)'].includes('Summon Hawk (Rank 4)')); const both = /^(Arcane Shot|Summon Hawk)/; assert.ok(!R.totals(r.a, 0, p.dur).list.some(x => x.kind === 'choice' && both.test(x.key) && both.test(x.x)), 'neither is blamed for going before the other'); });
test('in melee: finds what was missed', () => {
  assert.equal(look(F.meleeGood()).titles, 'Keep two hawks out', 'the build has Summon Hawk'); const b = look(F.meleePoor()); for (const t of [/Press Raptor Strike/, /Press Strider Kick/, /Drop a trap/, /Stay in reach/]) assert.match(b.titles, t); assert.doesNotMatch(b.titles, /Walk (in|out)|Shoot before/);
});
test('in melee: pauses are judged by what works in melee', () => {
  const p = N(F.meleePoor()), q = N(F.meleeGood()), r = R.both(p, q), g = R.totals(r.a, 0, p.dur).list; assert.equal(r.a.woven, 0, 'melee is not a dead zone for them'); assert.ok(g.some(x => x.kind === 'gap' && x.up.includes('Strider Kick'))); assert.ok(g.some(x => x.kind === 'late' && /^Raptor Strike/.test(x.key))); assert.ok(R.totals(r.b, 0, q.dur).cost < R.totals(r.a, 0, p.dur).cost / 4);
});
test('whole reports, baselines and broken logs', () => {
  for (const [a, b, id] of [[F.mmPoor, F.mmGood, 'Hunter Ranged'], [F.meleePoor, F.meleeGood, 'Hunter Melee']]) {
    const s = W.summary([W.pack([a(), b()])]); assert.equal(s.mod, id); assert.ok(s.tips.length); const logs = Array.from({ length: 6 }, () => JSON.parse(JSON.stringify(B.summarize(N(b()))))), g = B.goals(B.summarize(N(a())), B.aggregate(logs)); assert.ok(g.todo.length); assert.doesNotMatch(JSON.stringify([s, g]), /NaN|undefined/);
    for (const h of [r => { r.damage = []; }, r => { r.casts = r.casts.slice(0, 2); }, r => { r.info = []; }, r => { r.debuffs = []; }, r => { r.buffs = null; }]) { const raw = a(); h(raw); assert.doesNotThrow(() => { const v = look(raw); assert.doesNotMatch(JSON.stringify([v.l, v.x && v.m.log(v.x)]), /NaN|undefined|Infinity/); }); }
  }
});

/* ---- Rogue, second look ---- */
const rogue = o => { const p = N(G.log(o)), m = CL.of(p); const x = m.play(p); return { p, x, m, titles: m.advice(p, m.sheet(p), x).map(t => t.title).join('\n') }; };
const RU = 'Rupture (Rank 6)', filler = every => F.every(1000, every, 118000).map(t => [G.SS, t]);
test('Rogue: Rupture is for Blood Splatter or Hemorrhage, not Serrated Blades', () => {
  const plan = filler(3000); assert.equal(rogue({ dur: 120000, plan, build: { Malice: 5, 'Serrated Blades': 3 } }).x.rup, null); assert.equal(rogue({ dur: 120000, plan, build: { Malice: 5, 'Blood Splatter': 2 } }).x.rup.want, true); assert.equal(rogue({ dur: 120000, plan, build: { Hemorrhage: 1 } }).x.rup.want, true); assert.equal(rogue({ dur: 120000, plan, build: { Hemorrhage: 1, 'Flawless Execution': 1 } }).x.rup, null);
});
test('Rogue: time in reach', () => {
  const raw = G.log({ dur: 120000, plan: filler(3000).filter(c => c[1] < 50000 || c[1] > 70000) }); raw.damage = raw.damage.filter(e => e.timestamp < 55000 || e.timestamp > 75000); const p = N(raw), m = CL.of(p), x = m.play(p); assert.ok(Math.abs(x.near2.lost - 20000) < 2500, 'away for about 20 s, ' + x.near2.lost); assert.match(m.advice(p, null, x).map(t => t.title).join(), /Stay in reach/);
  assert.ok(rogue({ dur: 120000, plan: filler(3000) }).x.near2.lost < 1000);
});
test('Rogue: Adrenaline Rush and Thistle Tea', () => {
  const early = rogue({ dur: 120000, plan: [['Adrenaline Rush', 200], ...filler(3000)] }); assert.match(early.titles, /Adrenaline Rush at low energy/); assert.match(early.titles, /Drink Thistle Tea/); assert.doesNotMatch(rogue({ dur: 50000, plan: F.every(1000, 3000, 49000).map(t => [G.SS, t]) }).titles, /Thistle Tea/);
  assert.equal(CL.ALL.Rogue.cooldown('Restore Energy', early.p), 300000); assert.equal(CL.ALL.Rogue.pool(early.p).back('Restore Energy'), 100);
});

// Reported by the user, 30 December 2026: "Melee came late by 0.5 seconds" over and over. Both weapons are logged as Melee, and were judged as one.
test('two weapons: an uneven beat is not a late swing', () => {
  const W8 = require('../src/weapons.js'), of = s => +Object.entries(W8).find(([, w]) => w[2] === s && (w[3] === 1 || w[3] === 'D'))[0], late = raw => R.both(N(raw), N(G.good())).a.list.filter(x => x.kind === 'auto');
  for (const [mh, oh] of [[2.6, 1.8], [2.7, 1.5], [1.8, 1.8], [2.8, 2.6]]) for (const haste of [[], [[20000, 60000, 1.3], [100000, 150000, 1.3]], [[5000, 160000, 1.3], [1000, 16000, 1.2]]]) for (const ids of [[of(mh), of(oh)], [of(mh), null], [null, null]]) {
    const raw = G.twoWeapons({ mh, oh, haste, ids }), p = N(raw), x = CL.of(p).play(p), why = JSON.stringify([mh, oh, haste, ids]); assert.equal(late(raw).length, 0, why); assert.equal(C.measure(p, 0, p.dur).autos.Melee.late, 0, why); assert.equal(x.near2.lost, 0, why);
  }
  const gone = G.twoWeapons({ ids: [of(2.6), of(1.8)], away: [60000, 67000] }), l = late(gone), p = N(gone); assert.equal(l.length, 1); assert.ok(Math.abs(l[0].t - 60000) < 2500 && l[0].len > 7000 && l[0].len < 9000); assert.ok(l[0].cost > 1000 && l[0].cost < 2200, 'about 7 s of both weapons, ' + l[0].cost); assert.ok(Math.abs(CL.of(p).play(p).near2.lost - 7000) < 2000);
  assert.deepEqual([C.swingLimit(N(G.twoWeapons({ ids: [of(2.6), of(1.8)] }))), C.swingLimit(N(F.meleeGood())).dual, C.swingLimit(N(F.melee({ hands: 'dual' }))).dual], [{ dual: true, ms: 2100 }, false, true]);
});
