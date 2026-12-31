const test = require('node:test'), assert = require('node:assert/strict'), Coach = require('../src/coach.js');
// A saved file as the game writes it, with an instruction every 4 seconds: even ones followed, odd ones not.
const N = 40, lines = Array.from({ length: N }, (_, i) => `${i * 400 + 250},${i % 4 < 2 ? 'arcane' : 'multi'},ready,${i % 2 ? 'sting' : i % 4 < 2 ? 'arcane' : 'multi'},${i % 2 ? 90 : 30},0,0,0,1500,120,1`);
const file = `\nWeaveCoachDB = {\n\t["display"] = true,\n\t["errors"] = {\n\t\t{\n\t\t\t["text"] = "a \\"quoted\\" line\\nand more\\\\",\n\t\t}, -- [1]\n\t},\n\t["lead"] = -0.15,\n\t["tracks"] = {\n\t\t{\n\t\t\t["boss"] = 77,\n\t\t\t["ended"] = 1767000160,\n\t\t\t["pull"] = 0.5,\n\t\t\t["seconds"] = 161,\n\t\t\t["kill"] = true,\n\t\t\t["lines"] = "${lines.join(';')}",\n\t\t}, -- [1]\n\t},\n}\n`;
const player = value => ({ encounterID: 77, dur: 161500, date: 1767000000000, boss: 'Boss', casts: lines.flatMap((l, i) => [{ key: i % 2 ? 'Serpent Sting' : 'Arcane Shot', t: i * 4000 + 2000, begin: i * 4000 + 2000, target: 'Boss' }, { key: 'Wing Clip', t: i * 4000 + 4000, begin: i * 4000 + 4000 }]),
  dmg: lines.flatMap((l, i) => i % 2 ? [] : [{ key: 'Arcane Shot', t: i * 4000 + 2300, amt: 1, raw: value + (i % 3) * 20 }]) });

test('reads the game\'s saved file', () => {
  const db = Coach.parse(file).WeaveCoachDB;
  assert.equal(db.display, true); assert.equal(db.lead, -0.15); assert.equal(db.errors[0].text, 'a "quoted" line\nand more\\'); assert.equal(db.tracks[0].boss, 77);
  assert.ok(Coach.isFile(file)); assert.ok(!Coach.isFile('{"app":"logduel"}'));
  const s = Coach.steps(Coach.read(file)[0]); assert.equal(s.length, N); assert.deepEqual([s[0].t, s[0].step, s[0].did, s[0].hit, s[0].late], [2000, 'arcane', 'arcane', true, 0.3]); assert.equal(s[1].hit, false);
});
test('says which file is wrong', () => {
  assert.throws(() => Coach.read('WeaveCoachCharDB = { ["fights"] = { } }'), /character file/); assert.throws(() => Coach.read('WeaveCoachDB = { ["tracks"] = { {'), /halfway/);
  assert.deepEqual(Coach.read('WeaveCoachDB = { ["display"] = true, }'), []);
});
test('matches a record to its pull', () => {
  const t = Coach.read(file)[0], p = player(700);
  assert.ok(Coach.same(t, p)); assert.ok(!Coach.same(t, { ...p, encounterID: 78 })); assert.ok(!Coach.same(t, { ...p, dur: 120000 })); assert.ok(!Coach.same(t, { ...p, date: p.date + 7 * 864e5 }), 'last week\'s pull of the same length');
});
test('one record, one pull', () => {
  const t = Coach.read(file)[0], a = { ...player(700), kill: true }, wipe = { ...player(700), date: a.date - 5 * 60000, dur: 158000, kill: false };
  assert.deepEqual(Coach.pair([t], [wipe, a]).map(x => x.p), [a]); assert.equal(Coach.pair([{ ...t, ended: 0 }], [wipe, a])[0].p, a, 'without a clock, the kill wins');
});
test('damage decides who was right', () => {
  const t = Coach.read(file)[0], r = Coach.judge([{ track: t, p: player(900) }]);
  assert.equal(r.n, N); assert.equal(r.hit, N / 2); assert.equal(r.idle, 0);
  const arc = r.list.find(x => x.step === 'arcane'); assert.equal(arc.n, 20); assert.deepEqual(arc.instead, ['sting', 10]); assert.ok(arc.late > 0.29 && arc.late < 0.31);
  assert.equal(Coach.judge([{ track: { ...t, lines: '' }, p: player(900) }]).n, 0);
});
test('an early sting pays for the ticks it threw away', () => {
  const AT = 6100, tick = (t, k) => ({ key: 'Serpent Sting', t: t + 3000 * k, tick: true, amt: 100, raw: 100 }), casts = [0, AT].map(t => ({ key: 'Serpent Sting', t, target: 'B' }));
  const w = Coach.worth({ casts, dmg: [tick(0, 1), tick(0, 2), ...[1, 2, 3, 4, 5].map(k => tick(AT, k))] });
  assert.equal(w[0].v, 200); assert.equal(w[1].v, 200, 'five new ticks, less the three it replaced');
});
test('luck alone is never called sure', () => {
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647; let sure = 0, asked = 0;
  for (let k = 0; k < 40; k++) { const p = player(0); p.dmg = p.casts.filter(c => c.key !== 'Wing Clip').map(c => ({ key: c.key, t: c.t + 200, amt: 1, raw: 500 + rnd() * 600 })); const r = Coach.judge([{ track: Coach.read(file)[0], p }]); for (const s of r.list) if (s.choice) { asked++; if (s.choice.sure) sure++; } }
  assert.ok(asked >= 60 && sure / asked < 0.12, `${sure} of ${asked}`);
});
test('a Volley that runs its 6 seconds isn\'t standing idle', () => {
  const t = Coach.read(file)[0], base = player(900), cast = key => ({ ...base, casts: [{ key, t: 2000, begin: 2000, target: 'Boss' }, ...base.casts.filter(c => c.t > 8200)] });
  const idle = key => Coach.judge([{ track: t, p: cast(key) }]).idle; assert.ok(idle('Arcane Shot') > idle('Volley'), 'only the Volley fills the time');
});
