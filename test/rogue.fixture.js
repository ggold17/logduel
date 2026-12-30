// A made-up Rogue fight with a real energy bar: 100 energy, 10 more every second. Used by the unit and browser checks. Not based on any real log.
const ID = { Melee: 1, 'Sinister Strike (Rank 8)': 11294, 'Eviscerate (Rank 8)': 11300, 'Slice and Dice (Rank 2)': 6774, 'Rupture (Rank 6)': 11275, 'Shank (Rank 2)': 1329549, 'Adrenaline Rush': 13750, 'Blade Flurry': 13877, 'Cold Blood': 14177, 'Instant Poison VI': 11337, 'Garrote (Rank 6)': 11290, Vanish: 1857, 'Expose Prey': 902, 'Restore Energy': 9512, 'Death Mark (Rank 4)': 1325758, 'Hemorrhage': 16511 };
const COST = { 'Sinister Strike (Rank 8)': 40, 'Eviscerate (Rank 8)': 35, 'Slice and Dice (Rank 2)': 25, 'Rupture (Rank 6)': 25, 'Shank (Rank 2)': 5, 'Blade Flurry': 25, 'Garrote (Rank 6)': 50, Hemorrhage: 30, 'Death Mark (Rank 4)': 25 };
// Combat Sinister Strike: talent numbers as logs give them.
const D = require('../src/rogue-data.js'), num = n => +Object.entries(D.IDS).filter(([, x]) => x === n).pop()[0];
const BUILD = { 'Malice': 5, 'Ruthlessness': 3, 'Improved Slice and Dice': 3, 'Relentless Strikes': 5, 'Coup de Grace': 3, 'Efficient Strikes': 2, 'Precision': 3, 'Aggression': 3, 'Dual Wield Specialization': 2, 'Blade Flurry': 1, 'Adrenaline Rush': 1, 'Hack and Slash': 5, 'Flash of Steel': 5 };
const tree = b => Object.entries(b).map(([n, rank]) => ({ id: num(n), rank }));
/* plan: [ability, time, combo points before, extra]. Energy is worked out here: each cast is stamped with the energy just before it, as real logs do. */
function log({ pull = [], boot = 40, id = 5, name = 'Shiv', dur = 60000, plan, white = 1000, parry = 0, snd = [], build = BUILD, cls = 'Rogue', deaths = [], crit = () => false, mh = [15806, 'Mirah\'s Song'] }) {
  const S = 5000, casts = [], damage = [], at = t => S + Math.round(t), ev = (type, t, n, x) => ({ type, timestamp: at(t), sourceID: id, targetID: 90, abilityGameID: ID[n], ...x });
  let e = 100, clock = 0; const real = [];
  for (const [n, t, cp, o = {}] of [...plan].sort((a, b) => a[1] - b[1])) {
    e = Math.min(100, e + Math.max(0, t - clock) / 100); clock = Math.max(clock, t); const gain = /^Shank/.test(n) ? boot : n === 'Restore Energy' ? 100 : 0;      // Flash of Steel 5/5
    real.push([n, t, e]); e = Math.min(100, e + gain);                 // a log shows these two after the energy they give
    casts.push(ev('cast', t, n, { ...(o.on ? { targetID: o.on } : {}), resourceActor: 1, attackPower: 1723, classResources: [{ type: 3, amount: Math.round(e), max: 100, cost: COST[n] || 0 }, ...(cp != null ? [{ type: 4, amount: cp, max: 5, cost: cp }] : [])] }));
    e = Math.max(0, e - (COST[n] || 0));
    const hit = (dt, amount, x = {}) => t + dt <= dur && damage.push(ev('damage', t + dt, n, { hitType: 1, amount, unmitigatedAmount: Math.round(amount * 1.5), ...(o.on ? { targetID: o.on } : {}), ...x }));
    if (/^Sinister/.test(n)) o.miss ? hit(20, 0, { hitType: 7 }) : hit(20, 400, crit(t) ? { hitType: 2, amount: 800 } : {}); else if (/^Evis/.test(n)) hit(20, 250 * (cp ?? 5)); else if (/^Shank/.test(n)) hit(20, 120); else if (n === 'Hemorrhage') o.miss ? hit(20, 0, { hitType: 7 }) : hit(20, 500); else if (/^Death Mark/.test(n)) hit(6000, o.pays ?? 3000, { tick: true }); else if (/^Rupture/.test(n)) for (let i = 1; i <= 3 + (cp ?? 5); i++) hit(i * 2000, 130, { tick: true });
  }
  for (let t = 300, i = 0; t < dur; t += white, i++) { damage.push(ev('damage', t, 'Melee', i < parry ? { hitType: 8, amount: 0 } : { hitType: 1, amount: 200, unmitigatedAmount: 300 })); if (i % 4 === 0) damage.push(ev('damage', t + 5, 'Instant Poison VI', { hitType: 1, amount: 120, unmitigatedAmount: 125 })); }
  const gear = Array.from({ length: 19 }, (_, i) => i === 15 ? { id: mh[0], itemLevel: 61 } : i === 16 ? { id: 12940, itemLevel: 63 } : { id: 0 });
  const raw = { report: { code: 'ROGUEtest0000001', title: 'Test', startTime: 0, phases: [], masterData: { abilities: Object.entries(ID).map(([n, gameID]) => ({ gameID, name: n, type: /Poison/.test(n) ? '8' : '1' })), actors: [{ id, name, type: 'Player', subType: cls }, { id: 90, name: 'Boss', type: 'NPC', subType: 'Boss' }, { id: 91, name: 'Second', type: 'NPC', subType: 'Boss' }] } },
    fight: { id: 1, name: 'Boss', encounterID: 9, kill: true, startTime: S, endTime: S + dur, enemyNPCs: [{ id: 90 }] }, playerId: id, spec: cls === 'Rogue' ? 'Combat' : 'Survival', details: null,
    buffs: { data: { auras: [...(snd.length ? [{ name: 'Slice and Dice (Rank 2)', guid: 6774, bands: snd.map(([a, b]) => ({ startTime: at(a), endTime: at(b) })) }] : [])] } }, info: [{ talentTree: tree(build), gear, auras: pull.map(n => ({ name: n, ability: 1, source: id })) }], deaths: deaths.map(t => ({ targetID: id, timestamp: at(t) })), debuffs: [], casts, damage };
  return Object.assign(raw, { real });
}
// A Rogue whose two weapons swing on their own timers, as real ones do. haste: [from, to, times faster]. away: out of reach in between. Speeds in seconds.
function twoWeapons({ mh = 2.6, oh = 1.8, haste = [], away = null, dur = 180000, ids, ...o } = {}) {
  let r = 7; const fast = t => haste.reduce((a, [x, y, f]) => t >= x && t < y ? a * f : a, 1), wobble = () => ((r = r * 16807 % 2147483647) / 2147483647 - .5) * 60, raw = log({ dur, white: 1e9, plan: Array.from({ length: Math.floor(dur / 3100) }, (_, i) => ['Sinister Strike (Rank 8)', 1000 + i * 3000]).filter(c => !away || c[1] < away[0] || c[1] > away[1]), ...o });
  raw.damage = raw.damage.filter(e => e.abilityGameID !== 1 && e.abilityGameID !== 11337); if (ids) [15, 16].forEach((s, i) => { raw.info[0].gear[s] = ids[i] ? { id: ids[i], itemLevel: 63 } : { id: 999999, itemLevel: 63 }; });
  for (const [speed, amount, from] of [[mh, 300, 300], [oh, 150, 500]]) for (let t = from; t < dur; t += speed * 1000 / fast(t)) { if (away && t >= away[0] && t < away[1]) t = away[1]; if (t < dur) raw.damage.push({ type: 'damage', timestamp: 5000 + Math.round(t + wobble()), sourceID: raw.playerId, targetID: 90, abilityGameID: 1, hitType: 1, amount, unmitigatedAmount: amount }); }
  raw.damage.sort((a, b) => a.timestamp - b.timestamp); return raw;
}
// Two whole fights: one that keeps energy moving, one that pauses, clips and finishes early.
const SS = 'Sinister Strike (Rank 8)', EV = 'Eviscerate (Rank 8)', SD = 'Slice and Dice (Rank 2)', SH = 'Shank (Rank 2)';
function good(o = {}) {
  const plan = [['Blade Flurry', 1000], ['Adrenaline Rush', 2100]]; let e = 75, last = 0, t = 3200, cp = 0, sd = 0, shank = 0; const snd = [], dur = o.dur || 120000;
  while (t < dur - 500) {
    e = Math.min(100, e + (t - last) / 100); last = t; let n = null, c = null;
    if (t >= shank && e <= 60) { n = SH; shank = t + 8000; } else if (cp >= 1 && t >= sd && e >= 25) { n = SD; c = cp; const d = (6 + 3 * cp) * 1450; snd.push([t, Math.min(dur, t + d)]); sd = t + d; cp = 0; } else if (cp >= 5 && e >= 35) { n = EV; c = 5; cp = 0; } else if (cp < 5 && e >= 40) { n = SS; cp++; }
    if (!n) { t += 100; continue; } plan.push([n, t, c]); e = Math.min(100, e - COST[n] + (n === SH ? 40 : 0)); t += 1000;
  }
  return log({ plan, snd, dur, ...o });
}
function poor(o = {}) {
  const plan = [], snd = [[6000, 16000], [30000, 41000]], dur = 120000; for (let t = 1000, i = 0; t < dur - 1000; i++) { if (i % 4 === 3) { plan.push([i === 3 || i === 15 ? SD : EV, t, 3]); t += 5000; } else { plan.push([SS, t]); t += 7000; } }
  return log({ id: 6, name: 'Dullblade', plan, snd, dur, parry: 9, ...o });
}
module.exports = { log, twoWeapons, good, poor, tree, BUILD, SS, EV, SD, SH };
