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
| Store screenshots and promo tiles | `npm run screenshots` (writes `graphics/screenshots/` and `graphics/promo/`) |
| Icon font, after adding or removing an icon | `npm run icons` (writes `src/fonts/icons.woff2` and `src/styles/icons.min.css`) |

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
| `src/manifest.json` | MV3 manifest. Permissions: `management`, `storage` only. Sets the content security policy (see *Code conventions*). **Only place the version lives.** |
| `src/index.html` + `src/js/index.js` | Toolbar popup (`ExtensityViewModel`, master switch, search, profiles, favorites). |
| `src/options.html` + `src/js/options.js` | Options page. |
| `src/profiles.html` + `src/js/profiles.js` | Profile editor. |
| `src/backup.html` + `src/js/backup.js` | Backup page: downloads the options and profiles as a file, and restores them from one. `BackupFile` in the script is the file format (see *Backup file*). |
| `src/js/engine.js` | Shared Knockout models and extenders used by every page (`OptionsCollection`, `ProfileCollectionModel`, `ExtensionCollectionModel`, `persistable`, ...). |
| `src/js/libs/` | Vendored Knockout 3.5.3, knockout-secure-binding 0.5.5, Underscore 1.13.8. **Do not edit**; replace whole files to upgrade. |
| `src/styles/` | Plain CSS. `index.css` = popup, `options.css` = options, profiles and backup pages. `icons.min.css` is generated (`npm run icons`): don't edit it. There is no reset stylesheet: only Chrome runs these pages, so each stylesheet sets what it needs (`body` margin, heading sizes, `font: inherit` on inputs). |
| `src/images/`, `src/fonts/` | Icons, and `icons.woff2`: the Font Awesome 4.7 glyphs the pages use (generated). |
| `graphics/` | Store artwork (not shipped): icon, `screenshots/`, promo tiles in `promo/`, and the listing text in `store-listing.md`. |
| `CHANGELOG.md` | Release history (see *Build and release*). |
| `Makefile` | Release build: copies `src/` (`SRC`, `FILES`, `DIRS`) into `dist/`, minifies, zips. |
| `scripts/check.mjs` | Static checks (see below). |
| `scripts/icons.mjs` | Builds the icon font and its stylesheet from the `fa-*` classes used in `src/` (`npm run icons`). |
| `scripts/screenshots.mjs` | Chrome Web Store screenshots and promo tiles (`npm run screenshots`). Shows the real pages with made-up extensions. |
| `tests/playwright.config.ts` | Playwright config. |
| `tests/e2e/` | Playwright specs; `fixtures.ts` holds the browser setup and helpers. |
| `tests/fixtures/extensions/` | Dummy extensions (Fixture Alpha/Bravo/Charlie) for Extensity to manage in tests, plus a theme it must ignore. Chromium writes a `Cached Theme.pak` into the theme's folder when it loads it; that file is gitignored. |
| `tests/output/` | Generated, gitignored: `report/` (HTML report), `results/` (traces and screenshots of failures). |

## Browser compatibility

- A large share of users are in education and use Chromebooks. These are often managed devices that run Chrome
  versions well behind the current release.
- The code can be modernized, but only a little. Before using a newer JS feature, CSS feature, web API or
  `chrome.*` API (or a newer signature of one), check which Chrome version introduced it (MDN, Chrome extension
  API reference). Prefer things that have been in stable Chrome for years.
- For reference: Manifest V3 itself needs Chrome 88, so nothing runs below that. Treat 88 as the oldest browser to
  keep working, not as permission to use everything up to 88; the ES5 style below is a convention on top of it.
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
- Use Underscore (`_`) for collections. `prune()` in `engine.js` shortens names for display.
- Bindings use **knockout-secure-binding** (KSB): write `data-sbind="..."`, never `data-bind`. See *Bindings*
  below; keep logic in view models.
- **Content security policy:** no inline `<script>` code, no `on*=` attributes, no `eval`/`new Function` (MV3
  forbids them). Knockout templates use `<script type="text/html">`. `manifest.json` adds a stricter policy on
  top: styles and fonts only from the extension's own files, and no requests to any server (`connect-src
  'none'`), frames, workers or media. So no `style="..."` attributes and no `<style>` in the pages
  (`npm run check` fails on them): put the rule in the stylesheet. Setting styles from JS (`el.style`, Knockout's
  `visible`, `css` and `style` bindings) is fine. Images are deliberately not restricted: extension icons come
  from `chrome://extension-icon/`, and whether an `img-src` rule matches that on old Chrome versions couldn't
  be tested. Don't loosen the policy without asking.
- Each page's view model is the global `vm` (useful in DevTools; tests use it to wait for loading).
- Scripts run in sloppy mode: `vm` is assigned without `var` (and must stay a global). Don't add `"use strict"`
  to a page script without declaring it first.
- Naming is camelCase for properties, methods and locals (`shortName`, `currentProfile`, `findOrCreate`); storage
  keys and reserved profile names (`__always_on`) are data and keep their spelling.
- 2-space indentation in JS; tabs in HTML and CSS.
- Extension files go in the existing folders under `src/`. `npm run check` fails if something referenced isn't
  shipped by the `Makefile` (`FILES`/`DIRS`), or a new `src/js/*.js` / `src/styles/*.css` file isn't in its
  `JS`/`CSS` minify list.

