import type { Page } from '@playwright/test';
import { test, expect, popup, waitForPageReady, FIXTURES, ALL_NAMES, THEME_NAME, type Extensity } from './fixtures';

const { alpha: ALPHA, bravo: BRAVO, charlie: CHARLIE } = FIXTURES;

test.describe('popup: extension list', () => {
  test('groups extensions under an "Extensions" heading, sorted by name', async ({ extensity }) => {
    const page = await extensity.openPopup();
    await expect(page.locator('#content h1:visible')).toHaveText(['Extensions']);
    await expect(popup.rowNames(page)).toHaveText(ALL_NAMES);
  });

  test('clicking a row disables the extension, clicking again re-enables it', async ({ extensity }) => {
    const page = await extensity.openPopup();
    const row = popup.row(page, BRAVO);

    await row.click();
    await expect(row).toHaveClass(/disabled/);
    await expect.poll(() => extensity.isEnabled('bravo')).toBe(false);
    expect(await extensity.isEnabled('alpha')).toBe(true);

    await row.click();
    await expect(row).not.toHaveClass(/disabled/);
    await expect.poll(() => extensity.isEnabled('bravo')).toBe(true);
  });

  test('a row goes back to the real state when Chrome refuses the change', async ({ extensity }) => {
    const page = await extensity.context.newPage();
    await page.addInitScript(() => {
      // Refuse every change, the way Chrome reports it: lastError set during the callback.
      (chrome.management as any).setEnabled = (_id: string, _enabled: boolean, callback?: () => void) => {
        setTimeout(() => {
          Object.defineProperty(chrome.runtime, 'lastError', { configurable: true, get: () => ({ message: 'refused' }) });
          try { if (callback) callback(); } finally { delete (chrome.runtime as any).lastError; }
        });
      };
    });
    await page.goto(extensity.url('index.html'));
    await waitForPageReady(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await extensity.setEnabled('bravo', false); // changed elsewhere since the popup loaded
    await popup.row(page, ALPHA).click();
    await popup.row(page, BRAVO).click();

    await expect(popup.row(page, ALPHA)).not.toHaveClass(/disabled/); // still enabled, and shown so
    await expect(popup.row(page, BRAVO)).toHaveClass(/disabled/); // what Chrome reports, not what the popup had
    expect(await extensity.enabledState()).toEqual({ alpha: true, bravo: false, charlie: true });
    expect(errors).toEqual([]);
  });

  test('an extension without an icon gets the default icon, not an empty box', async ({ extensity }) => {
    const page = await extensity.openPopup(); // the fixture extensions have no icons
    const icons = popup.rows(page).locator('img');
    await expect(icons).toHaveCount(ALL_NAMES.length);
    await expect.poll(() => icons.evaluateAll((all) => all.map((img) => (img as HTMLImageElement).naturalWidth > 0)))
      .toEqual(ALL_NAMES.map(() => true));
  });

  test('reflects extensions that were already disabled', async ({ extensity }) => {
    await extensity.setEnabled('alpha', false);
    const page = await extensity.openPopup();
    await expect(popup.row(page, ALPHA)).toHaveClass(/disabled/);
    await expect(popup.row(page, BRAVO)).not.toHaveClass(/disabled/);
  });

  test('marks unpacked extensions with the development (flask) icon', async ({ extensity }) => {
    const page = await extensity.openPopup();
    await expect(popup.row(page, ALPHA).locator('i.fa-flask')).toBeVisible();
  });

  test('options gear opens the extension options page without toggling it', async ({ extensity }) => {
    const page = await extensity.openPopup();
    const ids = await extensity.ids();

    await expect(popup.row(page, ALPHA).locator('i.fa-gear')).toBeHidden();
    const gear = popup.row(page, CHARLIE).locator('i.fa-gear');
    await expect(gear).toBeVisible();

    const [optionsPage] = await Promise.all([extensity.context.waitForEvent('page'), gear.click()]);
    await expect(optionsPage).toHaveURL(`chrome-extension://${ids.charlie}/options.html`);
    expect(await extensity.isEnabled('charlie')).toBe(true);
  });

  test('hides the options gear of disabled extensions', async ({ extensity }) => {
    await extensity.setEnabled('charlie', false);
    const page = await extensity.openPopup();
    await expect(popup.row(page, CHARLIE)).toHaveClass(/disabled/);
    await expect(popup.row(page, CHARLIE).locator('i.fa-gear')).toBeHidden();
  });

  test('leaves installed themes out of the list', async ({ extensity }) => {
    const installed = await extensity.installed();
    expect(installed.map((e) => e.name)).toContain(THEME_NAME);

    const page = await extensity.openPopup();
    await expect(popup.rowNames(page)).toHaveText(ALL_NAMES);
  });
});

test.describe('popup: search', () => {
  test('filters the list case-insensitively', async ({ extensity }) => {
    const page = await extensity.openPopup();
    await page.locator('#search input').pressSequentially('BRA');
    await expect(popup.rowNames(page)).toHaveText([BRAVO]);

    await page.locator('#search input').clear();
    await expect(popup.rowNames(page)).toHaveText(ALL_NAMES);
  });

  test('filters on text that arrives without a key press, like a paste with the mouse', async ({ extensity }) => {
    const page = await extensity.openPopup();
    await page.locator('#search input').fill('charl'); // sets the value and fires `input`, no key events
    await expect(popup.rowNames(page)).toHaveText([CHARLIE]);
  });

  test('Enter toggles the extension when the search leaves a single match', async ({ extensity }) => {
    const page = await extensity.openPopup();
    await page.locator('#search input').pressSequentially('fixture'); // all three match
    await page.keyboard.press('Enter');
    await page.locator('#search input').fill('brav');
    await expect(popup.rowNames(page)).toHaveText([BRAVO]);
    await page.keyboard.press('Enter');

    await expect(popup.row(page, BRAVO)).toHaveClass(/disabled/);
    await expect.poll(() => extensity.enabledState()).toEqual({ alpha: true, bravo: false, charlie: true });
    await expect(page.locator('#search input')).toHaveValue('brav'); // still there, and still focused
    await expect(page.locator('#search input')).toBeFocused();
  });

  test('shows an empty state when nothing matches', async ({ extensity }) => {
    const page = await extensity.openPopup();
    await page.locator('#search input').pressSequentially('no-such-extension');
    await expect(popup.rows(page)).toHaveCount(0);
    await expect(page.getByText('No Extensions or Apps found.')).toBeVisible();
  });

  test('hides profiles while searching and filters favorites too', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: { Work: [ids.alpha], __favorites: [ids.alpha, ids.bravo] } } });
    const page = await extensity.openPopup();
    const favorites = page.locator('#content > section').filter({ has: page.locator('h1', { hasText: 'Favorites' }) });
    await expect(popup.profiles(page)).toHaveText(['Work']);
    await expect(favorites.locator('li.extension > span')).toHaveText([ALPHA, BRAVO]);

    await page.locator('#search input').pressSequentially('bravo');
    await expect(popup.profiles(page)).toBeHidden();
    await expect(favorites.locator('li.extension > span')).toHaveText([BRAVO]);
  });
});

