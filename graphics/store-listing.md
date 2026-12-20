# Chrome Web Store listing

The text for the store listing, kept here so changes are reviewed like code. The store doesn't render
Markdown: paste the description below as plain text. The summary line under the name comes from
`description` in `src/manifest.json`, so changing it needs a release.

Images: `npm run screenshots` writes the screenshots to `graphics/screenshots/` (1280x800) and the promo
tiles to `graphics/promo/` (small 440x280, marquee 1400x560), all as 24-bit PNG without alpha, the sizes and
format the store asks for.

## Description

```text
Extensity puts all your Chrome extensions in one short list. Click one to turn it on or off.

Turn extensions on when you need them and off when you don't, so they aren't using memory in the background or crowding your toolbar.

WHAT YOU CAN DO

• Turn any extension on or off with one click.
• Turn every extension off with the switch at the top, and back on with another click. The ones that were already off stay off.
• Create profiles: named sets of extensions, like "Work" or "Web dev". Activating a profile turns on its extensions and turns off the rest. List them in the order you like.
• Keep some extensions on in every profile with Always On, and keep the ones you use most at the top with Favorites.
• Search the list when you have many extensions.
• Use it from the keyboard: arrow keys move through the list, Enter or Space switches an extension.
• Open an extension's options from the gear next to it.
• Launch apps from the same list.
• Light and dark mode, following your system.
• With Chrome sync on, your settings and profiles follow you to your other computers.

PRIVATE BY DESIGN

Extensity has no ads and no tracking, and it doesn't collect any data. It asks for two permissions only: to manage your extensions, and to store its own settings.

Extensity is free and open source, and has been around since 2011.

Website: https://extensity.sergiokas.com
Source code and bug reports: https://github.com/sergiokas/Extensity
News: https://x.com/ExtensityChrome

This is the only official Extensity. Copies with the same name in other stores aren't made by us: https://extensity.sergiokas.com/unofficial.html
```
