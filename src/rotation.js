/* rotation.js: judges each cast. Finds empty time, weaker choices, slow presses, early refreshes and delayed auto shots. No page code. */
const Rotation = (() => {
  const C = typeof Core !== 'undefined' ? Core : require('./core.js');
  const CHANNEL = new Set(['Arcane Missiles', 'Mind Flay', 'Volley', 'Blizzard', 'Hurricane', 'Drain Life', 'Drain Soul', 'Drain Mana', 'Rain of Fire', 'Hellfire', 'Evocation', 'Tranquility', 'Health Funnel', 'Starshards']);
  const ON_SWING = new Set(['Raptor Strike', 'Heroic Strike', 'Cleave', 'Maul']);           // these replace a white hit
  // These need something to happen first, and the log doesn't say when they lit up, so they're never called "ready".
  const REACTIVE = new Set(['Mongoose Bite', 'Counterattack', 'Overpower', 'Revenge', 'Riposte', 'Execute', 'Hammer of Wrath', 'Kill Shot', 'Victory Rush', 'Conflagrate', 'Swiftmend']);
  const MELEE = new Set(['Raptor Strike', 'Mongoose Bite', 'Wing Clip', 'Counterattack', 'Strider Kick']);   // a Hunter has to step in for these, so waiting for one isn't a slow press
  const base = C.base;
  const classes = () => typeof Classes !== 'undefined' ? Classes : require('./classes.js');      // looked up late, because the class files use this one
  const AWAY = 10000;                                    // longer than this and you were probably forced to stop
  const q = (s, p) => s[Math.floor((s.length - 1) * p)], sorted = a => [...a].sort((x, y) => x - y), sum = a => a.reduce((x, y) => x + y, 0);
  const resource = p => p.cls === 'Rogue' || p.cls === 'Warrior' || (p.cls === 'Druid' && /feral|guardian/i.test(p.spec));
  const gcdOf = C.gcdOf;

  /* Time spent at full energy, where 10 energy a second goes to waste (20 with Adrenaline Rush). kit.cost and kit.back say what each ability takes and gives back.
     With kit.ledger, the energy each cast really had and paid is used, because a log shows some casts only after the energy they give back. Without it, a wider margin. */
  function full(p, kit) {
    const l = p.casts.filter(c => !c.pet && c.energy).sort((x, y) => x.t - y.t), fast = C.union(Object.entries(p.buffs).filter(([k]) => base(k) === 'Adrenaline Rush').flatMap(([, b]) => b.bands)), L = kit.ledger?.(p), out = [];
    for (let i = 1; i < l.length; i++) {
      const a = l[i - 1], b = l[i], dt = b.t - a.t, max = b.energy.max; if (dt <= 0 || dt > AWAY || (L ? L.get(b).before : b.energy.now) < max - .5) continue;
      const left = L ? L.get(a).after : Math.min(max, Math.max(0, a.energy.now - (kit.cost(base(a.key)) || 0) + kit.back(base(a.key)))), came = (dt + C.length(C.clip(fast, a.t, b.t))) / 100, lost = left + came - max - (L ? 3 : 10); if (lost <= 0) continue;
      const len = Math.min(dt, lost / came * dt); out.push({ t: b.t - len, len, lost });
    }
    return out;
  }

  // Your own casts, with how long each one kept you busy.
  function timeline(p) {
    const gcd = gcdOf(p), own = p.casts.filter(c => !c.pet && !c.auto).sort((x, y) => x.begin - y.begin);
    const on = own.filter(c => !C.isOffGcd(c.key)).map(c => ({ ...c }));
    on.forEach((c, i) => {
      c.end = Math.max(c.begin + gcd, c.t);
      if (CHANNEL.has(base(c.key))) { const stop = Math.min(on[i + 1]?.begin ?? p.dur, c.t + 10000); for (const e of p.dmg) if (e.key === c.key && e.t > c.end && e.t <= stop) c.end = e.t; }
      c.occ = c.end - c.begin;
    });
    return { gcd, own, on, off: own.filter(c => C.isOffGcd(c.key)) };
  }

  /* Logs don't say how long a cooldown is, so it's read from the casts: when many casts of an ability bunch up just above
     the same shortest gap, that gap is its cooldown. Anything less clear is left alone.
     The gap runs from the end of one cast to the start of the next, so a long cast bar isn't mistaken for a cooldown. seqs: lists of [name, start, end]. */
  function cooldowns(seqs, gcd) {
    const by = {};
    for (const s of seqs) { const last = {}; for (const [k, b, t = b] of s) { if (last[k] != null) (by[k] ||= []).push(b - last[k]); last[k] = t; } }
    const out = {};
    for (const [k, g] of Object.entries(by)) {
      const s = sorted(g), odd = Math.floor(s.length * .1); if (s.length < 4) continue;       // up to a tenth may be oddities, such as a reset
      if (s[odd] < gcd * 1.6) { out[k] = 0; continue; }
      for (let i = 0; i <= odd; i++) if (s[i] >= gcd * 1.6 && s.filter(x => x >= s[i] && x <= s[i] * 1.25).length >= 3) { out[k] = s[i]; break; }
    }
    return out;
  }
  // Two abilities share a cooldown if neither is ever seen soon after the other.
  function sharing(seqs, cd) {
    const keys = Object.keys(cd).filter(k => cd[k]), gap = {};
    for (const s of seqs) for (let i = 0; i < s.length; i++) { const got = new Set(); for (let j = i + 1; j < s.length && s[j][1] - s[i][1] < 60000; j++) { const [k, t] = s[j]; if (!cd[k] || got.has(k)) continue; got.add(k); if (cd[s[i][0]]) (gap[s[i][0] + '\n' + k] ||= []).push(t - (s[i][2] ?? s[i][1])); } }
    const far = (a, b) => { const g = gap[a + '\n' + b]; return g?.length >= 5 && Math.min(...g) >= Math.max(3000, .8 * cd[b]); }, out = {};
    for (const a of keys) for (const b of keys) if (a !== b && far(a, b) && far(b, a)) (out[a] ||= []).push(b);
    return out;
  }

  const waits = (times, cd) => times.slice(1).map((t, i) => t - times[i] - cd);

  // What one cast of each ability is worth, and how much a delay costs.
  function kit(P, Q, extra = []) {
    const T = [timeline(P), timeline(Q)], sides = [P, Q], gcd = T[0].gcd;
    const bars = new Set(T.flatMap(t => t.own).filter(c => c.t - c.begin > 300).map(c => c.key));
    const seqs = [...T.map(t => t.own.map(c => [c.key, c.begin, c.t])), ...extra.map(s => s.filter(c => !bars.has(c[0])))];
    const cd = cooldowns(seqs, gcd), dot = {}, m = classes().both(P, Q);
    // A class with its own review knows its cooldowns, so they aren't guessed.
    const mods = sides.map(p => classes().of(p));
    if (mods.some(x => x?.cooldown)) for (const k of new Set(T.flatMap(t => t.own.map(c => c.key)))) { const v = sides.map((p, i) => T[i].own.some(c => c.key === k) || m ? mods[i]?.cooldown?.(base(k), p) : null).filter(x => x != null); if (v.length) cd[k] = Math.min(...v); }
    for (const p of sides) for (const [k, d] of Object.entries(p.debuffs)) {
      const n = p.dmg.filter(e => e.key === k), len = sorted(d.own.filter(b => b[1] < p.dur - 50).map(b => b[1] - b[0]));
      if (len.length >= 3 && n.length && n.filter(e => e.tick).length / n.length > .6) dot[k] = Math.min(dot[k] || 1e9, q(len, .25));
    }
    const share = sharing(seqs, cd);
    if (m?.shares) for (const a of Object.keys(cd)) { const l = Object.keys(cd).filter(b => m.shares(base(a), base(b)) && T.some(t => t.own.some(c => c.key === b))); if (l.length || share[a]) share[a] = l; }
    const values = i => {
      const p = sides[i], out = {}, o = mods[i], one = k => o?.same?.(base(k)) || base(k), src = p.role === 'heal' && p.heals ? p.heals : p.dmg, white = p.dmg.filter(e => e.key === 'Melee' && !e.pet), wh = white.length ? sum(white.map(e => e.amt)) / white.length : 0;
      for (const k of new Set(T[i].own.map(c => c.key))) {
        // Some classes' damage carries another name than the cast behind it. Their module says which cast to credit.
        const n = T[i].own.filter(c => o?.credit ? one(c.key) === one(k) : c.key === k), d = sum(src.filter(e => !e.pet && (o?.credit ? o.credit(base(e.key)) === one(k) : e.key === k)).map(e => e.amt + (e.over || 0)));
        const on = T[i].on.filter(c => c.key === k);
        out[k] = { n: T[i].own.filter(c => c.key === k).length, v: Math.max(0, d / n.length - (ON_SWING.has(base(k)) ? wh : 0)), occ: on.length ? C.median(on.map(c => c.occ)) : 0 };
      }
      return out;
    };
    const val = [values(0), values(1)];
    // An ability both of you usually sit on for a while needs something to happen first (a proc, a dodge, a low-health target).
    const wait = {};
    for (const k of Object.keys(cd)) if (cd[k]) { const m = [0, 1].map(i => { const t = T[i].own.filter(c => c.key === k).map(c => c.t); return t.length >= 3 ? { w: C.median(waits(t, cd[k])), first: t[0] / sides[i].dur } : null; }).filter(Boolean); if (m.length) wait[k] = { w: Math.min(...m.map(x => x.w)), first: Math.min(...m.map(x => x.first)) }; }
    const facts = i => {
      const mine = val[i], out = {};
      for (const [k, x] of Object.entries(mine)) {
        const y = val[1 - i][k], v = x.n < 3 && y?.n >= 3 && P.cls === Q.cls ? y.v : x.v, every = Math.max(cd[k] || 0, dot[k] || 0);
        const situational = !m?.always?.(base(k)) && (REACTIVE.has(base(k)) || P.cls === 'Hunter' && MELEE.has(base(k)) && !!classes().of(sides[i])?.zones || !!wait[k] && (wait[k].w > Math.max(3500, .5 * cd[k]) || wait[k].first > .35));
        out[k] = { ...x, v, every, cd: cd[k] || 0, dot: dot[k] || 0, known: cd[k] != null || !!dot[k], situational, share: share[k] || [], offGcd: !x.occ };
      }
      const fill = Math.max(0, ...Object.values(out).filter(x => x.known && !x.every && x.n >= 3 && x.occ).map(x => x.v / x.occ));
      for (const x of Object.values(out)) x.k = x.every && !x.situational ? Math.max(0, x.v - fill * x.occ) / x.every : 0;      // damage lost for each ms it waits
      return { out, fill };
    };
    const F = [facts(0), facts(1)];
    return { T, facts: F.map(f => f.out), fill: F.map(f => f.fill), cd, dot, share };
  }

  function review(p, t, facts, fill) {
    const { on, off, own, gcd } = t, out = [], cast = {}, energy = resource(p), pool = energy && own.some(c => c.energy) ? classes().of(p)?.pool?.(p) : null, heal = p.role === 'heal';
    // Healing is only needed while people are getting hurt, so a healer's pause counts only then. rate: the raid's average damage taken a second.
    const rate = p.hurt?.length ? sum(p.hurt) / Math.max(1, p.dur / 1000) : 0, hurt = (a, b) => p.hurt ? sum(p.hurt.slice(Math.max(0, Math.floor(a / 1000) - 1), Math.ceil(b / 1000))) : null, calm = (a, b) => { const h = hurt(a, b); return h != null && h < rate * .5 * ((b - a) / 1000 + 1); };
    for (const c of own) (cast[c.key] ||= []).push(c);
    const lastBefore = (k, s) => { let r = null; for (const c of cast[k] || []) if (c.t <= s) r = c.t; else break; return r; };
    const readyAt = (k, s) => { let r = 0; for (const x of [k, ...facts[k].share]) { const l = lastBefore(x, s); if (l != null) r = Math.max(r, l + (x === k ? facts[k].every : facts[x].cd) + 150); } return r; };
    const isUp = (k, s) => readyAt(k, s) <= s;
    const cds = Object.keys(facts).filter(k => facts[k].k > 0), onCds = cds.filter(k => !facts[k].offGcd);
    const manaAt = s => { let m = null; for (const c of own) if (c.t <= s) m = c.mana ?? m; else break; return m; };
    // A Hunter can only use some abilities from where they stand. Anything else is usable from anywhere.
    const own1 = classes().of(p), reach = k => own1?.reach?.(base(k)) || 'any', Z = own1?.zones?.(p) || [], far = onCds.filter(k => !Z.length || reach(k) !== 'near');
    // Abilities that share a cooldown wait together, so only the best of them counts.
    const best = l => l.filter(k => !l.some(x => x !== k && facts[k].share.includes(x) && (facts[x].k > facts[k].k || facts[x].k === facts[k].k && x < k)));
    // What doing nothing from a to b costs: a filler you could have cast, plus every ability it holds up, each from when it was ready.
    const price = (a, b) => energy || heal ? 0 : fill * (b - a) + sum(best(far).map(k => facts[k].k * Math.max(0, b - Math.max(a, readyAt(k, a)))));
    const dead = p.deaths[0] ?? Infinity;

    // 1. Empty time: nothing cast and the global cooldown is free.
    let at = 0, away = 0, empty = 0, woven = 0, resting = 0; const filler = fill > 0 || Z.length > 0 || energy; const swing = Object.keys(facts).find(k => base(k) === 'Raptor Strike');
    // Takes out the time a Hunter spent out of shooting range, and any time around it with no shot ready. What's left could have been a cast.
    const reachable = (a, b) => { let l = [[a, b]]; for (const z of Z) { if (z.from >= b || z.to <= a) continue; const s = Math.max(a, z.from), x = far.some(k => isUp(k, s + 300)) ? z.a : z.from, y = Math.min(z.to, Math.max(z.b, Math.min(...far.map(k => readyAt(k, z.b))))); l = l.flatMap(([c, d]) => x >= d || y <= c ? [[c, d]] : [[c, x], [y, d]].filter(([e, f]) => f > e)); } woven += b - a - sum(l.map(([c, d]) => d - c)); return l; };
    // With few buttons a long gap doesn't mean you'd left: swings, auto shots and casts off the global cooldown show you were still there.
    const signs = filler || heal ? [] : sorted([...off.map(c => c.t), ...p.casts.filter(c => c.auto && !c.pet).map(c => c.t), ...p.dmg.filter(e => e.key === 'Melee' && !e.pet).map(e => e.t)]), there = (a, b) => { const l = [a, ...signs.filter(t => t > a && t < b), b]; return l.length > 2 && l.every((t, i) => !i || t - l[i - 1] < AWAY * .8); };
    // How many casts really fit in a gap when there's nothing to fill it with: only what was off cooldown.
    const fit = (a, b) => sum(best(far).map(k => { const r = Math.max(a, readyAt(k, a)); return r < b - 300 ? Math.floor((b - r - 1) / Math.max(gcd, facts[k].every)) + 1 : 0; }));
    for (const c of [...on, { begin: p.dur, end: p.dur, last: true }]) {
      for (const [from, to] of Math.min(c.begin, dead) > at ? reachable(at, Math.min(c.begin, dead)) : []) { const gap = to - from;
        if ((gap >= AWAY || (c.last && gap > 4000)) && !(!filler && !heal && there(from, to))) away += gap;
        else { empty += gap;
          if (pool) { /* judged below by how long the energy bar was full */ } else if (heal && (gap < gcd || from > p.dur - 3000 || calm(from, to))) resting += gap; else
          if (gap < 1000) { const cost = price(from, to); if (gap > 100 && (filler || cost > 0)) out.push({ kind: 'small', t: from, len: gap, cost }); }
          else { const up = far.filter(k => isUp(k, from + 300)).sort((x, y) => facts[y].v - facts[x].v).slice(0, 3), stop = (p.stopped || []).find(x => x.begin >= from - 50 && x.begin < to), m = manaAt(from);
            // With nothing but cooldowns to press, a pause while they're all ticking is part of the rotation.
            if (!heal && !filler && !up.length) { resting += gap; continue; }
            out.push({ kind: 'gap', t: from, ...(heal ? { hurt: hurt(from, to) } : {}), len: gap, cost: price(from, to), up, swing: !up.length && Z.length > 0 && !!swing && isUp(swing, from + 300), stopped: stop?.key || null, lowMana: !heal && m != null && m < .1, missed: Z.length && !up.length ? 0 : Math.max(1, Math.min(Math.round(gap / gcd), filler || heal ? Infinity : fit(from, to))) }); } }
      }
      at = Math.max(at, c.end); if (at >= dead) break;
    }

    // 1a. Out of shooting range: only a shot that was ready costs anything. early: ready before you swung, so it should have gone first. late: came back before you were out.
    for (const z of Z) {
      const m = manaAt(z.a); if (z.b - z.a > AWAY || z.a >= dead || m != null && m < .1) continue;
      const busy = on.filter(c => c.begin <= z.a).pop(), free = busy ? busy.end : 0, l = { early: [], late: [] };
      for (const k of best(far.filter(k => reach(k) === 'far' && !facts[k].dot))) { const r = readyAt(k, z.a), wait = Math.min(z.b, dead) - Math.max(r, z.a, free); if (wait > 300) l[r <= (z.first ?? z.a) ? 'early' : 'late'].push([k, wait]); }
      for (const how of ['early', 'late']) if (l[how].length) out.push({ kind: 'zone', how, t: how === 'early' ? z.a : z.b - Math.max(...l[how].map(x => x[1])), len: Math.max(...l[how].map(x => x[1])), keys: l[how].sort((x, y) => y[1] * facts[y[0]].k - x[1] * facts[x[0]].k).map(x => x[0]), cost: sum(l[how].map(([k, w]) => w * facts[k].k)) });
    }

    // 1b. Energy classes: waiting for energy costs nothing, a full bar does. Priced at what your energy usually buys.
    if (pool) {
      const paid = own.filter(c => pool.cost(base(c.key)) > 0), spent = sum(paid.map(c => pool.cost(base(c.key)))), keys = new Set(paid.map(c => c.key)), worth = spent ? sum(p.dmg.filter(e => !e.pet && keys.has(e.key)).map(e => e.amt)) / spent : 0;
      const b = C.median(paid.filter(c => pool.builder(base(c.key))).map(c => pool.cost(base(c.key)))) || 45;
      for (const x of full(p, pool)) if (x.t < dead) out.push({ kind: 'cap', ...x, cost: x.lost * worth, builds: x.lost / b });
    }

    // 2. A weaker choice. Casting Y first makes X wait for Y, and the other way round, so the dearer wait should go first.
    let quiet = 0;
    for (const c of on) {
      const y = facts[c.key]; if (c.begin >= dead || heal) break; if (!y.v) { quiet++; continue; } if (!y.known || y.situational || energy) continue;
      const m = manaAt(c.begin); if (m != null && m < .1) continue;
      let best = null;
      for (const k of onCds) { if (k === c.key || y.share.includes(k) || !isUp(k, c.begin) || Z.length && reach(k) !== reach(c.key) && reach(k) !== 'any' && reach(c.key) !== 'any') continue; const x = facts[k], cost = c.occ * x.k - x.occ * y.k; if (cost > Math.max(1, .05 * x.v) && (!best || cost > best.cost)) best = { x: k, cost }; }
      if (best) out.push({ kind: 'choice', t: c.begin, key: c.key, ...best });
    }

    // 3. Attacks that don't use the global cooldown, pressed late.
    if (!heal) for (const k of cds) if (facts[k].offGcd) for (const c of cast[k]) {
      if (c.t >= dead) break; const r = readyAt(k, c.t - 1), w = c.t - r; if (w >= 1500 && w < AWAY) out.push({ kind: 'late', t: c.t, key: k, len: w, cost: w * facts[k].k });
    }

    // 4. Damage over time put back on while plenty of it was left.
    for (const k in facts) if (facts[k].dot && facts[k].dot >= facts[k].cd) { const l = cast[k]; for (let i = 1; i < l.length; i++) { const e = l[i].t - l[i - 1].t; if (l[i].target === l[i - 1].target && e < facts[k].dot * .7) out.push({ kind: 'early', t: l[i].t, key: k, len: facts[k].dot - e, cost: (1 - e / facts[k].dot) * facts[k].v }); } }

    // Damage over time that hardly ran, usually because the target died or the fight ended.
    for (const k in facts) if (facts[k].dot) {
      const l = cast[k], tk = p.dmg.filter(e => e.key === k && e.tick && !e.pet), n = l.map((c, i) => tk.filter(e => e.t > c.t && e.t <= (l[i + 1]?.t ?? Infinity)).length), full = Math.max(0, ...n), each = tk.length ? sum(tk.map(e => e.amt)) / tk.length : 0;
      if (full >= 3) l.forEach((c, i) => { if (n[i] <= full * .6 && (l[i + 1]?.t ?? Infinity) - c.t >= facts[k].dot) out.push({ kind: 'waste', t: c.t, key: k, ticks: n[i], full, end: c.t + facts[k].dot > p.dur, cost: (full - n[i]) * each }); });
    }

    // 5. Auto attacks held up, and the cast that did it.
    for (const k of heal || p.cls === 'Hunter' && !own1.zones && own1.id === 'Hunter Melee' ? [] : p.cls === 'Hunter' ? ['Auto Shot'] : ['Melee']) {
      const hits = p.dmg.filter(e => e.key === k && !e.pet); let s = p.casts.filter(c => c.key === k && !c.pet).map(c => c.t); if (s.length < 5) s = hits.map(e => e.t);
      if (s.length < 5 || !hits.length || (k === 'Melee' && !energy && p.cls !== 'Paladin' && p.cls !== 'Shaman')) continue;
      const g = s.slice(1).map((x, i) => x - s[i]), m = C.median(g), avg = sum(hits.map(e => e.amt)) / hits.length, lim = k === 'Melee' ? C.swingLimit(p) : null;
      // Two weapons: only a stretch that's too long for either of them counts, and it costs what both would have done.
      if (lim?.dual) { const gone = g.filter(x => x > lim.ms), white = sum(hits.map(e => e.amt)) / Math.max(1, s[s.length - 1] - s[0] - sum(gone)); g.forEach((x, i) => { if (x > lim.ms && x <= AWAY + lim.ms) out.push({ kind: 'auto', t: s[i], key: k, by: null, out: 0, dual: true, len: x, cost: (x - m) * white }); }); continue; }
      g.forEach((x, i) => { const d = x - m; if (d < m * .35 || d > AWAY || lim?.ms && x < lim.ms) return; if (k === 'Auto Shot' && d < m * 1.5 && own.some(c => MELEE.has(base(c.key)) && c.t > s[i] - 200 && c.t < s[i + 1])) return; const due = s[i] + m, by = on.find(c => c.t - c.begin > 400 && c.begin < due && c.t > due) || null; out.push({ kind: 'auto', t: due, key: k, by: by?.key || null, out: k === 'Auto Shot' ? sum(Z.map(z => Math.max(0, Math.min(z.b, s[i + 1]) - Math.max(z.a, s[i])))) : 0, len: d, cost: d / m * avg }); });
    }

    // How well each cooldown was used.
    const use = Object.keys(facts).filter(k => facts[k].cd && !facts[k].dot).map(k => {
      const x = facts[k], end = Math.min(p.dur, dead), l = cast[k].filter(c => c.t <= end); let idle = 0, prev = 0; for (const c of l) { idle += Math.max(0, c.t - prev); prev = c.t + x.cd; } idle += Math.max(0, end - prev);
      return { key: k, n: l.length, most: Math.max(l.length, Math.floor(end / x.cd) + 1), cd: x.cd, idle, situational: x.situational, v: x.v };
    });
    return { list: out.sort((x, y) => y.cost - x.cost), use, away, empty, quiet, woven, resting, filler, heal, energy, pool: !!pool, gcd, casts: on.length };
  }

  // Mistakes inside one part of the fight, added up by kind.
  function totals(r, a, b) {
    const list = r.list.filter(x => x.t >= a && x.t <= b), by = { gap: 0, zone: 0, cap: 0, small: 0, choice: 0, late: 0, early: 0, waste: 0, auto: 0 }; for (const x of list) by[x.kind] += x.cost;
    return { list, by, cost: sum(Object.values(by)), missed: r.pool ? Math.round(sum(list.filter(x => x.kind === 'cap').map(x => x.builds))) : sum(list.filter(x => x.kind === 'gap' && !x.lowMana).map(x => x.missed)), n: k => list.filter(x => x.kind === k).length };
  }
  // The same mistake made many times is one habit.
  function habits(list) {
    const m = new Map();
    for (const x of list) { const id = x.kind === 'gap' ? (x.lowMana ? 'mana' : 'gap') : x.kind === 'small' ? 'small' : x.kind === 'zone' ? 'zone|' + x.how : [x.kind, x.key, x.x, x.by].join('|'), h = m.get(id) || { ...x, id, cost: 0, n: 0, at: [], total: 0, missedAll: 0 }; h.cost += x.cost; h.n++; h.at.push(x.t); h.total += x.len || 0; h.missedAll += x.missed || 0; h.outAll = (h.outAll || 0) + (x.out > 1000 ? 1 : 0); h.lostAll = (h.lostAll || 0) + (x.lost || 0); h.buildsAll = (h.buildsAll || 0) + (x.builds || 0); h.ran = (h.ran || 0) + (x.ticks || 0); h.could = (h.could || 0) + (x.full || 0); m.set(id, h); }
    return [...m.values()].map(h => ({ ...h, at: sorted(h.at) })).sort((x, y) => y.cost - x.cost);
  }
  // What was going on between a and b: how far you moved, what the enemies cast and what hit you.
  const STEP = .8;                                       // smaller shifts than this are noise
  function moved(p, a, b) {
    const l = p.pos || []; let yards = 0, seen = false; if (!l.length || l[0].t > a + 1000) return null;      // no telling where you were before your first cast
    for (let i = 1; i < l.length; i++) { const x = l[i - 1], y = l[i]; if (y.t <= a || x.t >= b) continue; const d = Math.hypot(y.x - x.x, y.y - x.y), part = y.t === x.t ? 1 : (Math.min(b, y.t) - Math.max(a, x.t)) / (y.t - x.t); seen = true; if (d >= STEP) yards += d * part; }
    return seen ? yards : null;
  }
  function scene(p, a, b, q) {
    const out = { yards: moved(p, a, b), theirs: q && q.code === p.code && q.fightId === p.fightId ? moved(q, a, b) : null, foes: [], hits: [], took: 0 };
    const count = l => { const m = new Map(); for (const x of l) m.set(x.key, (m.get(x.key) || 0) + (x.amt || 1)); return [...m].sort((x, y) => y[1] - x[1]).map(x => x[0]); };
    out.foes = [...new Set((p.foes || []).filter(x => x.t >= a - 3000 && x.t <= b).map(x => x.key))].slice(0, 3);
    const h = (p.taken || []).filter(x => x.t >= a - 500 && x.t <= b); out.took = sum(h.map(x => x.amt)); out.hits = count(h).slice(0, 2);
    const last = (p.targets || []).filter(x => x.t <= a + 1500).pop(), next = (p.targets || []).find(x => x.t > a + 500 && x.boss); out.swap = !!(last && !last.boss && next && next.t - a < 14000 && !(p.targets || []).some(x => x.t > a + 1500 && x.t < next.t && !x.boss));
    return out;
  }
  // The whole stretch: how much you moved, what hit you, and what each enemy cast led to in the next 5 seconds.
  function conditions(p, a, b) {
    const hits = {}, foes = {}, t = (p.taken || []).filter(x => x.t >= a && x.t <= b);
    for (const x of t) hits[x.key] = (hits[x.key] || 0) + x.amt;
    for (const x of p.foes || []) if (x.t >= a && x.t <= b) { const f = foes[x.key] ||= { by: x.by, at: [] }; if (f.at.length && x.t - f.at[f.at.length - 1] < 4000) continue; f.at.push(x.t); }
    for (const f of Object.values(foes)) { const y = f.at.map(s => moved(p, s, Math.min(b, s + 5000))).filter(v => v != null); f.yards = y.length ? sum(y) / y.length : null; }
    return { yards: (p.pos || []).length ? moved(p, Math.max(a, p.pos[0].t), b) : null, took: p.taken ? sum(t.map(x => x.amt)) : null, hits, foes, known: !!p.foes };
  }
  function both(P, Q, extra) { const k = kit(P, Q, extra); return { a: review(P, k.T[0], k.facts[0], k.fill[0]), b: review(Q, k.T[1], k.facts[1], k.fill[1]), facts: k.facts, cd: k.cd, dot: k.dot, share: k.share }; }
  return { full, both, scene, conditions, totals, habits, cooldowns, sharing, timeline };
})();
if (typeof module !== 'undefined') module.exports = Rotation;