test.describe('popup: master switch', () => {
  test('turns enabled extensions off, then restores only those', async ({ extensity }) => {
    await extensity.setEnabled('charlie', false); // user-disabled before flipping
    const page = await extensity.openPopup();
    const ids = await extensity.ids();

    await expect(popup.switchIcon(page)).toHaveClass(/fa-toggle-on/);
    await page.locator('#header a.switch').click();

    await expect(popup.switchIcon(page)).toHaveClass(/fa-toggle-off/);
    await expect.poll(() => extensity.enabledState()).toEqual({ alpha: false, bravo: false, charlie: false });
    expect((await extensity.storage()).toggled).toEqual([ids.alpha, ids.bravo]);

    await page.locator('#header a.switch').click();

    await expect(popup.switchIcon(page)).toHaveClass(/fa-toggle-on/);
    await expect.poll(() => extensity.enabledState()).toEqual({ alpha: true, bravo: true, charlie: false });
    expect((await extensity.storage()).toggled).toEqual([]);
  });

  test('remembers the switched-off state across popup openings', async ({ extensity }) => {
    let page = await extensity.openPopup();
    await page.locator('#header a.switch').click();
    await expect(popup.switchIcon(page)).toHaveClass(/fa-toggle-off/);
    await page.close();

    page = await extensity.openPopup();
    await expect(popup.switchIcon(page)).toHaveClass(/fa-toggle-off/);
    await page.locator('#header a.switch').click();
    await expect.poll(() => extensity.enabledState()).toEqual({ alpha: true, bravo: true, charlie: true });
  });

  test('warns when it cannot save what it switched off, until they are switched back on', async ({ extensity }) => {
    const page = await extensity.openPopup([{ area: 'sync', method: 'set', key: 'toggled', times: 1 }]);
    const warning = page.locator('#unsaved');
    await expect(warning).toBeHidden();

    await page.locator('#header a.switch').click();
    await expect(warning).toBeVisible();
    await expect(warning).toContainText("Couldn't save which extensions were switched off.");
    await expect.poll(() => extensity.enabledState()).toEqual({ alpha: false, bravo: false, charlie: false });
    expect(await extensity.storage()).not.toHaveProperty('toggled');

    await page.locator('#header a.switch').click();
    await expect(warning).toBeHidden();
    await expect.poll(() => extensity.enabledState()).toEqual({ alpha: true, bravo: true, charlie: true });
  });

  test('warns when the stored list could not be read, and leaves that list alone', async ({ extensity }) => {
    const ids = await extensity.ids();
    // Charlie was switched off by the master switch earlier, which this popup can't find out.
    await extensity.setEnabled('charlie', false);
    await extensity.seed({ sync: { toggled: [ids.charlie] } });
    let page = await extensity.openPopup([{ area: 'sync', method: 'get', key: 'toggled' }]);
    const warning = page.locator('#unsaved');
    await expect(popup.switchIcon(page)).toHaveClass(/fa-toggle-on/);
    await expect(warning).toBeHidden();

    await page.locator('#header a.switch').click();
    await expect(warning).toBeVisible();
    await expect(warning).toContainText("Couldn't save which extensions were switched off.");
    await expect.poll(() => extensity.enabledState()).toEqual({ alpha: false, bravo: false, charlie: false });
    expect((await extensity.storage()).toggled).toEqual([ids.charlie]);

    await page.locator('#header a.switch').click();
    await expect(warning).toBeHidden();
    await expect.poll(() => extensity.enabledState()).toEqual({ alpha: true, bravo: true, charlie: false });
    expect((await extensity.storage()).toggled).toEqual([ids.charlie]); // never written over
    await page.close();

    // The next popup can read it, and switches Charlie back on.
    page = await extensity.openPopup();
    await expect(popup.switchIcon(page)).toHaveClass(/fa-toggle-off/);
    await page.locator('#header a.switch').click();
    await expect.poll(() => extensity.enabledState()).toEqual({ alpha: true, bravo: true, charlie: true });
  });

  test('keeps "Always On" extensions enabled when keepAlwaysOn is set', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({
      sync: { keepAlwaysOn: true, showReserved: true, profiles: { __always_on: [ids.alpha] } },
    });
    const page = await extensity.openPopup();
    // "Always On" only renders once options and profiles have loaded from storage.
    await expect(popup.profiles(page).filter({ hasText: 'Always On' })).toBeVisible();

    await page.locator('#header a.switch').click();
    await expect.poll(() => extensity.enabledState()).toEqual({ alpha: true, bravo: false, charlie: false });
  });

  test('switches "Always On" extensions off too when keepAlwaysOn is not set', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: { __always_on: [ids.alpha] } } });
    const page = await extensity.openPopup();
    await page.locator('#header a.switch').click();
    await expect.poll(() => extensity.enabledState()).toEqual({ alpha: false, bravo: false, charlie: false });
  });

  test('switching back on skips extensions uninstalled in the meantime', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.setEnabled('alpha', false);
    await extensity.setEnabled('bravo', false);
    await extensity.seed({ sync: { toggled: ['notinstalledaaaaaaaaaaaaaaaaaaaa', ids.alpha, ids.bravo] } });
    const page = await extensity.openPopup();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await expect(popup.switchIcon(page)).toHaveClass(/fa-toggle-off/);
    await page.locator('#header a.switch').click();

    await expect(popup.switchIcon(page)).toHaveClass(/fa-toggle-on/);
    await expect.poll(() => extensity.enabledState()).toEqual({ alpha: true, bravo: true, charlie: true });
    await expect.poll(async () => (await extensity.storage()).toggled).toEqual([]);
    expect(errors).toEqual([]);
  });
});

