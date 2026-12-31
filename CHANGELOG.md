# Changelog

All notable changes to Extensity are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Each release is tagged in git
as `vX.Y.Z`. Dates give the month of the release. Older releases have only the month on record.

## [Unreleased]

### Added

- A Backup page, next to Options and Profiles. *Download backup* saves a file with your options and all your
  profiles, Always On, Favorites and their order included. *Restore* puts them back from such a file, in this
  browser or in another one: it shows what the file holds first, and changes nothing until you confirm. No new
  permissions are needed.
- When your profiles are too large to sync, the note on the profiles page links to the Backup page, since a
  backup is then the only other copy.

## [1.17.0] - 2026-12

### Added

- Profiles can be put in any order on the profiles page: drag one up or down, or select it and use its arrows.
  The popup lists them in the same order. Until you move one they stay in alphabetical order, and *Sort
  alphabetically* goes back to it. Always On and Favorites stay at the top.

### Fixed

- In dark mode, the switches on the options page, focus rings and the profiles page's checkboxes were too dark
  to see clearly against the background; they now use a lighter blue. Buttons keep enough contrast with their
  text when hovered.
- Greyed-out (disabled) extensions in the popup stay readable when the pointer is over them in dark mode.
- The Favorites star and the popup's warning outline are a darker orange in light mode, so they stand out from
  the background.
- Scrollbars, checkboxes and the placeholder text in the search and profile name boxes follow dark mode, and
  the placeholder text has enough contrast in both modes.
- With Windows high contrast (forced colors) on, the options page's switches, the selected menu tab, button
  edges, the selected profile and disabled extensions in the popup are visible again.
- If Chrome couldn't read Extensity's stored data when the popup opened, the master switch turned the
  extensions off without remembering which ones, and without saying so. It now shows the same warning as when
  that list can't be saved.
- When Chrome is very slow to answer, the popup no longer says "No Extensions or Apps found." while the list is
  still on its way, and the master switch waits for it. Before, a click on the switch at that moment could
  forget which extensions to switch back on.
- In the popup's search box, keys pressed while typing with an input method (Japanese, Chinese, Korean and
  others) are left to it: Enter no longer switches an extension, and the arrow keys no longer leave the box.
- Holding down Enter or Space on an extension switches it once, not over and over.

## [1.16.0] - 2026-12

### Added

- The popup can be used from the keyboard: Tab or the arrow keys move through profiles and extensions, Enter or
  Space switches the focused one, and Enter in the search box switches the extension when only one matches.
- Screen readers are told what each row is and whether the extension is on, and the header buttons and the
  search box have names.
- Profiles can be renamed, from a name field above the profile's extensions.
- The options and profiles pages say when you have unsaved changes, and Chrome asks before you leave the page
  with them.
- Shortened extension and profile names show the whole name as a tooltip.
- A profile with no extensions is marked "empty" in the popup, since switching to it turns everything off.

### Changed

- The popup's header and search box stay at the top while the list scrolls, and on the profiles page the list
  of profiles and the Save button stay in view.
- Rows in the popup are slightly taller and the options icon has more room around it, so they are easier to
  hit on a touch screen.
- Always On and Favorites start empty the first time you open them. They used to start with every enabled
  extension ticked. New profiles still start with what is enabled, and the help box now says so.
- The options about apps are only shown when you have apps, and "Show Apps first when grouped" is switched
  off while apps aren't grouped.
- Extension icons are sharper on high-density screens.
- The side panels on the options and profiles pages have a new look. "How profiles work" is a short list, and
  the support panel offers the same three ways to help as the popup: leave a tip, rate and share.
- The star and X buttons in the popup header are now a single heart. It opens a bar under the header to share
  Extensity on X, rate it on the Chrome Web Store or leave a tip on Ko-fi.
- The popup opens faster and no longer shows an empty list for a moment or changes size while it loads. It
  reads its settings in one request, draws the list once, and ships only the icons it uses, which makes the
  extension about half the size to download.
- The toolbar icon is supplied at 16 and 32 pixels, instead of a 128 pixel image that Chrome scaled down.
- The options page says when your options couldn't be loaded or saved, instead of showing the defaults or
  "Saved!" regardless. It offers *Try again*, and asks before saving over the stored options.
- Profile names can no longer start with two underscores. Such a profile was saved but never listed.

### Fixed

- "Saved!" on the profiles page was broken over two lines.
- Extensions without an icon showed an empty box. They now show Chrome's default icon.
- Text pasted into the search box with the mouse didn't filter the list.
- Saved profiles couldn't be selected or removed with the keyboard, and the popup's header buttons didn't show
  which one had the keyboard focus.
