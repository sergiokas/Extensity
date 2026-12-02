import { test, expect, popup, FIXTURES, ALL_NAMES } from './fixtures';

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
});

test.describe('popup: search', () => {
  test('filters the list case-insensitively', async ({ extensity }) => {
    const page = await extensity.openPopup();
    await page.locator('#search input').pressSequentially('BRA');
    await expect(popup.rowNames(page)).toHaveText([BRAVO]);

    await page.locator('#search input').clear();
    await page.locator('#search input').press('Backspace'); // value binding updates on keyup
    await expect(popup.rowNames(page)).toHaveText(ALL_NAMES);
  });

  test('shows an empty state when nothing matches', async ({ extensity }) => {
    const page = await extensity.openPopup();
    await page.locator('#search input').pressSequentially('no-such-extension');
    await expect(popup.rows(page)).toHaveCount(0);
    await expect(page.getByText('No Extensions or Apps found.')).toBeVisible();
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
});

test.describe('popup: profiles', () => {
  test('hides the Profiles section when there are none', async ({ extensity }) => {
    const page = await extensity.openPopup();
    await expect(page.locator('section#profiles h1')).toHaveCount(0);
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

  test('KNOWN BUG: cleared active profile is not persisted', async ({ extensity }) => {
    // unsetProfile() sets activeProfile to undefined; chrome.storage.sync.set({activeProfile: undefined})
    // is a no-op, so the next popup opening shows the old profile as active again.
    // Remove test.fail() once fixed (e.g. persistable removes the key for undefined values).
    test.fail();
    const ids = await extensity.ids();
    await extensity.seed({ sync: { activeProfile: 'Work', profiles: { Work: [ids.alpha, ids.bravo, ids.charlie] } } });
    let page = await extensity.openPopup();
    await popup.row(page, ALPHA).click();
    await expect(popup.profiles(page).locator('i.fa-check')).toBeHidden();
    await page.close();

    page = await extensity.openPopup();
    await expect(popup.profiles(page)).toHaveText(['Work']);
    await expect.poll(async () => (await extensity.storage()).activeProfile, { timeout: 1_000 }).toBeUndefined();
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
    await expect(popup.profiles(page)).toHaveText(['Always On', 'Favorites', 'Work']);
  });

  test('lists favorites in their own section', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: { __favorites: [ids.bravo] } } });
    const page = await extensity.openPopup();

    const favorites = page.locator('#content > section').filter({ has: page.locator('h1', { hasText: 'Favorites' }) });
    await expect(favorites.locator('li.extension > span')).toHaveText([BRAVO]);
    await expect(popup.row(page, BRAVO)).toHaveCount(2); // still listed under Extensions too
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