test.describe('popup: profiles', () => {
  test('hides the Profiles section when there are none', async ({ extensity }) => {
    const page = await extensity.openPopup();
    await expect(page.locator('section#profiles h1')).toHaveCount(0);
  });

  test('lists the synced profiles when the ones saved in this browser are missing', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { localProfiles: true, profiles: { Old: [ids.bravo] } } });
    const page = await extensity.openPopup();
    await expect(popup.profiles(page)).toHaveText(['Old']);
  });

  test('activating a profile enables its extensions plus Always On, disables the rest', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({
      sync: { profiles: { Work: [ids.alpha], __always_on: [ids.charlie] } },
    });
    await extensity.setEnabled('charlie', false);
    const page = await extensity.openPopup();

    const work = popup.profiles(page).filter({ hasText: 'Work' });
    await expect(popup.profiles(page)).toHaveText(['Work']); // reserved profiles hidden by default
    await work.click();

    await expect.poll(() => extensity.enabledState()).toEqual({ alpha: true, bravo: false, charlie: true });
    await expect(work.locator('i.fa-check')).toBeVisible();
    expect((await extensity.storage()).activeProfile).toBe('Work');
  });

  test('toggling an extension by hand clears the active profile marker', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { activeProfile: 'Work', profiles: { Work: [ids.alpha, ids.bravo, ids.charlie] } } });
    const page = await extensity.openPopup();
    const work = popup.profiles(page).filter({ hasText: 'Work' });
    await expect(work.locator('i.fa-check')).toBeVisible();

    await popup.row(page, ALPHA).click();
    await expect(work.locator('i.fa-check')).toBeHidden();
  });

  test('toggling an extension clears the active profile for the next opening too', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { activeProfile: 'Work', profiles: { Work: [ids.alpha, ids.bravo, ids.charlie] } } });
    let page = await extensity.openPopup();
    await popup.row(page, ALPHA).click();
    await expect(popup.profiles(page).locator('i.fa-check')).toBeHidden();
    await page.close();

    page = await extensity.openPopup();
    await expect(popup.profiles(page)).toHaveText(['Work']);
    await expect(popup.profiles(page).locator('i.fa-check')).toBeHidden();
    expect(await extensity.storage()).not.toHaveProperty('activeProfile');
  });

  test('lists non-empty reserved profiles first when showReserved is on', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({
      sync: {
        showReserved: true,
        profiles: { Work: [], __favorites: [ids.bravo], __always_on: [ids.alpha] },
      },
    });
    const page = await extensity.openPopup();
    await expect(popup.profiles(page).locator('span')).toHaveText(['Always On', 'Favorites', 'Work']);
  });

  test('lists profiles in the order stored for them, after Always On and Favorites', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({
      sync: {
        showReserved: true,
        profiles: { Zulu: [], Home: [], alpha: [], Work: [], __favorites: [ids.bravo], __always_on: [ids.alpha] },
        // Gone was removed since; Zulu and alpha were never given a place, so they follow alphabetically.
        profileOrder: ['Work', 'Gone', 'Home'],
      },
    });
    const page = await extensity.openPopup();
    await expect(popup.profiles(page).locator('span')).toHaveText(['Always On', 'Favorites', 'Work', 'Home', 'alpha', 'Zulu']);
  });

  test('lists favorites in their own section', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: { __favorites: [ids.bravo] } } });
    const page = await extensity.openPopup();

    const favorites = page.locator('#content > section').filter({ has: page.locator('h1', { hasText: 'Favorites' }) });
    await expect(favorites.locator('li.extension > span')).toHaveText([BRAVO]);
    await expect(popup.row(page, BRAVO)).toHaveCount(2); // still listed under Extensions too
  });

  test('activating a profile ignores extensions that are no longer installed', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: { Work: ['notinstalledaaaaaaaaaaaaaaaaaaaa', ids.bravo] } } });
    const page = await extensity.openPopup();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await popup.profiles(page).filter({ hasText: 'Work' }).click();
    await expect.poll(() => extensity.enabledState()).toEqual({ alpha: false, bravo: true, charlie: false });
    expect(errors).toEqual([]);
  });

  test('switching profiles moves the active marker', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: { Play: [ids.bravo], Work: [ids.alpha] } } });
    const page = await extensity.openPopup();
    const check = (name: string) => popup.profiles(page).filter({ hasText: name }).locator('i.fa-check');

    await popup.profiles(page).filter({ hasText: 'Work' }).click();
    await expect(check('Work')).toBeVisible();
    await expect(check('Play')).toBeHidden();

    await popup.profiles(page).filter({ hasText: 'Play' }).click();
    await expect(check('Play')).toBeVisible();
    await expect(check('Work')).toBeHidden();
    await expect.poll(() => extensity.enabledState()).toEqual({ alpha: false, bravo: true, charlie: false });
    await expect.poll(async () => (await extensity.storage()).activeProfile).toBe('Play');
  });

  test('prunes long profile names', async ({ extensity }) => {
    const long = 'A profile name that is much longer than thirty characters';
    await extensity.seed({ sync: { profiles: { [long]: [] } } });
    const page = await extensity.openPopup();
    const text = await popup.profiles(page).locator('span').innerText();
    expect(text.trim()).toMatch(/^A profile name that is much\.\.\.$/);
  });
});