- A long name without spaces was shown as just "..." in the popup and the profiles page.
- A profile named like a built-in property, such as "constructor", showed code instead of its name.
- An extension that is also named "Extensity" was hidden from the popup and the profiles page, so it couldn't
  be switched off from there.
- When Chrome refuses to enable or disable an extension, the popup shows the state it is really in instead of
  the one you clicked.
- Enabling or disabling an extension by hand clears the active profile's check mark for good. It used to come
  back the next time the popup opened.
- The popup warns you if the master switch couldn't save which extensions it switched off, so you can switch
  them back on before closing it.
- Saving profiles that are too big to sync no longer says "Saved!" when Extensity couldn't record that they
  are kept in this browser.

### Security

- Extensity's pages now run under a stricter content security policy: styles and fonts only from the extension
  itself, and no connections to any server.

## [1.15.0] - 2026-12

### Added

- The profiles page says when your profiles couldn't be loaded, or are damaged, instead of showing an empty
  list. It offers *Try again*, and asks before saving over the stored profiles.

### Changed

- Redesigned the popup, options and profiles pages: a flatter look with higher-contrast colors in both light and
  dark mode, and switches instead of checkboxes on the options page.
- The share button in the popup header now uses the X logo. The Facebook share link was removed.
- Off ChromeOS, the popup only lists apps that can run there: hosted apps, which open in a new tab. Chrome Apps
  are still listed and launched on ChromeOS.
- Updated Knockout to 3.5.3 and Underscore to 1.13.8. The Underscore update includes the fix for
  CVE-2026-27601.
- Updated links to the Chrome Web Store, X and the website.
- Messages on the profiles page, like the note that profiles are saved only in this browser, now appear at the
  top of the page: red for errors, yellow for warnings.

### Removed

- The migration of settings saved by versions older than 1.4.0. It no longer worked under Manifest V3, and
  Extensity now runs without a background script.

### Fixed

- Launching a Chrome App outside ChromeOS no longer fails with an uncaught error.
- Saving on the profiles page before the profiles finished loading, or after they failed to load, could replace
  every saved profile with an empty list. *Save* now waits for the load, and after a failure it asks first.
- When the profiles saved in this browser are missing, for example after a reinstall, the popup and the
  profiles page show the ones last synced with your Google account instead of none.
- A save that fails now says so and changes nothing. Before, it could still mark the profiles as saved only in
  this browser.

## [1.14.0] - 2024-08

### Added

- Dark mode. The popup, options and profiles pages follow the system's light or dark setting.

### Changed

- Stylesheets are minified with Sass instead of CSSO.

## [1.13.0] - 2024-08

### Added

- Favorites: a list of the extensions you use most, shown at the top of the popup.

### Changed

- Updated the bundled libraries, including Knockout.

## [1.12.0] - 2024-07

### Changed

- Migrated to Manifest V3.

## [1.11.0] - 2020-09

### Added

- Always On: extensions in this list stay enabled whichever profile you switch to.
- Option to show the Always On list in the popup's profiles.
- Option to keep Always On extensions enabled when turning everything off.

## [1.10.0] - 2019-01

### Changed

- Profiles are saved in local storage when they exceed Chrome's sync storage quota.

## [1.9.0] - 2018-09

### Removed

- The dependency on the `chrome.tabs` API.

## [1.8.0] - 2018-08

### Changed

- Updated the build system.

### Removed

- The dependency on jQuery.

## [1.7.0] - 2018-08

### Added

- An icon that marks extensions installed in developer mode.

## [1.6.0] - 2018-07

### Added

- Option to show an icon next to each extension or app that opens its options page.

## [1.5.0] - 2018-06

### Added

- A check mark on the active profile.

## [1.4.0] - 2018-01

### Added

- Sync between computers: options and profiles are saved with Chrome sync.

## [1.3.1] - 2017-11

### Changed

- New profiles icon and minor visual changes.

## [1.3.0] - 2017-02

### Added

- Search box to filter extensions and apps.

### Fixed

