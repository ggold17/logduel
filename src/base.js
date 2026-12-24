/* base.js: turns many top logs into one baseline, and one player's log into goals against it. No page code. */
const Base = (() => {
  const C = typeof Core !== 'undefined' ? Core : require('./core.js');
  const q = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), i = (s.length - 1) * p, f = Math.floor(i); return s[f] + (s[Math.min(f + 1, s.length - 1)] - s[f]) * (i - f); };
  const range = a => ({ lo: q(a, .25), med: q(a, .5), hi: q(a, .75) });
  const CONSUME = /elixir|flask|potion|well fed|juju|scroll of|weightstone|sharpening|mana oil|wizard oil|mageblood|firewater|r\.o\.i\.d\.s|ground scorpok|cerebral cortex|lung juice|gizzard|dumpling|spirit of zanza|swiftness of zanza|sheen of zanza|increased (stamina|agility|strength|intellect|spirit)|food|arcane elixir|greater armor|winterfall|dark rune|demonic rune|bandage|healthstone|sapper|dynamite|grenade/i;
  const isConsume = n => CONSUME.test(n);
  const round = (n, d = 2) => n == null ? null : +n.toFixed(d);

  // Keep only what a baseline needs, so 100 logs take well under a megabyte.
  function summarize(p, amount) {
    const m = C.measure(p, 0, p.dur), ab = {};
    for (const [k, x] of Object.entries(m.abilities)) if (!x.pet && !/^Pet: /.test(k))
      ab[k] = { n: x.casts.length, cpm: round(x.cpm), hpm: round(x.attempts / m.min), first: x.first, gap: x.gap, dps: round(x.dps, 1), auto: !!x.auto };
    const H = typeof Hunter !== 'undefined' ? Hunter : require('./hunter.js'), weave = H.slim(H.weave(p)), buffs = {};
    for (const [n, v] of Object.entries(m.buffs)) buffs[n] = { up: round(v.up, 3), pull: v.pull, n: v.count };
    return {
      v: 2, tree: p.tree, hands: p.hands, name: p.name, code: p.code, fight: p.fightId, dur: p.dur, amt: amount ?? m.dps, cpm: round(m.castsPerMin), idle: round(m.idleShare, 3), crit: round(m.crit, 3), swaps: round(m.swaps, 1),
      ...(weave ? { weave } : {}), ab, buffs, seq: m.own.map(c => [c.key, Math.round(c.begin)]),
      gear: p.gear.filter(Boolean).map(g => ({ slot: g.slot, id: g.id, name: g.name, ilvl: g.ilvl, enchant: g.enchant, temp: g.temp })),
      talents: p.talents.length === 3 && p.talents.every(t => t.id <= 61) ? p.talents.map(t => t.id).join(' / ') : null
    };
  }

  const ilvl = s => { const g = s.gear.filter(x => x.ilvl > 1); return g.length ? g.reduce((a, x) => a + x.ilvl, 0) / g.length : null; };
  const tally = a => { const m = new Map(); for (const x of a) m.set(x.k, { ...x, n: (m.get(x.k)?.n || 0) + 1 }); return [...m.values()].sort((x, y) => y.n - x.n); };

  function aggregate(logs) {
    const N = logs.length; if (!N) return null;
    const out = { n: N, amt: range(logs.map(l => l.amt)), dur: range(logs.map(l => l.dur)), cpm: range(logs.map(l => l.cpm)), idle: range(logs.map(l => l.idle)), crit: range(logs.map(l => l.crit)),
      swaps: range(logs.map(l => l.swaps)), ilvl: range(logs.map(ilvl).filter(Boolean)), ab: {}, buffs: {}, slots: [], talents: tally(logs.filter(l => l.talents).map(l => ({ k: l.talents }))) };
    const wv = logs.map(l => l.weave).filter(Boolean); if (wv.length >= 5) { out.weave = { n: wv.length }; for (const k of ['tpm', 'wait', 'early', 'slow', 'bare', 'multi']) out.weave[k] = range(wv.map(w => w[k]).filter(v => v != null)); }
    for (const k of new Set(logs.flatMap(l => Object.keys(l.ab)))) {
      const u = logs.map(l => l.ab[k]).filter(x => x && (x.n || x.auto)); if (!u.length) continue;
      const times = logs.map(l => l.seq.filter(s => s[0] === k).map(s => s[1])).filter(t => t.length), uses = [];
      // When the 1st, 2nd, 3rd... use happens, for as long as at least half of its users get that far.
      for (let i = 0; i < 6; i++) { const t = times.filter(x => x.length > i).map(x => x[i]); if (t.length < u.length / 2 || !t.length) break; uses.push(range(t)); }
      out.ab[k] = { share: u.length / N, auto: u.some(x => x.auto), cpm: range(u.map(x => x.n ? x.cpm : x.hpm)), n: range(u.map(x => x.n)), gap: range(u.map(x => x.gap).filter(x => x != null)), dps: range(u.map(x => x.dps)), uses };
    }
    for (const n of new Set(logs.flatMap(l => Object.keys(l.buffs)))) {
      const u = logs.map(l => l.buffs[n]).filter(x => x && (x.up > .005 || x.pull)); if (!u.length) continue;
      out.buffs[n] = { share: u.length / N, pull: u.filter(x => x.pull).length / N, up: range(u.map(x => x.up)), consume: isConsume(n) };
    }
    // Used during the fight: potions, runes and the like show up as casts.
    out.used = Object.entries(out.ab).filter(([k]) => isConsume(k)).map(([k, v]) => ({ name: k, share: v.share, uses: v.uses }));
    for (let s = 0; s < 18; s++) {
      const w = logs.map(l => l.gear.find(g => g.slot === s)).filter(Boolean); if (!w.length) continue;
      const share = l => l.map(x => ({ ...x, share: x.n / N }));
      // Rings and trinkets are pooled below, because which finger an item sits on means nothing.
      out.slots[s] = { n: w.length, items: share(tally(w.map(g => ({ k: g.id, id: g.id, name: g.name, ilvl: g.ilvl })))), enchants: share(tally(w.filter(g => g.enchant).map(g => ({ k: g.enchant, name: g.enchant })))), temps: share(tally(w.filter(g => g.temp).map(g => ({ k: g.temp, name: g.temp })))) };
    }
    for (const [a, b] of [[10, 11], [12, 13]]) {
      const w = logs.flatMap(l => [...new Map(l.gear.filter(g => g.slot === a || g.slot === b).map(g => [g.id, g])).values()]); if (!w.length) continue;
      const items = tally(w.map(g => ({ k: g.id, id: g.id, name: g.name, ilvl: g.ilvl }))).map(x => ({ ...x, share: x.n / N })), en = tally(w.filter(g => g.enchant).map(g => ({ k: g.enchant, name: g.enchant }))).map(x => ({ ...x, share: x.n / N }));
      out.slots[a] = { n: w.length, items, enchants: en, temps: [], pair: true }; out.slots[b] = null;
    }
    return out;
  }

  // Share of players who press an ability in each slice of the fight, counting only those whose fight is still going.
  function heat(logs, key, end, bins) {
    const w = end / bins, v = Array(bins).fill(0);
    const alive = v.map((_, i) => logs.filter(l => l.dur > i * w).length);
    for (const l of logs) for (const i of new Set(l.seq.filter(s => s[0] === key && s[1] < end).map(s => Math.floor(s[1] / w)))) v[i]++;
    return v.map((x, i) => alive[i] ? x / alive[i] : 0);
  }

  // The most typical opener: a real log's first casts, chosen because it is closest to everyone else's.
  function opener(logs, count = 12) {
    const open = logs.map(l => l.seq.slice(0, count).map(s => s[0]));
    const dist = (a, b) => { let p = b.map((_, j) => j + 1); p.unshift(0); for (let i = 1; i <= a.length; i++) { const r = [i]; for (let j = 1; j <= b.length; j++) r[j] = Math.min(p[j] + 1, r[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = r; } return p[b.length]; };
    let best = null; open.forEach((o, i) => { if (!o.length) return; const d = open.reduce((s, x) => s + dist(o, x), 0); if (!best || d < best.d) best = { d, i }; });
    if (!best) return [];
    const limit = Math.max(...logs[best.i].seq.slice(0, count).map(s => s[1])) + 3000;
    return logs[best.i].seq.slice(0, count).map(([key, t]) => ({ key, t, share: logs.filter(l => l.seq.some(s => s[0] === key && s[1] <= limit)).length / logs.length }));
  }

  const { f0, f1, pct, clock } = C;
  // y: a summarize() of your own log. Everything is judged against the middle half of the top players.
  function goals(y, b) {
    const todo = [], ok = [], most = x => Math.round(x * b.n) + ' of ' + b.n;
    for (const [k, v] of Object.entries(b.ab)) {
      const m = y.ab[k], rate = m ? (m.n ? m.cpm : m.hpm) : 0, main = v.share >= .5;
      if (v.auto) {
        if (main && rate < v.cpm.lo * .95) todo.push({ tab: 'when', key: k, impact: v.dps.med * (1 - rate / v.cpm.med), title: `Land more ${k} attacks`, text: `Goal: ${f1(v.cpm.med)} a minute. You: ${f1(rate)}.` });
        else if (main) ok.push(`${k}: ${f1(rate)} a minute`);
        continue;
      }
      if (isConsume(k)) { if (main && !m?.n) todo.push({ tab: 'buffs', title: `Use ${/^[aeiou]/i.test(k) ? 'an' : 'a'} ${k} during the fight`, text: `${most(v.share)} do, usually around ${clock(v.uses[0]?.med || 0)}.` }); continue; }
      if (!main) { if (m?.n > 2 && v.share < .1) todo.push({ tab: 'when', key: k, title: `Rethink ${k}`, text: `You cast it ${m.n} times. Only ${most(v.share)} top players use it at all.` }); continue; }
      const worth = v.dps.med > 0;
      if (!m?.n) todo.push({ tab: 'when', key: k, impact: worth ? v.dps.med : 0, title: `Start using ${k}`, text: `${most(v.share)} use it, about ${f1(v.cpm.med)} times a minute${v.uses[0] ? `, first at ${clock(v.uses[0].med)}` : ''}.` });
      else if (v.n.med <= 6 && !worth) {
        if (m.n < Math.floor(v.n.med)) todo.push({ tab: 'when', key: k, title: `Use ${k} ${f0(v.n.med)} times`, text: `You used it ${m.n}. Typical times: ${v.uses.map(u => clock(u.med)).join(', ')}.` });
        else if (v.uses[0] && m.first > v.uses[0].hi + 3000) todo.push({ tab: 'when', key: k, title: `Use ${k} earlier`, text: `Goal: about ${clock(v.uses[0].med)}. You: ${clock(m.first)}.` });
        else ok.push(`${k}: ${m.n} use${m.n > 1 ? 's' : ''}, first at ${clock(m.first)}`);
      } else if (rate < v.cpm.lo * .95) todo.push({ tab: 'when', key: k, impact: worth ? v.dps.med * (1 - rate / v.cpm.med) : 0, title: `Cast ${k} more often`, text: `Goal: ${f1(v.cpm.med)} a minute. You: ${f1(rate)}. Most top players land between ${f1(v.cpm.lo)} and ${f1(v.cpm.hi)}.` });
      else if (rate > v.cpm.hi * 1.25 && rate - v.cpm.hi > .5) todo.push({ tab: 'when', key: k, title: `Cast ${k} less often`, text: `You: ${f1(rate)} a minute. Top players: ${f1(v.cpm.med)}. That time may be better spent on something stronger.` });
      else ok.push(`${k}: ${f1(rate)} a minute`);
    }
    const miss = Object.entries(b.buffs).filter(([n, v]) => v.pull >= .5 && !y.buffs[n]?.pull).sort((a, c) => c[1].pull - a[1].pull);
    const eat = miss.filter(x => x[1].consume), buf = miss.filter(x => !x[1].consume), list = l => l.map(([n, v]) => `${n} (${pct(v.pull)})`).join(', ') + '.';
    if (eat.length) todo.push({ tab: 'buffs', title: 'Bring these consumables', text: list(eat) });
    if (buf.length) todo.push({ tab: 'buffs', title: 'Get these buffs before the pull', text: list(buf) });
    for (const [n, v] of Object.entries(b.buffs)) { const u = y.buffs[n]?.up || 0; if (!b.ab[n] && v.share >= .5 && v.pull < .5 && u < v.up.lo - .05) todo.push({ tab: 'buffs', title: `More uptime on ${n}`, text: `Goal: ${pct(v.up.med)}. You: ${pct(u)}.` }); }
    const bare = [];
    b.slots.forEach((s, i) => {
      if (!s) return; const g = y.gear.filter(x => x.slot === i || (s.pair && x.slot === i + 1)), any = s.enchants.reduce((a, x) => a + x.n, 0) / s.n, slot = C.SLOTS[i].replace(/ 1$/, '').toLowerCase();
      if (any >= .5 && g.some(x => !x.enchant)) bare.push([slot, `${C.SLOTS[i].replace(/ 1$/, '')}: ${s.enchants[0].name} (${pct(s.enchants[0].share)})`]);
      if (s.temps.reduce((a, x) => a + x.n, 0) / s.n >= .5 && g.some(x => !x.temp)) todo.push({ tab: 'gear', title: `Put a stone or oil on your ${slot}`, text: `Most popular: ${s.temps[0].name} (${pct(s.temps[0].share)}).` });
    });
    if (bare.length) todo.push({ tab: 'gear', title: 'Enchant your ' + bare.map(x => x[0]).join(', '), text: 'Most popular choices. ' + bare.map(x => x[1]).join(', ') + '.' });
    if (y.idle > b.idle.hi + .03) todo.push({ tab: 'when', title: 'Leave fewer gaps between casts', text: `Goal: about ${pct(b.idle.med)} of the fight not casting. You: about ${pct(y.idle)}.` });
    if (b.weave && y.weave) {
      const w = b.weave, m = y.weave, sec = v => f1(v / 1000) + ' s', put = (title, text) => todo.push({ tab: 'when', title, text });
      if (w.tpm.med && m.tpm < w.tpm.lo * .95) put('Weave into melee more often', `Goal: ${f1(w.tpm.med)} trips a minute. You: ${f1(m.tpm)}.`);
      if (w.wait.med && m.wait > w.wait.hi + 100) put('Swing sooner after Auto Shot', `Goal: ${sec(w.wait.med)}. You: ${sec(m.wait)}.`);
      if (w.early.med != null && m.early > w.early.hi + .05) put('Shoot before you walk in', `You left a shot ready on ${pct(m.early)} of your trips. They do on ${pct(w.early.med)}.`);
      if (w.multi.med != null && m.multi != null && m.multi < w.multi.lo - .05) put('Swap some Aimed Shots for Multi-Shot', `Multi-Shot is ${pct(w.multi.med)} of their Aimed Shot and Multi-Shot casts, and ${pct(m.multi)} of yours. The shorter cast lets them walk in sooner.`);
    }
    todo.sort((x, z) => (z.impact || 0) - (x.impact || 0));
    return { todo, ok };
  }

  /* ---- collecting ---- */
  const HEAL = /^(Paladin\|Holy|Priest\|(Holy|Discipline)|Druid\|Restoration|Shaman\|Restoration)$/;
  const metricFor = (cls, spec) => HEAL.test(cls + '|' + spec) ? 'hps' : 'dps';
  const id = (code, fight, name) => `${code}#${fight}#${name}`;

  /* Fills base.logs until it holds `target` logs. Safe to stop and call again: anything already saved is kept.
     base.like: { tree, hands } keeps only players with that setup, however far down the rankings they are. base.skip remembers who didn't fit.
     io: { peek(entry) -> {tree, hands}, have(id) -> a log another baseline already holds, ranks(page), log(entry) -> {sum, icons}, left() -> {frac, resetMs}, wait(ms, why), save(), tick(), stopped() } */
  async function collect(base, io) {
    const had = new Map(base.logs.map(l => [l.id, l])), logs = []; base.failed = 0; base.done = false;
    const limited = async f => { for (;;) { if (io.stopped()) return null; const l = io.left(); if (l && l.frac < .06) { await io.wait(l.resetMs + 3000); continue; } try { return await f(); } catch (e) { if (!e.limited) throw e; await io.wait((io.left()?.resetMs || 600000) + 3000); } } };
    let fresh = 0, rank = 0, passed = 0; const fits = x => C.sameSetup(base.like, x).ok; if (base.like) base.skip ||= {};
    for (let page = 1; page <= (base.like ? 20 : 4) && logs.length < base.target; page++) {
      const r = await limited(() => io.ranks(page)); if (!r) return base;
      for (const e of r.rankings) {
        if (logs.length >= base.target) break; rank++;
        const k = id(e.code, e.fight, e.name); let s = had.get(k);
        if (s && !(s.v >= 2)) s = null;                  // saved before talents and weapons were kept, so read it again
        if (!s && base.like) {
          if (base.skip[k]) continue; if (io.stopped()) break;
          const h = io.have?.(k); let x = h;
          if (!x) { try { const r = await limited(async () => ({ x: await io.peek(e) })); if (!r) break; x = r.x; } catch (err) { if (err.signIn || err.offline) throw err; } }
          base.looked = rank;
          if (!x) { base.failed++; continue; }
          if (!fits(x)) { base.skip[k] = 1; io.tick(); if (++passed % 10 === 0) await io.save(); continue; }
          if (h) s = { ...h, id: k };
        }
        if (!s) {
          if (io.stopped()) break;
          try { const x = await limited(() => io.log(e)); if (!x) break; s = { ...x.sum, id: k }; Object.assign(base.icons, x.icons); fresh++; }
          catch (err) { if (err.signIn || err.offline) throw err; base.failed++; continue; }        // private, archived or unreadable: use the next one down
        }
        s.rank = rank; logs.push(s);
        // Keep old logs around until their turn comes, so stopping half way never loses any.
        base.logs = [...logs, ...[...had.values()].filter(o => !logs.some(l => l.id === o.id))].slice(0, base.target);
        io.tick(); if (fresh && fresh % 5 === 0) await io.save();
      }
      if (io.stopped()) { await io.save(); return base; }
      if (!r.more) break;
    }
    if (base.like) base.looked = rank; base.logs = logs; base.done = true; base.at = Date.now(); await io.save(); io.tick();
    return base;
  }
  // The top logs with your talents and weapon style. known: how many logs say what they used.
  const alike = (logs, me) => ({ logs: logs.filter(l => C.sameSetup(me, l).ok), known: logs.filter(l => l.tree).length });
  // True when your number for an ability is clearly under the usual range. Rare cooldowns are judged by uses, not by rate.
  const behind = (m, v) => v.share >= .5 && (!v.auto && v.n.med <= 6 ? (m?.n || 0) < Math.floor(v.n.lo) : (m ? (m.n ? m.cpm : m.hpm) : 0) < v.cpm.lo * .95);
  return { alike, behind, summarize, aggregate, heat, opener, goals, collect, metricFor, isConsume, range, ilvl };
})();
if (typeof module !== 'undefined') module.exports = Base;
