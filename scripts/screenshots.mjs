// Chrome Web Store screenshots: `npm run screenshots` writes 1280x800 PNGs to graphics/screenshots/.
//
// It loads Extensity from src/ (or EXTENSITY_PATH) in Playwright's Chromium and shows its real pages, but
// chrome.management is replaced with a list of made-up extensions, the same ones as the website demo, so
// the images show no real products and don't depend on what is installed. Each page is captured on its own,
// then placed on a 1280x800 frame with a caption.
import { chromium } from '@playwright/test';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXTENSITY_PATH = path.resolve(ROOT, process.env.EXTENSITY_PATH || 'src');
const OUT = path.join(ROOT, 'graphics', 'screenshots');
const PROMO_OUT = path.join(ROOT, 'graphics', 'promo');
const WIDTH = 1280; // Chrome Web Store screenshot size
const HEIGHT = 800;

// Made-up extensions. Glyphs are 24x24 stroke paths from the website's demo.
const GLYPHS = {
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  drop: '<path d="M12 2.7l5.7 5.7a8 8 0 1 1-11.4 0z"/>',
  pen: '<path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>',
  braces: '<path d="M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5a2 2 0 0 0 2 2h1M16 3h1a2 2 0 0 1 2 2v5a2 2 0 0 0 2 2 2 2 0 0 0-2 2v5a2 2 0 0 1-2 2h-1"/>',
  code: '<path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
  play: '<path d="M6 4l14 8-14 8V4z"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5v15zM20 17v5H6.5A2.5 2.5 0 0 1 4 19.5"/>',
};

const EXTENSIONS = [
  { key: 'ad', name: 'Ad Shield', color: '#e5484d', glyph: 'shield', options: true },
  { key: 'color', name: 'Color Picker', color: '#d6409f', glyph: 'drop' },
  { key: 'grammar', name: 'Grammar Helper', color: '#30a46c', glyph: 'pen', options: true },
  { key: 'json', name: 'JSON Viewer', color: '#6e56cf', glyph: 'braces' },
  { key: 'local', name: 'Local Build', color: '#4b5563', glyph: 'code', development: true },
  { key: 'translate', name: 'Page Translator', color: '#0090ff', glyph: 'globe', options: true },
  { key: 'reader', name: 'Reading Mode', color: '#ad7f58', glyph: 'book' },
  { key: 'shot', name: 'Screenshot Tool', color: '#12a594', glyph: 'camera' },
  { key: 'tabs', name: 'Tab Suspender', color: '#3e63dd', glyph: 'moon', options: true },
  { key: 'video', name: 'Video Speed', color: '#f76b15', glyph: 'play', options: true },
];

// Fake ids in Chrome's format: 32 letters a-p.
const fakeId = (key) => [...createHash('sha256').update(key).digest('hex').slice(0, 32)]
  .map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
const ID = Object.fromEntries(EXTENSIONS.map((e) => [e.key, fakeId(e.key)]));
const ids = (...keys) => keys.map((k) => ID[k]);

const icon = (e) => 'data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="${e.color}"/>` +
  `<g transform="translate(6.5 6.5) scale(0.8)" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" ` +
  `stroke-linejoin="round">${GLYPHS[e.glyph]}</g></svg>`);

/** What chrome.management.getAll returns, with the extensions in `off` disabled. */
function managementItems(off = []) {
  return EXTENSIONS.map((e) => ({
    id: ID[e.key],
    name: e.name,
    shortName: e.name,
    type: 'extension',
    isApp: false,
    mayDisable: true,
    enabled: !off.includes(e.key),
    installType: e.development ? 'development' : 'normal',
    optionsUrl: e.options ? `chrome-extension://${ID[e.key]}/options.html` : '',
    icons: [{ size: 32, url: icon(e) }],
  }));
}

// Profiles shared by every shot.
const PROFILES = {
  'Movie night': ids('ad', 'video', 'tabs'),
  'Web dev': ids('json', 'local', 'color', 'shot'),
  Work: ids('ad', 'grammar', 'translate', 'tabs'),
  __always_on: ids('ad'),
  __favorites: ids('grammar', 'video'),
};

