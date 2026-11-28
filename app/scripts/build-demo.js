'use strict';
// Builds demo/index.html: one self-contained page (styles, the service rules, the cockpit script and a
// snapshot of the engine's run inlined) that works offline with no server, for GitHub Pages.
const fs = require('fs');
const path = require('path');

const app = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(app, p), 'utf8');
const out = path.join(app, '..', 'demo', 'index.html');
const snapshot = JSON.stringify(require('../mock/fixtures.json')).replace(/</g, '\\u003c');
const page = read('public/index.html')
  .replace('<link rel="stylesheet" href="styles.css">', () => `<style>\n${read('public/styles.css')}</style>`)
  .replace('<script src="service.js"></script>', () => `<script>\n${read('lib/service.js')}</script>`)
  .replace('<script src="app.js"></script>', () => `<script>window.BGI_SNAPSHOT = ${snapshot};</script>\n<script>\n${read('public/app.js')}</script>`);
if (page.includes('src="app.js"') || page.includes('href="styles.css"')) throw new Error('demo build did not inline every file');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, page);
console.log('wrote', path.relative(process.cwd(), out), (page.length / 1024).toFixed(0) + ' KB');
