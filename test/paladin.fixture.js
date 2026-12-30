// Made-up Paladin fights in the shape of real logs, for the unit and browser checks: one good and one poor player of each spec. Not based on any real log.
const D = require('../src/paladin-data.js');
const num = n => +Object.entries(D.IDS).filter(([, x]) => x === n).pop()[0];
// "05-5" style strings, one digit per talent, one part per tree.
function tree(s) { const by = { H: [], P: [], R: [] }; for (const t of D.TALENTS) by[t[1]].push(t); return s.split('-').flatMap((part, i) => [...part].map((c, j) => ({ t: Object.values(by)[i][j], rank: +c })).filter(x => x.rank).map(({ t, rank }) => { if (!t || rank > t[2]) throw new Error('bad build ' + s); return { id: num(t[0]), rank }; })); }
const BUILDS = { wrath: '050050002-503-05233011201301351', shock: '05025210221021--0523300121130133', prot: '-05302102313501531-50233000201', holy: '55320015022101251-503020005001' };
const ID = { Melee: 1, 'Judgement': 20271, 'Swift Judgement': 1310994, 'Judgement of Command (Rank 5)': 20966, 'Judgement of Righteousness (Rank 8)': 20286, 'Judgement of Fury (Rank 7)': 20414, 'Judgement of the Crusader (Rank 6)': 20303, 'Judgement of Light (Rank 4)': 20346, 'Seal of Command (Rank 5)': 20920, 'Seal of Command': 20424, 'Seal of Righteousness (Rank 8)': 20293, 'Seal of Fury (Rank 7)': 20423, 'Seal of the Crusader (Rank 6)': 20308,
  'Holy Strike (Rank 8)': 10333, 'Consecration (Rank 5)': 20924, 'Exorcism (Rank 6)': 10314, 'Hammer of Wrath (Rank 3)': 24239, 'Holy Shock (Rank 4)': 20930, 'Holy Shield (Rank 4)': 1239570, 'Divine Favor': 20216, 'Templar\'s Bulwark': 1311015, 'Lay on Hands (Rank 3)': 10310, 'Flash of Light (Rank 6)': 19943, 'Holy Light (Rank 9)': 25292, 'Light\'s Vigil (Rank 3)': 1311595, 'Oath of Light': 1328548, 'Righteous Fury': 25780, 'Vengeance': 20055, 'Infusion of Light': 53576, 'Restore Mana': 17531, 'Crushing Blow': 777 };
