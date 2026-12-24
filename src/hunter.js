/* hunter.js: what each Hunter spell should hit for, which talents a player has, and how well they weave. No page code.
   Formulas come from the WoWSims Forever project and were checked against a real raid log (see CLAUDE.md). */
const Hunter = (() => {
  const D = typeof HunterData !== 'undefined' ? HunterData : require('./hunter-data.js'), C = typeof Core !== 'undefined' ? Core : require('./core.js'), TA = typeof Talents !== 'undefined' ? Talents : require('./talents.js'), W = typeof Weapons !== 'undefined' ? Weapons : require('./weapons.js');
  const sum = a => a.reduce((x, y) => x + y, 0), avg = a => a.length ? sum(a) / a.length : 0, med = a => a.length ? C.median(a) : null, base = C.base;

  /* Every damage spell at the top rank a trainer teaches. flat: damage from the tooltip. ap: share of ranged attack power.
     weapon: 'shot' and 'swing' use the weapon's own speed, 'shotN' and 'swingN' a fixed one. extra: damage the tooltip leaves out. */
  const SPELLS = {
    'Auto Shot': { tip: 'Ranged weapon damage.', weapon: 'shot', mana: 0, kind: 'ranged' },
    'Aimed Shot': { rank: 6, tip: 'Ranged damage plus 350. 2 sec cast. 6 sec cooldown, shared with Multi-Shot.', flat: 350, extra: 9, weapon: 'shotN', mana: 310, kind: 'ranged', barrage: 1, still: 1.75 },
    'Multi-Shot': { tip: 'Ranged weapon damage to 3 targets. The tooltip says instant, but logs show a half-second cast. 6 sec cooldown, shared with Aimed Shot.', extra: 9, weapon: 'shotN', mana: 239, kind: 'ranged', barrage: 1, still: .45 },
    'Arcane Shot': { rank: 8, tip: '196 Arcane damage. Instant, 6 sec cooldown.', flat: 196, ap: .105, mana: 189, kind: 'ranged', magic: 1 },
    'Serpent Sting': { rank: 8, tip: '500 Nature damage over 15 sec, in 5 ticks of 100.', flat: 100, ap: .05, tick: 5, mana: 230, kind: 'ranged', sting: 1, magic: 1 },
    'Volley': { rank: 3, tip: '112 Arcane damage a second for 6 sec to everything within 8 yards. 30 sec cooldown.', flat: 112, mana: 490, kind: 'ranged', barrage: 1, magic: 1, rough: 1 },
    'Raptor Strike': { rank: 8, tip: 'Melee weapon damage plus 70 on your next swing. 6 sec cooldown, no global cooldown.', flat: 70, weapon: 'swing', mana: 100, kind: 'melee' },
    'Mongoose Bite': { rank: 4, tip: 'Melee weapon damage plus 57. 5 sec cooldown. Needs a dodge or Expose Prey first.', flat: 57, weapon: 'swingN', mana: 65, kind: 'melee' },
    'Strider Kick': { tip: '100% melee weapon damage. 8 sec cooldown, shared with Aimed Shot and Multi-Shot.', weapon: 'swingN', mana: 100, kind: 'melee' },
    'Wing Clip': { rank: 3, tip: '50 damage and a slow. Instant, no cooldown.', flat: 50, mana: 80, kind: 'melee' },
    'Immolation Trap': { rank: 5, tip: '690 Fire damage over 15 sec, in 5 ticks of 138. 30 sec cooldown.', flat: 138, ap: .02, tick: 5, mana: 245, kind: 'trap', magic: 1 },
    'Explosive Trap': { rank: 3, tip: '208 to 264 Fire damage, then 330 over 20 sec, to everything within 10 yards. 30 sec cooldown.', flat: 236, ap: .1, mana: 520, kind: 'trap', magic: 1 }
  };

  /* ---- talents ---- */
  const TL = TA.from(D, { B: 'Beast Mastery', M: 'Marksmanship', S: 'Survival' }), { T, IDS, textOf } = TL, talents = TL.read;
  // What each talent is for. Anything not listed here doesn't change your damage in a raid without a pet.
  const FOR = {
    'Lethal Attacks': 'damage', 'Improved Stings': 'damage', 'Careful Aim': 'damage', 'Lone Wolf': 'damage', 'Mortal Shots': 'damage', 'Barrage': 'damage', 'Ranged Weapon Specialization': 'damage', 'Trueshot Aura': 'damage', 'Sniper Shot': 'damage', 'Deadly Aspects': 'damage', 'Summon Hawk': 'damage',
    'Improved Tracking': 'damage', 'Savage Strikes': 'damage', 'Clever Traps': 'damage', 'Surefooted': 'damage', "Predator's Edge": 'damage', 'Expose Prey': 'damage', 'Strider Kick': 'damage', 'Lightning Reflexes': 'damage', 'Lacerating Strikes': 'damage', 'Survival Tactics': 'damage', 'Focused Fire': 'pet', 'Unleashed Fury': 'pet', 'Ferocity': 'pet', 'Frenzy': 'pet', 'Bestial Wrath': 'pet',
    'Improved Arcane Shot': 'cooldown', 'Rapid Killing': 'cooldown', "Survivalist's Discipline": 'cooldown', 'Efficiency': 'mana', 'Resourcefulness': 'mana', 'Rapid Recuperation': 'mana', 'Bestial Discipline': 'mana'
  };

  /* ---- what a spell should hit for ---- */
  const NORM = { shotN: 2.8 };
  function sheet(p) {
    const ap = p.casts.filter(c => c.ap && !c.pet).map(c => c.ap), mh = W[p.gear[15]?.id], rw = W[p.gear[17]?.id], t = talents(p.tree); if (!ap.length || !mh) return null;
    const rap = med(ap) - TA.fromWeapon(mh), has = n => t?.has(n) || 0;
    const lone = p.buffs['Lone Wolf'] ? 1.15 : 1, track = 1 + has('Improved Tracking') / 100, all = lone * track * (1 + (p.cls === 'Hunter' && p.buffs['Focused Fire'] ? .02 : 0));
    const by = {}; for (const e of p.dmg) if (e.raw > 0 && !e.pet && !e.miss) { const k = base(e.key), s = SPELLS[k]; if (s && !!e.tick === !!s.tick) (by[k] ||= []).push(e.raw); }
    const did = k => by[k]?.length >= 3 ? med(by[k]) : null;
    const mult = (k, s) => (s.kind === 'trap' ? lone * (1 + .15 * has('Clever Traps')) : all) * (s.barrage ? 1 + .05 * has('Barrage') : 1) * (s.sting ? [1, 1.06, 1.13, 1.2][has('Improved Stings')] : 1) * (s.weapon && s.kind === 'ranged' ? 1 + .01 * has('Ranged Weapon Specialization') : 1);
    const scope = +(/\+(\d+) damage/i.exec(p.gear[17]?.enchant || '')?.[1] || 0);
    // Neither the ammo nor melee attack power is in the log, so each is worked out from one attack and used to predict the others.
    const auto = did('Auto Shot'), ammo = rw && auto ? Math.min(30, Math.max(0, auto / mult('Auto Shot', SPELLS['Auto Shot']) / rw[2] - ((rw[0] + rw[1]) / 2 + scope) / rw[2] - rap / 14)) : null;
    const rs = did('Raptor Strike'), map = rs ? Math.max(0, (rs / mult('Raptor Strike', SPELLS['Raptor Strike']) - 70 - (mh[0] + mh[1]) / 2) / mh[2] * 14) : null;
    const weapon = w => {
      if (!w) return 0; if (w[1] === 'h') { if (!rw || ammo == null) return null; const sp = NORM[w] || rw[2]; return (rw[0] + rw[1]) / 2 + scope + sp * (ammo + rap / 14); }
      return map == null ? null : (mh[0] + mh[1]) / 2 + (w === 'swingN' ? TA.NORM[mh[3]] : mh[2]) * map / 14;
    };
    const mana = (k, s) => s.mana * (1 - (s.kind === 'trap' ? 0 : .03 * has('Efficiency')) - (s.kind === 'ranged' ? 0 : .3 * has('Resourcefulness')));
    const rows = {};
    for (const [k, s] of Object.entries(SPELLS)) {
      const w = weapon(s.weapon), before = w == null ? null : w + (s.flat || 0) + (s.extra || 0) + (s.ap || 0) * rap, casts = p.casts.filter(c => !c.pet && base(c.key) === k).length, total = sum(p.dmg.filter(e => !e.pet && base(e.key) === k).map(e => e.amt));
      const fitted = k === 'Auto Shot' || k === 'Raptor Strike';
      rows[k] = { base: before, mult: mult(k, s), should: before == null || s.rough ? null : before * mult(k, s), fitted, did: did(k), casts, each: casts ? total / casts : null, mana: mana(k, s), perMana: casts && s.mana ? total / casts / mana(k, s) : null };
    }
    return { rap, map, ammo, scope, lone, track, rows, talents: t };
  }

  /* ---- hits that missed the tracking bonus: tracked hits land 5% harder ---- */
  function tracking(p, s) {
    if (!s || !(s.track > 1) || !(s.lone > 1)) return null; const off = TA.fromWeapon(W[p.gear[15].id]), st = [1, 1.06, 1.13, 1.2][s.talents.has('Improved Stings')], by = {}; let k = 0, ap = null;
    const casts = p.casts.filter(c => c.ap && !c.pet);
    for (const e of p.dmg) { while (k < casts.length && casts[k].t <= e.t + 50) ap = casts[k++].ap; const n = base(e.key); if (!ap || !(e.raw > 0) || e.pet || n !== 'Arcane Shot' && !(n === 'Serpent Sting' && e.tick && !/Rank 9/.test(e.key))) continue;
      const r = e.raw / ((n === 'Arcane Shot' ? 196 + .105 * (ap - off) : (100 + .05 * (ap - off)) * st) * s.lone), x = by[e.target] ||= { n: 0, not: 0 }; x.n++; if (r < 1 + (s.track - 1) * .3) x.not++; }
    const list = Object.entries(by).filter(([, x]) => x.n >= 4 && x.not / x.n > .7).map(([name]) => { const d = sum(p.dmg.filter(e => !e.pet && e.target === name).map(e => e.amt)); return { name, dmg: d, lost: d * (s.track - 1) }; }).sort((x, y) => y.lost - x.lost);
    return { list, lost: sum(list.map(x => x.lost)), checked: sum(Object.values(by).map(x => x.n)) };
  }

  /* ---- weaving ---- */
  const SHOT = /^(Aimed Shot|Multi-Shot)$/, IN = new Set(['Raptor Strike', 'Mongoose Bite', 'Wing Clip', 'Strider Kick', 'Counterattack']);
  const BEST = 1300;                                     // the simulated Hunter swings about this long after Auto Shot fires
  const lastIn = (l, t) => { let r = null; for (const x of l) if (x < t) r = x; else break; return r; };
  function weave(p) {
    if (p.cls !== 'Hunter') return null;
    const own = p.casts.filter(c => !c.pet).map(c => ({ ...c, k: base(c.key) })).sort((x, y) => x.t - y.t), at = f => own.filter(f).map(c => c.t), auto = at(c => c.k === 'Auto Shot'), raptor = at(c => c.k === 'Raptor Strike'), shots = at(c => SHOT.test(c.k)), arcane = at(c => c.k === 'Arcane Shot'), melee = own.filter(c => IN.has(c.k));
    const trips = []; for (const c of melee) { const l = trips[trips.length - 1]; if (l && c.t - l.b < 3000) { l.b = c.t; l.did.push(c.k); } else trips.push({ a: c.t, b: c.t, did: [c.k] }); }
    if (trips.length < 3 || auto.length < 5) return null;
    const ready = (l, t, cd) => { const x = lastIn(l, t); return x == null || t - x >= cd; }, hits = p.dmg.filter(e => !e.pet && e.key === 'Auto Shot'), each = avg(hits.map(e => e.amt)), usual = med(auto.slice(1).map((t, i) => t - auto[i]));
    for (const x of trips) { const f = lastIn(auto, x.a + 1); x.wait = f != null && x.a - f < 5000 ? x.a - f : null; x.up = [ready(shots, x.a, 6000) && 'Aimed Shot or Multi-Shot', ready(arcane, x.a, 6000) && 'Arcane Shot'].filter(Boolean); x.bare = !x.did.some(k => k !== 'Raptor Strike') && !own.some(c => !C.isOffGcd(c.k) && !c.auto && c.t > x.a - 1500 && c.t < x.a + 1200); x.cost = x.wait > BEST ? (x.wait - BEST) / usual * each : 0; }
    const aimed = own.filter(c => c.k === 'Aimed Shot'), slow = aimed.filter(c => ready(raptor, c.begin, 6000)), waits = trips.map(x => x.wait).filter(x => x != null);
    return { trips, early: trips.filter(x => x.up.length), bare: trips.filter(x => x.bare), aimed: aimed.length, slow: slow.map(c => c.begin), multi: own.filter(c => c.k === 'Multi-Shot').length, wait: med(waits), late: trips.filter(x => x.wait > BEST + 300), lateCost: sum(trips.map(x => x.cost)), usual, autos: auto.length, min: p.dur / 60000 };
  }
  // The same numbers added up over several fights.
  function weaves(l) {
    const w = l.filter(Boolean); if (!w.length) return null; const n = f => sum(w.map(f));
    return { trips: n(x => x.trips.length), early: n(x => x.early.length), bare: n(x => x.bare.length), aimed: n(x => x.aimed), slow: n(x => x.slow.length), multi: n(x => x.multi), wait: med(w.flatMap(x => x.trips.map(t => t.wait)).filter(x => x != null)), lateCost: n(x => x.lateCost), min: n(x => x.min) };
  }

  // One fight's weaving in a few numbers, small enough to keep for every log in a top 100.
  const slim = w => w && { tpm: +(w.trips.length / w.min).toFixed(2), wait: w.wait, early: +(w.early.length / w.trips.length).toFixed(3), bare: +(w.bare.length / w.trips.length).toFixed(3), slow: w.aimed ? +(w.slow.length / w.aimed).toFixed(3) : null, multi: w.multi + w.aimed ? +(w.multi / (w.multi + w.aimed)).toFixed(3) : null };

  /* ---- plain advice from spells and talents ---- */
  function advice(p, s, w) {
    const out = [], span = p.dur / 1000, n9 = p.casts.some(c => /Serpent Sting \(Rank 9\)/.test(c.key)), st = sum(p.dmg.filter(e => /^Serpent Sting/.test(e.key) && !e.pet).map(e => e.amt));
    if (s && st && !n9 && p.casts.some(c => /Serpent Sting \(Rank 8\)/.test(c.key))) { const up = (135 + .05 * s.rap) / (100 + .05 * s.rap) - 1; out.push({ dps: st * up / span, title: 'Learn Serpent Sting Rank 9', text: `Each tick starts from 135 damage instead of 100, about ${Math.round(up * 100)}% more at your attack power, for 20 more mana. It's taught by a book, Guide: Serpent Sting IX, not a trainer. Check that the book can be found yet.` }); }
    const t = tracking(p, s); if (t?.lost / span >= 1) out.push({ dps: t.lost / span, title: 'Switch tracking for ' + t.list.slice(0, 2).map(x => x.name).join(' and '), text: `Improved Tracking adds ${Math.round((s.track - 1) * 100)}% damage only to the creature type you're tracking. Your hits on ${t.list.length > 1 ? 'these' : 'this one'} landed without it. Switching uses a global cooldown, so it's worth it only for a target you'll stay on.` });
    // Your own aura would never leave you, so losing it while alive means the one you had was someone else's.
    const tr = Object.keys(p.buffs).filter(k => /^Trueshot Aura/.test(k)), z = p.deaths[0] ?? p.dur, held = C.union(tr.flatMap(k => p.buffs[k].bands)), gone = tr.length ? sum(held.map((x, i) => Math.max(0, Math.min(held[i + 1]?.[0] ?? z, z) - x[1])).filter(x => x > 3000)) : 0;
    if (s?.talents?.has('Trueshot Aura') && gone) out.push({ dps: null, title: 'Turn on your own Trueshot Aura', text: `You have the talent, but the aura dropped off you for ${Math.round(gone / 1000)} s while you were alive, so it was most likely another Hunter's. Yours gives 90 ranged attack power at the top rank. If another Hunter always covers it, that point could go to a talent that adds damage instead.` });
    const mark = p.debuffs["Hunter's Mark"] || p.debuffs[Object.keys(p.debuffs).find(k => /^Hunter's Mark/.test(k))]; const up = mark ? C.length(mark.all) / p.dur : 0;
    if (up < .8 && p.dur > 30000) out.push({ dps: null, title: "Keep Hunter's Mark on the boss", text: `It was up ${Math.round(up * 100)}% of the time. It adds 90 ranged attack power${s?.talents?.has('Expose Prey') ? ', and Expose Prey can only light up Mongoose Bite on a marked target' : ''}.` });
    if (w) {
      if (w.lateCost / span >= 1) out.push({ dps: w.lateCost / span, title: 'Walk in sooner after Auto Shot', text: `Your swing usually landed ${(w.wait / 1000).toFixed(1)} s after Auto Shot. About ${BEST / 1000} s is possible. Your swing restarts the Auto Shot timer, so every late swing delays the next shot.` });
      if (w.early.length > w.trips.length * .2) out.push({ dps: null, title: 'Shoot before you walk in', text: `${w.early.length} of ${w.trips.length} trips into melee started with a shot off cooldown.`, at: w.early.map(x => x.a) });
      if (w.slow.length > w.aimed * .3 && w.slow.length > 2) out.push({ dps: null, title: 'Use Multi-Shot when Raptor Strike is ready', text: `${w.slow.length} of ${w.aimed} Aimed Shots started while Raptor Strike was ready. Multi-Shot keeps you still for under half a second, so you can walk in sooner.`, at: w.slow });
      if (w.bare.length > 2) out.push({ dps: null, title: 'Use Wing Clip in melee', text: `On ${w.bare.length} trips you only swung, with the global cooldown free. When Mongoose Bite isn't lit and your trap is on cooldown, Wing Clip can still set off Windfury and similar effects${s?.talents?.has('Resourcefulness') === 2 ? '. With Resourcefulness it costs about 32 mana' : ''}.`, at: w.bare.map(x => x.a) });
    }
    return out.sort((x, y) => (y.dps ?? -1) - (x.dps ?? -1));
  }
  /* ---- how the page shows it ---- */
  const secs = v => (v / 1000).toFixed(1) + ' s', of = (a, b) => b ? `${a} of ${b}` : null, one = v => v.toFixed(1), pct = C.pct;
  // show: a player's own numbers, added up. fmt: the same number for a top 100. aim: what to say when it falls outside the top players' range.
  const rows = [
    { k: 'tpm', name: 'Trips into melee a minute', why: 'More trips mean more Raptor Strikes, as long as your shots don\'t wait.', show: w => one(w.trips / w.min), fmt: one, aim: { off: (m, r) => m < r.lo * .95, title: 'Weave into melee more often', say: (m, r) => `Goal: ${one(r.med)} trips a minute. You: ${one(m)}.` } },
    { k: 'wait', name: 'Auto Shot to melee swing', why: `About ${BEST / 1000} s is possible. Your swing restarts the Auto Shot timer.`, show: w => w.wait == null ? null : secs(w.wait), fmt: secs, aim: { off: (m, r) => m > r.hi + 100, title: 'Swing sooner after Auto Shot', say: (m, r) => `Goal: ${secs(r.med)}. You: ${secs(m)}.` } },
    { k: 'early', name: 'Trips with a shot still ready', why: 'Shoot first, then walk in while the shots are on cooldown.', show: w => of(w.early, w.trips), fmt: pct, aim: { off: (m, r) => m > r.hi + .05, title: 'Shoot before you walk in', say: (m, r) => `You left a shot ready on ${pct(m)} of your trips. They do on ${pct(r.med)}.` } },
    { k: 'slow', name: 'Aimed Shots with Raptor Strike ready', why: 'Multi-Shot lets you walk in sooner. They share a cooldown.', show: w => of(w.slow, w.aimed), fmt: pct },
    { k: 'bare', name: 'Trips where only a swing was used', why: 'Mongoose Bite, a trap or Wing Clip would have fitted in.', show: w => of(w.bare, w.trips), fmt: pct },
    { k: 'multi', name: 'Multi-Shot instead of Aimed Shot', why: 'Multi-Shot\'s share of the two. The shorter cast lets you walk in sooner.', show: w => w.multi + w.aimed ? pct(w.multi / (w.multi + w.aimed)) : null, fmt: pct, aim: { off: (m, r) => m < r.lo - .05, title: 'Swap some Aimed Shots for Multi-Shot', say: (m, r) => `Multi-Shot is ${pct(r.med)} of their Aimed Shot and Multi-Shot casts, and ${pct(m)} of yours. The shorter cast lets them walk in sooner.` } }
  ];
  const log = w => ({ title: 'Every trip into melee', head: ['Time', 'After Auto Shot', 'Shots left ready', 'Used in melee'], rows: w.trips.map(t => [C.clock(t.a), { t: t.wait == null ? '–' : secs(t.wait), bad: t.wait > BEST + 700 }, { t: t.up.length ? t.up.join(', ') : 'None', bad: !!t.up.length }, [...new Set(t.did)].join(', ')]) });
  return { cls: 'Hunter', tab: 'Weaving', cost: 'Mana', only: 'You didn\'t step into melee often enough in this fight to judge your weaving.',
    intro: 'Shoot from about 13 yards. Walk in as soon as Auto Shot fires, once your shots are on cooldown. Swing, then walk straight back out. This covers the whole fight, and walking time isn\'t counted as a missed cast.',
    sheetNote: s => `your weapon, ${C.f0(s.rap)} ranged attack power and your talents`, sheetHint: 'the wrong tracking or no Hunter\'s Mark',
    footnote: 'Serpent Sting and Immolation Trap show one tick. Multi-Shot shows one target, but damage a cast counts everything it hit, after armor and with crits. Auto Shot and Raptor Strike set the ammo and melee attack power the others use, so those two match closely by design. Raptor Strike\'s damage includes the normal swing it replaces. Volley\'s share of attack power isn\'t known well enough to predict.',
    SPELLS, FOR, IDS, T, talents, textOf, sheet, tracking, weave, weaves, play: weave, add: weaves, rows, log, slim, advice, BEST };
})();
if (typeof module !== 'undefined') module.exports = Hunter;
