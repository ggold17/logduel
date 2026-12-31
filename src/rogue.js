/* rogue.js: how a Rogue spends energy and combo points, what each ability should hit for, and what to change. No page code.
   Rules and formulas come from the WoWSims Forever project (its Rogue rotation, and evidence notes EV-0086, EV-0192, EV-0222, EV-0263), read 24 December 2026.
   Checked on 30 December 2026 against two real Subtlety logs: energy to within about 1 on nearly every cast, combo points, hits within 5%, and Death Mark's payout to the point. */
const Rogue = (() => {
  const D = typeof RogueData !== 'undefined' ? RogueData : require('./rogue-data.js'), C = typeof Core !== 'undefined' ? Core : require('./core.js'), TA = typeof Talents !== 'undefined' ? Talents : require('./talents.js'), { beat, secs } = typeof Rows !== 'undefined' ? Rows : require('./rows.js');
  const W = typeof Weapons !== 'undefined' ? Weapons : require('./weapons.js'), R = typeof Rotation !== 'undefined' ? Rotation : require('./rotation.js');
  const { T, IDS, textOf, read: talents } = TA.from(D, { A: 'Assassination', C: 'Combat', S: 'Subtlety' });
  const sum = a => a.reduce((x, y) => x + y, 0), avg = a => a.length ? sum(a) / a.length : 0, med = a => a.length ? C.median(a) : null, { clock, pct, f0 } = C;
  const base = k => C.base(k).replace(/^((?:Instant|Deadly|Wound|Crippling|Mind-numbing) Poison) [IVX]+$/, '$1');      // poisons carry their rank as a Roman numeral

  /* flat: damage from the tooltip. ap: share of attack power. weapon: normalised main hand damage times this. points: combo points it gives.
     rough: something about it isn't known well enough to predict a hit. */
  const SPELLS = {
    'Sinister Strike': { energy: 45, points: 1, tip: 'Weapon damage plus 68. 1 combo point.', flat: 68, weapon: 1 },
    'Hemorrhage': { energy: 35, points: 1, tip: '145% weapon damage, 210% with a dagger. Your Rupture and Garrote do 40% more to the target for 15 sec. 1 combo point.', weapon: 1.45, dagger: 2.1 },
    'Backstab': { energy: 60, points: 1, tip: '150% weapon damage plus 140. Dagger only, from behind. 1 combo point.', flat: 140, weapon: 1.5 },
    'Mutilate': { energy: 60, points: 2, tip: 'Both weapons for 100% damage plus 88 each, 50% more on a poisoned target. Daggers only. 2 combo points.', rough: 1 },
    'Ghostly Strike': { energy: 40, points: 1, tip: '125% weapon damage, 180% with a dagger. Lets you Garrote without Stealth for 7 sec. 20 sec cooldown. 1 combo point.', weapon: 1.25, dagger: 1.8 },
    'Shank': { energy: 5, points: 0, tip: '50% off hand damage and 25 energy back. Can\'t miss. 10 sec cooldown.', rough: 1 },
    'Garrote': { energy: 50, points: 1, tip: '109 a tick plus a share of attack power, every 3 sec for 18 sec. Needs Stealth or Ghostly Strike. 1 combo point.', flat: 109, ap: .0291 * 1.185, tick: 1 },
    'Ambush': { energy: 60, points: 1, tip: '250% weapon damage plus 290. Dagger only, from Stealth and behind. 1 combo point.', flat: 116, weapon: 2.5 },
    'Eviscerate': { energy: 35, finisher: 1, tip: 'At 5 combo points: about 950 plus a share of attack power.', flat: 107 + 168 * 5, ap: .029 * 1.113 * 5 },
    'Rupture': { energy: 25, finisher: 1, tip: 'At 5 combo points: 69 a tick plus a share of attack power, every 2 sec for 16 sec.', flat: 41 + 5.58 * 5, ap: .03 * 1.175, tick: 1 },
    'Death Mark': { energy: 25, finisher: 1, tip: 'After 6 sec, repeats 12% of your physical damage to the target for each combo point. Rupture and Garrote count double, poisons not at all. 10 sec cooldown.', rough: 1, tick: 1 },
    'Slice and Dice': { energy: 25, finisher: 1, tip: '30% faster swings for 9 to 21 sec, by combo points.', rough: 1 },
    'Expose Armor': { energy: 25, finisher: 1, tip: '450 less armor for each combo point, for 30 sec.', rough: 1 },
    'Riposte': { energy: 10, points: 0, tip: '150% weapon damage. Only after you parry.', rough: 1 },
    'Instant Poison': { energy: 0, tip: '20% chance on a hit from the poisoned weapon: about 106 Nature damage plus a share of attack power.', flat: 106, ap: .01 * 1.205, poison: 1 },
    'Deadly Poison': { energy: 0, tip: '30% chance on a hit. At 5 stacks: 120 a tick plus a share of attack power, every 3 sec.', flat: 24 * 5, ap: .0089 * 4 / 3 * 5, tick: 1, poison: 1 }
  };
  const FIN = new Set(Object.keys(SPELLS).filter(k => SPELLS[k].finisher)), BUILD = ['Sinister Strike', 'Hemorrhage', 'Backstab', 'Mutilate'];
  const FOR = {
    'Malice': 'damage', 'Ruthlessness': 'points', 'Improved Slice and Dice': 'damage', 'Blood Splatter': 'damage', 'Lethality': 'damage', 'Vile Poisons': 'damage', 'Cold Blood': 'damage', 'Improved Poisons': 'damage', 'Venom': 'damage', 'Mutilate': 'damage', 'Relentless Strikes': 'energy', 'Seal Fate': 'points', 'Vigor': 'energy',
    'Coup de Grace': 'damage', 'Efficient Strikes': 'energy', 'Puncturing Wounds': 'damage', 'Precision': 'damage', 'Flawless Execution': 'energy', 'Weapon Expertise': 'damage', 'Aggression': 'damage', 'Dual Wield Specialization': 'damage', 'Blade Flurry': 'damage', 'Hack and Slash': 'damage', 'Flash of Steel': 'energy', 'Adrenaline Rush': 'energy', 'Composure': 'energy', 'Riposte': 'damage',
    'Opportunity': 'damage', 'Dirty Deeds': 'energy', 'Improved Ambush': 'damage', 'Initiative': 'points', 'Premeditation': 'points', 'Serrated Blades': 'damage', 'Elusiveness': 'cooldown', 'Ghostly Strike': 'damage', 'Preparation': 'cooldown', 'Hemorrhage': 'damage', 'Boot Knife': 'points', 'Death Mark': 'damage', 'Setup': 'points', 'Remorseless Attacks': 'damage', 'Improved Expose Armor': 'points'
  };

  /* ---- energy ---- */
  const hasOf = p => { const t = talents(p.tree); return n => t?.has(n) || 0; };
  function costOf(p) {
    const has = hasOf(p);
    return k => { const e = SPELLS[k]?.energy; if (e == null) return { 'Blade Flurry': 25, Kick: 25, Feint: 20, Gouge: 45, 'Kidney Shot': 25, 'Restore Energy': 0 }[k] ?? null;
      return e - (/^(Sinister Strike|Hemorrhage)$/.test(k) ? [0, 3, 5][has('Efficient Strikes')] : k === 'Eviscerate' ? 15 * has('Flawless Execution') : k === 'Garrote' ? 10 * has('Dirty Deeds') : k === 'Expose Armor' ? 5 * has('Improved Expose Armor') : 0); };
  }
  // What the ability gives back at once. Shank always does.
  const TEA = 'Restore Energy';                          // what a log calls Thistle Tea
  const backOf = p => { const has = hasOf(p); return k => k === 'Shank' ? 25 + 3 * has('Flash of Steel') : k === TEA ? 100 : 0; };
  function cooldown(k, p) {
    const has = hasOf(p), l = { Shank: 10000 - 400 * has('Flash of Steel'), 'Ghostly Strike': 20000, 'Death Mark': 10000, Kick: 10000, Feint: 10000, 'Adrenaline Rush': 300000, 'Blade Flurry': 120000, 'Cold Blood': 180000, Premeditation: 120000, Preparation: 600000, 'Kidney Shot': 20000, Gouge: 10000, [TEA]: 300000, Vanish: 300000 - 45000 * has('Elusiveness') };
    return l[k] ?? (SPELLS[k] && k !== 'Riposte' ? 0 : null);
  }
  /* What each cast really had to spend and paid, read from real logs. Energy comes in smoothly, 10 a second. A log shows Shank and Thistle Tea after the energy
     they give, so that's taken off again. Boot Knife's Shank makes the next finisher 10 cheaper, five pieces of the raid set take 5 off Eviscerate and Death Mark,
     Poised makes the first cast 10 cheaper, and an attack that misses, or is dodged or parried, gives 80% back. */
  function ledger(p) {
    const has = hasOf(p), cost = costOf(p), back = backOf(p), out = new Map(), five = p.pull.some(x => /Rogue 5P Bonus - Eviscerate and Death Mark/.test(x)) ? 5 : 0, fast = C.union(Object.entries(p.buffs).filter(([k]) => base(k) === 'Adrenaline Rush').flatMap(([, b]) => b.bands));
    const strikes = {}; for (const e of p.dmg) if (!e.pet && !e.tick) (strikes[base(e.key)] ||= []).push(e);
    let knife = false, poised = p.pull.some(x => base(x) === 'Poised') ? 10 : 0, left = null, at = 0;
    for (const c of p.casts.filter(c => !c.pet && c.energy).sort((x, y) => x.t - y.t)) {
      const k = base(c.key), max = c.energy.max, gain = back(k), est = left == null ? null : left + (c.t - at + C.length(C.clip(fast, at, c.t))) / 100;
      const before = !gain ? c.energy.now : c.energy.now < max - .5 || est == null ? c.energy.now - gain : Math.min(max, est), near = (strikes[k] || []).filter(e => e.t >= c.t - 60 && e.t <= c.t + 500), miss = near.length > 0 && near.every(e => e.miss);
      let pay = cost(k) || 0; if (FIN.has(k)) { if (knife) pay -= 10; knife = false; if (/^(Eviscerate|Death Mark)$/.test(k)) pay -= five; } if (pay > 0 && poised) { pay -= poised; poised = 0; }
      pay = Math.max(0, pay) * (miss ? .2 : 1); if (k === 'Shank' && !miss && has('Boot Knife') === 5) knife = true;
      left = Math.max(0, Math.min(max, before + gain) - pay); at = c.t; out.set(c, { before, pay, after: left, over: gain ? Math.max(0, before + gain - max) : 0 });
    }
    return out;
  }
  // For the Rotation tab: energy is only wasted while you sit at full, so that's where the missed casts are.
  const pool = p => ({ cost: costOf(p), back: backOf(p), ledger, builder: k => BUILD.includes(k) });

  /* ---- one fight ---- */
  const share = (a, b) => b ? a / b : null, MIN_LEFT = 8000;
  function play(p) {
    if (p.cls !== 'Rogue') return null;
    const t = talents(p.tree), has = n => t?.has(n) || 0, end = Math.min(C.over(p), p.deaths[0] ?? Infinity), cost = costOf(p);
    const L = ledger(p), own = p.casts.filter(c => !c.pet && !c.auto && c.t <= end).map(c => ({ ...c, k: base(c.key), led: L.get(c) })).sort((x, y) => x.t - y.t); if (own.length < 5 || end < 15000) return null;
    const hits = p.dmg.filter(e => !e.pet && e.t <= end).map(e => ({ ...e, k: base(e.key) })), by = {}; for (const e of hits) (by[e.k] ||= []).push(e);
    const n = k => own.filter(c => c.k === k), count = Object.fromEntries(BUILD.map(k => [k, n(k).length])), style = BUILD.reduce((a, k) => count[k] > count[a] ? k : a);
    const near = c => (by[c.k] || []).filter(e => !e.tick && e.t >= c.t - 60 && e.t <= c.t + 500), avoided = c => { const l = near(c); return l.length > 0 && l.every(e => e.miss); };

    // What a point of energy is worth: everything your energy bought, divided by the energy it took.
    const paid = own.filter(c => cost(c.k) > 0), spent = sum(paid.map(c => cost(c.k))), bought = sum(hits.filter(e => SPELLS[e.k] && !SPELLS[e.k].poison).map(e => e.amt)), worth = spent ? bought / spent : 0;
    const seen = own.some(c => c.energy), back = backOf(p), full = seen ? R.full(p, pool(p)).filter(x => x.t <= end) : [], lost = sum(full.map(x => x.lost));
    const spill = own.filter(c => c.k === 'Shank' && c.led?.over >= 5).map(c => ({ t: c.t, over: c.led.over }));

    // Combo points. Only gains that are certain are counted, so the wasted points are the least you can have wasted.
    // They sit on a target: hit another one and the ones you had are gone.
    const least = { Eviscerate: style === 'Mutilate' ? 3 : style === 'Backstab' ? 4 : 5, Rupture: has('Death Mark') ? 4 : 3, 'Death Mark': 4 };
    let got = 0, over = 0, last = null, on = null, marked = -1e9; const fin = [], moved = [], jumped = [], cdg = [1, 1.07, 1.13, 1.2][has('Coup de Grace')];
    for (const c of own) {
      if (c.tid != null && (FIN.has(c.k) || SPELLS[c.k]?.points || c.k === 'Premeditation' || c.k === 'Shank')) { if (on != null && c.tid !== on && got) { moved.push({ t: c.t, n: got }); got = 0; } on = c.tid; }
      if (FIN.has(c.k)) {
        const ok = !avoided(c), f = { k: c.k, t: c.t, cp: c.cp ?? null, ok, energy: c.energy ? c.energy.now : null, note: '' };
        if (f.cp != null && f.cp < (least[c.k] || 0) && c.t < end - MIN_LEFT) f.low = true;
        if (!ok) f.note = 'Missed or dodged';
        if (has('Death Mark') && c.k !== 'Death Mark' && c.k !== 'Slice and Dice' && ok && f.cp >= 4 && c.t - marked >= 10300 && c.t < end - MIN_LEFT) { jumped.push(f); f.jumped = true; f.note = 'Death Mark was ready'; }
        if (c.k === 'Death Mark' && ok) {
          // It stores 12% of your physical damage for each point, bleeds twice, Windfury Totem never, up to a cap. Both come from EV-0192 and matched real logs to the point.
          marked = c.t; const pay = hits.find(e => e.k === 'Death Mark' && (e.tid == null || c.tid == null || e.tid === c.tid) && e.t > c.t + 4000 && e.t < c.t + 7500), stop = pay?.t ?? c.t + 6000;
          f.paid = pay?.amt || 0; f.stored = f.cp == null ? null : sum(hits.filter(e => e.phys && e.t > c.t && e.t <= stop && (c.tid == null || e.tid === c.tid) && !/^(Death Mark|Windfury Totem)$/.test(e.k)).map(e => e.amt * (/^(Garrote|Rupture)$/.test(e.k) ? 2 : 1))) * .12 * f.cp * cdg;
          if (f.paid >= 100) { f.full = f.stored > 0 && f.paid < f.stored * .95; f.note = `Hit for ${f0(f.paid)}${f.full ? ', its cap' : ''}`; } else if (c.t < end - 6500) { f.dud = true; f.note = 'Did nothing'; }
        }
        if (c.k === 'Slice and Dice') { if (last && f.cp != null && last.cp != null) { const left = last.t + (6 + 3 * last.cp) * (1 + .15 * has('Improved Slice and Dice')) * 1000 - c.t; if (left > 2500) { f.early = left; f.note = `${(left / 1000).toFixed(1)} s left on the old one`; } } last = f; }
        if (got > 5 && ok) { over += got - 5; f.over = got - 5; if (!f.note) f.note = `At least ${plural(got - 5, 'point')} wasted before it`; }
        if (f.low) f.note = `Wait for ${least[c.k]}${f.note ? '. ' + f.note : ''}`;
        fin.push(f); if (ok) got = c.k === 'Expose Armor' && f.cp === 5 ? has('Improved Expose Armor') : 0; continue;
      }
      if (c.k === 'Premeditation') got += 2; else if (c.k === 'Shank' && has('Boot Knife') === 5) got += 2;
      else if (SPELLS[c.k]?.points && !avoided(c)) got += SPELLS[c.k].points + (has('Seal Fate') === 3 && near(c).some(e => e.crit) ? 1 : 0) + (has('Initiative') === 3 && /^(Garrote|Ambush)$/.test(c.k) ? 1 : 0);
    }

    // Slice and Dice, Rupture and Garrote. A bleed's ticks say when it was running, whatever it was on.
    const bandsOf = k => C.clip(C.union(Object.entries(p.buffs).filter(([x, b]) => base(x) === k && !b.pullOnly).flatMap(([, b]) => b.bands)), 0, end);
    const cover = (k, every) => C.clip(C.union((by[k] || []).filter(e => e.tick).map(e => [e.t - every - 150, e.t])), 0, end);
    const slices = n('Slice and Dice').length, wantS = t && !has('Death Mark') ? true : slices >= 3, sB = bandsOf('Slice and Dice'), sUp = C.length(sB);
    const white = (by.Melee || []), inS = white.filter(e => sB.some(([a, b]) => e.t >= a && e.t <= b)), sLost = sUp > 8000 ? (end - sUp) * sum(inS.map(e => e.amt)) / sUp * .3 / 1.3 : 0;
    const ruptures = n('Rupture').length, wantR = t ? !has('Flawless Execution') && (has('Blood Splatter') > 0 || has('Hemorrhage') > 0) : ruptures >= 2, garrotes = n('Garrote').length, wantG = t ? has('Ghostly Strike') > 0 : false;

    // Time a bleed was off that you could have covered: not the opening, the last seconds on a target, the moments after changing to a new one, or while you were out of reach.
    const swaps = own.filter(c => c.tid != null && !/Premeditation|Potion/.test(c.k)).filter((c, i, a) => i && a[i - 1].tid !== c.tid).map(c => c.t), away = beat(hits.filter(e => !e.tick && !SPELLS[e.k]?.poison && (e.k === 'Melee' || SPELLS[e.k])).map(e => e.t), end, { floor: 200, slack: 1500, limit: C.swingLimit(p).ms });
    // Whether the target was gone or beaten within seconds: then Eviscerate is the right finisher, because Rupture and Death Mark need time.
    const leaving = c => swaps.some(t => t > c.t && t < c.t + MIN_LEFT + 2000) || (hits.filter(e => e.hp != null && e.tid === c.tid && e.t <= c.t).pop()?.hp ?? 1) < .12;
    // A full bar with 4 or 5 points and Death Mark on cooldown: spending them and building again beats waiting.
    const held = full.filter(x => x.lost >= 15).map(x => ({ t: x.t, lost: x.lost, next: fin.find(f => f.t >= x.t) })).filter(x => x.next?.k === 'Death Mark' && x.next.cp >= 4 && x.next.t - x.t < x.next.t && !own.some(c => c.t > x.t + 200 && c.t < x.next.t - 200 && SPELLS[c.k])).map(x => x.t);
    const lapse = (up, from) => { const not = C.clip(C.union([...up, [0, from], [end - MIN_LEFT, end], ...swaps.map(t => [t - MIN_LEFT, t + 9000]), ...(away?.out || []).map(([t, len]) => [t, t + len])]), 0, end); return end - C.length(not); };
    const room = cd => Math.floor(end / cd) + 1, shankCd = cooldown('Shank', p), marks = fin.filter(f => f.k === 'Death Mark' && f.ok), pays = marks.filter(f => f.paid >= 100);
    // Only an enemy in front of you can parry.
    const melee = hits.filter(e => !e.tick && !SPELLS[e.k]?.poison && (e.k === 'Melee' || SPELLS[e.k])), parried = melee.filter(e => e.hit === 8);
    const typical = k => avg(melee.filter(e => e.k === k && !e.miss).map(e => e.amt));
    // Reach: any swing or strike shows you were next to something.
    const near2 = away, rush = n('Adrenaline Rush').filter(c => c.energy).map(c => ({ t: c.t, now: c.energy.now })), tea = n(TEA);
    const CDS = [['Adrenaline Rush', 300000], ['Blade Flurry', 120000], ['Cold Blood', 180000], ['Premeditation', 120000], ['Preparation', 600000], ['Vanish', cooldown('Vanish', p)]];
    const cds = CDS.filter(([k]) => k === 'Vanish' || (t ? has(k) : n(k).length)).map(([k, cd]) => ({ k, n: n(k).length, first: n(k)[0]?.t ?? null, room: room(cd) }));
    const after = (c, ms) => own.filter(x => x.t > c.t && x.t <= c.t + ms && SPELLS[x.k]);
    return {
      min: end / 60000, end, style, t: !!t, seen, worth, lost, full, spill, over, fin, own,
      points: fin.filter(f => f.cp != null && f.k !== 'Slice and Dice'), low: fin.filter(f => f.low), early: fin.filter(f => f.early),
      snd: wantS ? { up: sUp, of: end } : null, sLost: wantS ? sLost : 0, rup: wantR || ruptures >= 2 ? { up: C.length(cover('Rupture', 2000)), of: end, want: wantR } : null, gar: wantG || garrotes >= 3 ? { up: C.length(cover('Garrote', 3000)), of: end, want: wantG } : null, ruptures, garrotes,
      shank: { n: n('Shank').length, room: room(shankCd) }, held, evisEach: avg(n('Eviscerate').map(c => sum(near(c).map(e => e.amt)))), shankHit: avg(n('Shank').map(c => sum(near(c).map(e => e.amt)))), back: back('Shank') - 5 + (has('Boot Knife') === 5 ? 10 : 0), moved, jumped, lapse: { rup: lapse(cover('Rupture', 2000), 10000), gar: lapse(cover('Garrote', 3000), 4000) }, fatEvis: n('Eviscerate').filter(c => has('Death Mark') && c.cp >= 4 && c.t < end - 10000 && !leaving(c) && !cover('Rupture', 2000).some(([a, b]) => c.t >= a - 1500 && c.t <= b)).map(c => c.t),
      mark: has('Death Mark') || n('Death Mark').length ? { n: n('Death Mark').length, room: room(10000), paid: pays.length, pay: avg(pays.map(f => f.paid)), duds: marks.filter(f => f.dud), full: pays.filter(f => f.full), waits: marks.slice(1).map((f, i) => ({ t: marks[i].t, len: f.t - marks[i].t })).filter(x => x.len > 13000).sort((a, b) => b.len - a.len) } : null,
      parry: { n: parried.length, of: melee.length }, parryLost: sum(parried.map(e => typical(e.k))), cds,
      ghosts: n('Ghostly Strike').filter(c => !avoided(c) && c.t < end - MIN_LEFT && !after(c, 7300).some(x => /^(Garrote|Ambush)$/.test(x.k))).map(c => c.t),
      cold: n('Cold Blood').filter(c => /^(Sinister Strike|Backstab)$/.test(after(c, 20000).find(x => /^(Sinister Strike|Backstab|Ambush|Eviscerate|Mutilate)$/.test(x.k))?.k || '')).map(c => c.t),
      near2, reach: near2?.up || null, rush, tea: { n: tea.length, room: Math.floor(end / 300000) + 1 }, teaFull: tea.filter(c => c.led?.before > 40).map(c => ({ t: c.t, had: c.led.before })), white: sum(white.map(e => e.amt)),
      capped: pays.length ? { n: pays.filter(f => f.full).length, room: pays.length } : null,
      poisoned: hits.some(e => /Poison/.test(e.k)), evis: n('Eviscerate').filter(c => c.t < end - 10000).length
    };
  }
  const used = n => n ? `used it ${n === 1 ? 'once' : n + ' times'}` : 'never used it';
  const plural = (n, w) => `${f0(n)} ${w}${Math.round(n) === 1 ? '' : 's'}`;
  // The same numbers added up over several fights.
  function add(l) {
    const w = l.filter(Boolean); if (!w.length) return null; const n = f => sum(w.map(f)), two = (k, a, b) => { const x = w.map(v => v[k]).filter(Boolean); return x.length ? { [a]: sum(x.map(v => v[a])), [b]: sum(x.map(v => v[b])) } : null; };
    return { min: n(x => x.min), seen: w.some(x => x.seen), lost: n(x => x.lost), over: n(x => x.over), points: w.flatMap(x => x.points), snd: two('snd', 'up', 'of'), rup: two('rup', 'up', 'of'), gar: two('gar', 'up', 'of'), shank: two('shank', 'n', 'room'), reach: two('reach', 'up', 'of'), tea: two('tea', 'n', 'room'), capped: two('capped', 'n', 'room'), mark: two('mark', 'n', 'room'), parry: two('parry', 'n', 'of') };
  }
  const slim = w => w && { lost: w.seen ? +(w.lost / w.min).toFixed(1) : null, snd: r3(w.snd && share(w.snd.up, w.snd.of)), rup: r3(w.rup && share(w.rup.up, w.rup.of)), gar: r3(w.gar && share(w.gar.up, w.gar.of)), shank: r3(share(w.shank.n, w.shank.room)), reach: r3(w.reach && share(w.reach.up, w.reach.of)), tea: r3(w.tea && share(w.tea.n, w.tea.room)), capped: r3(w.capped && share(w.capped.n, w.capped.room)), mark: r3(w.mark && share(w.mark.n, w.mark.room)),
    points: w.points.length ? +avg(w.points.map(f => f.cp)).toFixed(2) : null, over: +(w.over / w.min).toFixed(2), parry: r3(share(w.parry.n, w.parry.of)) };
  const r3 = v => v == null ? null : +v.toFixed(3);

  const one = v => v.toFixed(1), up = k => w => w[k]?.of ? pct(w[k].up / w[k].of) : null, more = (title, unit = '') => ({ off: (m, r) => m < r.lo - .03, title, say: (m, r) => `Goal: ${pct(r.med)}${unit}. You: ${pct(m)}.` });
  const rows = [
    { k: 'lost', name: 'Energy wasted at full', why: 'A minute. Energy that would have come in while your bar was already full. Waiting with room in the bar costs nothing.', show: w => w.seen ? f0(w.lost / w.min) : null, fmt: f0, aim: { off: (m, r) => m > r.hi + 5, title: 'Stop sitting at full energy', say: (m, r) => `They waste about ${f0(r.med)} energy a minute. You waste ${f0(m)}.` } },
    { k: 'snd', name: 'Slice and Dice up', why: '30% faster swings, and more poison procs with them. Death Mark builds can leave it out.', show: up('snd'), fmt: pct, aim: more('Keep Slice and Dice up', ' of the fight') },
    { k: 'rup', name: 'Rupture running', why: 'On any target. Death Mark counts it double.', show: up('rup'), fmt: pct, aim: more('Keep Rupture running', ' of the fight') },
    { k: 'gar', name: 'Garrote running', why: 'Ghostly Strike lets you put it back on without Stealth. Death Mark counts it double.', show: up('gar'), fmt: pct, aim: more('Keep Garrote running', ' of the fight') },
    { k: 'shank', name: 'Shanks', why: 'Used, out of the most that would fit. It gives energy back, so press it whenever your bar has room.', show: w => w.shank.room ? `${w.shank.n} of ${w.shank.room}` : null, fmt: pct, aim: more('Press Shank more often', ' of the uses that fit') },
    { k: 'mark', name: 'Death Marks', why: 'Used, out of the most that would fit.', show: w => w.mark ? `${w.mark.n} of ${w.mark.room}` : null, fmt: pct, aim: more('Press Death Mark more often', ' of the uses that fit') },
    { k: 'tea', name: 'Thistle Teas', why: 'Used, out of the most that would fit. 100 energy at once, every 5 minutes. Drink it when you\'re nearly empty.', show: w => w.tea?.room ? `${w.tea.n} of ${w.tea.room}` : null, fmt: pct, aim: more('Drink Thistle Tea', ' of the uses that fit') },
    { k: 'reach', name: 'Time in reach', why: 'Worked out from the space between your hits. Energy keeps coming while you\'re away, but your swings and poisons stop.', show: up('reach'), fmt: pct, aim: more('Stay in reach', ' of the fight') },
    { k: 'capped', name: 'Death Marks that reached their cap', why: 'A mark stores only so much, set by your combo points, attack power and crit. Once it\'s full, more damage adds nothing to it.', show: w => w.capped?.room ? `${w.capped.n} of ${w.capped.room}` : null, fmt: pct },
    { k: 'points', name: 'Combo points on each finisher', why: 'On average, leaving out Slice and Dice.', show: w => w.points.length ? one(avg(w.points.map(f => f.cp))) : null, fmt: one, aim: { off: (m, r) => m < r.lo - .2, title: 'Build more combo points before you finish', say: (m, r) => `They spend ${one(r.med)} at a time. You spend ${one(m)}.` } },
    { k: 'over', name: 'Combo points wasted', why: 'A minute, at the least. Points gained while you already had 5.', show: w => one(w.over / w.min), fmt: one },
    { k: 'parry', name: 'Attacks parried', why: 'Only an enemy in front of you can parry, so this should be close to zero.', show: w => w.parry.of ? pct(w.parry.n / w.parry.of) : null, fmt: pct }
  ];
  const log = w => ({ title: 'Every finisher', head: ['Time', 'Finisher', 'Points', 'Energy before', 'Note'], rows: w.fin.map(f => [clock(f.t), f.k, { t: f.cp ?? '–', bad: !!f.low }, f.energy == null ? '–' : f0(f.energy), { t: f.note || '', bad: !!(f.low || f.early || f.over || f.dud || f.jumped || !f.ok) }]),
    note: w.fin.some(f => f.cp != null) ? '' : 'This log doesn\'t say how many combo points each finisher used.' });

  /* ---- what an ability should hit for ---- */
  function sheet(p) {
    const ap = p.casts.filter(c => c.ap && !c.pet).map(c => c.ap), mh = W[p.gear[15]?.id], t = talents(p.tree); if (p.cls !== 'Rogue' || !ap.length || !mh) return null;
    const has = n => t?.has(n) || 0, flat = g => /Dense (Sharpening|Weight)/i.test(g?.temp || '') ? 8 : 0, stone = flat(p.gear[15]), sap = med(ap) - TA.fromWeapon(mh, stone), swing = (mh[0] + mh[1]) / 2 + stone + TA.NORM[mh[3]] * sap / 14, dag = mh[3] === 'D', cost = costOf(p);
    const cp5 = new Set(p.casts.filter(c => !c.pet && c.cp === 5).map(c => base(c.key) + '|' + c.t)), five = e => [...cp5].some(x => { const [k, s] = x.split('|'); return k === base(e.key) && Math.abs(e.t - s) < 500; });
    const pts = med(p.casts.filter(c => !c.pet && base(c.key) === 'Rupture' && c.cp != null).map(c => c.cp)) ?? 5;      // Rupture is shown at your usual number of points
    const by = {}; for (const e of p.dmg) if (e.raw > 0 && !e.pet && !e.miss && !e.crit) { const k = base(e.key), s = SPELLS[k]; if (s && !!e.tick === !!s.tick && (k !== 'Eviscerate' || five(e))) (by[k] ||= []).push(e.raw); }
    const mult = k => ({ 'Sinister Strike': 1 + .1 * has('Aggression'), Backstab: 1 + .04 * has('Opportunity'), Ambush: 1 + .04 * has('Opportunity'), Garrote: 1 + .04 * has('Opportunity'),      // Hemorrhage's 40% isn't in the number a log gives before armor
      Eviscerate: [1, 1.07, 1.13, 1.2][has('Coup de Grace')] * (1 + .1 * has('Aggression')), Rupture: 1 + .1 * has('Serrated Blades'), 'Instant Poison': 1 + .04 * has('Vile Poisons'), 'Deadly Poison': 1 + .04 * has('Vile Poisons') })[k] || 1;
    const out = {};
    for (const [k, s] of Object.entries(SPELLS)) {
      const w = s.weapon ? (dag && s.dagger || s.weapon) : 0, flatOf = k === 'Rupture' ? 41 + 5.58 * pts : s.flat || 0, b = s.rough ? null : (swing + (s.flat || 0)) * w || flatOf + (s.ap || 0) * sap, casts = p.casts.filter(c => !c.pet && base(c.key) === k).length, total = sum(p.dmg.filter(e => !e.pet && base(e.key) === k).map(e => e.amt)), pay = cost(k) || 0;
      const used = casts || (s.poison ? (by[k] || []).length : 0);
      out[k] = { base: b, mult: mult(k), should: b == null ? null : b * mult(k), did: by[k]?.length >= 3 ? med(by[k]) : null, casts: used, each: casts && total ? total / casts : null, mana: s.poison ? null : pay, perMana: casts && pay && total ? total / casts / pay : null };
    }
    return { ap: sap, rows: out, talents: t, kind: mh[3] };
  }

  /* ---- plain advice ---- */
  function advice(p, s, w) {
    const out = []; if (!w) return out; const span = w.end / 1000, t = talents(p.tree), has = n => t?.has(n) || 0, tell = (dps, title, text, at) => out.push({ dps, title, text, ...(at?.length ? { at } : {}) }), each = v => v / span;
    if (w.lost * w.worth / span >= 1) tell(each(w.lost * w.worth), 'Don\'t sit at full energy', `About ${f0(w.lost)} energy never came in because your bar was full ${plural(w.full.length, 'time')}. That's roughly ${plural(w.lost / (costOf(p)(w.style) || 45), 'more ' + w.style)}. Spend down before you have to move, and again as soon as you're back.`, w.full.map(x => x.t));
    if (w.snd && w.snd.up / w.snd.of < .92) tell(each(w.sLost), 'Keep Slice and Dice up', `It was up ${pct(w.snd.up / w.snd.of)} of the time. Put it back on the moment it drops, with whatever combo points you have. The figure counts only the normal swings you'd have gained.`);
    const missS = Math.floor(w.shank.room * .9) - w.shank.n; if (missS > 0) tell(each(missS * (w.back * w.worth + w.shankHit)), 'Press Shank whenever it\'s ready', `You ${used(w.shank.n)} and about ${w.shank.room} would fit. Each one leaves you ${w.back} energy better off. Hold it only when it would overfill your bar${has('Boot Knife') ? ', or above 3 combo points, because Boot Knife adds 2' : ''}.`);
    if (w.spill.length > 1) tell(each(sum(w.spill.map(x => x.over)) * w.worth), 'Spend energy before Shank', `${plural(w.spill.length, 'Shank')} overfilled your bar. Press it at 75 energy or less.`, w.spill.map(x => x.t));
    if (w.mark) {
      const m = Math.floor(w.mark.room * .85) - w.mark.n; if (m > 0) tell(null, 'Use Death Mark every 10 seconds', `You ${used(w.mark.n)} and at most ${w.mark.room} would fit.${w.mark.pay ? ` Each one hit for ${f0(w.mark.pay)} on average.` : ''} Have 4 or 5 combo points ready when it comes back.${w.mark.waits.length ? ` The longest wait was ${secs(w.mark.waits[0].len)}, from ${clock(w.mark.waits[0].t)}.` : ''}`);
      if (w.jumped.length) tell(null, 'Death Mark first, then your other finishers', `${plural(w.jumped.length, 'time')} you spent 4 or 5 points on something else while it was ready.`, w.jumped.map(f => f.t));
      if (w.held.length && !has('Flawless Execution')) tell(null, 'Don\'t save points for Death Mark with a full bar', `${plural(w.held.length, 'time')} you waited for it with 4 or 5 points and your energy overflowing. Use those points on Rupture or Eviscerate and build new ones: a full bar buys three Hemorrhages.`, w.held);
      if (w.mark.duds.length) tell(w.evisEach ? each(w.mark.duds.length * w.evisEach) : null, 'Don\'t mark a target that\'s about to go', `${w.mark.duds.length} of ${w.mark.n} Death Marks did nothing. It goes off 6 seconds after you cast it, so the target has to be alive and in reach until then. In a target's last seconds, use Eviscerate instead.`, w.mark.duds.map(f => f.t));
      if (t && w.fatEvis.length && !has('Flawless Execution')) tell(null, 'Rupture before Eviscerate', `${plural(w.fatEvis.length, 'time')} you cast Eviscerate with Rupture off the target. With this build Rupture does more, and Death Mark counts it double. The simulator saves Eviscerate for the last few seconds.`, w.fatEvis);
    }
    if (w.rup?.want && w.lapse.rup > w.end * .08) tell(null, 'Keep Rupture running', `It was off for ${secs(w.lapse.rup)} when you could have had it up, not counting target changes and time out of reach. Put it back on when it ends, with ${has('Death Mark') ? 4 : 3} combo points or more, as long as the target will live.`);
    if (t && has('Flawless Execution') && w.ruptures > 1) tell(null, 'Use Eviscerate instead of Rupture', `You cast Rupture ${w.ruptures} times. Flawless Execution makes Eviscerate cost 20 energy, and the simulator never uses Rupture with it.`);
    if (w.gar?.want && w.lapse.gar > w.end * .08) tell(null, 'Keep Garrote running', `It was off for ${secs(w.lapse.gar)} when you could have had it up, not counting target changes and time out of reach. When it has about 4 seconds left, use Ghostly Strike and then Garrote. Vanish works too.`);
    if (w.ghosts.length > 1) tell(null, 'Follow Ghostly Strike with Garrote', `${w.ghosts.length} Ghostly Strikes had no Garrote or Ambush after them. That opening lasts 7 seconds and is the main reason to press it.`, w.ghosts);
    if (w.low.length > 1) tell(null, 'Build more points before you finish', `${w.low.length} finishers went out with too few combo points for your build.`, w.low.map(f => f.t));
    if (w.over > 2) tell(null, 'Finish before you go past 5 points', `At least ${plural(w.over, 'combo point')} went to waste because you already had 5.`, w.fin.filter(f => f.over).map(f => f.t));
    if (sum(w.moved.map(x => x.n)) > 2) tell(null, 'Spend your points before you change target', `At least ${plural(sum(w.moved.map(x => x.n)), 'combo point')} stayed behind on ${w.moved.length === 1 ? 'a target you left' : 'targets you left'}. Points don't come with you.`, w.moved.map(x => x.t));
    if (w.early.length > 1) tell(null, 'Let Slice and Dice run out', `You renewed it early ${w.early.length} times. Those points would have been worth more in a damage finisher.`, w.early.map(f => f.t));
    if (w.parry.n > 2 && w.parry.n / w.parry.of > .01) tell(each(w.parryLost), 'Stay behind the target', `${w.parry.n} of your attacks were parried, which only happens from the front.`);
    if (w.near2 && w.near2.lost / w.end > .08) tell(each(w.white * w.near2.lost / Math.max(1, w.end - w.near2.lost)), 'Stay in reach', `You hit nothing for ${secs(w.near2.lost)} in all. Some of that may be the fight's mechanics. The figure counts only the normal swings.`, w.near2.out.slice(0, 5).map(o => o[0]));
    const full2 = w.rush.filter(r => r.now > 60); if (full2.length) tell(null, 'Press Adrenaline Rush at low energy', `You had ${f0(full2[0].now)} energy when you pressed it. At 50 or less, with Slice and Dice up, none of the extra energy overflows.`, full2.map(r => r.t));
    if (w.seen && !w.tea.n && w.end > 60000) tell(each(100 * w.worth), 'Drink Thistle Tea', 'It gives 100 energy at once and you never used one. Drink it when you\'re almost out of energy. It comes back in 5 minutes.');
    if (w.teaFull.length) tell(null, 'Drink Thistle Tea when you\'re empty', `You still had about ${f0(w.teaFull[0].had)} energy, so part of it overflowed.`, w.teaFull.map(x => x.t));
    if (w.cold.length) tell(null, 'Save Cold Blood for Eviscerate', `${plural(w.cold.length, 'Cold Blood')} went into a combo point builder. A guaranteed crit is worth most on a full Eviscerate.`, w.cold);
    for (const c of w.cds) if (/Adrenaline|Flurry|Cold|Premed/.test(c.k) && w.end > 45000 && c.n < Math.max(1, Math.floor(c.room * .75))) tell(null, c.n ? `Use ${c.k} more often` : `Use ${c.k}`, c.n ? `You ${used(c.n)} and ${c.room} would fit.` : 'You have the talent and never pressed it.');
    if (!w.poisoned) tell(null, 'Poison your weapons', 'This log shows no poison damage at all.');
    if (s && w.style === 'Sinister Strike' && s.kind === 'D') tell(null, 'Use a slower main hand', 'Sinister Strike counts a dagger as a 1.7 speed weapon and a sword, mace, axe or fist as 2.4, so it hits much harder with those.');
    const dmgOf = (r, id) => sum(p.dmg.filter(e => !e.pet && (e.key === r || e.id === id)).map(e => e.amt));      // many logs leave the rank out of the name
    if (s && dmgOf('Eviscerate (Rank 8)', 11300) && !p.casts.some(c => c.id === 31016 || /Eviscerate \(Rank 9\)/.test(c.key))) { const a = (107 + 840 + .1614 * s.ap), b = (120 + 945 + .1614 * s.ap); tell(each(dmgOf('Eviscerate (Rank 8)', 11300) * (b / a - 1)), 'Learn Eviscerate Rank 9', `About ${Math.round((b / a - 1) * 100)}% more damage at your attack power. It comes from a book, Manual of Eviscerate IX, not a trainer. Check that the book can be found yet.`); }
    if (s && dmgOf('Backstab (Rank 8)', 11281) && !p.casts.some(c => c.id === 25300 || /Backstab \(Rank 9\)/.test(c.key))) { const a = s.rows.Backstab.base; tell(each(dmgOf('Backstab (Rank 8)', 11281) * 15 / a), 'Learn Backstab Rank 9', 'It adds a little damage to every Backstab. It comes from a book, Handbook of Backstab IX, not a trainer. Check that the book can be found yet.'); }
    return out.sort((x, y) => (y.dps ?? -1) - (x.dps ?? -1));
  }
  return { cls: 'Rogue', tab: 'Energy and finishers', cost: 'Energy', only: 'You didn\'t cast enough in this fight to judge.',
    intro: 'A Rogue\'s limit is energy, not buttons. Waiting for energy is fine. What costs damage is a full energy bar, combo points past 5, and finishers or bleeds that drop off. This covers the whole fight.',
    sheetNote: s => `your weapon, ${f0(s.ap)} attack power and your talents`, sheetHint: 'a missing buff',
    footnote: 'Garrote, Rupture and Deadly Poison show one tick, Deadly Poison at 5 stacks. Eviscerate is shown at 5 combo points and Rupture at your usual number. Hemorrhage\'s 40% on your bleeds isn\'t in these numbers, because a log leaves it out of a hit before armor, but it is in the damage a cast. Damage a cast is after armor and with crits. With a dagger in the main hand, logs show more attack power than you have, so those estimates may run high. Mutilate, Shank and Riposte aren\'t predicted, and Death Mark depends on what you do while it runs.',
    SPELLS, FOR, IDS, T, talents, textOf, sheet, play, add, rows, log, slim, advice, pool, cooldown };
})();
if (typeof module !== 'undefined') module.exports = Rogue;
