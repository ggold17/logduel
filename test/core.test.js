const test = require('node:test'), assert = require('node:assert'), C = require('../src/core.js'), D = require('../src/demo.js');
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, a + ' vs ' + b);
const mk = (over = {}) => ({
  report: { code: 'X', startTime: 0, title: '', phases: [], masterData: { abilities: [[1, 'Melee'], [10, 'Zap'], [11, 'Zap'], [20, 'Dot'], [30, 'Buffy']].map(([gameID, name]) => ({ gameID, name })), actors: [{ id: 5, name: 'Me', type: 'Player', subType: 'Mage' }, { id: 6, name: 'Cat', type: 'Pet', petOwner: 5 }, { id: 9, name: 'Boss', type: 'NPC', subType: 'Boss' }] } },
  fight: { id: 1, name: 'B', encounterID: 3, kill: true, startTime: 1000, endTime: 61000, enemyNPCs: [{ id: 9 }] }, playerId: 5, details: null, buffs: null, info: [], deaths: [], casts: [], damage: [], debuffs: [], ...over });
const dmg = (t, id, amount, hitType, x = {}) => ({ type: 'damage', timestamp: 1000 + t, sourceID: 5, targetID: 9, abilityGameID: id, amount, hitType, ...x });

test('links', () => {
  assert.deepEqual(C.parseUrl('https://forever.warcraftlogs.com/reports/a:Ab12Cd34Ef56Gh78?fight=3&type=damage-done&source=12'), { code: 'a:Ab12Cd34Ef56Gh78', host: 'forever', fight: 3, source: 12 });
  assert.equal(C.parseUrl('https://forever.warcraftlogs.com/reports/Ab12Cd34Ef56Gh78#fight=last').fight, 'last');
  assert.equal(C.parseUrl('Ab12Cd34Ef56Gh78').code, 'Ab12Cd34Ef56Gh78'); assert.equal(C.parseUrl('hello'), null);
  assert.equal(C.parseUrl('https://www.warcraftlogs.com/reports/Ab12Cd34Ef56Gh78').host, 'www');
});
test('totals, crit, misses, absorbs, pets, ranks', () => {
  const p = C.normalize(mk({ damage: [dmg(100, 10, 100, 1), dmg(200, 11, 200, 2), dmg(300, 10, 0, 0), dmg(400, 10, 50, 1, { absorbed: 50 }), dmg(500, 1, 30, 1, { sourceID: 6 })] }));
  const m = C.measure(p, 0, p.dur), z = m.abilities.Zap;
  assert.equal(m.total, 430); near(m.dps, 430 / 60); assert.equal(z.attempts, 4); assert.equal(z.landed, 3); assert.equal(z.misses, 1); near(z.crit, 1 / 3); assert.equal(z.ids.size, 2);
  assert.equal(m.abilities['Pet: Melee'].dmg, 30);
});
test('window only counts what is inside', () => {
  const p = C.normalize(mk({ damage: [dmg(100, 10, 100, 1), dmg(40000, 10, 100, 1)] }));
  near(C.measure(p, 0, 30000).dps, 100 / 30);
});
test('cast bars, cancelled casts, idle time', () => {
  const c = (t, type, id = 10) => ({ type, timestamp: 1000 + t, sourceID: 5, targetID: 9, abilityGameID: id });
  const p = C.normalize(mk({ casts: [c(0, 'begincast'), c(3000, 'cast'), c(10000, 'begincast'), c(20000, 'cast', 20)] }));
  assert.equal(p.casts.length, 2); assert.equal(p.casts[0].begin, 0);
  const m = C.measure(p, 0, 60000); near(m.idle, 60000 - 3000 - 1500); assert.deepEqual(m.holes[0], [21500, 60000]);
});
test('buff bands merge ranks and clip to the window', () => {
  const p = C.normalize(mk({ buffs: { data: { auras: [{ name: 'Buffy', guid: 30, bands: [{ startTime: 0, endTime: 11000 }] }, { name: 'Buffy', guid: 31, bands: [{ startTime: 6000, endTime: 31000 }] }] } }, damage: [dmg(5000, 10, 300, 1), dmg(50000, 10, 100, 1)] }));
  const b = C.measure(p, 0, p.dur).buffs.Buffy; near(b.up, .5); near(b.share, .75); assert.ok(b.pull); near(C.measure(p, 0, 15000).buffs.Buffy.up, 1);
});
test('debuffs: pre-pull, own versus raid, still up at the end', () => {
  const e = (t, type, src, id = 20) => ({ type, timestamp: 1000 + t, sourceID: src, targetID: 9, abilityGameID: id });
  const p = C.normalize(mk({ debuffs: [e(6000, 'removedebuff', 5), e(30000, 'applydebuff', 8), e(45000, 'applydebuff', 5)] }));
  const d = C.measure(p, 0, p.dur).debuffs.Dot; near(d.own, .35); near(d.all, .6);
});
test('the four reasons add up exactly to the DPS gap', () => {
  const load = code => { const rep = D.answer('Report', { code }), f = rep.fights[1], id = rep.masterData.actors[0].id, v = { code, fight: f.id, player: id }, p = D.answer('Player', v); const ev = type => D.answer('Events', { ...v, type }).events.data;
    return C.normalize({ report: rep, fight: f, playerId: id, details: C.findDetails(p.details, id), buffs: p.buffs, info: p.info.data, deaths: [], casts: ev('Casts'), damage: ev('DamageDone'), debuffs: ev('Debuffs') }); };
  const P = load(D.YOURS), Q = load(D.THEIRS), a = C.measure(P, 0, P.dur), b = C.measure(Q, 0, Q.dur), x = C.explain(a, b);
  near(x.tot.use + x.tot.land + x.tot.size + x.tot.crit, a.dps - b.dps, 1e-6); for (const r of x.rows) near(r.use + r.land + r.size + r.crit, r.gap, 1e-6);
  const adv = C.advise(P, Q, a, b, x); console.log(Math.round(a.dps), Math.round(b.dps), x.tot, a.idleShare, b.idleShare); adv.todo.forEach(t => console.log('-', t.title, '|', t.text, Math.round(t.impact || 0))); console.log(adv.good, adv.notes);
  assert.equal(P.gear[15].name, 'Arcanite Reaper'); assert.equal(P.spec, 'Survival');
});
test('more casts alone shows up only as usage', () => {
  const q = n => C.measure(C.normalize(mk({ damage: Array.from({ length: n }, (_, i) => dmg(i * 1000, 10, i % 2 ? 200 : 100, i % 2 ? 2 : 1)) })), 0, 60000);
  const x = C.explain(q(10), q(20)); near(x.tot.use, x.gap); near(x.tot.crit, 0);
});
test('all-crit samples do not break the split', () => {
  const q = h => C.measure(C.normalize(mk({ damage: h.map((t, i) => dmg(i * 1000, 10, t === 2 ? 200 : 100, t)) })), 0, 60000);
  const x = C.explain(q([2, 2]), q([1, 2])); near(x.tot.size, 0); near(x.tot.use + x.tot.crit + x.tot.land + x.tot.size, x.gap); assert.ok(Number.isFinite(x.tot.crit));
});
test('cast order lines up around an extra cast', () => {
  const s = k => k.split('').map((key, i) => ({ key, t: i * 1500 }));
  const r = C.align(s('ABCD'), s('ABXCD')); assert.deepEqual(r.map(([a, b]) => (a?.key || '-') + (b?.key || '-')), ['AA', 'BB', '-X', 'CC', 'DD']);
});
