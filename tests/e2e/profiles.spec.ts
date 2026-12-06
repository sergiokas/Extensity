import type { Page } from '@playwright/test';
import { test, expect, popup, waitForPageReady, FIXTURES, type FixtureKey } from './fixtures';

const sidebar = {
  reserved: (page: Page, name: 'Always On' | 'Favorites') => page.locator('ul.items').first().locator('li', { hasText: name }),
  profiles: (page: Page) => page.locator('ul.items').nth(1).locator('li:visible'),
  profile: (page: Page, name: string) => page.locator('ul.items').nth(1).locator('li:visible', { hasText: name }),
};
const checkbox = (page: Page, key: FixtureKey) =>
  page.locator('.extensions li label', { hasText: FIXTURES[key] }).locator('input[type=checkbox]');

async function createProfile(page: Page, name: string) {
  await page.locator('#name').fill(name);
  await page.locator('button.add').click();
}

async function expectChecked(page: Page, expected: Record<FixtureKey, boolean>) {
  for (const [key, checked] of Object.entries(expected) as [FixtureKey, boolean][]) {
    await expect(checkbox(page, key), key).toBeChecked({ checked });
  }
}

test.describe('profiles page', () => {
  test('a new profile starts with the currently enabled extensions', async ({ extensity }) => {
    await extensity.setEnabled('bravo', false);
    const page = await extensity.openProfiles();
    await expect(page.locator('.extensions input[type=checkbox]')).toHaveCount(0); // nothing selected yet

    await createProfile(page, 'Work');

    await expect(sidebar.profile(page, 'Work')).toHaveClass(/active/);
    await expect(page.locator('#name')).toHaveValue('');
    await expectChecked(page, { alpha: true, bravo: false, charlie: true });
  });

  test('pressing Enter in the name field creates the profile', async ({ extensity }) => {
    const page = await extensity.openProfiles();
    await page.locator('#name').fill('Work');
    await page.locator('#name').press('Enter');
    await expect(sidebar.profiles(page)).toHaveText(['Work']);
  });

  test('Save persists the selection to sync storage', async ({ extensity }) => {
    const ids = await extensity.ids();
    const page = await extensity.openProfiles();
    await createProfile(page, 'Work');
    await checkbox(page, 'charlie').uncheck();
    await page.locator('#save').click();

    await expect(page.locator('#save-result')).toHaveClass('visible');
    const stored = await extensity.storage();
    expect(stored.profiles).toEqual({ Work: [ids.alpha, ids.bravo] });
    expect(stored.localProfiles).toBe(false);
  });

  test('All / None select every extension or none', async ({ extensity }) => {
    const page = await extensity.openProfiles();
    await createProfile(page, 'Work');

    await page.getByRole('link', { name: 'None' }).click();
    await expectChecked(page, { alpha: false, bravo: false, charlie: false });

    await page.getByRole('link', { name: 'All' }).click();
    await expectChecked(page, { alpha: true, bravo: true, charlie: true });
  });

  test('loads saved profiles, sorted, and shows the selected one', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: { work: [ids.alpha], Play: [ids.bravo], __favorites: [ids.charlie] } } });
    const page = await extensity.openProfiles();

    await expect(sidebar.profiles(page)).toHaveText(['Play', 'work']); // case-insensitive, reserved hidden
    await sidebar.profile(page, 'work').click();
    await expectChecked(page, { alpha: true, bravo: false, charlie: false });

    await sidebar.reserved(page, 'Favorites').click();
    await expect(sidebar.reserved(page, 'Favorites')).toHaveClass(/active/);
    await expectChecked(page, { alpha: false, bravo: false, charlie: true });
  });

  test('Always On is created from the enabled extensions on first use', async ({ extensity }) => {
    await extensity.setEnabled('alpha', false);
    const page = await extensity.openProfiles();
    await sidebar.reserved(page, 'Always On').click();

    await expect(sidebar.reserved(page, 'Always On')).toHaveClass(/active/);
    await expect(sidebar.profiles(page)).toHaveCount(0); // reserved profiles stay out of the custom list
    await expectChecked(page, { alpha: false, bravo: true, charlie: true });

    await page.locator('#save').click();
    const ids = await extensity.ids();
    await expect.poll(async () => (await extensity.storage()).profiles).toEqual({ __always_on: [ids.bravo, ids.charlie] });
  });

  test('removing a profile asks for confirmation', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: { Work: [ids.alpha], Play: [ids.bravo] } } });
    const page = await extensity.openProfiles();
    const trash = sidebar.profile(page, 'Work').locator('i.fa-trash-o');

    page.once('dialog', (d) => d.dismiss());
    await trash.click();
    await expect(sidebar.profiles(page)).toHaveText(['Play', 'Work']);

    page.once('dialog', (d) => d.accept());
    await trash.click();
    await expect(sidebar.profiles(page)).toHaveText(['Play']);

    await page.locator('#save').click();
    await expect.poll(async () => (await extensity.storage()).profiles).toEqual({ Play: [ids.bravo] });
  });

  test('falls back to local storage when profiles exceed the sync quota', async ({ extensity }) => {
    const page = await extensity.openProfiles();
    await expect(page.locator('p.quota-error')).toBeHidden();

    const hugeName = 'Huge ' + 'x'.repeat(9000); // > chrome.storage.sync QUOTA_BYTES_PER_ITEM (8192)
    await createProfile(page, hugeName);
    await page.locator('#save').click();

    await expect(page.locator('p.quota-error')).toBeVisible();
    expect(Object.keys((await extensity.storage('local')).profiles)).toEqual([hugeName]);
    const sync = await extensity.storage('sync');
    expect(sync.localProfiles).toBe(true);
    expect(sync.profiles).toBeUndefined();

    await page.reload();
    await waitForPageReady(page);
    await expect(sidebar.profiles(page)).toHaveCount(1); // read back from local storage
  });

  test('saving without changes leaves stored profiles as they were', async ({ extensity }) => {
    const ids = await extensity.ids();
    const profiles = { Work: [ids.alpha, ids.charlie], Play: [ids.bravo], __always_on: [ids.alpha], __favorites: [] };
    await extensity.seed({ sync: { profiles } });
    const page = await extensity.openProfiles();
    await expect(sidebar.profiles(page)).toHaveText(['Play', 'Work']);

    await page.locator('#save').click();
    await expect(page.locator('#save-result')).toHaveClass('visible');
    expect((await extensity.storage()).profiles).toEqual(profiles);
  });

  test('saving without changes keeps profiles that live in local storage', async ({ extensity }) => {
    const ids = await extensity.ids();
    const profiles = { Work: [ids.alpha] };
    await extensity.seed({ sync: { localProfiles: true, profiles: { Old: [ids.bravo] } }, local: { profiles } });
    const page = await extensity.openProfiles();
    await expect(page.locator('p.quota-error')).toBeVisible();
    await expect(sidebar.profiles(page)).toHaveText(['Work']); // the stale sync copy is not read

    await page.locator('#save').click();
    await expect(page.locator('#save-result')).toHaveClass('visible');
    // Small enough for sync again: written there, and the warning goes away.
    const sync = await extensity.storage('sync');
    expect(sync.profiles).toEqual(profiles);
    expect(sync.localProfiles).toBe(false);
    await expect(page.locator('p.quota-error')).toBeHidden();
    expect((await extensity.storage('local')).profiles).toEqual(profiles); // older local copy is left alone
  });

  test('Save drops duplicate extension ids', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: { Work: [ids.alpha, ids.alpha, ids.bravo] } } });
    const page = await extensity.openProfiles();
    await sidebar.profile(page, 'Work').click();
    await page.locator('#save').click();
    await expect.poll(async () => (await extensity.storage()).profiles).toEqual({ Work: [ids.alpha, ids.bravo] });
  });

  test('adding an existing name selects that profile instead of duplicating it', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: { Work: [ids.alpha], Play: [ids.bravo] } } });
    const page = await extensity.openProfiles();
    await createProfile(page, 'Work');

    await expect(sidebar.profiles(page)).toHaveText(['Play', 'Work']);
    await expect(sidebar.profile(page, 'Work')).toHaveClass(/active/);
    await expect(page.locator('#name')).toHaveValue('');
    await expectChecked(page, { alpha: true, bravo: false, charlie: false });
  });

  test('an empty name does not create a profile', async ({ extensity }) => {
    const page = await extensity.openProfiles();
    await page.locator('button.add').click();
    await expect(sidebar.profiles(page)).toHaveCount(0);
    await expect(page.locator('.extensions input[type=checkbox]')).toHaveCount(0); // nothing selected
  });

  test('removing the selected profile selects the first one', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: { Play: [ids.bravo], Work: [ids.alpha] } } });
    const page = await extensity.openProfiles();
    await sidebar.profile(page, 'Work').click();

    page.once('dialog', (d) => d.accept());
    await sidebar.profile(page, 'Work').locator('i.fa-trash-o').click();

    await expect(sidebar.profiles(page)).toHaveText(['Play']);
    await expect(sidebar.profile(page, 'Play')).toHaveClass(/active/);
    await expectChecked(page, { alpha: false, bravo: true, charlie: false });
  });

  test('unsaved edits are discarded on reload', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: { Work: [ids.alpha] } } });
    const page = await extensity.openProfiles();
    await sidebar.profile(page, 'Work').click();
    await checkbox(page, 'bravo').check();
    await createProfile(page, 'Play');

    await page.reload();
    await waitForPageReady(page);
    await expect(sidebar.profiles(page)).toHaveText(['Work']);
    expect((await extensity.storage()).profiles).toEqual({ Work: [ids.alpha] });
  });

  test('a saved profile can be activated from the popup', async ({ extensity }) => {
    const page = await extensity.openProfiles();
    await createProfile(page, 'Work');
    await page.getByRole('link', { name: 'None' }).click();
    await checkbox(page, 'bravo').check();
    await page.locator('#save').click();
    await expect(page.locator('#save-result')).toHaveClass('visible');

    const pop = await extensity.openPopup();
    await popup.profiles(pop).filter({ hasText: 'Work' }).click();
    await expect.poll(() => extensity.enabledState()).toEqual({ alpha: false, bravo: true, charlie: false });
  });
});