const COST = { 'Judgement': 90, 'Seal of Command (Rank 5)': 210, 'Seal of Righteousness (Rank 8)': 200, 'Seal of Fury (Rank 7)': 200, 'Seal of the Crusader (Rank 6)': 160, 'Holy Strike (Rank 8)': 20, 'Consecration (Rank 5)': 565, 'Hammer of Wrath (Rank 3)': 425, 'Holy Shock (Rank 4)': 325, 'Holy Shield (Rank 4)': 240, 'Flash of Light (Rank 6)': 140, 'Holy Light (Rank 9)': 660, 'Light\'s Vigil (Rank 3)': 1070 };
const START = 5000, BOSS = 90, BOSSHP = 600000;
/* plan: [ability, time it finishes, { cast: length of its cast bar, on: target }]. dmg: [name, time, amount, extra]. took, healed and buffs in the same spirit. */
function log({ id = 5, name = 'Aldric', spec, build, dur = 120000, plan, dmg = [], took = [], healed = null, buffs = {}, pull = [], marks = [], hurt, given, fallen, deaths = [], raidDeaths = [], mh = [18520, 2], shield = false, mana = 6000, regen = 60, sp = 300 }) {
  const at = t => START + Math.round(t), T = tree(BUILDS[build]), casts = [], damage = [], ev = (type, t, n, x) => ({ type, timestamp: at(t), sourceID: id, targetID: BOSS, abilityGameID: ID[n], ...x });
  let left = mana, clock = 0; const max = mana, stamp = (t, n) => { left = Math.min(max, left + regen * Math.max(0, t - clock) / 1000); clock = Math.max(clock, t); const now = left; if (n === 'Restore Mana') left = Math.min(max, left + 1800); left = Math.max(0, left - (COST[n] || 0)); return { resourceActor: 1, attackPower: 2100, spellPower: sp, classResources: [{ type: 0, amount: Math.round(now), max, ...(COST[n] ? { cost: COST[n] } : {}) }] }; };
  for (const [n, t, o = {}] of [...plan].sort((a, b) => a[1] - b[1])) { if (o.cast) casts.push(ev('begincast', t - o.cast, n, { targetID: o.on ?? BOSS })); if (!o.stop) casts.push(ev('cast', t, n, { targetID: o.on ?? BOSS, ...stamp(t, n) })); }
  for (const [n, t, amount, x = {}] of dmg) if (t <= dur) damage.push(ev('damage', t, n, { hitType: 1, amount, unmitigatedAmount: Math.round(amount * (n === 'Melee' ? 1.5 : 1)), resourceActor: 2, hitPoints: Math.max(1, Math.round(BOSSHP * (1 - t / dur))), maxHitPoints: BOSSHP, ...x }));
  const actors = [{ id, name, type: 'Player', subType: 'Paladin' }, { id: BOSS, name: 'Boss', type: 'NPC', subType: 'Boss' }, ...[[20, 'Tank'], [21, 'Rogue'], [22, 'Mage'], [23, 'Priest']].map(([i, n]) => ({ id: i, name: n, type: 'Player', subType: 'Warrior' }))];
  const gear = Array.from({ length: 19 }, (_, i) => i === 15 ? { id: mh[0], itemLevel: 63 } : i === 16 && shield ? { id: 12602, itemLevel: 62, icon: 'inv_shield_01.jpg' } : { id: 0 });
  return { report: { code: 'PALADINtest00001', title: 'Test', startTime: 0, phases: [], masterData: { abilities: Object.entries(ID).map(([n, gameID]) => ({ gameID, name: n })), actors } },
    fight: { id: 1, name: 'Boss', encounterID: 9, kill: true, startTime: START, endTime: START + dur, enemyNPCs: [{ id: BOSS }] }, playerId: id, spec, details: null,
    buffs: { data: { auras: Object.entries(buffs).map(([n, b]) => ({ name: n, guid: ID[n], bands: b.map(([x, y]) => ({ startTime: at(x), endTime: at(Math.min(y, dur)) })) })) } }, info: [{ talentTree: T, gear, auras: pull.map(n => ({ name: n, ability: ID[n], source: id })) }],
    deaths: [...deaths.map(t => ({ type: 'death', targetID: id, timestamp: at(t) })), ...raidDeaths.map(([who, t]) => ({ type: 'death', targetID: who, timestamp: at(t) }))],
    debuffs: marks.flatMap(([n, a, b, who = id]) => [{ type: 'applydebuff', timestamp: at(a), sourceID: who, targetID: BOSS, abilityGameID: ID[n] }, { type: 'removedebuff', timestamp: at(b), sourceID: who, targetID: BOSS, abilityGameID: ID[n] }]), casts, damage,
    taken: took.map(([n, t, amount, x = {}]) => ({ type: 'damage', timestamp: at(t), sourceID: BOSS, targetID: id, abilityGameID: ID[n], hitType: 1, amount, resourceActor: 2, hitPoints: 5000, maxHitPoints: 8000, ...x })), foes: [],
    ...(healed ? { heals: healed.map(([n, t, amount, over, who, x = {}]) => ({ type: 'heal', timestamp: at(t), sourceID: id, targetID: who, abilityGameID: ID[n], hitType: 1, amount, overheal: over, ...x })), hurt, given, fallen: fallen?.map(f => ({ ...f, t: at(f.t) })) } : {}) };
}
const every = (from, step, to) => { const o = []; for (let t = from; t < to; t += step) o.push(t); return o; };

