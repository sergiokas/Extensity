# AGENTS.md

Guidance for coding agents (and humans) working on Extensity.

Extensity is a Chrome extension (Manifest V3) to quickly enable/disable other extensions, switch between
*profiles* (named sets of enabled extensions) and launch apps. Chrome Web Store id: `jjmflmamggggndanpgfnpelongoepncg`.

There is no bundler, transpiler or framework build: **`src/` is the unpacked extension**. Pages load their
scripts and styles straight from `src/js/` and `src/styles/`. Node is only used for tooling at the repo root
(tests, minification). Paths in HTML, CSS and `manifest.json` are relative to `src/`.

## Commands

Requires Node 20.11+.

| Task | Command |
| --- | --- |
| First-time setup | `npm run setup` (`npm ci` + `playwright install chromium`) |
| Static checks (fast, no browser) | `npm run check` |
| E2E tests, headless | `npm test` |
| E2E tests, headed | `npm run test:headed` (prefix `SLOWMO=300` to watch actions) |
| Playwright UI / debugger | `npm run test:ui` / `npm run test:debug` |
| One file or test | `npm test -- popup -g "master switch"` (extra args go to Playwright) |
| Release build | `npm run build` (runs `make`, outputs `dist/` and `dist/dist.zip`) |
| E2E against the minified build | `npm run test:dist` |
| Last HTML report | `npm run test:report` |

Run Playwright through these npm scripts: they pass `-c tests` so `tests/playwright.config.ts` is used. A bare
`npx playwright test` from the root still finds the specs, but runs them with Playwright's defaults and writes
its output to the repo root.

**Before calling work done:** `npm run check && npm test`. Also run `npm run test:dist` if you touched the
`Makefile`, added files, or changed anything minification could break.

CI (`.github/workflows/test.yml`) runs `check`, `test` and `test:dist` on Ubuntu for every pull request and every
push to `master`. The HTML report is uploaded as the `playwright-report` artifact; on failure, traces and
screenshots are uploaded as `test-results`.

To try changes by hand: `chrome://extensions` → Developer mode → *Load unpacked* → select the `src/` folder.

## Layout

| Path | What it is |
| --- | --- |
| `src/` | **The extension.** Everything Chrome loads lives here, and only this ships. |
| `src/manifest.json` | MV3 manifest. Permissions: `management`, `storage` only. **Only place the version lives.** |
| `src/index.html` + `src/js/index.js` | Toolbar popup (`ExtensityViewModel`, master switch, search, profiles, favorites). |
| `src/options.html` + `src/js/options.js` | Options page. |
| `src/profiles.html` + `src/js/profiles.js` | Profile editor. |
| `src/js/engine.js` | Shared Knockout models and extenders used by every page (`OptionsCollection`, `ProfileCollectionModel`, `ExtensionCollectionModel`, `persistable`, ...). |
| `src/js/migration.js` | Background service worker; only migrates pre-1.4.0 `localStorage` settings. |
| `src/js/libs/` | Vendored Knockout 3.5.1, knockout-secure-binding, Underscore, underscore.string. **Do not edit**; replace whole files to upgrade. |
| `src/styles/` | Plain CSS. `index.css` = popup, `options.css` = options + profiles. Dark mode lives in `prefers-color-scheme` blocks. |
| `src/images/`, `src/fonts/` | Icons, Font Awesome 4 webfont. |
| `graphics/` | Store artwork (not shipped). |
| `Makefile` | Release build: copies `src/` (`SRC`, `FILES`, `DIRS`) into `dist/`, minifies, zips. |
| `scripts/check.mjs` | Static checks (see below). |
| `tests/playwright.config.ts` | Playwright config. |
| `tests/e2e/` | Playwright specs; `fixtures.ts` holds the browser setup and helpers. |
| `tests/fixtures/extensions/` | Dummy extensions (Fixture Alpha/Bravo/Charlie) for Extensity to manage in tests. |
| `tests/output/` | Generated, gitignored: `report/` (HTML report), `results/` (traces and screenshots of failures). |

