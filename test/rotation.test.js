const test = require('node:test'), assert = require('node:assert'), C = require('../src/core.js'), R = require('../src/rotation.js');
const ID = { Melee: 1, 'Auto Shot': 75, Big: 10, Fill: 11, Bolt: 12, Dot: 13, 'Raptor Strike': 14, 'Mongoose Bite': 15, Mark: 16, 'Heroic Strike': 17, 'Raptor Strike (Rank 8)': 18 };
// casts: [name, start, bar, damage]
const mk = (casts, o = {}) => { const S = 1000, ev = (type, t, id, x = {}) => ({ type, timestamp: S + t, sourceID: 5, targetID: 9, abilityGameID: id, ...x });
  return C.normalize({ report: { code: 'X', startTime: 0, phases: [], masterData: { abilities: Object.entries(ID).map(([name, gameID]) => ({ gameID, name })), actors: [{ id: 5, name: 'Me', type: 'Player', subType: o.cls || 'Hunter' }, { id: 9, name: 'Boss', type: 'NPC', subType: 'Boss' }] } },
    fight: { id: 1, name: 'B', encounterID: 3, kill: true, startTime: S, endTime: S + (o.dur || 60000), enemyNPCs: [{ id: 9 }] }, playerId: 5, spec: o.spec || 'Survival', details: null, buffs: null, info: [], deaths: (o.deaths || []).map(t => ({ targetID: 5, timestamp: S + t })), debuffs: o.debuffs || [],
    casts: casts.flatMap(([n, t, bar = 0]) => [...(bar ? [ev('begincast', t, ID[n])] : []), ...(bar === 'stop' ? [] : [ev('cast', t + bar, ID[n])])]),
    damage: casts.filter(c => c[2] !== 'stop').flatMap(([n, t, bar = 0, d = 0]) => d ? [ev('damage', t + bar, ID[n], { amount: d, hitType: 1 })] : []) }); };
// Big has a 6 s cooldown and hits for 1000; Fill has none and hits for 100.
const good = (to = 60000, d = {}) => { const l = []; for (let t = 0, i = 0; t < to; t += 1500, i++) l.push(i % 4 ? ['Fill', t, 0, 100] : ['Big', t, 0, 1000]); return l; };
const near = (a, b, e = 1) => assert.ok(Math.abs(a - b) <= e, a + ' vs ' + b);
const run = (l, o) => { const p = mk(l, o), r = R.both(p, mk(good(), { cls: o?.cls })); return { ...r.a, facts: r.facts[0], cd: r.cd, t: R.totals(r.a, 0, 60000) }; };

test('a clean rotation has nothing to fix', () => { const r = run(good()); assert.deepEqual(r.list, []); assert.equal(r.cd.Big, 6000); assert.equal(r.cd.Fill, 0); assert.equal(r.use[0].n, 10); });
test('casting the filler first is caught and priced', () => {
  const l = good().map((c, i) => i < 8 ? c : i % 4 === 1 ? ['Big', c[1] + 200, 0, 1000] : ['Fill', c[1] + 200, 0, 100]);      // Big was ready at 12 s, but Fill went first
  const c = run(l).list.filter(x => x.kind === 'choice'); assert.equal(c.length, 1); assert.equal(c[0].t, 12200); assert.equal(c[0].x, 'Big'); assert.equal(c[0].key, 'Fill'); near(c[0].cost, 1500 * 900 / 6000, 2);
});
test('a gap names what was ready, and an unfinished cast', () => {
  const l = good().filter(c => c[1] < 12000 || c[1] >= 15000); const r = run([...l, ['Bolt', 12050, 'stop']]), g = r.list.filter(x => x.kind === 'gap');
  assert.equal(g.length, 1); near(g[0].len, 3000); assert.equal(g[0].missed, 2); assert.deepEqual(g[0].up, ['Big']); assert.equal(g[0].stopped, 'Bolt'); assert.ok(g[0].cost > 200 && g[0].cost < 1000);
});
test('one odd cast does not hide a cooldown', () => { const t = [0, 6000, 12000, 16500, 22500, 28500, 34500, 40500, 46500, 52500, 58500].map(t => ['Big', t]); assert.equal(R.cooldowns([t], 1500).Big, 6000); });
test('long cast bars are not cooldowns', () => { const l = []; for (let t = 0; t < 57000; t += 2600) l.push(['Bolt', t, 2500, 500]); const r = run(l, { cls: 'Mage' }); assert.equal(r.cd.Bolt, 0); assert.ok(!r.list.some(x => x.kind === 'choice')); });
test('reactive abilities are never called ready', () => { const l = good().map((c, i) => i % 4 === 1 ? ['Mongoose Bite', c[1], 0, 900] : c); l[5] = ['Fill', l[5][1], 0, 100]; const r = run(l); assert.ok(!r.list.some(x => x.x === 'Mongoose Bite')); });
test('nothing is counted after you die, or while away', () => { assert.deepEqual(run(good(30000), { deaths: [30000] }).list, []); const r = run(good().filter(c => c[1] < 12000 || c[1] >= 36000)); assert.ok(!r.list.some(x => x.kind === 'gap')); near(r.away, 24000); });
test('energy classes are not priced', () => { const r = run(good().filter(c => c[1] < 12000 || c[1] >= 15000), { cls: 'Rogue' }); assert.equal(r.t.cost, 0); assert.ok(r.energy && r.t.n('gap') > 0); });
test('off the global cooldown: late presses', () => {
  const rs = [0, 6000, 12000, 18000, 24000, 34000, 40000, 46000].map(t => ['Heroic Strike', t + 10, 0, 700]), r = run([...good(), ...rs]), l = r.list.filter(x => x.kind === 'late');
  assert.equal(l.length, 1); near(l[0].len, 3850, 5); assert.ok(!r.list.some(x => x.kind === 'gap'));
});
test('auto shots held up by a cast bar', () => {
  const autos = []; for (let t = 0, i = 0; t < 58000; i++) { autos.push(['Auto Shot', t, 0, 200]); t += i === 4 ? 4500 : 3000; }
  const l = good().filter(c => c[1] < 14000 || c[1] >= 16500); const r = run([...l, ['Bolt', 14000, 2400, 300], ...autos]), a = r.list.filter(x => x.kind === 'auto');
  assert.equal(a.length, 1); assert.equal(a[0].by, 'Bolt'); near(a[0].cost, 100);
});
test('real Hunter log: Raptor Strike is free, stepping in is not a mistake, long Auto Shot gaps count', () => {
  const rs = [0, 6000, 12000, 18000, 24000, 34000, 40000, 46000].map(t => ['Raptor Strike (Rank 8)', t + 10, 0, 700]), autos = [];
  for (let t = 0, i = 0; t < 58000; i++) { autos.push(['Auto Shot', t, 0, 200]); t += i === 4 ? 4700 : i === 9 ? 12000 : 2600; }
  const r = run([...good(), ...rs, ...autos]), a = r.list.filter(x => x.kind === 'auto');
  assert.ok(!r.list.some(x => x.kind === 'gap' || x.kind === 'late')); assert.equal(a.length, 1); near(a[0].len, 9400, 5);
});
test('cooldowns that share a timer do not blame each other', () => {
  const s = []; for (let t = 0, i = 0; t < 120000; t += 6000, i++) s.push([i % 2 ? 'A' : 'B', t]); assert.deepEqual(R.sharing([s], { A: 6000, B: 6000 }), { A: ['B'], B: ['A'] });
  const u = s.flatMap(([, t]) => [['A', t], ['B', t + 1500]]); assert.deepEqual(R.sharing([u], { A: 6000, B: 6000 }), {});
});
test('the same slip many times is one habit', () => { const h = R.habits([{ kind: 'choice', key: 'F', x: 'B', t: 9, cost: 5 }, { kind: 'choice', key: 'F', x: 'B', t: 3, cost: 7 }, { kind: 'gap', len: 2000, missed: 1, t: 1, cost: 50 }]); assert.equal(h.length, 2); assert.equal(h[1].cost, 12); assert.deepEqual(h[1].at, [3, 9]); });
test('gaps from running out of mana are a separate habit', () => { const h = R.habits([{ kind: 'gap', len: 2000, missed: 1, t: 1, cost: 5, lowMana: true }, { kind: 'gap', len: 2000, missed: 1, t: 9, cost: 9 }]); assert.deepEqual(h.map(x => x.id), ['gap', 'mana']); });

