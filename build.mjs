// Joins src/ into one page: node build.mjs
import { readFileSync as r, writeFileSync as w } from 'node:fs';
const js = ['core', 'base', 'match', 'rotation', 'demo', 'api', 'ui'].map(f => r(`src/${f}.js`, 'utf8')).join('\n');
if (/<\/script/i.test(js)) throw new Error('closing script tag inside a script');
w('index.html', r('src/page.html', 'utf8').replace('/*SCRIPTS*/', () => js));