/**
 * The screenshots. `page` is what to capture: the popup (`popup: true`) at popup size, or a full page.
 * `off` lists disabled extensions; `storage` is seeded into chrome.storage.sync first; `act` runs on the
 * loaded page before capturing.
 */
const SHOTS = [
  {
    file: '1-popup.png',
    title: 'Every extension, one click away',
    text: 'Turn extensions on when you need them and off when you don’t. Fewer extensions running means less memory used and a tidier toolbar.',
    shots: [{ page: 'index.html', popup: true, off: ['color', 'local', 'reader', 'video'] }],
  },
  {
    file: '2-profiles.png',
    title: 'Switch sets of extensions with profiles',
    text: 'One click turns on the extensions a profile lists and turns off the rest. Keep favorites at the top, and extensions you always need on in every profile.',
    shots: [{
      page: 'index.html', popup: true, dark: true,
      off: ['color', 'json', 'local', 'reader', 'shot', 'video'],
      storage: { activeProfile: 'Work' },
    }],
  },
  {
    file: '3-master-switch.png',
    title: 'All off, then back on',
    text: 'The switch at the top turns every extension off. Flip it again and the same ones come back.',
    shots: [
      { page: 'index.html', popup: true, off: ['local', 'reader'], label: 'Before' },
      {
        page: 'index.html', popup: true, off: ['local', 'reader'], label: 'After',
        act: (page) => page.click('#header .switch'),
      },
    ],
  },
  {
    file: '4-profile-editor.png',
    title: 'Build profiles in seconds',
    text: 'Pick the extensions for each profile. With Chrome sync on, your profiles follow you to your other computers.',
    shots: [{ page: 'profiles.html', act: (page) => page.click('#profiles li:has-text("Web dev")') }],
  },
  {
    file: '5-options.png',
    title: 'Make it yours',
    text: 'Group apps, sort enabled extensions first, hide the header or the search box. Light and dark mode follow your system.',
    shots: [{ page: 'options.html', dark: true }],
  },
];

const BACKGROUND = 'radial-gradient(ellipse at 20% 0%, #3d5784 0%, #304669 45%, #1b2942 100%)';
// Single quotes inside, since these also go into style="..." attributes.
const SANS = "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const SERIF = "'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif";
const dataUrl = (png) => `data:image/png;base64,${png.toString('base64')}`;
const iconUrl = (size) => dataUrl(fs.readFileSync(path.join(EXTENSITY_PATH, 'images', `icon${size}.png`)));

/**
 * Promo tiles for the store listing (24-bit PNG, no alpha). `popups` are the captures named in `capture`,
 * keyed by name.
 */
const PROMOS = [
  {
    file: 'small-tile.png', width: 440, height: 280,
    html: () => `
      <div style="height:100%; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:18px">
        <div style="display:flex; align-items:center; gap:18px">
          <img src="${iconUrl(128)}" style="width:76px; height:76px">
          <span style="font-family:${SERIF}; font-weight:600; font-size:54px; letter-spacing:-0.01em">Extensity</span>
        </div>
        <p style="font-size:19px; color:#fcb935; font-weight:600">Your extensions, one click away</p>
      </div>`,
  },
  {
    file: 'marquee.png', width: 1400, height: 560,
    capture: {
      light: { page: 'index.html', popup: true, off: ['color', 'local', 'reader', 'video'] },
    },
    html: (popups) => `
      <div style="position:absolute; left:110px; top:0; bottom:0; width:640px; display:flex; flex-direction:column; justify-content:center">
        <div style="display:flex; align-items:center; gap:14px; margin-bottom:26px">
          <img src="${iconUrl(128)}" style="width:44px; height:44px">
          <span style="font-size:26px; font-weight:600; color:#fcb935">Extensity</span>
        </div>
        <h1 style="font-family:${SERIF}; font-weight:600; font-size:64px; line-height:1.08; letter-spacing:-0.01em">Every extension, one click away</h1>
        <p style="margin-top:24px; font-size:24px; line-height:1.5; color:rgb(255 255 255 / 0.78)">Turn extensions on and off, switch between profiles, and keep Chrome tidy.</p>
      </div>
      <img src="${dataUrl(popups.light)}" style="position:absolute; left:900px; top:72px; width:${popups.light.cssWidth}px; ${POPUP_STYLE}">`,
  },
];
const POPUP_STYLE = 'border-radius:12px; box-shadow:0 30px 60px rgb(0 0 0 / 0.45), 0 0 0 1px rgb(255 255 255 / 0.08)';