test.describe('popup: display options', () => {
  test('hides the header and search box when turned off', async ({ extensity }) => {
    await extensity.seed({ sync: { showHeader: false, searchBox: false } });
    const page = await extensity.openPopup();
    await expect(popup.rowNames(page)).toHaveText(ALL_NAMES);
    await expect(page.locator('#header a.switch')).toHaveCount(0);
    await expect(page.locator('#search input')).toHaveCount(0);
  });

  test('enabledFirst lists enabled extensions before disabled ones', async ({ extensity }) => {
    await extensity.setEnabled('alpha', false);
    await extensity.seed({ sync: { enabledFirst: true } });
    const page = await extensity.openPopup();
    await expect(popup.rowNames(page)).toHaveText([BRAVO, CHARLIE, ALPHA]);
  });

  test('groupApps off shows a single mixed list', async ({ extensity }) => {
    await extensity.seed({ sync: { groupApps: false } });
    const page = await extensity.openPopup();
    await expect(page.locator('#content h1:visible')).toHaveText(['Extensions & Apps']);
    await expect(popup.rowNames(page)).toHaveText(ALL_NAMES);
  });

  test('showOptions off hides the options gear', async ({ extensity }) => {
    await extensity.seed({ sync: { showOptions: false } });
    const page = await extensity.openPopup();
    await expect(popup.row(page, CHARLIE)).toBeVisible();
    await expect(popup.row(page, CHARLIE).locator('i.fa-gear')).toBeHidden();
  });

  for (const [scheme, background] of [['light', 'rgb(255, 255, 255)'], ['dark', 'rgb(51, 51, 51)']] as const) {
    test(`follows the system ${scheme} color scheme`, async ({ extensity }) => {
      const page = await extensity.openPopup();
      await page.emulateMedia({ colorScheme: scheme });
      await expect(page.locator('body')).toHaveCSS('background-color', background);
    });
  }
});

