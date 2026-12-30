const test = require('node:test'), assert = require('node:assert/strict');
const C = require('../src/core.js'), CL = require('../src/classes.js'), P = require('../src/paladin.js'), R = require('../src/rotation.js'), W = require('../src/whole.js'), B = require('../src/base.js'), F = require('./paladin.fixture.js');
const N = C.normalize, tips = (raw, m = P) => { const p = N(raw), s = m.of(p), x = s.play(p); return { p, x, s, list: s.advice(p, s.sheet(p), x), titles: s.advice(p, s.sheet(p), x).map(t => t.title).join('\n') }; };
const row = (o, k) => { const r = o.s.rows.find(v => v.k === k); return r.show(o.s.add([o.x])); };

test('talents say which spec it is, unless what they did says otherwise', () => {
  for (const [f, s] of [[F.retGood, 'Retribution'], [F.protGood, 'Protection'], [F.holyGood, 'Holy']]) { const p = N(f({ spec: 'Unknown' })); assert.equal(P.specOf(p), s); assert.equal(CL.of(p), P.SPECS[s]); }
  assert.equal(P.specOf(N(F.ret({ build: 'shock' }))), 'Retribution', 'the Holy Shock build is still Retribution');
  assert.equal(P.specOf(N(F.ret({ build: 'holy', healed: [] }))), 'Retribution', 'a Holy build played for damage');
  assert.deepEqual([F.retGood(), F.protGood(), F.holyGood()].map(r => N(r).role), ['dps', 'tank', 'heal']);
  const noTree = F.holyGood(); noTree.info = []; assert.equal(P.specOf(N(noTree)), 'Holy', 'falls back to the name of the spec');
  assert.equal(CL.both(N(F.retGood()), N(F.holyGood())), null, 'different specs are never judged by each other\'s rules');
  assert.equal(CL.both(N(F.retGood()), N(F.retPoor())).id, 'Paladin Retribution');
});
test('every talent has a number, a text and a use', () => {
  const m = P.SPECS.Holy; assert.equal(m.T.size, 51); for (const n of m.T.keys()) assert.ok(m.textOf(n, 1).length > 10 && Object.values(m.IDS).includes(n), n); for (const n of Object.keys(m.FOR)) assert.ok(m.T.has(n), n);
});
test('cooldowns follow talents', () => {
  const p = N(F.retGood()), q = N(F.protGood()), h = N(F.holyGood()), cd = P.SPECS.Holy.cooldown;
  assert.equal(cd('Judgement', N(F.ret({ build: 'shock' }))), 8000); assert.equal(cd('Holy Strike', p), 10000); assert.equal(cd('Holy Strike', q), 6000); assert.equal(cd('Exorcism', h), 15000); assert.equal(cd('Seal of Command', p), 0); assert.equal(cd('Goblin Sapper Charge', p), null);
});

