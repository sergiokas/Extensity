#!/usr/bin/env node
// Fast static checks for the extension source; no browser needed. Run: npm run check
// The extension lives in the Makefile's SRC directory (src/); paths below are relative to it.
//  - manifest.json is valid MV3 and every file it references exists
//  - every local asset referenced from the HTML pages exists
//  - everything referenced is shipped by the Makefile (FILES/DIRS) and source JS/CSS is minified (JS/CSS)
//  - HTML respects the CSP: no inline <script> code, on* handlers, <style> or style attributes; data-sbind not data-bind
//  - first-party JS parses
//  - the icon font (npm run icons) has exactly the Font Awesome icons the pages use
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ICONS_CSS, usedIcons, definedIcons } from './icons.mjs';

const repo = path.resolve(import.meta.dirname, '..');

// Makefile variables (FILES=a b c)
const makefile = fs.readFileSync(path.join(repo, 'Makefile'), 'utf8');
const makeVar = (name) => (makefile.match(new RegExp(`^${name}=(.*)$`, 'm'))?.[1] ?? '').trim().split(/\s+/).filter(Boolean);
const srcDir = makeVar('SRC')[0] ?? '.';
const shipped = [...makeVar('FILES'), ...makeVar('DIRS')];
const isShipped = (rel) => shipped.some((s) => rel === s || rel.startsWith(`${s}/`));

const root = path.join(repo, srcDir);
const at = (rel) => path.posix.join(srcDir, rel); // repo-relative path for messages
const errors = [];
const fail = (msg) => errors.push(msg);
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(root, rel));
const list = (dir, re) => fs.readdirSync(path.join(root, dir)).filter((f) => re.test(f)).map((f) => (dir === '.' ? f : `${dir}/${f}`));

function checkRef(from, ref) {
  const rel = path.posix.normalize(ref.replace(/^\//, '').split(/[?#]/)[0]);
  if (!exists(rel)) fail(`${at(from)}: references missing file ${at(rel)}`);
  else if (!isShipped(rel)) fail(`${at(from)}: ${at(rel)} is not shipped; add it to FILES or DIRS in the Makefile`);
}

// manifest.json
const MANIFEST = 'manifest.json';
let manifest = {};
try {
  manifest = JSON.parse(read(MANIFEST));
} catch (e) {
  fail(`${at(MANIFEST)}: ${e.message}`);
}
if (manifest.manifest_version !== 3) fail(`${at(MANIFEST)}: manifest_version must be 3`);
if (!/^\d+(\.\d+){0,3}$/.test(manifest.version ?? '')) fail(`${at(MANIFEST)}: invalid version "${manifest.version}"`);
const icon = manifest.action?.default_icon;
const manifestRefs = [
  ...Object.values(manifest.icons ?? {}),
  ...(typeof icon === 'object' ? Object.values(icon) : [icon]),
  manifest.action?.default_popup,
  manifest.options_page,
  manifest.background?.service_worker,
].filter(Boolean);
for (const ref of manifestRefs) checkRef(MANIFEST, ref);

// HTML pages
const htmlFiles = list('.', /\.html$/);
for (const file of htmlFiles) {
  if (!isShipped(file)) fail(`${at(file)}: page is not shipped; add it to FILES in the Makefile`);
  const html = read(file);
  for (const [, tag, attrs] of html.matchAll(/<(script|link|img)\b([^>]*)>/gi)) {
    const ref = attrs.match(/\b(?:src|href)\s*=\s*["']([^"']+)["']/i)?.[1];
    if (ref && !/^([a-z-]+:|\/\/|#)/i.test(ref)) checkRef(file, ref);
    if (tag.toLowerCase() === 'script' && !ref && !/type\s*=\s*["']text\/html["']/i.test(attrs)) {
      fail(`${at(file)}: inline <script> is blocked by the MV3 CSP; move code to a js/ file`);
    }
  }
  for (const [tag] of html.matchAll(/<[a-z][^>]*\son[a-z]+\s*=[^>]*>/gi)) {
    fail(`${at(file)}: inline event handler is blocked by the MV3 CSP: ${tag.slice(0, 80)}`);
  }
  for (const [tag] of html.matchAll(/<style\b[^>]*>|<[a-z][^>]*\sstyle\s*=[^>]*>/gi)) {
    fail(`${at(file)}: inline styles are blocked by the content security policy in manifest.json; use a stylesheet: ${tag.slice(0, 80)}`);
  }
  if (/\sdata-bind\s*=/.test(html)) fail(`${at(file)}: use data-sbind (knockout-secure-binding), not data-bind`);
}

// First-party JS and CSS
const minifiedJs = makeVar('JS');
for (const file of list('js', /\.js$/)) {
  try {
    new vm.Script(read(file), { filename: at(file) });
  } catch (e) {
    fail(`${at(file)}: ${e.message}`);
  }
  if (!minifiedJs.includes(path.basename(file))) fail(`${at(file)}: add it to JS in the Makefile so the build minifies it`);
}
const minifiedCss = makeVar('CSS');
for (const file of list('styles', /^(?!.*\.min\.css$).*\.css$/)) {
  if (!minifiedCss.includes(path.basename(file))) fail(`${at(file)}: add it to CSS in the Makefile so the build minifies it`);
}

// Icons: one that is used but not in the generated font renders as nothing.
const usedIconNames = usedIcons();
const builtIconNames = exists(ICONS_CSS) ? definedIcons(read(ICONS_CSS)) : [];
const missingIcons = usedIconNames.filter((name) => !builtIconNames.includes(name));
const unusedIcons = builtIconNames.filter((name) => !usedIconNames.includes(name));
if (missingIcons.length) fail(`${at(ICONS_CSS)}: missing ${missingIcons.join(', ')}; run \`npm run icons\``);
if (unusedIcons.length) fail(`${at(ICONS_CSS)}: ${unusedIcons.join(', ')} no longer used; run \`npm run icons\``);
const iconFont = read(ICONS_CSS).match(/url\('([^']+)'\)/)?.[1];
if (iconFont) checkRef(ICONS_CSS, path.posix.join(path.posix.dirname(ICONS_CSS), iconFont));
else fail(`${at(ICONS_CSS)}: no font url; run \`npm run icons\``);

if (errors.length) {
  console.error(`check: ${errors.length} problem(s)\n${errors.map((e) => `  - ${e}`).join('\n')}`);
  process.exit(1);
}
console.log(`check: OK (${at(MANIFEST)} v${manifest.version}, ${htmlFiles.length} pages)`);
