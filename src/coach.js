/* coach.js: sets the WeaveCoach addon's record of a fight against the real damage in the log.
   The addon writes one line per instruction: when, what it said, why, what was done, how late, and the state it saw. */
const Coach = (() => {
  // The game's saved file is a Lua table written out as text. This reads just that: tables, strings, numbers, true and false.
  function parse(text) {
    let i = 0; const out = {};
    const ws = () => { for (;;) { while (/\s/.test(text[i] || '')) i++; if (text.startsWith('--', i)) { while (i < text.length && text[i] !== '\n') i++; } else return; } };
    const str = () => { const q = text[i++]; let s = ''; while (i < text.length && text[i] !== q) { if (text[i] === '\\') { const c = text[++i], d = /^\d{1,3}/.exec(text.slice(i, i + 3)); if (d) { s += String.fromCharCode(+d[0]); i += d[0].length; continue; } s += { n: '\n', t: '\t', r: '\r' }[c] ?? c; i++; } else s += text[i++]; } i++; return s; };
    const value = () => { ws(); const c = text[i]; if (c === '{') return table(); if (c === '"' || c === "'") return str(); const m = /^(true|false|nil|-?[\d.]+(?:e[-+]?\d+)?)/i.exec(text.slice(i, i + 40)); if (!m) throw new Error('This file isn\'t one LogDuel can read.'); i += m[0].length; return m[0] === 'true' ? true : m[0] === 'false' ? false : m[0] === 'nil' ? null : +m[0]; };
    const table = () => { i++; const o = {}; let n = 1; for (;;) { ws(); if (text[i] === '}') { i++; break; } if (i >= text.length) throw new Error('The file stops halfway.'); let k; if (text[i] === '[') { i++; k = value(); ws(); i++; ws(); i++; } else { const m = /^([A-Za-z_]\w*)\s*=/.exec(text.slice(i, i + 80)); if (m) { k = m[1]; i += m[0].length; } else k = n++; } o[k] = value(); ws(); if (text[i] === ',' || text[i] === ';') i++; } const ks = Object.keys(o); return ks.length && ks.every((k, j) => +k === j + 1) ? ks.map(k => o[k]) : o; };
    for (;;) { ws(); const m = /^([A-Za-z_]\w*)\s*=/.exec(text.slice(i, i + 80)); if (!m) break; i += m[0].length; out[m[1]] = value(); }
    return out;
  }
  const isFile = t => /^\s*WeaveCoach(Char)?DB\s*=/.test(t);
  function read(text) { const db = parse(text).WeaveCoachDB; if (!db) throw new Error('That\'s the character file. Open the WeaveCoach.lua in the SavedVariables folder right under your account name.'); const list = Array.isArray(db.tracks) ? db.tracks : Object.values(db.tracks || {}); return list.filter(t => t && t.lines); }
  const steps = t => t.lines.split(';').map(l => { const [at, step, why, did, late, raptor, big, arcane, sting, auto, targets] = l.split(','); const n = v => v === '' || v == null ? null : v / 100; return { t: at * 10 - (t.pull || 0) * 1000, step, why, did, late: n(late) || 0, raptor: n(raptor), big: n(big), arcane: n(arcane), sting: n(sting), auto: n(auto), targets: +targets || 1, hit: did === step }; });
  // The same pull: the same boss, about as long, and the same evening when both know the time.
  const same = (t, p) => t.boss === p.encounterID && Math.abs(t.seconds * 1000 - p.dur) < 12000 && (!t.ended || !p.date || t.ended < 1.7e9 || Math.abs(t.ended * 1000 - p.date - p.dur) < 15 * 60000);
  // Each record goes with one pull only, the nearest in time and length.
  function pair(tracks, players) {
    const all = tracks.flatMap(track => players.filter(p => same(track, p)).map(p => ({ track, p, off: Math.abs(track.seconds * 1000 - p.dur) + (track.ended > 1.7e9 && p.date ? Math.abs(track.ended * 1000 - p.date - p.dur) : 0) + (track.kill === !!p.kill ? 0 : 6e4) }))).sort((a, b) => a.off - b.off), out = [];
    for (const x of all) if (!out.some(o => o.track === x.track || o.p === x.p)) out.push(x);
    return out;
  }

  // What each action was worth, put at the moment it was pressed: before armor and crits, so luck stays out. A sting or
  // trap counts whole. Windfury is left out, because nobody chooses it.
  function worth(p) {
    const out = [], casts = p.casts.filter(c => !c.pet), use = new Set();
    for (const c of casts) {
      if (c.key === 'Raptor Strike' || c.auto) continue; const next = casts.find(d => d.key === c.key && d.t > c.t + 100), dot = /Sting|Trap|Volley|Mongoose/.test(c.key);
      let v = 0; for (const e of p.dmg) if (!e.pet && e.key === c.key && !use.has(e) && e.t >= c.t - 60 && e.t < Math.min(next ? next.t : 1e12, c.t + (dot ? 40000 : 2500))) { v += e.raw || e.amt; use.add(e); }
      // A sting renewed early throws away what the old one still had to give.
      if (c.key === 'Serpent Sting') { const old = casts.filter(d => d.key === c.key && d.t < c.t - 100 && d.target === c.target).pop(), left = old ? Math.floor((old.t + 15400 - c.t) / 3000) : 0; if (left > 0) v -= left * v / Math.max(1, p.dmg.filter(e => e.key === c.key && e.tick && e.t > c.t && e.t < c.t + 15500 && (!next || e.t < next.t)).length); }
      if (v > 0) out.push({ t: c.begin ?? c.t, v, key: c.key });
    }
    for (const e of p.dmg) if (!e.pet && !e.tick && /^(Auto Shot|Raptor Strike|Melee)$/.test(e.key)) out.push({ t: e.t, v: e.raw || e.amt, key: e.key });
    return out.sort((a, b) => a.t - b.t);
  }
  const SPAN = 8000; // about one weave: long enough for a choice to show, short enough to still be about it
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length, varc = (a, m) => a.reduce((x, y) => x + (y - m) ** 2, 0) / Math.max(a.length - 1, 1);
  // Two groups' averages and how far apart they are. sure: more than twice what luck alone would do.
  const apart = (a, b, wide = 1) => { if (a.length < 6 || b.length < 6) return null; const x = mean(a), y = mean(b), se = wide * Math.sqrt(varc(a, x) / a.length + varc(b, y) / b.length); return { diff: x - y, se, sure: Math.abs(x - y) > 2 * se }; };
  // fights: [{ track, p }]. Everything is compared within its own fight and with the same number of targets, in DPS.
  function judge(fights) {
    const all = [];
    for (const { track, p } of fights) {
      const w = worth(p), S = steps(track).filter(s => s.t >= 0 && s.t < p.dur - 3000), casts = p.casts.filter(c => !c.pet && !c.auto).flatMap(c => c.key === 'Volley' ? [0, 2000, 4000, 6000].map(x => c.t + x) : [c.begin ?? c.t]).sort((a, b) => a - b); // firing a Volley isn't standing idle
      for (const s of S) { const to = Math.min(s.t + SPAN, p.dur); let v = 0; for (const x of w) if (x.t >= s.t - 50 && x.t < to) v += x.v; s.rate = v / ((to - s.t) / 1000);
        const inside = [s.t, ...casts.filter(c => c > s.t && c < to), to]; s.idle = Math.max(...inside.slice(1).map((c, i) => c - inside[i])) > 4000; s.p = p; s.track = track; s.many = s.targets > 1; }
      for (const many of [false, true]) { const g = S.filter(s => s.many === many && !s.idle); if (g.length < 5) { S.filter(s => s.many === many).forEach(s => { s.skip = true; }); continue; } const m = mean(g.map(s => s.rate)); S.forEach(s => { if (s.many === many) { s.base = m; s.gain = s.rate / m - 1; } }); }
      all.push(...S.filter(s => !s.skip));
    }
    // A fight full of adds would drown out the rest, so every fight counts by share, shown as DPS at your usual level.
    const usual = all.length ? mean(all.map(s => s.base)) : 0; for (const s of all) s.gain *= usual;
    const busy = all.filter(s => !s.idle), by = {};
    for (const s of all) (by[s.step] ||= []).push(s);
    const list = Object.entries(by).map(([step, a]) => { const live = a.filter(s => !s.idle), hit = live.filter(s => s.hit), other = live.filter(s => !s.hit && s.did !== '-'), none = live.filter(s => s.did === '-'), inst = {}; for (const s of a) if (!s.hit) inst[s.did] = (inst[s.did] || 0) + 1;
      return { step, n: a.length, hit: a.filter(s => s.hit).length, late: a.some(s => s.hit) ? mean(a.filter(s => s.hit).map(s => s.late)) : null, instead: Object.entries(inst).sort((x, y) => y[1] - x[1])[0], choice: apart(hit.map(s => s.gain), other.map(s => s.gain)), any: apart(hit.map(s => s.gain), [...other, ...none].map(s => s.gain)) }; }).sort((a, b) => b.n - b.hit - (a.n - a.hit));
    const spots = busy.filter(s => !s.hit).map(s => { const ref = busy.filter(x => x.hit && x.step === s.step && x.many === s.many); return ref.length < 4 ? null : { ...s, beat: s.gain - mean(ref.map(x => x.gain)) }; }).filter(Boolean).sort((a, b) => b.beat - a.beat);
    // The clearest moments: at most two from a fight, and never twice from the same few seconds.
    const pick = list => list.reduce((o, s) => o.length < 5 && o.filter(x => x.p === s.p).length < 2 && !o.some(x => x.p === s.p && Math.abs(x.t - s.t) < SPAN) ? [...o, s] : o, []);
    return { n: all.length, hit: all.filter(s => s.hit).length, idle: all.length - busy.length, total: apart(busy.filter(s => s.hit).map(s => s.gain), busy.filter(s => !s.hit).map(s => s.gain), 2), list, better: pick(spots.filter(s => s.did !== '-' && s.beat > 0)), worse: pick(spots.filter(s => s.beat < 0).reverse()), all };
  }
  return { isFile, parse, read, steps, same, pair, worth, judge, SPAN };
})();
if (typeof module !== 'undefined') module.exports = Coach;
