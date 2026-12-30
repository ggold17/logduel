/* paladin.js: three reviews for one class, because Retribution, Protection and Holy have nothing in common to judge. No page code.
   Every spec gets the same core: what was cast, when, how well it worked and what was missed. On top of that each has checks of its own.
   Rules and numbers come from the WoWSims Forever project (its Paladin rotations and evidence notes EV-0022, EV-0059, EV-0061, EV-0117, EV-0262, EV-0334)
   and the game tables of build 1.60.1.71619, read 30 December 2026. They haven't been checked against a Paladin's own log yet. */
const Paladin = (() => {
  const D = typeof PaladinData !== 'undefined' ? PaladinData : require('./paladin-data.js'), C = typeof Core !== 'undefined' ? Core : require('./core.js'), TA = typeof Talents !== 'undefined' ? Talents : require('./talents.js');
  const W = typeof Weapons !== 'undefined' ? Weapons : require('./weapons.js'), R = typeof Rotation !== 'undefined' ? Rotation : require('./rotation.js');
  const { T, IDS, textOf, read: talents } = TA.from(D, { H: 'Holy', P: 'Protection', R: 'Retribution' });
  const sum = a => a.reduce((x, y) => x + y, 0), avg = a => a.length ? sum(a) / a.length : 0, med = a => a.length ? C.median(a) : null, base = C.base, { clock, pct, f0, f1 } = C;
  const plural = (n, w) => `${f0(n)} ${w}${n === 1 ? '' : 's'}`, used = n => n ? `used it ${n === 1 ? 'once' : n + ' times'}` : 'never used it', r3 = v => v == null ? null : +v.toFixed(3), secs = ms => f1(ms / 1000) + ' s';
  const hasOf = p => { const t = talents(p.tree); return n => t?.has(n) || 0; };
  const SEAL = /^Seal of /, HURTS = /^Seal of (Command|Righteousness|Fury|Martyrdom)$/, MARK = /^Judgement of (the Crusader|Light|Wisdom|Justice)$/, HEALS = /^(Flash of Light|Holy Light|Holy Shock|Light's Vigil|Lay on Hands)$/;
  const SEAL_MS = 30000, LATE = 8000;                    // a seal's length, and how close to the end a missed press stops mattering

  /* Which spec someone was playing. Talents decide, unless what they did says otherwise: a Holy build can be played for damage. */
  const known = new WeakMap();
  function specOf(p) {
    if (known.has(p)) return known.get(p);
    const t = talents(p.tree), n = { Holy: 0, Protection: 0, Retribution: 0 }; if (t) for (const [k, v] of Object.entries(t.pts)) n[T.get(k).tree] += v;
    let s = t && t.total > 10 ? Object.keys(n).reduce((a, k) => n[k] > n[a] ? k : a, 'Retribution') : /holy/i.test(p.spec || p.mod) ? 'Holy' : /prot/i.test(p.spec || p.mod) ? 'Protection' : 'Retribution';
    if (p.dmg && s === 'Holy' && p.heals && sum(p.heals.map(e => e.amt)) < sum(p.dmg.map(e => e.amt)) * .5) s = 'Retribution';
    if (p.dmg && s === 'Protection' && p.hands === 'two') s = 'Retribution';
    if (typeof p === 'object') known.set(p, s); return s;
  }

  function cooldown(k, p) {
    const has = hasOf(p), pure = 1 - [0, .17, .33][has('Purifying Power')], wall = 300000 - 30000 * has('Sacred Duty');
    const l = { Judgement: 10000 - 1000 * has('Improved Judgement'), 'Swift Judgement': 60000, 'Holy Strike': has('Shieldsworn') ? 6000 : 10000, Consecration: 8000, Exorcism: 15000 * pure, 'Holy Wrath': 60000 * pure, 'Hammer of Wrath': 6000, 'Holy Shock': 10000, 'Holy Shield': 10000, 'Divine Favor': 120000,
      'Templar\'s Bulwark': wall, 'Divine Shield': wall, 'Divine Protection': wall, 'Lay on Hands': 1200000, 'Hammer of Justice': 60000 - 5000 * has('Improved Hammer of Justice'), 'Blessing of Protection': 300000 - 60000 * has('Guardian\'s Favor'), 'Blessing of Freedom': 20000 };
    return l[k] ?? (/^(Seal of|Flash of Light|Holy Light|Cleanse|Purify|Blessing of|Greater Blessing of|Oath of Light|Righteous Fury)| Aura$/.test(k) ? 0 : null);
  }
  // The cast behind each hit. A seal's damage comes from swings, so no cast gets the credit for it.
  const credit = k => /^Judgement of (Command|Righteousness|Fury|Martyrdom)$/.test(k) ? 'Judgement' : HEALS.test(k) || /^(Holy Strike|Consecration|Exorcism|Hammer of Wrath|Holy Wrath|Holy Shield)$/.test(k) ? k : null;
  const same = k => k === 'Swift Judgement' ? 'Judgement' : k, passive = k => SEAL.test(k);

  /* ---- what all three share ---- */
  function common(p) {
    const t = talents(p.tree), has = n => t?.has(n) || 0, end = Math.min(p.dur, p.deaths[0] ?? Infinity);
    const own = p.casts.filter(c => !c.pet && !c.auto && c.t <= end).map(c => ({ ...c, k: base(c.key) })).sort((x, y) => x.t - y.t); if (own.length < 5 || end < 15000) return null;
    const hits = p.dmg.filter(e => !e.pet && e.t <= end).map(e => ({ ...e, k: base(e.key) })), n = k => own.filter(c => c.k === k), room = cd => Math.floor(end / cd) + 1, use = k => ({ n: n(k).length, room: room(cooldown(k, p)) });
    const bandsOf = k => C.clip(C.union(Object.entries(p.buffs).filter(([x, b]) => base(x) === k && !b.pullOnly).flatMap(([, b]) => b.bands)), 0, end), atPull = k => p.pull.some(x => base(x) === k);
    // What one cast of an ability did on average.
    const pay = k => { const l = own.filter(c => same(c.k) === k).length; return l ? sum(hits.filter(e => credit(e.k) === k).map(e => e.amt)) / l : 0; };

    // Seals. Judgement leaves the seal on, so recasting one with time left is a wasted global cooldown.
    const stints = [], early = []; let cur = p.pull.map(base).filter(k => SEAL.test(k)).map(k => ({ k, a: 0, last: 0, pre: true }))[0] || null;
    const close = to => { if (cur) { stints.push({ k: cur.k, a: cur.a, b: Math.min(to, cur.last + SEAL_MS, end), ran: to > cur.last + SEAL_MS }); cur = null; } };
    for (const c of own.filter(c => SEAL.test(c.k))) {
      const left = cur ? cur.last + SEAL_MS - c.t : -1;
      if (cur && cur.k === c.k && left >= 0) { if (left > 10000 && !cur.pre) early.push({ t: c.t, k: c.k, left }); cur.last = c.t; cur.pre = false; continue; }
      close(c.t); cur = { k: c.k, a: c.t, last: c.t };
    }
    close(end); stints.forEach((s, i) => { s.swap = !s.ran && !!stints[i + 1] && stints[i + 1].k !== s.k; });
    const inBuffs = Object.entries(p.buffs).some(([k, b]) => SEAL.test(base(k)) && !b.pullOnly), sealed = f => C.length(C.clip(C.union(inBuffs ? Object.entries(p.buffs).filter(([k, b]) => f.test(base(k)) && !b.pullOnly).flatMap(([, b]) => b.bands) : stints.filter(s => f.test(s.k)).map(s => [s.a, s.b])), 0, end));

    // Your judgement on the boss. Swings refresh it, so one press can last the whole fight.
    const marks = Object.entries(p.debuffs).filter(([k]) => MARK.test(base(k))), mine = C.length(C.clip(C.union(marks.flatMap(([, d]) => d.own)), 0, end)), raid = marks.filter(([, d]) => C.length(d.all) > end * .5).length;
    const mana = own.filter(c => c.mana != null), pots = own.filter(c => /^(Restore Mana|Dark Rune|Demonic Rune)$|Mana Potion/.test(c.k)).map(c => c.t);
    return { p, t, has, end, min: end / 60000, own, hits, n, room, use, pay, bandsOf, atPull, stints, early, sealed, raid, pots, seen: mana.length > 0, last: mana.length ? mana[mana.length - 1].mana : null,
      seal: { up: sealed(SEAL), of: end }, mark: marks.length || raid ? { up: mine, of: end } : null, low: mana.length ? { up: mana.filter(c => c.mana < .1).length, of: mana.length } : null, judge: use('Judgement') };
  }
  // Swings: how much of the fight you spent out of reach, and what sits between them.
  function swings(x) {
    const l = x.hits.filter(e => e.k === 'Melee').map(e => e.t).filter((t, i, a) => !i || t - a[i - 1] > 100); if (l.length < 5) return null;
    const g = l.slice(1).map((t, i) => t - l[i]), m = med(g.filter(v => v > 600)) || 3000, out = []; if (l[0] > m + 1500) out.push([0, l[0] - m]);
    g.forEach((v, i) => { if (v > m * 1.5) out.push([l[i] + m, v - m]); }); if (x.end - l[l.length - 1] > m * 1.5) out.push([l[l.length - 1] + m, x.end - l[l.length - 1] - m]);
    const lost = sum(out.map(o => o[1])); return { at: l, every: m, out: out.filter(o => o[1] > 1500), lost, up: { up: x.end - lost, of: x.end } };
  }

  /* ---- rows: every number is kept as two parts, so fights can be added up ---- */
  const row = (kind, k, name, why, aim, fmt = pct) => ({ kind, k, name, why, fmt, ...(aim ? { aim } : {}), show: w => { const v = w?.[k], x = value(kind, v); return x == null ? null : kind === 'use' ? `${v.n} of ${v.room}` : fmt(x); } });
  const value = (kind, v) => !v ? null : kind === 'use' ? v.room ? v.n / v.room : null : v.of ? v.up / v.of : null;
  const more = (title, unit = '') => ({ off: (m, r) => m < r.lo - .03, title, say: (m, r) => `Goal: ${pct(r.med)}${unit}. You: ${pct(m)}.` }), fits = ' of the uses that fit', time = ' of the fight';
  const less = (title, unit = '') => ({ off: (m, r) => m > r.hi + .04, title, say: (m, r) => `Goal: ${pct(r.med)}${unit}. You: ${pct(m)}.` });
  function pack(rows) {
    const add = l => { const w = l.filter(Boolean); if (!w.length) return null; const o = {}; for (const { k } of rows) { const v = w.map(x => x[k]).filter(Boolean); if (v.length) { o[k] = {}; for (const f of Object.keys(v[0])) o[k][f] = sum(v.map(x => x[f])); } } return o; };
    return { rows, add, slim: w => w && Object.fromEntries(rows.map(r => [r.k, r3(value(r.kind, w[r.k]))])) };
  }
  const JUDGE = row('use', 'judge', 'Judgements', 'Used, out of the most that would fit. It\'s off the global cooldown and keeps your seal, so there\'s nothing to wait for.', more('Press Judgement more often', fits));
  const KEEP = row('up', 'mark', 'Your judgement on the boss', 'The Crusader, Light or Wisdom. Your swings refresh it, so judge it once and it stays. Two Paladins in a real raid held theirs about 98% of the time on ordinary bosses.');
  const LOW = row('up', 'low', 'Casts while nearly out of mana', 'Under 10% mana. The fix is potions, runes and cheaper choices, not faster pressing.', less('Don\'t run out of mana', ' of casts'));
  // How often an ability went unused, less a little slack. What it would have dealt sets the order of the advice.
  const missed = (u, slack = .9) => u ? Math.max(0, Math.floor(u.room * slack) - u.n) : 0;
  const teller = (x, out = []) => ({ out, tell: (dps, title, text, at) => { out.push({ dps, title, text, ...(at?.length ? { at } : {}) }); }, each: v => v / (x.end / 1000), done: () => out.sort((a, b) => (b.dps ?? -1) - (a.dps ?? -1)) });
  function manaTip(x, tell) {
    if (!x.low || x.low.up / x.low.of <= .08) return; const fit = Math.floor(x.end / 120000) + 1;
    tell(null, 'Don\'t run out of mana', `${pct(x.low.up / x.low.of)} of your casts came with under 10% mana. You used ${x.pots.length ? plural(x.pots.length, 'mana potion or rune') : 'no mana potions or runes'}. A potion fits every 2 minutes, about ${fit} here, and runes have a cooldown of their own.`);
  }
  function markTip(x, tell, what) { if (x.raid < 3 && (!x.mark || x.mark.up / x.mark.of < .6) && x.end > 40000) tell(null, 'Keep a judgement on the boss', `${what} was up ${x.mark ? pct(x.mark.up / x.mark.of) : '0%'} of the time. Agree with the other Paladins who keeps the Crusader, Light and Wisdom. Judge yours once at the start and your swings keep it going.`); }
  function earlyTip(x, tell) { if (x.early.length > 1) tell(null, 'Let your seal run out first', `${plural(x.early.length, 'time')} you recast the same seal with more than 10 seconds left on it. Judgement doesn't use the seal up in Forever, so those casts did nothing.`, x.early.map(e => e.t)); }

  /* ---- what a hit should do. Attack power and spell power come from the log. ---- */
  const DAMAGE = {
    'Holy Strike': { tip: '50% weapon damage plus Holy damage. 10 sec cooldown, 6 with Shieldsworn. Costs almost nothing.', f: (w, sp) => .5 * (w.norm + 109 + .429 * sp), strike: 1 },
    'Seal of Command': { tip: 'Your swings have a chance to hit again for 70% weapon damage as Holy, about 7 times a minute.', f: (w, sp) => .7 * (w.full + .29 * sp), seal: 1 },
    'Seal of Righteousness': { tip: 'Extra Holy damage on every swing. Slower weapons get more.', f: (w, sp) => 18.8 * w.speed * (w.two ? 1.2 : .85 - .17 * Math.max(0, 2 - w.speed)) + (w.two ? .12 : .1) * sp, seal: 1 },
    'Seal of Fury': { tip: '29 Holy damage on every swing. With a shield, you absorb as much as it deals.', f: (w, sp) => 29 + .082 * sp, seal: 1 },
    'Judgement of Command': { tip: 'Twice as much on a stunned target.', f: (w, sp) => 202 + .429 * sp, seal: 1 },
    'Judgement of Righteousness': { tip: 'What Judgement does under Seal of Righteousness.', f: (w, sp) => 195 + .429 * sp, seal: 1 },
    'Judgement of Fury': { tip: 'What Judgement does under Seal of Fury. It also taunts.', f: (w, sp) => 131 + .352 * sp, seal: 1 },
    'Consecration': { tip: 'One tick on one of the first 4 enemies in it. 8 ticks over 8 sec, 8 sec cooldown.', f: (w, sp) => 39 + .042 * sp, tick: 1 },
    'Exorcism': { tip: 'Undead and Demons only. 15 sec cooldown.', f: (w, sp) => 518 + .429 * sp },
    'Holy Shock': { tip: 'Instant. Damages an enemy or heals an ally. 10 sec cooldown.', f: (w, sp) => 348 + .429 * sp },
    'Hammer of Wrath': { tip: 'Only on targets under 20% health. 6 sec cooldown. With a cast time, it restarts your swing.', f: (w, sp) => 513 + .429 * sp },
    'Holy Shield': { tip: '30% block chance for 10 sec or 4 blocks. Deals this for each block.', f: (w, sp) => 181 + .065 * sp }
  };
  const priceOf = (p, k) => { const l = p.casts.filter(c => !c.pet && base(c.key) === k && c.cost > 0).map(c => c.cost), has = hasOf(p); if (!l.length) return null;
    return med(l) * (/^(Holy Light|Flash of Light)$/.test(k) ? 1 : 1 - .02 * has('Benediction')) * (/^(Consecration|Holy Wrath|Exorcism|Hammer of Wrath)$/.test(k) ? 1 - .2 * has('Holy Conduit') : 1); };
  function sheet(p) {
    const ap = p.casts.filter(c => c.ap && !c.pet).map(c => c.ap), sp = med(p.casts.filter(c => c.sp && !c.pet).map(c => c.sp)), mh = W[p.gear[15]?.id], t = talents(p.tree); if (!ap.length || sp == null || !mh || mh[3] === 0) return null;
    const has = n => t?.has(n) || 0, stone = /Dense (Sharpening|Weight)/i.test(p.gear[15]?.temp || '') ? 8 : 0, real = med(ap) - TA.fromWeapon(mh, stone), hit = (mh[0] + mh[1]) / 2 + stone, two = mh[3] === 2, w = { two, speed: mh[2], norm: hit + TA.NORM[mh[3]] * real / 14, full: hit + mh[2] * real / 14 };
    const by = {}, sums = {}; for (const e of p.dmg) if (!e.pet) { const k = base(e.key), s = DAMAGE[k]; if (!s) continue; sums[k] = (sums[k] || 0) + e.amt; if (e.raw > 0 && !e.miss && !e.crit && !!e.tick === !!s.tick) (by[k] ||= []).push(e.raw); }
    const out = {};
    for (const [k, s] of Object.entries(DAMAGE)) {
      const b = s.f(w, sp), mult = (two ? 1 + .02 * has('Two-Handed Weapon Specialization') : 1) * (s.seal ? 1 + .03 * has('Improved Seals') : 1) * (s.strike ? 1 + .2 * has('Sacred Arbiter') : 1), n = p.casts.filter(c => !c.pet && base(c.key) === k).length, pay = priceOf(p, k), seen = n || (by[k] || []).length;
      out[k] = { base: b, mult, should: b * mult, did: by[k]?.length >= 3 ? med(by[k]) : null, casts: seen, each: n && sums[k] && !SEAL.test(k) ? sums[k] / n : null, mana: pay, perMana: n && pay && sums[k] && !SEAL.test(k) ? sums[k] / n / pay : null };
    }
    return { ap: real, sp, rows: out, talents: t };
  }
  const sheets = { sheet, SPELLS: DAMAGE, cost: 'Mana', sheetNote: s => `your weapon, ${f0(s.ap)} attack power, ${f0(s.sp)} spell power and your talents`, sheetHint: 'a missing buff',
    footnote: 'Seals show one hit and Consecration one tick. Vengeance and Judgement of the Crusader aren\'t in the estimate, so real hits are often higher. Judgement\'s own damage is listed under the seal it was used with, and its mana cost isn\'t. These estimates haven\'t been checked against real Paladin logs yet.' };
  const FOR = {
    'Healing Light': 'healing', 'Reverence': 'mana', 'Improved Seals': 'damage', 'Purifying Power': 'cooldown', 'Divine Favor': 'crit', 'Illumination': 'mana', 'Holy Conduit': 'mana', 'Divine Precision': 'damage', 'Infusion of Light': 'healing', 'Oath of Light': 'healing', 'Consecrated Ground': 'damage', 'Holy Shock': 'both', 'Boundless Light': 'healing', 'Holy Power': 'healing', 'Light\'s Vigil': 'healing', 'Spiritual Focus': 'healing', 'Divine Strength': 'damage',
    'Divine Intellect': 'mana', 'Redoubt': 'defense', 'Precision': 'damage', 'Sacred Duty': 'defense', 'Templar\'s Bulwark': 'defense', 'Shield Specialization': 'defense', 'Toughness': 'defense', 'Swift Judgement': 'damage', 'Improved Righteous Fury': 'defense', 'Anticipation': 'defense', 'Holy Shield': 'defense', 'Reckoning': 'damage', 'Iron Creed': 'defense', 'Shieldsworn': 'damage',
    'Deflection': 'defense', 'Benediction': 'mana', 'Improved Judgement': 'cooldown', 'Conviction': 'damage', 'Sanctified Judgement': 'mana', 'Vindication': 'defense', 'Seal of Command': 'damage', 'Sacred Arbiter': 'damage', 'Two-Handed Weapon Specialization': 'damage', 'Vengeance': 'damage', 'Champion of the Light': 'damage', 'Unsealed Wrath': 'damage'
  };
  const shared = { cls: 'Paladin', T, IDS, FOR, textOf, talents, cooldown, credit, same, passive, only: 'You didn\'t cast enough in this fight to judge.' };

  /* ======== Retribution ======== */
  const COPIES = 3;                                      // Unsealed Wrath stores up to three
  function ret(p) {
    const x = common(p); if (!x) return null; const { has, end, hits, n, use } = x, s = swings(x);
    // The last fifth of the boss's health, read from the health shown on your own hits.
    const boss = hits.filter(e => e.boss && e.hp != null), under = C.clip(C.union(boss.filter(e => e.hp > 0 && e.hp <= .2).map(e => [e.t, e.t + 4000])), 0, end), len = C.length(under), hammers = n('Hammer of Wrath').length;
    const how = len > 3000 ? { n: hammers, room: Math.max(hammers, Math.floor(len / cooldown('Hammer of Wrath', p)) + 1) } : null;

    // Unsealed Wrath: each swing stores a copy of your seal, up to three, and the first swing under another seal spends them.
    const white = s ? hits.filter(e => e.k === 'Melee' && !e.miss).map(e => e.t).filter((t, i, a) => !i || t - a[i - 1] > 100) : [], wrath = has('Unsealed Wrath') > 0 || !x.t && x.stints.filter(v => v.swap).length >= 6;
    const l = wrath ? x.stints.filter(v => HURTS.test(v.k)).map(v => ({ ...v, n: white.filter(t => t > v.a && t <= v.b).length })) : [], count = {}; for (const v of l) count[v.k] = (count[v.k] || 0) + v.n;
    const main = Object.keys(count).sort((a, b) => count[b] - count[a])[0] || null, swaps = l.filter(v => v.k === main && v.swap), side = l.filter(v => v.k !== main);
    const extra = l.filter(v => v.k === main).map(v => ({ t: v.a, n: Math.max(0, v.n - COPIES) })).filter(v => v.n), dealt = main ? sum(hits.filter(e => e.k === main).map(e => e.amt)) / Math.max(1, sum(l.filter(v => v.k === main).map(v => v.n))) : 0;
    const crusader = sum(x.stints.filter(v => v.k === 'Seal of the Crusader').map(v => v.b - v.a)), veng = has('Vengeance') || x.bandsOf('Vengeance').length ? { up: C.length(x.bandsOf('Vengeance')), of: end } : null;
    const opt = k => n(k).length ? use(k) : null, shock = has('Holy Shock') || n('Holy Shock').length ? use('Holy Shock') : null;
    return { ...x, s, melee: s?.up || null, strike: use('Holy Strike'), cons: use('Consecration'), exo: opt('Exorcism'), shock, how, len, favor: has('Divine Favor') ? use('Divine Favor') : null, wrath, main, swaps, side, extra, dealt, crusader, veng,
      copies: swaps.length ? { up: sum(swaps.map(v => Math.min(COPIES, v.n))), of: swaps.length } : null };
  }
  const retRows = pack([
    JUDGE,
    row('use', 'strike', 'Holy Strikes', 'Used, out of the most that would fit. It costs about 20 mana, so press it whenever it\'s ready.', more('Press Holy Strike more often', fits)),
    row('use', 'shock', 'Holy Shocks', 'Used, out of the most that would fit.', more('Press Holy Shock more often', fits)),
    row('use', 'cons', 'Consecrations', 'Used, out of the most that would fit. It\'s your dearest spell, so mana sets the limit.', more('Use Consecration more often', fits)),
    row('use', 'exo', 'Exorcisms', 'Used, out of the most that would fit. It only works on Undead and Demons.', more('Press Exorcism more often', fits)),
    row('use', 'how', 'Hammers of Wrath under 20% health', 'Used, out of the most that would fit while the boss was that low.', more('Throw Hammer of Wrath more often', fits)),
    row('up', 'copies', 'Seal copies stored before each swap', 'Unsealed Wrath stores one copy a swing, up to 3. Swap when you have all 3.', { off: (m, r) => m < r.lo - .15, title: 'Store all 3 copies before you swap seals', say: (m, r) => `They swap with ${f1(r.med)}. You swap with ${f1(m)}.` }, f1),
    row('up', 'seal', 'A seal up', 'Any seal. It lasts 30 seconds, and Judgement no longer uses it up.', more('Keep a seal up', time)),
    row('up', 'melee', 'Time in reach', 'Worked out from the space between your swings.', more('Stay in reach', time)),
    row('up', 'veng', 'Vengeance up', 'Up to 15% more damage, from crits.'),
    KEEP, LOW
  ]);
  function retTips(p, sh, x) {
    if (!x) return []; const { tell, each, done } = teller(x);
    const lack = (u, k, title, text, slack) => { const m = missed(u, slack); if (m > 0) tell(x.pay(k) ? each(m * x.pay(k)) : null, title, `You ${used(u.n)} and about ${u.room} would fit. ${text}`); };
    lack(x.judge, 'Judgement', 'Press Judgement the moment it\'s ready', 'It isn\'t on the global cooldown and it keeps your seal, so nothing is worth waiting for.');
    lack(x.strike, 'Holy Strike', 'Press Holy Strike the moment it\'s ready', 'It costs next to no mana.');
    lack(x.shock, 'Holy Shock', 'Press Holy Shock whenever it\'s ready', 'Your talents are built around it.', .85);
    if (x.how) lack(x.how, 'Hammer of Wrath', 'Throw Hammer of Wrath under 20% health', `The boss was that low for ${secs(x.len)}. ${x.has('Champion of the Light') === 5 ? 'It\'s instant for you.' : 'Start it right after a swing, because a cast restarts your swing.'}`, .8);
    lack(x.exo, 'Exorcism', 'Press Exorcism more often', 'It works on Undead and Demons only, so this counts if the boss is one.', .8);
    if (x.last != null && x.last > .3) lack(x.cons, 'Consecration', 'Use your spare mana on Consecration', `You finished with ${pct(x.last)} mana. Spend it while the boss stays put.`, .8);
    if (x.seal.up / x.seal.of < .95) { const d = sum(x.hits.filter(e => HURTS.test(e.k)).map(e => e.amt)) / Math.max(1, x.seal.up); tell(each((x.end - x.seal.up) * d), 'Keep a seal up', `You had none for ${secs(x.end - x.seal.up)}. Every swing without one loses its Holy damage.`); }
    if (x.wrath && x.t) {
      if (x.swaps.length < 2 && x.end > 40000) tell(null, 'Swap seals to use Unsealed Wrath', 'You have the talent but hardly ever changed seals. Swing three times under one seal, then cast another: the next swing sets off all three stored copies.');
      else {
        const wasted = sum(x.extra.map(v => v.n)), thin = x.swaps.filter(v => v.n < COPIES), slow = x.side.filter(v => v.n > 1);
        if (wasted > 2) tell(each(wasted * x.dealt), 'Swap seals after the third swing', `${plural(wasted, 'swing')} stored nothing, because three copies of ${x.main} were already waiting. Cast the other seal as soon as the third swing lands.`, x.extra.map(v => v.t));
        if (thin.length > 2 && thin.length > x.swaps.length * .3) tell(null, 'Don\'t swap seals too soon', `${thin.length} of ${x.swaps.length} swaps came before you had three copies. Each swap costs a global cooldown and mana, so get the most from it.`, thin.map(v => v.b));
        if (slow.length > 2 && x.main === 'Seal of Command') tell(null, `Go back to ${x.main} after one swing`, `${plural(slow.length, 'time')} you stayed on the other seal for two swings or more. One is enough to set off the copies.`, slow.map(v => v.a));
      }
    } else earlyTip(x, tell);
    if (x.s && x.s.lost / x.end > .08) { const hit = avg(x.hits.filter(e => e.k === 'Melee' && !e.miss).map(e => e.amt)) + sum(x.hits.filter(e => HURTS.test(e.k)).map(e => e.amt)) / Math.max(1, x.s.at.length); tell(each(x.s.lost / x.s.every * hit), 'Stay in reach', `About ${plural(Math.round(x.s.lost / x.s.every), 'swing')} went missing over ${secs(x.s.lost)}. Some of that may be the fight's mechanics. The longest was ${secs(Math.max(...x.s.out.map(o => o[1]), 0))}.`, x.s.out.sort((a, b) => b[1] - a[1]).slice(0, 5).map(o => o[0]).sort((a, b) => a - b)); }
    if (x.crusader > 12000) tell(null, 'Get off Seal of the Crusader sooner', `You had it on for ${secs(x.crusader)}. Judge it once for the debuff, then switch to a damage seal.`);
    if (x.favor && x.end > 45000 && !x.favor.n) tell(null, 'Use Divine Favor with Holy Shock', 'You have the talent and never pressed it. It makes the next Holy Shock a sure crit.');
    markTip(x, tell, 'Yours'); manaTip(x, tell); return done();
  }
  const retLog = x => x.wrath && x.swaps.length
    ? { title: 'Every seal', head: ['Time', 'Seal', 'Swings', 'Note'], rows: x.stints.map(v => { const n = x.s ? x.s.at.filter(t => t > v.a && t <= v.b).length : 0, m = v.k === x.main; return [clock(v.a), v.k, String(n), { t: m && n > COPIES ? `${plural(n - COPIES, 'swing')} stored nothing` : m && v.swap && n < COPIES ? 'Swapped before three copies' : !m && HURTS.test(v.k) && n > 1 ? 'One swing is enough here' : v.ran ? 'Ran out' : '', bad: m ? n > COPIES || v.swap && n < COPIES : v.ran }]; }), note: `Aim for three swings under ${x.main}, then one under the other seal.` }
    : { title: 'Every seal', head: ['Time', 'Seal', 'Lasted', 'Note'], rows: x.stints.map(v => [clock(v.a), v.k, secs(v.b - v.a), { t: v.ran ? 'Ran out' : '', bad: v.ran }]), note: '' };

  /* ======== Protection ======== */
  const TAKEN = { 0: 'miss', 7: 'dodge', 8: 'parry', 4: 'block', 5: 'block', 2: 'crit', 15: 'crush' }, SPAN = 5000;
  function prot(p) {
    const x = common(p); if (!x) return null; const { has, end, hits, n, use, bandsOf } = x, taken = (p.taken || []).filter(e => e.t <= end), melee = taken.filter(e => e.melee), kinds = {};
    for (const e of melee) { const k = e.blk > 0 && e.hit !== 2 ? 'block' : TAKEN[e.hit] || 'hit'; kinds[k] = (kinds[k] || 0) + 1; }
    const shieldUp = bandsOf('Holy Shield'), shield = has('Holy Shield') || n('Holy Shield').length ? use('Holy Shield') : null, burnt = shieldUp.filter(([a, b]) => b - a < 9500 && b < end - 200).map(([a, b]) => b - a);
    const fury = p.pull.length || Object.keys(p.buffs).length ? { up: x.atPull('Righteous Fury') ? end : C.length(bandsOf('Righteous Fury')), of: end } : null;
    const lay = k => C.length(C.clip(C.union(n(k).map(c => [c.t, c.t + (k === 'Consecration' ? 8000 : 6000)])), 0, end));
    const max = med(taken.map(e => e.max).filter(Boolean)), walls = ['Templar\'s Bulwark', 'Lay on Hands', 'Divine Shield', 'Divine Protection'].map(k => ({ k, at: n(k).map(c => c.t) }));
    // The worst five seconds, and whether anything was up to soften them.
    const danger = []; if (max) {
      const pain = taken.filter(e => e.amt > 0).map((e, i, a) => { let s = 0, j = i; const by = {}; for (; j < a.length && a[j].t < e.t + SPAN; j++) { s += a[j].amt - a[j].abs; by[a[j].key] = (by[a[j].key] || 0) + a[j].amt; } return { t: e.t, took: s / max, by: Object.entries(by).sort((u, v) => v[1] - u[1])[0][0], hp: Math.min(...a.slice(i, j).map(v => v.hp ?? 1)), n: j - i }; }).sort((a, b) => b.took - a.took);
      for (const d of pain) if (danger.length < 8 && (d.took > .5 || d.hp < .35) && !danger.some(o => Math.abs(o.t - d.t) < SPAN)) danger.push({ ...d, shield: shieldUp.some(([a, b]) => d.t >= a - 100 && d.t <= b), wall: walls.find(w => w.at.some(t => t > d.t - 8000 && t < d.t + SPAN))?.k || null, ready: has('Templar\'s Bulwark') > 0 && !walls[0].at.some(t => t <= d.t && t > d.t - cooldown('Templar\'s Bulwark', p)) });
    }
    const soaked = p.heals ? sum(p.heals.filter(e => e.shield && base(e.key) === 'Seal of Fury').map(e => e.amt)) : null, total = sum(taken.map(e => e.amt));
    // Threat: Righteous Fury adds 80% to everything and 90% more on Holy damage. Holy Shield and Iron Creed add their own share.
    const on = !fury || fury.up > end * .5, threat = sum(hits.map(e => e.amt * (on ? 1.8 : 1) * (e.k === 'Melee' ? 1 : on ? 1.9 : 1) * (e.k === 'Holy Shield' ? 1.2 : e.k === 'Holy Strike' ? 1 + .1 * has('Iron Creed') : 1)));
    const avoided = (kinds.miss || 0) + (kinds.dodge || 0) + (kinds.parry || 0), of = melee.length;
    return { ...x, s: swings(x), fury, sf: { up: x.sealed(/^Seal of Fury$/), of: end }, shield, shieldTime: shield ? { up: C.length(shieldUp), of: end } : null, burnt, cons: use('Consecration'), consTime: { up: lay('Consecration'), of: end }, strike: use('Holy Strike'), creed: has('Iron Creed') ? { up: lay('Holy Strike'), of: end } : null,
      swift: has('Swift Judgement') || n('Swift Judgement').length ? use('Swift Judgement') : null, kinds, avoid: of ? { up: avoided, of } : null, block: of ? { up: kinds.block || 0, of } : null, crit: of ? { up: kinds.crit || 0, of } : null, danger: danger.sort((a, b) => a.t - b.t), walls, max, known: !!p.taken,
      took: p.taken ? { up: total, of: end / 1000 } : null, soaked, soak: soaked != null && total ? { up: soaked, of: total } : null, tps: { up: threat, of: end / 1000 } };
  }
  const protRows = pack([
    row('up', 'tps', 'Threat a second', 'An estimate from your damage, Righteous Fury and your talents. Threat from healing is left out.', { off: (m, r) => m < r.lo * .95, title: 'Make more threat', say: (m, r) => `They make about ${f0(r.med)} a second. You make ${f0(m)}.` }, f0),
    row('up', 'took', 'Damage taken a second', 'Before what your shields absorbed. Who was tanking matters most here.', null, f0),
    row('up', 'fury', 'Righteous Fury up', 'Nearly all your threat depends on it, and with the talent you take 12% less damage.'),
    row('up', 'sf', 'Seal of Fury up', 'With a shield, you absorb as much as it deals.', more('Keep Seal of Fury up', time)),
    row('use', 'shield', 'Holy Shields', 'Used, out of the most that would fit. 30% more block chance, for 10 seconds or 4 blocks.', more('Press Holy Shield more often', fits)),
    row('up', 'shieldTime', 'Holy Shield running', 'It ends early once 4 blocks have used it up.', more('Keep Holy Shield running', time)),
    row('use', 'strike', 'Holy Strikes', 'Used, out of the most that would fit. 6 second cooldown with Shieldsworn, otherwise 10.', more('Press Holy Strike more often', fits)),
    row('up', 'creed', 'Iron Creed up', 'Each Holy Strike lowers your damage taken by up to 6% for 6 seconds.', more('Keep Iron Creed up', time)),
    row('up', 'consTime', 'Consecration on the ground', 'Your best threat on several enemies. Mana sets the limit.', more('Keep Consecration down', time)),
    JUDGE,
    row('use', 'swift', 'Swift Judgements', 'A second Judgement every minute, free and off the global cooldown.', more('Press Swift Judgement more often', fits)),
    row('up', 'avoid', 'Boss swings avoided', 'Missed, dodged or parried. Mostly gear and Defense.'),
    row('up', 'block', 'Boss swings blocked', 'Redoubt and Holy Shield raise this.'),
    row('up', 'crit', 'Boss swings that crit you', 'More Defense brings this down.'),
    row('up', 'soak', 'Soaked by Seal of Fury', 'Out of all the damage aimed at you.'),
    KEEP, LOW
  ]);
  function protTips(p, sh, x) {
    if (!x) return []; const { tell, each, done } = teller(x), first = [];
    if (x.fury && x.fury.up / x.fury.of < .9) first.push(['Turn on Righteous Fury', `It was up ${pct(x.fury.up / x.fury.of)} of the time. It almost doubles your threat and then adds 90% more on Holy damage.${x.has('Improved Righteous Fury') ? ` With your talent it also cuts damage taken by ${4 * x.has('Improved Righteous Fury')}%.` : ''} It lasts 30 minutes, so cast it before the pull.`]);
    const bare = x.danger.filter(d => d.took > .5 && !d.shield && x.shield), late = x.danger.filter(d => d.took > .6 && d.ready && !d.wall);
    if (late.length) first.push(['Save yourself with Templar\'s Bulwark', `It was ready on ${plural(late.length, 'occasion')} when you lost over 60% of your health in 5 seconds. It absorbs your whole health bar for 8 seconds and isn't on the global cooldown.`, late.map(d => d.t)]);
    if (bare.length) first.push(['Have Holy Shield up for the big hits', `${bare.length} of your worst moments came with it down. Press it just before you expect to be hit hard.`, bare.map(d => d.t)]);
    const lack = (u, k, title, text, slack) => { const m = missed(u, slack); if (m > 0) tell(x.pay(k) ? each(m * x.pay(k)) : null, title, `You ${used(u.n)} and about ${u.room} would fit. ${text}`); };
    lack(x.shield, 'Holy Shield', 'Press Holy Shield whenever it\'s ready', `It blocks more hits and strikes back at each one.${x.burnt.length > 2 ? ` Its 4 blocks were used up after ${secs(avg(x.burnt))} on average, so you were often without it.` : ''}`, .85);
    lack(x.strike, 'Holy Strike', 'Press Holy Strike whenever it\'s ready', x.has('Iron Creed') ? `It costs next to no mana and lowers your damage taken by ${2 * x.has('Iron Creed')}% for 6 seconds.` : 'It costs next to no mana.');
    lack(x.judge, 'Judgement', 'Press Judgement the moment it\'s ready', 'It isn\'t on the global cooldown. Remember that under Seal of Fury it taunts, so hold it if another tank should have the boss.', .85);
    lack(x.swift, 'Judgement', 'Press Swift Judgement every minute', 'It\'s free and has its own cooldown.');
    if (x.last != null && x.last > .3) lack(x.cons, 'Consecration', 'Use your spare mana on Consecration', `You finished with ${pct(x.last)} mana.`, .8);
    if (x.sf.up / x.sf.of < .85) tell(null, 'Keep Seal of Fury up', `It was up ${pct(x.sf.up / x.sf.of)} of the time. With a shield, every swing under it also absorbs damage for you.`);
    earlyTip(x, tell); if (x.avoid && x.kinds.crit > 2) tell(null, 'Get more Defense', `The boss crit you ${x.kinds.crit} times in ${x.avoid.of} swings. Enough Defense stops that.`);
    markTip(x, tell, 'Yours'); manaTip(x, tell); return [...first.map(([title, text, at]) => ({ dps: null, title, text, ...(at ? { at } : {}) })), ...done()];
  }
  const protLog = x => ({ title: 'Your most dangerous moments', head: ['Time', 'Lost in 5 seconds', 'Lowest health', 'Mostly from', 'What helped'], note: !x.known ? 'This log was read without damage taken.' : x.danger.length ? 'Whenever you lost half your health within 5 seconds or fell below 35%. Damage that was absorbed isn\'t counted.' : 'You never lost half your health within 5 seconds or fell below 35%.',
    rows: x.danger.map(d => [clock(d.t), { t: pct(d.took), bad: d.took > .6 }, d.hp < 1 ? pct(d.hp) : '–', d.by, { t: [d.shield ? 'Holy Shield' : '', d.wall || ''].filter(Boolean).join(' and ') || (d.ready && d.took > .6 ? 'Nothing. Templar\'s Bulwark was ready' : 'Nothing'), bad: !d.shield && !d.wall }]) });

  /* ======== Holy ======== */
  const HEALING = {
    'Flash of Light': { tip: 'Small, quick and cheap. Your Oath of Light adds up to 350 to each one, which about doubles it.', secs: 1.5 },
    'Holy Light': { tip: 'Your big heal. 2.5 sec cast, a second less for 15 sec after a Holy Shock or Flash of Light crit. Oath adds up to 600.', secs: 2.5 },
    'Holy Shock': { tip: 'Instant. 10 sec cooldown, but none when it uses up a Light\'s Vigil. Oath adds up to 600.', secs: 1.5 },
    'Light\'s Vigil': { tip: 'Costs over 1,000 mana. Your next Holy Shock on that ally heals their whole party for about 700 each.', secs: 1.5 },
    'Lay on Hands': { tip: 'Heals for your whole health bar and drains your mana. 20 min cooldown.', secs: 1.5 }
  };
  function holy(p) {
    const x = common(p); if (!x) return null; const { has, end, own, n, use, bandsOf } = x, all = (p.heals || []).filter(e => !e.pet && e.t <= end).map(e => ({ ...e, k: base(e.key), raw: e.amt + e.over })), casts = k => n(k);
    const spells = {}; for (const e of all) { const s = spells[e.k] ||= { n: 0, eff: 0, raw: 0, crit: 0 }; s.n++; s.eff += e.amt; s.raw += e.raw; if (e.crit) s.crit++; }
    const eff = sum(all.map(e => e.amt)), raw = sum(all.map(e => e.raw)), spent = sum(own.filter(c => c.cost > 0).map(c => c.cost));

    // Light's Vigil pays only if a Holy Shock on the same ally follows. That Holy Shock starts no cooldown.
    const vig = casts('Light\'s Vigil'), shocks = casts('Holy Shock'), free = new Set(), lostVigil = [];
    vig.forEach((c, i) => { const until = Math.min(c.t + 30000, vig[i + 1]?.t ?? Infinity), h = shocks.find(s => s.t > c.t && s.t <= until && (c.tid == null || s.tid === c.tid) && !free.has(s)); if (h) free.add(h); else if (c.t < end - LATE) lostVigil.push(c.t); });
    const shock = { n: shocks.length - free.size, room: x.room(10000) };

    const inf = bandsOf('Infusion of Light'), big = casts('Holy Light'), quick = big.filter(c => inf.some(([a, b]) => c.begin >= a - 100 && c.begin <= b)), infusion = big.length >= 3 && (inf.length || has('Infusion of Light')) ? { up: quick.length, of: big.length } : null;
    const favor = has('Divine Favor') || n('Divine Favor').length ? use('Divine Favor') : null, onFlash = n('Divine Favor').filter(c => own.find(o => o.t > c.t && /^(Flash of Light|Holy Light|Holy Shock)$/.test(o.k))?.k === 'Flash of Light').map(c => c.t);

    // Who carries your Oath: from the auras at the pull, or a cast during the fight, or the one ally whose Flash of Light is far bigger.
    const got = {}; for (const e of all) if (HEALS.test(e.k)) { const g = got[e.tid] ||= { id: e.tid, name: e.target, n: 0, raw: 0, eff: 0, flash: [] }; g.n += e.k === 'Light\'s Vigil' ? 0 : 1; g.raw += e.raw; g.eff += e.amt; if (e.k === 'Flash of Light' && !e.crit) g.flash.push(e.raw); }
    const people = Object.values(got).sort((a, b) => b.eff - a.eff), cast = n('Oath of Light').pop(), given = p.given.find(g => base(g.key) === 'Oath of Light'), fl = people.filter(g => g.flash.length >= 3).map(g => ({ g, v: med(g.flash) })).sort((a, b) => b.v - a.v), guess = fl.length > 1 && fl[0].v > fl[1].v * 1.25 ? fl[0].g : null;
    const oath = cast?.tid ? { id: cast.tid, name: cast.target } : given ? { id: given.to, name: given.name } : guess ? { id: guess.id, name: guess.name, guess: true } : null, directed = sum(people.map(g => g.n)), most = [...people].sort((a, b) => b.n - a.n)[0] || null, sure = !!(p.given.length || cast);

    // Pauses while people were getting hurt.
    const list = p.hurt ? R.timeline(p).on.filter(c => c.begin <= end) : [], rate = p.hurt ? sum(p.hurt) / Math.max(1, p.dur / 1000) : 0, idle = []; let at = 0;
    if (p.hurt) for (const c of [...list, { begin: end, end }]) { const len = Math.min(c.begin, end) - at; if (len >= 1500 && at < end - 3000) { const s = sum(p.hurt.slice(Math.max(0, Math.floor(at / 1000) - 1), Math.ceil((at + len) / 1000))); if (s >= rate * .5 * (len / 1000 + 1)) idle.push({ t: at, len, took: s }); } at = Math.max(at, c.end); }
    const doing = t => { const c = own.filter(c => c.begin <= t).pop(); return !c || t - Math.max(c.t, c.begin) > 2000 ? 'Nothing' : `${c.k}${c.target ? ' on ' + c.target : ''}`; };
    const fallen = (p.fallen || []).filter(f => f.t <= end).map(f => ({ ...f, doing: doing(f.t) })), stopped = (p.stopped || []).filter(c => /^(Flash of Light|Holy Light)/.test(c.key) && c.begin <= end).length;
    return { ...x, spells, eff, raw, over: raw ? { up: raw - eff, of: raw } : null, per: spent ? { up: eff, of: spent } : null, shock, vigil: vig.length ? { n: free.size, room: vig.length } : null, lostVigil, infusion, slow: big.filter(c => !quick.includes(c)).map(c => c.begin), favor, onFlash, oath, sure, people, most, onOath: oath && directed ? { up: got[oath.id]?.n || 0, of: directed } : null,
      idle, wait: p.hurt ? { up: sum(idle.map(i => i.len)), of: end } : null, fallen, lay: n('Lay on Hands').length, stops: { up: stopped, of: end / 60000 }, left: x.last != null ? { up: x.last, of: 1 } : null, healed: all.length > 0 };
  }
  const holyRows = pack([
    row('up', 'over', 'Overhealing', 'Healing nobody needed. Some is normal, because boss damage is hard to time. Stopping a cast costs nothing.', less('Overheal less')),
    row('up', 'per', 'Healing for each point of mana', 'Only healing that was needed, with every spell you cast counted.', { off: (m, r) => m < r.lo * .95, title: 'Get more healing from your mana', say: (m, r) => `They get ${f1(r.med)} for each point. You get ${f1(m)}.` }, f1),
    row('use', 'shock', 'Holy Shocks', 'Used, out of the most that would fit. The free ones after a Light\'s Vigil aren\'t counted here.', more('Press Holy Shock more often', fits)),
    row('use', 'vigil', 'Light\'s Vigils that paid off', 'A vigil does nothing until you Holy Shock the same ally within 30 seconds.'),
    row('up', 'infusion', 'Holy Lights sped up by Infusion of Light', 'A Holy Shock or Flash of Light crit makes Holy Light a second faster for 15 seconds.', more('Cast Holy Light after a crit', ' of them')),
    row('use', 'favor', 'Divine Favors', 'Used, out of the most that would fit. A sure crit, best spent on Holy Light or Holy Shock.', more('Press Divine Favor more often', fits)),
    row('up', 'onOath', 'Heals on your Oath of Light target', 'Out of all the heals you aimed. Flash of Light and Holy Light do far more on them for the same mana.'),
    row('up', 'wait', 'Not casting while the raid was hurt', 'Pauses of 1.5 seconds or more, while the raid was taking at least half its usual damage.', less('Keep casting while the raid is hurt', time)),
    row('up', 'stops', 'Heals you stopped, a minute', 'Not a mistake. Stopping a heal nobody needs saves its mana.', null, f1),
    row('up', 'left', 'Mana left at the end', 'A lot left over means you could have used bigger heals.'),
    KEEP, LOW
  ]);
  function holyTips(p, sh, x) {
    if (!x) return []; const out = [], tell = (dps, title, text, at) => out.push({ dps: null, title, text, ...(at?.length ? { at } : {}) });
    if (!x.healed) tell(0, 'No healing in this log', p.heals ? 'The log shows no heals from you in this fight.' : 'This comparison was saved without healing. Load the two logs again to see it.');
    if (x.fallen.length && !x.lay && x.end > 30000) tell(0, 'Remember Lay on Hands', `${plural(x.fallen.length, 'player')} died and you never used it. It heals someone for your whole health bar, instantly.`, x.fallen.map(f => f.t));
    if (x.idle.length && x.wait.up / x.wait.of > .06) tell(0, 'Keep casting while the raid is hurt', `You cast nothing for ${secs(x.wait.up)} in all while damage was coming in. Start a heal early and stop it if it isn't needed.`, [...x.idle].sort((a, b) => b.len - a.len).slice(0, 5).map(i => i.t).sort((a, b) => a - b));
    if (x.shock.n / x.shock.room < .5 && (x.has('Holy Shock') || x.shock.n)) tell(0, 'Press Holy Shock more often', `You ${used(x.shock.n)} on cooldown and about ${x.shock.room} would fit. It's instant, and a crit speeds up your next Holy Lights.`);
    if (x.lostVigil.length) tell(0, 'Follow Light\'s Vigil with Holy Shock', `${plural(x.lostVigil.length, 'vigil')} ran out unused. Each one costs over 1,000 mana and does nothing until you Holy Shock that ally.`, x.lostVigil);
    if (x.slow.length > 2 && x.infusion && x.infusion.up / x.infusion.of < .6) tell(0, 'Cast Holy Light after a crit', `${x.slow.length} of ${x.infusion.of} Holy Lights took the full cast time. Use Holy Shock first when it's ready: if it crits, Holy Light is a second faster for 15 seconds.`, x.slow);
    const top = x.most; if (x.has('Oath of Light') && x.sure && !x.oath) tell(0, 'Swear your Oath of Light', 'Nobody carried it. It adds up to 350 to every Flash of Light and 600 to Holy Light and Holy Shock on one ally, for an hour. It\'s free.');
    else if (x.oath && top && top.id !== x.oath.id && x.onOath && top.n > x.onOath.up * 1.4) tell(0, `Swear your Oath to ${top.name}`, `They got ${pct(top.n / x.onOath.of)} of your heals. ${x.oath.name}, who ${x.oath.guess ? 'seems to have had' : 'had'} your Oath, got ${pct(x.onOath.up / x.onOath.of)}.`);
    for (const [k, s] of Object.entries(x.spells)) if (/^(Flash of Light|Holy Light)$/.test(k) && s.n >= 5 && 1 - s.eff / s.raw > .5) tell(0, `Stop more ${k} casts before they land`, `${pct(1 - s.eff / s.raw)} of its healing was wasted.${k === 'Holy Light' ? ' When someone is only a little hurt, Flash of Light costs a fifth as much.' : ''}`);
    if (x.favor && x.end > 45000 && x.favor.n < Math.max(1, Math.floor(x.favor.room * .75))) tell(0, 'Press Divine Favor more often', `You ${used(x.favor.n)} and ${x.favor.room} would fit. Its sure crit also returns most of the heal's mana with Illumination.`);
    if (x.onFlash.length) tell(0, 'Save Divine Favor for a big heal', `${plural(x.onFlash.length, 'Divine Favor')} went into a Flash of Light. Use Holy Light or Holy Shock next.`, x.onFlash);
    if (x.left && x.left.up > .35 && x.end > 60000 && x.fallen.length) tell(0, 'Use more of your mana', `You finished with ${pct(x.left.up)}, and people died. That was enough for more Holy Lights or a Light's Vigil.`);
    if (x.raid < 1 && x.end > 40000) tell(0, 'Judge Light or Wisdom on the boss', 'Nobody kept a judgement up for long. It gives everyone hitting the boss health or mana, lasts 40 seconds and is off the global cooldown.');
    manaTip(x, tell); return out;
  }
  const holyLogs = x => [
    { title: 'Who you healed', head: ['Player', 'Share of your healing', 'Overhealing'], note: x.oath ? `${x.oath.name} ${x.oath.guess ? 'seems to have carried' : 'carried'} your Oath of Light.` : '', rows: x.people.slice(0, 10).map(g => [g.name + (g.id === x.oath?.id ? ' (Oath of Light)' : ''), pct(g.eff / Math.max(1, sum(x.people.map(q => q.eff)))), pct(1 - g.eff / Math.max(1, g.raw))]) },
    ...(x.fallen.length ? [{ title: 'When someone died', head: ['Time', 'Who', 'Damage in their last 5 seconds', 'What you were doing'], note: 'Many deaths can\'t be healed. Look for the ones that built up slowly.', rows: x.fallen.slice(0, 15).map(f => [clock(f.t), f.name, f.took ? `${f0(f.took)}${f.max ? `, ${pct(f.took / f.max)} of their health` : ''} in ${plural(f.hits, 'hit')}` : '–', { t: f.doing, bad: f.doing === 'Nothing' }]) }] : [])
  ];
  function holySheet(p) {
    if (!p.heals) return null; const out = {}, eff = {};
    for (const [k, s] of Object.entries(HEALING)) {
      const c = p.casts.filter(v => !v.pet && base(v.key) === k), h = p.heals.filter(e => !e.pet && base(e.key) === k), good = sum(h.map(e => e.amt)), over = sum(h.map(e => e.over)), pay = priceOf(p, k), busy = c.length ? avg(c.map(v => Math.max(1500, v.t - v.begin))) / 1000 : null;
      out[k] = { casts: c.length, hit: med(h.filter(e => !e.crit).map(e => e.amt + e.over)), crit: h.length ? h.filter(e => e.crit).length / h.length : null, over: good + over ? over / (good + over) : null, each: c.length ? good / c.length : null, mana: pay, perMana: c.length && pay ? good / c.length / pay : null, perSec: busy ? good / c.length / busy : null };
    }
    return { rows: out, talents: talents(p.tree) };
  }

  const SPECS = {
    Retribution: { ...shared, ...sheets, ...retRows, id: 'Paladin Retribution', role: 'dps', tab: 'Seals and strikes', play: ret, advice: retTips, log: retLog,
      intro: 'Retribution has only a few buttons, so what matters is that none of them ever sits ready, that you\'re always swinging, and that a seal is always up. Pauses with nothing ready are part of the rotation. This covers the whole fight.' },
    Protection: { ...shared, ...sheets, ...protRows, id: 'Paladin Protection', role: 'tank', tab: 'Tanking', play: prot, advice: protTips, log: protLog,
      intro: 'A tank has two jobs: hold the boss and stay alive. Threat comes from Holy damage under Righteous Fury. Staying alive comes from Holy Shield, Seal of Fury, Holy Strike and having something ready for the worst moments. This covers the whole fight.' },
    Holy: { ...shared, ...holyRows, id: 'Paladin Holy', role: 'heal', heal: true, tab: 'Healing', cost: 'Mana', SPELLS: HEALING, play: holy, advice: holyTips, log: x => holyLogs(x)[0], logs: holyLogs, sheet: holySheet,
      intro: 'A healer can\'t be judged by the healing number alone, because it depends on who got hurt and who else was healing. This looks at what was yours to control: wasted healing, mana, cooldowns, and whether you were casting when people were hurt. It covers the whole fight.',
      footnote: 'A normal heal is before overhealing and without crits. The rest counts only healing that was needed. Mana is what the log says each cast cost, with your talents taken off and Illumination\'s refunds left out.' }
  };
  return { SPECS, specOf, of: p => SPECS[specOf(p)] };
})();
if (typeof module !== 'undefined') module.exports = Paladin;