### Page structure

Every page script follows the same shape: inside a `DOMContentLoaded` listener it defines its view model
constructor(s), builds `vm`, sets `ko.bindingProvider.instance = new ko.secureBindingsProvider({})` and calls
`ko.applyBindings(vm, root)`. The popup builds `vm` inside `_.defer` and unhides `#workaround-307912` on a
timeout to work around an old Chrome popup sizing bug; keep both.

Models in `engine.js` start their `chrome.management` / `chrome.storage` reads in the constructor and fill
observables from the callbacks. Code that runs right after construction sees no data yet. The options and
profiles pages render empty first and update when the data arrives. The popup waits: it applies its bindings
once `vm.loaded` is true (extensions, options, profiles and platform are in), or after a second if an answer
never comes, and `#content` stays hidden until then (`body.loading`). That way the popup is drawn once instead
of changing size as each answer arrives. When it had to show itself without an answer, what depends on that
answer holds back: the "No Extensions or Apps found." text waits for the extension list, and the master switch
ignores clicks until the extension list and its own stored list (`toggled`) are in.

Initial reads of `chrome.storage.sync` go through `syncRead(keys, callback)` in `engine.js`. Reads made in the
same turn are sent as one request, and the callbacks run together when it is answered, each with the whole
result and with `chrome.runtime.lastError` set if it failed. Use it for any new startup read, so the popup keeps
to a single round trip. Fill an `observableArray` with one assignment, not a `push` per item: each push
re-renders the list.

### Knockout patterns

- State is `ko.observable` / `ko.observableArray`; derived values are `ko.computed` or `ko.pureComputed`.
- Reuse the extenders in `engine.js` before writing new helpers: `countable` (`.count`, `.any`, `.many`, `.none`),
  `pluckable` (`.pluck()` returns the ids), `toggleable` (`.enable(fn)`, `.disable(fn)`, `.toggle(fn)` over items
  that pass `fn`), `persistable` (see *Storage model*).
- `ExtensionModel.status` is the write path: setting it calls `chrome.management.setEnabled` right away, with no
  confirmation. If Chrome refuses, `status` is set back to what `chrome.management.get` reports. Pages read
  extension state once when they load and don't listen for changes made elsewhere; the popup is rebuilt on
  every open, so that is enough there.
- Extensity leaves itself (matched by id, `chrome.runtime.id`) and themes out of the list. Don't match by
  name: another extension can call itself "Extensity" and would be hidden.
- Chrome Apps only run on ChromeOS (`chrome.runtime.getPlatformInfo` reports `os: 'cros'`); elsewhere
  `chrome.management.launchApp` rejects them as deprecated. Off ChromeOS the popup lists only hosted apps and
  opens their `appLaunchUrl` in a tab. The popup only asks for the platform when there are apps to show.

### Popup performance: what was tried and dropped

A performance pass in December 2026 (#132) removed the costs that could be measured: six storage reads at
startup, a render per answer, a render per list item and a 108 KB icon font. With 150 extensions, opening the
popup went from about 145 ms to about 87 ms (in a headless tab, so only good for comparing). Three further
ideas were dropped. Don't redo them without a measurement that shows a gain:

- **Making every `ko.computed` a `ko.pureComputed`**, and preparing the search query once per list instead of
  once per item. Tried and measured: a search keystroke took 1.6 to 2.0 ms before and after, and opening the
  popup stayed within run-to-run noise. Updating the list in the page is what a keystroke costs, not the
  computeds. The change was safe (all tests passed) but did nothing, so it was reverted.
- **Plain values instead of observables for `ExtensionModel` fields that never change** (`id`, `name`,
  `isApp`, `optionsUrl`, `installType`). Not tried. It changes every `id()` / `name()` / `isApp()` call and
  several bindings on all three pages, to save creating a few hundred observables, which the result above
  suggests is well under a millisecond.
- **Rate-limiting `enabled` / `disabled` and their plucks** so that activating a profile doesn't recompute them
  for each extension it switches. Not tried or measured. It is the same kind of cost as the first idea, paid
  once per profile click, and `rateLimit` would make those values update asynchronously, which the master
  switch and `setProfile` read right after changing them.

To measure the popup, open `index.html` in a tab with an init script that makes `chrome.management.getAll`
return many fake extensions (as the `popup: loading` tests do), and time from navigation to the full list.

### Bindings (knockout-secure-binding 0.5.5)

KSB parses binding values with its own small parser instead of `eval`. What it does differently from regular
Knockout catches people out:

- **`&&` and `||` don't short-circuit.** Both sides are always evaluated, so `current() && current().items`
  throws when `current()` is empty. Guard with a parent `if:` binding instead (the profiles page wraps its
  checkbox list in `if: editable`), or add a computed to the view model.
- **Calls take no arguments.** `foo()` works, `foo(1)` or `foo(x)` fails to parse. Add a computed or a method that
  reads what it needs from the view model.
- `==` and `!=` compare strictly, like `===` and `!==`.
- No ternary `?:`, no function literals, no assignments. Operators are `!`, `+ - * / %`, comparisons, `&`, `^`,
  `|`, `&&`, `||`; literals are strings, numbers, `true`, `false`, `null`, `undefined`, `{...}` and `[...]`.
- Observables used as operands are unwrapped automatically (`visible: !search.q` works), and a bare observable
  as a binding value works as in regular Knockout. Most existing bindings still write `x()` inside expressions;
  either is fine, so follow the surrounding code.
- Click handlers are bound by reference (`click: $parent.setProfile`) and receive the item, as in Knockout.

### HTML and CSS

- Icons are Font Awesome **4.7** classes (`fa fa-toggle-on`, `fa-user-circle-o`). Names from Font Awesome 5+ don't
  exist in that version. Only the icons in use are shipped: `npm run icons` finds the `fa-*` names in `src/` and
  cuts the font (from the `font-awesome` dev dependency) down to them. Run it after adding or removing an icon;
  an icon that isn't in the font renders as nothing, and `npm run check` fails until the font matches. Only
  `.fa` and the icon classes exist: no `fa-fw`, `fa-spin` or `fa-2x`. The X logo in the popup isn't in Font
  Awesome 4, so it is an inline `<svg>`.
- Dark mode is two `@media (prefers-color-scheme: ...)` blocks at the top of each stylesheet, one for `dark` and
  one for `light`. They only define CSS custom properties (`--bg`, `--text`, ...) on `:root`; the rules below use
  them with `var()`. When you add or change a color, update both blocks. Keep text at a contrast ratio of at
  least 4.5:1 against its background in both schemes, and icons, borders, focus rings and switch tracks at 3:1
  (check them on hover backgrounds too). `:root` also sets `color-scheme: light dark`, so scrollbars and native
  checkboxes follow the scheme.
- On the options and profiles pages one blue can't serve both roles in dark mode: `--fill` (and
  `--fill-hover`) is the dark blue under white text (buttons, the selected menu item), `--accent` is the light
  blue for lines on dark surfaces (focus rings, input focus, checkboxes), and `--switch-on` sits between them so
  the white knob and the card both contrast with it. In light mode all three are the same blue.
