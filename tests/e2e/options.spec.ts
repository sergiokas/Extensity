import { test, expect, popup, waitForPageReady, ALL_NAMES } from './fixtures';

const DEFAULTS = {
  showHeader: true,
  searchBox: true,
  groupApps: true,
  appsFirst: false,
  enabledFirst: false,
  showOptions: true,
  showReserved: false,
  keepAlwaysOn: false,
};

test.describe('options page', () => {
  test('shows the default values on a fresh install', async ({ extensity }) => {
    const page = await extensity.openOptions();
    for (const [id, checked] of Object.entries(DEFAULTS)) {
      await expect(page.locator(`#${id}`), id).toBeChecked({ checked });
    }
  });

  test('Save writes every option to sync storage and confirms', async ({ extensity }) => {
    const page = await extensity.openOptions();
    await page.locator('#showHeader').uncheck();
    await page.locator('#enabledFirst').check();
    await page.locator('#save').click();

    await expect(page.locator('#save-result')).toHaveClass('visible');
    await expect.poll(() => extensity.storage()).toEqual({ ...DEFAULTS, showHeader: false, enabledFirst: true });

    await page.reload();
    await waitForPageReady(page);
    await expect(page.locator('#showHeader')).not.toBeChecked();
    await expect(page.locator('#enabledFirst')).toBeChecked();
  });

  test('changes are discarded unless saved', async ({ extensity }) => {
    const page = await extensity.openOptions();
    await page.locator('#searchBox').uncheck();
    await page.reload();
    await waitForPageReady(page);
    await expect(page.locator('#searchBox')).toBeChecked();
    expect(await extensity.storage()).toEqual({});
  });

  test('saved options apply to the popup', async ({ extensity }) => {
    const options = await extensity.openOptions();
    await options.locator('#showHeader').uncheck();
    await options.locator('#save').click();
    await expect(options.locator('#save-result')).toHaveClass('visible');

    const page = await extensity.openPopup();
    await expect(popup.rowNames(page)).toHaveText(ALL_NAMES);
    await expect(page.locator('#header a.switch')).toHaveCount(0);
  });

  test('every option round-trips through Save', async ({ extensity }) => {
    const flipped = Object.fromEntries(Object.entries(DEFAULTS).map(([k, v]) => [k, !v]));
    const page = await extensity.openOptions();
    for (const [id, checked] of Object.entries(flipped)) {
      await page.locator(`#${id}`).setChecked(checked);
    }
    await page.locator('#save').click();
    await expect.poll(() => extensity.storage()).toEqual(flipped);

    await page.reload();
    await waitForPageReady(page);
    for (const [id, checked] of Object.entries(flipped)) {
      await expect(page.locator(`#${id}`), id).toBeChecked({ checked });
    }
  });

  test('clicking an option label toggles its checkbox', async ({ extensity }) => {
    const page = await extensity.openOptions();
    await page.locator('label[for=appsFirst]').click();
    await expect(page.locator('#appsFirst')).toBeChecked();
  });

  test('the menu links to the profiles page and back', async ({ extensity }) => {
    const page = await extensity.openOptions();
    await expect(page.locator('#menu a.selected')).toHaveText('Options');

    await page.locator('#menu a', { hasText: 'Profiles' }).click();
    await expect(page).toHaveURL(extensity.url('profiles.html'));
    await waitForPageReady(page);
    await expect(page.locator('#menu a.selected')).toHaveText('Profiles');

    await page.locator('#menu a', { hasText: 'Options' }).click();
    await expect(page).toHaveURL(extensity.url('options.html'));
  });

  for (const [scheme, background] of [['light', 'rgb(255, 255, 255)'], ['dark', 'rgb(51, 51, 51)']] as const) {
    test(`follows the system ${scheme} color scheme`, async ({ extensity }) => {
      const page = await extensity.openOptions();
      await page.emulateMedia({ colorScheme: scheme });
      await expect(page.locator('body')).toHaveCSS('background-color', background);
    });
  }
});