## Browser compatibility

- A large share of users are in education and use Chromebooks. These are often managed devices that run Chrome
  versions well behind the current release.
- The code can be modernized, but only a little. Before using a newer JS feature, CSS feature, web API or
  `chrome.*` API (or a newer signature of one), check which Chrome version introduced it (MDN, Chrome extension
  API reference). Prefer things that have been in stable Chrome for years.
- Keep using callbacks for `chrome.*` calls, as the existing code does. Promise support arrived API by API in
  different Chrome versions.
- Don't add or raise `minimum_chrome_version`, and don't raise the effective minimum Chrome version, without asking.
- The e2e suite only runs on Playwright's current Chromium, so it can't catch compatibility regressions. Review
  for them by hand.

## Code conventions

- **ES5 browser scripts, no modules.** `var`, constructor functions, `var self = this`. Files share globals, so
  `<script>` order matters: libs → `engine.js` → page script. Match the existing style; modest modernization is
  fine within the compatibility limits above. Don't introduce a build step, framework, ES modules or TypeScript
  into the extension itself unless asked.
- Use Underscore (`_`) for collections. `_.str` (underscore.string) is loaded in the popup and profiles page,
  **not** in `options.html`.
- Bindings use **knockout-secure-binding**: write `data-sbind="..."`, never `data-bind`. Its expression language
  is a restricted subset (property access, calls, `!`, `&&`, `||`, comparisons); keep logic in view models.
- **MV3 CSP:** no inline `<script>` code, no `on*=` attributes, no `eval`/`new Function`. Knockout templates use
  `<script type="text/html">`.
- Each page's view model is the global `vm` (useful in DevTools; tests use it to wait for loading).
- 2-space indentation in JS; HTML mixes tabs and spaces, so follow the surrounding lines.
- Extension files go in the existing folders under `src/`. `npm run check` fails if something referenced isn't
  shipped by the `Makefile` (`FILES`/`DIRS`), or a new `src/js/*.js` / `src/styles/*.css` file isn't in its
  `JS`/`CSS` minify list.

## Storage model (`chrome.storage`)

Changing or renaming keys affects every user's synced data and needs a migration.

| Area / key | Meaning |
| --- | --- |
| sync `showHeader`, `groupApps`, `appsFirst`, `enabledFirst`, `searchBox`, `showOptions`, `keepAlwaysOn`, `showReserved` | Options; written only by *Save* on the options page. Defaults in `OptionsCollection`. |
| sync `profiles` | `{ [profileName]: extensionId[] }`, written by *Save* on the profiles page. Reserved names: `__always_on` (Always On) and `__favorites` (Favorites); any `__` prefix is reserved. |
| sync `localProfiles` | `true` when `profiles` exceeded the sync quota (8 KB per item) and lives in **local** `profiles` instead. |
| sync `toggled` | Ids switched off by the master switch, restored on the next flip. |
| sync `activeProfile` | Name of the last activated profile (check mark in the popup). |
| sync `dismissals`, `migration` | Legacy. |

`toggled`, `activeProfile` and `localProfiles` use the `persistable` extender, which writes on every change.

### User data loss is real