- Each stylesheet ends with a `@media (forced-colors: active)` block (Windows high contrast). Chrome replaces
  backgrounds and borders there with system colors, so anything shown only by a background color (the
  switches, the selected menu item, disabled rows) is drawn with system colors (`Canvas`, `CanvasText`,
  `Highlight`, `GrayText`) in that block. Headless Chromium only matches the media query, it doesn't repaint
  the page, so check such changes by reading the CSS.
- **Keyboard and screen readers.** Everything that reacts to a click must also be a tab stop with a visible
  focus ring, and work with Enter or Space. In the popup, rows are `<li tabindex="0">` with a `keydown` handler
  next to `click` (`activateKey`, `setProfileKey`), a `role` and a state (`aria-checked`, `aria-pressed`);
  arrow keys move between the search box and the rows (`index.js`). A key handler acts once on a key that is
  held down (`e.repeat`), and one on a text box leaves alone the keys pressed while an input method is composing
  (`e.isComposing`): Enter and the arrows pick a suggestion there. Use real links or buttons where you can.
  Icons next to text get `aria-hidden="true"`; an icon that is the whole control needs `aria-label` on the
  control (`title` alone is not read as its name). Never remove an outline without a `:focus-visible` style in
  its place. Pages declare `lang="en"`.
- **Touch.** Many Chromebooks have touch screens: keep anything clickable at least 24 px tall and wide (popup
  rows are exactly that), and give an icon inside a clickable row room around it, like the options gear.
- The popup's header and search box are in `#top`, which is sticky; `scroll-padding-top` on `html` keeps
  focused rows from hiding under it. On the profiles page the sidebar is sticky so *Save* stays in view.
- Layout is flexbox. Selectors are scoped by section id (`#content ul li`); follow that rather than adding global
  classes.
- The checkboxes on the options page are drawn as switches with `appearance: none`; they are still plain
  `<input type="checkbox">` elements.
- Chrome sizes the popup from its content (the CSS only sets minimum widths), and e2e tests don't check sizing.
  After layout changes, load `src/` unpacked and look at the real popup: long names (pruned to 40 characters),
  the empty state, and the header and search box switched on and off.

## Storage model (`chrome.storage`)

Changing or renaming keys affects every user's synced data and needs a migration.

| Area / key | Meaning |
| --- | --- |
| sync `showHeader`, `groupApps`, `appsFirst`, `enabledFirst`, `searchBox`, `showOptions`, `keepAlwaysOn`, `showReserved` | Options; written only by *Save* on the options page, all of them at once. Defaults in `OptionsCollection`. |
| sync `profiles` | `{ [profileName]: extensionId[] }`, written by *Save* on the profiles page. Reserved names: `__always_on` (Always On) and `__favorites` (Favorites); any `__` prefix is reserved, and the profiles page refuses a typed name that starts with it. Names are object keys chosen by the user (`constructor`, even a stored `__proto__`): look them up with `_.has`, and set them with `Object.defineProperty`. |
| sync `profileOrder` | Names of the user's profiles in the order chosen on the profiles page, written by *Save* together with `profiles`. `[]` or missing means alphabetical. See *Profile order*. |
| sync `localProfiles` | `true` when `profiles` exceeded the sync quota (8 KB per item) and lives in **local** `profiles` (with its own `profileOrder`) instead. |
| sync `toggled` | Ids switched off by the master switch, restored on the next flip. |
| sync `activeProfile` | Name of the last activated profile (check mark in the popup). |
| sync `dismissals`, `migration` | Legacy, no longer read or written. May still exist in users' synced data. |

