/* core.js: turns Warcraft Logs responses into numbers. No page code in here, so it can be tested on its own. */
const Core = (() => {
  const CRIT = new Set([2, 5]);                      // crit, blocked crit
  const AVOID = new Set([0, 7, 8, 9, 10, 14]);       // miss, dodge, parry, deflect, immune, full resist
  const AUTO_IDS = new Set([1, 75, 5019]);
  const AUTO_NAMES = new Set(['Melee', 'Attack', 'Auto Shot', 'Shoot']);
  // Abilities that do not use the global cooldown (or queue on the next swing). Used only for the idle-time estimate.
  const OFF_GCD = new Set(['Raptor Strike', 'Heroic Strike', 'Cleave', 'Maul', 'Rapid Fire', 'Blood Fury', 'Berserking',
    'Stoneform', 'Cold Blood', 'Premeditation', 'Vanish', 'Stealth', 'Sprint', 'Evasion', 'Riposte', 'Thistle Tea', 'Restore Energy', 'Nature\'s Swiftness', 'Presence of Mind', 'Arcane Power', 'Combustion',
    'Elemental Mastery', 'Inner Focus', 'Death Wish', 'Bloodrage', 'Recklessness', 'Readiness', 'Healthstone', 'Pummel',
    'Counterspell', 'Feign Death', 'Tiger\'s Fury', 'Divine Favor', 'Judgement', 'Swift Judgement', 'Templar\'s Bulwark', 'Restore Mana']);
  const base = n => String(n).replace(/ \(Rank \d+\)$/, '');      // Forever puts the rank in the name
  const isOffGcd = n => OFF_GCD.has(base(n)) || /potion|rune|trinket|gem$/i.test(n);
  const SLOTS = ['Head', 'Neck', 'Shoulders', 'Shirt', 'Chest', 'Waist', 'Legs', 'Feet', 'Wrists', 'Hands',
    'Ring 1', 'Ring 2', 'Trinket 1', 'Trinket 2', 'Back', 'Main hand', 'Off hand', 'Ranged', 'Tabard'];

  const sum = a => a.reduce((x, y) => x + y, 0);
  const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const gaps = t => t.slice(1).map((x, i) => x - t[i]);

  /* ---- time bands ---- */
  function union(bands) {
    const s = bands.filter(b => b[1] > b[0]).sort((a, b) => a[0] - b[0]), out = [];
    for (const [a, b] of s) { const l = out[out.length - 1]; if (l && a <= l[1]) l[1] = Math.max(l[1], b); else out.push([a, b]); }
    return out;
  }
  const clip = (bands, a, b) => bands.map(([x, y]) => [Math.max(x, a), Math.min(y, b)]).filter(([x, y]) => y > x);
  const length = bands => sum(bands.map(([a, b]) => b - a));
  const inside = (bands, t) => bands.some(([a, b]) => t >= a && t <= b);

  /* What a player is there to do. A healer is measured by healing, everyone else by damage. */
  const HEAL = /^(Paladin\|Holy|Priest\|(Holy|Discipline)|Druid\|Restoration|Shaman\|Restoration)$/, TANK = /^((Paladin|Warrior)\|Protection|Druid\|Guardian)$/;
  const roleOf = (cls, spec) => HEAL.test(cls + '|' + spec) ? 'heal' : TANK.test(cls + '|' + spec) ? 'tank' : 'dps';
  const classes = () => typeof Classes !== 'undefined' ? Classes : require('./classes.js');      // looked up late, because the class files use this one
  // Two healers are compared by healing. Any other pair is compared by damage.
  const byOf = (P, Q = P) => P.role === 'heal' && Q.role === 'heal' && P.heals && Q.heals ? 'heal' : 'dmg';

  /* ---- raw responses -> one tidy record per player ---- */
  function parseUrl(text) {
    const s = String(text || '').trim();
    let host = null;
    const h = s.match(/^(?:https?:\/\/)?([a-z.]+\.)?warcraftlogs\.com/i);
    if (h) host = (h[1] || 'www.').slice(0, -1).toLowerCase();
    const m = s.match(/reports\/(?:a:)?([A-Za-z0-9]{8,24})/) || s.match(/^(?:a:)?([A-Za-z0-9]{16})$/);
    if (!m) return null;
    const f = s.match(/[?#&]fight=(\d+|last)/), p = s.match(/[?#&]source=(\d+)/);
    const code = (s.includes('a:' + m[1]) ? 'a:' : '') + m[1];
    return { code, host, fight: f ? (f[1] === 'last' ? 'last' : +f[1]) : null, source: p ? +p[1] : null };
  }

  function sharedEncounters(a, b) {
    const ids = r => new Map(r.fights.filter(f => f.encounterID).map(f => [f.encounterID, f.name]));
    const A = ids(a), B = ids(b);
    return [...A].filter(([id]) => B.has(id)).map(([id, name]) => ({ id, name }));
  }

  // The best attempt to start from: a kill if there is one, otherwise the longest pull.
  function bestAttempt(report, encounterID) {
    const f = report.fights.filter(x => x.encounterID === encounterID);
    const kills = f.filter(x => x.kill);
    return (kills.length ? kills[kills.length - 1] : f.sort((x, y) => (y.endTime - y.startTime) - (x.endTime - x.startTime))[0]) || null;
  }

  function findDetails(pd, id) {
    const root = pd?.data?.playerDetails || pd?.playerDetails || {};
    for (const role of Object.values(root)) if (Array.isArray(role)) { const p = role.find(x => x.id === id); if (p) return p; }
    return null;
  }

  /* Setup: talents and what's in each hand. Forever lists talents as [{id, rank}] with no names.
     Logs don't say whether a weapon is two-handed, so a main hand weapon with an empty off hand counts as one. */
  const SETUP = 3;                                       // up to this many talent points apart still counts as the same setup
  const treeOf = l => { const o = {}; for (const t of Array.isArray(l) ? l : []) if (t?.id > 0 && (t.rank ?? 1) > 0) o[t.id] = (o[t.id] || 0) + (t.rank ?? 1); return Object.keys(o).length ? o : null; };
  function talentGap(a, b) {                             // points you'd have to move to get from one to the other
    if (!a || !b) return null; let more = 0, less = 0;
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = (b[k] || 0) - (a[k] || 0); if (d > 0) more += d; else less -= d; }
    return Math.max(more, less);
  }
  function handsOf(l) {
    const at = s => (l || []).find((g, i) => g && (g.slot ?? i) === s && g.id > 0), off = at(16);
    if (!at(15)) return null; if (!off) return 'two'; return /shield/i.test(off.icon || '') ? 'shield' : /misc|book|orb|offhand|lantern/i.test(off.icon || '') ? 'held' : 'dual';
  }
  const HANDS = { two: 'a two-handed weapon', dual: 'two weapons', shield: 'a shield', held: 'an off-hand item' };
  function sameSetup(a, b, limit = SETUP) { const gap = talentGap(a.tree, b.tree), hands = a.hands && b.hands ? a.hands === b.hands : null; return { gap, hands, ok: gap != null && gap <= limit && hands !== false }; }

  function normalize(raw) {
    const { report, fight, playerId } = raw;
    const start = fight.startTime, dur = fight.endTime - start;
    const actors = new Map(report.masterData.actors.map(a => [a.id, a]));
    const abil = new Map(report.masterData.abilities.map(a => [a.gameID, a]));
    const player = actors.get(playerId) || { id: playerId, name: 'Player ' + playerId };
    const abOf = e => {
      const id = e.abilityGameID ?? e.ability?.guid;
      const a = abil.get(id) || (e.ability ? { name: e.ability.name, icon: e.ability.abilityIcon, type: e.ability.type } : null);
      return { id, name: a?.name || (id === 1 ? 'Melee' : 'Spell ' + id), icon: a?.icon || null, phys: String(a?.type) === '1' };
    };
    const petName = e => e.sourceID != null && e.sourceID !== playerId ? (actors.get(e.sourceID)?.name || 'Pet') : null;
    const T = t => t - start;
    const icons = {};
    const tag = e => { const a = abOf(e), pet = petName(e); const key = pet ? 'Pet: ' + a.name : a.name; if (a.icon) icons[key] = a.icon; return { ...a, key, pet: !!pet }; };

    const spot = (e, who) => typeof e.x === 'number' && (e.resourceActor === 2 ? e.targetID : e.sourceID) === who;      // positions are in hundredths of a yard
    const health = e => e.resourceActor === 2 && e.maxHitPoints > 0 ? e.hitPoints / e.maxHitPoints : null;       // of whoever was hit or healed, just after
    const casts = [], pending = new Map(), stopped = [];
    for (const e of [...raw.casts].sort((x, y) => x.timestamp - y.timestamp)) {
      if (e.fake) continue;
      const a = tag(e);
      const auto = AUTO_IDS.has(a.id) || AUTO_NAMES.has(a.name);
      // Starting or finishing anything else means the cast bar before it was given up.
      if (!a.pet && !auto && !isOffGcd(a.name) && (e.type === 'begincast' || e.type === 'cast')) for (const [k, b] of pending) if (!/^Pet: /.test(k) && !AUTO_NAMES.has(k) && (k !== a.key || e.type === 'begincast')) { stopped.push({ key: k, begin: b }); pending.delete(k); }
      if (e.type === 'begincast') { pending.set(a.key, T(e.timestamp)); continue; }
      if (e.type !== 'cast') continue;
      const b = pending.get(a.key); pending.delete(a.key);
      const t = T(e.timestamp);
      const mana = (e.classResources || []).find(r => r.type === 0 && r.max > 0), mine = !a.pet && (e.resourceActor ?? 1) === 1, pool = mine && (e.classResources || []).find(r => r.type === 3 && r.max > 0), pts = mine && (e.classResources || []).find(r => r.type === 4), tenth = pool?.max > 300 ? 10 : 1;
      casts.push({
        t, begin: b != null && t - b < 12000 ? b : t, key: a.key, id: a.id, pet: a.pet,
        auto: AUTO_IDS.has(a.id) || AUTO_NAMES.has(a.name),
        target: e.targetID != null && e.targetID > 0 ? actors.get(e.targetID)?.name || null : null, ...(e.targetID > 0 && !a.pet ? { tid: e.targetID } : {}), ...(spot(e, playerId) ? { x: e.x / 100, y: e.y / 100 } : {}),
        mana: mana && !a.pet && (e.resourceActor ?? 1) === 1 ? mana.amount / mana.max : null, ap: !a.pet && (e.resourceActor ?? 1) === 1 && e.attackPower || null, ...(mine && e.spellPower > 0 ? { sp: e.spellPower } : {}), ...(mine && mana?.cost > 0 ? { cost: mana.cost } : {}),
        // Energy and combo points just before the cast. Points are only logged on finishers.
        ...(pool ? { energy: { now: pool.amount / tenth, max: pool.max / tenth } } : {}), ...(pts ? { cp: pts.amount } : {})
      });
    }
    const dmg = raw.damage.filter(e => e.type === 'damage' && !e.targetIsFriendly).map(e => {
      const a = tag(e);
      return { t: T(e.timestamp), key: a.key, id: a.id, pet: a.pet, ...(a.phys ? { phys: true } : {}), tid: e.targetID, amt: (e.amount || 0) + (e.absorbed || 0), hit: e.hitType, tick: !!e.tick, raw: e.unmitigatedAmount || null,
        crit: CRIT.has(e.hitType), miss: AVOID.has(e.hitType) && !(e.amount || e.absorbed), target: actors.get(e.targetID)?.name || 'Unknown', ...(health(e) != null ? { hp: health(e), boss: actors.get(e.targetID)?.subType === 'Boss' } : {}) };
    }).sort((x, y) => x.t - y.t);
    // Your healing, with shields counted as they absorb. amt is what was needed and over is what was wasted. Only loaded for classes that heal.
    const heals = raw.heals && raw.heals.filter(e => e.type === 'heal' || e.type === 'absorbed').map(e => {
      const a = tag(e);
      return { t: T(e.timestamp), key: a.key, id: a.id, pet: a.pet, amt: (e.amount || 0) + (e.type === 'heal' ? e.absorbed || 0 : 0), over: e.overheal || 0, hit: e.hitType, tick: !!e.tick, crit: CRIT.has(e.hitType), miss: false, shield: e.type === 'absorbed', target: actors.get(e.targetID)?.name || 'Someone', tid: e.targetID };
    }).sort((x, y) => x.t - y.t);

    // Where you stood and what was going on. foes and taken are missing from files saved before 23 December 2026.
    const pos = [...raw.casts, ...(raw.taken || [])].filter(e => spot(e, playerId)).map(e => ({ t: T(e.timestamp), x: e.x / 100, y: e.y / 100 })).sort((x, y) => x.t - y.t);
    const foePos = [...raw.damage, ...(raw.foes || [])].filter(e => typeof e.x === 'number').map(e => ({ t: T(e.timestamp), id: e.resourceActor === 2 ? e.targetID : e.sourceID, x: e.x / 100, y: e.y / 100 })).filter(e => e.id !== playerId).sort((x, y) => x.t - y.t);
    const foes = raw.foes && raw.foes.filter(e => (e.type === 'cast' || e.type === 'begincast') && abOf(e).id !== 1 && abOf(e).name !== 'Melee').map(e => ({ t: T(e.timestamp), start: e.type === 'begincast', key: abOf(e).name, by: actors.get(e.sourceID)?.name || 'Enemy' }));
    const taken = raw.taken && raw.taken.filter(e => e.type === 'damage').map(e => ({ t: T(e.timestamp), key: abOf(e).name, amt: (e.amount || 0) + (e.absorbed || 0), tick: !!e.tick, melee: abOf(e).id === 1, hit: e.hitType, blk: e.blocked || 0, abs: e.absorbed || 0, hp: health(e), max: e.resourceActor === 2 ? e.maxHitPoints || null : null, by: actors.get(e.sourceID)?.name || 'Enemy' })).sort((x, y) => x.t - y.t);

    const buffs = {};
    for (const a of raw.buffs?.data?.auras || raw.buffs?.auras || []) {
      const b = buffs[a.name] ||= { bands: [], ids: [] };
      b.ids.push(a.guid); if (a.abilityIcon) icons[a.name] ||= a.abilityIcon;
      b.bands.push(...(a.bands || []).map(x => [Math.max(0, T(x.startTime)), Math.min(dur, T(x.endTime))]));
    }
    const info = raw.info[0] || {};
    const pull = new Set();
    for (const a of info.auras || []) {
      const n = a.name || abil.get(a.ability)?.name; if (!n) continue;
      pull.add(n); if (a.icon) icons[n] ||= a.icon;
      if (!buffs[n]) buffs[n] = { bands: [], ids: [a.ability], pullOnly: true };
    }
    for (const [n, b] of Object.entries(buffs)) { b.bands = union(b.bands); if (b.bands[0]?.[0] <= 100) pull.add(n); }

    // Debuffs on the boss: yours, and from the whole raid.
    const enemy = new Set((fight.enemyNPCs || []).map(n => n.id));
    let bosses = new Set([...enemy].filter(id => actors.get(id)?.subType === 'Boss'));
    if (!bosses.size) {
      const by = {}; for (const e of raw.damage) if (enemy.has(e.targetID)) by[e.targetID] = (by[e.targetID] || 0) + (e.amount || 0);
      const top = Object.entries(by).sort((x, y) => y[1] - x[1])[0]; if (top) bosses = new Set([+top[0]]);
    }
    const open = new Map(), debuffs = {};
    const put = (e, a, b) => {
      const n = abOf(e), d = debuffs[n.name] ||= { own: [], all: [] };
      if (n.icon) icons[n.name] ||= n.icon;
      d.all.push([a, b]); if (e.sourceID === playerId || actors.get(e.sourceID)?.petOwner === playerId) d.own.push([a, b]);
    };
    const seen = new Set();
    for (const e of [...raw.debuffs].sort((x, y) => x.timestamp - y.timestamp)) {
      if (!bosses.has(e.targetID)) continue;
      const k = [e.abilityGameID ?? e.ability?.guid, e.sourceID, e.targetID, e.targetInstance || 0].join();
      if (e.type === 'removedebuff') {
        if (open.has(k)) { const o = open.get(k); put(o.e, o.t, T(e.timestamp)); open.delete(k); }
        else if (!seen.has(k)) put(e, 0, T(e.timestamp));               // was already up at the pull
      } else if (/debuff/.test(e.type) && !open.has(k)) open.set(k, { e, t: e.type === 'applydebuff' || seen.has(k) ? T(e.timestamp) : 0 });
      seen.add(k);
    }
    for (const { e, t } of open.values()) put(e, t, dur);
    for (const d of Object.values(debuffs)) { d.own = union(d.own); d.all = union(d.all); }

    const det = raw.details || {}, ci = Array.isArray(det.combatantInfo) ? {} : det.combatantInfo || {};
    const gear = [];
    const named = new Map((ci.gear || []).map(g => [g.slot, g]));
    (info.gear || ci.gear || []).forEach((g, i) => {
      const slot = g.slot ?? i, n = named.get(slot) || {};
      if (!(g.id > 0) || slot === 3 || slot === 18) return;
      gear[slot] = {
        slot, id: g.id, name: n.name || g.name || 'Item ' + g.id, ilvl: g.itemLevel ?? n.itemLevel ?? null, quality: g.quality ?? n.quality,
        enchant: (g.permanentEnchant ?? n.permanentEnchant) ? n.permanentEnchantName || 'Enchant ' + (g.permanentEnchant ?? n.permanentEnchant) : null,
        temp: (g.temporaryEnchant ?? n.temporaryEnchant) ? n.temporaryEnchantName || 'Temporary enchant ' + (g.temporaryEnchant ?? n.temporaryEnchant) : null,
        gems: (g.gems || n.gems || []).length
      };
    });
    const stats = {};
    for (const [label, ...keys] of [['Agility', 'agility'], ['Strength', 'strength'], ['Stamina', 'stamina'], ['Intellect', 'intellect'], ['Spirit', 'spirit'],
      ['Attack power', 'attackPower', 'Attack Power'], ['Crit (melee)', 'critMelee'], ['Crit (ranged)', 'critRanged'], ['Crit (spell)', 'critSpell'],
      ['Hit (melee)', 'hitMelee'], ['Hit (ranged)', 'hitRanged'], ['Hit (spell)', 'hitSpell'], ['Haste (melee)', 'hasteMelee'], ['Haste (ranged)', 'hasteRanged'], ['Armor', 'armor']]) {
      for (const k of keys) if (typeof info[k] === 'number') { stats[label] = info[k]; break; }
    }
    if (!Object.keys(stats).length) for (const [k, v] of Object.entries(ci.stats || {})) stats[k] = typeof v === 'object' ? v.max ?? v.min : v;

    const phases = [], names = new Map((report.phases || []).find(p => p.encounterID === fight.encounterID)?.phases?.map(p => [p.id, p.name]) || []);
    (fight.phaseTransitions || []).forEach((p, i, all) => phases.push({ id: p.id, name: names.get(p.id) || 'Phase ' + p.id, a: Math.max(0, T(p.startTime)), b: all[i + 1] ? T(all[i + 1].startTime) : dur }));

    const spec = det.specs?.[0]?.spec || (typeof det.specs?.[0] === 'string' ? det.specs[0] : null) || raw.spec || '';
    const p = {
      code: report.code, title: report.title, date: report.startTime + start, fightId: fight.id, boss: fight.name, encounterID: fight.encounterID, kill: !!fight.kill, dur,
      playerId, name: player.name, cls: player.subType || det.type || '', spec,
      pos, foePos, foes, taken, targets: raw.damage.map(e => ({ t: T(e.timestamp), id: e.targetID, n: e.targetInstance || 0, boss: actors.get(e.targetID)?.subType === 'Boss' })), tree: treeOf(info.talentTree) || treeOf(ci.talentTree), hands: handsOf(info.gear) || handsOf(ci.gear), casts, stopped, dmg, ...(heals ? { heals } : {}), hurt: raw.hurt || null, given: (raw.given || []).map(g => ({ ...g, name: actors.get(g.to)?.name || 'Someone', key: abil.get(g.ability)?.name || g.key || '' })),
      fallen: raw.fallen ? raw.fallen.map(f => ({ ...f, t: T(f.t), name: actors.get(f.id)?.name || 'Someone' })) : null, buffs, pull: [...pull], debuffs, gear, stats, icons, phases,
      talents: (info.talents || ci.talents || []).map(t => ({ name: t.name, id: t.id ?? t.guid })),
      deaths: raw.deaths.filter(e => e.targetID === playerId && (!e.type || e.type === 'death')).map(e => T(e.timestamp))
    };
    p.role = classes().of(p)?.role || roleOf(p.cls, p.spec); return p;
  }

  /* ---- numbers for one player in one time window ---- */
  const gcdOf = p => p.cls === 'Rogue' || p.cls === 'Druid' && /feral/i.test(p.spec) && p.buffs['Cat Form'] ? 1000 : 1500;
  /* The longest a swing can take while you're in reach, in ms. A log calls both weapons' swings Melee and doesn't say which hand it was. Two weapons on
     their own timers make an uneven beat, so an average gap says nothing: only a stretch longer than the faster weapon needs, with no haste at all, proves
     that swings went missing. dual: whether two weapons are in play. */
  const TOLERANCE = 300;
  function swingLimit(p) {
    const W = typeof Weapons !== 'undefined' ? Weapons : require('./weapons.js'), dual = p.hands === 'dual' || p.hands == null && p.cls === 'Rogue', form = p.cls === 'Druid';      // a Druid's forms have their own speed
    const l = (dual ? [15, 16] : [15]).map(i => W[p.gear?.[i]?.id]?.[2]).filter(Boolean); return { dual, ms: form ? null : l.length ? Math.min(...l) * 1000 + TOLERANCE : dual ? 2900 + TOLERANCE : null };
  }
  /* When the fighting stopped. A log can run on for several seconds after the last enemy is beaten. If you did nothing and no enemy cast anything in that
     time, nobody was fighting, so it isn't held against you. Needs the enemies' casts, because without them it could just as well be you standing still. */
  function over(p) {
    if (!p.foes?.length) return p.dur; let last = 0; for (const l of [p.foes, p.dmg.filter(e => !e.tick && !e.pet), p.casts.filter(c => !c.pet), (p.heals || []).filter(e => !e.tick)]) for (const e of l) if (e.t > last) last = e.t;
    return p.dur - last > 4000 ? last + 500 : p.dur;
  }
  const onEnergy = p => gcdOf(p) === 1000;               // these players wait for energy, so a pause between casts isn't a mistake by itself
  function measure(p, a, b, by = byOf(p)) {
    const GCD = gcdOf(p);
    b = Math.min(b, p.dur); const span = Math.max(1, b - a), min = span / 60000, sec = span / 1000;
    const inW = e => e.t >= a && e.t <= b;
    const abilities = {};
    const get = k => abilities[k] ||= { key: k, dmg: 0, attempts: 0, landed: 0, crits: 0, misses: 0, ticks: 0, critDmg: 0, over: 0, critOver: 0, casts: [], ids: new Set(), max: 0 };
    const own1 = classes().of(p), all = p.dmg.filter(inW), dmg = by === 'heal' ? p.heals.filter(inW) : all, casts = p.casts.filter(inW);
    for (const e of dmg) {
      const x = get(e.key); x.dmg += e.amt; x.attempts++; x.ids.add(e.id); x.max = Math.max(x.max, e.amt);
      if (e.miss) x.misses++; else x.landed++;
      if (e.crit) { x.crits++; x.critDmg += e.amt; x.critOver += e.over || 0; } x.over += e.over || 0;
      if (e.tick) x.ticks++;
    }
    for (const c of casts) { const x = get(c.key); x.casts.push(c.t); x.ids.add(c.id); x.auto = c.auto; x.pet = c.pet; }
    const own = casts.filter(c => !c.pet && !c.auto);
    for (const x of Object.values(abilities)) {
      x.dps = x.dmg / sec; x.crit = x.landed ? x.crits / x.landed : null; x.avg = x.landed ? x.dmg / x.landed : 0;
      x.cpm = x.casts.length / min; x.first = x.casts[0] ?? null; x.gap = median(gaps(x.casts));
      x.auto ??= AUTO_NAMES.has(x.key); if (own1?.passive?.(base(x.key))) x.passive = true;
      const next = {}; own.forEach((c, i) => { if (c.key === x.key && own[i + 1]) next[own[i + 1].key] = (next[own[i + 1].key] || 0) + 1; });
      const top = Object.entries(next).sort((m, n) => n[1] - m[1])[0];
      x.next = top ? { key: top[0], share: top[1] / sum(Object.values(next)) } : null;
    }
    // Idle estimate: time not covered by a 1.5 s global cooldown or a cast bar.
    const zones = own1?.zones?.(p) || [];      // time out of shooting range, where a Hunter can't cast
    const busy = union([...own.filter(c => !isOffGcd(c.key)).map(c => [c.begin, Math.max(c.begin + GCD, c.t)]), ...zones.map(z => [z.a, z.b])].map(([x, y]) => [Math.max(a, x), Math.min(b, y)]));
    const holes = []; let at = a; for (const [x, y] of [...busy, [b, b]]) { if (x - at >= GCD) holes.push([at, x]); at = Math.max(at, y); }
    const idle = span - length(busy);

    const buffs = {};
    for (const [n, v] of Object.entries(p.buffs)) {
      const bands = clip(v.bands, a, b), up = length(bands) / span;
      const inB = bands.length && up > 0.005 && up < 0.7 ? sum(dmg.filter(e => inside(bands, e.t)).map(e => e.amt)) : null;
      buffs[n] = { up, count: bands.length, bands, pull: p.pull.includes(n), pullOnly: !!v.pullOnly, inB };
    }
    const total = sum(dmg.map(e => e.amt));
    for (const v of Object.values(buffs)) v.share = v.inB != null && total ? v.inB / total : null;
    const debuffs = {};
    for (const [n, v] of Object.entries(p.debuffs)) debuffs[n] = { own: length(clip(v.own, a, b)) / span, all: length(clip(v.all, a, b)) / span, ownBands: clip(v.own, a, b), allBands: clip(v.all, a, b) };

    const direct = dmg.filter(e => !e.miss && !e.tick);   // ticks usually can't crit, so they would hide the real rate
    const targets = {}; for (const e of dmg) targets[e.target] = (targets[e.target] || 0) + e.amt;
    const autos = {};
    for (const k of ['Auto Shot', 'Shoot', 'Melee']) {
      const t = all.filter(e => e.key === k).map(e => e.t); if (t.length < 2) continue;
      const g = gaps(t), m = median(g), lim = k === 'Melee' ? swingLimit(p) : null;
      autos[k] = { n: t.length, perMin: t.length / min, gap: m, ...(lim?.dual ? { dual: true } : {}), late: g.filter(x => x > (lim?.dual ? lim.ms : Math.max(m * 1.35, lim?.ms || 0))).length, longest: Math.max(...g), when: t };
    }
    let swaps = 0;
    if (autos['Auto Shot'] && autos.Melee) { let last; for (const e of dmg) if (e.key === 'Auto Shot' || e.key === 'Melee') { if (last && last !== e.key) swaps++; last = e.key; } }
    const mana = casts.filter(c => c.mana != null).map(c => [c.t, c.mana]);
    const over = sum(dmg.map(e => e.over || 0));
    return { a, b, by, span, min, total, over: total + over ? over / (total + over) : 0, dps: total / sec, abilities, casts, own, castsPerMin: own.length / min, idle, idleShare: idle / span,
      holes: holes.sort((x, y) => (y[1] - y[0]) - (x[1] - x[0])), buffs, debuffs, targets, autos, swaps: swaps / min, mana,
      crit: direct.length ? direct.filter(e => e.crit).length / direct.length : 0, critN: direct.length, deaths: p.deaths.filter(t => t >= a && t <= b),
      cumulative: (() => { let s = 0; return dmg.map(e => [e.t, s += e.amt]); })() };
  }

  /* ---- why is the damage different? ----
     Each ability's DPS = attempts per second x share that land x size of a non-crit hit x crit bonus.
     For healing, the share that lands is the share that wasn't overhealing, and sizes are before overhealing.
     The logarithmic mean splits the gap between those four so that the parts add up exactly to the whole. */
  const L = (x, y) => Math.abs(x - y) < 1e-9 ? x : (x - y) / Math.log(x / y);
  function factors(x, other, sec) {
    const whole = v => v.dmg + v.over, crit = v => v.critDmg + v.critOver;
    const nonN = x.landed - x.crits, all = whole(x), avg = x.landed ? all / x.landed : 0;
    const critAvg = x.crits ? crit(x) / x.crits : 0;
    let normal = nonN > 0 ? (all - crit(x)) / nonN : 0;
    if (!normal) {
      const oN = other.landed - other.crits, m = oN > 0 && other.crits ? (crit(other) / other.crits) / ((whole(other) - crit(other)) / oN) : 2;
      normal = critAvg / (m || 2);
    }
    return [x.attempts / sec, x.landed / x.attempts * (all ? x.dmg / all : 1), normal, normal ? avg / normal : 0];
  }
  function explain(you, them) {
    const keys = new Set([...Object.keys(you.abilities), ...Object.keys(them.abilities)]), rows = [];
    for (const k of keys) {
      const x = you.abilities[k], y = them.abilities[k], dx = x?.dps || 0, dy = y?.dps || 0;
      if (!dx && !dy) continue;
      const r = { key: k, you: dx, them: dy, gap: dx - dy, use: 0, land: 0, size: 0, crit: 0 };
      if (dx && dy) {
        const f = factors(x, y, you.span / 1000), g = factors(y, x, them.span / 1000), w = L(dx, dy);
        [r.use, r.land, r.size, r.crit] = f.map((v, i) => w * Math.log(v / g[i]));
      } else r.use = r.gap;
      rows.push(r);
    }
    const tot = { use: 0, land: 0, size: 0, crit: 0 };
    for (const r of rows) for (const k in tot) tot[k] += r[k];
    return { rows: rows.sort((x, y) => x.gap - y.gap), tot, gap: you.dps - them.dps };
  }

  // Two-proportion z test: is a crit gap bigger than luck would normally give?
  function critLuck(x, y) {
    if (!x.critN || !y.critN) return true;
    const n = x.crit * x.critN + y.crit * y.critN, p = n / (x.critN + y.critN);
    const se = Math.sqrt(p * (1 - p) * (1 / x.critN + 1 / y.critN));
    return !se || Math.abs(x.crit - y.crit) / se < 1.96;
  }

  /* ---- line two cast orders up against each other ---- */
  function align(A, B) {
    const n = A.length, m = B.length, G = -1, W = m + 1, S = new Float64Array((n + 1) * W);
    for (let i = 1; i <= n; i++) S[i * W] = i * G;
    for (let j = 1; j <= m; j++) S[j] = j * G;
    const sc = (a, b) => a.key === b.key ? 3 - Math.min(2.5, Math.abs(a.t - b.t) / 8000) : -1.2 - Math.min(1, Math.abs(a.t - b.t) / 8000);
    for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++)
      S[i * W + j] = Math.max(S[(i - 1) * W + j - 1] + sc(A[i - 1], B[j - 1]), S[(i - 1) * W + j] + G, S[i * W + j - 1] + G);
    const out = []; let i = n, j = m;
    while (i || j) {
      const s = S[i * W + j];
      if (i && j && Math.abs(s - (S[(i - 1) * W + j - 1] + sc(A[i - 1], B[j - 1]))) < 1e-9) { out.push([A[--i], B[--j]]); }
      else if (i && Math.abs(s - (S[(i - 1) * W + j] + G)) < 1e-9) out.push([A[--i], null]);
      else out.push([null, B[--j]]);
    }
    return out.reverse();
  }

  /* ---- plain-language advice ---- */
  const f0 = n => Math.round(n).toLocaleString('en-US'), f1 = n => n.toFixed(1), pct = n => Math.round(n * 100) + '%';
  const clock = ms => { const s = Math.max(0, ms) / 1000; return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); };
  function advise(P, Q, you, them, ex) {
    const todo = [], good = [], notes = [], big = Math.max(3, them.dps * 0.01), who = Q.name, heal = you.by === 'heal';
    const add = (list, o) => list.push(o);
    if (heal) {                                            // more healing isn't better by itself, so only what's clearly wasted is called a mistake
      add(notes, { text: `Healing depends on who got hurt and who else was healing. Read the differences below as differences, not mistakes. The ${classes().of(P)?.tab || 'Rotation'} tab judges what was yours to control.` });
      if (you.over - them.over > .05) add(todo, { tab: 'damage', title: 'Overheal less', text: `${pct(you.over)} of your healing wasn't needed, against ${pct(them.over)} of theirs. Stop a cast when someone else gets there first, or use a smaller heal.` });
    }
    for (const r of ex.rows) {
      const x = you.abilities[r.key], y = them.abilities[r.key], auto = (x || y).auto;
      if (Math.abs(r.use) < big) continue;
      const pas = (x || y).passive, cx = x?.casts.length && !pas ? x.cpm : (x?.attempts || 0) / you.min, cy = y?.casts.length && !pas ? y.cpm : (y?.attempts || 0) / them.min;
      const unit = !pas && (x?.casts.length || y?.casts.length) ? 'casts' : heal ? 'heals' : 'hits';
      const o = { tab: 'casts', impact: r.use, key: r.key };
      if (heal) { if (r.use < 0) add(todo, { ...o, title: `${who} healed more with ${r.key}`, text: `You: ${f1(cx)} ${unit} a minute. ${who}: ${f1(cy)}.` }); else add(good, { ...o, text: `More from ${r.key}: ${f1(cx)} ${unit} a minute against ${f1(cy)}.` }); }
      else if (r.use < 0) {
        if (!x) add(todo, { ...o, title: `Start using ${r.key}`, text: `${who} uses it ${f1(cy)} times a minute. It never shows up in your log.` });
        else if (auto) add(todo, { ...o, title: `Land more ${r.key} attacks`, text: `You made ${f1(x.attempts / you.min)} a minute and ${who} made ${f1(y.attempts / them.min)}. Haste, weapon speed and delayed swings all change this.` });
        else if (Math.abs(cx - cy) < 0.05 * cy) add(todo, { ...o, title: `Get more hits from ${r.key}`, text: `You cast it about as often, but it hit ${f1(x.attempts / you.min)} times a minute against ${f1(y.attempts / them.min)}. Look at targets hit or ticks lost.` });
        else if (pas) add(todo, { ...o, title: `Get more hits from ${r.key}`, text: `It hit ${f1(cx)} times a minute for you and ${f1(cy)} for ${who}. It comes from your swings while the seal is on.` });
        else add(todo, { ...o, title: `Use ${r.key} more often`, text: `You: ${f1(cx)} ${unit} a minute. ${who}: ${f1(cy)}.` });
      } else if (x && y) add(good, { ...o, text: `More ${r.key}: ${f1(cx)} a minute against ${f1(cy)}.` });
      else if (x) add(good, { ...o, text: `${r.key} adds damage that ${who} doesn't have.` });
    }
    for (const [k, y] of Object.entries(them.abilities)) {
      const x = you.abilities[k];
      if (y.pet || y.auto || !y.casts.length || y.casts.length > 6 || y.dmg > 0) continue;       // cooldowns and utility
      if (!x || !x.casts.length) add(todo, { tab: 'casts', key: k, title: `${who} casts ${k}, you don't`, text: `First used at ${clock(y.first)}, ${y.casts.length} time${y.casts.length > 1 ? 's' : ''} in total.` });
      else if (x.casts.length < y.casts.length) add(todo, { tab: 'casts', key: k, title: `Fit in another ${k}`, text: `You used it ${x.casts.length} time${x.casts.length > 1 ? 's' : ''}, ${who} ${y.casts.length}. Your first was at ${clock(x.first)}, theirs at ${clock(y.first)}.` });
      else if (x.first - y.first > 5000) add(todo, { tab: 'casts', key: k, title: `Use ${k} earlier`, text: `Your first was at ${clock(x.first)}. Theirs was at ${clock(y.first)}.` });
    }
    const missing = Object.entries(them.buffs).filter(([n, v]) => v.pull && (v.up > 0.3 || v.pullOnly) && !you.buffs[n]).map(([n]) => n);
    if (missing.length) add(todo, { tab: 'buffs', title: 'Buffs you didn\'t have at the pull', text: missing.slice(0, 8).join(', ') + (missing.length > 8 ? `, and ${missing.length - 8} more` : '') + '.' });
    for (const [n, v] of Object.entries(them.buffs)) {
      if (missing.includes(n) || v.pullOnly) continue; const u = you.buffs[n]?.up || 0;
      if (v.up - u >= 0.2) add(todo, { tab: 'buffs', title: `Get more uptime on ${n}`, text: `You had it ${pct(u)} of the time, ${who} ${pct(v.up)}.` });
    }
    for (const [n, v] of Object.entries(them.debuffs)) { const u = you.debuffs[n]?.own || 0; if (v.own - u >= 0.12) add(todo, { tab: 'buffs', title: `Keep ${n} on the boss`, text: `Yours was up ${pct(u)} of the time, theirs ${pct(v.own)}.` }); }
    const bare = SLOTS.map((s, i) => Q.gear[i]?.enchant && P.gear[i] && !P.gear[i].enchant ? s.toLowerCase() : null).filter(Boolean);
    if (bare.length) add(todo, { tab: 'gear', title: 'Enchant your ' + bare.join(', '), text: `${who} has an enchant there and you don't.` });
    const stone = [15, 16].filter(i => Q.gear[i]?.temp && P.gear[i] && !P.gear[i].temp);
    if (stone.length) add(todo, { tab: 'gear', title: 'Put a stone or oil on your weapon', text: `${who} had ${Q.gear[stone[0]].temp}.` });
    if (!heal && you.idleShare - them.idleShare > 0.04 && !onEnergy(P)) add(todo, { tab: 'casts', title: 'Close the gaps between casts', text: `You pressed nothing for about ${pct(you.idleShare)} of the time, ${who} about ${pct(them.idleShare)}.` + (you.holes[0] ? ` Your longest gap was ${f1((you.holes[0][1] - you.holes[0][0]) / 1000)} s at ${clock(you.holes[0][0])}.` : '') });
    if (you.deaths.length && !them.deaths.length) add(todo, { tab: 'casts', title: 'Stay alive', text: `You died at ${you.deaths.map(clock).join(' and ')}. ${who} didn't die.` });
    const ranks = Object.keys(you.abilities).filter(k => { const x = you.abilities[k], y = them.abilities[k]; return y && !x.auto && !x.pet && x.landed && y.landed && ![...x.ids].some(i => y.ids.has(i)); });
    if (ranks.length) add(todo, { tab: 'damage', title: 'Check your spell ranks', text: `Your ${ranks.join(', ')} ${ranks.length > 1 ? 'have different spell IDs' : 'has a different spell ID'} from theirs. That often means a different rank.` });
    const low = m => m.mana.length ? m.mana.filter(x => x[1] < 0.1).length / m.mana.length : 0;
    if (low(you) - low(them) > 0.08) add(todo, { tab: 'casts', title: 'You ran low on mana', text: `${pct(low(you))} of your casts came with under 10% mana, against ${pct(low(them))} of theirs.` });

    if (P.spec && Q.spec && P.spec !== Q.spec || P.cls !== Q.cls) add(notes, { text: `You're comparing ${P.spec} ${P.cls} with ${Q.spec} ${Q.cls}, so expect different abilities.` });
    const [mp, mq] = [P, Q].map(p => classes().of(p)); if (P.cls === Q.cls && mp?.how && mq?.how && mp !== mq) add(notes, { text: `You ${mp.how[0]} and ${who} ${mq.how[1]}. Those are different ways to play a ${P.cls}, so the checks for your own style are left out here. Compare with someone who plays like you to see them.` });
    if (Math.max(P.dur, Q.dur) / Math.min(P.dur, Q.dur) > 1.2) add(notes, { text: `One fight lasted ${clock(P.dur)} and the other ${clock(Q.dur)}. Shorter fights favour cooldowns, so try the shared length too.` });
    if (P.kill !== Q.kill) add(notes, { text: 'One of these is a kill and the other is a wipe.' });
    const lvl = p => { const g = p.gear.filter(x => x?.ilvl > 1); return g.length ? sum(g.map(x => x.ilvl)) / g.length : null; };
    const la = lvl(P), lb = lvl(Q);
    if (la && lb && Math.abs(la - lb) >= 3) add(notes, { text: `Average item level: you ${f1(la)}, them ${f1(lb)}. Part of the hit size gap is gear.` });
    todo.sort((x, y) => (x.impact ?? 0) - (y.impact ?? 0)); good.sort((x, y) => y.impact - x.impact);
    return { todo, good, notes, ilvl: [la, lb] };
  }

  return { roleOf, byOf, swingLimit, over, gcdOf, onEnergy, SETUP, HANDS, treeOf, talentGap, handsOf, sameSetup, SLOTS, base, isOffGcd, parseUrl, sharedEncounters, bestAttempt, findDetails, normalize, measure, explain, critLuck, align, advise, union, length, clip, median, clock, f0, f1, pct };
})();
if (typeof module !== 'undefined') module.exports = Core;