test.describe('popup: loading', () => {
  /** Open the popup with `init` run before its scripts, to fake or record chrome.* calls. */
  async function openPopupWith(extensity: Extensity, init: () => void): Promise<Page> {
    const page = await extensity.context.newPage();
    await page.addInitScript(init);
    await page.goto(extensity.url('index.html'));
    return page;
  }

  test('lists another extension that is also named Extensity', async ({ extensity }) => {
    const page = await openPopupWith(extensity, () => {
      const getAll = chrome.management.getAll.bind(chrome.management);
      (chrome.management as any).getAll = (cb: (items: unknown[]) => void) => getAll((items) => cb([...items, {
        id: 'impostor', name: 'Extensity', type: 'extension', isApp: false, enabled: true, mayDisable: true, installType: 'normal',
      }]));
    });
    await waitForPageReady(page);
    await expect(popup.rowNames(page)).toHaveText(['Extensity', ...ALL_NAMES]);
  });

  test('shortens long names at a word, or mid-word when there is no earlier one', async ({ extensity }) => {
    const page = await openPopupWith(extensity, () => {
      const fake = (id: string, name: string) => ({ id, name, type: 'extension', isApp: false, enabled: true, mayDisable: true, installType: 'normal' });
      (chrome.management as any).getAll = (cb: (items: unknown[]) => void) => cb([
        fake('a', 'An extension with a very long name that goes on and on'),
        fake('b', 'Z'.repeat(50)),
      ]);
    });
    await page.waitForFunction(() => !document.body.classList.contains('loading'));
    await expect(popup.rowNames(page)).toHaveText(['An extension with a very long name that...', 'Z'.repeat(40) + '...']);
    // The whole name is a tooltip.
    await expect(popup.rowNames(page).first()).toHaveAttribute('title', 'An extension with a very long name that goes on and on');
  });

  test('a profile without extensions is marked as empty', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: { Nothing: [], Work: [ids.alpha] } } });
    const page = await extensity.openPopup();
    await expect(popup.profiles(page).filter({ hasText: 'Nothing' }).locator('em')).toHaveText('empty');
    await expect(popup.profiles(page).filter({ hasText: 'Work' }).locator('em')).toHaveCount(0);
  });

  test('a shortened profile name has the whole name as a tooltip', async ({ extensity }) => {
    const name = 'Home browsing and shopping on weekends';
    await extensity.seed({ sync: { showReserved: true, profiles: { [name]: [], __favorites: ['x'] } } });
    const page = await extensity.openPopup();
    await expect(popup.profiles(page).locator('span')).toHaveText(['Favorites', 'Home browsing and shopping on...']);
    await expect(popup.profiles(page).locator('span').nth(0)).toHaveAttribute('title', 'Favorites');
    await expect(popup.profiles(page).locator('span').nth(1)).toHaveAttribute('title', name);
  });

  test('picks an icon sharp enough for a high-density screen', async ({ extensity }) => {
    const page = await openPopupWith(extensity, () => {
      const fake = (id: string, sizes: number[]) => ({
        id, name: id, type: 'extension', isApp: false, enabled: true, mayDisable: true, installType: 'normal',
        icons: sizes.map((size) => ({ size, url: `chrome://extension-icon/${id}/${size}/0` })),
      });
      (chrome.management as any).getAll = (cb: (items: unknown[]) => void) => cb([
        fake('a-all-sizes', [128, 16, 48]), // the smallest that is at least 32
        fake('b-only-small', [16, 24]), // nothing big enough: the largest
        fake('c-only-large', [128]),
      ]);
    });
    await page.waitForFunction(() => !document.body.classList.contains('loading'));
    const sources = await popup.rows(page).locator('img').evaluateAll((all) => all.map((img) => img.getAttribute('src')!.split('/')[4]));
    expect(sources).toEqual(['48', '24', '128']);
  });

  test('reads sync storage once, and local storage only when the profiles live there', async ({ extensity }) => {
    const record = () => {
      const reads: string[] = [];
      (window as any).reads = reads;
      for (const area of ['sync', 'local']) {
        const storage = chrome.storage[area];
        const get = storage.get.bind(storage);
        storage.get = (keys: unknown, callback?: unknown) => {
          if (typeof callback === 'function') reads.push(area); // the page's reads; the helpers use promises
          return get(keys, callback);
        };
      }
    };
    const reads = (page: Page) => page.evaluate(() => (window as any).reads as string[]);
    const ids = await extensity.ids();

    await extensity.seed({ sync: { profiles: { Work: [ids.alpha] }, showHeader: false, activeProfile: 'Work' } });
    let page = await openPopupWith(extensity, record);
    await waitForPageReady(page);
    await expect(popup.profiles(page)).toHaveText(['Work']);
    await expect(page.locator('#header')).toHaveCount(0);
    expect(await reads(page)).toEqual(['sync']);

    await extensity.seed({ sync: { localProfiles: true }, local: { profiles: { Home: [ids.bravo] } } });
    page = await openPopupWith(extensity, record);
    await waitForPageReady(page);
    await expect(popup.profiles(page)).toHaveText(['Home']);
    expect(await reads(page)).toEqual(['sync', 'local']);
  });

  test('keeps the list hidden until everything has loaded, instead of showing it empty', async ({ extensity }) => {
    const page = await openPopupWith(extensity, () => {
      const getAll = chrome.management.getAll.bind(chrome.management);
      (chrome.management as any).getAll = (cb: (items: unknown[]) => void) => { (window as any).answer = () => getAll(cb); };
    });
    await page.waitForFunction(() => !!window.vm && !!(window as any).answer);
    await expect(page.locator('#header')).toBeVisible();
    await expect(page.locator('#content')).toBeHidden();

    await page.evaluate(() => (window as any).answer());
    await expect(popup.rowNames(page)).toHaveText(ALL_NAMES);
    await expect(page.locator('#content .empty')).toBeHidden();
  });

  test('shows what it has when an answer never comes', async ({ extensity }) => {
    const page = await openPopupWith(extensity, () => {
      // The platform is only asked for when there is an app to show.
      const getAll = chrome.management.getAll.bind(chrome.management);
      (chrome.management as any).getAll = (cb: (items: unknown[]) => void) => getAll((items) => cb([...items, {
        id: 'hosted', name: 'Fake Hosted App', type: 'hosted_app', isApp: true, enabled: true, mayDisable: true, installType: 'normal', appLaunchUrl: 'https://example.com/',
      }]));
      (chrome.runtime as any).getPlatformInfo = () => { (window as any).asked = true; };
    });
    await expect(popup.rowNames(page)).toHaveText(ALL_NAMES);
    expect(await page.evaluate(() => (window as any).asked)).toBe(true);
  });

  test('the master switch waits for the stored list of what it switched off', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.setEnabled('alpha', false);
    await extensity.seed({ sync: { toggled: [ids.alpha] } }); // the switch is off, with Alpha to switch back on
    const page = await openPopupWith(extensity, () => {
      const get = chrome.storage.sync.get.bind(chrome.storage.sync);
      chrome.storage.sync.get = (keys: unknown, callback?: unknown) => {
        if (typeof callback !== 'function') return get(keys); // the helpers' own reads
        (window as any).answer = () => get(keys, callback);
      };
    });
    // Shown after a second, with the extensions and nothing from storage.
    await expect(popup.rowNames(page)).toHaveText(ALL_NAMES);
    await expect(popup.switchIcon(page)).toHaveClass(/fa-toggle-on/);

    await page.locator('#header a.switch').click(); // too early to know which way to go
    await expect(popup.switchIcon(page)).toHaveClass(/fa-toggle-on/);
    expect(await page.evaluate(() => window.vm.switch.toggled())).toEqual([]);
    expect(await extensity.enabledState()).toEqual({ alpha: false, bravo: true, charlie: true });

    await page.evaluate(() => (window as any).answer());
    await expect(popup.switchIcon(page)).toHaveClass(/fa-toggle-off/);
    await page.locator('#header a.switch').click();
    await expect.poll(() => extensity.enabledState()).toEqual({ alpha: true, bravo: true, charlie: true });
    await expect.poll(async () => (await extensity.storage()).toggled).toEqual([]);
  });

  test('while the extensions are on their way, it does not say there are none and the master switch waits', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.setEnabled('alpha', false);
    await extensity.setEnabled('bravo', false);
    await extensity.seed({ sync: { toggled: [ids.alpha, ids.bravo] } });
    const page = await openPopupWith(extensity, () => {
      const getAll = chrome.management.getAll.bind(chrome.management);
      (chrome.management as any).getAll = (cb: (items: unknown[]) => void) => { (window as any).answer = () => getAll(cb); };
    });
    await page.waitForFunction(() => !document.body.classList.contains('loading')); // after a second
    await expect(page.locator('#content .empty')).toBeHidden();
    await expect(popup.switchIcon(page)).toHaveClass(/fa-toggle-off/);

    await page.locator('#header a.switch').click(); // nothing to switch back on yet
    await expect(popup.switchIcon(page)).toHaveClass(/fa-toggle-off/);
    expect((await extensity.storage()).toggled).toEqual([ids.alpha, ids.bravo]);

    await page.evaluate(() => (window as any).answer());
    await expect(popup.rowNames(page)).toHaveText(ALL_NAMES);
    await page.locator('#header a.switch').click();
    await expect.poll(() => extensity.enabledState()).toEqual({ alpha: true, bravo: true, charlie: true });
    await expect.poll(async () => (await extensity.storage()).toggled).toEqual([]);
  });

  test('does not ask for the platform when there are no apps', async ({ extensity }) => {
    const page = await openPopupWith(extensity, () => {
      (chrome.runtime as any).getPlatformInfo = () => { (window as any).asked = true; };
    });
    await waitForPageReady(page);
    await expect(popup.rowNames(page)).toHaveText(ALL_NAMES);
    expect(await page.evaluate(() => (window as any).asked)).toBeUndefined();
  });
});