/* ---- Retribution ---- */
test('Retribution: a good fight has nothing to fix', () => { const g = tips(F.retGood()); assert.equal(g.titles, ''); assert.equal(row(g, 'judge'), '15 of 16'); assert.equal(row(g, 'copies'), '3.0'); assert.equal(row(g, 'seal'), '100%'); });
test('Retribution: finds what was missed', () => {
  const b = tips(F.retPoor()); for (const t of [/Press Judgement/, /Press Holy Strike/, /Hammer of Wrath under 20%/, /spare mana on Consecration/, /Keep a seal up/, /Stay in reach/, /after the third swing/, /after one swing/, /Keep a judgement/]) assert.match(b.titles, t);
  assert.equal(b.x.how.n, 0); assert.ok(b.x.how.room >= 4 && b.x.how.room <= 5); assert.ok(Math.abs(b.x.s.lost - 17500) < 200, 'out of reach for 17.5 s, ' + b.x.s.lost); assert.ok(b.list.slice(0, 5).every(t => t.dps > 0), 'the ones worth damage come first');
});
test('Retribution: copies of a seal', () => {
  const soon = tips(F.ret({ a: 1, b: 1 })); assert.match(soon.titles, /too soon/); assert.equal(row(soon, 'copies'), '1.0'); assert.doesNotMatch(soon.titles, /third swing/);
  assert.match(tips(F.ret({ a: 99, b: 1 })).titles, /Swap seals to use Unsealed Wrath/); assert.equal(tips(F.ret({ a: 6, b: 1 })).x.extra.length > 3, true);
  const other = tips(F.ret({ a: 99, b: 0, build: 'shock' })); assert.equal(other.x.copies, null); assert.doesNotMatch(other.titles, /Unsealed|third swing/, 'the other build isn\'t told to swap seals');
});
test('Retribution: recasting a seal that is still up', () => { const b = tips(F.ret({ a: 99, b: 0, build: 'shock', again: true })); assert.match(b.titles, /Let your seal run out/); assert.ok(b.x.early.length > 5); assert.equal(tips(F.ret({ a: 99, b: 0, build: 'shock' })).x.early.length, 0); });
test('Retribution: pauses with nothing ready are not mistakes', () => {
  const p = N(F.retGood()), q = N(F.retPoor()), r = R.both(q, p); assert.equal(r.b.filler, false); assert.equal(R.totals(r.b, 0, p.dur).n('gap'), 0); assert.ok(r.b.resting > 20000);
  for (const g of r.a.list.filter(x => x.kind === 'gap')) assert.ok(g.up.length, 'something was ready'); assert.ok(R.habits(r.a.list).some(h => h.id === 'late|Judgement||'), 'Judgement pressed late');
  const t = R.totals(r.a, 0, p.dur); assert.ok(t.missed >= 12 && t.missed <= 20, 'only what was ready counts as a missed cast, ' + t.missed); assert.equal(r.a.away, 0, 'still swinging, so never away');
  const left = F.retPoor(); for (const k of ['casts', 'damage']) left[k] = left[k].filter(e => e.timestamp < 85000 || e.timestamp > 105000); assert.ok(R.both(N(left), p).a.away > 14000, 'really gone for 20 seconds');
  assert.ok(Math.abs(r.facts[1].Judgement.v - 330 * 14 / 15) < 1, 'Judgement gets the credit for the judgement it lands'); assert.equal(r.facts[1]['Seal of Command (Rank 5)'].v, 0, 'casting a seal does no damage itself');
});
test('Retribution: what each hit should do', () => { const s = P.SPECS.Retribution.sheet(N(F.retGood())); const h = s.rows['Holy Strike']; assert.ok(h.should > h.base); assert.ok(Math.abs(h.mult - 1.06 * 1.2) < 1e-9); assert.equal(h.mana, 18, 'Benediction takes 10% off'); assert.equal(s.rows['Judgement of Command'].did, 330); });

