#!/usr/bin/env node
// Fast static checks for the extension source; no browser needed. Run: npm run check
//  - manifest.json is valid MV3 and every file it references exists
//  - every local asset referenced from the HTML pages exists
//  - everything referenced is shipped by the Makefile (FILES/DIRS) and source JS/CSS is minified (JS/CSS)
//  - HTML respects the MV3 CSP: no inline <script> code, no inline on* handlers, data-sbind not data-bind
//  - first-party JS parses
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(import.meta.dirname, '..');
const errors = [];
const fail = (msg) => errors.push(msg);
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(root, rel));
const list = (dir, re) => fs.readdirSync(path.join(root, dir)).filter((f) => re.test(f)).map((f) => (dir === '.' ? f : `${dir}/${f}`));

// Makefile variables (FILES=a b c)
const makefile = read('Makefile');
const makeVar = (name) => (makefile.match(new RegExp(`^${name}=(.*)$`, 'm'))?.[1] ?? '').trim().split(/\s+/).filter(Boolean);
const shipped = [...makeVar('FILES'), ...makeVar('DIRS')];
const isShipped = (rel) => shipped.some((s) => rel === s || rel.startsWith(`${s}/`));

function checkRef(from, ref) {
  const rel = path.posix.normalize(ref.replace(/^\//, '').split(/[?#]/)[0]);
  if (!exists(rel)) fail(`${from}: references missing file ${rel}`);
  else if (!isShipped(rel)) fail(`${from}: ${rel} is not shipped; add it to FILES or DIRS in the Makefile`);
}

// manifest.json
let manifest = {};
try {
  manifest = JSON.parse(read('manifest.json'));
} catch (e) {
  fail(`manifest.json: ${e.message}`);
}
if (manifest.manifest_version !== 3) fail('manifest.json: manifest_version must be 3');
if (!/^\d+(\.\d+){0,3}$/.test(manifest.version ?? '')) fail(`manifest.json: invalid version "${manifest.version}"`);
const icon = manifest.action?.default_icon;
const manifestRefs = [
  ...Object.values(manifest.icons ?? {}),
  ...(typeof icon === 'object' ? Object.values(icon) : [icon]),
  manifest.action?.default_popup,
  manifest.options_page,
  manifest.background?.service_worker,
].filter(Boolean);
for (const ref of manifestRefs) checkRef('manifest.json', ref);

// HTML pages
const htmlFiles = list('.', /\.html$/);
for (const file of htmlFiles) {
  if (!isShipped(file)) fail(`${file}: page is not shipped; add it to FILES in the Makefile`);
  const html = read(file);
  for (const [, tag, attrs] of html.matchAll(/<(script|link|img)\b([^>]*)>/gi)) {
    const ref = attrs.match(/\b(?:src|href)\s*=\s*["']([^"']+)["']/i)?.[1];
    if (ref && !/^([a-z-]+:|\/\/|#)/i.test(ref)) checkRef(file, ref);
    if (tag.toLowerCase() === 'script' && !ref && !/type\s*=\s*["']text\/html["']/i.test(attrs)) {
      fail(`${file}: inline <script> is blocked by the MV3 CSP; move code to a js/ file`);
    }
  }
  for (const [tag] of html.matchAll(/<[a-z][^>]*\son[a-z]+\s*=[^>]*>/gi)) {
    fail(`${file}: inline event handler is blocked by the MV3 CSP: ${tag.slice(0, 80)}`);
  }
  if (/\sdata-bind\s*=/.test(html)) fail(`${file}: use data-sbind (knockout-secure-binding), not data-bind`);
}

// First-party JS and CSS
const minifiedJs = makeVar('JS');
for (const file of list('js', /\.js$/)) {
  try {
    new vm.Script(read(file), { filename: file });
  } catch (e) {
    fail(`${file}: ${e.message}`);
  }
  if (!minifiedJs.includes(path.basename(file))) fail(`${file}: add it to JS in the Makefile so the build minifies it`);
}
const minifiedCss = makeVar('CSS');
for (const file of list('styles', /^(?!.*\.min\.css$).*\.css$/)) {
  if (!minifiedCss.includes(path.basename(file))) fail(`${file}: add it to CSS in the Makefile so the build minifies it`);
}

if (errors.length) {
  console.error(`check: ${errors.length} problem(s)\n${errors.map((e) => `  - ${e}`).join('\n')}`);
  process.exit(1);
}
console.log(`check: OK (manifest v${manifest.version}, ${htmlFiles.length} pages)`);