test.describe('popup: keyboard', () => {
  const focusedText = (page: Page) => page.evaluate(() => document.activeElement!.textContent!.trim());

  test('Tab goes from the search box into the list, and Enter or Space toggles the focused row', async ({ extensity }) => {
    const page = await extensity.openPopup();
    await expect(page.locator('#search input')).toBeFocused();

    await page.keyboard.press('Tab');
    await expect(popup.row(page, ALPHA)).toBeFocused();
    await expect(popup.row(page, ALPHA)).toHaveCSS('outline-style', 'solid'); // visible focus

    await page.keyboard.press('Enter');
    await expect(popup.row(page, ALPHA)).toHaveClass(/disabled/);
    await expect.poll(() => extensity.isEnabled('alpha')).toBe(false);

    await page.keyboard.press('Space');
    await expect(popup.row(page, ALPHA)).not.toHaveClass(/disabled/);
    await expect.poll(() => extensity.isEnabled('alpha')).toBe(true);
  });

  test('arrow keys move through profiles and extensions, and back up to the search box', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: { Work: [ids.alpha] } } });
    const page = await extensity.openPopup();

    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('ArrowDown');
      seen.push(await focusedText(page));
    }
    expect(seen).toEqual(['Work', ...ALL_NAMES]);
    await page.keyboard.press('ArrowDown'); // the last row: stays there
    expect(await focusedText(page)).toBe(CHARLIE);

    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowUp');
    await expect(page.locator('#search input')).toBeFocused();
  });

  test('header links show where the keyboard focus is', async ({ extensity }) => {
    const page = await extensity.openPopup();
    await page.keyboard.press('Shift+Tab'); // from the search box back to the master switch
    const link = page.locator('#header a.switch');
    await expect(link).toBeFocused();
    await expect(link).toHaveCSS('outline-style', 'solid');
  });

  test('Enter on a focused profile activates it', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: { Work: [ids.alpha] } } });
    const page = await extensity.openPopup();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect.poll(() => extensity.enabledState()).toEqual({ alpha: true, bravo: false, charlie: false });
  });

  test('a key that is held down acts once', async ({ extensity }) => {
    const page = await extensity.openPopup();
    await popup.row(page, ALPHA).focus();
    await page.keyboard.down('Enter');
    await page.keyboard.down('Enter'); // what the keyboard sends while the key stays down
    await page.keyboard.up('Enter');
    await expect(popup.row(page, ALPHA)).toHaveClass(/disabled/);

    await page.locator('#search input').fill('brav');
    await page.locator('#search input').focus();
    await page.keyboard.down('Enter');
    await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    await expect(popup.row(page, BRAVO)).toHaveClass(/disabled/);
    await expect.poll(() => extensity.enabledState()).toEqual({ alpha: false, bravo: false, charlie: true });
  });

  test('keys pressed while an input method is composing text are left to it', async ({ extensity }) => {
    const page = await extensity.openPopup();
    const search = page.locator('#search input');
    await search.fill('brav');
    await expect(popup.rowNames(page)).toHaveText([BRAVO]);
    // Playwright can't run an input method. This is the event Chrome sends for a key pressed in one;
    // the result is false if the page handled the key.
    const press = (key: string) => search.evaluate((input, k) =>
      input.dispatchEvent(new KeyboardEvent('keydown', { key: k, isComposing: true, bubbles: true, cancelable: true })), key);

    expect(await press('Enter')).toBe(true); // would pick a suggestion
    expect(await press('ArrowDown')).toBe(true); // would move through the suggestions
    await expect(search).toBeFocused();
    await expect(popup.row(page, BRAVO)).not.toHaveClass(/disabled/);
    expect(await extensity.isEnabled('bravo')).toBe(true);

    await page.keyboard.press('Enter'); // the same key outside a composition
    await expect(popup.row(page, BRAVO)).toHaveClass(/disabled/);
  });

  test('the options icon can be reached and opened without toggling its row', async ({ extensity }) => {
    const page = await extensity.openPopup();
    const gear = popup.row(page, CHARLIE).locator('i.fa-gear'); // Charlie is the fixture with an options page
    await gear.focus();
    const [options] = await Promise.all([extensity.context.waitForEvent('page'), page.keyboard.press('Enter')]);
    expect(options.url()).toContain('options.html');
    expect(await extensity.isEnabled('charlie')).toBe(true);
  });
});

