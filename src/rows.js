/* rows.js: helpers every class review can use. Rows keep each number as two parts, so several fights can be added up. No page code. */
const Rows = (() => {
  const C = typeof Core !== 'undefined' ? Core : require('./core.js'), { pct, f0, f1 } = C, sum = a => a.reduce((x, y) => x + y, 0);
  const plural = (n, w) => `${f0(n)} ${w}${Math.round(n) === 1 ? '' : 's'}`, used = n => n ? `used it ${n === 1 ? 'once' : n + ' times'}` : 'never used it', secs = ms => f1(ms / 1000) + ' s', r3 = v => v == null ? null : +v.toFixed(3);
  // kind 'use': { n, room }, shown as "n of room". kind 'up': { up, of }, shown as a share, or as anything else up / of means.
  const value = (kind, v) => !v ? null : kind === 'use' ? v.room ? v.n / v.room : null : v.of ? v.up / v.of : null;
  const row = (kind, k, name, why, aim, fmt = pct) => ({ kind, k, name, why, fmt, ...(aim ? { aim } : {}), show: w => { const v = w?.[k], x = value(kind, v); return x == null ? null : kind === 'use' ? `${v.n} of ${v.room}` : fmt(x); } });
  // What to say when a number is outside the top players' usual range.
  const more = (title, unit = '') => ({ off: (m, r) => m < r.lo - .03, title, say: (m, r) => `Goal: ${pct(r.med)}${unit}. You: ${pct(m)}.` });
  const less = (title, unit = '') => ({ off: (m, r) => m > r.hi + .04, title, say: (m, r) => `Goal: ${pct(r.med)}${unit}. You: ${pct(m)}.` });
  function pack(rows) {
    const add = l => { const w = l.filter(Boolean); if (!w.length) return null; const o = {}; for (const { k } of rows) { const v = w.map(x => x[k]).filter(Boolean); if (v.length) { o[k] = {}; for (const f of Object.keys(v[0])) o[k][f] = sum(v.map(x => x[f])); } } return o; };
    return { rows, add, slim: w => w && Object.fromEntries(rows.map(r => [r.k, r3(value(r.kind, w[r.k]))])) };
  }
  // How often an ability went unused, less a little slack. What it would have dealt sets the order of the advice.
  const missed = (u, slack = .9) => u ? Math.max(0, Math.floor(u.room * slack) - u.n) : 0;
  const teller = (end, out = []) => ({ out, tell: (dps, title, text, at) => { out.push({ dps, title, text, ...(at?.length ? { at } : {}) }); }, each: v => v / (end / 1000), done: () => out.sort((a, b) => (b.dps ?? -1) - (a.dps ?? -1)) });
  // Something that should happen at a steady beat, such as swings: its usual gap, and every stretch where it stopped. times: when it happened.
  // limit: how long a gap has to be before it counts, for beats that are uneven by nature, such as two weapons.
  function beat(times, end, { late = 1.5, floor = 600, slack = 1500, limit = null } = {}) {
    const l = [...times].sort((a, b) => a - b).filter((t, i, a) => t <= end && (!i || t - a[i - 1] > 100)); if (l.length < 5) return null;
    const g = l.slice(1).map((t, i) => t - l[i]), m = C.median(g.filter(v => v > floor)) || 3000, long = limit || m * late, out = []; if (l[0] > m + slack) out.push([0, l[0] - m]);
    g.forEach((v, i) => { if (v > long) out.push([l[i] + m, v - m]); }); if (end - l[l.length - 1] > long) out.push([l[l.length - 1] + m, end - l[l.length - 1] - m]);
    const lost = sum(out.map(o => o[1])); return { at: l, every: m, out: out.filter(o => o[1] > slack), lost, up: { up: end - lost, of: end } };
  }
  return { row, value, more, less, pack, missed, teller, beat, plural, used, secs, r3 };
})();
if (typeof module !== 'undefined') module.exports = Rows;
