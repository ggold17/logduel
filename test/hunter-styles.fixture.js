// Made-up Hunters who don't weave, in the shape of real logs: at range (Marksmanship, Beast Mastery) and in melee. Not based on any real log.
const D = require('../src/hunter-data.js'), num = n => +Object.entries(D.IDS).filter(([, x]) => x === n).pop()[0];
function tree(s) { const by = { B: [], M: [], S: [] }; for (const t of D.TALENTS) by[t[1]].push(t); return s.split('-').flatMap((part, i) => [...part].map((c, j) => ({ t: Object.values(by)[i][j], rank: +c })).filter(x => x.rank).map(({ t, rank }) => ({ id: num(t[0]), rank }))); }
const BUILDS = { mm: '502-0053552501520051-5', bm: '5320001505101251-00530502014', sv: '3-00510503113-52225303000021004', melee: '53200005001-005005-5002302300500221', weave: '-00530501114-500230230050221051' };
const ID = { Melee: 1, 'Auto Shot': 75, 'Aimed Shot (Rank 6)': 20904, 'Multi-Shot': 2643, 'Arcane Shot (Rank 8)': 14287, 'Serpent Sting (Rank 8)': 13555, 'Summon Hawk (Rank 4)': 1293527, 'Sniper Shot (Rank 3)': 1310786, 'Rapid Fire': 3045, 'Bestial Wrath': 19574, 'Raptor Strike (Rank 8)': 14266, 'Mongoose Bite (Rank 4)': 14271, 'Strider Kick': 1317257, 'Immolation Trap (Rank 5)': 14305, 'Hunter\'s Mark (Rank 4)': 14325, 'Aspect of the Hawk (Rank 6)': 14322, 'Claw (Rank 8)': 3009, 'Lone Wolf': 415370 };
const every = (a, step, b) => { const o = []; for (let t = a; t < b; t += step) o.push(t); return o; };
function log({ id = 5, name = 'Fletch', build = 'mm', dur = 120000, plan, dmg, stings = [[2000, dur]], mark = true, pull = ['Aspect of the Hawk (Rank 6)'], adds = [], hands = 'two', spec = 'Marksmanship' }) {
  const S = 5000, at = t => S + Math.round(t), casts = [], damage = [], ev = (type, t, n, x) => ({ type, timestamp: at(t), sourceID: id, targetID: 90, abilityGameID: ID[n], ...x });
  for (const [n, t, o = {}] of plan) if (t < dur) { if (o.cast) casts.push(ev('begincast', t - o.cast, n)); casts.push(ev('cast', t, n, { resourceActor: 1, attackPower: 2400, classResources: [{ type: 0, amount: 4000, max: 5000, cost: 100 }] })); }
  for (const [n, t, amount, x = {}] of dmg) if (t < dur) damage.push(ev('damage', t, n, { hitType: 1, amount, unmitigatedAmount: amount, ...x })); for (const t of adds) damage.push(ev('damage', t, 'Multi-Shot', { hitType: 1, amount: 300, targetID: 91 }));
  return { report: { code: 'HUNTERtest000001', title: 'Test', startTime: 0, phases: [], masterData: { abilities: Object.entries(ID).map(([n, gameID]) => ({ gameID, name: n })), actors: [{ id, name, type: 'Player', subType: 'Hunter' }, { id: 70, name: 'Fang', type: 'Pet', subType: 'Pet', petOwner: id }, { id: 90, name: 'Boss', type: 'NPC', subType: 'Boss' }, { id: 91, name: 'Add', type: 'NPC', subType: 'NPC' }] } },
    fight: { id: 1, name: 'Boss', encounterID: 9, kill: true, startTime: S, endTime: S + dur, enemyNPCs: [{ id: 90 }, { id: 91 }] }, playerId: id, spec, details: null, buffs: { data: { auras: [] } },
    info: [{ talentTree: tree(BUILDS[build]), gear: Array.from({ length: 19 }, (_, i) => i === 15 ? { id: 18520, itemLevel: 63 } : i === 16 && hands === 'dual' ? { id: 12940, itemLevel: 63, icon: 'inv_sword_01.jpg' } : { id: 0 }), auras: pull.map(n => ({ name: n, ability: ID[n], source: id })) }], deaths: [],
    debuffs: [...stings.map(b => ['Serpent Sting (Rank 8)', ...b]), ...(mark ? [['Hunter\'s Mark (Rank 4)', 0, dur]] : [])].flatMap(([n, a, b]) => [{ type: 'applydebuff', timestamp: at(a), sourceID: id, targetID: 90, abilityGameID: ID[n] }, { type: 'removedebuff', timestamp: at(b), sourceID: id, targetID: 90, abilityGameID: ID[n] }]), casts, damage, taken: [], foes: [] };
}
const pet = (dur, gap) => every(1500, 1500, dur).filter(t => !gap || t < gap[0] || t > gap[1]).map(t => ['Claw (Rank 8)', t, 90, { sourceID: 70 }]);
// big: how often Aimed Shot is pressed. still: a stretch with no Auto Shot. hawk: Summon Hawk twice, then Arcane Shot.
function ranged({ big = 6200, arcane = 6200, still = null, hawk = false, rapid = true, wrath = false, petGap = null, stings, adds = [], dur = 120000, ...o } = {}) {
  const plan = [], dmg = pet(dur, petGap); for (const t of every(500, 2800, dur)) if (!still || t < still[0] || t > still[1]) { plan.push(['Auto Shot', t]); dmg.push(['Auto Shot', t + 200, 500]); }
  for (const t of every(2600, big, dur)) { plan.push(['Aimed Shot (Rank 6)', t, { cast: 1750 }]); dmg.push(['Aimed Shot (Rank 6)', t + 200, 1100]); } every(3200, arcane, dur).forEach((t, i) => { const n = hawk && i % 3 < 2 ? 'Summon Hawk (Rank 4)' : 'Arcane Shot (Rank 8)'; plan.push([n, t]); dmg.push([n, t + 100, 400]); });
  for (const t of every(1800, 15000, dur)) { plan.push(['Serpent Sting (Rank 8)', t]); for (let i = 1; i <= 5; i++) dmg.push(['Serpent Sting (Rank 8)', t + i * 3000, 220, { tick: true }]); } if (rapid) plan.push(['Rapid Fire', 1000]); if (wrath) plan.push(['Bestial Wrath', 1200]);
  return log({ plan, dmg, dur, adds, ...(stings ? { stings } : {}), ...o });
}
const mmGood = o => ranged({ arcane: 4700, ...o }), mmPoor = o => ranged({ id: 6, name: 'Blunt', big: 11000, arcane: 14000, still: [40000, 56000], rapid: false, petGap: [60000, 85000], stings: [[2000, 60000]], adds: [70000, 71000, 81000, 82000, 92000, 93000], ...o });
const bmGood = o => ranged({ build: 'bm', hawk: true, wrath: true, spec: 'BeastMastery', ...o }), bmPoor = o => ranged({ id: 6, name: 'Stray', build: 'bm', spec: 'BeastMastery', ...o });
function melee({ raptor = 6200, kick = 8200, trap = 24500, away = null, dur = 120000, ...o } = {}) {
  const plan = [], dmg = []; for (const t of every(700, 3000, dur)) if (!away || t < away[0] || t > away[1]) dmg.push(['Melee', t, 450]); const add = (n, step, from, amount) => { for (const t of every(from, step, dur)) { plan.push([n, t]); dmg.push([n, t + 50, amount]); } };
  add('Raptor Strike (Rank 8)', raptor, 1000, 900); add('Strider Kick', kick, 2000, 800); add('Immolation Trap (Rank 5)', trap, 4000, 700); add('Mongoose Bite (Rank 4)', 9000, 5000, 600); add('Serpent Sting (Rank 8)', 15000, 300, 100); plan.push(['Rapid Fire', 1200]);
  return log({ build: 'melee', spec: 'Survival', plan, dmg, dur, ...o });
}
const meleeGood = o => melee(o), meleePoor = o => melee({ id: 6, name: 'Limper', raptor: 14000, kick: 20000, trap: 60000, away: [50000, 70000], ...o });
module.exports = { log, tree, BUILDS, every, ranged, mmGood, mmPoor, bmGood, bmPoor, melee, meleeGood, meleePoor };