`toggled` and `activeProfile` use the `persistable` extender, which writes on every change. Setting the value
to `undefined` removes the key, since `chrome.storage` ignores a write of `undefined`. It only loads stored
values that are truthy (`if(v[key])`), so a stored `false`, `0` or `""` is ignored and the observable keeps its
initial value. Keep that in mind before using it for a new key. `.loaded` on the observable turns true when its
read is answered. If the read fails, `.loadError` holds Chrome's message, the value stays in memory only and is
never saved. If a write fails, `.saveError` holds Chrome's message until a later write works. In both cases
the popup warns that the master switch's list of what it switched off isn't stored (`#unsaved`).

How `ProfileCollectionModel` loads profiles. `state` records the outcome:

- `localProfiles` decides which copy is used. It is read from sync together with the sync copy of `profiles`;
  the local copy is read only when it is set. The other copy is never cleaned up. `profileOrder` is read
  from the same area as the `profiles` that end up shown.
- `loaded`: the read worked. No stored `profiles` means none are saved, and the list is empty.
- `fallback`: `localProfiles` points to local storage but there is no local copy (another computer, or local
  storage wiped by a reinstall). The older sync copy is shown instead, with a warning on the profiles page.
- `failed`: a read failed (`chrome.runtime.lastError`), or `profiles` isn't an object of arrays (`loadError`
  says which). The list stays empty. The profiles page explains it and offers *Try again* (`reload()`), and
  warns that saving replaces what couldn't be loaded. No dead ends: never leave the user unable to save.
- `loading` until one of those. Pages wait for it before they count as ready.

Both the options and the profiles page compare what they hold with what was last loaded or saved (`dirty` on
the view model). While they differ, the note above *Save* is replaced by "You have unsaved changes", and a
`beforeunload` handler makes Chrome ask before the page is left. A new option is covered automatically
(`OptionsCollection.values()`); anything new that *Save* stores on the profiles page must be added to `stored()`
in `profiles.js`.

Renaming a profile changes `ProfileModel.name`; `storedName` keeps the name it was loaded or last saved under.
After a successful save, `ProfileCollectionModel` reads sync `activeProfile` and, if it names a profile that
was renamed, writes the new name, so the popup's check mark follows the rename. That is the only write of
`activeProfile` outside the popup.

`OptionsCollection` follows the same rules with less state: `loaded` turns true when its read is answered, and
`loadError` holds Chrome's message if it failed (the observables then hold the defaults). `save(callback,
overwrite)` writes nothing while loading, needs `overwrite` after a failed load, and reports errors like the
profiles one. `reload()` reads again. The options page explains a failed load or save in `#messages`, offers
*Try again*, and asks before saving the defaults over options it couldn't load.

