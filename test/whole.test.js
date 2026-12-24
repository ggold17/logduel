const test = require('node:test'), assert = require('node:assert'), C = require('../src/core.js'), D = require('../src/demo.js'), W = require('../src/whole.js');
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, a + ' vs ' + b);
const raw = (code, fid) => { const rep = D.answer('Report', { code }), fight = rep.fights.find(f => f.id === fid) || rep.fights[0], id = D.answer('Roster', { code, fight: fight.id }).table.data.entries[0].id, p = D.answer('Player', { code, fight: fight.id, player: id }), ev = type => D.answer('Events', { code, fight: fight.id, player: id, type }).events.data;
  return { report: rep, fight, playerId: id, spec: 'Survival', details: C.findDetails(p.details, id), buffs: p.buffs, info: p.info.data, deaths: [], casts: ev('Casts'), damage: ev('DamageDone'), debuffs: ev('Debuffs'), foes: null, taken: null }; };
test('packing keeps every number the same', () => {
  const r = raw('SAMPLEYOURS0001', 3), m = l => { const p = C.normalize(l), x = C.measure(p, 0, p.dur); return [x.dps, x.crit, x.critN, x.castsPerMin, x.idleShare]; };
  assert.deepEqual(W.unpack(JSON.parse(JSON.stringify(W.pack([r, r])))).map(m), [m(r), m(r)]);
});
test('a whole report adds up', () => {
  const rep = D.answer('Report', { code: 'SAMPLEYOURS0001' }), it = rep.fights.map(f => { const a = raw('SAMPLEYOURS0001', f.id), b = { ...a, damage: a.damage.map(e => ({ ...e, amount: e.amount * 2 })) }; return W.pack([a, b]); }), s = W.summary([...it, { fight: { name: 'Broken' }, sides: [{}, {}] }]);
  assert.equal(s.rows.length, rep.fights.length); assert.deepEqual(s.failed, ['Broken']); near(s.dps[1], s.dps[0] * 2, .01); near(s.tot.use + s.tot.size + s.tot.crit + s.tot.land, s.dps[0] - s.dps[1], .01); near(s.tot.size, s.dps[0] - s.dps[1], .01); assert.ok(s.luck); assert.equal(W.summary([]).span, 0);
});