/* ---- Retribution ---- */
const SOC = 'Seal of Command (Rank 5)', SOR = 'Seal of Righteousness (Rank 8)', JOC = 'Judgement of Command (Rank 5)';
// stints: how many swings to stay on each seal. gap: a stretch out of reach. Swings come every 3.5 seconds.
function ret({ a = 3, b = 1, judge = 8000, strike = 10000, cons = 8000, how = true, gap = null, bare = null, dur = 120000, again = false, ...o } = {}) {
  const plan = [['Seal of the Crusader (Rank 6)', 100], ['Judgement', 900]], dmg = [], bands = { [SOC]: [], [SOR]: [], 'Seal of the Crusader (Rank 6)': [[100, 1500]], Vengeance: [[4000, dur]] }; let seal = SOC, n = 0, since = 1500; plan.push([SOC, 1500]);
  for (const t of every(2000, 3500, dur)) {
    if (gap && t > gap[0] && t < gap[1]) continue; const naked = bare && t > bare[0] && t < bare[1]; dmg.push(['Melee', t, 600]); n++; if (!naked) dmg.push([seal === SOC ? 'Seal of Command' : SOR, t + 10, seal === SOC ? 200 : 120]);
    if (n >= (seal === SOC ? a : b) && t + 700 < dur) { bands[seal].push([since, t + 200]); seal = seal === SOC && b ? SOR : SOC; since = t + 200; n = 0; plan.push([seal, t + 200]); } else if (again && n % 2 === 0) plan.push([seal, t + 200]);
  }
  bands[seal].push([since, dur]); if (bare) for (const k of [SOC, SOR]) bands[k] = bands[k].flatMap(([x, y]) => [[x, Math.min(y, bare[0])], [Math.max(x, bare[1]), y]].filter(([p, q]) => q > p));
  for (const t of every(judge + 900, judge, dur)) { plan.push(['Judgement', t]); dmg.push([JOC, t + 20, 330]); } for (const t of every(3000, strike, dur)) { plan.push(['Holy Strike (Rank 8)', t]); dmg.push(['Holy Strike (Rank 8)', t + 20, 700]); }
  if (cons) for (const t of every(5000, cons, dur)) { plan.push(['Consecration (Rank 5)', t]); for (let i = 1; i <= 8; i++) dmg.push(['Consecration (Rank 5)', t + i * 1000, 60, { tick: true }]); }
  if (how) for (const t of every(dur * .8 + 1500, 6000, dur)) { plan.push(['Hammer of Wrath (Rank 3)', t]); dmg.push(['Hammer of Wrath (Rank 3)', t + 100, 750]); }
  return log({ spec: 'Retribution', build: 'wrath', dur, plan, dmg, buffs: bands, marks: [['Judgement of the Crusader (Rank 6)', 1000, dur]], regen: 120, ...o });
}
const retGood = o => ret({ ...o }), retPoor = o => ret({ id: 6, name: 'Rusty', a: 6, b: 2, judge: 14000, strike: 16000, cons: 40000, how: false, gap: [40000, 55000], bare: [70000, 80000], marks: [['Judgement of the Crusader (Rank 6)', 1000, 30000]], ...o });

/* ---- Protection ---- */
function prot({ shield = 10000, strike = 6000, fury = true, spike = null, bulwark = null, crits = 0, dur = 120000, ...o } = {}) {
  const F = 'Seal of Fury (Rank 7)', plan = [], dmg = [], took = [], healed = [], bands = []; for (const t of every(500, 30000, dur)) plan.push([F, t]);
  for (const t of every(1000, 8000, dur)) { plan.push(['Judgement', t]); dmg.push(['Judgement of Fury (Rank 7)', t + 20, 240]); } for (const t of every(2500, strike, dur)) { plan.push(['Holy Strike (Rank 8)', t]); dmg.push(['Holy Strike (Rank 8)', t + 20, 300]); }
  for (const t of every(4000, shield, dur)) { plan.push(['Holy Shield (Rank 4)', t]); bands.push([t, t + 8000]); for (let i = 1; i <= 4; i++) dmg.push(['Holy Shield (Rank 4)', t + i * 2000, 200]); } for (const t of every(5500, 8000, dur)) { plan.push(['Consecration (Rank 5)', t]); for (let i = 1; i <= 8; i++) dmg.push(['Consecration (Rank 5)', t + i * 1000, 52, { tick: true }]); }
  for (const t of every(1500, 2400, dur)) { dmg.push(['Melee', t, 120]); dmg.push([F, t + 10, 55]); healed.push([F, t + 300, 55, 0, o.id || 5, { type: 'absorbed' }]); }
  every(1200, 2000, dur).forEach((t, i) => took.push(['Melee', t, i % 5 === 0 ? 0 : i % 5 === 1 ? 500 : 900, i % 5 === 0 ? { hitType: 7 } : i % 5 === 1 ? { hitType: 4, blocked: 300 } : i < crits * 5 && i % 5 === 2 ? { hitType: 2, amount: 1800 } : {}]));
  if (spike) for (const t of spike) for (let i = 0; i < 3; i++) took.push(['Crushing Blow', t + i * 700, 1800, { hitPoints: 2600 - i * 1000 }]); if (bulwark) for (const t of bulwark) plan.push(['Templar\'s Bulwark', t]);
  return log({ spec: 'Protection', build: 'prot', dur, plan, dmg, took, healed, buffs: { [F]: [[500, dur]], 'Holy Shield (Rank 4)': bands }, pull: fury ? ['Righteous Fury'] : ['Vengeance'], marks: [['Judgement of Light (Rank 4)', 1100, dur]], shield: true, mh: [18803, 2], regen: 200, ...o });
}
const protGood = o => prot({ spike: [60000], bulwark: [59500], ...o }), protPoor = o => prot({ id: 6, name: 'Dented', shield: 25000, strike: 14000, fury: false, spike: [46000, 90000], crits: 4, ...o });