The profiles page shows every load and save problem, and the quota note, in `#messages`
(hidden by its stylesheet until the view model's `anyMessage` adds the `shown` class): full-width `.alert`
boxes between the header and the content. Each is one column: icon and bold title, a detail sentence, then any
action button on its own line. `.alert.error` (red, `fa-times-circle`) is for failures; `.alert.warning`
(yellow, `fa-warning`) for things that work with a catch, like profiles saved but not synced. Add new ones
there in the same shape, not inside the sidebar.

How `ProfileCollectionModel.save(callback, overwrite)` behaves:

- Never while `loading` (the *Save* button is disabled then too). After `failed`, only with `overwrite`, which
  the profiles page passes once the user confirms. Keep these guards: they are what stops a failed or
  unfinished load from silently erasing profiles.
- It tries `chrome.storage.sync` first, writing `profiles`, `profileOrder` and `localProfiles: false` in one
  call so they can't disagree. If that fails (the quota), it writes `profiles` and `profileOrder` to local
  storage and then sets `localProfiles: true`, unless sync is already known to hold `true`. The sync copy keeps
  its **older** value, since the failed write changed nothing. If the local write fails too, nothing changes.
- `localProfiles` is written only here, and only after the copy it points to. If that pointer write fails, the
  save is reported as failed: the local copy was written, but it isn't the one that gets loaded.
- The callback gets `null` on success, otherwise `{reason}`: `"loading"`, `"notLoaded"` (failed load, no
  `overwrite`) or `"write"` (with Chrome's `message`). What gets loaded next time is unchanged in all of those.
- A sync write that succeeds leaves any older local copy where it is.

### Backup file

The Backup page downloads the stored options and profiles as a file and restores them from one (#77). It is
the only way back after data is lost, so treat the format like the storage keys: a file made today has to
restore in every later version.

```json
{
  "type": "extensity-backup",
  "format": 1,
  "created": "2026-12-31T15:04:05.000Z",
  "extensityVersion": "1.18.0",
  "options": { "showHeader": true, "searchBox": true },
  "profiles": { "Work": ["<extension id>"], "__always_on": [] },
  "profileOrder": ["Work"]
}
```

- `options`, `profiles` and `profileOrder` are what storage holds under those names: the options as one
  object with every option in it (defaults included), the profiles from the area `localProfiles` points to.
  `created` and `extensityVersion` only describe the file, and nothing depends on them. `toggled` and
  `activeProfile` are left out: they are what the popup remembers about this browser, not settings.
- `BackupFile` in `backup.js` writes and reads the file. Only the backup page loads it, so it costs the popup
  nothing; keep it out of `engine.js`.

Files travel both ways: an old one into a newer version, and a new one into a browser that hasn't updated
yet. The rules that keep both working:

- **A reader skips what it doesn't know:** top-level keys it has no use for, and options that
  `OptionsCollection.accepts` refuses (no such option, or a value of another kind). The page says how many
  options it skipped.
- **A reader doesn't need what an older file lacks.** An option that isn't in the file keeps its stored value.
- So **a new option changes nothing here:** `values()` writes it and `assign()` reads it. Something new to
  back up (a storage key that is a setting) becomes a new top-level key, always written and optional when
  read. Neither changes `format`.
- **`format` goes up only when an older reader would misread the file:** `options`, `profiles` or
  `profileOrder` change shape or meaning, which is also when storage needs a migration. Add a function at the
  end of `upgrades` in `BackupFile` that turns the previous format into the new one. `FORMAT` is the number
  of upgrades plus one, and reading runs every upgrade from the file's format onwards, so older files keep
  restoring. Never remove or change an upgrade that has shipped, and add a test that restores a file in
  each older format.
- A file in a higher `format` than this version knows is refused ("made by a newer version of Extensity").
  Nothing in it is guessed at.
- `type` and `format` (a whole number from 1) are what make a file a backup. Don't rename them.

How the page reads and writes:

- Both buttons read storage again first (`refresh`), since the page may have been open while another tab
  saved. A backup is never made from a failed or unfinished read: it would hold the default options and no
  profiles, and pass for a backup. The button is off and `#load-error` says why.
- A chosen file is read (not at all past 16 MB), checked, and shown in `#preview`. Nothing is stored until
  *Restore*. Anything in a file is possible: check it by its own keys (`_.keys`, `_.values`), since
  Underscore goes through an object with a numeric `length` as if it were a list.
- *Restore* replaces. The profiles go first, through `ProfileCollectionModel.replace` and `save`, so the
  quota fallback and the `localProfiles` pointer work as they do for *Save*; every stored profile that isn't
  in the file is gone, which is what the preview says. The options follow, through `OptionsCollection.assign`
  and `save`. After a failed load it asks first and passes `overwrite`, like *Save* on the other pages.
- When the profiles can't be saved, nothing has changed. When only the options can't, the page says that
  only the profiles were restored. The preview stays in both cases, to try again.
- The messages at the top are written from `found`, a copy of what the last finished read found, so that
  they don't blink while `refresh` reads again.
- The download is a link to a Blob with a `download` attribute, and the file comes in through an
  `<input type="file">`. Neither needs a permission: don't replace them with `chrome.downloads`, which does.

### Profile order

Profiles are listed alphabetically (ignoring case) until the user moves one on the profiles page, by dragging
a row or with the arrows on the selected profile. Always On and Favorites are not part of the order: they
stay first (in the popup, when `showReserved` lists them) and have fixed rows on the profiles page.

- Alphabetical order has to be one order for a given set of names, because `order()` decides whether there is
  anything to store by comparing the list with it. Names that are equal once case is ignored (`Work`, `work`)
  therefore go by their exact spelling. `alphabetical` in `engine.js` does both; use it for any new sorting of
  profiles.

- `profileOrder` holds the names of every profile the user made, in the order shown, but only while that
  order isn't alphabetical; otherwise it is `[]`. So there is no separate "custom" flag: `order()` and
  `customOrder()` on `ProfileCollectionModel` are computed from the list, and moving a profile back to its
  alphabetical place leaves nothing to save.
- On load, `arrange` sorts reserved profiles first, then the names found in `profileOrder` in that order,
  then the rest alphabetically. Profiles with no place in it are normal: those saved before ordering existed
  have none, and an older version on another computer can add or rename profiles without touching the key.
  Names in it that match no profile are ignored, and so is a value that isn't an array: the order is only
  how profiles are listed, never a reason to fail a load.
- A new profile, or a renamed one, goes where its name belongs while the list is alphabetical, so that adding
  or renaming never turns into a custom order by accident. Once the order is custom, a new profile goes last
  and a renamed one stays put. Use `add` and `rename` on the collection, which take care of this.
- *Sort alphabetically* (`sortByName`), shown only while the order is custom, undoes it. Like every other edit
  on the page, nothing is stored until *Save*.
- Dragging is native HTML drag and drop (`draggable` rows; `dragStart`, `dragOver`, `dragEnd` in
  `profiles.js`). The list is reordered while the pointer is over another row; a drop anywhere on the sidebar
  keeps it, and a drag that ends elsewhere or with Escape puts the profile back. The arrows are what keyboard
  and touch users have, so keep both. An arrow that can't move further gets `aria-disabled` instead of being
  hidden, so it doesn't lose the keyboard focus.

### User data loss is real

Users have lost all their saved profiles ([#63](https://github.com/sergiokas/Extensity/issues/63); duplicates
such as #68). Reports came from Chrome, Edge and Brave, and clustered around browser and extension updates. There
were two causes:

- **Extensity's own migration (most of #63; gone now).** Up to 1.11.0, a background script moved settings from
  before 1.4.0 into `chrome.storage` on update. It compared versions as strings
  (`details.previousVersion < "1.4.0"`), so every update from 1.10.0 or later counted too (`"1.10.0" < "1.4.0"`).
  Unless the sync `migration` marker was set, which only users who really came from before 1.4.0 had, it wrote
  an empty `profiles` and default options to sync. Sync then emptied every machine. It also set the marker, so
  this happened once per Google account. 1.11.0 (September 2020) was the first update to trigger it, and #63
  was reported a week later. Profiles kept in local storage (`localProfiles`) survived. From 1.12.0 (Manifest V3)
  the script threw before writing, because service workers have no `localStorage`; #118 removed it. Lesson:
  never compare versions as strings, and never write data a migration didn't read.
- **Reinstalls wiping local storage (possible, and can still happen).** A Chromium bug at the time flagged
  extensions as corrupted and reinstalled them (crbug.com/995436 was the main suspect; in #63, Edge reported
  Extensity as corrupted). A reinstall wipes the extension's `chrome.storage.local`. This was never proven, but
  it fits losses away from Extensity updates, like #68 (November 2021, a year with no release).
- **Who is most exposed now:** users whose profiles outgrew the sync quota. Their profiles live only in
  `chrome.storage.local`, which isn't synced or backed up anywhere.
- **The only way to recover** is a backup file made beforehand on the Backup page (see *Backup file*).
  Nothing makes one automatically; the quota note on the profiles page points the users above to it.

Treat stored data as irreplaceable:

- Write only the keys you mean to change. Never clear storage or replace it wholesale.
- Never write back a value that came from a missing, failed or not-yet-completed read. *Save* on the profiles
  page replaces the whole `profiles` value with what the page holds in memory, and sync copies it to every
  machine. A save after a failed load erases whatever survived.
- Make migrations additive: keep the old keys until the new data is confirmed written.
- Changes to storage reads and writes, and releases that include them, need extra care and tests.

## Testing

- Playwright + Chromium only. Each test gets a **fresh temporary browser profile** with Extensity (`src/`, or
  `EXTENSITY_PATH`) and the fixture extensions loaded unpacked, so tests never share state.
- It must be Playwright's bundled Chromium with `channel: 'chromium'`: branded Google Chrome ignores
  `--load-extension`, and the default headless shell can't run extensions.
- Playwright can't click the toolbar button, so the popup is tested by opening `chrome-extension://<id>/index.html` in a tab.
- Extensity has no background service worker, so the fixture computes its id from the loaded folder's path (the
  way Chromium names unpacked extensions) and runs privileged `chrome.*` calls in a hidden `options.html` tab
  (`extensity.helper`). Opening that page only reads storage and the list of extensions.
- Use the `extensity` fixture (`tests/e2e/fixtures.ts`):
  - `openPopup()` / `openOptions()` / `openProfiles()` / `openBackup()` open a page and wait until it is
    ready: the extension list is loaded and the initial `chrome.storage` reads have been answered. Pass a list
    of `{ area, method, key }` to make those storage calls fail with `lastError` (or never answer, with
    `hang: true`; only the first few with `times`, or all but the first few with `skip`);
    `failStorageCalls(page, calls)` does the same for a page you open yourself.
    A page's startup reads of sync storage are one request (`syncRead`), so failing one key fails them all
  - `seed({ sync, local })` presets storage **before** opening a page
  - `storage(area)` reads storage
  - `ids()` maps fixture keys to extension ids; `installed()` lists everything `chrome.management` reports
  - `isEnabled(key)`, `enabledState()` and `setEnabled(key, bool)` read and change real enabled state through
    `chrome.management`
- Specs are split by page (`popup`, `options`, `profiles`, `backup`, plus `smoke`) and grouped with
  `test.describe('<page>: <area>')`. Test titles describe behavior in plain sentences. Locator helpers shared
  across files go in `fixtures.ts` (like `popup.*`); helpers for one page go at the top of its spec.
- Use fixture names from `FIXTURES` / `ALL_NAMES`, not string literals. Charlie is the only fixture with an
  options page. If a test needs a new kind of extension, add a fixture under `tests/fixtures/extensions/` and
  register it in `FIXTURES` and in the `context` fixture's directory list. The theme fixture (`THEME_NAME`) is
  loaded but kept out of `FIXTURES`, since Extensity doesn't list or manage themes.
- Assert on real extension state with `expect.poll(() => extensity.enabledState())`, not only on CSS classes.
- Pages load their data asynchronously, and clicking before it has loaded makes tests flaky (see Known issues).
  After `page.reload()` or other manual navigation, call `waitForPageReady(page)` before interacting.
- Drags work with `locator.dragTo()`. Playwright sends the drag events itself instead of starting a real drag,
  so the picture that follows the pointer and Escape are not covered: try those by hand after changing the
  drag code. It also refuses to click an `aria-disabled` element without `{ force: true }`.
- The backup tests take the download with `page.waitForEvent('download')` and put a file in the hidden
  `#file` input with `setInputFiles`, so Chrome's own dialogs (where to save, which file to open) are not
  covered. Extensity's version is in every backup: read it from the manifest, don't write it in a test.
- Known bugs are encoded as `test.fail()` with a comment. When you fix the bug, remove `test.fail()`. Playwright
  reports "expected to fail, but passed" until you do.
- On failure, traces and screenshots are in `tests/output/results/`; open one with
  `npx playwright show-trace <trace.zip>`.
- Chrome Apps are deprecated and can't be loaded as fixtures. The `popup: apps` tests fake them instead: an init
  script adds app entries to `chrome.management.getAll`, sets the platform, and records the launch calls.
- Not covered by e2e: launching a real Chrome App, the `chrome://extensions` shortcut,
  real popup sizing, cross-machine sync, and typing with a real input method (the keyboard tests send a
  `keydown` marked `isComposing` instead).

### Testing on ChromeOS

There is no automated ChromeOS testing. The only ChromeOS-specific code is the platform check and the real
`chrome.management.launchApp` call in the popup; the `popup: apps` tests cover the branching with a faked
platform. Chrome Apps reach end of life in October 2028, so a ChromeOS rig was judged not worth setting up
(December 2026).

If it is needed later, these are the options, most to least faithful. They were written down from memory and
have not been tried or checked against current docs:

- **A real Chromebook over remote debugging.** Put it in developer mode, start Chrome with a remote debugging
  port and attach Playwright over CDP (`connectOverCDP`). The only way to test real Chrome Apps; a manual rig,
  not something CI can run.
- **A ChromiumOS test image in a VM.** Google's test images run under QEMU with SSH and a debugging port open.
  Needs an x86 Linux host with KVM: GitHub's Linux runners have it, an Apple Silicon Mac can only emulate it
  slowly. Multi-gigabyte images and slow boots.
- **ChromeOS Flex in a VM.** Sometimes works in VMware or QEMU but is unsupported there, and is x86 only. It is
  a consumer build, so the debugging port needs developer-mode workarounds.
- **Chromium built for ChromeOS, run as a Linux app** (`target_os = "chromeos"`). Reports `os: 'cros'`, but
  needs a full Chromium build (hours, around 100 GB) unless prebuilt snapshots still exist.

Old Chrome versions on managed Chromebooks are the more likely source of breakage (see *Browser compatibility*).
Running the e2e suite against an old Chromium build would cover that without a VM; this has not been set up
either.

## Build and release

- `make` copies the `FILES`/`DIRS` listed in the `Makefile` from `src/` into `dist/`, minifies JS with uglify-js
  and CSS with sass (both local dev dependencies), and zips `dist/dist.zip`. `dist/` is gitignored.
- `CHANGELOG.md` follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). It lists only changes to the
  extension itself, the code in `src/` that users install. Add them to `## [Unreleased]` as you make them, under
  `Added`, `Changed`, `Deprecated`, `Removed`, `Fixed` or `Security`. Leave out everything else: the website,
  the store listing and its images, docs, the release process, tests, CI and tooling.

### Releasing

The maintainer decides when `master` is ready to release. From there:

1. **Pick the version.** `version` in `src/manifest.json` is `MAJOR.MINOR.PATCH` ([semver](https://semver.org/)):
   - **MINOR** (`1.14.0` → `1.15.0`) is the usual bump: any release with new features or changes.
   - **PATCH** (`1.14.0` → `1.14.1`) when the release only fixes bugs.
   - **MAJOR** (`1.14.0` → `2.0.0`) only for breaking changes, and only when the maintainer says so.

   The Chrome Web Store rejects an upload whose version isn't higher than the published one.
2. **Prepare the release on a branch** (or a worktree), in one commit:
   - Bump `version` in `src/manifest.json`. It is the only place the version lives.
   - In `CHANGELOG.md`, rename `## [Unreleased]` to `## [X.Y.Z] - YYYY-MM` (the current month) and add a new,
     empty `## [Unreleased]` above it. At the bottom, point `[Unreleased]` at `compare/vX.Y.Z...HEAD` and add
     `[X.Y.Z]: https://github.com/sergiokas/Extensity/compare/vPREVIOUS...vX.Y.Z`. Read the entries once more:
     they are what users see.
   - Rewrite the one-paragraph summary under *What's new* in `README.md` for the new release. The website links
     to that heading.
3. **Check:** `npm run check && npm test && npm run test:dist`.
4. **Open a pull request** to `master` titled `Release X.Y.Z`. Once CI passes, squash-merge it.
5. **Tag the release:** fetch `master`, check that its head is the squash-merged release commit, then tag it
   and push the tag: `git tag vX.Y.Z <commit>` and `git push origin vX.Y.Z`. Tags are lightweight, like the
   existing ones, and the changelog's compare links point at them.
6. **Build the zip from the tag:** check out `vX.Y.Z`, run `npm run build`, check that `dist/manifest.json` has
   the new version, and copy `dist/dist.zip` to `~/Downloads/extensity-X.Y.Z.zip` (outside the repo, since every
   build wipes `dist/`). Give the maintainer that path.
7. **The maintainer publishes** in the Chrome Web Store developer dashboard. Never upload to the store
   yourself. What to look at there:
   - **Package:** upload the zip. It must have a higher version than the published one.
   - **Store listing:** store policy requires the description, screenshots and promo images to be accurate and
     up to date, so replace them when the UI or features changed. The description is kept in
     `graphics/store-listing.md`; update it in the release PR. `npm run screenshots` regenerates the
     screenshots (`graphics/screenshots/`) and the small and marquee promo tiles (`graphics/promo/`); when the
     UI changed, regenerate them, look at each one, and commit them with the release.
   - **Privacy practices:** the single purpose, permission justifications (`management`, `storage`) and data use
     certification must match what the extension does. They only need editing when permissions or data
     handling change, and Extensity collects no user data.
   - **Rollout:** listings with over 10,000 weekly users can publish to a percentage of users first, and raise it
     later without another review. Consider it for releases that touch storage (see *User data loss is real*).
     *Rollback* in the dashboard reverts to the previous version if something goes wrong.
   - **Timing:** untick *publish automatically after review* to publish by hand once approved (within 30 days,
     after which the submission goes back to draft), for example to line it up with a website update.
   - The account needs 2-Step Verification to publish.
8. **Update the website if needed.** The site (<https://extensity.sergiokas.com>) is the `gh-pages` branch,
   served by GitHub Pages; maintainer notes are in its `_docs/README.md`. It doesn't show a version number, so a
   release only needs it when something it shows has changed: the popup demo (after a UI change), the feature
   list, FAQ and `help.html` (after a feature change), and the *Around since 2011* timeline (for a notable
   feature). Pushing to `gh-pages` publishes right away, so push once the release is live in the store (the
   changes can be prepared earlier).

## Common changes

- **New option:** (the options about apps are only rendered when there are apps, so their tests open the page
  with a faked app: `openOptionsWithAnApp` in `options.spec.ts`) add the key and its default to `defs` in `OptionsCollection` (`engine.js`); add a checkbox to
  `options.html` (`data-sbind="checked: options.<key>"`, with its own `id`, `name` and `<label for>`); read it in
  the popup as `opts.<key>()`; add the key to the storage table above; test that *Save* stores it
  (`options.spec.ts`) and that the popup responds to a seeded value (`popup.spec.ts`). Backups pick it up
  without further work, and `OPTIONS` in `backup.spec.ts` needs the new key.
- **New page:** add `src/<page>.html` with the same `<script>` order and the page structure above, list it in
  `FILES` in the `Makefile`, link it from the options/profiles menu if it belongs there, and add it to
  `ExtensionPage` in `fixtures.ts`. `waitForPageReady` expects the view model to expose its extension collection
  as `vm.exts`, or not at all.
- **Something new to store that is a setting:** besides the storage table, add it to the backup file as a new
  top-level key (see *Backup file*), or a restore silently leaves it behind.
- **New JS or CSS file:** put it in `src/js/` or `src/styles/`, add it to `JS`/`CSS` in the `Makefile`, and
  include it in each page that needs it. Shared models go in `engine.js` rather than a new file.
- **Upgrading a vendored library:** replace the whole file in `src/js/libs/`, update the version in *Layout*, and
  run the full suite including `npm run test:dist`.

## Workflow

- Work on a branch (or a git worktree under `.claude/worktrees/`) and land changes on `master` through a pull
  request, so CI runs on them.

## Guardrails

- Don't loosen the content security policy in `manifest.json` without asking.
- Don't add manifest permissions or host permissions without asking. Chrome disables the extension for
  existing users until they approve the new permissions.
- Don't edit `src/js/libs/`, and don't commit `dist/`, `node_modules/` or test output.
- Keep the popup fast; it is rebuilt every time the toolbar button is clicked.

## Parked

Findings from the December 2026 security and performance pass (#132) that were left as they are on purpose.
They are known; don't fix them in passing.

- **`toggled` is in sync storage.** The master switch's list of what it switched off is synced, so flipping the
  switch on one computer makes it show as off on another, where flipping it back enables the listed extensions
  even if they had been disabled there by hand. It only bites people who use the master switch on several
  computers with different sets of enabled extensions. Moving the key to local storage needs a migration that
  reads the synced value, writes it locally and keeps the old key (see *User data loss is real*), and a
  migration is a bigger risk to users' data than the problem it solves.
- **The support bar animates its height.** Opening it slides it down by animating `max-height`, margin and
  padding, so Chrome resizes the popup window on every frame for 150 ms. Animating only opacity or a transform
  would avoid that, but the list below would then jump instead of slide. The slide was a design choice, the bar
  is opened rarely, and the cost was not measured.

## Known issues

- The `persistable` extender only starts saving once its initial storage read returns. A change made before
  then (e.g. activating a profile the instant the popup opens) is applied but never saved. A person can't
  click that fast, but automation can. The master switch doesn't have this problem: it ignores clicks until
  its read is answered, because its list can't be rebuilt.
