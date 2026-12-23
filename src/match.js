/* match.js: finds high-ranked players whose fight, team and gear look like yours. No page code. */
const Match = (() => {
  const C = typeof Core !== 'undefined' ? Core : require('./core.js');
  const LIMITS = { comp: { similar: .7, close: .85 }, gear: { similar: 3, close: 1.5 } };
  const players = d => { const r = d?.data?.playerDetails || d?.playerDetails || {}, m = new Map(); for (const l of Object.values(r)) if (Array.isArray(l)) for (const p of l) m.set(p.id, p); return [...m.values()]; };
  const specOf = p => p.specs?.[0]?.spec || (typeof p.specs?.[0] === 'string' ? p.specs[0] : '');
  const count = l => l.reduce((o, k) => (o[k] = (o[k] || 0) + 1, o), {});
  function overlap(a, b) { const n = Math.max(a.length, b.length); if (!n) return 0; const x = count(a), y = count(b); return Object.keys(x).reduce((s, k) => s + Math.min(x[k], y[k] || 0), 0) / n; }

  // Everything needed from one fight: who was there, and one player's gear.
  function read(details, who) {
    const all = players(details), me = all.find(p => p.id === who.id) || (l => l.length === 1 ? l[0] : null)(all.filter(p => p.name === who.name))
      || (l => l.length === 1 ? l[0] : null)(all.filter(p => p.type === who.cls && specOf(p) === who.spec));   // hidden name, but the only one of that spec
    if (!me) return null;
    const ci = Array.isArray(me.combatantInfo) ? {} : me.combatantInfo || {}, gear = (ci.gear || []).map((g, i) => ({ ...g, slot: g.slot ?? i })).filter(g => g.id > 0 && g.slot !== 3 && g.slot !== 18);
    const lv = gear.filter(g => g.itemLevel > 1);
    return { id: me.id, name: me.name, classes: all.map(p => p.type), specs: all.map(p => p.type + '|' + specOf(p)), tree: C.treeOf(ci.talentTree), hands: C.handsOf(ci.gear), gear, ilvl: lv.length ? lv.reduce((s, g) => s + g.itemLevel, 0) / lv.length : null };
  }

  // Half from classes, half from exact specs, so a Fury and an Arms warrior count as partly alike.
  const comp = (a, b) => (overlap(a.classes, b.classes) + overlap(a.specs, b.specs)) / 2;
  function compDiff(a, b) {
    const x = count(a.classes), y = count(b.classes);
    return [...new Set([...Object.keys(x), ...Object.keys(y)])].map(k => ({ cls: k, d: (y[k] || 0) - (x[k] || 0) })).filter(z => z.d).sort((p, q) => Math.abs(q.d) - Math.abs(p.d));
  }
  function gear(a, b) {
    if (!a.gear.length || !b.gear.length) return null;
    const left = b.gear.map(g => g.id); let same = 0;                    // a ring counts as shared on either finger
    for (const g of a.gear) { const i = left.indexOf(g.id); if (i >= 0) { left.splice(i, 1); same++; } }
    const weapon = p => p.gear.find(g => g.slot === 15), ranged = p => p.gear.find(g => g.slot === 17);
    return { same, of: a.gear.length, ilvl: a.ilvl != null && b.ilvl != null ? b.ilvl - a.ilvl : null, weapons: [weapon, ranged].filter(f => f(a) && f(b)).every(f => f(a).id === f(b).id), other: [weapon, ranged].filter(f => f(b) && f(a)?.id !== f(b).id).map(f => f(b).name || 'a different weapon') };
  }
  const timeOk = (a, b, tol) => !tol || Math.abs(b - a) / a <= tol;
  function judge(me, them, opt) {
    const c = comp(me, them), g = gear(me, them); let miss = 0;
    if (opt.comp) miss += Math.max(0, LIMITS.comp[opt.comp] - c) * 3;
    if (opt.gear) {
      if (!g || g.ilvl == null) miss += 5;
      else { miss += Math.max(0, Math.abs(g.ilvl) - LIMITS.gear[opt.gear]) / 3; if (opt.gear === 'close') miss += Math.max(0, 1 / 3 - g.same / g.of) * 3; }
    }
    // Setup counts most: a different weapon style or talents mean a different rotation. Skipped only when your own log doesn't have it.
    const s = C.sameSetup(me, them);
    if (opt.talents != null && opt.talents !== '' && me.tree) miss += s.gap == null ? 5 : Math.max(0, s.gap - opt.talents);
    if (opt.hands && me.hands && s.hands !== true) miss += 6;
    return { setup: { ...s, theirs: them.hands }, comp: c, diff: compDiff(me, them), gear: g, miss, ok: miss < 1e-9 };
  }

  const fresh = () => ({ page: 0, more: true, queue: [], ranked: 0, inTime: 0, opened: 0, skipped: 0, hits: [], near: [], done: false });
  /* Works down the rankings, best DPS first. Stops at `want` matches or after opening `budget` logs; call again to keep looking.
     me: { code, fight, name, dur, info }   io: { ranks(page), peek(entry), stopped(), tick() } */
  async function search(st, me, opt, io, want = 8, budget = 40) {
    const goal = st.hits.length + want, stopAt = st.opened + budget; let pages = 0;
    while (st.hits.length < goal && st.opened < stopAt && !io.stopped()) {
      if (!st.queue.length) {
        if (!st.more) { st.done = true; break; }
        if (++pages > 10) break;
        const r = await io.ranks(st.page + 1); st.page++; st.more = r.more; st.ranked += r.rankings.length;
        const l = r.rankings.filter(e => timeOk(me.dur, e.dur, opt.time) && !(e.code.replace(/^a:/, '') === me.code.replace(/^a:/, '') && e.fight === me.fight && (e.name === me.name || Math.abs(e.amount - me.dps) < 1)) && e.name !== me.name);
        st.inTime += l.length; st.queue.push(...l); io.tick(); continue;
      }
      const e = st.queue[0]; let them;
      try { them = await io.peek(e); } catch (x) { if (x.limited || x.signIn || x.offline) throw x; }       // private or unreadable: move on
      st.queue.shift(); st.opened++;
      if (!them) { st.skipped++; io.tick(); continue; }
      const r = { ...e, id: them.id, ilvl: them.ilvl, ...judge(me.info, them, opt) };
      if (r.ok) st.hits.push(r); else { st.near.push(r); st.near.sort((a, b) => a.miss - b.miss || b.amount - a.amount); st.near.length = Math.min(5, st.near.length); }
      io.tick();
    }
    if (!st.queue.length && !st.more) st.done = true;
    return st;
  }
  return { LIMITS, players, read, comp, compDiff, gear, judge, fresh, search };
})();
if (typeof module !== 'undefined') module.exports = Match;
