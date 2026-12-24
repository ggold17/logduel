// Browser checks for the class reviews, with made-up Rogues. Needs Playwright: node test/class.check.cjs [screenshot folder]
const fs = require('fs'), path = require('path'), http = require('http'), { chromium } = require('playwright'), F = require('./rogue.fixture.js'), W = require('../src/whole.js'), D = require('../src/demo.js');
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : x); }, file = o => ({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(o)) });
const page = fs.readFileSync(path.join(__dirname, '../index.html')), srv = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d).on('end', () => {
  if (!q.url.startsWith('/wcl')) { r.writeHead(200, { 'content-type': 'text/html' }); return r.end(page); } if (q.url === '/wcl/ping') return r.end('LogDuel launcher 2, test');
  const { query, variables: v = {} } = JSON.parse(b), op = query.match(/query (\w+)/)?.[1], rl = { limitPerHour: 5000, pointsSpentThisHour: 1, pointsResetIn: 3000 }, j = o => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); };
  if (op === 'World') return j({ data: { worldData: { zones: [{ id: 1, name: 'Lair', encounters: [{ id: 1084, name: 'Onyxia' }] }] }, gameData: { classes: [{ name: 'Hunter', slug: 'Hunter', specs: [{ name: 'Survival', slug: 'Survival' }] }, { name: 'Priest', slug: 'Priest', specs: [{ name: 'Holy', slug: 'Holy' }] }] } } });
  if (op === 'Ranks') { const a = D.answer('Ranks', v); a.worldData.encounter.characterRankings.rankings.forEach(x => x.report.code = x.report.code.replace('SAMPLETOPLOG', 'TOPL000000000')); return j({ data: { rateLimitData: rl, ...a } }); }
  const code = String(v.code || '').replace(/^TOPL0+(?=\d{3}$)/, 'SAMPLETOPLOG'); j({ data: { rateLimitData: rl, reportData: { report: D.answer(op, { ...v, code }) } } });
}); });
(async () => {
  await new Promise(z => srv.listen(0, z)); const U = `http://localhost:${srv.address().port}/`, br = await chromium.launch(), errs = [], shot = process.argv[2];
  const step = async (n, opt, f) => { const c = await br.newContext(opt), p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errs.push(n + ': ' + e)); await c.route(/^https:/, r => r.abort()); try { await p.goto(U); await f(p); } catch (e) { ok(n, false, String(e).split('\n')[0]); } await c.close(); };
  const tabs = p => p.$$eval('#tabs [data-tab]', l => l.map(x => x.dataset.tab)), junk = /.{0,40}(NaN|undefined|null|Infinity|couldn't make sense).{0,40}/;
  const raw = [F.poor(), F.good()], as = (r, id, cls) => { const x = structuredClone(r); x.report.masterData.actors.find(a => a.id === id).subType = cls; return x; };
  await Promise.all([
    ...[[1280, 900], [375, 780]].map(([w, h]) => step('Rogue ' + w, { viewport: { width: w, height: h }, colorScheme: w < 500 ? 'dark' : 'light' }, async p => {
      await p.setInputFiles('#f-open', file({ app: 'logduel', v: 1, raw })); await p.waitForSelector('#tabs [data-tab=play]'); ok(w + ': Rogue tabs', (await p.innerText('#tabs')).includes('Energy and finishers'));
      for (const t of await tabs(p)) { await p.click(`#tabs [data-tab=${t}]`); const x = await p.innerText('#view'); ok(`${w}: ${t} reads cleanly`, !junk.test(x), x.match(junk)?.[0]); ok(`${w}: ${t} has nothing about Hunters`, !/weav|Auto Shot|Hunter/i.test(x), x.match(/.{0,40}(weav|Auto Shot|Hunter).{0,40}/i)?.[0]); ok(`${w}: ${t} fits the screen`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); ok(`${w}: ${t} has no text under numbers`, await p.evaluate(() => [...document.querySelectorAll('#view .spells tr')].every(r => { const n = r.cells[1]?.querySelector('.two'); if (!n || r.cells[0].tagName === 'TH') return true; const g = document.createRange(); g.selectNodeContents(r.cells[0]); return Math.max(...[...g.getClientRects()].map(x => x.right)) <= Math.min(...[...n.children].map(x => x.getBoundingClientRect().left)) + .5; }))); if (shot) await p.screenshot({ path: `${shot}/rogue-${w}-${t}.png`, fullPage: true }); }
      await p.click('#tabs [data-tab=rotation]'); const x = await p.innerText('#view'); ok(w + ': full energy is priced, gaps are not', /full energy/i.test(x) && !/Nothing cast for/.test(x), x.slice(0, 500));
    })),
    step('mixed classes', {}, async p => {
      await p.setInputFiles('#f-open', file({ app: 'logduel', v: 1, raw: [raw[0], as(raw[1], 5, 'Hunter')] })); await p.waitForSelector('#out:not([hidden])'); let t = await tabs(p); ok('Rogue against Hunter: no class tabs', !t.includes('play') && !t.includes('spells') && t.length === 6, t.join()); for (const k of t) { await p.click(`#tabs [data-tab=${k}]`); const x = await p.innerText('#view'); ok('mixed: ' + k, !junk.test(x), x.match(junk)?.[0]); }
      await p.setInputFiles('#f-open', file({ app: 'logduel', v: 1, raw: [as(raw[0], 6, 'Mage'), as(raw[1], 5, 'Mage')] })); await p.waitForTimeout(300); t = await tabs(p); ok('two Mages: no class tabs yet', !t.includes('play'), t.join());
      await p.click('#b-change'); await p.click('#b-demo'); await p.waitForSelector('#tabs [data-tab=play]'); ok('two Hunters: weaving', (await p.innerText('#tabs')).includes('Weaving'));
    }),
    step('whole report', {}, async p => { await p.setInputFiles('#f-open', file({ app: 'logduel-whole', v: 1, names: ['Dullblade', 'Shiv'], items: [W.pack(raw), W.pack(raw)] })); await p.waitForFunction(() => !document.querySelector('#whole').hidden); const x = await p.innerText('#whole'); ok('whole report: Rogue numbers', /Energy wasted at full/.test(x) && /Rogue checks/.test(x) && !/weav/i.test(x) && !junk.test(x), x.slice(0, 700)); }),
    step('damaged Rogue logs', {}, async p => {
      const harm = { 'no energy': r => r.casts.forEach(c => { delete c.classResources; }), 'no combo points': r => r.casts.forEach(c => { c.classResources = c.classResources.slice(0, 1); }), 'no gear': r => { r.info = []; }, 'no buffs': r => { r.buffs = null; }, 'few casts': r => { r.casts = r.casts.slice(0, 3); }, 'no damage': r => { r.damage = []; }, 'energy times ten': r => r.casts.forEach(c => { c.classResources[0].amount *= 10; c.classResources[0].max *= 10; }) };
      for (const [n, f] of Object.entries(harm)) { const j = structuredClone(raw); j.forEach(f); await p.setInputFiles('#f-open', file({ app: 'logduel', v: 1, raw: j })); await p.waitForTimeout(150); let why = await p.isVisible('#msg') ? await p.innerText('#msg') : ''; for (const t of await tabs(p)) { await p.click(`#tabs [data-tab=${t}]`); const m = (await p.innerText('#view')).match(junk); if (m) why += t + ': ' + m[0]; } ok('damaged: ' + n, !why, why); }
    }),
    step('top logs file', {}, async p => {
      await p.evaluate(() => { localStorage['logduel.token'] = JSON.stringify({ value: 'tok', until: Date.now() + 36e5 }); }); await p.reload(); await p.click('#b-base'); await p.waitForSelector('#sgo', { timeout: 8000 }); await p.selectOption('#sc', 'Hunter');
      const [d] = await Promise.all([p.waitForEvent('download', { timeout: 40000 }), p.click('#sgo')]), j = JSON.parse(fs.readFileSync(await d.path(), 'utf8')); ok('six full logs of each damage spec', j.app === 'logduel-study' && j.items.length === 6 && j.items.every(i => i.raw.casts.length > 20 && i.raw.damage.length > 20 && i.raw.info.length && i.spec === 'Survival'), JSON.stringify([j.items.length, await p.innerText('#st')])); ok('says what to do next', /Attach the file/.test(await p.innerText('#st')));
      await p.setInputFiles('#f-open', file(j)); await p.waitForTimeout(200); ok('opening it here explains itself', /for Claude to study/.test(await p.innerText('#msg')));
    })
  ]);
  ok('no page errors', !errs.length, errs.join('\n')); await br.close(); srv.close(); process.exit(bad ? 1 : 0);
})();
