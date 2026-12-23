const test = require('node:test'), assert = require('node:assert'), C = require('../src/core.js'), D = require('../src/demo.js'), B = require('../src/base.js');
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, a + ' vs ' + b);
const L = (o = {}) => ({ v: 2, name: 'a', code: 'c', fight: 1, dur: 100000, amt: 100, cpm: 10, idle: .1, crit: .2, swaps: 0, ab: {}, buffs: {}, seq: [], gear: [], talents: null, ...o });
const ab = (n, cpm, dps = 0, first = 1000) => ({ n, cpm, hpm: cpm, first, gap: 5000, dps, auto: false });
test('ranges and shares', () => {
  const b = B.aggregate([1, 2, 3, 4, 5].map(i => L({ ab: i < 5 ? { Zap: ab(i, i, 10) } : {}, seq: Array.from({ length: i < 5 ? i : 0 }, (_, k) => ['Zap', k * 1000]) })));
  near(b.ab.Zap.share, .8); near(b.ab.Zap.cpm.med, 2.5); near(b.ab.Zap.cpm.lo, 1.75); assert.equal(b.ab.Zap.uses.length, 3); near(b.ab.Zap.uses[1].med, 1000);
});
test('timing counts only fights still going', () => {
  const h = B.heat([L({ dur: 100, seq: [['Z', 10], ['Z', 12], ['Z', 60]] }), L({ dur: 50, seq: [['Z', 10]] })], 'Z', 100, 4);
  assert.deepEqual(h, [1, 0, 1, 0]);
});
test('typical opener is the common one', () => {
  const s = k => L({ seq: k.split('').map((x, i) => [x, i * 1000]) }); const o = B.opener([s('ABC'), s('ABC'), s('ABD'), s('XYZ')], 3);
  assert.equal(o.map(x => x.key).join(''), 'ABC'); near(o[0].share, .75);
});
test('goals', () => {
  const top = Array.from({ length: 10 }, () => L({ ab: { Zap: ab(20, 12, 60), Cool: ab(2, 1, 0, 5000), 'Major Mana Potion': ab(1, .5, 0, 60000) }, seq: [['Zap', 0], ['Cool', 5000], ['Cool', 60000], ['Major Mana Potion', 60000]], buffs: { 'Elixir of X': { up: 1, pull: true, n: 1 } }, gear: [{ slot: 0, id: 1, name: 'Hat', enchant: 'Shiny' }] }));
  const me = L({ ab: { Zap: ab(10, 6, 30), Cool: ab(1, .5, 0, 30000), Odd: ab(9, 5, 5) }, gear: [{ slot: 0, id: 2, name: 'Cap', enchant: null }] });
  const g = B.goals(me, B.aggregate(top)).todo, t = g.map(x => x.title); near(g[0].impact, 30);
  for (const x of ['Cast Zap more often', 'Use Cool 2 times', 'Use a Major Mana Potion during the fight', 'Bring these consumables', 'Enchant your head']) assert.ok(t.includes(x), x + ' / ' + t);
  assert.equal(B.goals(top[0], B.aggregate(top)).todo.length, 0);
});
const io = (o = {}) => ({ ranks: async p => ({ more: false, rankings: Array.from({ length: 12 }, (_, i) => ({ name: 'p' + i, code: 'c' + i, fight: 1 })) }), log: async e => ({ sum: L({ name: e.name }), icons: {} }), left: () => null, wait: async () => {}, save: async () => {}, tick: () => {}, stopped: () => false, ...o });
test('collector skips private logs, takes the next, resumes without refetching', async () => {
  let calls = 0, stop = false; const log = async e => { if (e.name === 'p1') throw new Error('private'); calls++; if (calls === 4) stop = true; return { sum: L({ name: e.name }), icons: {} }; };
  const b = { target: 10, logs: [], icons: {} }; await B.collect(b, io({ log, stopped: () => stop })); assert.equal(b.logs.length, 4); assert.ok(!b.done);
  stop = false; await B.collect(b, io({ log })); assert.equal(b.logs.length, 10); assert.equal(calls, 10); assert.ok(b.done); assert.equal(b.failed, 1); assert.equal(b.logs[1].rank, 3);
});
test('collector waits when the allowance runs low or the server says so', async () => {
  let waits = [], frac = .03, hit = 0; const b = { target: 5, logs: [], icons: {} };
  await B.collect(b, io({ left: () => ({ frac, resetMs: 1000 }), wait: async ms => { waits.push(ms); frac = .9; }, log: async e => { if (++hit === 3) throw Object.assign(new Error('429'), { limited: true }); return { sum: L({ name: e.name }), icons: {} }; } }));
  assert.equal(b.logs.length, 5); assert.deepEqual(waits, [4000, 4000]);
});

test('a baseline of one setup: goes further down the rankings, reuses logs, never reads a misfit twice', async () => {
  const mine = { tree: { 1: 5, 2: 5 }, hands: 'two' }, off = { tree: { 1: 5, 2: 5 }, hands: 'dual' }, far = { tree: { 1: 1, 3: 9 }, hands: 'two' };
  const kind = i => i % 3 === 0 ? mine : i % 3 === 1 ? off : far, num = e => +e.name.slice(1), peeked = [], read = []; let stop = false;
  const x = io({ ranks: async p => ({ more: p < 8, rankings: Array.from({ length: 10 }, (_, i) => ({ name: 'p' + ((p - 1) * 10 + i), code: 'c', fight: 1 })) }), stopped: () => stop,
    peek: async e => { peeked.push(e.name); if (e.name === 'p6') throw new Error('private'); if (peeked.length === 20) stop = true; return kind(num(e)); }, log: async e => { read.push(e.name); return { sum: L({ name: e.name, ...kind(num(e)) }), icons: {} }; }, have: k => k === 'c#1#p0' ? L({ name: 'p0', ...mine }) : k === 'c#1#p1' ? L({ name: 'p1', ...off }) : null });
  const b = { target: 20, logs: [], icons: {}, like: mine }; await B.collect(b, x); assert.ok(!b.done && b.logs.length > 3); const n = b.logs.length;
  stop = false; await B.collect(b, x); assert.ok(b.done); assert.equal(b.logs.length, 20); assert.ok(b.logs.every(l => l.hands === 'two' && l.tree[1] === 5)); assert.ok(n < 20);
  assert.ok(!peeked.includes('p0') && !read.includes('p0') && !peeked.includes('p1')); assert.equal(new Set(read).size, read.length);
  const again = peeked.filter((v, i) => peeked.indexOf(v) !== i); assert.ok(again.every(n => +n.slice(1) % 3 === 0)); assert.equal(b.logs.at(-1).rank, 61);
  const c = { target: 100, logs: [], icons: {}, like: mine }; await B.collect(c, x); assert.ok(c.done); assert.equal(c.logs.length, 26); assert.equal(c.looked, 80);
});
