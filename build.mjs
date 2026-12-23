// Joins src/ into one page: node build.mjs
import { readFileSync as r, writeFileSync as w } from 'node:fs';
import { createHash } from 'node:crypto';
const js = ['core', 'base', 'match', 'rotation', 'demo', 'api', 'ui'].map(f => r(`src/${f}.js`, 'utf8')).join('\n');
if (/<\/script/i.test(js)) throw new Error('closing script tag inside a script');
const page = r('src/page.html', 'utf8').replace('/*SCRIPTS*/', () => js);
// The version is a fingerprint of the page, so it changes with every edit and rebuilding gives the same file.
w('index.html', page.replaceAll('BUILD_ID', createHash('sha256').update(page).digest('hex').slice(0, 7)));
