// Joins src/ into one page: node build.mjs
// A copy to give someone: node build.mjs <client ID> <folder>. Keep that copy out of the repository.
import { readFileSync as r, writeFileSync as w, mkdirSync, copyFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const js = ['core', 'base', 'match', 'rotation', 'talents', 'weapons', 'rows', 'hunter-data', 'hunter', 'hunter-styles', 'rogue-data', 'rogue', 'paladin-data', 'paladin', 'classes', 'whole', 'coach', 'demo', 'api', 'ui'].map(f => r(`src/${f}.js`, 'utf8')).join('\n');
if (/<\/script/i.test(js)) throw new Error('closing script tag inside a script');
const page = r('src/page.html', 'utf8').replace('/*SCRIPTS*/', () => js);
// The version is a fingerprint of the page, so it changes with every edit and rebuilding gives the same file.
w('index.html', page.replaceAll('BUILD_ID', createHash('sha256').update(page).digest('hex').slice(0, 7)));
const [client, dir] = process.argv.slice(2);
if (client) {
  if (!/^[0-9a-f-]{36}$/.test(client) || !dir) throw new Error('Use: node build.mjs <client ID> <folder>');
  mkdirSync(dir, { recursive: true }); const slot = /<meta name="logduel-client" content="[^"]*">/, made = r('index.html', 'utf8'); if (!slot.test(made)) throw new Error('nowhere to put the client ID');
  w(`${dir}/index.html`, made.replace(slot, `<meta name="logduel-client" content="${client}">`));
  w(`${dir}/README.txt`, r('README.txt', 'utf8').replace(/FIRST TIME[\s\S]*?(?=IF IT DOESN'T WORK)/, ['FIRST TIME', 'Choose Sign in, use your own Warcraft Logs account, then choose Approve. If you\'re already signed in to Warcraft Logs in that browser, there\'s no password to type.', 'If LogDuel says One more step, choose Continue and approve it once more.', '', ''].join('\r\n')));
  for (const f of ['server.ps1', 'Start LogDuel.bat', 'THIRD-PARTY.txt']) copyFileSync(f, `${dir}/${f}`);
}
