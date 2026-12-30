/* hunter-styles.js: Hunters who don't weave. A Hunter who stays at range or in melee is judged by different things, and never told to weave. No page code.
   Rules come from the WoWSims Forever project's turret and melee rotations (ui/specs/hunter/dps/apls), read 30 December 2026. */
const HunterStyles = (() => {
  const H = typeof Hunter !== 'undefined' ? Hunter : require('./hunter.js'), C = typeof Core !== 'undefined' ? Core : require('./core.js'), { row, more, less, pack, missed, teller, beat, plural, used, secs } = typeof Rows !== 'undefined' ? Rows : require('./rows.js');
  const sum = a => a.reduce((x, y) => x + y, 0), avg = a => a.length ? sum(a) / a.length : 0, base = C.base, { pct, f0, f1, clock } = C, fits = ' of the uses that fit', time = ' of the fight';
  const IN = /^(Raptor Strike|Mongoose Bite|Wing Clip|Strider Kick|Counterattack)$/, SHOT = /^(Aimed Shot|Multi-Shot)$/, TRAP = /^(Immolation|Explosive) Trap$/, HAWK = 18000;

  /* How this Hunter played: 'Weave' (in and out), 'Ranged' or 'Melee'. What they did decides. Someone built for weaving who hardly did it is still
     judged as a weaver, because that's the mistake. */
  const known = new WeakMap();
  function styleOf(p) {
    if (!p.casts || !p.dmg) return 'Weave'; if (known.has(p)) return known.get(p);
    const min = Math.max(.25, Math.min(p.dur, p.deaths?.[0] ?? Infinity) / 60000), autos = p.casts.filter(c => c.key === 'Auto Shot' && !c.pet).length, swings = p.dmg.filter(e => !e.pet && (e.key === 'Melee' || base(e.key) === 'Raptor Strike')).length;
    let trips = 0, last = -1e9; for (const c of p.casts) if (!c.pet && IN.test(base(c.key))) { if (c.t - last > 3000) trips++; last = c.t; }
    const t = H.talents(p.tree), built = p.hands === 'two' && (t?.has('Predator\'s Edge') || 0) >= 3;
    const s = autos / min < 8 && swings / min > 10 ? 'Melee' : trips >= 3 && trips / min >= 1 ? 'Weave' : built || autos < 5 ? 'Weave' : 'Ranged';
    known.set(p, s); return s;
  }

  function common(p) {
    const t = H.talents(p.tree), has = n => t?.has(n) || 0, end = Math.min(C.over(p), p.deaths[0] ?? Infinity), cd = k => H.cooldown(k, p);
    const all = p.casts.filter(c => !c.pet && c.t <= end).map(c => ({ ...c, k: base(c.key) })), own = all.filter(c => !c.auto); if (own.length < 5 || end < 15000) return null;
    const hits = p.dmg.filter(e => !e.pet && e.t <= end).map(e => ({ ...e, k: base(e.key) })), pets = p.dmg.filter(e => e.pet && e.t <= end), n = k => own.filter(c => c.k === k), use = (k, ms) => ({ n: n(k).length, room: Math.floor(end / ms) + 1 });
    const pay = f => { const l = own.filter(c => f.test(c.k)).length; return l ? sum(hits.filter(e => f.test(e.k)).map(e => e.amt)) / l : 0; };
    const over = (o, k, who) => { const l = Object.entries(o).filter(([x]) => base(x) === k); return l.length ? { up: C.length(C.clip(C.union(l.flatMap(([, d]) => d[who])), 0, end)), of: end } : null; };
    const hawks = n('Summon Hawk').map(c => c.t), mana = own.filter(c => c.mana != null), aspects = Object.keys(p.buffs).filter(k => /^Aspect of the (Hawk|Beast)/.test(k)), first = hits.find(e => e.k !== 'Melee')?.t ?? 0;
    // A pet that keeps attacking lands something every couple of seconds. Hawks count as pets in a log, so with hawks out this can't be told.
    const wolf = has('Lone Wolf') > 0, pet = !wolf && !hawks.length && pets.length > 10 ? beat(pets.map(e => e.t), end, { late: 3, floor: 300, slack: 3000 }) : null;
    return { p, t, has, end, own, hits, n, use, pay, cd, wolf, pets: pets.length, pet, petUp: pet?.up || null,
      sting: { ...(over(p.debuffs, 'Serpent Sting', 'own') || { up: 0, of: end }) }, mark: { ...(over(p.debuffs, 'Hunter\'s Mark', 'all') || { up: 0, of: end }) },
      hawks: has('Summon Hawk') || hawks.length ? { up: Math.min(2 * end, sum(hawks.map((v, i) => Math.min(HAWK, end - v, (hawks[i + 2] ?? Infinity) - v)))), of: end } : null, birds: hawks.length,
      rapid: use('Rapid Fire', 300000 - 60000 * has('Rapid Killing')), wrath: has('Bestial Wrath') || n('Bestial Wrath').length ? use('Bestial Wrath', 120000) : null,
      aspect: aspects.length ? { up: aspects.some(k => p.pull.includes(k)) && !aspects.some(k => p.buffs[k].bands.length) ? end : C.length(C.clip(C.union(aspects.flatMap(k => p.buffs[k].bands)), 0, end)), of: end } : null,
      low: mana.length ? { up: mana.filter(c => c.mana < .1).length, of: mana.length } : null, last: mana.length ? mana[mana.length - 1].mana : null, first };
  }

  /* ---- advice both share ---- */
  function shared(p, s, x, tell, each) {
    if (x.sting.up / x.sting.of < .85 && x.end > 30000) { const tick = x.hits.filter(e => e.k === 'Serpent Sting' && e.tick); tell(tick.length > 3 ? each((x.end * .97 - x.sting.up) / 3000 * avg(tick.map(e => e.amt))) : null, 'Keep Serpent Sting on the boss', `Yours was up ${pct(x.sting.up / x.sting.of)} of the time. Put it back on when it runs out, before your other shots.`); }
    if (x.has('Summon Hawk') && x.hawks && x.hawks.up / x.hawks.of < 1.6) tell(null, 'Keep two hawks out', `You had ${f1(x.hawks.up / x.hawks.of)} out on average. A hawk stays for 18 seconds and shares its cooldown with Arcane Shot, so press Summon Hawk twice, then Arcane Shot once, over and over.`);
    if (x.wrath && x.end > 30000 && x.wrath.n < Math.max(1, Math.floor(x.wrath.room * .75))) tell(null, 'Press Bestial Wrath more often', `You ${used(x.wrath.n)} and ${x.wrath.room} would fit. It isn't on the global cooldown.`);
    if (!x.rapid.n && x.end > 30000) tell(null, 'Use Rapid Fire', 'You never pressed it in this fight. It isn\'t on the global cooldown and comes back in 5 minutes or less.');
    if (x.pet && x.pet.lost / x.end > .1) tell(null, 'Keep your pet attacking', `It did nothing for ${secs(x.pet.lost)}. Send it in at the pull and again after every target change.`, x.pet.out.map(o => o[0]));
    if (x.wolf && x.pets > 10 && !x.birds) tell(null, 'Send your pet away', 'You have Lone Wolf, which makes you stronger while you have no pet out, and this log shows a pet attacking.');
    if (x.low && x.low.up / x.low.of > .08) tell(null, 'Don\'t run out of mana', `${pct(x.low.up / x.low.of)} of your casts came with under 10% mana. Use mana potions and runes early. When your mana falls behind the boss's health, Aimed Shot Rank 1 costs a quarter as much.`);
    for (const t of H.advice(p, s, null)) tell(t.dps, t.title, t.text, t.at);
  }
  const STING = row('up', 'sting', 'Serpent Sting on the boss', 'Yours. It lasts 15 seconds, so it needs a new one four times a minute.', more('Keep Serpent Sting up', time)), HAWKS = row('up', 'hawks', 'Hawks out at once', 'On average, up to 2. Each stays for 18 seconds.', { off: (m, r) => m < r.lo - .1, title: 'Keep two hawks out', say: (m, r) => `They have ${f1(r.med)} out on average. You have ${f1(m)}.` }, f1);
  const REST = [row('use', 'rapid', 'Rapid Fires', 'Used, out of the most that would fit.', more('Use Rapid Fire more often', fits)), row('use', 'wrath', 'Bestial Wraths', 'Used, out of the most that would fit.', more('Press Bestial Wrath more often', fits)),
    row('up', 'petUp', 'Pet attacking', 'Worked out from the space between its hits.', more('Keep your pet attacking', time)), row('up', 'mark', 'Hunter\'s Mark on the boss', 'Anyone\'s. It adds ranged attack power for every Hunter.'), row('up', 'low', 'Casts while nearly out of mana', 'Under 10% mana.', less('Don\'t run out of mana', ' of casts'))];

  const aspect = why => row('up', 'aspect', 'Aspect up', why);

  /* ======== at range ======== */
  function ranged(p) {
    const x = common(p); if (!x) return null; const { has, end, own, n, use, cd } = x, autos = p.casts.filter(c => c.key === 'Auto Shot' && !c.pet && c.t <= end).map(c => c.t), auto = beat(autos.length >= 5 ? autos : x.hits.filter(e => e.k === 'Auto Shot').map(e => e.t), end, { late: 1.35, slack: 400 });
    const big = own.filter(c => SHOT.test(c.k)), birds = x.birds > 0, quick = own.filter(c => c.k === 'Arcane Shot' || c.k === 'Summon Hawk').length;
    // Several enemies: Multi-Shot instead of Aimed Shot. Read from who your own hits landed on around the cast.
    const T = (p.targets || []).filter(e => e.t <= end), foes = t => new Set(T.filter(e => Math.abs(e.t - t) < 4000).map(e => e.id + '.' + e.n)).size, wrong = big.filter(c => c.k === 'Aimed Shot' && foes(c.t) >= 2).map(c => c.begin);
    return { ...x, auto, autoUp: auto?.up || null, big: { n: big.length, room: Math.floor(end / 6000) + 1 }, multi: big.length ? { up: big.filter(c => c.k === 'Multi-Shot').length, of: big.length } : null, quick: { n: quick, room: Math.floor(end / cd('Arcane Shot')) + 1 }, birds: x.birds, wrong, aimed: n('Aimed Shot').length, sniper: has('Sniper Shot') || n('Sniper Shot').length ? use('Sniper Shot', 15000) : null, hawking: birds };
  }
  const rangedRows = pack([
    row('use', 'big', 'Aimed or Multi-Shots', 'Used, out of the most that would fit. They share a 6 second cooldown.', more('Press Aimed or Multi-Shot more often', fits)),
    row('use', 'quick', 'Arcane Shots and Summon Hawks', 'Used, out of the most that would fit. They share a cooldown too.', more('Press Arcane Shot more often', fits)),
    HAWKS, STING,
    row('up', 'autoUp', 'Auto Shot firing on time', 'Moving stops it, and so does a long cast at the wrong moment.', more('Keep Auto Shot firing', time)),
    row('use', 'sniper', 'Sniper Shots', 'A filler for when nothing else is ready. Its 4 second cast holds up better shots, so nobody fits in all of these.'),
    row('up', 'multi', 'Multi-Shot instead of Aimed Shot', 'Its share of the two. Aimed Shot on one target, Multi-Shot on two or more.'), ...REST, aspect('Aspect of the Hawk.')
  ]);
  function rangedTips(p, s, x) {
    if (!x) return H.advice(p, s, null); const { tell, each, done } = teller(x.end);
    const big = missed(x.big, .85); if (big) tell(each(big * x.pay(SHOT)), 'Press Aimed Shot or Multi-Shot more often', `You ${used(x.big.n)} and about ${x.big.room} would fit. Aimed Shot on one target, Multi-Shot on two or more or while you have to move.`);
    const quick = missed(x.quick, .85); if (quick) tell(x.hawking ? null : each(quick * x.pay(/^Arcane Shot$/)), x.hawking ? 'Press Summon Hawk or Arcane Shot more often' : 'Press Arcane Shot more often', `You ${used(x.quick.n)} and about ${x.quick.room} would fit. It's instant, so it also works while you move.`);
    if (x.auto && x.auto.lost / x.end > .08) { const h = x.hits.filter(e => e.k === 'Auto Shot' && !e.miss); tell(each(x.auto.lost / x.auto.every * avg(h.map(e => e.amt))), 'Keep Auto Shot firing', `About ${plural(Math.round(x.auto.lost / x.auto.every), 'Auto Shot')} went missing over ${secs(x.auto.lost)}. It needs you to stand still for a moment, so move right after one fires.`, [...x.auto.out].sort((a, b) => b[1] - a[1]).slice(0, 5).map(o => o[0]).sort((a, b) => a - b)); }
    if (x.wrong.length > 2) tell(null, 'Use Multi-Shot on two or more enemies', `${x.wrong.length} Aimed Shots went out while you were hitting several enemies.`, x.wrong);
    shared(p, s, x, tell, each); return done();
  }
  const rangedLog = x => ({ title: 'When Auto Shot stopped', head: ['Time', 'Late by'], note: x.auto ? `You usually fire one every ${secs(x.auto.every)}.${x.auto.out.length ? '' : ' It never stopped for long.'}` : '', rows: x.auto ? [...x.auto.out].sort((a, b) => b[1] - a[1]).slice(0, 12).sort((a, b) => a[0] - b[0]).map(([t, len]) => [clock(t), { t: secs(len), bad: len > 3000 }]) : [] });

  /* ======== in melee ======== */
  function melee(p) {
    const x = common(p); if (!x) return null; const { has, end, own, n, use, cd } = x, s = beat(x.hits.filter(e => e.k === 'Melee' || e.k === 'Raptor Strike').map(e => e.t), end, C.swingLimit(p).dual ? { floor: 200, limit: C.swingLimit(p).ms } : {}), traps = own.filter(c => TRAP.test(c.k)).length;
    return { ...x, s, reach: s?.up || null, raptor: use('Raptor Strike', 6000), kick: has('Strider Kick') || n('Strider Kick').length ? use('Strider Kick', 8000) : null, bite: { up: n('Mongoose Bite').length, of: end / 60000 }, trap: { n: traps, room: Math.floor(end / cd('Immolation Trap')) + 1 } };
  }
  const meleeRows = pack([
    row('use', 'raptor', 'Raptor Strikes', 'Used, out of the most that would fit. It isn\'t on the global cooldown, so press it whenever it\'s ready.', more('Press Raptor Strike more often', fits)),
    row('use', 'kick', 'Strider Kicks', 'Used, out of the most that would fit.', more('Press Strider Kick more often', fits)),
    row('up', 'bite', 'Mongoose Bites a minute', 'Only after a dodge or Expose Prey.', { off: (m, r) => m < r.lo * .9, title: 'Press Mongoose Bite whenever it lights up', say: (m, r) => `Goal: ${f1(r.med)} a minute. You: ${f1(m)}.` }, f1),
    row('use', 'trap', 'Traps', 'Used, out of the most that would fit. Immolation on one target, Explosive on two or more.', more('Drop a trap whenever one is ready', fits)),
    row('up', 'reach', 'Time in reach', 'Worked out from the space between your swings.', more('Stay in reach', time)), HAWKS, STING, ...REST, aspect('Aspect of the Beast or the Hawk.')
  ]);
  function meleeTips(p, s, x) {
    if (!x) return H.advice(p, s, null); const { tell, each, done } = teller(x.end), lack = (u, f, title, text) => { const m = missed(u, .85); if (m) tell(each(m * x.pay(f)), title, `You ${used(u.n)} and about ${u.room} would fit. ${text}`); };
    lack(x.raptor, /^Raptor Strike$/, 'Press Raptor Strike whenever it\'s ready', 'It replaces your next swing and isn\'t on the global cooldown.'); lack(x.kick, /^Strider Kick$/, 'Press Strider Kick whenever it\'s ready', 'It hits for your full weapon damage.'); lack(x.trap, TRAP, 'Drop a trap whenever one is ready', 'Immolation Trap on one target, Explosive Trap on two or more.');
    if (x.s && x.s.lost / x.end > .1) tell(each(x.s.lost / x.s.every * avg(x.hits.filter(e => e.k === 'Melee' && !e.miss).map(e => e.amt))), 'Stay in reach', `About ${plural(Math.round(x.s.lost / x.s.every), 'swing')} went missing over ${secs(x.s.lost)}. Some of that may be the fight's mechanics.`, x.s.out.slice(0, 5).map(o => o[0]));
    shared(p, s, x, tell, each); return done();
  }
  const meleeLog = x => ({ title: 'When you were out of reach', head: ['Time', 'For about'], note: x.s ? `You usually swing every ${secs(x.s.every)}.${x.s.out.length ? '' : ' You were never out of reach for long.'}` : '', rows: x.s ? x.s.out.slice(0, 15).map(([t, len]) => [clock(t), { t: secs(len), bad: len > 4000 }]) : [] });

  const rest = { ...H, only: 'You didn\'t cast enough in this fight to judge.' }; for (const k of ['weave', 'weaves', 'BEST', 'zones', 'reach']) delete rest[k];      // without zones, no time counts as crossing the dead zone
  const SPECS = {
    Weave: Object.assign(H, { how: ['weave', 'weaves'] }),
    Ranged: { ...rest, ...rangedRows, id: 'Hunter Ranged', how: ['stay at range', 'stays at range'], tab: 'Shots', play: ranged, advice: rangedTips, log: rangedLog,
      intro: 'You stay at range, so nothing here asks you to weave. What matters is that Aimed or Multi-Shot and Arcane Shot never sit ready, that Serpent Sting and Auto Shot never stop, and that your pet or hawks keep attacking. This covers the whole fight.' },
    Melee: { ...rest, ...meleeRows, id: 'Hunter Melee', how: ['stay in melee', 'stays in melee'], tab: 'Melee', play: melee, advice: meleeTips, log: meleeLog,
      intro: 'You stay in melee, so nothing here asks you to weave. What matters is that Raptor Strike, Strider Kick and your traps never sit ready, that you press Mongoose Bite whenever it lights up, and that you stay in reach. This covers the whole fight.' }
  };
  return { SPECS, styleOf, of: p => SPECS[styleOf(p)] };
})();
if (typeof module !== 'undefined') module.exports = HunterStyles;