test.describe('popup: screen readers', () => {
  test('rows are switches that say whether the extension is on', async ({ extensity }) => {
    await extensity.setEnabled('bravo', false);
    const page = await extensity.openPopup();
    const alpha = page.getByRole('switch', { name: ALPHA, exact: true });
    const bravo = page.getByRole('switch', { name: BRAVO, exact: true });
    await expect(alpha).toHaveAttribute('aria-checked', 'true');
    await expect(alpha).toHaveAccessibleDescription('Development');
    await expect(alpha.locator('.fa-toggle-on')).toBeVisible();
    await expect(bravo).toHaveAttribute('aria-checked', 'false');
    await expect(bravo.locator('.fa-toggle-off')).toBeVisible();
    await expect(bravo).toHaveAccessibleDescription('Development');

    await bravo.click();
    await expect(bravo).toHaveAttribute('aria-checked', 'true');
    await expect(bravo.locator('.fa-toggle-on')).toBeVisible();
    await expect(bravo.locator('.fa-toggle-off')).toHaveCount(0);
  });

  test('the header controls, the master switch and the search box have names', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { activeProfile: 'Work', profiles: { Home: [], Work: [ids.alpha] } } });
    const page = await extensity.openPopup();
    expect(await page.evaluate(() => document.documentElement.lang)).toBe('en');
    for (const name of ['Support Extensity', 'Chrome Extensions', 'Profiles', 'Extensity options']) {
      await expect(page.getByRole('link', { name, exact: true })).toBeVisible();
    }
    await expect(page.getByRole('textbox', { name: 'Search extensions' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Work', pressed: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Home', pressed: false })).toBeVisible();

    const master = page.getByRole('switch', { name: 'Extensions', exact: true });
    await expect(master).toHaveAttribute('aria-checked', 'true');
    await master.click();
    await expect(master).toHaveAttribute('aria-checked', 'false');
  });
});