- Worked around a [Chromium bug](https://bugs.chromium.org/p/chromium/issues/detail?id=307912) that drew the
  popup at the wrong size.

## [1.2.4] - 2016-09

### Added

- Option to show enabled extensions first.

## [1.2.3] - 2016-05

### Fixed

- Compatibility with ChromeOS.

## [1.2.2] - 2016-04

### Changed

- New style for the toggle switch.

## [1.2.1] - 2016-04

### Fixed

- Backwards compatibility for the toggle switch.
- Small text fixes.

## [1.2.0] - 2016-04

### Added

- Profiles: switch between groups of extensions with a single click. This was the most requested feature.
- Retina icons.

### Changed

- Major overhaul of the engine.
- Minor style changes.

## [1.1.11] - 2015-06

### Added

- Master switch: turn all enabled extensions off, then turn the same ones back on.
- New icons.

### Changed

- Style changes.

## [1.1.10] - 2015-02

### Changed

- More performance improvements.

### Fixed

- The link to Chrome's extensions page.

## [1.1.9] - 2015-01

### Changed

- Version number jumped from 0.1.9 to 1.1.9.
- Style changes.

## [0.1.9] - 2015-01

### Added

- Option to show apps first.

## [0.1.8] - 2014-12

### Changed

- Flat icons.
- Updated libraries.
- Code cleanup.
- Updated license.

### Fixed

- Cosmetic issues, such as extensions with very long names.

## [0.1.7] - 2013-07

### Removed

- Chrome themes are no longer listed.

## [0.1.6] - 2012-07

### Added

- Support for Manifest V2.
- Underscore.js and underscore.string.

### Changed

- Separate initializer scripts for each page.
- Performance improvements.

### Removed

- The deprecated jQuery templates dependency.

## [0.1.5] - 2012-03

### Changed

- Updated font styles.

## [0.1.4] - 2012-03

### Added

- Makefile to build the extension for distribution.

### Changed

- Updated styles.

### Fixed

- The Twitter share link.

## [0.1.3] - 2011-06

### Added

- Share and rate icons.

## [0.1.2] - 2011-05

### Added

- Header with links to `chrome://extensions` and the Extensity options.
- Section headers that group apps and extensions.
- Launching apps, since disabling them didn't make sense.
- Options page to configure grouping and the header.

## [0.1.1] - 2011-05

### Fixed

- Scrollbar for very long extension lists.

[Unreleased]: https://github.com/sergiokas/Extensity/compare/v1.17.0...HEAD
[1.17.0]: https://github.com/sergiokas/Extensity/compare/v1.16.0...v1.17.0
[1.16.0]: https://github.com/sergiokas/Extensity/compare/v1.15.0...v1.16.0
[1.15.0]: https://github.com/sergiokas/Extensity/compare/v1.14.0...v1.15.0
[1.14.0]: https://github.com/sergiokas/Extensity/compare/v1.13.0...v1.14.0
[1.13.0]: https://github.com/sergiokas/Extensity/compare/v1.12.0...v1.13.0
[1.12.0]: https://github.com/sergiokas/Extensity/compare/v1.11.0...v1.12.0
[1.11.0]: https://github.com/sergiokas/Extensity/compare/v1.10.0...v1.11.0
[1.10.0]: https://github.com/sergiokas/Extensity/compare/v1.9.0...v1.10.0
[1.9.0]: https://github.com/sergiokas/Extensity/compare/v1.8.0...v1.9.0
[1.8.0]: https://github.com/sergiokas/Extensity/compare/v1.7.0...v1.8.0
[1.7.0]: https://github.com/sergiokas/Extensity/compare/v1.6.0...v1.7.0
[1.6.0]: https://github.com/sergiokas/Extensity/compare/v1.5.0...v1.6.0
[1.5.0]: https://github.com/sergiokas/Extensity/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/sergiokas/Extensity/compare/v1.3.1...v1.4.0
[1.3.1]: https://github.com/sergiokas/Extensity/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/sergiokas/Extensity/compare/v1.2.4...v1.3.0
[1.2.4]: https://github.com/sergiokas/Extensity/compare/v1.2.3...v1.2.4
[1.2.3]: https://github.com/sergiokas/Extensity/compare/v1.2.2...v1.2.3
[1.2.2]: https://github.com/sergiokas/Extensity/compare/v1.2.1...v1.2.2
[1.2.1]: https://github.com/sergiokas/Extensity/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/sergiokas/Extensity/compare/v1.1.11...v1.2.0
[1.1.11]: https://github.com/sergiokas/Extensity/compare/v1.1.10...v1.1.11
[1.1.10]: https://github.com/sergiokas/Extensity/compare/v1.1.9...v1.1.10
[1.1.9]: https://github.com/sergiokas/Extensity/compare/v0.1.9...v1.1.9
[0.1.9]: https://github.com/sergiokas/Extensity/compare/v0.1.8...v0.1.9
[0.1.8]: https://github.com/sergiokas/Extensity/compare/v0.1.7...v0.1.8
[0.1.7]: https://github.com/sergiokas/Extensity/compare/v0.1.6...v0.1.7
[0.1.6]: https://github.com/sergiokas/Extensity/compare/v0.1.5...v0.1.6
[0.1.5]: https://github.com/sergiokas/Extensity/compare/v0.1.4...v0.1.5
[0.1.4]: https://github.com/sergiokas/Extensity/compare/v0.1.3...v0.1.4
[0.1.3]: https://github.com/sergiokas/Extensity/compare/v0.1.2...v0.1.3
[0.1.2]: https://github.com/sergiokas/Extensity/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/sergiokas/Extensity/releases/tag/v0.1.1
