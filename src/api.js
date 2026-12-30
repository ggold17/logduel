/* api.js: signs in to Warcraft Logs and fetches reports. */
const Api = (() => {
  const HOST = 'https://forever.warcraftlogs.com', MAIN = 'https://www.warcraftlogs.com', K = 'logduel.';
  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const embedded = (() => { try { return window.self !== window.top || !/^http/.test(location.protocol); } catch { return true; } })();
  const mem = {};
  const store = {
    get: k => { try { return localStorage.getItem(K + k); } catch { return mem[k] ?? null; } },
    set: (k, v) => { try { v == null ? localStorage.removeItem(K + k) : localStorage.setItem(K + k, v); } catch { mem[k] = v; } }
  };
  const redirect = () => location.origin + location.pathname.replace(/index\.html$/, '');
  const b64 = u => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const rand = n => b64(crypto.getRandomValues(new Uint8Array(n)));

  // The launcher on your PC relays these two addresses, which avoids browser cross-site limits. Elsewhere the page asks directly.
  async function send(path, init) {
    if (local) {
      try {
        const r = await fetch('/wcl' + path, init);
        if (r.status >= 500 || (r.headers.get('content-type') || '').includes('json')) return r;
      } catch { /* fall through to a direct request */ }
    }
    try { return await fetch(HOST + path, init); }
    catch { throw new Error('Couldn\'t reach Warcraft Logs. Check your connection, then try again.'); }
  }

  // Data can come through the launcher or straight from this browser; Warcraft Logs allows both. If one is refused, the other is tried and remembered.
  const isJson = r => (r.headers.get('content-type') || '').includes('json');
  const ways = { launcher: (p, i) => fetch('/wcl' + p, i), browser: (p, i) => fetch(HOST + p, i), main: (p, i) => fetch(MAIN + p, i) };
  const names = { launcher: 'Data through the launcher', browser: 'Data from the Forever site', main: 'Data from the main site' };
  let order = local ? ['launcher', 'browser', 'main'] : ['browser', 'main'];
  async function data(init) {
    let refused = null;
    for (const w of order) {
      let r; try { r = await ways[w]('/api/v2/user', init); } catch { continue; }
      if ((r.ok && isJson(r)) || r.status === 401 || r.status === 429) { if (order[0] !== w) order = [w, ...order.filter(x => x !== w)]; return r; }
      if (!refused || r.status === 404) refused = r;
    }
    if (refused) return refused;
    throw new Error('Couldn\'t reach Warcraft Logs. Check your connection, and that the LogDuel window is still open, then try again.');
  }
  // Tries each step on its own, for when something doesn't work. Never includes the sign-in itself.
  async function check(say) {
    const t = token(), body = JSON.stringify({ query: '{ rateLimitData { limitPerHour pointsSpentThisHour pointsResetIn } worldData { zones(expansion_id: 3001) { id } } }' }), out = [], add = (name, good, note) => { out.push({ name, good, note }); say(out); };
    if (local) { try { const r = await fetch('/wcl/ping'), x = await r.text(); add('LogDuel launcher', /^LogDuel/.test(x), /^LogDuel/.test(x) ? x : 'An older launcher is running. Close its window and start the new one.'); } catch { add('LogDuel launcher', false, 'Not running. Open Start LogDuel again and keep its window open.'); } }
    add('Signed in', !!t, t ? 'Yes' : 'No. Sign in above first.'); if (!t) return out;
    for (const w of local ? ['launcher', 'browser', 'main'] : ['browser', 'main']) {
      const name = names[w];
      try {
        const r = await ways[w]('/api/v2/user', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: 'Bearer ' + t }, body }), x = await r.text(); let j = null; try { j = JSON.parse(x); } catch { /* not data */ }
        const l = j?.data?.rateLimitData; add(name, !!l, l ? `Working. ${Math.round(l.pointsSpentThisHour)} of ${l.limitPerHour} points used this hour.${j.data.worldData?.zones?.length ? '' : ' It didn\'t list any Forever raids.'}` : `Refused (${r.status})${/<html|<!doctype/i.test(x) ? ', with a web page instead of data' : j?.message || j?.error ? ': ' + (j.message || j.error) : ''}`);
      } catch (e) { add(name, false, 'No answer: ' + e.message); }
    }
    return out;
  }

  function token() {
    try { const t = JSON.parse(store.get('token')); if (t && t.until > Date.now()) return t.value; } catch { /* none saved */ }
    return null;
  }
  // Sign-in normally goes through the Forever site. The main site can be used instead if Forever's passes are refused.
  const authHost = () => store.get('auth') === 'main' ? MAIN : HOST;
  async function signIn(clientId, main) {
    store.set('auth', main ? 'main' : null);
    const verifier = rand(48), state = rand(16);
    sessionStorage.setItem(K + 'pkce', JSON.stringify({ verifier, state }));
    const challenge = b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
    location.assign(authHost() + '/oauth/authorize?' + new URLSearchParams({
      client_id: clientId, code_challenge: challenge, code_challenge_method: 'S256', state, redirect_uri: redirect(), response_type: 'code'
    }));
  }
  // LogDuel's own client ID, so nobody has to make one. It's a public one: it names the app and has no secret, and everyone
  // still signs in as themselves. Warcraft Logs only takes it from these addresses, so a copy hosted anywhere else asks for its own.
  const OWN = ['https://ggold17.github.io/logduel/', 'http://localhost:8787/'];
  const preset = OWN.includes(redirect()) && document.querySelector('meta[name="logduel-client"]')?.content.trim() || '', client = () => store.get('client') || preset;
  // Whether a fresh sign-in can read data. null: couldn't tell. A brand-new one can be refused for a moment, so it's given a few tries.
  async function works() {
    for (let i = 0; i < 5; i++) {
      try { const r = await data({ method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: 'Bearer ' + token() }, body: '{"query":"{ rateLimitData { limitPerHour } }"}' }); if (r.ok) return true; if (r.status !== 404 && r.status !== 401) return null; } catch { return null; }
      await new Promise(z => setTimeout(z, 500 * (i + 1)));
    }
    return false;
  }
  async function finishSignIn() {
    const q = new URLSearchParams(location.search), code = q.get('code'), err = q.get('error');
    if (!code && !err) return;
    const saved = JSON.parse(sessionStorage.getItem(K + 'pkce') || 'null');
    sessionStorage.removeItem(K + 'pkce');
    history.replaceState(null, '', redirect());
    if (err) throw new Error('Warcraft Logs didn\'t complete the sign-in (' + err + ').');
    if (!saved || saved.state !== q.get('state')) throw new Error('That sign-in came from another tab or an old link. Sign in again.');
    const r = await (authHost() === MAIN ? (p, i) => ways.main(p, i) : send)('/oauth/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', client_id: client(), code_verifier: saved.verifier, code, redirect_uri: redirect() }).toString()
    });
    const j = await r.json().catch(() => ({}));
    if (!j.access_token) throw new Error('Warcraft Logs refused the sign-in (' + (j.error || r.status) + '). Check the client ID, and that Public Client is ticked.');
    store.set('token', JSON.stringify({ value: j.access_token, until: Date.now() + ((j.expires_in || 86400) - 60) * 1000 }));
    return true;
  }

  const Q = {
    Report: `query Report($code: String!) { reportData { report(code: $code) {
      code title startTime endTime
      phases { encounterID phases { id name isIntermission } }
      fights(killType: Encounters) { id name encounterID difficulty size kill startTime endTime fightPercentage inProgress
        phaseTransitions { id startTime } enemyNPCs { id gameID instanceCount } }
      masterData { abilities { gameID name icon type } actors { id gameID name type subType petOwner } } } } }`,
    Roster: `query Roster($code: String!, $fight: Int!) { reportData { report(code: $code) { table(dataType: DamageDone, fightIDs: [$fight]) healing: table(dataType: Healing, fightIDs: [$fight]) } } }`,
    Player: `query Player($code: String!, $fight: Int!, $player: Int!) { reportData { report(code: $code) {
      details: playerDetails(fightIDs: [$fight], includeCombatantInfo: true)
      buffs: table(dataType: Buffs, fightIDs: [$fight], sourceID: $player)
      info: events(dataType: CombatantInfo, fightIDs: [$fight], sourceID: $player, limit: 100) { data }
      deaths: events(dataType: Deaths, fightIDs: [$fight], limit: 1000) { data } } } }`,
    Events: `query Events($code: String!, $fight: Int!, $player: Int, $type: EventDataType!, $side: HostilityType, $from: Float, $to: Float, $res: Boolean) {
      reportData { report(code: $code) { events(dataType: $type, fightIDs: [$fight], sourceID: $player, hostilityType: $side,
        startTime: $from, endTime: $to, includeResources: $res, limit: 10000) { data nextPageTimestamp } } } }`,
    World: `query World { worldData { zones(expansion_id: 3001) { id name encounters { id name } } } gameData { classes { name slug specs { name slug } } } }`,
    Ranks: `query Ranks($boss: Int!, $cls: String, $spec: String, $metric: CharacterRankingMetricType, $page: Int) {
      rateLimitData { limitPerHour pointsSpentThisHour pointsResetIn }
      worldData { encounter(id: $boss) { name characterRankings(className: $cls, specName: $spec, metric: $metric, page: $page) } } }`,
    Meta: `query Meta($code: String!, $fight: Int!) { rateLimitData { limitPerHour pointsSpentThisHour pointsResetIn } reportData { report(code: $code) {
      code title startTime fights(fightIDs: [$fight]) { id name encounterID kill startTime endTime }
      masterData { abilities { gameID name icon type } actors { id gameID name type subType petOwner } } } } }`,
    Peek: `query Peek($code: String!, $fight: Int!) { rateLimitData { limitPerHour pointsSpentThisHour pointsResetIn } reportData { report(code: $code) {
      details: playerDetails(fightIDs: [$fight], includeCombatantInfo: true) } } }`,
    Top: `query Top($code: String!, $fight: Int!, $player: Int!, $heal: Boolean!, $tank: Boolean!) { rateLimitData { limitPerHour pointsSpentThisHour pointsResetIn } reportData { report(code: $code) {
      details: playerDetails(fightIDs: [$fight], includeCombatantInfo: true)
      buffs: table(dataType: Buffs, fightIDs: [$fight], sourceID: $player)
      info: events(dataType: CombatantInfo, fightIDs: [$fight], sourceID: $player, limit: 100) { data }
      casts: events(dataType: Casts, fightIDs: [$fight], sourceID: $player, limit: 10000) { data nextPageTimestamp }
      damage: events(dataType: DamageDone, fightIDs: [$fight], sourceID: $player, limit: 10000) { data nextPageTimestamp }
      heals: events(dataType: Healing, fightIDs: [$fight], sourceID: $player, limit: 10000) @include(if: $heal) { data nextPageTimestamp }
      taken: events(dataType: DamageTaken, fightIDs: [$fight], targetID: $player, includeResources: true, limit: 10000) @include(if: $tank) { data } } } }`
  };
  let allowance = null;                                   // what Warcraft Logs last said about this hour's points
  const left = () => { if (!allowance) return null; const resetMs = allowance.until - Date.now(); return resetMs <= 0 ? null : { frac: 1 - allowance.spent / allowance.limit, resetMs, ...allowance }; };
  const limitError = (m, extra) => Object.assign(new Error(m), { limited: true }, extra);

  // Sends one query and returns its data, whatever it asks about.
  async function post(op, vars) {
    const t = token(); if (!t) throw Object.assign(new Error('Sign in to Warcraft Logs first.'), { signIn: true });
    for (let attempt = 0; ; attempt++) {
      let r;
      try { r = await data({
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: 'Bearer ' + t },
        body: JSON.stringify({ query: Q[op], variables: vars })
      }); } catch (e) { throw Object.assign(e, { offline: true }); }
      if (r.status === 401) { store.set('token', null); throw Object.assign(new Error('Your sign-in has expired. Sign in again.'), { signIn: true }); }
      if (r.status === 404) {                              // Forever answers 404, not 401, to a sign-in it doesn't accept, and briefly to a brand-new one
        if (attempt < 5) { await new Promise(z => setTimeout(z, 500 * (attempt + 1))); continue; }
        throw Object.assign(new Error('Warcraft Logs refused the request (404). Choose Sign out, then sign in again. If it still happens, choose Check connection and send Claude a screenshot.'), { signIn: true });
      }
      if (r.status === 429) throw limitError('This hour\'s Warcraft Logs allowance is used up. It resets within the hour.');
      if (r.status >= 500 && attempt < 3) { await new Promise(z => setTimeout(z, 600 * (attempt + 1))); continue; }
      const j = await r.json().catch(() => null);
      if (!j) throw Object.assign(new Error('Warcraft Logs sent back something unreadable (' + r.status + '). Try again in a minute.'), { offline: true });
      const l = j.data?.rateLimitData; if (l) allowance = { limit: l.limitPerHour, spent: l.pointsSpentThisHour, until: Date.now() + l.pointsResetIn * 1000 };
      const why = (j.errors || []).map(e => e.message).join(' ');
      if (/rate limit|too many|out of points|(database|api) points?/i.test(why)) throw limitError('Warcraft Logs says: ' + why);
      return { data: j.data, why };
    }
  }
  async function ask(op, vars) {
    if (/^SAMPLE/.test(vars.code)) return Demo.answer(op, vars);
    const { data, why } = await post(op, vars), rep = data?.reportData?.report;
    if (rep) return rep;
    throw new Error(why ? 'Warcraft Logs says: ' + why : 'Warcraft Logs couldn\'t find report ' + vars.code + '. It may be private.');
  }
  const cache = new Map();
  function get(op, vars) {
    const k = op + JSON.stringify(vars);
    if (!cache.has(k)) cache.set(k, ask(op, vars).catch(e => { cache.delete(k); throw e; }));
    return cache.get(k);
  }
  async function events(code, fight, type, extra) {
    const out = []; let from = fight.startTime;
    for (let page = 0; page < 30; page++) {
      const { events: e } = await get('Events', { code, fight: fight.id, type, from, to: fight.endTime, ...extra });
      out.push(...(e.data || []));
      if (!e.nextPageTimestamp || e.nextPageTimestamp <= from) return out;
      from = e.nextPageTimestamp;
    }
    return out;
  }
  const report = code => get('Report', { code });
  // Reads a live log again. Finished pulls never change, so only what was read from a pull still going is forgotten.
  async function refresh(code, old) {
    const r = await ask('Report', { code }), going = new Set(old.fights.filter(f => f.inProgress).map(f => f.id));
    for (const k of [...cache.keys()]) { const v = JSON.parse(k.slice(k.indexOf('{'))); if (v.code === code && going.has(v.fight)) cache.delete(k); }
    cache.set('Report' + JSON.stringify({ code }), Promise.resolve(r)); return r;
  }
  // Lets go of one fight's events, so reading a whole report doesn't fill a phone's memory.
  const forget = (code, fight) => { for (const k of [...cache.keys()]) if (/^(Events|Player)/.test(k)) { const v = JSON.parse(k.slice(k.indexOf('{'))); if (v.code === code && v.fight === fight) cache.delete(k); } };
  async function roster(code, fight, rep) {
    const r = await get('Roster', { code, fight: fight.id }), sec = (fight.endTime - fight.startTime) / 1000;
    const known = new Map(rep.masterData.actors.map(a => [a.id, a]));
    const l = x => (x?.data?.entries || []).filter(e => known.get(e.id)?.type === 'Player'), all = new Map(), heal = new Map(l(r.healing).map(e => [e.id, e.total / sec]));
    for (const e of [...l(r.table), ...l(r.healing).map(e => ({ ...e, total: 0 }))]) if (!all.has(e.id)) {              // a healer who hit nothing is only in the second list
      const spec = (e.icon || '').split('-')[1] || ''; all.set(e.id, { id: e.id, name: e.name, cls: e.type, spec, dps: e.total / sec, hps: heal.get(e.id) || 0, role: Core.roleOf(e.type, spec) });
    }
    return [...all.values()].sort((a, b) => b.dps - a.dps);
  }
  // What the whole raid went through, kept small: damage taken each second, and what the dead took in their last 5 seconds.
  function raidPain(l, fight, deaths, me) {
    const hurt = Array(Math.ceil((fight.endTime - fight.startTime) / 1000) + 1).fill(0), amt = e => (e.amount || 0) + (e.absorbed || 0);
    for (const e of l) { const s = Math.floor((e.timestamp - fight.startTime) / 1000); if (s >= 0 && s < hurt.length) hurt[s] += amt(e); }
    const fallen = deaths.filter(d => d.targetID !== me && (!d.type || d.type === 'death')).slice(0, 40).map(d => { const last = l.filter(e => e.targetID === d.targetID && e.timestamp <= d.timestamp + 50 && e.timestamp > d.timestamp - 5000); return { t: d.timestamp, id: d.targetID, took: last.reduce((s, e) => s + amt(e), 0), max: Math.max(0, ...last.map(e => e.resourceActor === 2 ? e.maxHitPoints || 0 : 0)), hits: last.length }; });
    return { hurt, fallen };
  }
  // lite: leave out what the enemies and the rest of the raid did, unless it's a healer's or a tank's log.
  async function player(code, rep, fight, who, lite) {
    // Paladins of every kind heal or absorb. Other classes' healing is only read for healers.
    const role = Core.roleOf(who.cls, who.spec), heals = role === 'heal' || who.cls === 'Paladin', none = Promise.resolve(null); let raid = null;
    const [p, casts, damage, debuffs, foes, taken, heal, info] = await Promise.all([
      get('Player', { code, fight: fight.id, player: who.id }),
      events(code, fight, 'Casts', { player: who.id, res: true }),
      events(code, fight, 'DamageDone', { player: who.id, res: true }),
      events(code, fight, 'Debuffs', { side: 'Enemies' }),
      // What was going on around you. The comparison still works without these two.
      lite ? none : events(code, fight, 'Casts', { side: 'Enemies', res: true }).catch(() => null),
      lite && role === 'dps' ? none : events(code, fight, 'DamageTaken', { side: 'Friendlies', res: true }).then(l => { raid = l; return l.filter(e => e.targetID === who.id); }).catch(() => null),
      heals ? events(code, fight, 'Healing', { player: who.id, res: true }).catch(() => null) : none,
      role === 'heal' ? events(code, fight, 'CombatantInfo', {}).catch(() => null) : none                       // to see who carries this healer's buffs
    ]);
    const extra = !heals ? {} : { heals: heal, ...(role === 'heal' && raid ? raidPain(raid, fight, p.deaths?.data || [], who.id) : {}), given: (info || []).filter(e => e.sourceID !== who.id).flatMap(e => (e.auras || []).filter(a => a.source === who.id).map(a => ({ to: e.sourceID, ability: a.ability, key: a.name }))) }; raid = null;
    // Keep only the names this player's events need, so a saved comparison stays small.
    const ab = new Set(), ac = new Set([who.id, ...(fight.enemyNPCs || []).map(n => n.id)]);
    const bosses = new Set(rep.masterData.actors.filter(a => a.subType === 'Boss').map(a => a.id));
    const deb = debuffs.filter(e => !bosses.size || bosses.has(e.targetID) || !(fight.enemyNPCs || []).some(n => bosses.has(n.id)));
    for (const g of extra.given || []) { ab.add(g.ability); ac.add(g.to); } for (const f of extra.fallen || []) ac.add(f.id);
    for (const e of [...casts, ...damage, ...deb, ...(foes || []), ...(taken || []), ...(extra.heals || [])]) { ab.add(e.abilityGameID); ac.add(e.sourceID); ac.add(e.targetID); }
    for (const a of p.info?.data?.[0]?.auras || []) ab.add(a.ability);
    return {
      report: { code: rep.code, title: rep.title, startTime: rep.startTime, phases: rep.phases,
        masterData: { abilities: rep.masterData.abilities.filter(a => ab.has(a.gameID)), actors: rep.masterData.actors.filter(a => ac.has(a.id)) } },
      fight, playerId: who.id, spec: who.spec, details: Core.findDetails(p.details, who.id), buffs: p.buffs, info: p.info?.data || [], deaths: p.deaths?.data || [],
      casts, damage, debuffs: deb, foes, taken, ...extra
    };
  }
  /* ---- baselines ---- */
  let worldList = null;
  async function world() {
    if (worldList) return worldList;
    const { data, why } = await post('World', {}); if (!data?.worldData) throw new Error(why || 'Warcraft Logs didn\'t send its list of bosses.');
    return worldList = { bosses: data.worldData.zones.flatMap(z => (z.encounters || []).map(e => ({ id: e.id, name: e.name, zone: z.name }))), classes: data.gameData.classes };
  }
  async function ranks(job, page) {
    const vars = { boss: job.boss, cls: job.cls, spec: job.spec, metric: job.metric, page };
    const d = job.sample ? Demo.answer('Ranks', vars) : await post('Ranks', vars).then(x => { if (!x.data?.worldData?.encounter) throw new Error(x.why || 'Warcraft Logs has no rankings for this boss.'); return x.data; });
    const c = d.worldData.encounter.characterRankings || {};
    if (c.error) throw new Error('Warcraft Logs says: ' + c.error);
    return { more: !!c.hasMorePages, rankings: (c.rankings || []).filter(e => e.report?.code).map(e => ({ name: e.name, amount: e.amount, dur: e.duration, code: e.report.code, fight: e.report.fightID, cls: e.class, spec: e.spec })) };
  }
  // Everything one ranked player did, for the file Claude studies.
  async function topFull(e, job) {
    const rep = await report(e.code), fight = rep.fights.find(f => f.id === e.fight); if (!fight) throw new Error('That fight is missing.');
    const l = (await roster(e.code, fight, rep)).filter(x => x.cls === job.cls), who = l.filter(x => x.name === e.name), num = x => job.metric === 'hps' ? x.hps : x.dps, same = who.length ? who : l.filter(x => Math.abs(num(x) - e.amount) < e.amount * .02); if (same.length !== 1) throw new Error('Couldn\'t tell which player this is.');
    try { return await player(e.code, rep, fight, { ...same[0], spec: job.spec }, true); } finally { forget(e.code, fight.id); cache.delete('Report' + JSON.stringify({ code: e.code })); }
  }
  async function topLog(e, job) {
    const rep = await ask('Meta', { code: e.code, fight: e.fight }), fight = rep.fights?.[0]; if (!fight) throw new Error('That fight is missing.');
    let who = rep.masterData.actors.filter(a => a.type === 'Player' && a.name === e.name);
    if (who.length !== 1) {                                 // hidden or shared name: find the player with the ranked spec and number
      const sec = (fight.endTime - fight.startTime) / 1000, t = await ask('Roster', { code: e.code, fight: e.fight });
      who = ((job.metric === 'hps' ? t.healing : t.table)?.data?.entries || []).filter(x => x.type === job.cls && Math.abs(x.total / sec - e.amount) < e.amount * .02);
      if (who.length !== 1) throw new Error('Couldn\'t tell which player this is.');
    }
    const role = Core.roleOf(job.cls, job.spec), d = await ask('Top', { code: e.code, fight: e.fight, player: who[0].id, heal: role === 'heal' || job.cls === 'Paladin', tank: role === 'tank' });
    if (d.casts?.nextPageTimestamp || d.damage?.nextPageTimestamp || d.heals?.nextPageTimestamp || !d.casts?.data?.length) throw new Error('Incomplete log.');
    const p = Core.normalize({ report: rep, fight, playerId: who[0].id, spec: job.spec, details: Core.findDetails(d.details, who[0].id), buffs: d.buffs, info: d.info?.data || [], deaths: [], casts: d.casts.data, damage: d.damage?.data || [], debuffs: [], ...(d.heals ? { heals: d.heals.data || [] } : {}), ...(d.taken?.data?.length ? { taken: d.taken.data.filter(x => x.targetID === who[0].id) } : {}) });
    return { sum: Base.summarize(p, e.amount), icons: p.icons };
  }
  const peek = async (code, fight, who) => Match.read((await get('Peek', { code, fight })).details, who);
  return { forget, preset, client, works, onMain: () => authHost() === MAIN, check, peek, left, world, ranks, topLog, topFull, HOST, Q, store, redirect, local, embedded, token, signIn, finishSignIn, signOut: () => store.set('token', null), report, refresh, roster, player };
})();
