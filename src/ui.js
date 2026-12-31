/* ui.js: the page itself. */
{
const $ = id => document.getElementById(id), { f0, f1, pct, clock } = Core;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const S = { reps: [null, null], roster: [[], []], raw: null, P: null, Q: null, tab: 'rotation', win: 'full', view: 'time', zoom: 24, only: '', shade: '', rows: 40, busy: 0 };
const signed = (n, d = 0) => +Math.abs(n).toFixed(d) === 0 ? '0' : (n > 0 ? '+' : n < 0 ? '\u2212' : '') + (d ? Math.abs(n).toFixed(d) : f0(Math.abs(n)));
const sgn = n => Math.abs(n) < .5 ? '' : n < 0 ? 'neg' : 'pos';
// Browsers keep the website for up to 10 minutes, so ask the site itself whether there's a newer one.
async function newer() {
  if (location.protocol !== 'https:') return; const now = document.getElementById('ver').textContent.match(/Version (\w+)/)?.[1];
  try { const t = await (await fetch(location.pathname + '?new=' + Date.now(), { cache: 'no-store' })).text(), v = t.match(/id="ver">Version (\w+)/)?.[1];
    if (v && v !== now) { const b = Object.assign(document.createElement('button'), { className: 'btn', id: 'b-ver', textContent: 'Get the new version of LogDuel' }); b.onclick = () => location.replace(location.pathname + '?v=' + v); document.querySelector('main').prepend(b); } } catch {}
}
const say = t => { $('msg').hidden = !t; $('msg').querySelector('p').textContent = t || ''; };
const abbr = k => { const w = k.replace(/^Pet: /, '').split(/[\s-]+/).filter(x => !/^(of|the)$/i.test(x)); return w[0].slice(0, w[1] ? 2 : 3) + (w[1] ? w[w.length - 1][0] : ''); };
const icon = k => { const i = S.P?.icons[k] || S.Q?.icons[k] || S.icons?.[k]; return `<span class="ic" aria-hidden="true">${esc(abbr(k))}${i && !Api.embedded ? `<img loading="lazy" alt="" src="https://wow.zamimg.com/images/wow/icons/medium/${encodeURIComponent(i.replace(/\.(jpg|png)$/i, '').toLowerCase())}.jpg">` : ''}</span>`; };
const two = (a, b) => `<div class="two"><span class="y">${a}</span><span class="t">${b}</span></div>`;
document.addEventListener('error', e => { if (e.target.tagName === 'IMG') e.target.remove(); }, true);

/* ---------- setup ---------- */
function drawAuth() {
  const a = $('auth'), t = Api.token(); $('b-out').hidden = !t; a.hidden = !!t; if (t) return;
  if (Api.embedded) { a.innerHTML = '<p>This preview can\'t reach Warcraft Logs, so it only shows the sample and saved comparison files. On your PC, open Start LogDuel to load real logs.</p>'; return; }
  if (Api.preset && !Api.ownClient) {
    a.innerHTML = `<h2 style="margin:0">Connect Warcraft Logs</h2><p>Sign in with your own Warcraft Logs account, then choose Approve. If you're already signed in there in this browser, there's no password to type. You only need to do this once in a while.</p><div class="go"><button class="btn" id="b-in">Sign in</button><button class="btn plain" id="b-own">Use my own client ID</button></div>`;
    $('b-in').onclick = () => { Api.store.set('client', null); Api.signIn(Api.preset).catch(e => say(e.message)); }; $('b-own').onclick = () => { Api.ownClient = true; drawAuth(); }; return;
  }
  a.innerHTML = `<h2 style="margin:0">Connect Warcraft Logs</h2><p>You only need to do this once on each PC.</p><ol>
    <li>Open <a href="${Api.HOST}/api/clients/" target="_blank" rel="noopener">your Warcraft Logs API clients</a>, sign in and choose Create Client.</li>
    <li>Name it LogDuel. Set the redirect URL to <code>${esc(Api.redirect())}</code> and tick Public Client.</li>
    <li>Paste the client ID here. There's no secret to copy.</li></ol>
    <div class="go"><label style="flex:1 1 280px">Client ID<input type="text" id="cid" autocomplete="off" value="${esc(Api.store.get('client') || '')}"></label><button class="btn" id="b-in" style="align-self:end">Sign in</button></div>`;
  $('b-in').onclick = () => { const v = $('cid').value.trim(); if (!v) return say('Paste your client ID first.'); Api.store.set('client', v); Api.signIn(v).catch(e => say(e.message)); };
}
// Some sign-ins from the Forever site can't read data, but the same client works through the main site.
function moreSignIn() {
  const a = $('auth'); a.hidden = false; a.innerHTML = '<h2 style="margin:0">One more step</h2><p>Warcraft Logs accepted your sign-in but won\'t send data for it yet. Approve LogDuel on its main site too, and you\'re done.</p><div class="go"><button class="btn" id="b-in">Continue</button></div>';
  $('b-in').onclick = () => Api.signIn(Api.client(), true).catch(e => say(e.message));
}
const fill = (el, opts, val) => { el.innerHTML = opts.map(o => `<option value="${esc(o[0])}">${esc(o[1])}</option>`).join(''); el.disabled = !opts.length; if (val != null && opts.some(o => o[0] == val)) el.value = val; };
const W = { on: false, items: [], names: ['You', 'Them'] };   // every boss in one report
const links = [null, null], ticket = [0, 0];
S.pick = {};                                               // what you chose for yourself, kept while the other log changes
async function loadLog(i, preset) {
  const text = $('u-' + i).value.trim(), me = ++ticket[i]; S.reps[i] = null; if (!i) { S.pick = {}; $('b-new').disabled = true; } drawBosses(); if (!text) return;
  const l = preset || Core.parseUrl(text) || (/^SAMPLE/.test(text) ? { code: text } : null);
  if (!l) return say('That doesn\'t look like a report link. It should contain /reports/ and a code.');
  if (l.host && l.host !== 'forever') return say('That link is from another Warcraft Logs site. LogDuel reads forever.warcraftlogs.com.');
  Api.store.set('url' + i, text); links[i] = l; say('Loading the ' + (i ? 'other' : 'first') + ' log…');
  try { const r = await Api.report(l.code); if (me !== ticket[i]) return; S.reps[i] = r; if (!i) $('b-new').disabled = false; say(''); await drawBosses();
    if (+l.fight && !r.fights.some(f => f.id === l.fight) && $('msg').hidden) say(`Fight ${l.fight} in that link isn't a boss pull, so LogDuel picked one that is. Check the boss and attempt below.`); }
  catch (e) { if (me === ticket[i]) { say(e.message); if (e.signIn) drawAuth(); } }
}
// For a log that's still being recorded: read it again, keep what was chosen, and pick the newest finished pull of this boss.
async function newPulls() {
  const old = S.reps[0], code = links[0].code, me = ticket[0], theirs = links[1], b = $('b-new'); b.disabled = true; say('Checking for new pulls…');
  try {
    const r = await Api.refresh(code, old); if (me !== ticket[0]) return;
    const had = new Set(old.fights.filter(f => !f.inProgress).map(f => f.id)), added = r.fights.filter(f => f.encounterID && !f.inProgress && !had.has(f.id)), here = added.filter(f => f.encounterID === S.pick.boss).pop();
    S.reps[0] = r; if (S.reps[1] && theirs?.code === code) S.reps[1] = r;
    if (here) S.pick.att = here.id;
    if (S.reps[1]) links[1] = { ...theirs, fight: +$('a-1').value || theirs.fight, source: +$('p-1').value || theirs.source };
    const mine = links[1]; say('');
    try { await drawBosses(); } finally { if (links[1] === mine) links[1] = theirs; }
    if (me === ticket[0] && $('msg').hidden) say(added.length ? `${added.length} more pull${added.length > 1 ? 's have' : ' has'} finished.` + (here ? ' The latest one is selected.' : ` The latest was on ${added[added.length - 1].name}.`) : 'No new pulls yet. A pull shows up once Warcraft Logs has it.');
  } catch (e) { if (me === ticket[0]) { say(e.message); if (e.signIn) drawAuth(); } }
  if (me === ticket[0]) b.disabled = false;
}
$('b-new').onclick = newPulls;
$('diag').hidden = Api.embedded;
$('b-check').onclick = async () => { const b = $('b-check'), l = $('diag-list'); b.disabled = true; l.innerHTML = '<li><b>Checking…</b></li>'; await Api.check(o => { l.innerHTML = o.map(x => `<li><b>${esc(x.name)}</b><em class="${x.good ? 'pos' : ''}">${x.good ? 'OK' : 'Problem'}</em><span>${esc(x.note)}</span></li>`).join(''); }).then(o => { const d = o.filter(x => /^Data/.test(x.name)); if (d.length && !d.some(x => x.good) && Api.client()) l.insertAdjacentHTML('beforeend', '<li><b>Try another sign-in</b><span>This uses the same client ID on www.warcraftlogs.com. Then choose Check connection again.</span><button id="b-main">Sign in on main site</button></li>'); }); b.disabled = false; };
$('diag-list').onclick = e => { if (e.target.id === 'b-main') Api.signIn(Api.client(), true).catch(x => say(x.message)); };
function drawBosses() {
  $('b-all').disabled = true; const [a, b] = S.reps; $('b-go').disabled = $('b-top').disabled = $('b-topme').disabled = $('b-find').disabled = true;
  if (a && !b) {                                          // your log alone is enough for a baseline
    fill($('a-1'), []); fill($('p-1'), []); S.roster[1] = [];
    const f = links[0].fight, list = [...new Map(a.fights.filter(x => x.encounterID).map(x => [x.encounterID, x.name]))];
    fill($('boss'), list, S.pick.boss ?? (f && f !== 'last' ? a.fights.find(x => x.id === f)?.encounterID : null));
    return list.length ? drawAttempts() : say('There are no boss fights in that log.');
  }
  if (!a || !b) { fill($('boss'), []); for (const i of [0, 1]) { fill($('a-' + i), []); fill($('p-' + i), []); } return; }
  const both = Core.sharedEncounters(a, b);
  if (!both.length) { fill($('boss'), []); return say('These two logs don\'t have a boss in common.'); }
  const f = links[0].fight, want = f && f !== 'last' ? a.fights.find(x => x.id === f)?.encounterID : null;
  fill($('boss'), both.map(x => [x.id, x.name]), both.some(x => x.id === S.pick.boss) ? S.pick.boss : want); return drawAttempts();
}
function drawAttempts() {
  const enc = +$('boss').value;
  const have = [0, 1].filter(i => S.reps[i]);
  for (const i of have) {
    const r = S.reps[i], list = r.fights.filter(f => f.encounterID === enc), l = links[i];
    const pick = !i && list.some(f => f.id === S.pick.att) ? S.pick.att : l.fight === 'last' ? list[list.length - 1]?.id : list.some(f => f.id === l.fight) ? l.fight : Core.bestAttempt(r, enc)?.id;
    fill($('a-' + i), list.map((f, n) => [f.id, `Pull ${n + 1}: ${f.inProgress ? 'in progress' : f.kill ? 'kill' : 'wipe' + (f.fightPercentage != null ? ' at ' + Math.round(f.fightPercentage) + '%' : '')}, ${clock(f.endTime - f.startTime)}`]), pick);
  }
  return Promise.all(have.map(drawPlayers));
}
const fightOf = i => S.reps[i].fights.find(f => f.id === +$('a-' + i).value);
const turn = [0, 0];
async function drawPlayers(i) {
  const me = ++turn[i], old = $('p-' + i).value; $('b-go').disabled = true; if (!i) $('b-top').disabled = $('b-topme').disabled = $('b-find').disabled = true; fill($('p-' + i), []);
  try {
    const list = await Api.roster(links[i].code, fightOf(i), S.reps[i]); if (me !== turn[i]) return;
    S.roster[i] = list; showPlayers(i, old);
    if (!i && S.roster[1].length) showPlayers(1, $('p-1').value);
  } catch (e) { if (me === turn[i]) say(e.message); }
  $('b-go').disabled = !($('p-0').value && $('p-1').value); $('b-top').disabled = $('b-topme').disabled = $('b-find').disabled = !$('p-0').value; canAll();
}
function showPlayers(i, old) {
  const list = S.roster[i], name = Api.store.get('me'); let pick = (!i && list.find(p => p.id === S.pick.pl)) || list.find(p => p.id === links[i].source) || list.find(p => p.id == old);
  const you = S.roster[0].find(p => p.id == $('p-0').value);
  if (!i) pick ||= list.find(p => p.name === name);
  else if (you) { const ok = p => p.cls === you.cls && !(S.reps[0].code === S.reps[1].code && p.id === you.id); if (!pick || (!links[1].source && pick.cls !== you.cls)) pick = list.find(p => ok(p) && p.spec === you.spec) || list.find(ok) || pick; }
  fill($('p-' + i), list.map(p => [p.id, `${p.name}, ${p.spec} ${p.cls}, ${rateOf(p)}`]), (pick || list[0])?.id);
  if (!i) note(); canAll();
}
// Every boss needs both of you in the same report.
const canAll = () => { $('b-all').disabled = W.on || !(S.reps[0] && S.reps[1] && S.reps[0].code === S.reps[1].code && $('p-0').value && $('p-1').value && $('p-0').value !== $('p-1').value); };
const note = () => { S.pick = { boss: +$('boss').value, att: +$('a-0').value, pl: +$('p-0').value }; };
async function compare() {
  $('b-go').disabled = true; say('Reading every cast, hit and buff from both fights…');
  try {
    const raw = await Promise.all([0, 1].map(i => Api.player(links[i].code, S.reps[i], fightOf(i), S.roster[i].find(p => p.id == $('p-' + i).value))));
    if (!/^SAMPLE/.test(links[0].code)) Api.store.set('me', S.roster[0].find(p => p.id == $('p-0').value).name);
    say(''); show(raw);
  } catch (e) { say(e.message); if (e.signIn) drawAuth(); }
  $('b-go').disabled = false;
}
// Real logs may hold something LogDuel has never seen, so what was downloaded can always be saved and sent in.
const odd = e => `LogDuel downloaded these logs but couldn't make sense of part of them (${e.message}). Choose Save comparison and send the file to Claude so it can be fixed.`;
function show(raw) {
  S.raw = raw; $('b-save').hidden = Api.embedded;
  try { S.P = Core.normalize(raw[0]); S.Q = Core.normalize(raw[1]); } catch (e) { console.error(e); S.P = S.Q = null; throw new Error(odd(e)); }
  S.win = 'full'; S.only = ''; S.rows = 40; S.sort = 'cost'; S.mark = null; keep = 0; S.more = false; S.rot = null;
  const b = Core.measure(S.Q, 0, S.Q.dur); S.shade = Object.entries(b.buffs).filter(([, v]) => v.share).sort((x, y) => y[1].share / y[1].up - x[1].share / x[1].up)[0]?.[0] || '';
  const ph = S.P.phases.filter(p => S.Q.phases.some(q => q.id === p.id)), names = [...new Map(ph.map(p => [p.id, p])).values()];
  fill($('win'), [['full', 'Whole fight'], ['same', 'Shared length'], ['30', 'First 30 seconds'], ['60', 'First minute'], ...(names.length > 1 ? names.map(p => ['p' + p.id, p.name]) : [])], 'full');
  screen('out');
  try { route(); draw(); } catch (e) { console.error(e); screen('setup'); $('b-save').hidden = Api.embedded; throw new Error(odd(e)); }
  scrollTo(0, 0);
}

/* ---------- results ---------- */
// Healers are compared by healing and everyone else by damage, so the page needs both sets of words.
const TALK = {
  dmg: { rate: 'DPS', noun: 'damage', Noun: 'Damage', one: 'hit', causes: [['use', 'Number of attacks'], ['size', 'Size of each hit'], ['crit', 'Crit'], ['land', 'Misses and dodges']], heads: ['Attacks', 'Hit size', 'Crit', 'Misses'] },
  heal: { rate: 'HPS', noun: 'healing', Noun: 'Healing', one: 'heal', causes: [['use', 'Number of heals'], ['size', 'Size of each heal'], ['crit', 'Crit'], ['land', 'Overhealing']], heads: ['Heals', 'Heal size', 'Crit', 'Overhealing'] }
};
const say2 = () => TALK[S.by || 'dmg'], rateOf = p => p.role === 'heal' ? `${f0(p.hps || 0)} HPS` : `${f0(p.dps)} DPS`;
const TABS = [['rotation', 'Rotation'], ['summary', 'What to change'], ['damage', 'Damage and crit'], ['casts', 'Casts and timing'], ['buffs', 'Buffs and debuffs'], ['gear', 'Gear and stats']];
// A class with its own review gets two more tabs, right after Rotation, but only when both players are that class.
const mod = () => Classes.both(S.P, S.Q), kin = () => mod() || Classes.kin(S.P, S.Q), tabsNow = () => { const m = mod(); const l = S.by === 'heal' ? TABS.map(t => t[0] === 'damage' ? ['damage', 'Healing and crit'] : t) : TABS; return m || kin() ? [l[0], ...(m ? [['play', m.tab]] : []), ['spells', 'Spells and talents'], ...l.slice(1)] : l; };
function windows() {
  const { P, Q, win } = S;
  if (win[0] === 'p') { const get = p => { const x = p.phases.find(z => 'p' + z.id === win); return [x.a, x.b]; }; return [get(P), get(Q)]; }
  const e = win === 'same' ? Math.min(P.dur, Q.dur) : win === 'full' ? 1e12 : +win * 1000;
  return [[0, Math.min(e, P.dur)], [0, Math.min(e, Q.dur)]];
}
// Whether the two of you play the same way, because a different build makes the comparison misleading.
function setupLine(P, Q) {
  if (P.cls !== Q.cls || !P.tree && !P.hands) return ''; const s = Core.sameSetup(P, Q), l = [s.gap == null ? '' : s.gap ? `${s.gap} talent point${s.gap > 1 ? 's' : ''} apart` : 'same talents', s.hands == null ? '' : s.hands ? `both use ${Core.HANDS[P.hands]}` : `you use ${Core.HANDS[P.hands]} and ${Q.name} uses ${Core.HANDS[Q.hands]}`].filter(Boolean).join(', '); if (!l) return '';
  return `<span class="${s.gap > Core.SETUP || s.hands === false ? 'neg' : 'soft'}">${s.gap > Core.SETUP || s.hands === false ? 'Different setup' : s.gap == null || s.hands == null ? 'Setup' : 'Same setup'}: ${esc(l)}.${s.gap > Core.SETUP || s.hands === false ? ' Their rotation may not suit yours.' : ''}</span>`;
}
function draw() {
  const { P, Q } = S, [w, v] = windows();
  S.by = Core.byOf(P, Q); S.a = Core.measure(P, ...w, S.by); S.b = Core.measure(Q, ...v, S.by); S.ex = Core.explain(S.a, S.b); S.ad = Core.advise(P, Q, S.a, S.b, S.ex);
  const g = S.a.dps - S.b.dps;
  $('head').textContent = Math.abs(g) < 1 ? `You and ${Q.name} did the same ${say2().noun}` : g < 0 ? `${Q.name} did ${f0(-g)} more ${say2().rate} than you` : `You did ${f0(g)} more ${say2().rate} than ${Q.name}`;
  const line = p => `${esc(p.name)}, ${esc(p.spec)} ${esc(p.cls)}, ${p.kill ? 'kill' : 'wipe'} in ${clock(p.dur)}`;
  $('who').innerHTML = `<strong>${esc(P.boss)}</strong><span class="y">${line(P)}</span><span class="t">${line(Q)}</span>${setupLine(P, Q)}${/^SAMPLE/.test(P.code) ? '<span class="soft">Sample data with invented players</span>' : ''}`;
  if (!tabsNow().some(t => t[0] === S.tab)) S.tab = 'rotation';
  $('tabs').innerHTML = tabsNow().map(([k, n]) => `<button role="tab" aria-selected="${k === S.tab}" data-tab="${k}">${n}</button>`).join('');
  hide(); try { $('view').innerHTML = VIEWS[S.tab](); } catch (e) { console.error(e); $('view').innerHTML = `<p>${esc(odd(e))} The other tabs may still work.</p>`; return; } if (S.tab === 'summary') chart(); if (S.tab === 'casts' && S.view === 'time') linkScroll();
}
/* ---------- rotation ---------- */
const sec = ms => f1(ms / 1000) + ' s', times = n => n === 1 ? 'once' : n === 2 ? 'twice' : n + ' times', plus = (n, w) => `${f0(n)} ${w}${Math.round(n) === 1 ? '' : 's'}`;
const names = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];
function rotation() {
  if (!S.rot) { const { P, Q } = S, base = B.all.get((/^SAMPLE/.test(P.code) ? 'sample|' : '') + [P.encounterID, P.cls, P.spec].join('|')); S.rot = Rotation.both(P, Q, P.cls === Q.cls && P.spec === Q.spec ? (base?.logs || []).map(l => l.seq) : []); }
  return { r: S.rot, a: Rotation.totals(S.rot.a, S.a.a, S.a.b), b: Rotation.totals(S.rot.b, S.b.a, S.b.b) };
}
// One slip, in words. many: the same slip added up over the fight.
function slip(x, many) {
  if (x.kind === 'cap') return many ? ['Sitting at full energy', `${plus(x.n, 'time')}, ${sec(x.total)} in all. About ${f0(x.lostAll)} energy never came in, enough for about ${plus(x.buildsAll, 'more builder')}.`] : [`Energy full for ${sec(x.len)}`, `About ${f0(x.lost)} energy never came in.`];
  if (x.kind === 'waste') return many ? [`${x.key} cut short`, `${x.n === 1 ? 'Once' : x.n + ' times'}. It ticked ${times(x.ran)} out of a possible ${x.could}. Put it on something that will live long enough.`]
    : [`${x.key} ticked ${x.ticks ? times(x.ticks) + ` out of ${x.full}` : 'zero times'}`, x.end ? 'The fight was about to end.' : 'Its target probably died or moved out of it.'];
  if (x.kind === 'zone') { const k = names(x.keys), w = x.keys.length > 1 ? 'were' : 'was';
    if (x.how === 'early') return many ? ['Went in before your shots were used', `${plus(x.n, 'time')}. A shot sat ready for ${sec(x.total)} in all while you couldn't fire. Use every shot first, then go in.`] : [`Went in too soon for ${k}`, `${x.keys.length > 1 ? 'They were' : 'It was'} ready before you could swing, and waited ${sec(x.len)}. Shoot first, then go in.`];
    return many ? ['Shots came back before you were in range', `${plus(x.n, 'time')}, ${sec(x.total)} in all. Start walking out about a second before a shot is ready.`] : [`${k} ${w} ready before you were back in range`, `${x.keys.length > 1 ? 'They' : 'It'} waited ${sec(x.len)}. Start walking out about a second sooner.`]; }
  if (x.kind === 'gap' && 'hurt' in x) return many ? ['Pauses while the raid was hurt', `${plus(x.n, 'pause')} adding up to ${sec(x.total)}. Start a heal early, and stop it if nobody needs it.`] : [`Nothing cast for ${sec(x.len)}`, `${x.hurt ? `The raid took ${f0(x.hurt)} damage around then. ` : ''}${x.up.length ? `${names(x.up)} ${x.up.length > 1 ? 'were' : 'was'} ready.` : ''}`];
  if (x.kind === 'gap') return many ? x.lowMana ? ['Gaps while nearly out of mana', `${plus(x.n, 'gap')} adding up to ${sec(x.total)}, with under 10% mana. The fix is mana: potions, gear, buffs and cheaper spells, rather than pressing faster.`] : ['Gaps of a second or more', `${plus(x.n, 'gap')} adding up to ${sec(x.total)}. That's room for about ${plus(x.missedAll, 'more cast')}.`]
    : [`Nothing cast for ${sec(x.len)}`, (x.stopped ? `You started ${x.stopped} and it never finished. ` : '') + (x.lowMana ? 'You were almost out of mana.' : x.up.length ? `${names(x.up)} ${x.up.length > 1 ? 'were' : 'was'} ready.` : x.swing ? 'All your shots were on cooldown and Raptor Strike was ready, so this was a good time to go in.' : 'None of your main cooldowns were ready.')];
  if (x.kind === 'small') return ['Short pauses between casts', `${plus(x.n, 'pause')} under a second, ${sec(x.total / x.n)} on average and ${sec(x.total)} in total. Press the next spell before the current one ends.`];
  if (x.kind === 'choice') return [`Cast ${x.key} while ${x.x} was ready`, many ? `You did this ${times(x.n)}. Cast ${x.x} first, then ${x.key}.` : `${x.x} first, then ${x.key}, would have done more.`];
  if (x.kind === 'late') return [many ? `Press ${x.key} sooner` : `${x.key} came ${sec(x.len)} late`, many ? `It sat ready for ${sec(x.total)} over ${times(x.n) === 'once' ? 'one use' : x.n + ' uses'}. It doesn't take up a global cooldown.` : 'It doesn\'t take up a global cooldown, so it can go in between other casts.'];
  if (x.kind === 'early') return [many ? `Let ${x.key} run longer` : `${x.key} put back on too early`, many ? `You renewed it early ${times(x.n)}.` : `It had about ${sec(x.len)} left.`];
  if (x.dual) return many ? ['Both weapons stopped swinging', `${x.n === 1 ? 'Once' : x.n + ' times'}, ${sec(x.total)} in all. Each stretch was too long for either weapon, so you were probably out of reach or facing away.`] : [`No swings for ${sec(x.len)}`, 'That\'s too long for either weapon, so you were probably out of reach or facing away.'];
  if (!x.by && (many ? x.outAll : x.out > 1000)) return [`${x.key} came late`, many ? `${x.n === 1 ? 'Once' : x.n + ' times'}, by ${sec(x.total)} in total. On ${x.outAll} of those you were out of shooting range for over a second.` : `By ${sec(x.len)}. You were out of shooting range for ${sec(x.out)} of it.`];
  return [x.by ? `${x.by} held up ${x.key}` : `${x.key} came late`, many ? `${x.n === 1 ? 'Once' : x.n + ' times'}, by ${sec(x.total)} in total.${x.by ? ` Start ${x.by} right after a shot.` : ' No cast bar was in the way, so look at the notes on each one below.'}` : `By ${sec(x.len)}.${x.by ? '' : ' No cast bar was in the way.'}`];
}
// What was happening around a slip, in words.
function around(x) {
  if (!(x.len >= 1000) || !/gap|cap|auto/.test(x.kind)) return ''; const s = Rotation.scene(S.P, x.t, x.t + x.len, S.Q), l = [];
  if (s.yards != null) l.push(s.yards >= 3 ? `You moved about ${f0(s.yards)} yards${s.theirs != null ? ` (${S.Q.name}: ${f0(s.theirs)})` : ''}.` : `You barely moved${s.theirs != null ? ` (${S.Q.name}: ${f0(s.theirs)} yards)` : ''}.`);
  if (s.swap) l.push('You were switching from an add back to the boss.');
  if (s.foes.length) l.push(`Enemies cast ${names(s.foes)}.`);
  if (s.took) l.push(`You took ${f0(s.took)} damage, mostly from ${s.hits[0]}.`);
  return l.length ? `<small class="soft">${esc(l.join(' '))}</small>` : '';
}
function conditions() {
  const { P, Q, a, b } = S, x = Rotation.conditions(P, a.a, a.b), y = Rotation.conditions(Q, b.a, b.b), no = '–', n = (v, u = '') => v == null ? no : f0(v) + u;
  const top = o => Object.entries(o).sort((i, j) => j[1] - i[1]), hits = [...new Set([...top(x.hits).slice(0, 5), ...top(y.hits).slice(0, 5)].map(h => h[0]))].sort((i, j) => (y.hits[j] || 0) + (x.hits[j] || 0) - (y.hits[i] || 0) - (x.hits[i] || 0));
  const foes = [...new Set([...Object.keys(x.foes), ...Object.keys(y.foes)])].map(k => [k, x.foes[k], y.foes[k]]).sort((i, j) => ((j[1] || j[2]).yards || 0) - ((i[1] || i[2]).yards || 0)).slice(0, 12);
  if (x.yards == null && !x.known) return '';
  return `<h2>Movement, enemy casts and damage taken</h2><p><span class="y">You</span> &nbsp; <span class="t">${esc(Q.name)}</span></p><div class="scroll"><table><tbody><tr><td><b>Distance moved</b></td><td>${two(n(x.yards, ' yards'), n(y.yards, ' yards'))}</td></tr><tr><td><b>Damage taken</b></td><td>${two(n(x.took), n(y.took))}</td></tr>${hits.map(h => `<tr><td>${esc(h)}</td><td>${two(n(x.hits[h] || 0), n(y.hits[h] || 0))}</td></tr>`).join('')}</tbody></table></div>
    ${foes.length ? `<p class="soft">Distance is the average moved in the 5 seconds after each cast. Casts that moved you most come first.</p><div class="scroll"><table><thead><tr><th>Enemy cast</th><th>Times</th><th>Moved after</th></tr></thead><tbody>${foes.map(([k, u, v]) => `<tr><td><b>${esc(k)}</b><br><small class="soft">${esc((u || v).by)}, ${(u || v).at.slice(0, 6).map(t => clock(t)).join(', ')}${(u || v).at.length > 6 ? '…' : ''}</small></td><td>${two(u ? u.at.length : 0, v ? v.at.length : 0)}</td><td>${two(n(u?.yards, ' yd'), n(v?.yards, ' yd'))}</td></tr>`).join('')}</tbody></table></div>` : !x.known ? '<p class="soft">This comparison was saved before LogDuel read enemy casts and damage taken. Load the two logs again to see them.</p>' : '<p class="soft">The log shows no enemy casts here.</p>'}`;
}
// Both players' numbers for their class, side by side. x and y are added up with the class's own add().
function playTable(m, [x, y], who) {
  return `<p><span class="y">You</span> &nbsp; <span class="t">${esc(who)}</span></p><div class="scroll"><table class="spells"><tbody>${m.rows.map(r => [r, x && r.show(x), y && r.show(y)]).filter(([, a, b]) => a != null || b != null).map(([r, a, b]) => `<tr><td><b>${esc(r.name)}</b><br><small class="soft">${esc(r.why)}</small></td><td>${two(a ?? '–', b ?? '–')}</td></tr>`).join('')}</tbody></table></div>`;
}
const tipList = l => `<ul class="todo">${l.map(t => `<li><b>${esc(t.title)}</b>${t.dps >= 1 ? `<em>~${f0(t.dps)} DPS</em>` : ''}<span>${esc(t.text)}</span></li>`).join('')}</ul>`;
const VIEWS = {
  rotation() {
    const { Q } = S, { r, a, b } = rotation(), A = S.a, same = S.P.cls === Q.cls, dps = (t, m) => t.cost / m.span * 1000, cost = n => n >= 1 ? '~' + f0(n) : '';
    const stat = (n, x, y) => `<div><span class="soft">${n}</span><strong>${x}</strong><span class="t">${y}</span></div>`, idle = t => sec(t.list.filter(x => x.kind === 'gap' || x.kind === 'small').reduce((s, x) => s + x.len, 0));
    const hab = Rotation.habits(a.list), theirs = new Map(Rotation.habits(b.list).map(h => [h.id, h])), one = a.list.filter(x => x.kind !== 'small').sort((x, y) => S.sort === 'time' ? x.t - y.t : y.cost - x.cost || (r.a.heal ? y.len - x.len : 0)), shown = S.more ? one : one.slice(0, 12);
    const use = [...new Set([...r.a.use, ...r.b.use].map(x => x.key))].map(k => [k, r.a.use.find(x => x.key === k), r.b.use.find(x => x.key === k)]).sort((x, y) => (y[1] ? y[1].v * (y[1].most - y[1].n) : 1e9) - (x[1] ? x[1].v * (x[1].most - x[1].n) : 1e9));
    const cell = (u, f) => u ? f(u) : '–';
    const top = r.a.heal || r.b.heal ? `<div class="big">${[['Pauses while the raid was hurt', t => t.list.filter(v => v.kind === 'gap').length], ['Time in those pauses', idle], ['Casts that would have fit', t => '~' + f0(t.missed)]].map(([n, f]) => stat(n, r.a.heal ? f(a) : '–', r.b.heal ? f(b) : '–')).join('')}</div>` : null;
    return `${top ?? `<div class="big">${stat('Damage left behind', r.a.energy && !r.a.pool ? '–' : `~${f0(dps(a, A))} DPS`, r.b.energy && !r.b.pool ? '–' : `~${f0(dps(b, S.b))} DPS`)}${r.a.pool && r.b.pool ? ['Builders you had energy for', 'Time at full energy', 'Energy that never came in'].map((n, i) => { const v = t => { const l = t.list.filter(x => x.kind === 'cap'), all = k => l.reduce((p, x) => p + x[k], 0); return ['~' + f0(t.missed), sec(all('len')), '~' + f0(all('lost'))][i]; }; return stat(n, v(a), v(b)); }).join('') : `${stat('Casts you had time for', '~' + f0(a.missed), '~' + f0(b.missed))}${stat(r.a.filler ? 'Time with nothing cast' : 'Idle with something ready', idle(a), idle(b))}${stat('Weaker spell first', r.a.energy ? '–' : a.n('choice'), r.b.energy ? '–' : b.n('choice'))}`}</div>`}
    ${r.a.heal ? '<p>A healer who isn\'t casting is only a problem while people are getting hurt, so only those pauses count here. Which spell to use depends on who needs it, so LogDuel doesn\'t judge that. The Healing tab looks at waste, mana and cooldowns.</p>' : !r.a.filler && !r.a.energy ? `<p>${esc(S.P.spec)} ${esc(S.P.cls)} has no spell to fill every pause with, so waiting while everything is on cooldown isn\'t counted against you.</p>` : ''}
    ${r.a.woven > 1000 ? `<p>You were out of shooting range for another ${clock(r.a.woven)} of the fight with nothing cast, mostly to weave. That isn\'t counted as a gap, because you can\'t cast in the dead zone. Shots left ready meanwhile are.</p>` : ''}
    ${r.a.pool ? `<p>Waiting for energy isn\'t counted against you, only time at full energy. The ${esc(mod()?.tab || 'class')} tab judges what you spent it on.</p>` : r.a.energy ? `<p>${esc(S.P.cls)} casts depend on ${S.P.cls === 'Warrior' ? 'rage' : 'energy'}, which LogDuel can't follow yet. It shows your gaps, but doesn't price them or judge which spell you chose, because you may have been waiting on purpose.</p>` : ''}
    <h2>Habits to fix first</h2>${hab.length ? (r.a.heal ? '' : `<p class="soft">Each figure is roughly how much damage it cost you over ${S.win === 'full' ? 'the fight' : 'this part of the fight'}. The biggest is first.</p>`) + `<ul class="todo">${hab.slice(0, 8).map(h => { const [t, d] = slip(h, true), o = theirs.get(h.id); return `<li><b>${esc(t)}</b>${cost(h.cost) ? `<em>${cost(h.cost)} damage</em>` : ''}<span>${esc(d)} ${same ? `<span class="t">${o ? `${h.kind === 'gap' || h.kind === 'small' ? sec(o.total) : times(o.n)}` : 'never'}</span>` : ''}</span></li>`; }).join('')}</ul>` : '<p>No clear mistakes in this part of the fight.</p>'}
    ${one.length ? `<h2>Moment by moment</h2><div class="seg"><button data-sort="cost" aria-pressed="${S.sort !== 'time'}">${r.a.heal ? 'Longest' : 'Costliest'} first</button><button data-sort="time" aria-pressed="${S.sort === 'time'}">In fight order</button></div><ul class="todo moments">${shown.map(x => { const [t, d] = slip(x); return `<li><b><time>${clock(x.t - A.a)}</time> ${esc(t)}</b>${cost(x.cost) ? `<em>${cost(x.cost)}</em>` : ''}<span>${esc(d)} ${around(x)}</span><button data-at="${Math.round(x.t - A.a)}" aria-label="Show ${clock(x.t - A.a)} on the timeline">Show me</button></li>`; }).join('')}</ul>${one.length > 12 ? `<button class="btn plain" data-more="1">${S.more ? 'Show fewer' : `Show all ${one.length}`}</button>` : ''}` : ''}
    ${use.length ? `<h2>Cooldowns over the whole fight</h2><p class="soft">Room for is the most casts that would fit if you pressed it the moment it was ready every time. No one reaches that for everything.</p><p><span class="y">You</span> &nbsp; <span class="t">${esc(Q.name)}</span></p><div class="scroll"><table><thead><tr><th>Ability</th><th>Casts</th><th>Room for</th><th>Sat unused</th><th>Cooldown</th></tr></thead><tbody>${use.map(([k, x, y]) => `<tr><td><span class="ab">${icon(k)}<span>${esc(k)}${(x || y).situational ? '<br><small class="soft">Only sometimes usable</small>' : ''}</span></span></td><td>${two(cell(x, u => u.n), cell(y, u => u.n))}</td><td>${two(cell(x, u => u.most), cell(y, u => u.most))}</td><td>${two(cell(x, u => sec(u.idle)), cell(y, u => sec(u.idle)))}</td><td>~${sec((x || y).cd)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    ${conditions()}
    <h2>How far to trust this</h2><p>These are estimates. ${r.a.heal ? 'Pauses are checked against the damage the whole raid took each second.' : 'Damage uses your own average for each spell in this fight, and cooldowns are read from how closely casts follow each other.'} The notes on movement, enemy casts and damage taken show what was going on, but LogDuel can't tell whether a mechanic forced you to stop, so some of these weren't your fault.</p>
    <p class="soft">Not judged: abilities that need a proc or a dodge, spells with too few casts to work out a cooldown${r.a.quiet ? `, ${plus(r.a.quiet, 'cast')} that did no damage` : ''}${r.a.away ? `, and ${sec(r.a.away)} when you seemed to be away from the boss` : ''}.</p>`;
  },
  summary() {
    const { a, b, ex, ad, P, Q } = S, m = Math.max(1, ...Object.values(ex.tot).map(Math.abs)), luck = Core.critLuck(a, b);
    const U = say2(), F = U.causes, heal = S.by === 'heal';
    const stat = (n, x, y) => `<div><span class="soft">${n}</span><strong>${x}</strong><span class="t">${y}</span></div>`;
    return `<div class="big">${stat('Your ' + U.rate, f0(a.dps), f0(b.dps))}${heal ? stat('Overhealing', pct(a.over), pct(b.over)) : ''}${stat('Casts a minute', f1(a.castsPerMin), f1(b.castsPerMin))}${stat(heal ? 'Crit rate' : 'Crit rate, direct hits', pct(a.crit), pct(b.crit))}${stat('Time not casting', '~' + pct(a.idleShare), '~' + pct(b.idleShare))}</div>
    ${ad.notes.map(n => `<p class="soft">${esc(n.text)}</p>`).join('')}
    <div class="cols"><div><h2>${heal ? 'What was different' : 'What to change first'}</h2>${ad.todo.length ? `<p class="soft">The ones with ${heal ? 'an' : 'a'} ${U.rate} figure come first, biggest first.</p><ul class="todo">${ad.todo.map(t => `<li><b>${esc(t.title)}</b>${t.impact ? `<em>${signed(t.impact)} ${U.rate}</em>` : ''}<span>${esc(t.text)}</span><button data-tab="${t.tab}" ${t.key ? `data-key="${esc(t.key)}"` : ''}>Show me</button></li>`).join('')}</ul>` : '<p>Nothing stands out in this part of the fight.</p>'}
    ${ad.good.length ? `<h3>${heal ? 'Where you healed more' : 'What you do better'}</h3><ul class="todo">${ad.good.map(t => `<li><b>${esc(t.text)}</b></li>`).join('')}</ul>` : ''}</div>
    <div><h2>Where the gap comes from</h2><p class="soft">These four add up to your ${signed(ex.gap)} ${U.rate} difference.</p><div class="why">${F.map(([k, n]) => `<div><span>${n}</span><i><u class="${ex.tot[k] > 0 ? 'up' : ''}" style="width:${Math.abs(ex.tot[k]) / m * 50}%"></u></i><span class="${sgn(ex.tot[k])}">${signed(ex.tot[k])}</span></div>`).join('')}</div>
    <p class="small soft">${heal ? 'The number of heals reflects your button presses and how much healing was needed. Heal size reflects gear, talents and spell rank.' : 'Attack count reflects your button presses, haste and uptime. Hit size reflects gear, buffs, talents and spell rank.'} ${luck ? 'The crit difference is small enough to be luck.' : 'The crit difference is bigger than luck usually gives.'}</p>
    <h2>${U.Noun} over the fight</h2><p><span class="y">You</span> &nbsp; <span class="t">${esc(Q.name)}</span></p><div class="chart" id="chart"></div></div></div>`;
  },
  damage() {
    const { a, b, ex, Q } = S, U = say2(), heal = S.by === 'heal', m = Math.max(1, ...ex.rows.map(r => Math.abs(r.gap))), tg = [...new Set([...Object.keys(a.targets), ...Object.keys(b.targets)])], no = '–';
    const e = { landed: 0, attempts: 0, misses: 0, dmg: 0, over: 0, avg: 0, max: 0, crit: null };
    return `<h2>${U.Noun} by ability</h2><p class="soft">Sorted by where you lose the most to ${esc(Q.name)}. Different ranks of a spell are counted together. The total crit rate leaves out damage-over-time ticks.</p><p><span class="y">You</span> &nbsp; <span class="t">${esc(Q.name)}</span></p>
    <div class="scroll"><table><thead><tr><th>Ability</th><th>${U.rate}</th><th>Gap</th><th>${heal ? 'Heals' : 'Hits'} a minute</th><th>Average ${U.one}</th><th>Crit</th><th>${heal ? 'Overhealing' : 'Missed'}</th><th>Biggest ${U.one}</th></tr></thead><tbody>${ex.rows.map(r => { const x = a.abilities[r.key] || e, y = b.abilities[r.key] || e, mi = z => !z.attempts ? no : heal ? pct(z.over / Math.max(1, z.dmg + z.over)) : pct(z.misses / z.attempts), n = z => z ? f0(z) : no, c = z => z.crit == null ? no : pct(z.crit);
      return `<tr><td><span class="ab">${icon(r.key)}${esc(r.key)}</span></td><td>${two(f0(r.you), f0(r.them))}</td><td class="${sgn(r.gap)}">${signed(r.gap)}</td><td>${two(f1(x.attempts / a.min), f1(y.attempts / b.min))}</td><td>${two(n(x.avg), n(y.avg))}</td><td>${two(c(x), c(y))}</td><td>${two(mi(x), mi(y))}</td><td>${two(n(x.max), n(y.max))}</td></tr>`; }).join('')}
    <tr><td><b>Total</b></td><td>${two(f0(a.dps), f0(b.dps))}</td><td class="${sgn(ex.gap)}">${signed(ex.gap)}</td><td></td><td></td><td>${two(pct(a.crit), pct(b.crit))}</td><td></td><td></td></tr></tbody></table></div>
    <h2>Why each ability differs</h2><p class="soft">${U.rate} you gain or lose from each cause.</p><div class="scroll"><table><thead><tr><th>Ability</th>${U.heads.map(h => `<th>${h}</th>`).join('')}<th>Total</th></tr></thead><tbody>${ex.rows.map(r => `<tr><td><b>${esc(r.key)}</b></td>${['use', 'size', 'crit', 'land', 'gap'].map(k => `<td class="${sgn(r[k])}">${signed(r[k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <h2>${U.Noun} by target</h2><table><thead><tr><th>Target</th><th><span class="y">You</span></th><th><span class="t">${esc(Q.name)}</span></th></tr></thead><tbody>${tg.sort((x, y) => (b.targets[y] || 0) - (b.targets[x] || 0)).map(t => `<tr><td>${esc(t)}</td><td>${pct((a.targets[t] || 0) / (a.total || 1))}</td><td>${pct((b.targets[t] || 0) / (b.total || 1))}</td></tr>`).join('')}</tbody></table>`;
  },
  casts() {
    const { a, b, Q } = S, seg = [['time', 'Timeline'], ['order', 'Order, step by step'], ['ability', 'By ability']];
    return `<div class="seg">${seg.map(([k, n]) => `<button data-view="${k}" aria-pressed="${S.view === k}">${n}</button>`).join('')}</div>${CASTS[S.view]()}
    ${S.view === 'ability' ? '' : `<h2>Longest gaps between casts</h2><p class="soft">${S.P.role === 'heal' ? 'Pausing is fine when nobody is hurt. The Rotation tab lists only the pauses while the raid was taking damage.' : Core.onEnergy(S.P) ? 'Many of these are waiting for energy, which is fine. The Rotation tab shows when your energy was full.' : `An estimate that assumes a 1.5 second global cooldown. ${Classes.of(S.P) === Classes.ALL.Hunter ? 'Time out of shooting range to weave is left out. ' : ''}Movement and boss mechanics can cause these too.`}</p><div class="pair">${[[a, 'y', 'You'], [b, 't', Q.name]].map(([m, c, n]) => `<div><b class="${c}">${esc(n)}</b><p>${m.holes.slice(0, 5).map(h => `${f1((h[1] - h[0]) / 1000)} s at ${clock(h[0])}`).join('<br>') || 'None over 1.5 seconds'}</p></div>`).join('')}</div>`}`;
  },
  play() {
    const { P, Q } = S, m = mod(), x = m.play(P), y = m.play(Q), tips = m.advice(P, m.sheet(P), x).map(t => ({ ...t, text: t.text + (t.at?.length ? ` First at ${t.at.slice(0, 5).map(v => clock(v)).join(', ')}.` : '') })), todo = tips.length ? `<h2>What to change</h2>${tipList(tips)}` : '';
    if (!x) return `<h2>${esc(m.tab)}</h2><p>${esc(m.only)}</p>${todo}`;
    const logs = m.logs ? m.logs(x) : [m.log(x)], cell = c => typeof c === 'object' ? `<td class="${c.bad ? 'neg' : ''}">${esc(c.t)}</td>` : `<td>${esc(c)}</td>`;
    return `<h2>${esc(m.tab)}</h2><p class="soft">${esc(m.intro)}</p>${playTable(m, [m.add([x]), m.add([y])], Q.name)}${todo}
    ${logs.map(l => `<h2>${esc(l.title)}</h2>${l.note ? `<p class="soft">${esc(l.note)}</p>` : ''}${l.rows.length ? `<div class="scroll"><table><thead><tr>${l.head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${l.rows.map(r => `<tr>${r.map(cell).join('')}</tr>`).join('')}</tbody></table></div>` : ''}`).join('')}${m === Classes.ALL.Hunter ? coachPart([P], 'coach-one') : ''}`;
  },
  spells() {
    const { P, Q } = S, m = kin(), x = m.sheet(P), y = m.sheet(Q), t = [m.talents(P.tree), m.talents(Q.tree)], n = v => v == null ? '–' : f0(v), d = v => v == null ? '–' : f1(v);
    const rows = x ? Object.keys(m.SPELLS).filter(k => x.rows[k].casts || y?.rows[k].casts) : [];
    const all = [...m.T.values()].filter(v => t[0]?.has(v.name) || t[1]?.has(v.name)), KIND = { damage: 'Damage', cooldown: 'Cooldown', mana: 'Mana', energy: 'Energy', points: 'Combo points', pet: 'Pet only', healing: 'Healing', both: 'Damage and healing', crit: 'Crit', defense: 'Survival' };
    const healing = m.heal && x ? `<h2>What each heal does</h2><p class="soft">${esc(m.footnote)}</p><p><span class="y">You</span> &nbsp; <span class="t">${esc(Q.name)}</span></p><div class="scroll"><table class="spells"><thead><tr><th>Spell</th><th>Casts</th><th>Normal heal</th><th>Crit</th><th>Overhealing</th><th>Mana paid</th><th>Healing per mana</th><th>Healing per second of casting</th></tr></thead><tbody>${rows.map(k => { const a = x.rows[k], b = y?.rows[k] || {}, p = v => v == null ? '–' : pct(v); return `<tr><td><b>${esc(k)}</b><br><small class="soft">${esc(m.SPELLS[k].tip)}</small></td><td>${two(a.casts, b.casts ?? '–')}</td><td>${two(n(a.hit), n(b.hit))}</td><td>${two(p(a.crit), p(b.crit))}</td><td>${two(p(a.over), p(b.over))}</td><td>${two(n(a.mana), n(b.mana))}</td><td>${two(d(a.perMana), d(b.perMana))}</td><td>${two(n(a.perSec), n(b.perSec))}</td></tr>`; }).join('')}</tbody></table></div>` : null;
    const lost = [...new Set([t[0], t[1]].flatMap(v => (v?.unknown || []).map(u => u[0])))];
    return `${healing || `<h2>What each spell should hit for</h2>${x ? `<p class="soft">A normal hit before armor, worked out from the tooltip, ${esc(m.sheetNote(x))}, next to what the log shows. A real hit well below the estimate usually means ${esc(m.sheetHint)}.</p><p><span class="y">You</span> &nbsp; <span class="t">${esc(Q.name)}</span></p>
    <div class="scroll"><table class="spells"><thead><tr><th>Spell</th><th>Before talents</th><th>Talents</th><th>Should hit</th><th>Did hit</th><th>Damage a cast</th><th>${m.cost} paid</th><th>Damage per ${m.cost.toLowerCase()}</th></tr></thead><tbody>${rows.map(k => { const a = x.rows[k], b = y?.rows[k] || {}; return `<tr><td><b>${esc(k)}</b><br><small class="soft">${esc(m.SPELLS[k].tip)}</small></td><td>${two(n(a.base), n(b.base))}</td><td>${two('×' + a.mult.toFixed(2), b.mult ? '×' + b.mult.toFixed(2) : '–')}</td><td>${two(n(a.should), n(b.should))}</td><td>${two(n(a.did), n(b.did))}</td><td>${two(n(a.each), n(b.each))}</td><td>${two(n(a.mana), n(b.mana))}</td><td>${two(d(a.perMana), d(b.perMana))}</td></tr>`; }).join('')}</tbody></table></div>
    <p class="soft small">${esc(m.footnote)}</p>` : /^SAMPLE/.test(P.code) ? '<p>The sample is made up, so there are no real spell numbers to check. Compare a real log to see them here.</p>' : '<p>This log doesn\'t hold the attack power and weapon needed to work this out.</p>'}`}
    <h2>Talents</h2>${t[0] ? `<p class="soft">Rows in bold differ between you and ${esc(Q.name)}.</p><div class="scroll"><table class="spells"><thead><tr><th>Talent</th><th>Points</th><th>Helps</th></tr></thead><tbody>${all.map(v => { const a = t[0].has(v.name), b = t[1]?.has(v.name) ?? 0, f = m.FOR[v.name]; return `<tr><td>${a !== b ? `<b>${esc(v.name)}</b>` : esc(v.name)}<br><small class="soft">${esc(v.tree)}. ${esc(m.textOf(v.name, a || b))}</small></td><td>${two(`${a}/${v.max}`, t[1] ? `${b}/${v.max}` : '–')}</td><td>${KIND[f] || 'Not raid damage'}</td></tr>`; }).join('')}</tbody></table></div>${lost.length ? `<p class="soft">${lost.length > 1 ? `${lost.length} talents in these logs aren't` : 'One talent in these logs isn\'t'} in LogDuel's list, so ${lost.length > 1 ? 'they\'re' : 'it\'s'} left out here.</p>` : ''}` : '<p>This log doesn\'t include talents.</p>'}`;
  },
  buffs() {
    const { a, b, Q } = S, E = { up: 0, count: 0, bands: [], share: null };
    const strip = (x, y, k = 'bands') => `<div class="strip">${[[x, a], [y, b]].map(([z, m]) => `<i>${(z[k] || []).map(([s, e]) => `<b style="left:${(s - m.a) / m.span * 100}%;width:${Math.max(.3, (e - s) / m.span * 100)}%"></b>`).join('')}</i>`).join('')}</div>`;
    const up = v => v.pullOnly ? 'At pull' : pct(v.up), rows = [...new Set([...Object.keys(a.buffs), ...Object.keys(b.buffs)])].map(n => [n, a.buffs[n] || E, b.buffs[n] || E]).filter(r => r[1].up || r[2].up || r[1].pull || r[2].pull).sort((x, y) => (y[2].up - y[1].up) - (x[2].up - x[1].up));
    const head = l => `<div class="bf hd"><b>${l}</b><div class="strip">When it was up</div><span class="y" style="justify-self:end">You</span><span class="t" style="justify-self:end">Them</span><span class="bd">${say2().Noun} during</span></div>`;
    const ds = [...new Set([...Object.keys(a.debuffs), ...Object.keys(b.debuffs)])], Z = { own: 0, all: 0 };
    const own = ds.filter(n => a.debuffs[n]?.own || b.debuffs[n]?.own), raid = ds.filter(n => !own.includes(n));
    const deb = (n, k) => { const x = a.debuffs[n] || Z, y = b.debuffs[n] || Z; return `<div class="bf"><span class="ab" style="text-align:left">${icon(n)}${esc(n)}</span>${strip(x, y, k + 'Bands')}<span>${pct(x[k])}</span><span class="${y[k] - x[k] > .1 ? 'neg' : ''}">${pct(y[k])}</span><span class="bd"></span></div>`; };
    return `<h2>Buffs</h2><p class="soft">Sorted by what ${esc(Q.name)} had and you didn't. ${say2().Noun} during is the share of all your ${say2().noun} done while a short buff was up.</p>${head('Buff')}${rows.map(([n, x, y]) => `<div class="bf"><span class="ab" style="text-align:left">${icon(n)}${esc(n)}</span>${strip(x, y)}<span>${up(x)}</span><span class="${y.up - x.up > .1 ? 'neg' : ''}">${up(y)}</span><span class="bd">${x.share != null || y.share != null ? `${x.share != null ? pct(x.share) : '–'} / ${y.share != null ? pct(y.share) : '–'}` : ''}</span></div>`).join('') || '<p>No buffs were recorded.</p>'}
    <h2>Your own debuffs on the boss</h2>${own.length ? head('Debuff').replace(/(Damage|Healing) during/, '') + own.map(n => deb(n, 'own')).join('') : '<p>Neither of you kept a debuff on the boss.</p>'}
    ${raid.length ? `<h2>Debuffs from the rest of the raid</h2><p class="soft">These raise your damage but aren't yours to cast.</p>${raid.sort((x, y) => (b.debuffs[y]?.all || 0) - (a.debuffs[y]?.all || 0) - (b.debuffs[x]?.all || 0) + (a.debuffs[x]?.all || 0)).map(n => deb(n, 'all')).join('')}` : ''}`;
  },
  gear() {
    const { P, Q, ad } = S, it = g => g ? `<div><a href="https://www.wowhead.com/forever/item=${+g.id}" target="_blank" rel="noopener">${esc(g.name)}</a>${g.ilvl > 1 ? ` <span class="soft">${g.ilvl}</span>` : ''}${g.enchant ? `<p>${esc(g.enchant)}</p>` : ''}${g.temp ? `<p>${esc(g.temp)}</p>` : ''}</div>` : '<div class="soft">Empty</div>';
    const st = [...new Set([...Object.keys(P.stats), ...Object.keys(Q.stats)])], num = v => v == null ? '–' : typeof v === 'number' ? (v % 1 ? f1(v) : f0(v)) : esc(v);
    const slots = Core.SLOTS.map((s, i) => [s, P.gear[i], Q.gear[i]]).filter(r => r[1] || r[2]), ta = p => p.talents.length === 3 && p.talents.every(t => t.id <= 61) ? p.talents.map(t => t.id).join(' / ') : p.talents.length ? p.talents.map(t => t.name).filter(Boolean).join(', ') : 'Not recorded';
    const hd = `<div class="gr hd"><span></span><span class="y">You</span><span class="t">${esc(Q.name)}</span></div>`;
    return `<h2>Gear</h2><p class="soft">${ad.ilvl[0] && ad.ilvl[1] ? `Average item level: you ${f1(ad.ilvl[0])}, them ${f1(ad.ilvl[1])}. ` : ''}Slots that match are greyed out.</p>${slots.length ? hd + slots.map(([s, x, y]) => `<div class="gr ${x && y && x.id === y.id && x.enchant === y.enchant && x.temp === y.temp ? 'same' : ''}"><span>${s}</span>${it(x)}${it(y)}</div>`).join('') : '<p>These logs don\'t include gear. Advanced Combat Logging has to be on when the log is recorded.</p>'}
    <h2>Stats at the pull</h2>${st.length ? `<table><thead><tr><th>Stat</th><th><span class="y">You</span></th><th><span class="t">Them</span></th><th>Gap</th></tr></thead><tbody>${st.map(s => `<tr><td>${esc(s)}</td><td>${num(P.stats[s])}</td><td>${num(Q.stats[s])}</td><td class="${typeof P.stats[s] === 'number' && P.stats[s] < Q.stats[s] ? 'neg' : ''}">${typeof P.stats[s] === 'number' && typeof Q.stats[s] === 'number' ? signed(P.stats[s] - Q.stats[s], (P.stats[s] - Q.stats[s]) % 1 ? 1 : 0) : ''}</td></tr>`).join('')}</tbody></table>` : '<p>These logs don\'t include stats.</p>'}
    <h2>Talents</h2><div class="pair"><div><b class="y">You</b><p>${esc(ta(P))}</p></div><div><b class="t">${esc(Q.name)}</b><p>${esc(ta(Q))}</p></div></div>`;
  }
};
const keysCast = () => [...new Set([...S.a.own, ...S.b.own].map(c => c.key))].sort();
const CASTS = {
  time() {
    const { a, b, Q, P, zoom: z } = S, end = Math.max(a.span, b.span), W = Math.max(320, end / 1000 * z + 50), step = z >= 40 ? 2 : z >= 20 ? 5 : 10;
    const X = (t, m) => (t - m.a) / 1000 * z;
    const lane = (m, p, cls, name) => {
      const ends = [-99, -99, -99], buff = p.buffs[S.shade]?.bands || [];
      const html = m.own.map(c => { const x = X(Math.max(m.a, c.begin), m); let r = ends.findIndex(e => x >= e); if (r < 0) r = 2; ends[r] = x + 31; const w = X(c.t, m) - x;
        return `${w > 8 ? `<i class="bari ${S.only && S.only !== c.key ? 'dim' : ''}" style="left:${x}px;top:${26 + r * 33 + 13}px;width:${w}px"></i>` : ''}<button class="cast ${S.only && S.only !== c.key ? 'dim' : ''}" style="left:${x}px;top:${26 + r * 33}px" aria-label="${esc(c.key)} at ${clock(c.begin - m.a)}" data-pop="${esc(`${((c.begin - m.a) / 1000).toFixed(1)} s: ${c.key}${c.t - c.begin > 50 ? ` (${((c.t - c.begin) / 1000).toFixed(1)} s cast)` : ''}${c.target ? '\non ' + c.target : ''}${c.mana != null ? '\nMana ' + pct(c.mana) : ''}`)}">${icon(c.key)}</button>`; }).join('');
      const au = Object.entries(m.autos).map(([k, v]) => v.when.map(t => `<i class="au ${k === 'Melee' ? 'm' : ''}" style="left:${X(t, m)}px;top:129px" data-pop="${((t - m.a) / 1000).toFixed(1)} s: ${esc(k)}"></i>`).join('')).join('');
      return `<div class="lane ${cls}" style="height:144px">${buff.filter(x => x[1] > m.a && x[0] < m.b).map(([s, e]) => `<i class="sh" style="left:${X(Math.max(s, m.a), m)}px;width:${(Math.min(e, m.b) - Math.max(s, m.a)) / 1000 * z}px"></i>`).join('')}<span class="nm ${cls === 'them' ? 't' : 'y'}">${esc(name)}</span>${html}${au}</div>`;
    };
    const ticks = []; for (let s = 0; s <= end / 1000; s += step) ticks.push(`<span style="left:${s * z}px">${clock(s * 1000)}</span>`);
    const bf = [...new Set([...Object.entries(a.buffs), ...Object.entries(b.buffs)].filter(([, v]) => v.up > .005 && v.up < .95).map(x => x[0]))].sort();
    return `<h2>Cast timeline</h2><p class="soft">Both fights start at 0:00. Tap or hover on a cast for details. Round dots are ranged autos and diamonds are melee swings.</p>
    <div class="tools"><label>Highlight<select id="t-only"><option value="">Every ability</option>${keysCast().map(k => `<option ${k === S.only ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select></label><label>Shade time with<select id="t-shade"><option value="">No buff</option>${bf.map(k => `<option ${k === S.shade ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select></label><button class="btn plain" id="z-out">Zoom out</button><button class="btn plain" id="z-in">Zoom in</button></div>
    <div class="lanes" id="lanes" tabindex="0"><div style="width:${W}px"><div class="axis">${ticks.join('')}</div>${S.mark != null ? `<i class="mark" style="left:${S.mark / 1000 * z}px"></i>` : ''}${lane(a, P, '', 'You')}${lane(b, Q, 'them', Q.name)}</div></div>`;
  },
  order() {
    const { a, b, Q } = S, rel = (m, c) => ({ key: c.key, t: c.begin - m.a }), rows = Core.align(a.own.map(c => rel(a, c)), b.own.map(c => rel(b, c)));
    const same = rows.filter(([x, y]) => x && y && x.key === y.key).length, cell = (c, k, m) => c ? `<div class="${m ? '' : k}"><time>${(c.t / 1000).toFixed(1)}</time>${icon(c.key)}<span>${esc(c.key)}</span></div>` : '<div class="no"></div>';
    return `<h2>Cast order</h2><p class="soft">The two orders are lined up so matching casts sit side by side. Coloured cells are where you differ. A dashed cell means the other player fitted in a cast you didn't, or the reverse.</p><p>${same} of ${rows.length} steps match.</p>
    <div class="ord"><div class="hd"><span class="y">You</span><span class="t">${esc(Q.name)}</span><span class="d">Your delay</span></div>${rows.slice(0, S.rows).map(([x, y]) => { const m = x && y && x.key === y.key, d = m ? (x.t - y.t) / 1000 : 0; return `<div>${cell(x, 'ya', m)}${cell(y, 'ta', m)}<span class="d ${m && d > 2 ? 'neg' : ''}">${m ? signed(d, 1) + ' s' : ''}</span></div>`; }).join('')}</div>${rows.length > S.rows ? `<button class="btn plain" id="more">Show ${Math.min(60, rows.length - S.rows)} more steps</button>` : ''}`;
  },
  ability() {
    const { a, b, Q } = S, E = { casts: [], cpm: 0 }, t = x => x.first == null ? '–' : clock(x.first), g = x => x.gap ? f1(x.gap / 1000) + ' s' : '–', nx = x => x.next ? `${esc(x.next.key)} ${pct(x.next.share)}` : '–';
    const rows = keysCast().map(k => [k, a.abilities[k] || E, b.abilities[k] || E]).sort((x, y) => (y[2].cpm - y[1].cpm) - (x[2].cpm - x[1].cpm)), au = [...new Set([...Object.keys(a.autos), ...Object.keys(b.autos)])], z = { n: 0, perMin: 0, late: 0, longest: 0 };
    return `<h2>Casts by ability</h2><p class="soft">Sorted by what ${esc(Q.name)} casts more often than you.</p><p><span class="y">You</span> &nbsp; <span class="t">${esc(Q.name)}</span></p><div class="scroll"><table><thead><tr><th>Ability</th><th>Casts</th><th>A minute</th><th>First use</th><th>Usual gap</th><th>Usually followed by</th></tr></thead><tbody>${rows.map(([k, x, y]) => `<tr><td><span class="ab">${icon(k)}${esc(k)}</span></td><td>${two(x.casts.length, y.casts.length)}</td><td>${two(f1(x.cpm), f1(y.cpm))}</td><td>${two(t(x), t(y))}</td><td>${two(g(x), g(y))}</td><td>${two(nx(x), nx(y))}</td></tr>`).join('')}</tbody></table></div>
    ${au.length ? `<h2>Auto attacks</h2><p class="soft">A late attack came at least a third slower than that player's usual rhythm.${a.autos.Melee?.dual || b.autos.Melee?.dual ? ' With two weapons, the log doesn\'t say which one swung, so the usual gap mixes both and only a stretch too long for either one counts as late.' : ''}</p><div class="scroll"><table><thead><tr><th>Attack</th><th>Count</th><th>A minute</th><th>Usual gap</th><th>Late</th><th>Longest gap</th></tr></thead><tbody>${au.map(k => { const x = a.autos[k] || z, y = b.autos[k] || z; return `<tr><td><b>${esc(k)}</b></td><td>${two(x.n, y.n)}</td><td>${two(f1(x.perMin), f1(y.perMin))}</td><td>${two(g(x), g(y))}</td><td>${two(x.late, y.late)}</td><td>${two(f1(x.longest / 1000) + ' s', f1(y.longest / 1000) + ' s')}</td></tr>`; }).join('')}</tbody></table></div>${a.swaps || b.swaps ? `<p>Weaving: you switched between shots and swings ${f1(a.swaps)} times a minute, and ${esc(Q.name)} ${f1(b.swaps)}.</p>` : ''}` : ''}`;
  }
};
function chart() {
  const el = $('chart'); if (!el) return; const { a, b, Q } = S, w = el.clientWidth, h = 240, end = Math.max(a.span, b.span), top = Math.max(a.total, b.total) || 1, L = 46, B = 24, x = t => L + t / end * (w - L - 8), y = v => h - B - v / top * (h - B - 14);
  const path = m => { let d = `M${x(0)} ${y(0)}`, last = 0; for (const [t, v] of m.cumulative) { const X = x(t - m.a); if (X - last > 1.5) { d += `L${X.toFixed(1)} ${y(v).toFixed(1)}`; last = X; } } return d + `L${x(m.span)} ${y(m.total)}`; };
  const short = v => v >= 1e6 ? (v / 1e6).toFixed(1) + 'm' : Math.round(v / 1e3) + 'k', raw = top / 3, mag = 10 ** Math.floor(Math.log10(raw)), st = [1, 2, 5, 10].map(k => k * mag).find(k => k >= raw), ys = []; for (let v = 0; v <= top; v += st) ys.push(v);
  const xs = [], xst = end > 240000 ? 60000 : end > 60000 ? 30000 : 10000; for (let t = 0; t <= end; t += xst) xs.push(t);
  el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Total ${say2().noun} over time for both players">${ys.map(v => `<line x1="${L}" x2="${w - 8}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${short(v)}</text>`).join('')}${xs.map(t => `<text x="${x(t)}" y="${h - 5}" text-anchor="middle">${clock(t)}</text>`).join('')}<path d="${path(b)}" fill="none" stroke="var(--them)" stroke-width="2"/><path d="${path(a)}" fill="none" stroke="var(--you)" stroke-width="2"/><line id="cx" y1="8" y2="${h - B}" stroke="var(--soft)" visibility="hidden"/></svg>`;
  const at = (m, t) => { let v = 0; for (const [s, c] of m.cumulative) { if (s - m.a > t) break; v = c; } return v; };
  el.onpointermove = e => { const r = el.getBoundingClientRect(), t = Math.max(0, Math.min(end, (e.clientX - r.left - L) / (w - L - 8) * end)), c = $('cx'); c.setAttribute('x1', x(t)); c.setAttribute('x2', x(t)); c.setAttribute('visibility', 'visible'); pop(`${clock(t)}\nYou ${f0(at(a, t))}\n${Q.name} ${f0(at(b, t))}`, e); };
  el.onpointerleave = () => { hide(); $('cx')?.setAttribute('visibility', 'hidden'); };
}
const tip = $('pop');
function pop(text, e) { tip.innerHTML = esc(text).replace(/\n/g, '<br>'); tip.hidden = false; const w = tip.offsetWidth, h = tip.offsetHeight; tip.style.left = Math.max(6, Math.min(innerWidth - w - 6, e.clientX + 12)) + 'px'; tip.style.top = (e.clientY - h - 12 < 6 ? e.clientY + 18 : e.clientY - h - 12) + 'px'; }
const hide = () => { tip.hidden = true; };
let keep = 0; function linkScroll() { const l = $('lanes'); l.scrollLeft = keep; l.onscroll = () => { keep = l.scrollLeft; hide(); }; }

/* ---------- events ---------- */
const route = () => { const h = location.hash.slice(1); if ([...TABS, ['play'], ['spells']].some(t => t[0] === h)) S.tab = h; };
const go = t => { S.tab = t; try { history.replaceState(null, '', '#' + t); } catch { /* not allowed here */ } draw(); };
$('out').addEventListener('click', e => {
  const b = e.target.closest('button'); const c = e.target.closest('[data-pop]'); if (c) return pop(c.dataset.pop, e); if (!b) return hide();
  if (b.dataset.tab) { S.mark = null; if (b.dataset.key && b.dataset.tab === 'casts') { const cast = keysCast().includes(b.dataset.key); S.view = cast ? 'time' : 'ability'; S.only = cast ? b.dataset.key : ''; } go(b.dataset.tab); if (b.closest('.todo')) $('tabs').scrollIntoView(); }
  else if (b.dataset.at) { S.view = 'time'; S.only = ''; S.zoom = Math.max(S.zoom, 24); keep = Math.max(0, +b.dataset.at / 1000 * S.zoom - Math.min(innerWidth, 1240) / 3); S.mark = +b.dataset.at; go('casts'); $('lanes').scrollIntoView({ block: 'center' }); }
  else if (b.dataset.sort) { S.sort = b.dataset.sort; draw(); } else if (b.dataset.more) { S.more = !S.more; draw(); }
  else if (b.dataset.view) { S.view = b.dataset.view; draw(); } else if (b.id === 'more') { S.rows += 60; draw(); }
  else if (b.id === 'z-in' || b.id === 'z-out') { const old = S.zoom; S.zoom = Math.max(6, Math.min(72, old * (b.id === 'z-in' ? 1.5 : 1 / 1.5))); keep = keep * S.zoom / old; draw(); }
});
$('out').addEventListener('pointerover', e => { if (e.pointerType === 'mouse') { const c = e.target.closest('[data-pop]'); if (c) pop(c.dataset.pop, e); else if (!e.target.closest('#chart')) hide(); } });
$('out').addEventListener('focusin', e => { const c = e.target.closest('[data-pop]'); if (c && c.matches(':focus-visible')) { const r = c.getBoundingClientRect(); pop(c.dataset.pop, { clientX: r.left, clientY: r.top }); } });
$('out').addEventListener('change', e => { if (e.target.id === 'win') { S.win = e.target.value; keep = 0; S.mark = null; S.rows = 40; } else if (e.target.id === 't-only') S.only = e.target.value; else if (e.target.id === 't-shade') S.shade = e.target.value; else return; draw(); });
for (const i of [0, 1]) { $('u-' + i).addEventListener('change', () => loadLog(i)); $('a-' + i).addEventListener('change', () => drawPlayers(i)); }
$('p-0').addEventListener('change', () => { note(); if (S.roster[1].length) showPlayers(1, $('p-1').value); });
$('boss').addEventListener('change', drawAttempts); $('b-go').onclick = compare;
function screen(w) { for (const x of ['setup', 'out', 'base', 'find', 'whole']) $(x).hidden = x !== w; $('b-change').hidden = w === 'setup'; $('b-like').hidden = w !== 'out'; $('b-save').hidden = w !== 'out' || Api.embedded; hide(); }
$('b-change').onclick = () => screen('setup');
$('b-out').onclick = () => { Api.signOut(); drawAuth(); $('b-change').onclick(); };
$('b-demo').onclick = sample;
async function sample() {
  try { const raw = await Promise.all([Demo.YOURS, Demo.THEIRS].map(async c => { const r = await Api.report(c), f = r.fights[1], p = (await Api.roster(c, f, r)).find(x => x.cls === 'Hunter'); return Api.player(c, r, f, p); })); say(''); show(raw); } catch (e) { say(e.message); }
}
$('b-open').onclick = () => $('f-open').click();
$('f-open').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const text = await f.text(); if (Coach.isFile(text)) return takeCoach(text); const j = JSON.parse(text); if (j.app === 'logduel-baselines' && Array.isArray(j.items)) return await takeBaselines(j.items); if (j.app === 'logduel-whole' && Array.isArray(j.items)) { W.items = j.items; W.names = j.names; W.saved = true; W.note = ''; say(''); return drawWhole(); } if (j.app === 'logduel-study') return say('That file is for Claude to study. Attach it in your chat with Claude.'); if (j.app !== 'logduel' || !Array.isArray(j.raw)) throw 0; say(''); show(j.raw); } catch (x) { say(/^LogDuel downloaded|^This file isn't|^That's the character|^The file stops/.test(x?.message) ? x.message : 'That file isn\'t a saved LogDuel comparison.'); } };
$('b-save').onclick = () => { const u = URL.createObjectURL(new Blob([JSON.stringify({ app: 'logduel', v: 1, raw: S.raw })], { type: 'application/json' })), l = document.createElement('a'); l.href = u; l.download = (S.P && S.Q ? `LogDuel ${S.P.boss} ${S.P.name} and ${S.Q.name}` : 'LogDuel unread logs').replace(/[^\p{L}\d ._-]/gu, '') + '.json'; l.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); };
addEventListener('hashchange', () => { route(); if (S.raw && !$('out').hidden) draw(); });
let size = innerWidth; addEventListener('resize', () => { if (innerWidth !== size) { size = innerWidth; hide(); if (S.raw && S.tab === 'summary') chart(); } });

/* ---------- was the WeaveCoach addon right? ---------- */
function takeCoach(text) {
  S.coach = Coach.read(text); const n = S.coach.length;
  if (!n) return say('No fights in that file yet. The addon writes them when you type /reload or log out.');
  if (!$('whole').hidden) { say(''); drawWhole(); $('coach-all')?.scrollIntoView(); } else if (S.raw && !/^SAMPLE/.test(S.raw[0].report.code) && !$('out').hidden && mod() === Classes.ALL.Hunter) { say(''); go('play'); $('coach-one')?.scrollIntoView(); } else say(`${plus(n, 'fight')} from WeaveCoach added. Now open the same raid: its link, or your saved whole report. The check appears there.`);
}
const SAID = { in: 'Walk in', out: 'Walk out', auto: 'Wait', swing: 'Wait for the swing', aimed: 'Aimed Shot', multi: 'Multi-Shot', arcane: 'Arcane Shot', sting: 'Serpent Sting', raptor: 'Raptor Strike', mongoose: 'Mongoose Bite', immolation: 'Immolation Trap', explosive: 'Explosive Trap', clip: 'Wing Clip', volley: 'Volley', channel: 'Keep Volley going', bomb: 'Bomb', sapper: 'Sapper Charge', autoshot: 'Auto Shot', '-': 'Nothing' };
const said = k => SAID[k] || k;
function coachPart(players, id) {
  const head = `<h2 id="${id}">Was the coach right?</h2>`, add = t => `<p class="soft">${t}</p><button class="btn plain" data-coach>Open WeaveCoach.lua</button>`;
  if (!S.coach) return head + add('If you use the WeaveCoach addon, LogDuel can set its instructions against your real damage. After the raid type /reload, then open the WeaveCoach.lua in World of Warcraft\\_forever_\\WTF\\Account\\your account\\SavedVariables.');
  const pairs = Coach.pair(S.coach, players);
  if (!pairs.length) return head + add(`None of the ${plus(S.coach.length, 'fight')} in your WeaveCoach file match these pulls. The file is written when you type /reload or log out, so open it again after that.`);
  const r = Coach.judge(pairs), T = r.total, row = s => { const c = s.choice || s.any, v = !c ? '' : !c.sure ? 'Can\'t tell yet' : c.diff > 0 ? '<b class="pos">Coach was right</b>' : '<b class="neg">You did better</b>'; return `<tr><td><b>${esc(said(s.step))}</b></td><td>${s.hit} of ${s.n}</td><td>${s.instead ? `${esc(said(s.instead[0]))} (${s.instead[1]})` : ''}</td><td class="${c ? sgn(c.diff) : ''}">${c ? `${signed(c.diff)} ±${f0(c.se)}` : ''}</td><td>${v}</td></tr>`; };
  const spot = s => `<li><b>${esc(s.p.boss)}, ${clock(s.t)}</b><em class="${sgn(s.beat)}">${signed(s.beat)} DPS</em><span>It said ${esc(said(s.step))}. You ${s.did === '-' ? 'did nothing' : s.did === 'in' ? 'walked in' : s.did === 'out' ? 'walked out' : 'pressed ' + esc(said(s.did))}.</span></li>`;
  return `${head}<p>You followed ${r.hit} of ${r.n} instructions (${pct(r.hit / r.n)}) over ${plus(pairs.length, 'pull')}.${T ? ` The ${Coach.SPAN / 1000} seconds after following one were worth ${f0(Math.abs(T.diff))} DPS ${T.diff >= 0 ? 'more' : 'less'} than after not following, ${T.sure ? 'which is more than luck.' : 'which could still be luck.'}` : ''}</p>
    <p class="soft">Damage is counted before armor and crits, and each fight is compared with itself. ${r.idle ? `Left out: ${plus(r.idle, 'moment')} when you were kept from acting for 4 seconds or more.` : ''} DPS shows how much better the next ${Coach.SPAN / 1000} seconds went when you followed it. A minus means you did better your own way.</p>
    <div class="scroll"><table><thead><tr><th>It said</th><th>Followed</th><th>Most often instead</th><th>Following was worth</th><th></th></tr></thead><tbody>${r.list.map(row).join('')}</tbody></table></div>
    ${r.better.length || r.worse.length ? `<div class="cols"><div><h3>Where your way did better</h3><ul class="todo">${r.better.map(spot).join('')}</ul></div><div><h3>Where the coach\'s way would have</h3><ul class="todo">${r.worse.map(spot).join('')}</ul></div></div><p class="soft">Single moments are noisy. Look for the same thing turning up more than once.</p>` : ''}<button class="btn plain" data-coach>Open a newer WeaveCoach.lua</button>`;
}
document.addEventListener('click', e => { if (e.target.closest('[data-coach]')) $('f-open').click(); });

/* ---------- every boss in one report ---------- */
async function readAll(carryOn) {
  const code = carryOn ? W.code : links[0].code, rep = carryOn ? W.rep : S.reps[0];
  if (!carryOn) { const ids = [0, 1].map(i => +$('p-' + i).value); Object.assign(W, { code, rep, ids, names: ids.map(id => rep.masterData.actors.find(a => a.id === id)?.name || 'Player ' + id), items: [], skipped: 0, saved: false }); if (!/^SAMPLE/.test(code)) Api.store.set('me', W.names[0]); }
  const todo = rep.fights.filter(f => f.encounterID && !f.inProgress && f.endTime - f.startTime >= 15000), had = new Set(W.items.map(x => x.fight.id)); W.on = true; W.stop = false; W.all = todo.length; W.note = ''; if (!carryOn) W.done = new Set(); drawWhole();
  try {
    for (const f of todo) {
      if (W.stop) break; if (had.has(f.id) || W.done.has(f.id)) continue; W.now = f.name; progress();
      const list = await Api.roster(code, f, rep), who = W.ids.map(id => list.find(p => p.id === id));
      if (who.every(Boolean)) { try { W.items.push(Whole.pack(await Promise.all(who.map(p => Api.player(code, rep, f, p))))); } catch (e) { if (e.signIn || e.limited || e.offline) throw e; W.skipped++; } finally { Api.forget(code, f.id); } }
      W.done.add(f.id);
    }
  } catch (e) { W.note = e.limited ? 'This hour\'s Warcraft Logs allowance is used up. Choose Carry on once it resets. Save the file first if you want to close LogDuel.' : e.message; if (e.signIn) drawAuth(); }
  W.on = false; canAll(); if (!$('whole').hidden) drawWhole();
}
function progress() {
  const left = W.all - (W.done?.size || 0);
  $('wj').innerHTML = W.on ? `<div class="job"><b>Reading ${esc(W.now || 'your report')}</b><p>${W.done.size} of ${W.all} boss pulls checked, ${W.items.length} with both of you in them. Keep LogDuel open.</p><div class="prog"><i style="width:${W.done.size / Math.max(1, W.all) * 100}%"></i></div><button class="btn plain" data-w="stop">Stop</button></div>`
    : `${W.note ? `<p class="job">${esc(W.note)}</p>` : ''}<div class="go">${W.items.length && !W.saved && !Api.embedded ? '<button class="btn" data-w="save">Save the whole report</button>' : ''}${!W.saved && left > 0 ? '<button class="btn plain" data-w="more">Carry on</button>' : ''}</div>${W.skipped ? `<p class="soft">${plus(W.skipped, 'pull')} couldn't be read.</p>` : ''}`;
}
function drawWhole() {
  screen('whole'); progress(); const [me, them] = W.names; $('wh').textContent = 'Every boss you share'; $('ww').innerHTML = `<span class="y">${esc(me)}</span><span class="t">${esc(them)}</span>`;
  if (W.on) { $('wv').innerHTML = ''; return; } const s = Whole.summary(W.items); if (!s.span) { $('wv').innerHTML = '<p>No boss pulls with both of you have been read yet.</p>'; return; }
  const U = TALK[s.by || 'dmg'], heal = s.by === 'heal', cm = s.mod && Classes.ALL[s.mod], F = U.causes, m = Math.max(1, ...F.map(([k]) => Math.abs(s.tot[k]))), gap = s.dps[0] - s.dps[1], theirs = new Map(s.habits[1].map(h => [h.id, h])), stat = (n, x, y) => `<div><span class="soft">${n}</span><strong>${x}</strong><span class="t">${y}</span></div>`;
  $('wh').textContent = Math.abs(gap) < 1 ? `You and ${them} did the same ${U.noun}` : `${gap < 0 ? them : 'You'} did ${f0(Math.abs(gap))} more ${U.rate} over ${plus(s.rows.length, 'pull')}`;
  $('wv').innerHTML = `<div class="big">${stat(U.rate, f0(s.dps[0]), f0(s.dps[1]))}${heal ? stat('Overhealing', pct(s.over[0]), pct(s.over[1])) : ''}${stat('Crit rate, direct hits', pct(s.crit[0].crit), pct(s.crit[1].crit))}${stat('Time not casting', '~' + pct(s.idle[0]), '~' + pct(s.idle[1]))}${heal ? '' : stat('Pulls you won', s.rows.filter(r => r.you > r.them).length, s.rows.filter(r => r.you < r.them).length)}</div>${heal ? '<p class="soft">Healing depends on who got hurt and who else was healing, so more isn\'t better by itself.</p>' : ''}
    <h2>Where the gap comes from</h2><p class="soft">These add up to your ${signed(gap)} ${U.rate} difference over all of these pulls.</p><div class="why">${F.map(([k, n]) => `<div><span>${n}</span><i><u class="${s.tot[k] > 0 ? 'up' : ''}" style="width:${Math.abs(s.tot[k]) / m * 50}%"></u></i><span class="${sgn(s.tot[k])}">${signed(s.tot[k])}</span></div>`).join('')}</div>
    <p class="soft">${s.luck ? 'Over this many hits, the crit difference is still small enough to be luck.' : 'The crit difference is bigger than luck usually gives.'} You had ${f0(s.crit[0].critN)} direct hits and ${esc(them)} had ${f0(s.crit[1].critN)}.</p>
    <h2>${heal ? 'Pauses' : 'Habits that cost you most'}</h2><ul class="todo">${s.habits[0].slice(0, 8).map(h => { const o = theirs.get(h.id), [t, d] = slip(h, true); return `<li><b>${esc(t)}</b>${heal ? '' : `<em>~${f0(h.dps)} DPS</em>`}<span>${esc(d)} In ${h.fights} of ${plus(s.rows.length, 'pull')}. <span class="t">${heal ? sec(o?.total || 0) : `~${f0(o?.dps || 0)} DPS`}</span></span></li>`; }).join('')}</ul>
    ${cm && s.play[0] ? `<h2>${esc(cm.tab)}</h2>${playTable(cm, s.play, them)}` : ''}${s.tips.length ? `<h2>${esc(s.cls)} checks</h2>${tipList(s.tips.map(t => ({ ...t, text: `On ${t.n} of ${plus(s.rows.length, 'pull')}.` })))}` : ''}
    ${s.mod === 'Hunter' ? coachPart(W.items.flatMap(it => { try { return [Core.normalize(Whole.unpack(it)[0])]; } catch { return []; } }), 'coach-all') : ''}
    <h2>By ability</h2><p class="soft">${U.rate} you gain or lose from each cause.</p><div class="scroll"><table><thead><tr><th>Ability</th><th>${U.rate}</th><th>Gap</th>${U.heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${s.abilities.filter(x => Math.max(x.you, x.them) >= 1).map(x => `<tr><td><b>${esc(x.key)}</b></td><td>${two(f0(x.you), f0(x.them))}</td>${['gap', 'use', 'size', 'crit', 'land'].map(k => `<td class="${sgn(x[k])}">${signed(x[k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <h2>Pull by pull</h2><div class="scroll"><table><thead><tr><th>Boss</th><th>Length</th><th>${U.rate}</th><th>Gap</th><th>Crit</th></tr></thead><tbody>${s.rows.map(r => `<tr><td><b>${esc(r.boss)}</b><br><small class="soft">${r.kill ? 'Kill' : 'Wipe'}${r.died[0] != null ? `, you died at ${clock(r.died[0])}` : ''}${r.died[1] != null ? `, ${esc(them)} died at ${clock(r.died[1])}` : ''}</small></td><td>${clock(r.dur)}</td><td>${two(f0(r.you), f0(r.them))}</td><td class="${sgn(r.you - r.them)}">${signed(r.you - r.them)}</td><td>${two(r.crit[0] == null ? '–' : pct(r.crit[0]), r.crit[1] == null ? '–' : pct(r.crit[1]))}</td></tr>`).join('')}</tbody></table></div>${s.failed.length ? `<p class="soft">Couldn't make sense of ${esc(names(s.failed))}. The saved file still includes ${s.failed.length > 1 ? 'them' : 'it'}.</p>` : ''}`;
}
$('b-all').onclick = () => readAll(false);
$('whole').addEventListener('click', e => { const b = e.target.closest('[data-w]'); if (!b) return; if (b.dataset.w === 'stop') { W.stop = true; b.disabled = true; b.textContent = 'Stopping…'; } else if (b.dataset.w === 'more') readAll(true);
  else { const u = URL.createObjectURL(new Blob([JSON.stringify({ app: 'logduel-whole', v: 1, names: W.names, items: W.items })], { type: 'application/json' })), l = document.createElement('a'); l.href = u; l.download = 'LogDuel whole report.json'; l.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); } });

/* ---------- baselines: storage ---------- */
const DB = (() => {
  const mem = new Map(); let opening;
  const open = () => opening ||= new Promise(ok => { try { const r = indexedDB.open('logduel', 1); r.onupgradeneeded = () => r.result.createObjectStore('base', { keyPath: 'key' }); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); } });
  const run = async (mode, f) => { const d = await open(); if (!d) return undefined; return new Promise((ok, no) => { const t = d.transaction('base', mode), r = f(t.objectStore('base')); t.oncomplete = () => ok(r.result); t.onerror = () => no(t.error); }); };
  return {
    all: async () => await run('readonly', s => s.getAll()) || [...mem.values()],
    put: async b => { mem.set(b.key, b); if (!b.sample) await run('readwrite', s => s.put(b)); },
    del: async k => { mem.delete(k); await run('readwrite', s => s.delete(k)); }
  };
})();
const B = { all: new Map(), key: null, tab: 'goals', me: null, full: false, queue: [], job: null, stop: false, note: '', world: null };
const nice = s => String(s).replace(/([a-z])([A-Z])/g, '$1 $2');
const title = b => `${nice(b.spec)} ${nice(b.cls)}`;
async function loadBaselines() { try { for (const b of await DB.all()) B.all.set(b.key, b); } catch { /* storage is blocked: baselines last until the page closes */ } }
async function takeBaselines(items) {
  let n = 0; for (const b of items) { if (!b || typeof b.key !== 'string' || !Array.isArray(b.logs)) continue; const o = B.all.get(b.key); if (o && o.logs.length > b.logs.length) continue; B.all.set(b.key, b); await DB.put(b); B.key = b.key; n++; }
  say(n ? `Added ${n} baseline${n > 1 ? 's' : ''}.` : 'You already have fuller versions of everything in that file.'); B.tab = 'all'; screen('base'); drawBase();
}
function saveFile(items) {
  const u = URL.createObjectURL(new Blob([JSON.stringify({ app: 'logduel-baselines', v: 1, items })], { type: 'application/json' })), l = document.createElement('a');
  l.href = u; l.download = 'LogDuel baselines.json'; l.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
}

/* ---------- baselines: collecting ---------- */
// like: { tree, hands } makes it a baseline of players with that setup. If your setup changes, whoever still fits is kept.
const mk = (boss, bossName, cls, spec, target, sample, like) => { const key = (sample ? 'sample|' : '') + [boss, cls, spec].join('|') + (like ? '|like' : ''); const b = B.all.get(key) || { key, boss, bossName, cls, spec, metric: Base.metricFor(cls, spec), logs: [], icons: {}, sample: !!sample }; b.target = target;
  if (like && !(b.like && Core.talentGap(b.like.tree, like.tree) === 0 && b.like.hands === like.hands)) { b.like = like; b.skip = {}; b.done = false; b.logs = b.logs.filter(l => Core.sameSetup(like, l).ok); }
  B.all.set(key, b); return b; };
// The waiting list is remembered, so closing LogDuel never loses baselines that haven't started yet.
const saveQueue = () => { const l = [...new Set([B.job, ...B.queue, ...(B.paused || [])])].filter(b => b && !b.sample); Api.store.set('queue', l.length ? JSON.stringify(l.map(({ boss, bossName, cls, spec, target, like }) => ({ boss, bossName, cls, spec, target, like }))) : null); };
function loadQueue() { try { const l = JSON.parse(Api.store.get('queue')) || []; if (l.length) B.paused = l.map(q => mk(q.boss, q.bossName, q.cls, q.spec, q.target, false, q.like)); } catch { /* nothing usable was saved */ } }
function enqueue(list) { for (const b of list) if (B.job !== b && !B.queue.includes(b)) B.queue.push(b); if (!B.job) work(); else { B.paused = (B.paused || []).filter(b => !B.queue.includes(b)); saveQueue(); drawJob(); } }
async function work() {
  B.stop = false; B.paused = (B.paused || []).filter(b => !B.queue.includes(b));
  while (B.queue.length && !B.stop) {
    const b = B.job = B.queue.shift(), begun = Api.left()?.spent, had = b.logs.length, wide = B.all.get(b.key.replace(/\|like$/, '')); let drawn = -1; B.note = ''; saveQueue(); drawBase();
    const io = {
      peek: e => Api.peek(e.code, e.fight, { name: e.name, cls: b.cls, spec: b.spec }), have: k => wide === b ? null : wide?.logs.find(l => l.id === k && l.v >= 2),
      ranks: p => Api.ranks(b, p), log: e => Api.topLog(e, b), left: Api.left, stopped: () => B.stop, save: () => DB.put(b).catch(() => { say('This browser won\'t save baselines, so save them to a file before you close the page.'); }),
      wait: async ms => { const end = Date.now() + ms; while (Date.now() < end && !B.stop) { B.note = `Used this hour's Warcraft Logs allowance. Carrying on at ${new Date(end).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`; drawJob(); await new Promise(r => setTimeout(r, 1000)); } B.note = ''; },
      tick: () => { const l = Api.left(), n = b.logs.length - had; if (l && begun != null && n >= 3 && l.spent > begun) B.cost = (l.spent - begun) / n; drawJob(); if (!$('base').hidden && B.key === b.key && b.logs.length % 20 === 0 && drawn !== b.logs.length) { drawn = b.logs.length; drawBase(); } }
    };
    try { await Base.collect(b, io); if (!b.logs.length && !B.stop) say(b.like ? `No ranked ${title(b)} on ${b.bossName} has your talents and weapon style.` : `There are no ranked ${title(b)} logs for ${b.bossName} yet.`); }
    catch (e) { say(e.message + (b.logs.length ? ` The ${b.logs.length} logs collected so far are saved.` : '')); await DB.put(b).catch(() => {}); if (e.signIn) drawAuth(); if (e.signIn || e.offline) { B.queue.unshift(b); B.stop = true; } }
  }
  if (B.stop) B.paused = [...new Set([...(B.job && !B.job.done && !B.queue.includes(B.job) ? [B.job] : []), ...B.queue, ...B.paused])];
  B.queue = []; B.job = null; saveQueue(); drawBase();
}
function drawJob() {
  const b = B.job, l = Api.left(); if ($('base').hidden) return;
  if (!b) { $('bj').innerHTML = B.paused?.length ? `<div class="job"><b>Paused</b><p>${B.paused.length} baseline${B.paused.length > 1 ? 's' : ''} left to collect. Everything so far is saved.</p><button class="btn" data-do="resume">Carry on</button></div>` : ''; return; }
  const need = Math.max(0, b.target - b.logs.length) + B.queue.reduce((n, x) => n + Math.max(0, x.target - x.logs.length), 0), per = B.cost && l ? l.limit * .94 / B.cost : 0;
  const html = `<div class="job"><b>Collecting ${esc(title(b))}s${b.like ? ' with your setup' : ''} on ${esc(b.bossName)}</b><p>${b.logs.length} of ${b.target} logs${b.like ? `, after checking ${f0(b.looked || 0)} ranked players` : ''}${b.failed ? `, ${b.failed} private or unreadable ones skipped` : ''}${B.queue.length ? `. ${B.queue.length} more baseline${B.queue.length > 1 ? 's' : ''} waiting` : ''}.</p><div class="prog"><i style="width:${b.logs.length / b.target * 100}%"></i></div><p>${esc(B.note) || (per ? `Your allowance covers about ${f0(per)} logs an hour${need > per ? `, so all of this needs roughly ${f0(Math.ceil(need / per))} hours` : ''}.` : 'Keep LogDuel open while this runs.')}</p><button class="btn plain" data-do="stop">Pause</button></div>`;
  $('bj').innerHTML = html;
}

/* ---------- baselines: screens ---------- */
const BT = [['goals', 'Your goals'], ['when', 'What and when they cast'], ['buffs', 'Buffs and consumables'], ['gear', 'Gear'], ['all', 'All baselines']];
function drawBase() {
  if ($('base').hidden) return;
  let b = B.all.get(B.key); const ready = b?.logs.length >= Math.min(5, b?.target || 5); if (!b) B.tab = 'all';
  S.icons = { ...b?.icons, ...B.me?.p.icons };
  const me = B.me && b && B.me.p.cls === b.cls && B.me.p.encounterID === b.boss ? B.me.sum : null;
  const like = me?.tree && ready && !b.like ? Base.alike(b.logs, me) : null, a = ready ? Base.aggregate(b.logs) : null;
  $('bh').textContent = b && B.tab !== 'all' ? `Top ${b.logs.length || b.target} ${title(b)}s${b.like ? ' with your setup' : ''} on ${b.bossName}` : 'Top 100 baselines';
  $('bw').innerHTML = b && B.tab !== 'all' ? `<span class="t">${a ? `${f0(a.amt.med)} ${b.metric.toUpperCase()} is typical, ${clock(a.dur.med)} fights` : 'No logs yet'}</span>${me ? `<span class="y">${esc(me.name)}, ${f0(me.amt)} DPS in ${clock(me.dur)}</span>` : ''}${b.at ? `<span class="soft">Collected ${new Date(b.at).toLocaleDateString([], { month: 'short', day: 'numeric' })}</span>` : ''}${b.sample ? '<span class="soft">Sample data with invented players</span>' : ''}` : '<span>What the best players of each spec cast, use and wear on each boss.</span>';
  $('bt').innerHTML = BT.map(([k, n]) => `<button role="tab" aria-selected="${k === B.tab}" data-bt="${k}">${n}</button>`).join('');
  hide(); drawJob();
  const own = me?.tree && b && B.tab !== 'all', wide = own && B.all.get(b.key.replace(/\|like$/, '')), near = own && B.all.get(b.key.replace(/\|like$/, '') + '|like');
  const seg = own ? `<div class="seg"><button data-who="like" aria-pressed="${!!b.like}">Top 100 with my setup${near ? ` (${near.logs.length})` : ''}</button><button data-who="wide" aria-pressed="${!b.like}">Top 100 overall${wide ? ` (${wide.logs.length})` : ''}</button></div>` : '';
  const pick = seg + (b?.like && own ? `<p class="soft small">The best ranked players within ${Core.SETUP} talent points of you${me.hands ? ` who also use ${Core.HANDS[me.hands]}` : ''}, however far down the rankings they are.${b.done && b.logs.length < b.target ? ` Only ${b.logs.length} of the ${f0(b.looked)} ranked players checked fit.` : ''}</p>` : !like || B.tab === 'all' || !like.known ? '' : `<p class="soft small">${like.logs.length} of these ${b.logs.length} players share your talents and weapon style.</p>`);
  $('bv').innerHTML = pick + (B.tab === 'all' ? BV.all() : a ? BV[B.tab](b, a, me) : '<h2>Nothing to show yet</h2><p>The baseline appears here once the first 5 logs are in.</p>');
  if (B.tab === 'all') setupBuilder();
}
const span = (r, f = f1) => f(r.lo) === f(r.hi) ? f(r.med) : `${f(r.lo)} to ${f(r.hi)}`;
const noLog = '<p class="job">Load your own log from Change logs, then choose Compare mine with the top 100. Your numbers and goals will show up here.</p>';
const wh = g => `<a href="https://www.wowhead.com/forever/item=${+g.id}" target="_blank" rel="noopener">${esc(g.name)}</a>`;
const mainAb = a => Object.entries(a.ab).filter(([, v]) => !v.auto && v.share >= .1).sort((x, y) => (y[1].share >= .5) - (x[1].share >= .5) || y[1].cpm.med * y[1].share - x[1].cpm.med * x[1].share);
// How the top players of a class with its own review play, next to you.
function basePlay(a, me) {
  const w = a.play, m = w && Classes.ALL[w.cls], mine = me && Base.playOf(me); if (!m) return '';
  return `<h2>${esc(m.tab)}</h2><p class="soft">From ${w.n} of these ${a.n} players. The ranges cover the middle half of them.</p><div class="scroll"><table><thead><tr><th></th><th>Them</th>${me ? '<th><span class="y">You</span></th>' : ''}</tr></thead><tbody>${m.rows.filter(r => w[r.k]?.med != null).map(r => `<tr><td><b>${esc(r.name)}</b></td><td>${span(w[r.k], r.fmt)}</td>${me ? `<td>${mine?.[r.k] != null ? r.fmt(mine[r.k]) : '–'}</td>` : ''}</tr>`).join('')}</tbody></table></div>`;
}
const BV = {
  goals(b, a, me) {
    const st = (n, g, y) => `<div><span class="soft">${n}</span><strong>${g}</strong>${y != null ? `<span class="y">${y}</span>` : ''}</div>`, g = me && Base.goals(me, a);
    return `<div class="big">${st('Goal DPS'.replace('DPS', b.metric.toUpperCase()), f0(a.amt.med), me && (b.metric === 'hps') === (me.role === 'heal') ? f0(me.amt) : null)}${st('Casts a minute', f1(a.cpm.med), me && f1(me.cpm))}${st('Crit rate, direct hits', pct(a.crit.med), me && pct(me.crit))}${st('Time not casting', '~' + pct(a.idle.med), me && '~' + pct(me.idle))}</div>
    ${me ? `<div class="cols"><div><h2>What to work on</h2><p class="soft">Judged against the middle half of these ${a.n} players. ${b.metric.toUpperCase()} figures show how much more they get from that ability, not a promise: casting one thing more means casting another less.</p>${g.todo.length ? `<ul class="todo">${g.todo.map(t => `<li><b>${esc(t.title)}</b>${t.impact >= 1 ? `<em>${f0(t.impact)} ${b.metric.toUpperCase()}</em>` : ''}<span>${esc(t.text)}</span><button data-bt="${t.tab}">Show me</button></li>`).join('')}</ul>` : '<p>You\'re inside the usual range on everything measured here.</p>'}</div>
    <div>${opening(b, me)}${g.ok.length ? `<h2>Already on target</h2><ul class="todo">${g.ok.map(t => `<li><b>${esc(t)}</b></li>`).join('')}</ul>` : ''}</div></div>` : noLog + opening(b, null) + abTable(a, null)}`;
  },
  when(b, a, me) {
    const end = B.full ? a.dur.med : Math.min(60000, a.dur.med), bins = B.full ? 48 : 30, step = end <= 60000 ? 10000 : end <= 240000 ? 30000 : 60000, x = [];
    for (let t = 0; t < end - step / 2; t += step) x.push(t); x.push(end);
    return `${opening(b, me)}<h2>When they press each ability</h2><p class="soft">Stronger colour means more of them cast it at that moment.${me ? ' The blue dots are your casts.' : ''}</p><div class="seg"><button data-full="" aria-pressed="${!B.full}">First minute</button><button data-full="1" aria-pressed="${B.full}">Whole fight</button></div>
    ${mainAb(a).slice(0, 18).map(([k]) => { const h = Base.heat(b.logs, k, end, bins); return `<div class="ht"><span class="ab">${icon(k)}${esc(k)}</span><div class="c">${h.map((v, i) => v ? `<b style="left:${i / bins * 100}%;width:${100 / bins}%;opacity:${(.12 + v * .88).toFixed(2)}" data-pop="${esc(k)}\n${clock(i * end / bins)} to ${clock((i + 1) * end / bins)}: ${pct(v)} of them"></b>` : '').join('')}${me ? me.seq.filter(s => s[0] === k && s[1] <= end).map(s => `<i style="left:${s[1] / end * 100}%"></i>`).join('') : ''}</div></div>`; }).join('')}
    <div class="ht ax"><div></div><div class="c">${x.map(t => `<span style="left:${t / end * 100}%">${clock(t)}</span>`).join('')}</div></div>${basePlay(a, me)}${abTable(a, me)}`;
  },
  buffs(b, a, me) {
    const row = (n, share, note, you) => `<div class="has"><span class="ab" style="text-align:left">${icon(n)}${esc(n)}</span><i><u style="width:${share * 100}%"></u></i><span>${pct(share)}</span><span class="${you === 'No' && share >= .5 ? 'neg' : ''}">${you ?? note}</span></div>`;
    const hd = l => `<div class="has hd"><b>${l}</b><i>Share of these ${a.n} players</i><span class="t" style="justify-self:end">Them</span><span>${me ? '<span class="y">You</span>' : ''}</span></div>`;
    const E = Object.entries(a.buffs), at = E.filter(([, v]) => v.pull >= .05).sort((x, y) => y[1].pull - x[1].pull), up = E.filter(([, v]) => v.pull < .5 && v.share >= .2).sort((x, y) => y[1].share - x[1].share), y = n => me ? (me.buffs[n]?.pull ? 'Yes' : 'No') : null;
    const temps = a.slots.flatMap(s => s?.temps || []).filter(t => t.share >= .05), mt = new Set(me?.gear.map(g => g.temp));
    return `<h2>Consumables at the pull</h2>${hd('Consumable')}${at.filter(x => x[1].consume).map(([n, v]) => row(n, v.pull, '', y(n))).join('') || '<p>None recorded.</p>'}${temps.length ? `<h3>On the weapon</h3>${temps.map(t => row(t.name, t.share, '', me ? (mt.has(t.name) ? 'Yes' : 'No') : null)).join('')}` : ''}
    <h2>Used during the fight</h2>${a.used.filter(u => u.share >= .05).sort((p, q) => q.share - p.share).map(u => row(u.name, u.share, '', me ? (me.ab[u.name]?.n ? clock(me.ab[u.name].first) : 'No') : null) + `<p class="small soft">Usually at ${u.uses.map(t => clock(t.med)).join(', ') || 'no fixed time'}.</p>`).join('') || '<p>No potions or runes stand out.</p>'}
    <h2>Other buffs at the pull</h2>${hd('Buff')}${at.filter(x => !x[1].consume).map(([n, v]) => row(n, v.pull, '', y(n))).join('') || '<p>None recorded.</p>'}
    <h2>Buffs gained in the fight</h2>${up.length ? `<table><thead><tr><th>Buff</th><th>Who gets it</th><th>Usual uptime</th><th>${me ? '<span class="y">You</span>' : ''}</th></tr></thead><tbody>${up.map(([n, v]) => `<tr><td><span class="ab">${icon(n)}${esc(n)}</span></td><td>${pct(v.share)}</td><td>${span(v.up, pct)}</td><td class="${me && (me.buffs[n]?.up || 0) < v.up.lo - .02 ? 'neg' : ''}">${me ? pct(me.buffs[n]?.up || 0) : ''}</td></tr>`).join('')}</tbody></table>` : '<p>None stand out.</p>'}`;
  },
  gear(b, a, me) {
    const pc = x => ` <span class="soft">${pct(x.share)}</span>`, any = a.slots.some(Boolean);
    return `<h2>What they wear</h2><p class="soft">${a.ilvl.med ? `Typical item level ${f1(a.ilvl.med)}${me && Base.ilvl(me) ? `, yours ${f1(Base.ilvl(me))}` : ''}. ` : ''}The percentage is how many of these ${a.n} players use it. Popular isn't always best in slot: it also reflects what has dropped.</p>
    ${any ? `<div class="gp hd"><span></span><span class="t">Most worn</span><span class="t">Enchants</span><span>${me ? '<span class="y">You</span>' : ''}</span></div>` + a.slots.map((s, i) => { if (!s) return ''; const mine = me ? me.gear.filter(g => g.slot === i || (s.pair && g.slot === i + 1)) : [];
      return `<div class="gp"><span>${Core.SLOTS[i].replace(/ 1$/, s.pair ? 's' : '')}</span><div>${s.items.slice(0, s.pair ? 4 : 3).map(x => `<p>${wh(x)}${pc(x)}</p>`).join('')}</div><div data-l="Enchants">${[...s.enchants.slice(0, 2), ...s.temps.slice(0, 1)].map(x => `<p>${esc(x.name)}${pc(x)}</p>`).join('')}</div><div ${me ? 'data-l="You"' : ''}>${mine.map(g => `<p>${wh(g)} <span class="soft">${pct(s.items.find(x => x.id === g.id)?.share || 0)}</span></p>${g.enchant || g.temp ? `<p class="small">${esc([g.enchant, g.temp].filter(Boolean).join(', '))}</p>` : s.enchants[0]?.share >= .5 ? '<p class="small neg">Not enchanted</p>' : ''}`).join('')}</div></div>`; }).join('') : '<p>These logs don\'t include gear.</p>'}
    ${a.talents.length ? `<h2>Talent splits</h2>${a.talents.slice(0, 5).map(t => `<div class="has"><span class="${me?.talents === t.k ? 'y' : ''}">${esc(t.k)}</span><i><u style="width:${t.n / a.n * 100}%"></u></i><span>${pct(t.n / a.n)}</span><span>${me?.talents === t.k ? 'You' : ''}</span></div>`).join('')}` : ''}`;
  },
  all() {
    const list = [...B.all.values()].sort((x, y) => String(x.bossName).localeCompare(y.bossName) || x.cls.localeCompare(y.cls));
    return `${list.length ? `<h2>Collected so far</h2><ul class="saved">${list.map(b => `<li><span><b>${esc(title(b))}</b>${b.like ? ` with your setup` : ''} on ${esc(b.bossName)}, ${b.logs.length} of ${b.target} logs${b.at ? `, ${new Date(b.at).toLocaleDateString([], { month: 'short', day: 'numeric' })}` : ''}</span><button class="btn plain" data-open="${esc(b.key)}">Open</button>${b.sample ? '' : `<button class="btn plain" data-again="${esc(b.key)}">${b.done ? 'Refresh' : 'Carry on'}</button><button class="btn plain" data-del="${esc(b.key)}">Remove</button>`}</li>`).join('')}</ul>${Api.embedded || !list.some(b => !b.sample) ? '' : '<button class="btn plain" data-do="save">Save all to a file</button><p class="soft small">Use Open saved file on your other PC to load them there.</p>'}` : ''}
    <h2>Collect a baseline</h2>${Api.embedded ? '<p>This preview can\'t reach Warcraft Logs, so it only has the sample. LogDuel on your PC can collect every class and spec.</p>' : `<div id="bb"><p>${Api.token() ? 'Loading bosses and classes…' : 'Sign in on the Change logs screen first.'}</p></div>`}`;
  }
};
function opening(b, me) {
  const tiles = l => l.map(o => `<div>${icon(o.key)}${esc(o.key)}<small>${(o.t / 1000).toFixed(1)} s${o.share != null ? `<br>${pct(o.share)} of them` : ''}</small></div>`).join('');
  return `<h2>Most typical opener</h2><p class="soft">The first casts of the top log that is closest to all the others.</p><div class="open" tabindex="0">${tiles(Base.opener(b.logs))}</div>${me ? `<h3 class="y">Your opener</h3><div class="open yo" tabindex="0">${tiles(me.seq.slice(0, 12).map(([key, t]) => ({ key, t })))}</div>` : ''}`;
}
function abTable(a, me) {
  const E = [...mainAb(a), ...Object.entries(a.ab).filter(([, v]) => v.auto && v.share >= .1)];
  return `<h2>How often they cast</h2><p class="soft">The ranges cover the middle half of these ${a.n} players, among those who use the ability.</p><div class="scroll"><table><thead><tr><th>Ability</th><th>Who uses it</th><th>A minute</th>${me ? '<th><span class="y">You</span></th>' : ''}<th>First use</th><th>Usual gap</th><th>DPS</th></tr></thead><tbody>${E.map(([k, v]) => { const m = me?.ab[k], r = m ? (m.n ? m.cpm : m.hpm) : 0; return `<tr><td><span class="ab">${icon(k)}${esc(k)}</span></td><td>${pct(v.share)}</td><td>${span(v.cpm)}</td>${me ? `<td class="${Base.behind(m, v) ? 'neg' : ''}">${f1(r)}</td>` : ''}<td>${v.uses[0] ? clock(v.uses[0].med) : '–'}</td><td>${v.gap.med ? f1(v.gap.med / 1000) + ' s' : '–'}</td><td>${v.dps.med ? f0(v.dps.med) : '–'}</td></tr>`; }).join('')}</tbody></table></div>`;
}
async function setupBuilder() {
  if (Api.embedded || !Api.token()) return;
  try { B.world ||= await Api.world(); } catch (e) { if ($('bb')) $('bb').innerHTML = `<p>${esc(e.message)}</p>`; return; }
  if (!$('bb')) return; const w = B.world, cur = B.all.get(B.key), multi = new Set(w.bosses.map(b => b.zone)).size > 1;
  $('bb').innerHTML = `<div class="build"><label>Boss<select id="nb"><option value="*">Every boss</option>${w.bosses.map(b => `<option value="${b.id}">${esc(b.name)}${multi ? ', ' + esc(b.zone) : ''}</option>`).join('')}</select></label><label>Class and spec<select id="ns"><option value="*">Every class and spec</option>${w.classes.flatMap(c => (c.specs || []).map(s => `<option value="${esc(c.slug + '|' + s.slug)}">${esc(s.name)} ${esc(c.name)}</option>`)).join('')}</select></label><label>Logs for each<select id="nn"><option>100</option><option>50</option><option>25</option></select></label><button class="btn" id="nadd">Collect</button></div><p class="soft" id="nt"></p><h2>Save top logs for Claude</h2><p>Saves every cast, hit and buff from the top ${STUDY} players of each damage spec to one file. Attach it in your chat with Claude to have that class studied.</p><div class="build"><label>Boss<select id="sb">${w.bosses.map(b => `<option value="${b.id}">${esc(b.name)}${multi ? ', ' + esc(b.zone) : ''}</option>`).join('')}</select></label><label>Class<select id="sc">${w.classes.map(c => `<option value="${esc(c.slug)}">${esc(c.name)}</option>`).join('')}</select></label><button class="btn" id="sgo">Save logs</button></div><p class="soft" id="st" aria-live="polite"></p>`;
  $('sgo').onclick = saveStudy; if (cur) { $('sb').value = String(cur.boss); $('sc').value = cur.cls; } if (!$('sb').value) $('sb').selectedIndex = 0; if (!$('sc').value) $('sc').selectedIndex = 0;
  $('nb').value = String(cur && w.bosses.some(b => b.id === cur.boss) ? cur.boss : w.bosses[0]?.id ?? '*'); if (cur) $('ns').value = cur.cls + '|' + cur.spec; if (!$('ns').value) $('ns').value = '*';
  const pick = () => { const bs = $('nb').value === '*' ? w.bosses : w.bosses.filter(b => String(b.id) === $('nb').value), ss = $('ns').value === '*' ? w.classes.flatMap(c => (c.specs || []).map(s => [c.slug, s.slug])) : [$('ns').value.split('|')]; return bs.flatMap(b => ss.map(s => [b, s])); };
  const tell = () => { const n = pick().length, logs = n * +$('nn').value, l = Api.left(), per = B.cost && l ? l.limit * .94 / B.cost : 0; $('nt').textContent = `${f0(n)} baseline${n > 1 ? 's' : ''}, up to ${f0(logs)} logs. ` + (per ? `Roughly ${logs / per < 1 ? 'under an hour' : f0(Math.ceil(logs / per)) + ' hours'} on your allowance.` : n > 3 ? 'That\'s a lot of logs. Collect one baseline first and LogDuel can estimate how long the rest will take.' : 'LogDuel pauses by itself if you reach the hourly allowance.'); };
  for (const x of ['nb', 'ns', 'nn']) $(x).onchange = tell; tell();
  $('nadd').onclick = () => { const l = pick().map(([b, s]) => mk(b.id, b.name, s[0], s[1], +$('nn').value)); if (l.length === 1) { B.key = l[0].key; B.tab = 'goals'; } enqueue(l); drawBase(); };
}
// Full logs of the best players of one class, saved to a file Claude can study.
const STUDY = 6;
async function saveStudy() {
  const w = B.world, boss = w.bosses.find(b => String(b.id) === $('sb').value), cls = w.classes.find(c => c.slug === $('sc').value), specs = (cls.specs || []).filter(s => cls.slug === 'Paladin' || Base.metricFor(cls.slug, s.slug) === 'dps'), items = [], tell = t => { const e = $('st'); if (e) e.textContent = t; };
  $('sgo').disabled = true; let skipped = 0, why = '';
  try {
    for (const s of specs) {
      const job = { boss: boss.id, cls: cls.slug, spec: s.slug, metric: Base.metricFor(cls.slug, s.slug) }, { rankings } = await Api.ranks(job, 1); let n = 0;
      for (const e of rankings) { if (n >= STUDY) break; tell(`Reading ${s.name} ${n + 1} of ${STUDY}. ${plus(items.length, 'log')} so far.`); try { items.push({ spec: s.slug, amount: e.amount, raw: Whole.trim(await Api.topFull(e, job)) }); n++; } catch (x) { if (x.limited || x.signIn || x.offline) throw x; skipped++; } }
    }
  } catch (x) { why = x.message; }
  if (items.length) { const u = URL.createObjectURL(new Blob([JSON.stringify({ app: 'logduel-study', v: 1, boss: boss.name, cls: cls.slug, items })], { type: 'application/json' })), l = document.createElement('a'); l.href = u; l.download = `LogDuel top ${cls.name}s on ${boss.name}.json`.replace(/[^\p{L}\d ._-]/gu, ''); l.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); }
  tell(`${items.length ? `Saved ${plus(items.length, 'log')}. Attach the file in your chat with Claude.` : 'No logs could be read.'}${skipped ? ` ${plus(skipped, 'log')} skipped because ${skipped > 1 ? 'they were' : 'it was'} private or incomplete.` : ''}${why ? ' Stopped early: ' + why : ''}`); if ($('sgo')) $('sgo').disabled = false;
}
async function versusTop(like) {
  $('b-top').disabled = $('b-topme').disabled = true; say('Reading your fight…');
  try {
    const who = S.roster[0].find(p => p.id == $('p-0').value), f = fightOf(0), code = links[0].code, raw = await Api.player(code, S.reps[0], f, who);
    if (!/^SAMPLE/.test(code)) Api.store.set('me', who.name); say(''); versus(raw, /^SAMPLE/.test(code), like);
  } catch (e) { say(e.message); if (e.signIn) drawAuth(); }
  $('b-top').disabled = $('b-topme').disabled = false;
}
function versus(raw, isSample, like) {
  const p = Core.normalize(raw); B.me = { p, sum: Base.summarize(p), spec: raw.spec || p.spec, sample: isSample };
  if (like) return p.tree ? openLike() : say('This log doesn\'t list your talents, so LogDuel can\'t look for players with your setup. Compare with the overall top 100 instead.');
  const spec = raw.spec || p.spec, key = (isSample ? 'sample|' : '') + [p.encounterID, p.cls, spec].join('|'), had = B.all.get(key), b = had || mk(p.encounterID, p.boss, p.cls, spec, 100, isSample);
  B.key = b.key; B.tab = 'goals'; screen('base'); drawBase(); scrollTo(0, 0); if (!b.done && !(B.paused || []).includes(b)) enqueue([b]);
}
function openLike() {
  const { p, spec, sample } = B.me, b = mk(p.encounterID, p.boss, p.cls, spec, 100, sample, { tree: p.tree, hands: p.hands });
  B.key = b.key; B.tab = 'goals'; screen('base'); drawBase(); scrollTo(0, 0); if (!b.done && !(B.paused || []).includes(b)) enqueue([b]);
}
function openWide() {
  const { p, spec, sample } = B.me, b = mk(p.encounterID, p.boss, p.cls, spec, 100, sample);
  B.key = b.key; screen('base'); drawBase(); if (!b.done && !(B.paused || []).includes(b)) enqueue([b]);
}
$('b-top').onclick = () => versusTop(false); $('b-topme').onclick = () => versusTop(true);
$('b-base').onclick = async () => { if (S.raw && /^SAMPLE/.test(S.raw[0].report.code) && (Api.embedded || !B.key)) return versus(S.raw[0], true); B.tab = B.key ? B.tab : 'all'; screen('base'); drawBase(); };
$('base').addEventListener('click', async e => {
  const c = e.target.closest('[data-pop]'); if (c) return pop(c.dataset.pop, e); hide(); const x = e.target.closest('button'), d = x?.dataset; if (!d) return;
  if (d.bt) { B.tab = d.bt; drawBase(); if (x.closest('.todo')) $('bt').scrollIntoView(); } else if (d.who) { d.who === 'like' ? openLike() : openWide(); } else if (d.full != null) { B.full = !!d.full; drawBase(); }
  else if (d.open) { B.key = d.open; B.tab = 'goals'; drawBase(); scrollTo(0, 0); } else if (d.again) { const b = B.all.get(d.again); enqueue([b]); drawBase(); }
  else if (d.del) { if (d.sure || (x.textContent = 'Remove for good?', d.sure = 1, false)) { const b = B.all.get(d.del); if (B.job === b) return say('Pause collecting before you remove this one.'); B.all.delete(d.del); await DB.del(d.del); if (B.key === d.del) B.key = null; B.queue = B.queue.filter(q => q !== b); B.paused = (B.paused || []).filter(q => q.key !== d.del); saveQueue(); drawBase(); } }
  else if (d.do === 'stop') { B.stop = true; x.textContent = 'Pausing…'; x.disabled = true; } else if (d.do === 'resume') { const l = B.paused.map(b => B.all.get(b.key) || b); B.paused = null; enqueue(l); } else if (d.do === 'save') saveFile([...B.all.values()].filter(b => !b.sample));
});
$('base').addEventListener('pointerover', e => { if (e.pointerType === 'mouse') { const c = e.target.closest('[data-pop]'); c ? pop(c.dataset.pop, e) : hide(); } });


/* ---------- finding a similar player ---------- */
const F = { me: null, st: null, on: false, stop: false, opt: {}, note: '' };
const optNow = () => ({ time: +$('f-time').value, comp: $('f-comp').value, gear: $('f-gear').value, talents: $('f-tal').value === '' ? '' : +$('f-tal').value, hands: $('f-hands').value });
const points = n => n == null ? 'Talents not in this log' : n ? `${n} talent point${n > 1 ? 's' : ''} different` : 'Same talents';
// from: { code, fight, id, name, cls, spec, dps, raw }
function openFinder(from) {
  if (F.on) F.stop = true;
  F.me = { ...from, dur: from.fight.endTime - from.fight.startTime }; F.st = null; F.note = ''; screen('find'); drawFinder(); scrollTo(0, 0);
}
const unit = m => Base.metricFor(m.cls, m.spec).toUpperCase();
function drawFinder() {
  const m = F.me, st = F.st, o = optNow(), i = m.info;
  $('fw').innerHTML = `<strong>${esc(m.fight.name)}</strong><span class="y">${esc(m.name)}, ${esc(nice(m.spec))} ${esc(nice(m.cls))}, ${f0(m.dps)} ${unit(m)}, ${m.fight.kill ? 'kill' : 'wipe'} in ${clock(m.dur)}</span>${/^SAMPLE/.test(m.code) ? '<span class="soft">Sample data with invented players</span>' : ''}`;
  $('f-help').textContent = [o.hands && i?.hands ? `Uses ${Core.HANDS[i.hands]}, like you.` : '', i && !i.tree && o.talents !== '' ? 'Your log doesn\'t list talents, so that setting is ignored.' : '', o.time ? `Kills between ${clock(m.dur * (1 - o.time))} and ${clock(m.dur * (1 + o.time))}.` : '', o.comp ? `At least ${pct(Match.LIMITS.comp[o.comp])} the same classes and specs as your raid.` : '', o.gear === 'close' ? 'Item level within 1.5 of yours, and at least a third of the same items.' : o.gear ? 'Item level within 3 of yours.' : '', m.fight.kill ? '' : 'Your pull was a wipe, so its length is not a kill time. Choosing Any may work better.'].filter(Boolean).join(' ');
  $('f-go').textContent = F.on ? 'Stop' : 'Find players'; if (!st) { $('fr').innerHTML = F.on ? '<p>Reading your fight…</p>' : ''; return; }
  const row = (r, k) => { const dt = (r.dur - m.dur) / 1000, g = r.gear, df = r.diff.slice(0, 3).map(x => `${Math.abs(x.d)} ${x.d > 0 ? 'more' : 'fewer'} ${nice(x.cls)}${Math.abs(x.d) > 1 ? 's' : ''}`).join(', ');
    return `<div class="hit"><div><b>${esc(r.name)}</b><span>${f0(r.amount)} ${unit(m)}, ${signed(r.amount - m.dps)} on you</span></div><div><strong>${points(r.setup.gap)}</strong><span>${r.setup.theirs ? `Uses ${Core.HANDS[r.setup.theirs]}${r.setup.hands === false ? ', unlike you' : ''}` : 'No weapon in this log'}</span></div><div><strong>${clock(r.dur)}</strong><span>${Math.abs(dt) < 1 ? 'Same kill time' : `${f0(Math.abs(dt))} s ${dt < 0 ? 'faster' : 'slower'}`}</span></div><div><strong>${pct(r.comp)} same team</strong><span>${esc(df) || 'Same classes'}</span></div><div>${g ? `<strong>${g.same} of ${g.of} items the same</strong><span>${g.ilvl == null ? '' : Math.abs(g.ilvl) < .05 ? 'Same item level' : `Item level ${f1(Math.abs(g.ilvl))} ${g.ilvl > 0 ? 'higher' : 'lower'}`}${g.weapons ? ', same weapons' : g.other.length ? `, uses ${esc(g.other.join(' and '))}` : ''}</span>` : '<span>No gear in this log</span>'}</div><button class="btn" data-vs="${k}">Compare</button></div>`; };
  const looked = `Checked ${f0(st.ranked)} ranked players. ${f0(st.inTime)} had a kill time in range, and ${f0(st.opened)} of those logs were opened${st.skipped ? ` (${st.skipped} private or unreadable)` : ''}.`;
  $('fr').innerHTML = `${F.note ? `<p class="job">${esc(F.note)}</p>` : ''}${st.hits.length ? `<h2>${st.hits.length} match${st.hits.length > 1 ? 'es' : ''}, highest ${unit(m)} first</h2>` : F.on ? '<h2>Looking…</h2>' : '<h2>No one fits all of that</h2>'}<p class="soft">${looked}</p>${st.hits.map((r, k) => row(r, 'h' + k)).join('')}
    ${!F.on && st.hits.length < 3 && st.near.length ? `<h2>Closest ones outside your limits</h2>${st.near.map((r, k) => row(r, 'n' + k)).join('')}` : ''}
    ${!F.on && !st.done ? '<div class="go"><button class="btn plain" id="f-more">Keep looking</button></div>' : ''}${!F.on && st.done && !st.hits.length ? '<p>That\'s everyone in the rankings. Try a wider kill time, or loosen one of the other settings.</p>' : ''}`;
}
async function find(again) {
  if (F.on) { F.stop = true; return; }
  const m = F.me, opt = again ? F.opt : optNow(); F.opt = opt; F.on = true; F.stop = false; F.note = ''; if (!again) F.st = null; drawFinder();
  const st = F.st || Match.fresh(), mine = () => F.me === m, job = { boss: m.fight.encounterID, cls: m.cls, spec: m.spec, metric: unit(m).toLowerCase(), sample: /^SAMPLE/.test(m.code) };
  try {
    m.info ||= await Api.peek(m.code, m.fight.id, m); if (!m.info) throw new Error('Couldn\'t read your team and gear from this log.');
    F.st = st; await Match.search(st, m, opt, { ranks: p => Api.ranks(job, p), peek: e => Api.peek(e.code, e.fight, { name: e.name, cls: m.cls, spec: m.spec }), stopped: () => F.stop || !mine(), tick: () => { if (mine()) drawFinder(); } });
  } catch (e) { if (mine()) { F.note = e.limited ? 'This hour\'s Warcraft Logs allowance is used up. Choose Keep looking once it resets.' : e.message; if (e.signIn) drawAuth(); } }
  F.on = false; if (!$('find').hidden) drawFinder();
}
async function versusOne(r, btn) {
  const m = F.me; F.stop = true; btn.disabled = true; btn.textContent = 'Loading…'; say('');
  try {
    const rep = await Api.report(r.code), f = rep.fights.find(x => x.id === r.fight); if (!f) throw new Error('That fight is missing from their log.');
    const [a, b] = await Promise.all([m.raw || Api.report(m.code).then(x => Api.player(m.code, x, m.fight, { id: m.id, cls: m.cls, spec: m.spec })), Api.player(r.code, rep, f, { id: r.id, cls: m.cls, spec: m.spec })]);
    m.raw = a; show([a, b]);
    if (S.reps[0] && links[0].code === m.code) { $('u-1').value = /^SAMPLE/.test(r.code) ? r.code : `${Api.HOST}/reports/${r.code}?fight=${r.fight}&source=${r.id}`; loadLog(1, { code: r.code, fight: r.fight, source: r.id }); }
  } catch (e) { say(e.message); if (e.signIn) drawAuth(); btn.disabled = false; btn.textContent = 'Compare'; }
}
$('b-find').onclick = () => { const w = S.roster[0].find(p => p.id == $('p-0').value); openFinder({ code: links[0].code, fight: fightOf(0), id: w.id, name: w.name, cls: w.cls, spec: w.spec, dps: Core.roleOf(w.cls, w.spec) === 'heal' ? w.hps : w.dps }); };
$('b-like').onclick = () => { const r = S.raw[0]; openFinder({ code: links[0] && S.reps[0]?.code === r.report.code ? links[0].code : r.report.code, fight: r.fight, id: r.playerId, name: S.P.name, cls: S.P.cls, spec: r.spec || S.P.spec, dps: Core.measure(S.P, 0, S.P.dur).dps, raw: r }); };
$('f-go').onclick = () => find(false);
for (const x of ['f-tal', 'f-hands', 'f-time', 'f-comp', 'f-gear']) $(x).onchange = () => { if (F.on) F.stop = true; drawFinder(); };
$('fr').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.id === 'f-more') find(true); else if (b.dataset.vs) versusOne((b.dataset.vs[0] === 'h' ? F.st.hits : F.st.near)[+b.dataset.vs.slice(1)], b); });
(async () => {
  await loadBaselines(); if (!Api.embedded) loadQueue();
  let begun = false; try { begun = await Api.finishSignIn(); } catch (e) { say(e.message); }
  drawAuth();
  if (begun && !Api.onMain() && await Api.works() === false) return moreSignIn();
  if (Api.embedded) return sample();
  newer();
  for (const i of [0, 1]) $('u-' + i).value = Api.store.get('url' + i) || '';
  if (Api.token()) { await Promise.all([0, 1].filter(i => $('u-' + i).value).map(i => loadLog(i))); }
})();
}