/* ---- Holy ---- */
const TANK = 20, FOL = 'Flash of Light (Rank 6)', HL = 'Holy Light (Rank 9)', HS = 'Holy Shock (Rank 4)', LV = 'Light\'s Vigil (Rank 3)';
function holy({ shock = 10000, vigils = [], waste = [], over = .2, rest = [], oath = TANK, on = [TANK, TANK, 21], favor = [], favorOn = HL, dur = 120000, dead = [], lay = false, big = 5, ...o } = {}) {
  const plan = [], healed = [], inf = [], heal = (n, t, raw, who, x = {}, w = over) => healed.push([n, t + 20, Math.round(raw * (1 - w)), Math.round(raw * w), who, x]), bonus = (who, v) => who === oath ? v : 0; let t = 1000, i = 0, nextShock = 2000, fav = [...favor], armed = false; const vig = [...vigils], lost = [...waste];
  while (t < dur - 2600) {
    const r = rest.find(([a, b]) => t >= a && t < b); if (r) { t = r[1]; continue; } const who = on[i++ % on.length];
    if (fav.length && t >= fav[0]) { plan.push(['Divine Favor', t]); fav.shift(); armed = true; if (favorOn === FOL) { t += 1500; plan.push([FOL, t, { cast: 1500, on: who }]); heal(FOL, t, 900 * 1.75, who, { hitType: 2 }); armed = false; continue; } }
    if (lost.length && t >= lost[0]) { lost.shift(); t += 1500; plan.push([LV, t, { cast: 1500, on: 23 }]); continue; }
    if (vig.length && t >= vig[0] && t >= nextShock) { vig.shift(); t += 1500; plan.push([LV, t, { cast: 1500, on: TANK }]); plan.push([HS, t + 100, { on: TANK }]); heal(HS, t + 100, 1000 + bonus(TANK, 670), TANK); for (const g of [20, 21, 22, 23]) heal(LV, t + 110, 750, g); t += 1600; continue; }
    if (t >= nextShock) { const crit = Math.round(t / shock) % 2 === 0; plan.push([HS, t, { on: who }]); heal(HS, t, (1000 + bonus(who, 670)) * (crit ? 1.75 : 1), who, crit ? { hitType: 2 } : {}); if (crit) inf.push([t, t + 15000]); nextShock = t + shock; t += 1500; continue; }
    const fast = inf.some(([a, b]) => t >= a && t < b); if (armed || i % big === 0) { const c = fast ? 1500 : 2500; t += c; plan.push([HL, t, { cast: c, on: who }]); heal(HL, t, (2050 + bonus(who, 670)) * (armed ? 1.75 : 1), who, armed ? { hitType: 2 } : {}); armed = false; } else { t += 1500; plan.push([FOL, t, { cast: 1500, on: who }]); heal(FOL, t, 500 + bonus(who, 390), who); }
  }
  if (lay) plan.push(['Lay on Hands (Rank 3)', lay, { on: 22 }]); const secs = Math.ceil(dur / 1000) + 1, hurt = Array.from({ length: secs }, () => 1500);
  return log({ spec: 'Holy', build: 'holy', dur, plan, healed, buffs: { 'Infusion of Light': inf }, hurt, given: oath ? [{ to: oath, ability: ID['Oath of Light'], key: 'Oath of Light' }] : [{ to: 21, ability: 1, key: 'Blessing of Might' }], fallen: dead.map(([id, t]) => ({ id, t, took: 5000, max: 6000, hits: 3 })), raidDeaths: dead, marks: [['Judgement of Light (Rank 4)', 1000, dur, 77]], mana: 9000, regen: 130, ...o });
}
const holyGood = o => holy({ vigils: [20000, 60000], favor: [5000], ...o }), holyPoor = o => holy({ id: 6, name: 'Dozer', shock: 30000, waste: [10000, 50000], over: .55, rest: [[25000, 31000], [70000, 78000]], oath: 21, favor: [40000], favorOn: FOL, dead: [[22, 74000]], ...o });
module.exports = { log, tree, BUILDS, ID, every, ret, retGood, retPoor, prot, protGood, protPoor, holy, holyGood, holyPoor };
