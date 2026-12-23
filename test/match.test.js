const test = require('node:test'), assert = require('node:assert'), M = require('../src/match.js');
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' vs ' + b);
const pd = (list, extra = {}) => ({ data: { playerDetails: { dps: list.map(([type, spec], i) => ({ id: i + 1, name: 'P' + (i + 1), type, specs: [{ spec, count: 1 }], combatantInfo: i ? [] : { gear: extra.gear || [] } })), healers: [], tanks: [] } } });
const G = (...x) => x.map(([slot, id, itemLevel]) => ({ slot, id, itemLevel }));
const H = ['Hunter', 'Survival'], W = ['Warrior', 'Fury'], A = ['Warrior', 'Arms'], S = ['Shaman', 'Restoration'];
test('team comparison', () => {
  const a = M.read(pd([H, W, W, S]), { id: 1 }), b = M.read(pd([H, W, A, S]), { id: 1 }), c = M.read(pd([H, W, S, S, S]), { id: 1 });
  near(M.comp(a, a), 1); near(M.comp(a, b), (1 + .75) / 2); near(M.comp(a, c), 3 / 5); assert.deepEqual(M.compDiff(a, c), [{ cls: 'Shaman', d: 2 }, { cls: 'Warrior', d: -1 }]);
});
test('gear: rings on either finger, shirt ignored', () => {
  const a = M.read(pd([H], { gear: G([0, 1, 60], [3, 99, 1], [10, 5, 60], [11, 6, 60], [15, 8, 60]) }), { id: 1 }), b = M.read(pd([H], { gear: G([0, 2, 70], [10, 6, 60], [11, 7, 60], [15, 8, 60]) }), { id: 1 }), g = M.gear(a, b);
  assert.equal(g.of, 4); assert.equal(g.same, 2); near(g.ilvl, 2.5); assert.ok(g.weapons);
  assert.ok(M.judge(a, b, { gear: 'similar' }).ok); assert.ok(!M.judge(a, b, { gear: 'close' }).ok); assert.ok(M.judge(a, b, {}).ok);
});
test('hidden names: only accepted when there is no doubt', () => {
  assert.equal(M.read(pd([H, W]), { name: 'Hidden', cls: 'Hunter', spec: 'Survival' }).id, 1); assert.equal(M.read(pd([H, H, W]), { name: 'Hidden', cls: 'Hunter', spec: 'Survival' }), null);
});
const info = M.read(pd([H, W, W, S]), { id: 1 }), me = { code: 'mine', fight: 1, name: 'Me', dur: 100000, dps: 500, info };
const rank = n => Array.from({ length: n }, (_, i) => ({ name: 'R' + i, amount: 1000 - i, dur: i % 2 ? 105000 : 150000, code: 'c' + i, fight: 1 }));
test('search: kill time filter, order, private logs, never yourself, resumable', async () => {
  const list = [{ name: 'Me', amount: 500, dur: 100000, code: 'other', fight: 2 }, ...rank(40)], opened = [];
  const io = { ranks: async p => ({ more: p < 2, rankings: list.slice((p - 1) * 25, p * 25) }), peek: async e => { opened.push(e.name); if (e.name === 'R3') throw new Error('private'); return info; }, stopped: () => false, tick() {} };
  const st = M.fresh(); await M.search(st, me, { time: .1, comp: 'close' }, io, 4, 99);
  assert.deepEqual(st.hits.map(h => h.name), ['R1', 'R5', 'R7', 'R9']); assert.equal(st.skipped, 1);
  await M.search(st, me, { time: .1, comp: 'close' }, io, 99, 99); assert.equal(st.hits.length, 19); assert.ok(st.done); assert.equal(new Set(opened).size, opened.length); assert.equal(st.inTime, 20);
});
test('search: near misses, and an allowance stop keeps its place', async () => {
  let n = 0; const other = M.read(pd([H, S, S, S]), { id: 1 }), io = { ranks: async () => ({ more: false, rankings: rank(20) }), peek: async () => { if (++n === 3) throw Object.assign(new Error(''), { limited: true }); return other; }, stopped: () => false, tick() {} };
  const st = M.fresh(); await assert.rejects(M.search(st, me, { comp: 'close' }, io)); assert.equal(st.queue[0].name, 'R2');
  await M.search(st, me, { comp: 'close' }, io); assert.equal(st.hits.length, 0); assert.equal(st.near.length, 5); assert.equal(st.opened, 20);
});

test('setup: talents within a few points, and the same weapon style', () => {
  const T = (o) => Object.entries(o).map(([id, rank]) => ({ id: +id, rank, nodeID: 1 })), C = require('../src/core.js');
  const mk = (tree, off) => { const d = pd([H], { gear: [...G([15, 8, 60]), { slot: 16, id: off || 0, icon: 'inv_sword_1.jpg' }] }); d.data.playerDetails.dps[0].combatantInfo.talentTree = T(tree); return M.read(d, { id: 1 }); };
  const a = mk({ 1: 5, 2: 3, 3: 1 }), b = mk({ 1: 5, 2: 4 }), c = mk({ 1: 1, 4: 5, 2: 3 }), d = mk({ 1: 5, 2: 3, 3: 1 }, 77);
  assert.equal(C.talentGap(a.tree, b.tree), 1); assert.equal(C.talentGap(a.tree, c.tree), 5); assert.equal(a.hands, 'two'); assert.equal(d.hands, 'dual');
  const o = { talents: 3, hands: 'same' }; assert.ok(M.judge(a, b, o).ok); assert.ok(!M.judge(a, c, o).ok); assert.ok(!M.judge(a, d, o).ok); assert.ok(M.judge(a, d, { talents: 3, hands: '' }).ok); assert.ok(M.judge(a, c, { talents: '', hands: 'same' }).ok);
  assert.ok(!M.judge(a, info, o).ok); assert.ok(M.judge(info, c, o).ok);
  assert.equal(C.handsOf([{ slot: 15, id: 1 }, { slot: 16, id: 2, icon: 'inv_shield_03.jpg' }]), 'shield'); assert.equal(C.handsOf([{ slot: 17, id: 1 }]), null);
});