/* ---- Protection ---- */
test('Protection: a good fight has nothing big to fix', () => { const g = tips(F.protGood()); assert.equal(g.titles, 'Press Swift Judgement every minute'); assert.equal(row(g, 'fury'), '100%'); assert.equal(row(g, 'creed'), '98%'); assert.equal(g.x.danger.find(d => d.took > .6).wall, 'Templar\'s Bulwark'); assert.equal(g.x.danger.filter(d => d.took > .6).length, 1); });
test('Protection: finds what was missed', () => {
  const b = tips(F.protPoor()); assert.match(b.titles.split('\n')[0], /Righteous Fury/); for (const t of [/Templar's Bulwark/, /Holy Shield up for the big hits/, /Press Holy Shield/, /Press Holy Strike/, /more Defense/]) assert.match(b.titles, t);
  const bad = b.x.danger.filter(d => d.took > .6); assert.equal(bad.length, 2); [46000, 90000].forEach((t, i) => assert.ok(bad[i].t <= t && bad[i].t > t - 5000, 'around ' + t)); assert.ok(bad.every(d => d.ready && !d.wall && d.by === 'Crushing Blow')); assert.equal(b.x.kinds.crit, 4); assert.equal(row(b, 'avoid'), '20%');
  const g = tips(F.protGood()); assert.ok(g.x.tps.up > b.x.tps.up * 3, 'Righteous Fury and more casts make several times the threat'); assert.equal(g.x.soaked, 55 * 50);
});
test('Protection: jumbled damage taken gives the same answer', () => { const r = F.protPoor(), x = tips(r).x.danger; r.taken.reverse(); assert.deepEqual(tips(r).x.danger, x); });

/* ---- Holy ---- */
test('Holy: a good fight has nothing to fix', () => { const g = tips(F.holyGood()); assert.equal(g.titles, ''); assert.equal(row(g, 'vigil'), '2 of 2'); assert.equal(g.x.shock.n, 11, 'free Holy Shocks are left out'); assert.equal(g.x.oath.name, 'Tank'); });
test('Holy: finds what was missed', () => {
  const b = tips(F.holyPoor()); for (const t of [/Lay on Hands/, /while the raid is hurt/, /Holy Shock more often/, /Light's Vigil with Holy Shock/, /Holy Light after a crit/, /Oath to Tank/, /Stop more Flash of Light/, /Divine Favor for a big heal/]) assert.match(b.titles, t);
  assert.equal(b.x.lostVigil.length, 2); assert.equal(b.x.idle.length, 2); assert.ok(b.x.idle.every(i => i.len > 4000 && i.len < 8100)); assert.equal(b.x.fallen[0].name, 'Mage'); assert.equal(b.x.fallen[0].doing, 'Nothing'); assert.ok(b.list.every(t => t.dps == null), 'no damage figures for a healer');
});
test('Holy: measured by healing, with overhealing kept apart', () => {
  const [p, q] = [F.holyPoor(), F.holyGood()].map(N); assert.equal(C.byOf(p, q), 'heal'); const a = C.measure(p, 0, p.dur), b = C.measure(q, 0, q.dur), ex = C.explain(a, b);
  assert.ok(a.dps > 0 && a.over > .5 && b.over < .25); assert.ok(Math.abs(Object.values(ex.tot).reduce((x, y) => x + y) - ex.gap) < 1e-6, 'the four causes add up'); assert.ok(ex.tot.land < 0, 'overhealing counts against the poor one');
  for (const r of ex.rows) assert.ok(Math.abs(r.use + r.land + r.size + r.crit - r.gap) < 1e-6, r.key); const ad = C.advise(p, q, a, b, ex); assert.match(ad.notes[0].text, /Healing depends/); assert.ok(ad.todo.some(t => t.title === 'Overheal less') && !ad.todo.some(t => /^Use .* more often$|gaps between/.test(t.title)));
  assert.equal(C.byOf(p, N(F.retGood())), 'dmg', 'a healer and a damage dealer are compared by damage');
});
test('Holy: only pauses while people were hurt count', () => {
  const calm = F.holyPoor(); calm.hurt = calm.hurt.map((v, s) => s >= 23 && s <= 32 ? 0 : v); const p = N(calm), q = N(F.holyGood()), gaps = r => R.totals(r, 0, p.dur).list.filter(x => x.kind === 'gap');
  assert.equal(gaps(R.both(N(F.holyPoor()), q).a).length, 2); assert.equal(gaps(R.both(p, q).a).length, 1); assert.equal(tips(calm).x.idle.length, 1); assert.equal(R.totals(R.both(p, q).a, 0, p.dur).cost, 0, 'no invented damage figure');
});
test('Holy: who carried the Oath', () => {
  const r = F.holyGood(); r.given = []; let x = tips(r); assert.equal(x.x.oath.name, 'Tank', 'worked out from the bigger heals'); assert.ok(x.x.oath.guess);
  x = tips(F.holyGood({ oath: null })); assert.equal(x.x.oath, null); assert.match(x.titles, /Swear your Oath of Light/); r.given = []; assert.doesNotMatch(tips(r).titles, /Swear your Oath/, 'not claimed when the log can\'t tell');
});
test('Holy: heals by the mana the log says they cost', () => { const s = P.SPECS.Holy.sheet(N(F.holyGood())), f = s.rows['Flash of Light']; assert.equal(f.mana, 140); assert.equal(s.rows['Holy Light'].mana, 660); assert.ok(f.over > .15 && f.over < .25); assert.ok(Math.abs(f.each / 140 - f.perMana) < 1e-9); assert.equal(P.SPECS.Holy.sheet(N(F.retGood())), null); });

/* ---- the rest of LogDuel ---- */
test('whole reports, baselines and saved files', () => {
  for (const [a, b, id, by] of [[F.retPoor, F.retGood, 'Paladin Retribution', 'dmg'], [F.protPoor, F.protGood, 'Paladin Protection', 'dmg'], [F.holyPoor, F.holyGood, 'Paladin Holy', 'heal']]) {
    const it = W.pack([a(), b()]), s = W.summary([it, it]), m = CL.ALL[id]; assert.equal(s.mod, id); assert.equal(s.by, by); assert.ok(s.tips.length && s.tips.every(t => t.n === 2)); for (const r of m.rows) if (r.show(s.play[0]) != null) assert.doesNotMatch(String(r.show(s.play[0])), /NaN|undefined/);
    const direct = m.rows.map(r => r.show(m.add([m.play(N(a()))]))), saved = m.rows.map(r => r.show(m.add([m.play(N(W.unpack(it)[0]))]))); assert.deepEqual(saved, direct, 'a saved file gives the same numbers');
    const logs = Array.from({ length: 6 }, () => JSON.parse(JSON.stringify(B.summarize(N(b()))))), me = B.summarize(N(a())), agg = B.aggregate(logs), g = B.goals(me, agg); assert.equal(agg.play.cls, id); assert.ok(g.todo.length); assert.doesNotMatch(JSON.stringify(g), /NaN|undefined/); if (by === 'heal') assert.ok(!g.todo.some(t => /gaps between casts/.test(t.title)) && me.over > .5);
  }
});
test('damaged logs never break it', () => {
  const harm = { 'no mana': r => r.casts.forEach(c => { delete c.classResources; }), 'no info': r => { r.info = []; }, 'no buffs': r => { r.buffs = null; }, 'few casts': r => { r.casts = r.casts.slice(0, 3); }, 'no damage': r => { r.damage = []; }, 'no heals': r => { delete r.heals; }, 'no damage taken': r => { delete r.taken; delete r.hurt; delete r.fallen; }, 'no health': r => [...r.damage, ...r.taken || []].forEach(e => { delete e.resourceActor; }), 'dead early': r => { r.deaths = [{ type: 'death', targetID: r.playerId, timestamp: 25000 }]; }, 'no debuffs': r => { r.debuffs = []; } };
  for (const f of [F.retPoor, F.protPoor, F.holyPoor]) for (const [n, h] of Object.entries(harm)) { const raw = f(), g = f(); h(raw); const p = N(raw), q = N(g), m = CL.of(p); assert.doesNotThrow(() => { const x = m.play(p), l = m.advice(p, m.sheet(p), x), rot = R.both(p, q), a = C.measure(p, 0, p.dur, C.byOf(p, q)), b = C.measure(q, 0, q.dur, C.byOf(p, q)); C.advise(p, q, a, b, C.explain(a, b)); assert.doesNotMatch(JSON.stringify([l, x && m.log(x), x && m.rows.map(r => r.show(m.add([x])))]), /NaN|undefined|Infinity/); assert.ok(rot); }, n); }
});