/** Render `body` on the brand background at exactly `width` x `height` (1x) and save it as `file`. */
async function render(frames, body, width, height, file) {
  const page = await frames.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await page.setContent(`<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; margin: 0; }
    body { position: relative; width: ${width}px; height: ${height}px; overflow: hidden; background: ${BACKGROUND};
      color: #fff; font-family: ${SANS}; }
  </style></head><body>${body}</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  const out = path.join(PROMO_OUT, file);
  await page.screenshot({ path: out });
  await page.close();
  console.log(path.relative(ROOT, out));
}

function unpackedExtensionId(dir) {
  const hex = createHash('sha256').update(fs.realpathSync(dir)).digest('hex').slice(0, 32);
  return [...hex].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
}

/** Capture one Extensity page as a PNG buffer at 2x. */
async function capture(context, id, shot) {
  const page = await context.newPage({});
  await page.setViewportSize(shot.popup ? { width: 300, height: 200 } : { width: 1040, height: 600 });
  await page.emulateMedia({ colorScheme: shot.dark ? 'dark' : 'light' });
  await page.addInitScript((items) => {
    const m = chrome.management;
    m.getAll = (cb) => setTimeout(() => cb(items));
    m.setEnabled = (id, enabled, cb) => {
      const item = items.find((i) => i.id === id);
      if (item) item.enabled = enabled;
      if (cb) setTimeout(cb);
    };
  }, managementItems(shot.off));

  // Storage is per browser, so reset the keys every shot uses before seeding this one.
  await page.goto(`chrome-extension://${id}/options.html`);
  await page.evaluate(async (sync) => {
    await chrome.storage.sync.remove(['activeProfile', 'toggled']);
    await chrome.storage.sync.set(sync);
  }, { profiles: PROFILES, showReserved: true, ...shot.storage });

  await page.goto(`chrome-extension://${id}/${shot.page}`);
  await page.waitForFunction(() => window.vm && (!window.vm.exts || window.vm.exts.extensions().length > 0));
  await page.waitForFunction(() => !window.vm.profiles || window.vm.profiles.state() !== 'loading');
  if (shot.act) await shot.act(page);
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  const png = await page.screenshot({ fullPage: true, animations: 'disabled', caret: 'hide' });
  await page.close();
  return png;
}

/** The 1280x800 frame: caption on the left, captured pages on the right (or below, for full pages). */
function frameHtml(def, images) {
  const wide = !def.shots[0].popup;
  const imgs = images.map((img, i) => `
    <figure>
      <img src="data:image/png;base64,${img.toString('base64')}" style="width:${img.cssWidth}px">
      ${def.shots[i].label ? `<figcaption>${def.shots[i].label}</figcaption>` : ''}
    </figure>`).join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; margin: 0; }
    body {
      width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; display: flex;
      ${wide ? 'flex-direction: column; align-items: center; padding: 44px 80px 0; gap: 32px;'
             : 'align-items: center; padding: 0 80px; gap: 64px;'}
      background: ${BACKGROUND};
      color: #fff; font-family: system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    }
    .copy { ${wide ? 'text-align: center; max-width: 820px;' : 'flex: 1;'} }
    .brand { display: flex; align-items: center; gap: 10px; ${wide ? 'justify-content: center;' : ''}
      font-size: 20px; font-weight: 600; color: #fcb935; margin-bottom: 20px; }
    .brand img { width: 28px; height: 28px; }
    h1 { font-family: "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif; font-weight: 600;
      font-size: ${wide ? 46 : 54}px; line-height: 1.1; letter-spacing: -0.01em; }
    p { margin-top: ${wide ? 14 : 22}px; font-size: ${wide ? 20 : 22}px; line-height: 1.5; color: rgb(255 255 255 / 0.78); }
    .shots { display: flex; gap: 36px; align-items: flex-start; ${wide ? '' : 'flex: none;'} }
    figure { display: flex; flex-direction: column; align-items: center; gap: 14px; }
    figure img { display: block; border-radius: 12px;
      box-shadow: 0 30px 60px rgb(0 0 0 / 0.45), 0 0 0 1px rgb(255 255 255 / 0.08); }
    figcaption { font-size: 17px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: #fcb935; }
  </style></head><body>
    <div class="copy">
      <div class="brand"><img src="data:image/png;base64,${fs.readFileSync(path.join(EXTENSITY_PATH, 'images', 'icon48.png')).toString('base64')}">Extensity</div>
      <h1>${def.title}</h1>
      <p>${def.text}</p>
    </div>
    <div class="shots">${imgs}</div>
  </body></html>`;
}

/** CSS width to show each capture at, so it fits the frame. Captures are 2x. */
function fit(def, images, sizes) {
  if (!def.shots[0].popup) {
    // Full pages go under the caption, scaled to fit what is left of the frame.
    const maxHeight = 520;
    images.forEach((img, i) => {
      img.cssWidth = Math.round(Math.min(1040, sizes[i].width / 2 * maxHeight / (sizes[i].height / 2)));
    });
    return;
  }
  const maxHeight = 680;
  const scale = Math.min(1.45, ...sizes.map((s) => maxHeight / (s.height / 2) * (def.shots.length > 1 ? 0.92 : 1)));
  images.forEach((img, i) => { img.cssWidth = Math.round(sizes[i].width / 2 * scale); });
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const id = unpackedExtensionId(EXTENSITY_PATH);
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    deviceScaleFactor: 2,
    args: [`--disable-extensions-except=${EXTENSITY_PATH}`, `--load-extension=${EXTENSITY_PATH}`],
  });
  const frames = await chromium.launch({ channel: 'chromium' });
  try {
    // Extensions finish loading shortly after the browser starts.
    const probe = await context.newPage();
    for (let i = 0; ; i++) {
      try { await probe.goto(`chrome-extension://${id}/options.html`); break; } catch (e) {
        if (i > 40) throw new Error(`Extensity did not load as ${id} from ${EXTENSITY_PATH}`);
        await probe.waitForTimeout(250);
      }
    }
    await probe.close();

    for (const def of SHOTS) {
      const images = [];
      const sizes = [];
      for (const shot of def.shots) {
        const png = await capture(context, id, shot);
        images.push(png);
        sizes.push({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) });
      }
      fit(def, images, sizes);
      // The store wants exactly 1280x800, so the frame is rendered at 1x in a separate browser.
      const frame = await frames.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
      await frame.setContent(frameHtml(def, images));
      await frame.evaluate(() => document.fonts.ready);
      const out = path.join(OUT, def.file);
      await frame.screenshot({ path: out });
      await frame.close();
      console.log(path.relative(ROOT, out));
    }

    fs.mkdirSync(PROMO_OUT, { recursive: true });
    for (const promo of PROMOS) {
      const popups = {};
      for (const [name, shot] of Object.entries(promo.capture || {})) {
        popups[name] = await capture(context, id, shot);
        popups[name].cssWidth = Math.round(popups[name].readUInt32BE(16) / 2 * 1.25);
      }
      await render(frames, promo.html(popups), promo.width, promo.height, promo.file);
    }
  } finally {
    await frames.close();
    await context.close();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