test('what was going on: movement, enemy casts, hits taken and coming back from an add', () => {
  const p = { code: 'X', fightId: 1, pos: [{ t: 0, x: 0, y: 0 }, { t: 1000, x: 0, y: 0 }, { t: 5000, x: 0, y: 20 }, { t: 9000, x: 0, y: 20.2 }], foes: [{ t: 500, key: 'Fog' }, { t: 8000, key: 'Late' }], taken: [{ t: 2000, key: 'Splash', amt: 300 }, { t: 3000, key: 'Bite', amt: 900 }], targets: [{ t: 900, boss: false }, { t: 5500, boss: true }] };
  const q = { ...p, pos: [{ t: 0, x: 0, y: 0 }, { t: 9000, x: 0, y: 9 }] }, s = R.scene(p, 1000, 5000, q);
  near(s.yards, 20, .01); near(s.theirs, 4, .01); assert.deepEqual(s.foes, ['Fog']); assert.equal(s.took, 1200); assert.equal(s.hits[0], 'Bite'); assert.equal(s.swap, true);
  assert.equal(R.scene(p, 1000, 5000, { ...q, fightId: 2 }).theirs, null); assert.equal(R.scene({ ...p, pos: [] }, 0, 1, q).yards, null); near(R.scene(p, 5000, 9000, q).yards, 0, .01);
});

test('damage over time wasted on something that died', () => {
  const l = []; for (const t of [0, 15000, 30000, 45000]) l.push(['Dot', t, 0, 0]);
  const p = mk(l, { debuffs: [0, 15000, 30000, 45000].flatMap(t => [{ type: 'applydebuff', timestamp: 1000 + t, sourceID: 5, targetID: 9, abilityGameID: 13 }, { type: 'removedebuff', timestamp: 1000 + t + 14900, sourceID: 5, targetID: 9, abilityGameID: 13 }]) });
  for (const t of [0, 15000, 30000, 45000]) for (let i = 1; i <= (t === 15000 ? 1 : 5); i++) p.dmg.push({ t: t + i * 2900, key: 'Dot', amt: 100, tick: true, pet: false });
  const w = R.both(p, mk(good())).a.list.filter(x => x.kind === 'waste'); assert.equal(w.length, 1); assert.equal(w[0].t, 15000); near(w[0].cost, 400);
});
test('conditions over the fight', () => {
  const c = R.conditions({ pos: [{ t: 1000, x: 0, y: 0 }, { t: 6000, x: 0, y: 10 }], foes: [{ t: 1000, key: 'Fog', by: 'Boss' }, { t: 2000, key: 'Fog', by: 'Boss' }, { t: 30000, key: 'Fog', by: 'Boss' }], taken: [{ t: 5, key: 'Bite', amt: 9 }] }, 0, 60000);
  near(c.yards, 10); assert.equal(c.took, 9); assert.equal(c.foes.Fog.at.length, 2); near(c.foes.Fog.yards, 10); assert.equal(R.conditions({ pos: [] }, 0, 1).yards, null);
});
