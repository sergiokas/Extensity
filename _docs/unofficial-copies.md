# Unofficial copies of Extensity: research notes

Background for the unofficial copies page (`unofficial.html`). Last researched on **2026-12-02**.

Not published: GitHub Pages builds this branch with Jekyll, which skips folders whose name starts with `_`.
See [README.md](README.md).

## How to re-check

1. Run `python3 -I _docs/find_copies.py`. It covers Firefox Add-ons, the Chrome Web Store and Opera through
   public APIs and server-rendered pages, and looks up the known Edge IDs. It flags any permission beyond
   `management` and `storage`.
2. Edge Add-ons search is rendered by JavaScript, so search by hand:
   <https://microsoftedge.microsoft.com/addons/search/extensity>. Pass any new IDs with `--edge ID`. The
   page calls `addons/v4/getfilteredorderedsearch`, which returns 400 without parameters that weren't worked
   out. The detail endpoint `addons/getproductdetailsbycrxid/<id>` works and includes the full manifest.
3. Search Google too. Queries used last time:
   - `"Extensity Ultra" extension`
   - `Extensity Firefox add-on enable disable extensions`
   - `"Extensity" extension Microsoft Edge add-ons`
   - `"Extensity" chromewebstore.google.com`
   - `Extensity extension download crx official site`
   - `"Extensity" extension fake OR clone OR copycat OR impersonat`
   - `"Extensity" alternative firefox port fork "enable/disable" extensions manager`
4. GitHub: `gh search repos extensity` and the fork list (the script prints both commands).
5. Save new API responses under `evidence/<date>/`. Listings get edited or taken down, and the snapshot is
   the record of what they claimed.
6. Update `unofficial.html` and its "Last checked" date.

Tooling notes:

- Claude in Chrome can't script or screenshot the Chrome Web Store ("The extensions gallery cannot be
  scripted"). Fetching the pages with `curl` or the script works: they are server-rendered.
- AMO API: `https://addons.mozilla.org/api/v5/addons/search/?q=...` and `/api/v5/addons/addon/<slug>/`
  (permissions are under `current_version.file`).

## The official listing (for comparison)

| | |
| --- | --- |
| Store | Chrome Web Store only, ID `jjmflmamggggndanpgfnpelongoepncg` |
| Publisher | sergiokas, verified website `sergiokas.github.io/Extensity` |
| Users / rating | 300,000 / 4.8, Featured badge |
| Version | 1.14.0, updated 2024-09-02 |
| Permissions | `management`, `storage`. No host permissions. |

Extensity has never been published by its author on Firefox, Edge Add-ons, Opera or Safari, and has no
Plus, Pro or Ultra edition. Edge and Brave users install it from the Chrome Web Store.

## Forgeries: copies that pose as Extensity

Both copy the name, the icon (visually identical; the stores re-encode it, so the files differ) and the
store description word for word. Both add permissions Extensity doesn't use:

- `declarativeNetRequest`: block and redirect network requests
- host permissions `http://*/*` and `https://*/*`: read and change data on every website

Nothing in Extensity's features needs either. The page sticks to these facts and doesn't guess at intent
(an earlier version called them malicious).

### Microsoft Edge Add-ons: "Extensity" by Sumorica

| | |
| --- | --- |
| ID | `klfgadhmaljefdojgomhhoapaoopdkgp` |
| Version | 1.14.0, the same number as the real release |
| Users / ratings | ~496 / 22 ratings, average 5.0 |
| Publisher website | `https://x.com/ExtensityChrome`, Extensity's old X account, so it looks like it's the author's |
| Manifest | `management`, `storage`, `declarativeNetRequest`; `host_permissions` `http://*/*`, `https://*/*`; background `js/migration.js` (copied from Extensity) |
| Evidence | [evidence/2026-12-02/edge-klfgadhmaljefdojgomhhoapaoopdkgp.json](evidence/2026-12-02/edge-klfgadhmaljefdojgomhhoapaoopdkgp.json) |

### Firefox Add-ons: "Extensity" by Sanopetchy

| | |
| --- | --- |
| Page | `addons.mozilla.org/firefox/addon/extensity_1` |
| Created | 2025-12-02 |
| Version | 1.14.1, numbered as if it were the next Extensity release |
| Users | ~1,168 |
| License | MPL 2.0 (Extensity is BSD) |
| Permissions | `management`, `storage`, `declarativeNetRequest`; hosts `http://*/*`, `https://*/*` |
| Evidence | [evidence/2026-12-02/amo-extensity_1.json](evidence/2026-12-02/amo-extensity_1.json) |

Its users report bugs on Extensity's GitHub: issues #103 and #104. In #103 the maintainer confirmed it isn't
his.

## Lookalikes: same name, different extension

These don't claim to be by Extensity's author, but the name makes them easy to confuse.

| Listing | Where | Notes |
| --- | --- | --- |
| Extensity Ultra | CWS `mdlkphghcnmhgffokbpngpmjahflaloj` | C Tech Hindi. ~507 users, v0.0.6 (2025-11-09). Own code (GitHub `jeevan-lal/Extensity-Ultra`), own icon. |
| Extensity-Plus | CWS `gbojjphhdboeaafjdilfibonoflhgcde` | Daniel-OS01. 33 users, v4.7.4 (2026-11-21). Overview uses Extensity's tagline "Quickly enable/disable Google Chrome extensions". |
| Extensity+ HaYTooL | CWS `mpcogfjfimnlfamonkfelppdcdhfhcom`, Edge `dabnojjcohhbhbopbgjaaeajffagiiph` | hayto / HaYToKoRaZ, site `haytokoraz.github.io/ExtensityPlus-HaYTooL`. CWS 13 users, v3.1.8 (2026-10-04). Edge v3.8, 0 users. Icon derived from Extensity's. Edge permissions: `management`, `storage`, `alarms`, `contextMenus`, no host permissions. Evidence: [edge JSON](evidence/2026-12-02/edge-dabnojjcohhbhbopbgjaaeajffagiiph.json). |

## Elsewhere

- **Opera add-ons:** nothing named Extensity.
- **Download sites:** MajorGeeks offers Extensity 1.14.0 as a download. The unofficial copies page warns about
  `.crx`/`.zip` downloads in general instead of naming sites.
- **GitHub:** 124 forks of `sergiokas/Extensity`. Most are untouched copies. Notable ones: `diluteoxygen/Rextensity`
  ("A Fork of Extensity, Reborn."), `YuzuMikan404/Extensity-for-Firefox` (archived), Extensity-fox,
  ExtensityPlus, `scuba3198/extensity-rust`. Forks are allowed by the BSD license; the page only says they
  aren't Extensity.
- **Not related:** the Firefox "Extension Manager" by HongyuanCao comes up in searches. It's a different
  extension with its own name, so it isn't on the page.

## Choices made on the page

- Copies aren't linked, on purpose: the page shows only IDs and store names, so it doesn't send traffic
  to them.
- "Forgery" is only for listings that pose as Extensity (same name, icon and description). Others with a
  similar name get "Not Extensity".
- Permissions are shown next to Extensity's, with the extras in red.
- It's called "Unofficial copies", not "Security advisory": a security advisory usually means a flaw in the
  publisher's own product, which would make Extensity look like the problem.
- Open questions: whether to report the Edge and Firefox listings to Microsoft and Mozilla, and whether the
  author still controls @ExtensityChrome on X.
