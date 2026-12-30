// Browser checks for saved links, live logs and the baseline queue, against a stand-in for Warcraft Logs.
// Needs Playwright: node test/browser.check.cjs
const http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright'), D = require('../src/demo.js');
const map = { AAAAbbbbCCCCdddd: 'SAMPLEYOURS0001', EEEEffffGGGGhhhh: 'SAMPLETHEIRS001' }, seen = []; let live = 1, down = false, slow = 0, cold = 0, blocked = false, extra = null, twin = -1;
const PORT = +process.env.PORT || 8787, U = `http://localhost:${PORT}/`, page = path.join(__dirname, '../index.html'), SLOT = /<meta name="logduel-client" content="[^"]*">/; let bare = true;
const srv = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d).on('end', async () => {
  const j = (c, o) => { r.writeHead(c, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); };
  if (!q.url.startsWith('/wcl')) { r.writeHead(200, { 'content-type': 'text/html' }); return r.end(fs.readFileSync(page, 'utf8').replace(SLOT, bare ? '<meta name="logduel-client" content="">' : '$&')); }
  if (q.url === '/wcl/ping') { r.writeHead(200, { 'content-type': 'text/plain' }); return r.end('LogDuel launcher 2, test'); }
  if (blocked && !q.headers['x-direct']) return j(404, { message: '' });
  const { query, variables: v = {} } = JSON.parse(b), op = query.match(/query (\w+)/)?.[1]; seen.push([op, v]);
  if (cold > 0) { cold--; return j(404, { message: '' }); }
  if (slow) await new Promise(z => setTimeout(z, slow));
  const rl = { limitPerHour: 5000, pointsSpentThisHour: 1, pointsResetIn: 3000 };
  if (!op) return j(200, { data: { rateLimitData: rl } });
  if (op === 'World') return j(200, { data: { worldData: { zones: [{ id: 3001, name: 'Lair', encounters: [{ id: 1084, name: 'Onyxia' }] }] }, gameData: { classes: [{ name: 'Hunter', slug: 'Hunter', specs: [{ name: 'Survival', slug: 'Survival' }, { name: 'Beast Mastery', slug: 'BeastMastery' }, { name: 'Marksmanship', slug: 'Marksmanship' }] }] } } });
  if (op === 'Ranks') { const a = D.answer('Ranks', v); a.worldData.encounter.characterRankings.rankings.forEach(x => x.report.code = x.report.code.replace('SAMPLETOPLOG', 'TOPL000000000')); return j(200, { data: { rateLimitData: rl, ...a } }); }
  const c = map[v.code] || (/^TOPL/.test(v.code || '') ? 'SAMPLETOPLOG' + v.code.slice(-3) : null);
  if (!c || (down && op === 'Report')) return j(200, { errors: [{ message: 'No such report.' }], data: { reportData: { report: null } } });
  let a = D.answer(op, { ...v, code: c, fight: v.fight });
  if (v.player === twin) { const id = D.answer('Roster', { code: 'SAMPLETHEIRS001', fight: v.fight }).table.data.entries[0].id; a = JSON.parse(JSON.stringify(D.answer(op, { ...v, code: 'SAMPLETHEIRS001', player: id })).replaceAll(`"sourceID":${id},`, `"sourceID":${twin},`).replaceAll(`"id":${id},"name"`, `"id":${twin},"name"`)); }
  if (op === 'Events' && v.type === 'DamageTaken' && extra === 'refuse') return j(200, { errors: [{ message: 'Not available' }] });
  if (op === 'Events' && extra && (v.type === 'DamageTaken' || v.type === 'Casts' && v.side === 'Enemies')) { const t0 = v.from, me = v.code[0] === 'A' ? D.answer('Roster', { code: c, fight: v.fight }).table.data.entries[0].id : 0;
    a = { events: { nextPageTimestamp: null, data: v.type === 'Casts' ? [3000, 40000].map(t => ({ timestamp: t0 + t, type: 'cast', sourceID: 90, targetID: -1, abilityGameID: 75, x: 0, y: 0, resourceActor: 1 })) : [{ timestamp: t0 + 5000, type: 'damage', sourceID: 90, targetID: me, abilityGameID: 1, amount: 1234, x: 100, y: 100, resourceActor: 2 }, { timestamp: t0 + 6000, type: 'damage', sourceID: 90, targetID: 77777, abilityGameID: 1, amount: 99999 }] } }; }
  if (op === 'Report' && v.code[0] === 'A') { a = structuredClone(a); a.fights = a.fights.slice(0, live); if (live === 1) Object.assign(a.fights[0], { inProgress: true, endTime: a.fights[0].endTime - 60000 }); }
  j(200, { data: { rateLimitData: rl, reportData: { report: a } } });
}); });
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : x); };
(async () => {
  await new Promise(z => srv.listen(PORT, z)); const br = await chromium.launch(), errs = [];
  const fresh = async (keys, opt = {}) => { const c = await br.newContext({ viewport: { width: 1280, height: 900 }, ...opt }); await c.route(/^https:/, r => r.abort()); const p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errs.push(String(e)));
    await p.goto(U); await p.evaluate(k => { localStorage['logduel.token'] = JSON.stringify({ value: 'tok', until: Date.now() + 36e5 }); localStorage['logduel.me'] = 'Tuskarrow'; for (const x in k) localStorage['logduel.' + x] = k[x]; }, keys); await p.reload(); return p; };
  const step = async (n, f) => { try { await f(); } catch (e) { ok(n, false, String(e).split('\n')[0]); } };
  const link = c => 'https://forever.warcraftlogs.com/reports/' + c, both = { url0: link('AAAAbbbbCCCCdddd'), url1: link('EEEEffffGGGGhhhh') };
  const text = (p, s) => p.$eval(s, e => e.selectedOptions[0]?.textContent || '');
  await step('saved links', async () => { live = 2; const p = await fresh(both); await p.waitForFunction(() => !document.querySelector('#b-go').disabled); ok('both saved links load at start', true); await p.context().close(); });
  await step('sign-in not accepted', async () => {
    cold = 3; let p = await fresh({ url0: both.url0 }); await p.waitForFunction(() => !document.querySelector('#b-top').disabled); ok('a brand-new sign-in gets a moment to work', await p.isHidden('#msg')); await p.context().close();
    cold = 1e9; p = await fresh({ url0: both.url0 }); await p.waitForFunction(() => /refused the request \(404\)/.test(document.querySelector('#msg').innerText), null, { timeout: 15000 }); ok('a refused sign-in is not called a private log', true); cold = 0; await p.context().close();
  });
  await step('launcher refused', async () => {
    live = 2; blocked = true; const p = await fresh({}), c = p.context(); let direct = 0;
    await c.route('https://forever.warcraftlogs.com/api/v2/user', async r => { if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,content-type,accept' } }); direct++; const x = await fetch(U + 'wcl/api/v2/user', { method: 'POST', headers: { 'x-direct': '1' }, body: r.request().postData() }); await r.fulfill({ status: x.status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: await x.text() }); });
    await p.click('#b-check'); await p.waitForFunction(() => !document.querySelector('#b-check').disabled); const t = await p.innerText('#diag-list');
    ok('connection check names what failed', /launcher 2/.test(t) && /Refused \(404\)/.test(t) && /Working\. 1 of 5000/.test(t), t); ok('check never shows the sign-in', !/tok\b/.test(t));
    for (const i of [0, 1]) { await p.fill('#u-' + i, both['url' + i] + (i ? '' : '?fight=33')); await p.press('#u-' + i, 'Tab'); await p.waitForTimeout(300); }
    await p.waitForFunction(() => !document.querySelector('#b-go').disabled); await p.click('#b-go'); await p.waitForSelector('#out:not([hidden])'); ok('data comes straight from the browser instead', direct > 5); blocked = false; await c.close();
  });
  await step('main site', async () => {
    live = 2; blocked = true; const p = await fresh({ client: 'cid' }), c = p.context(), H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,content-type,accept', 'content-type': 'application/json' }; let open = false, asked = '';
    await c.route('https://www.warcraftlogs.com/**', async r => { const q = r.request(); if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H }); if (q.url().includes('/oauth/authorize')) { const s = new URL(q.url()).searchParams; asked = s.get('client_id'); return r.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(s.get('redirect_uri') + '?code=x&state=' + s.get('state'))})</script>` }); }
      if (q.url().includes('/oauth/token')) { open = true; return r.fulfill({ headers: H, body: '{"access_token":"new","expires_in":9999}' }); } if (!open) return r.fulfill({ status: 404, headers: H, body: '{"message":""}' });
      const x = await fetch(U + 'wcl/api/v2/user', { method: 'POST', headers: { 'x-direct': '1' }, body: q.postData() }); await r.fulfill({ status: x.status, headers: H, body: await x.text() }); });
    const check = async () => { await p.click('#b-check'); await p.waitForFunction(() => !document.querySelector('#b-check').disabled); return p.innerText('#diag-list'); };
    ok('offers the main site when all data is refused', /Try another sign-in/.test(await check())); await p.click('#b-main'); await p.waitForFunction(() => /new/.test(localStorage['logduel.token'])); await p.waitForSelector('#b-check'); ok('main site sign-in uses the same client', asked === 'cid');
    const t = await check(); ok('main site data is recognised', /Data from the main site\s+OK/.test(t) && !/Try another/.test(t), t);
    for (const i of [0, 1]) { await p.fill('#u-' + i, both['url' + i]); await p.press('#u-' + i, 'Tab'); await p.waitForTimeout(300); } await p.waitForFunction(() => !document.querySelector('#b-go').disabled); await p.click('#b-go'); await p.waitForSelector('#out:not([hidden])'); ok('compares using main site data', true); blocked = false; await c.close();
  });
  for (const mode of ['yes', 'refuse']) await step('enemy casts and damage taken: ' + mode, async () => {
    live = 2; blocked = false; extra = mode; const p = await fresh(both); await p.waitForFunction(() => !document.querySelector('#b-go').disabled); await p.click('#b-go'); await p.waitForSelector('#out:not([hidden])'); const t = await p.innerText('#view');
    ok(mode + ': enemy casts shown', /Enemy cast/.test(t) && /Onyxia, 0:03, 0:40/.test(t), t.slice(-900)); ok(mode + ': damage taken', mode === 'yes' ? /1,234/.test(t) && !/99,999/.test(t) : !/1,234/.test(t)); extra = null; await p.context().close();
  });
  await step('every boss in one report', async () => {
    live = 2; const p = await fresh({ url0: both.url0, url1: both.url0 }); await p.waitForFunction(() => !document.querySelector('#b-all').disabled); twin = +(await p.$eval('#p-1', e => e.value)); await p.click('#b-all');
    await p.waitForSelector('[data-w=save]', { timeout: 20000 }); const t = await p.innerText('#whole'); ok('whole: adds up both pulls', /over 2 pulls/.test(t) && /Where the gap comes from/.test(t) && /Pull by pull/.test(t), t.slice(0, 600));
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('[data-w=save]')]), file = await d.path(), j = JSON.parse(fs.readFileSync(file, 'utf8')); ok('whole: file holds both players', j.app === 'logduel-whole' && j.items.length === 2 && j.items[0].sides.every(s => s.casts.length > 20), JSON.stringify(j).length); console.log('     size', JSON.stringify(j).length);
    await p.click('#b-change'); await p.setInputFiles('#f-open', { name: 'x.json', mimeType: 'application/json', buffer: fs.readFileSync(file) }); await p.waitForFunction(() => !document.querySelector('#whole').hidden); ok('whole: the file opens again', /over 2 pulls/.test(await p.innerText('#wh'))); twin = -1; await p.context().close();
  });
  await step('a copy with a client ID built in', async () => {
    live = 2; const c = await br.newContext(), p = await c.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', e => errs.push(String(e))); let forever = 404; const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,content-type,accept', 'content-type': 'application/json' }, ids = []; blocked = true;
    await c.route(U, async r => { const x = await r.fetch(), h = await x.text(); r.fulfill({ response: x, body: h.replace('<meta name="logduel-client" content="">', '<meta name="logduel-client" content="built-in">') }); }); await c.route(U + '?*', async r => { const x = await r.fetch({ url: U }), h = await x.text(); r.fulfill({ response: x, body: h.replace('<meta name="logduel-client" content="">', '<meta name="logduel-client" content="built-in">') }); });
    await c.route('**/wcl/oauth/token', r => r.fulfill({ headers: H, body: '{"access_token":"first","expires_in":9999}' }));
    await c.route(/^https:/, async r => { const q = r.request(), u = q.url(), main = u.startsWith('https://www.'); if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
      if (u.includes('/oauth/authorize')) { const s = new URL(u).searchParams; ids.push((main ? 'main ' : 'forever ') + s.get('client_id')); return r.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(s.get('redirect_uri') + '?code=x&state=' + s.get('state'))})</script>` }); }
      if (u.includes('/oauth/token')) return r.fulfill({ headers: H, body: '{"access_token":"second","expires_in":9999}' });
      if (u.includes('/api/v2/user')) { if (!main || q.headers().authorization !== 'Bearer second') return r.fulfill({ status: 404, headers: H, body: '{"message":""}' }); const x = await fetch(U + 'wcl/api/v2/user', { method: 'POST', headers: { 'x-direct': '1' }, body: q.postData() }); return r.fulfill({ status: x.status, headers: H, body: await x.text() }); } return r.abort(); });
    await p.goto(U); ok('built in: no client ID asked for', !(await p.locator('#cid').count()) && /no password to type/.test(await p.innerText('#auth'))); await p.click('#b-in'); await p.waitForFunction(() => /One more step/.test(document.querySelector('#auth')?.innerText || '')); ok('built in: offers the second sign-in by itself', true);
    await p.click('#b-in'); await p.waitForFunction(() => /second/.test(localStorage['logduel.token'] || '') && document.querySelector('#auth').hidden); ok('built in: same client both times', ids.join() === 'forever built-in,main built-in', ids.join());
    for (const i of [0, 1]) { await p.fill('#u-' + i, both['url' + i]); await p.press('#u-' + i, 'Tab'); await p.waitForTimeout(300); } await p.waitForFunction(() => !document.querySelector('#b-go').disabled); await p.click('#b-go'); await p.waitForSelector('#out:not([hidden])'); ok('built in: compares', true); blocked = false; await c.close();
  });
  await step('the page as it is online', async () => {
    bare = false; const c = await br.newContext(), p = await c.newPage(), html = fs.readFileSync(page, 'utf8'), id = html.match(/logduel-client" content="([^"]*)"/)[1], shown = async () => (await p.evaluate(() => document.body.innerText + [...document.querySelectorAll('input')].map(x => x.value).join())).includes(id);
    p.on('pageerror', e => errs.push(String(e))); let went = null; await c.route(/^https:/, r => { const u = r.request().url(); if (u.includes('/oauth/authorize')) went = new URL(u).searchParams; return r.abort(); });
    await p.goto(U); ok('online: asks for no client ID', !!id && !(await p.locator('#cid').count()) && /Sign in with your own/.test(await p.innerText('#auth'))); ok('online: never shows it', !(await shown()));
    await p.click('#b-own'); ok('online: your own box starts empty', (await p.inputValue('#cid')) === '' && !(await shown())); await p.goto(U); await p.click('#b-in'); await p.waitForTimeout(400); ok('online: signs in with it', went?.get('client_id') === id && went.get('redirect_uri') === U && !went.has('client_secret'));
    await p.goto(U + 'somewhere-else/'); ok('a copy at another address asks for its own', (await p.locator('#cid').count()) === 1 && !(await shown())); bare = true; await c.close();
  });
  await step('link to a fight that is not a boss', async () => { const p = await fresh({ url0: both.url0 + '?fight=33' }); await p.waitForFunction(() => /Fight 33 in that link/.test(document.querySelector('#msg').innerText)); ok('says the linked fight was not a boss', true); await p.context().close(); });
  await step('damaged logs', async () => {
    const p = await fresh({}); await p.click('#b-demo'); await p.waitForSelector('#out:not([hidden])');
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('#b-save')]), good = fs.readFileSync(await d.path(), 'utf8'), each = f => { const j = JSON.parse(good); j.raw.forEach(f); return j; };
    const harm = { 'no gear or stats': r => { r.info = []; r.details = null; }, 'no buffs': r => { r.buffs = null; }, 'no debuffs': r => { r.debuffs = []; }, 'no casts': r => { r.casts = []; }, 'no damage': r => { r.damage = []; }, 'no mana': r => r.casts.forEach(c => { delete c.classResources; }),
      'unnamed spells': r => { r.report.masterData.abilities = []; }, 'no phases': r => { r.report.phases = null; r.fight.phaseTransitions = null; }, 'no enemies': r => { r.fight.enemyNPCs = null; }, 'odd entries': r => { r.info[0].auras = null; r.info[0].talents = null; r.info[0].gear = [{ id: 0 }]; r.details.specs = []; r.details.combatantInfo = []; }, 'unknown events': r => { r.casts.push({ type: 'new', timestamp: r.fight.startTime + 5 }); r.damage.push({ type: 'damage', timestamp: r.fight.startTime + 9, sourceID: 999, targetID: 998, abilityGameID: 997, hitType: 77, amount: 5 }); }, 'dies early': r => { r.deaths = [{ type: 'death', targetID: r.playerId, timestamp: r.fight.startTime + 20000 }]; } };
    for (const [n, f] of Object.entries(harm)) {
      await p.setInputFiles('#f-open', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(each(f))) }); await p.waitForTimeout(120); let why = await p.isVisible('#msg') ? await p.innerText('#msg') : '';
      for (const t of await p.$$eval('#tabs [data-tab]', l => l.map(x => x.dataset.tab))) { await p.click(`#tabs [data-tab=${t}]`); const x = await p.innerText('#view'); const m = x.match(/.{0,40}(couldn't make sense|NaN|undefined|Infinity).{0,60}/); if (m) why += ` ${t}: ${m[0]}`; }
      ok('damaged log: ' + n, !why, why);
    }
    await p.setInputFiles('#f-open', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(each(r => { r.report = null; }))) }); await p.waitForTimeout(150); ok('an unreadable log can still be saved', /Save comparison/.test(await p.innerText('#msg')) && await p.isVisible('#b-save'), await p.innerText('#msg')); await p.context().close();
  });
  await step('live log', async () => {
    live = 1; const p = await fresh({}); for (const i of [0, 1]) { await p.fill('#u-' + i, both['url' + i]); await p.press('#u-' + i, 'Tab'); }
    await p.waitForFunction(() => !document.querySelector('#b-go').disabled);
    ok('a pull still going is labelled', /in progress/.test(await text(p, '#a-0')), await text(p, '#a-0'));
    await p.selectOption('#p-0', { index: 1 }); await p.selectOption('#a-1', '2'); await p.waitForFunction(() => !document.querySelector('#b-go').disabled); await p.selectOption('#p-1', { index: 2 });
    const me = await p.$eval('#p-0', e => e.value), them = await p.$eval('#p-1', e => e.value), clear = () => { seen.length = 0; };
    const press = async () => { await p.click('#b-new'); await p.waitForFunction(() => !document.querySelector('#b-new').disabled && !document.querySelector('#b-go').disabled); };
    clear(); await press(); ok('says when nothing is new', /No new pulls/.test(await p.innerText('#msg')), await p.innerText('#msg'));
    ok('only your log is asked for again', seen.filter(x => x[0] === 'Report').length === 1 && !seen.some(x => x[1].code[0] === 'E'), JSON.stringify(seen));
    down = true; await press(); ok('a failed check keeps your log', /No such report/.test(await p.innerText('#msg')) && /Pull 1/.test(await text(p, '#a-0'))); down = false;
    live = 2; clear(); await press(); ok('new pull is found and picked', /Pull 2: kill/.test(await text(p, '#a-0')) && /2 more pulls have finished/.test(await p.innerText('#msg')), await text(p, '#a-0') + await p.innerText('#msg'));
    ok('your character is kept', await p.$eval('#p-0', e => e.value) === me); ok('their choices are kept', await p.$eval('#a-1', e => e.value) === '2' && await p.$eval('#p-1', e => e.value) === them);
    ok('finished pull no longer in progress', !/in progress/.test(await p.innerText('#a-0')));
    clear(); await p.selectOption('#a-0', '2'); await p.waitForFunction(() => !document.querySelector('#b-go').disabled); ok('the pull that was still going is read again', seen.some(x => x[0] === 'Roster' && x[1].fight === 2 && x[1].code[0] === 'A'), JSON.stringify(seen));
    await p.selectOption('#a-0', '3'); await p.waitForFunction(() => !document.querySelector('#b-go').disabled); await p.click('#b-go'); await p.waitForSelector('#out:not([hidden])'); ok('compares afterwards', true); await p.context().close();
  });
  await step('queue', async () => {
    slow = 40; const p = await fresh({}); await p.click('#b-base'); await p.waitForSelector('#nadd'); await p.selectOption('#ns', '*'); const target = await p.$eval('#nn', e => e.value); await p.click('#nadd');
    await p.waitForFunction(() => /[1-9]\d* of \d+ logs/.test(document.querySelector('#bj').innerText)); await p.reload(); await p.click('#b-base');
    const n = async () => +((await p.innerText('#bj')).match(/(\d+) baseline/)?.[1] || 0);
    ok('queue survives closing mid-run', await n() === 3, await p.innerText('#bj'));
    await p.click('[data-do=resume]'); await p.waitForFunction(() => /of \d+ logs/.test(document.querySelector('#bj').innerText)); await p.click('[data-do=stop]'); await p.waitForSelector('[data-do=resume]'); ok('pausing keeps the whole queue', await n() === 3, await p.innerText('#bj'));
    await p.reload(); await p.click('#b-base'); ok('paused queue survives a restart', await n() === 3); ok('amount asked for is kept', (await p.innerText('.saved')).includes(`of ${target} logs`));
    await p.click('[data-bt=all]').catch(() => {}); await p.click('[data-del$=BeastMastery]'); await p.click('[data-del$=BeastMastery]'); await p.waitForTimeout(200); ok('removing one takes it off the queue', await n() === 2, await p.innerText('#bj'));
    slow = 0; await p.click('[data-again$=Marksmanship]'); await p.waitForSelector('[data-do=resume]', { timeout: 60000 }); ok('running one leaves the others paused', await n() === 1, await p.innerText('#bj'));
    await p.click('[data-do=resume]'); await p.waitForFunction(() => document.querySelector('#bj').innerText === '', null, { timeout: 60000 }); await p.reload(); await p.click('#b-base'); ok('a finished queue is forgotten', await p.innerText('#bj') === ''); await p.context().close();
  });
  await step('rotation tab', async () => {
    for (const [w, h, scheme] of [[1280, 900, 'light'], [375, 780, 'dark']]) {
      const p = await fresh({}, { viewport: { width: w, height: h }, colorScheme: scheme }); await p.click('#b-demo'); await p.waitForSelector('#out:not([hidden])');
      ok(w + ': Rotation comes first', /Rotation/.test(await p.innerText('#tabs [aria-selected=true]')) && await p.$$eval('.todo li', l => l.length) > 5);
      for (const v of await p.$$eval('#win option', o => o.map(x => x.value))) { await p.selectOption('#win', v); const t = await p.innerText('#view'); ok(w + ': clean text, ' + v, !/NaN|undefined|null|Infinity/.test(t), t.match(/.{30}(NaN|undefined|null|Infinity).{30}/)?.[0]); }
      await p.selectOption('#win', 'full'); ok(w + ': no sideways scroll', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (process.argv[2]) await p.screenshot({ path: process.argv[2].replace('.png', '-rotation-' + w + '.png'), fullPage: true });
      await p.click('[data-sort=time]'); if (await p.$('[data-more]')) await p.click('[data-more]'); const at = await p.$$eval('.moments [data-at]', l => l.map(x => +x.dataset.at)); ok(w + ': fight order', at.length > 5 && at.every((x, i) => !i || x >= at[i - 1]));
      await p.click('#tabs [data-tab=play]'); ok(w + ': weaving tab', /Auto Shot to melee swing/.test(await p.innerText('#view')) && /Every trip into melee/.test(await p.innerText('#view')) && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await p.click('#tabs [data-tab=spells]'); ok(w + ': spells and talents tab', /Talents/.test(await p.innerText('#view')) && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await p.click('#tabs [data-tab=rotation]');
      await p.click('.moments li:last-child [data-at]'); await p.waitForTimeout(200); ok(w + ': jumps to the moment', await p.evaluate(() => { const m = document.querySelector('.mark').getBoundingClientRect(), l = document.querySelector('#lanes').getBoundingClientRect(); return m.left > l.left && m.left < l.right && m.top < innerHeight; }));
      if (process.argv[2]) await p.screenshot({ path: process.argv[2].replace('.png', '-jump-' + w + '.png') });
      await p.context().close();
    }
  });
  await step('phone', async () => { live = 2; const p = await fresh(both, { viewport: { width: 375, height: 780 } }); await p.waitForFunction(() => !document.querySelector('#b-go').disabled); ok('no sideways scroll on a phone', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); if (process.argv[2]) await p.screenshot({ path: process.argv[2], fullPage: true }); });
  ok('no page errors', !errs.length, errs.join()); await br.close(); srv.close(); process.exit(bad ? 1 : 0);
})();