Users have lost all their saved profiles ([#63](https://github.com/sergiokas/Extensity/issues/63); duplicates
such as #68). Reports came from Chrome, Edge and Brave, and clustered around browser and extension updates.

- **Likely cause:** a Chromium bug at the time that flagged extensions as corrupted and reinstalled them
  (crbug.com/995436 was the main suspect). A reinstall wipes the extension's `chrome.storage.local`. This was
  never proven.
- **Who is most exposed:** users whose profiles outgrew the sync quota. Their profiles live only in
  `chrome.storage.local`, which isn't synced or backed up anywhere.
- **No way to recover:** there is still no export/import (#77).

Treat stored data as irreplaceable:

- Write only the keys you mean to change. Never clear storage or replace it wholesale.
- Never write back a value that came from a missing, failed or not-yet-completed read. *Save* on the profiles
  page replaces the whole `profiles` value with what the page holds in memory, and sync copies it to every
  machine. A save after a failed load erases whatever survived.
- Make migrations additive: keep the old keys until the new data is confirmed written.
- Changes to storage reads and writes, and releases that include them, need extra care and tests.

## Testing

- Playwright + Chromium only. Each test gets a **fresh temporary browser profile** with Extensity (`src/`, or
  `EXTENSITY_PATH`) and the three fixture extensions loaded unpacked, so tests never share state.
- It must be Playwright's bundled Chromium with `channel: 'chromium'`: branded Google Chrome ignores
  `--load-extension`, and the default headless shell can't run extensions.
- Playwright can't click the toolbar button, so the popup is tested by opening `chrome-extension://<id>/index.html` in a tab.
- Use the `extensity` fixture (`tests/e2e/fixtures.ts`):
  - `openPopup()` / `openOptions()` / `openProfiles()` open a page and wait until it is ready: the extension
    list is loaded and the initial `chrome.storage` reads have been answered
  - `seed({ sync, local })` presets storage **before** opening a page
  - `storage(area)` reads storage
  - `ids()` maps fixture keys to extension ids
  - `isEnabled(key)`, `enabledState()` and `setEnabled(key, bool)` read and change real enabled state through
    `chrome.management` in Extensity's service worker
- Assert on real extension state with `expect.poll(() => extensity.enabledState())`, not only on CSS classes.
- Pages load their data asynchronously, and clicking before it has loaded makes tests flaky (see Known issues).
  After `page.reload()` or other manual navigation, call `waitForPageReady(page)` before interacting.
- Known bugs are encoded as `test.fail()` with a comment. When you fix the bug, remove `test.fail()`. Playwright
  reports "expected to fail, but passed" until you do.
- On failure, traces and screenshots are in `tests/output/results/`; open one with
  `npx playwright show-trace <trace.zip>`.
- Not covered by e2e: Chrome Apps (deprecated, can't be loaded as fixtures), the `chrome://extensions` shortcut,
  real popup sizing, cross-machine sync, and the pre-1.4.0 migration (needs an update event).

## Build and release

- `make` copies the `FILES`/`DIRS` listed in the `Makefile` from `src/` into `dist/`, minifies JS with uglify-js
  and CSS with sass (both local dev dependencies), and zips `dist/dist.zip`. `dist/` is gitignored.
- To release, bump `version` in `src/manifest.json` and add an entry to the top of *What's new* in `README.md`.
  Uploading to the Chrome Web Store is manual and done by the maintainer: never publish.

## Guardrails

- Don't add manifest permissions or host permissions without asking. Chrome disables the extension for
  existing users until they approve the new permissions.
- Don't edit `src/js/libs/`, and don't commit `dist/`, `node_modules/` or test output.
- Keep the popup fast; it is rebuilt every time the toolbar button is clicked.

## Known issues

- Clearing the active profile isn't persisted: `unsetProfile()` writes `activeProfile: undefined`, which
  `chrome.storage` ignores (covered by a `test.fail()` in `popup.spec.ts`).
- The `persistable` extender only starts saving once its initial storage read returns. A change made before
  then (e.g. flipping the master switch the instant the popup opens) is applied but never saved. A person
  can't click that fast, but automation can.
- `DismissalsCollection` stores the whole `storage.get` result object instead of the array, so dismissals never
  persist. Only an unused computed in `index.js` reads it.
- `src/js/migration.js` compares versions as strings (`"1.13.0" < "1.4.0"` is true) and reads `localStorage`,
  which doesn't exist in MV3 service workers. On update from 1.10+ without a `migration` flag it throws inside
  the worker. No data is written, so it is harmless but noisy.
