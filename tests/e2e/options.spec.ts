import type { Page } from '@playwright/test';
import { test, expect, popup, failStorageCalls, waitForPageReady, ALL_NAMES, type Extensity } from './fixtures';

const DEFAULTS = {
  showHeader: true,
  searchBox: true,
  appsFirst: false, // before groupApps: it can only be changed while grouping is on
  groupApps: true,
  enabledFirst: false,
  showOptions: true,
  showReserved: false,
  keepAlwaysOn: false,
};

/** The options about apps are only shown when there are apps, and Chrome Apps can't be loaded as fixtures. */
async function openOptionsWithAnApp(extensity: Extensity): Promise<Page> {
  const page = await extensity.context.newPage();
  await page.addInitScript(() => {
    const getAll = chrome.management.getAll.bind(chrome.management);
    (chrome.management as any).getAll = (cb: (items: unknown[]) => void) => getAll((items) => cb([...items, {
      id: 'hosted', name: 'Fake Hosted App', type: 'hosted_app', isApp: true, enabled: true, mayDisable: true, installType: 'normal', appLaunchUrl: 'https://example.com/',
    }]));
  });
  await page.goto(extensity.url('options.html'));
  await waitForPageReady(page);
  return page;
}

test.describe('options page', () => {
  test('shows the default values on a fresh install', async ({ extensity }) => {
    const page = await openOptionsWithAnApp(extensity);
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
    const page = await openOptionsWithAnApp(extensity);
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
    await page.locator('label[for=enabledFirst]').click();
    await expect(page.locator('#enabledFirst')).toBeChecked();
  });

  test('the options about apps are only shown when there are apps', async ({ extensity }) => {
    const without = await extensity.openOptions();
    await expect(without.locator('#showOptions')).toBeVisible();
    await expect(without.locator('#groupApps, #appsFirst')).toHaveCount(0);
    // Saving still writes them, with the values they had.
    await without.locator('#save').click();
    await expect.poll(() => extensity.storage()).toEqual(DEFAULTS);

    const withApp = await openOptionsWithAnApp(extensity);
    await expect(withApp.locator('#groupApps')).toBeVisible();
    await expect(withApp.locator('#appsFirst')).toBeVisible();
  });

  test('"Show Apps first when grouped" is switched off while apps are not grouped', async ({ extensity }) => {
    const page = await openOptionsWithAnApp(extensity);
    await expect(page.locator('#appsFirst')).toBeEnabled();
    await page.locator('#groupApps').uncheck();
    await expect(page.locator('#appsFirst')).toBeDisabled();
    await page.locator('#groupApps').check();
    await expect(page.locator('#appsFirst')).toBeEnabled();
  });

  test('says when there are unsaved changes, and asks before leaving with them', async ({ extensity }) => {
    const page = await extensity.openOptions();
    const asked: string[] = [];
    page.on('dialog', (dialog) => { asked.push(dialog.type()); dialog.dismiss(); }); // stay on the page
    await expect(page.locator('#unsaved')).toBeHidden();

    await page.locator('#searchBox').uncheck();
    await expect(page.locator('#unsaved')).toContainText('You have unsaved changes.');
    await page.locator('#menu a', { hasText: 'Profiles' }).click();
    await expect.poll(() => asked).toEqual(['beforeunload']);
    await expect(page).toHaveURL(extensity.url('options.html'));

    await page.locator('#searchBox').check(); // back to what is stored
    await expect(page.locator('#unsaved')).toBeHidden();

    await page.locator('#showHeader').uncheck();
    await page.locator('#save').click();
    await expect(page.locator('#save-result')).toHaveClass('visible');
    await expect(page.locator('#unsaved')).toBeHidden();
    await page.locator('#menu a', { hasText: 'Profiles' }).click();
    await expect(page).toHaveURL(extensity.url('profiles.html'));
    expect(asked).toEqual(['beforeunload']); // not asked again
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

test.describe('options page: storage safety', () => {
  const STORED = { ...DEFAULTS, showHeader: false, enabledFirst: true };
  const loadError = (page: Page) => page.locator('#load-error');
  const saveError = (page: Page) => page.locator('#save-error');

  /** Click Save and answer the confirmation it is expected to ask for. */
  async function saveAnswering(page: Page, accept: boolean) {
    const dialog = page.waitForEvent('dialog');
    const click = page.locator('#save').click();
    const asked = await dialog;
    expect(asked.message()).toContain("couldn't be loaded");
    await (accept ? asked.accept() : asked.dismiss());
    await click;
  }

  test('a failed read is explained, and Save asks before replacing the stored options', async ({ extensity }) => {
    await extensity.seed({ sync: STORED });
    const page = await extensity.openOptions([{ area: 'sync', method: 'get', key: 'showHeader' }]);

    await expect(loadError(page)).toContainText("Your options couldn't be loaded.");
    await expect(loadError(page)).toContainText('simulated sync.get failure');
    await expect(loadError(page)).toContainText('default options, not yours');
    await expect(page.locator('#showHeader')).toBeChecked(); // the default, not the stored value

    await saveAnswering(page, false);
    await expect(page.locator('#save-result')).not.toHaveClass('visible');
    expect(await extensity.storage()).toEqual(STORED);

    await page.locator('#searchBox').uncheck();
    await saveAnswering(page, true);
    await expect(page.locator('#save-result')).toHaveClass('visible');
    await expect(page.locator('#messages')).toBeHidden();
    await expect.poll(() => extensity.storage()).toEqual({ ...DEFAULTS, searchBox: false });
  });

  test('Try again loads the stored options after a failed read', async ({ extensity }) => {
    await extensity.seed({ sync: { showHeader: false } });
    const page = await extensity.openOptions([{ area: 'sync', method: 'get', key: 'showHeader', times: 1 }]);
    await expect(loadError(page)).toBeVisible();
    await page.locator('#enabledFirst').check(); // an unsaved change

    await page.locator('#retry').click();

    await expect(page.locator('#messages')).toBeHidden();
    await expect(page.locator('#showHeader')).not.toBeChecked(); // what is stored
    await expect(page.locator('#enabledFirst')).not.toBeChecked(); // not stored: back to its default
    await page.locator('#save').click(); // no confirmation now
    await expect(page.locator('#save-result')).toHaveClass('visible');
    await expect.poll(() => extensity.storage()).toEqual({ ...DEFAULTS, showHeader: false });
  });

  test('a failed save says so and does not confirm', async ({ extensity }) => {
    await extensity.seed({ sync: STORED });
    const page = await extensity.openOptions([{ area: 'sync', method: 'set', key: 'showHeader', times: 1 }]);
    await page.locator('#searchBox').uncheck();
    await page.locator('#save').click();

    await expect(saveError(page)).toContainText("Your options couldn't be saved.");
    await expect(saveError(page)).toContainText('simulated sync.set failure');
    await expect(page.locator('#save-result')).not.toHaveClass('visible');
    expect(await extensity.storage()).toEqual(STORED);

    await page.locator('#save').click(); // works this time
    await expect(page.locator('#save-result')).toHaveClass('visible');
    await expect(page.locator('#messages')).toBeHidden();
    await expect.poll(() => extensity.storage()).toEqual({ ...STORED, searchBox: false });
  });

  test('Save stays off until the options have loaded', async ({ extensity }) => {
    await extensity.seed({ sync: STORED });
    const page = await extensity.context.newPage();
    await failStorageCalls(page, [{ area: 'sync', method: 'get', key: 'showHeader', hang: true }]);
    await page.goto(extensity.url('options.html'));
    await page.waitForFunction(() => !!window.vm);

    await expect(page.locator('#save')).toBeDisabled();
    expect(await page.evaluate(() => new Promise((resolve) => window.vm.options.save(resolve)))).toEqual({ reason: 'loading' });
    expect(await extensity.storage()).toEqual(STORED);
  });
});