// Chrome Apps can't be loaded as fixtures, so these tests fake what chrome.management reports and
// record the calls a click makes instead of letting them through.
test.describe('popup: apps', () => {
  const HOSTED = 'Fake Hosted App';
  const PACKAGED = 'Fake Packaged App';
  const HOSTED_URL = 'https://example.com/hosted';

  async function openPopupWithApps(extensity: Extensity, os: string): Promise<Page> {
    const page = await extensity.context.newPage();
    await page.addInitScript(({ os, apps }) => {
      const calls: string[] = [];
      (window as any).calls = calls;
      const getAll = chrome.management.getAll.bind(chrome.management);
      (chrome.management as any).getAll = (cb: (items: unknown[]) => void) => getAll((items) => cb([...items, ...apps]));
      (chrome.runtime as any).getPlatformInfo = (cb: (info: { os: string }) => void) => cb({ os });
      (chrome.management as any).launchApp = (id: string, cb?: () => void) => { calls.push(`launchApp ${id}`); if (cb) cb(); };
      (chrome.tabs as any).create = (props: { url: string }) => { calls.push(`tab ${props.url}`); };
      window.close = () => { calls.push('close'); };
    }, {
      os,
      apps: [
        { id: 'hosted', name: HOSTED, type: 'hosted_app', isApp: true, enabled: true, mayDisable: true, installType: 'normal', appLaunchUrl: HOSTED_URL },
        { id: 'packaged', name: PACKAGED, type: 'packaged_app', isApp: true, enabled: true, mayDisable: true, installType: 'normal' },
      ],
    });
    await page.goto(extensity.url('index.html'));
    await waitForPageReady(page);
    return page;
  }
  const apps = (page: Page) => page.locator('#content li.app > span');
  const calls = (page: Page) => page.evaluate(() => (window as any).calls as string[]);

  test('outside ChromeOS, only hosted apps are listed and they open in a tab', async ({ extensity }) => {
    const page = await openPopupWithApps(extensity, 'mac');
    await expect(apps(page)).toHaveText([HOSTED]);

    await apps(page).click();
    expect(await calls(page)).toEqual([`tab ${HOSTED_URL}`, 'close']);
  });

  test('outside ChromeOS, the ungrouped list leaves out packaged apps too', async ({ extensity }) => {
    await extensity.seed({ sync: { groupApps: false } });
    const page = await openPopupWithApps(extensity, 'linux');
    await expect(apps(page)).toHaveText([HOSTED]);
    await expect(popup.rowNames(page)).toHaveText(ALL_NAMES);
  });

  test('on ChromeOS, every app is listed and launched through chrome.management', async ({ extensity }) => {
    const page = await openPopupWithApps(extensity, 'cros');
    await expect(apps(page)).toHaveText([HOSTED, PACKAGED]);

    await apps(page).filter({ hasText: PACKAGED }).click();
    expect(await calls(page)).toEqual(['launchApp packaged', 'close']);
  });
});

test.describe('popup: support bar', () => {
  const heart = (page: Page) => page.locator('#header a#support');
  const bar = (page: Page) => page.locator('#support-bar');

  test('the heart opens a bar to share, rate and tip, and closes it again', async ({ extensity }) => {
    const page = await extensity.openPopup();
    await expect(bar(page)).toBeHidden();
    await expect(heart(page)).toHaveAttribute('aria-expanded', 'false');

    await heart(page).click();
    await expect(bar(page)).toBeVisible();
    await expect(heart(page)).toHaveAttribute('aria-expanded', 'true');
    const links = bar(page).locator('a:not(.close)');
    await expect(links).toHaveText(['Share', 'Rate', 'Leave a tip']);
    await expect(links.nth(0)).toHaveAttribute('href', /^https:\/\/x\.com\/intent\/tweet\?/);
    await expect(links.nth(1)).toHaveAttribute('href', /chromewebstore\.google\.com\/.*\/reviews$/);
    await expect(links.nth(2)).toHaveAttribute('href', 'https://ko-fi.com/sergiokas');

    await heart(page).click();
    await expect(bar(page)).toBeHidden();
  });

  test('the close button hides the bar', async ({ extensity }) => {
    const page = await extensity.openPopup();
    await heart(page).click();
    await bar(page).locator('a.close').click();
    await expect(bar(page)).toBeHidden();
  });

  test('closes after following a link, which opens in a new tab', async ({ extensity }) => {
    const page = await extensity.openPopup();
    // Answered locally, so the test doesn't reach Ko-fi.
    await extensity.context.route('https://ko-fi.com/**', (route) => route.fulfill({ body: '' }));
    await heart(page).click();
    const [tab] = await Promise.all([
      extensity.context.waitForEvent('page'),
      bar(page).getByText('Leave a tip').click(),
    ]);
    await expect(tab).toHaveURL('https://ko-fi.com/sergiokas');
    await expect(bar(page)).toBeHidden();
  });
});
