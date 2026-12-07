<p align="center">
	<img src="src/images/icon128.png" width="96" height="96" alt="Extensity icon">
</p>

<h1 align="center">Extensity</h1>

<p align="center">
	Quickly enable and disable Chrome extensions. Free and open source since 2011.
</p>

<p align="center">
	<a href="https://chromewebstore.google.com/detail/extensity/jjmflmamggggndanpgfnpelongoepncg"><img alt="Chrome Web Store version" src="https://img.shields.io/chrome-web-store/v/jjmflmamggggndanpgfnpelongoepncg"></a>
	<a href="https://chromewebstore.google.com/detail/extensity/jjmflmamggggndanpgfnpelongoepncg"><img alt="Chrome Web Store users" src="https://img.shields.io/chrome-web-store/users/jjmflmamggggndanpgfnpelongoepncg"></a>
	<a href="https://github.com/sergiokas/Extensity/actions/workflows/test.yml"><img alt="Tests" src="https://github.com/sergiokas/Extensity/actions/workflows/test.yml/badge.svg"></a>
	<a href="LICENSE.md"><img alt="License: BSD-2-Clause" src="https://img.shields.io/badge/license-BSD--2--Clause-blue"></a>
</p>

<p align="center">
	<a href="https://chromewebstore.google.com/detail/extensity/jjmflmamggggndanpgfnpelongoepncg"><strong>Install from the Chrome Web Store</strong></a>
	·
	<a href="https://sergiokas.github.io/Extensity/">Website</a>
	·
	<a href="CHANGELOG.md">Changelog</a>
	·
	<a href="https://github.com/sergiokas/Extensity/issues">Report an issue</a>
</p>

---

Every extension you leave on uses memory, and many of them load into every page you open, even when you
haven't used them in weeks. Extensity puts all your extensions in one list in the toolbar, so you can turn off
the ones you don't need right now and turn them back on with a click when you do. Nothing gets uninstalled:
an extension you turn back on keeps all its settings.

## Features

- **One-click toggles.** Click any extension or app in the popup to turn it on or off.
- **Master switch.** Turn every extension off at once. Flip it again and the ones that were on come back, and
  only those.
- **Profiles.** Save named groups of extensions, like *Work* or *Web dev*, and switch between them with a click.
- **Always On.** Extensions you never want off, like a password manager, stay on whichever profile you pick.
- **Favorites.** Keep the extensions you use most at the top of the list.
- **Search.** Filter long lists as you type.
- **Sync.** Options and profiles sync through your Chrome account to every computer you sign in to.
- **Dark mode.** Follows your system's light or dark setting.
- **Apps.** Launch apps from the same popup.

## Installation

Install Extensity from the
[Chrome Web Store](https://chromewebstore.google.com/detail/extensity/jjmflmamggggndanpgfnpelongoepncg). It also
works in other Chromium-based browsers that can install from the Chrome Web Store, such as Microsoft Edge and
Brave.

> [!WARNING]
> The Chrome Web Store is the only place Extensity is published. Listings called Extensity in the Firefox and
> Microsoft Edge stores, and editions such as "Extensity Plus", were not made by this project. Some of them ask
> for permissions Extensity doesn't need. See the [known unofficial copies](https://sergiokas.github.io/Extensity/unofficial.html).

## Usage

1. Chrome puts new extensions in the puzzle piece menu. Open it and pin Extensity so it stays in the toolbar.
2. Click the Extensity icon and click any extension to turn it off or on.
3. Use the switch at the top of the popup to turn everything off, and again to bring it back.
4. Create profiles from the person icon in the popup, and choose what the popup shows from the gear icon.

Extensions installed by an administrator, which is common on school and work Chromebooks, can't be turned off
by other extensions, Extensity included.

## Privacy and permissions

Extensity has no servers, no analytics, no ads and no accounts. Nothing leaves your browser apart from your
settings, which sync through your own Chrome account. It asks for two permissions:

| Permission | Used to |
| --- | --- |
| `management` | List your extensions and apps, turn them on and off, and launch apps |
| `storage` | Save your options and profiles |

## What's new

The latest release, 1.14.0, added dark mode. The next release, still in progress, brings redesigned popup,
options and profiles pages, updated libraries and more reliable app launching outside ChromeOS. See the [changelog](CHANGELOG.md) for the full release history.

## Development

Extensity is a Manifest V3 extension written in plain ES5 JavaScript with
[Knockout](https://knockoutjs.com/). There is no bundler: [`src/`](src/) is the unpacked extension. Node.js
(20.11 or later) is only needed for tests and release builds.

```sh
git clone https://github.com/sergiokas/Extensity.git
cd Extensity
npm run setup   # install dependencies and Playwright's Chromium
npm run check   # static checks
npm test        # end-to-end tests in headless Chromium
npm run build   # minified build in dist/ and dist/dist.zip
```

To try your changes, open `chrome://extensions`, turn on *Developer mode*, click *Load unpacked* and select the
`src/` folder.

- [BUILD.md](BUILD.md) covers building and testing.
- [AGENTS.md](AGENTS.md) describes the code layout, conventions, the storage model and the test setup. Read it
  before making changes.

## Contributing

Bug reports, ideas and pull requests are welcome in the
[issue tracker](https://github.com/sergiokas/Extensity/issues).

When you send a pull request:

- Keep it focused on one change, and follow the conventions in [AGENTS.md](AGENTS.md). Many users run older
  Chrome versions on managed Chromebooks, so new browser features need care.
- Make sure `npm run check` and `npm test` pass, and add tests for new behavior.
- Add a line to the *Unreleased* section of [CHANGELOG.md](CHANGELOG.md) for anything users will notice.

Extensity stores people's profiles and settings, so changes to how it reads or writes `chrome.storage` get extra
review.

## Support

Extensity is free, with no paid version. If you find it useful, you can help by
[leaving a review](https://chromewebstore.google.com/detail/extensity/jjmflmamggggndanpgfnpelongoepncg/reviews),
reporting bugs, or [donating](https://sergiokas.github.io/Extensity/#support).

## License

Extensity is released under the [BSD 2-Clause License](LICENSE.md).

Not affiliated with Google. Chrome is a trademark of Google LLC.
