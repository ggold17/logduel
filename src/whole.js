/* whole.js: two players over every boss in one report, added up. No page code. */
const Whole = (() => {
  const C = typeof Core !== 'undefined' ? Core : require('./core.js'), R = typeof Rotation !== 'undefined' ? Rotation : require('./rotation.js'), CL = typeof Classes !== 'undefined' ? Classes : require('./classes.js');
  const DROP = new Set(['fight', 'isAoE', 'versatility', 'avoidance', 'itemLevel', 'mapID', 'facing', 'spellPower', 'armor', 'absorb']);   // nothing here uses these
  const slim = (l, keep) => l && l.map(e => { const o = {}; for (const k in e) if (!DROP.has(k) || k === keep && e[k]) o[k] = e[k]; return o; });

  // Both players' data for one fight, with what they share stored once. unpack turns it back into two ordinary logs.
  function pack([a, b]) {
    const both = (x, y, id) => [...new Map([...x, ...y].map(e => [e[id], e])).values()], side = r => ({ playerId: r.playerId, spec: r.spec, details: r.details, buffs: r.buffs, info: r.info, casts: slim(r.casts, 'spellPower'), damage: slim(r.damage), taken: slim(r.taken), ...(r.heals ? { heals: slim(r.heals), hurt: r.hurt, given: r.given, fallen: r.fallen } : {}) });
    return { report: { ...a.report, masterData: { abilities: both(a.report.masterData.abilities, b.report.masterData.abilities, 'gameID'), actors: both(a.report.masterData.actors, b.report.masterData.actors, 'id') } }, fight: a.fight, deaths: a.deaths, debuffs: slim(a.debuffs), foes: slim(a.foes), sides: [side(a), side(b)] };
  }
  const unpack = ({ sides, ...shared }) => sides.map(s => ({ ...shared, ...s }));

  const CAUSES = ['use', 'size', 'crit', 'land'];
  function summary(items) {
    const rows = [], tot = { use: 0, size: 0, crit: 0, land: 0 }, ab = {}, hab = [new Map(), new Map()], crits = [{ n: 0, c: 0 }, { n: 0, c: 0 }], failed = [], wv = [[], []], tips = new Map(); let mod = null, by = null, over = [0, 0], span = 0, idle = [0, 0], dmg = [0, 0];
    for (const it of items) {
      let P, Q, a, b, ex, rot; try { [P, Q] = unpack(it).map(C.normalize); by ||= C.byOf(P, Q); a = C.measure(P, 0, P.dur, by); b = C.measure(Q, 0, Q.dur, by); ex = C.explain(a, b); rot = R.both(P, Q); } catch (e) { failed.push(it.fight?.name || 'a fight'); continue; }
      const s = P.dur / 1000, died = [P, Q].map(p => p.deaths[0] ?? null); rows.push({ id: P.fightId, boss: P.boss, kill: P.kill, dur: P.dur, you: a.dps, them: b.dps, crit: [a.crit, b.crit], died });
      const H = CL.both(P, Q); if (H) mod ||= H; if (H && H === mod) [P, Q].forEach((p, i) => { const w = H.play(p); wv[i].push(w); if (i) return; for (const t of H.advice(p, H.sheet(p), w)) { const id = t.title.replace(/ for .*/, ''), o = tips.get(id); if (o) { o.n++; o.total += (t.dps || 0) * s; o.scored ||= t.dps != null; } else tips.set(id, { title: id, n: 1, total: (t.dps || 0) * s, scored: t.dps != null }); } });
      span += s; for (const k of CAUSES) tot[k] += ex.tot[k] * s;
      for (const r of ex.rows) { const x = ab[r.key] ||= { key: r.key, gap: 0, you: 0, them: 0, use: 0, size: 0, crit: 0, land: 0 }; for (const k of ['gap', 'you', 'them', ...CAUSES]) x[k] += r[k] * s; }
      [[a, rot.a, P], [b, rot.b, Q]].forEach(([m, r, p], i) => {
        crits[i].n += m.critN; crits[i].c += (m.crit || 0) * m.critN; idle[i] += m.idleShare * s; dmg[i] += m.dps * s; over[i] += m.over * s;
        for (const h of R.habits(R.totals(r, 0, p.dur).list)) { const o = hab[i].get(h.id); if (!o) hab[i].set(h.id, { ...h, fights: 1 }); else { o.cost += h.cost; o.n += h.n; o.total += h.total; o.missedAll += h.missedAll; o.lostAll += h.lostAll; o.buildsAll += h.buildsAll; o.ran += h.ran; o.could += h.could; o.fights++; } }
      });
    }
    if (!span) return { rows, failed, span: 0 };
    for (const k of CAUSES) tot[k] /= span; for (const x of Object.values(ab)) for (const k of ['gap', 'you', 'them', ...CAUSES]) x[k] /= span;
    const [x, y] = crits.map(c => ({ critN: c.n, crit: c.n ? c.c / c.n : 0 })), list = m => [...m.values()].map(h => ({ ...h, dps: h.cost / span })).sort((p, q) => q.cost - p.cost);
    return { rows, failed, span, by, over: over.map(v => v / span), tot, dps: dmg.map(d => d / span), idle: idle.map(v => v / span), crit: [x, y], luck: C.critLuck(x, y), abilities: Object.values(ab).sort((p, q) => p.gap - q.gap), habits: hab.map(list), cls: mod?.cls || null, mod: mod ? mod.id || mod.cls : null, play: wv.map(l => mod ? mod.add(l) : null), tips: [...tips.values()].map(t => ({ ...t, dps: t.scored ? t.total / span : null })).sort((p, q) => (q.dps ?? -1) - (p.dps ?? -1) || q.n - p.n) };
  }
  const trim = r => ({ ...r, casts: slim(r.casts, 'spellPower'), damage: slim(r.damage), debuffs: slim(r.debuffs), ...(r.taken ? { taken: slim(r.taken) } : {}), ...(r.heals ? { heals: slim(r.heals) } : {}) });
  return { pack, unpack, trim, summary };
})();
if (typeof module !== 'undefined') module.exports = Whole;
