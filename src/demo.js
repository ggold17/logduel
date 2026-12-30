/* demo.js: a made-up raid night. It answers the same questions as Warcraft Logs, so the sample runs through the real code. */
const Demo = (() => {
  const A = { // id: name, icon, cooldown ms, base damage, weapon
    1: ['Melee', 'inv_axe_09', 0, 410], 75: ['Auto Shot', 'inv_weapon_bow_08', 0, 520],
    14266: ['Raptor Strike', 'ability_meleedamage', 6000, 760], 14271: ['Mongoose Bite', 'ability_hunter_swiftstrike', 5000, 480],
    901: ['Strider Kick', 'ability_kick', 10000, 430], 14305: ['Immolation Trap', 'spell_fire_flameshock', 15000, 92], 14268: ['Wing Clip', 'ability_rogue_trip', 0, 60],
    20904: ['Aimed Shot', 'inv_spear_07', 6000, 980], 25294: ['Multi-Shot', 'ability_upgrademoonglaive', 10000, 690], 14290: ['Multi-Shot', 'ability_upgrademoonglaive', 10000, 610],
    14287: ['Arcane Shot', 'ability_impalingbolt', 6000, 400], 25295: ['Serpent Sting', 'ability_hunter_quickshot', 0, 118],
    3045: ['Rapid Fire', 'ability_hunter_runningshot', 180000, 0], 20572: ['Blood Fury', 'racial_orc_berserkerstrength', 120000, 0], 14325: ['Hunter\'s Mark', 'ability_hunter_snipershot', 0, 0],
    17531: ['Major Mana Potion', 'inv_potion_76', 120000, 0], 11597: ['Sunder Armor', 'ability_warrior_sunder', 0, 0], 11722: ['Curse of the Elements', 'spell_shadow_chilltouch', 0, 0],
    25296: ['Aspect of the Hawk', 'spell_nature_ravenform'], 20906: ['Trueshot Aura', 'ability_trueshot'], 25289: ['Battle Shout', 'ability_warrior_battleshout'],
    17538: ['Elixir of the Mongoose', 'inv_potion_32'], 11405: ['Elixir of Greater Strength', 'inv_potion_61'], 24363: ['Greater Mageblood Elixir', 'inv_potion_45'],
    24799: ['Smoked Desert Dumplings', 'inv_misc_food_64'], 9885: ['Mark of the Wild', 'spell_nature_regeneration'], 25359: ['Grace of Air Totem', 'spell_nature_invisibilitytotem'], 902: ['Expose Prey', 'ability_hunter_snipershot']
  };
  const ROSTER = [['Warrior', 'Fury', 'Bloodhowl'], ['Rogue', 'Combat', 'Quickfingers'], ['Mage', 'Fire', 'Emberly'], ['Warlock', 'Destruction', 'Vexara'], ['Shaman', 'Enhancement', 'Stormtusk'], ['Druid', 'Feral', 'Mosspaw']];
  const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const SIDES = {
    SAMPLEYOURS0001: { name: 'Tuskarrow', id: 7, seed: 11, react: 520, power: 1, crit: .235, rf: [31000], bf: [31500], trap: false, kick: .55, multi: 14290, potion: null, sting: .55, swing: 3150,
      buffs: [25296, 20906, 25289, 17538, 9885], title: 'Tuesday pug (sample)', len: 214000 },
    SAMPLETHEIRS001: { name: 'Fernwhisper', id: 12, seed: 29, react: 170, power: 1.055, crit: .272, rf: [6200, 187000], bf: [6500, 127000], trap: true, kick: .95, multi: 25294, potion: 98000, sting: .92, swing: 2850,
      buffs: [25296, 20906, 25289, 17538, 11405, 24363, 24799, 9885, 25359], title: 'Guild clear (sample)', len: 203000 }
  };
  // One hundred made-up top hunters, all a little different.
  const ALL = [25296, 20906, 25289, 17538, 11405, 24363, 24799, 9885, 25359];
  const NAMES1 = ['Ash', 'Bramble', 'Cinder', 'Dusk', 'Elder', 'Frost', 'Grim', 'Hollow', 'Iron', 'Juniper'], NAMES2 = ['arrow', 'fang', 'stride', 'quill', 'claw', 'hoof', 'shade', 'string', 'mane', 'trail'];
  function side(code) {
    if (SIDES[code]) return SIDES[code];
    const i = +code.slice(-3), r = rng(1000 + i), skill = 1 - i / 130, pot = 60000 + r() * 70000, rf = 4500 + r() * 5000, has = (id, p) => r() < p;
    return SIDES[code] = { name: NAMES1[i % 10] + NAMES2[Math.floor(i / 10) % 10], id: 7, seed: 500 + i, react: 110 + r() * 190 + i, power: 1.02 + skill * .13, crit: .25 + skill * .05, rf: [rf, rf + 181000], bf: [rf + 200, rf + 121000], trap: has(0, .93), kick: .85 + r() * .13, multi: 25294,
      potion: has(0, .82) ? pot : null, sting: .82 + r() * .15, swing: 2700 + r() * 250, buffs: ALL.filter((id, k) => r() < [1, .9, .97, .96, .86, .58, .91, .95, .8][k]), title: 'Top log (sample)', len: 165000 + r() * 45000, ench: r, top: true };
  }
  const FIGHTS = s => [
    { id: 2, start: 400000, len: 126000, kill: false }, { id: 3, start: 700000, len: s.len, kill: true }
  ].map(f => ({ id: f.id, name: 'Onyxia', encounterID: 1084, difficulty: 3, size: 40, kill: f.kill, startTime: f.start, endTime: f.start + f.len, fightPercentage: f.kill ? 0 : 38, inProgress: false,
    enemyNPCs: [{ id: 90, gameID: 10184, instanceCount: 1 }], phaseTransitions: [{ id: 1, startTime: f.start }, { id: 2, startTime: f.start + f.len * .34 | 0 }, { id: 3, startTime: f.start + f.len * .66 | 0 }] }));

  function sim(s, f) {
    const R = rng(s.seed + f.id * 7), end = f.endTime - f.startTime, casts = [], damage = [], debuffs = [], exp = [];
    let mana = 1;
    const base = { sourceID: s.id, targetID: 90 }, at = t => f.startTime + Math.round(t);
    const haste = t => (s.rf.some(x => t >= x && t < x + 15000) ? .72 : 1);
    const hit = (id, t, mul = 1, tick) => {
      if (t > end) return; const r = R(), miss = !tick && r < .035, crit = !miss && !tick && R() < s.crit + (id === 14266 || id === 14271 ? .04 : 0);
      const fury = s.bf.some(x => t >= x && t < x + 15000) ? 1.09 : 1;
      damage.push({ timestamp: at(t), type: 'damage', ...base, abilityGameID: id, hitType: miss ? (id === 1 ? 7 : 0) : crit ? 2 : 1, amount: miss ? 0 : Math.round(A[id][3] * mul * s.power * fury * (.9 + R() * .2) * (crit ? (id === 1 || id === 14266 ? 2 : 2.2) : 1)), ...(tick ? { tick: true } : {}) });
    };
    const cast = (id, t, cost, bar = 0) => {
      mana = Math.max(0, Math.min(1, mana - cost));
      if (bar) casts.push({ timestamp: at(t - bar), type: 'begincast', ...base, abilityGameID: id });
      casts.push({ timestamp: at(t), type: 'cast', ...base, abilityGameID: id, resourceActor: 1, classResources: [{ amount: Math.round(mana * 5200), max: 5200, type: 0, cost: Math.round(cost * 5200) }] });
    };
    const deb = (id, a, b, src = s.id) => { debuffs.push({ timestamp: at(a), type: 'applydebuff', sourceID: src, targetID: 90, abilityGameID: id }); if (b < end) debuffs.push({ timestamp: at(b), type: 'removedebuff', sourceID: src, targetID: 90, abilityGameID: id }); };
    deb(14325, 0, end); deb(11597, 5200, end, 30); deb(11722, 3100, end, 31);
    cast(14325, 60, .012);
    // Shoots from range, then walks in for one swing and back out. A sharp player waits for the shots to be used, and is back as they return.
    const cd = {}, ready = (id, t) => t >= (cd[id] || 0), near = [], slow = s.react / 520, walk = () => 900 + R() * s.react;
    let t = 1100 + s.react, sting = 0, bite = false, opened = false;
    while (t < end - 200) {
      mana = Math.min(1, mana + .024);
      let id = null, bar = 0, cost = .02;
      for (const x of s.rf) if (t >= x && !cd['r' + x]) { cd['r' + x] = 1; cast(3045, t, .019); t += 60; }
      for (const x of s.bf) if (t >= x && !cd['b' + x]) { cd['b' + x] = 1; cast(20572, t, 0); t += 60; }
      if (s.potion && t > s.potion && !cd.p) { cd.p = 1; mana = Math.min(1, mana + .34); cast(17531, t, 0); }
      const shots = ready(14287, t) || ready(s.multi, t);
      if (opened && ready(14266, t) && (!shots || R() < slow * .5)) {
        const a = t, hitAt = t + walk(); if (hitAt > end - 300) break; cd[14266] = hitAt + 6000; cast(14266, hitAt, .013); hit(14266, hitAt + 20); if (R() < .55) { bite = true; exp.push([hitAt, Math.min(end, hitAt + 5200)]); }
        const n = bite && ready(14271, hitAt) ? 14271 : s.trap && ready(14305, hitAt) ? 14305 : R() < .75 - slow * .5 ? 14268 : null; if (n === 14271) bite = false;
        if (n) { cast(n, hitAt + 80, .01); cd[n] = hitAt + A[n][2]; if (n === 14305) for (let k = 3000; k <= 15000; k += 3000) hit(n, hitAt + k, 2, true); else hit(n, hitAt + 120); }
        t = Math.max(hitAt + (n ? 1580 : 0), hitAt + walk()); near.push([a, t]); continue;
      }
      if (!opened) { id = 20904; opened = true; bar = 2000; cost = .06; }
      else if (t > sting && R() < s.sting) { id = 25295; cost = .045; }
      else if (ready(14287, t) && mana > .1) { id = 14287; cost = .036; }
      else if (ready(s.multi, t)) { if (mana > .3 && R() < .35) { id = 20904; bar = 2000; cost = .06; } else { id = s.multi; bar = 450; cost = .044; } }
      if (!id) { t += 350 + s.react; continue; }
      const done = t + bar; if (done > end) break;
      cast(id, done, cost, bar); cd[id] = done + A[id][2]; if (id === s.multi || id === 20904) cd[s.multi] = cd[20904] = done + 6000;
      if (id === 25295) { const b = Math.min(end, t + 15000); sting = t + 15000; deb(id, t, b); for (let k = 3000; k <= 15000; k += 3000) hit(id, t + k, 1, true); }
      else hit(id, done + 200);
      t = Math.max(done, t + 1500) + R() * s.react * 1.6;
    }
    // Auto Shot goes off whenever its timer is up and you're in range.
    for (let t = 300 + s.react; t < end;) { const z = near.find(([a, b]) => t > a + 100 && t < b); if (z) { t = z[1] + 200 + R() * s.react; continue; } cast(75, t, 0); hit(75, t + 250); t += (s.swing * .87 + R() * s.react * .9) * haste(t); }
    return { casts, damage, debuffs, exp };
  }
  const memo = {};
  const run = (code, f) => memo[code + f.id] ||= sim(side(code), f);
  const total = (code, f) => run(code, f).damage.reduce((a, e) => a + e.amount, 0);

  const G = (slot, id, name, itemLevel, ench, temp) => ({ slot, id, name, itemLevel, quality: itemLevel > 64 ? 4 : 3, ...(ench ? { permanentEnchant: 900 + slot, permanentEnchantName: ench } : {}), ...(temp ? { temporaryEnchant: 950 + slot, temporaryEnchantName: temp } : {}) });
  const GEAR0 = {
    SAMPLEYOURS0001: [G(0, 16677, 'Beaststalker\'s Cap', 63), G(1, 18404, 'Onyxia Tooth Pendant', 74), G(2, 16679, 'Beaststalker\'s Mantle', 60), G(4, 16674, 'Beaststalker\'s Tunic', 63, '+4 All Stats'), G(5, 16680, 'Beaststalker\'s Belt', 60),
      G(6, 16678, 'Beaststalker\'s Pants', 61), G(7, 16675, 'Beaststalker\'s Boots', 59, 'Greater Agility'), G(8, 16681, 'Beaststalker\'s Bindings', 57), G(9, 16676, 'Beaststalker\'s Gloves', 59), G(10, 13098, 'Painweaver Band', 63), G(11, 12548, 'Magni\'s Will', 58),
      G(12, 13965, 'Blackhand\'s Breadth', 63), G(13, 11815, 'Hand of Justice', 58), G(14, 13340, 'Cape of the Black Baron', 63), G(15, 12784, 'Arcanite Reaper', 63, 'Agility'), G(17, 18738, 'Carapace Spine Crossbow', 61, 'Biznicks 247x128 Accurascope')],
    SAMPLETHEIRS001: [G(0, 16939, 'Dragonstalker\'s Helm', 76, 'Arcanum of Rapidity'), G(1, 18404, 'Onyxia Tooth Pendant', 74), G(2, 16679, 'Beaststalker\'s Mantle', 60), G(4, 16674, 'Beaststalker\'s Tunic', 63, '+4 All Stats'), G(5, 16680, 'Beaststalker\'s Belt', 60),
      G(6, 16678, 'Beaststalker\'s Pants', 61, 'Arcanum of Rapidity'), G(7, 16675, 'Beaststalker\'s Boots', 59, 'Greater Agility'), G(8, 16681, 'Beaststalker\'s Bindings', 57, 'Superior Strength'), G(9, 16676, 'Beaststalker\'s Gloves', 59, 'Superior Agility'), G(10, 13098, 'Painweaver Band', 63), G(11, 12548, 'Magni\'s Will', 58),
      G(12, 13965, 'Blackhand\'s Breadth', 63), G(13, 11815, 'Hand of Justice', 58), G(14, 13340, 'Cape of the Black Baron', 63, 'Lesser Agility'), G(15, 18520, 'Barbarous Blade', 63, 'Agility', 'Dense Sharpening Stone'), G(17, 18738, 'Carapace Spine Crossbow', 61, 'Biznicks 247x128 Accurascope')]
  };

  const GEAR = new Proxy(GEAR0, { get(g, code) {
    if (g[code]) return g[code]; const r = rng(+String(code).slice(-3) + 77), top = GEAR0.SAMPLETHEIRS001;
    const alt = { 1: [18205, 'Eskhandar\'s Collar', 71], 10: [18500, 'Tarnished Elven Ring', 61], 13: [18473, 'Royal Seal of Eldre\'Thalas', 62], 15: [12784, 'Arcanite Reaper', 63] };
    const l = top.map(x => { let y = { ...x }; if (alt[x.slot] && r() < .35) y = { ...y, id: alt[x.slot][0], name: alt[x.slot][1], itemLevel: alt[x.slot][2] }; if (r() < .08) { delete y.permanentEnchant; delete y.permanentEnchantName; } if (r() < .1) { delete y.temporaryEnchant; delete y.temporaryEnchantName; } return y; }); if (r() < .2) l.push(G(16, 12940, 'Dal\'Rend\'s Sacred Charge', 63, 'Agility')); return g[code] = l;
  } });
  // Invented talents: most sample players are a point or two apart, some play another build or use two weapons.
  const TREE = code => { const r = rng(+String(code).slice(-3) + 401), top = /TOPLOG/.test(code), other = top && r() < .3, n = other ? 6 : code === 'SAMPLETHEIRS001' ? 1 : top ? Math.floor(r() * 4) : 0;
    // Talent numbers as logs give them: a real weaving build, with n points moved from Lightning Reflexes and Survivalist to Barrage and Ranged Weapon Specialization.
    const a = Math.min(n, 5), b = Math.min(n, 3), build = { 129675: 5, 137868: 3, 129672: 5, 129670: 1, 129671: 1, 129668: 1, 129666: 4, 129660: 5, 129657: 2, 129656: 3 - (n - a), 129655: 2, 129651: 3, 137853: 5, 129647: 2, 129649: 2, 137852: 1, 137851: 5 - a, 129648: 1, 129665: b, 129662: n - b };
    return Object.entries(build).filter(([, r]) => r).map(([id, rank]) => ({ id: +id, rank })); };
  function answer(op, v) {
    if (op === 'Ranks') {
      const all = Array.from({ length: 108 }, (_, i) => 'SAMPLETOPLOG' + String(i).padStart(3, '0')).map(code => { const s = side(code), f = FIGHTS(s)[1]; return { name: s.name, class: 'Hunter', spec: 'Survival', amount: total(code, f) / (f.endTime - f.startTime) * 1000, duration: f.endTime - f.startTime, report: { code, fightID: 3 } }; }).sort((a, b) => b.amount - a.amount);
      const page = v.page || 1; return { worldData: { encounter: { name: 'Onyxia', characterRankings: { page, hasMorePages: page * 100 < all.length, count: all.length, rankings: all.slice((page - 1) * 100, page * 100) } } } };
    }
    if (op === 'Peek') {                                    // a 40-player raid whose make-up shifts a little from guild to guild
      const s = side(v.code), r = rng(s.seed + 9), P = [['Warrior', 'Fury', 9], ['Warrior', 'Protection', 3], ['Rogue', 'Combat', 5], ['Mage', 'Fire', 5], ['Warlock', 'Destruction', 3], ['Hunter', 'Marksmanship', 2], ['Shaman', 'Restoration', 4], ['Shaman', 'Enhancement', 1], ['Priest', 'Holy', 4], ['Druid', 'Restoration', 2], ['Druid', 'Feral', 1]];
      const mine = v.code === 'SAMPLEYOURS0001', l = P.flatMap(([type, spec, n]) => Array.from({ length: n }, () => [type, spec])).map(x => !mine && r() < .1 + r() * .35 ? P[Math.floor(r() * P.length)].slice(0, 2) : x);
      return { details: { data: { playerDetails: { dps: [{ id: s.id, name: s.name, type: 'Hunter', specs: [{ spec: 'Survival', count: 1 }], combatantInfo: { gear: GEAR[v.code], talentTree: TREE(v.code) } }, ...l.map(([type, spec], i) => ({ id: 100 + i, name: 'Raider ' + i, type, specs: [{ spec, count: 1 }], combatantInfo: [] }))] } } } };
    }
    const s = side(v.code), fights = FIGHTS(s), f = fights.find(x => x.id === v.fight);
    const others = ROSTER.map(([type, spec, name], i) => ({ id: 30 + i, name, type, spec, k: 1.32 - i * .13 - s.seed / 400 }));
    if (op === 'Report') return { code: v.code, title: s.title, startTime: Date.UTC(2026, 11, 15, 1), endTime: Date.UTC(2026, 11, 15, 3), fights,
      phases: [{ encounterID: 1084, phases: [{ id: 1, name: 'Phase 1: Ground' }, { id: 2, name: 'Phase 2: Air' }, { id: 3, name: 'Phase 3: Fear' }] }],
      masterData: { abilities: Object.entries(A).map(([id, a]) => ({ gameID: +id, name: a[0], icon: a[1] + '.jpg', type: '1' })),
        actors: [{ id: s.id, gameID: 1, name: s.name, type: 'Player', subType: 'Hunter' }, { id: 90, gameID: 10184, name: 'Onyxia', type: 'NPC', subType: 'Boss' }, ...others.map(o => ({ id: o.id, gameID: 2, name: o.name, type: 'Player', subType: o.type }))] } };
    if (op === 'Roster') return { table: { data: { entries: [{ id: s.id, name: s.name, type: 'Hunter', icon: 'Hunter-Survival', total: total(v.code, f) }, ...others.map(o => ({ id: o.id, name: o.name, type: o.type, icon: o.type + '-' + o.spec, total: total(v.code, f) * o.k }))] } } };
    if (op === 'Meta') { const x = answer('Report', v); return { ...x, fights: x.fights.filter(y => y.id === v.fight) }; }
    if (op === 'Top') { const ev = type => answer('Events', { ...v, type }).events; return { ...answer('Player', v), casts: ev('Casts'), damage: ev('DamageDone') }; }
    const mine = v.player === s.id, r = run(v.code, f);
    if (op === 'Player') {
      const end = f.endTime, S = x => f.startTime + x, aura = (id, bands) => ({ name: A[id][0], guid: id, type: 1, abilityIcon: A[id][1] + '.jpg', bands: bands.filter(b => b[0] < end).map(([a, b]) => ({ startTime: a, endTime: Math.min(b, end) })) });
      if (!mine) return { details: null, buffs: { data: { auras: [] } }, info: { data: [] }, deaths: { data: [] } };
      return { details: { data: { playerDetails: { dps: [{ id: s.id, name: s.name, type: 'Hunter', specs: [{ spec: 'Survival', count: 1 }], combatantInfo: { gear: GEAR[v.code], talentTree: TREE(v.code) } }] } } },
        buffs: { data: { auras: [...s.buffs.map(id => aura(id, [[f.startTime, end]])), aura(3045, s.rf.map(x => [S(x), S(x + 15000)])), aura(20572, s.bf.map(x => [S(x), S(x + 15000)])), aura(902, r.exp.map(([a, b]) => [S(a), S(b)]))].filter(a => a.bands.length) } },
        info: { data: [{ timestamp: f.startTime, type: 'combatantinfo', sourceID: s.id, gear: Array.from({ length: 19 }, (_, i) => GEAR[v.code].find(g => g.slot === i) || { id: 0 }).map(({ name, permanentEnchantName, temporaryEnchantName, slot, ...g }) => g),
          talentTree: TREE(v.code), auras: s.buffs.map(id => ({ source: s.id, ability: id, stacks: 1, icon: A[id][1] + '.jpg', name: A[id][0] })), agility: Math.round(388 * s.power), strength: Math.round(142 * s.power), stamina: 241, intellect: 118, critMelee: Math.round(s.crit * 1000) / 10, critRanged: Math.round(s.crit * 1000) / 10 + 1, talents: [{ id: 0, name: 'Beast Mastery' }, { id: 20, name: 'Marksmanship' }, { id: 31, name: 'Survival' }] }] },
        deaths: { data: [] } };
    }
    const list = v.type === 'Debuffs' ? r.debuffs : v.type === 'DamageTaken' || v.type === 'Casts' && v.side === 'Enemies' ? [] : !mine ? [] : v.type === 'Casts' ? r.casts : r.damage;
    return { events: { data: list, nextPageTimestamp: null } };
  }
  return { answer, YOURS: 'SAMPLEYOURS0001', THEIRS: 'SAMPLETHEIRS001' };
})();
if (typeof module !== 'undefined') module.exports = Demo;
