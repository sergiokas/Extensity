import type { Page } from '@playwright/test';
import { test, expect, popup, failStorageCalls, waitForPageReady, FIXTURES, type FixtureKey } from './fixtures';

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
    await expect(page.locator('.extensions .pick')).toContainText('Choose a profile on the left');

    await createProfile(page, 'Work');
    await expect(page.locator('.extensions .pick')).toBeHidden();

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

  test('Always On and Favorites start empty on first use', async ({ extensity }) => {
    const page = await extensity.openProfiles();
    for (const name of ['Always On', 'Favorites'] as const) {
      await sidebar.reserved(page, name).click();
      await expect(sidebar.reserved(page, name)).toHaveClass(/active/);
      await expect(sidebar.profiles(page)).toHaveCount(0); // reserved profiles stay out of the custom list
      await expectChecked(page, { alpha: false, bravo: false, charlie: false });
    }
    await expect(page.locator('#unsaved')).toBeHidden(); // opened but left empty: nothing to save

    await sidebar.reserved(page, 'Always On').click();
    await checkbox(page, 'bravo').check();
    await page.locator('#save').click();
    const ids = await extensity.ids();
    await expect.poll(async () => (await extensity.storage()).profiles).toEqual({ __always_on: [ids.bravo], __favorites: [] });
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
    await expect(page.locator('#quota-note')).toBeHidden();

    const hugeName = 'Huge ' + 'x'.repeat(9000); // > chrome.storage.sync QUOTA_BYTES_PER_ITEM (8192)
    await createProfile(page, hugeName);
    await page.locator('#save').click();

    await expect(page.locator('#quota-note')).toBeVisible();
    await expect(page.locator('#quota-note')).toHaveClass(/\bwarning\b/); // saved, just not synced
    await expect(page.locator('#quota-note a')).toHaveAttribute('href', '/backup.html'); // the only other copy would be a backup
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
    await expect(page.locator('#quota-note')).toBeVisible();
    await expect(sidebar.profiles(page)).toHaveText(['Work']); // the stale sync copy is not read

    await page.locator('#save').click();
    await expect(page.locator('#save-result')).toHaveClass('visible');
    // Small enough for sync again: written there, and the warning goes away.
    const sync = await extensity.storage('sync');
    expect(sync.profiles).toEqual(profiles);
    expect(sync.localProfiles).toBe(false);
    await expect(page.locator('#quota-note')).toBeHidden();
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

test.describe('profiles page: unsaved changes', () => {
  const unsaved = (page: Page) => page.locator('#unsaved');

  test('says when there are unsaved changes, until they are saved or undone', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: { Work: [ids.alpha] } } });
    const page = await extensity.openProfiles();
    await expect(unsaved(page)).toBeHidden();
    await expect(page.locator('.sidebar .note').first()).toBeVisible();

    await sidebar.profile(page, 'Work').click();
    await checkbox(page, 'bravo').check();
    await expect(unsaved(page)).toContainText('You have unsaved changes.');
    await expect(page.locator('.sidebar .note').first()).toBeHidden();

    await checkbox(page, 'bravo').uncheck(); // back to what is stored
    await expect(unsaved(page)).toBeHidden();

    await checkbox(page, 'charlie').check();
    await page.locator('#save').click();
    await expect(page.locator('#save-result')).toHaveClass('visible');
    await expect(unsaved(page)).toBeHidden();
  });

  test('asks before leaving the page with unsaved changes, and not otherwise', async ({ extensity }) => {
    const page = await extensity.openProfiles();
    const asked: string[] = [];
    page.on('dialog', (dialog) => { asked.push(dialog.type()); dialog.dismiss(); }); // stay on the page

    await createProfile(page, 'Work');
    await page.locator('#menu a', { hasText: 'Options' }).click();
    await expect.poll(() => asked).toEqual(['beforeunload']);
    await expect(page).toHaveURL(extensity.url('profiles.html'));

    await page.locator('#save').click();
    await expect(page.locator('#save-result')).toHaveClass('visible');
    await page.locator('#menu a', { hasText: 'Options' }).click();
    await expect(page).toHaveURL(extensity.url('options.html'));
    expect(asked).toEqual(['beforeunload']); // not asked again
  });
});

test.describe('profiles page: keyboard', () => {
  test('saved profiles can be selected and removed with the keyboard', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: { Home: [ids.bravo], Work: [ids.alpha] } } });
    const page = await extensity.openProfiles();

    await sidebar.reserved(page, 'Favorites').locator('a').focus();
    await page.keyboard.press('Tab'); // Home
    await page.keyboard.press('Tab'); // its Remove
    await page.keyboard.press('Tab'); // Work
    await expect(sidebar.profile(page, 'Work').locator('a').first()).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(sidebar.profile(page, 'Work')).toHaveClass(/active/);
    await expectChecked(page, { alpha: true, bravo: false, charlie: false });

    await page.keyboard.press('Tab'); // Move up, now that Work is selected
    await page.keyboard.press('Tab'); // Move down
    await page.keyboard.press('Tab'); // Remove
    await expect(sidebar.profile(page, 'Work').locator('a.remove')).toBeFocused();
    page.once('dialog', (dialog) => dialog.accept());
    await page.keyboard.press('Enter');
    await expect(sidebar.profiles(page)).toHaveText(['Home']);
    await expect(sidebar.profile(page, 'Home')).toHaveClass(/active/); // the first one, as with the mouse
  });
});

test.describe('profiles page: order', () => {
  const arrow = (page: Page, name: string, label: 'Move up' | 'Move down') =>
    sidebar.profile(page, name).getByRole('link', { name: label });
  const sortLink = (page: Page) => page.locator('#sort');
  const unsaved = (page: Page) => page.locator('#unsaved');

  async function save(page: Page) {
    await page.locator('#save').click();
    await expect(page.locator('#save-result')).toHaveClass('visible');
  }

  test('profiles moved with the arrows are saved in that order', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: { Home: [ids.alpha], Play: [ids.bravo], Work: [ids.charlie] } } });
    const page = await extensity.openProfiles();
    await expect(sidebar.profiles(page)).toHaveText(['Home', 'Play', 'Work']);
    await expect(sortLink(page)).toBeHidden(); // alphabetical: nothing to undo
    await expect(arrow(page, 'Work', 'Move up')).toBeHidden(); // the arrows are on the selected profile

    await sidebar.profile(page, 'Work').click();
    await arrow(page, 'Work', 'Move up').click();
    await expect(sidebar.profiles(page)).toHaveText(['Home', 'Work', 'Play']);
    await expect(sidebar.profile(page, 'Work')).toHaveClass(/active/);
    await expect(unsaved(page)).toBeVisible();
    await arrow(page, 'Work', 'Move up').click();
    await expect(sidebar.profiles(page)).toHaveText(['Work', 'Home', 'Play']);
    expect((await extensity.storage()).profileOrder).toBeUndefined(); // nothing stored until Save

    await save(page);
    const stored = await extensity.storage();
    expect(stored.profileOrder).toEqual(['Work', 'Home', 'Play']);
    expect(stored.profiles).toEqual({ Home: [ids.alpha], Play: [ids.bravo], Work: [ids.charlie] });

    const list = await extensity.openPopup();
    await expect(popup.profiles(list).locator('span')).toHaveText(['Work', 'Home', 'Play']);

    await page.reload();
    await waitForPageReady(page);
    await expect(sidebar.profiles(page)).toHaveText(['Work', 'Home', 'Play']);
    await expect(sortLink(page)).toBeVisible();
    await expect(unsaved(page)).toBeHidden();
  });

  test('an arrow with nowhere to go does nothing, and a profile on its own has no arrows', async ({ extensity }) => {
    await extensity.seed({ sync: { profiles: { Home: [], Work: [] } } });
    const page = await extensity.openProfiles();
    await sidebar.profile(page, 'Home').click();
    await expect(arrow(page, 'Home', 'Move up')).toHaveAttribute('aria-disabled', 'true');
    await expect(arrow(page, 'Home', 'Move down')).not.toHaveAttribute('aria-disabled');

    await arrow(page, 'Home', 'Move up').click({ force: true }); // Playwright won't click what is aria-disabled
    await expect(sidebar.profiles(page)).toHaveText(['Home', 'Work']);
    await expect(unsaved(page)).toBeHidden();

    await arrow(page, 'Home', 'Move down').click();
    await expect(sidebar.profiles(page)).toHaveText(['Work', 'Home']);
    await expect(arrow(page, 'Home', 'Move down')).toHaveAttribute('aria-disabled', 'true');
    await expect(unsaved(page)).toBeVisible();

    await arrow(page, 'Home', 'Move up').click(); // back where it was: nothing left to save
    await expect(sidebar.profiles(page)).toHaveText(['Home', 'Work']);
    await expect(unsaved(page)).toBeHidden();

    page.once('dialog', (dialog) => dialog.accept());
    await sidebar.profile(page, 'Work').locator('a.remove').click();
    await expect(sidebar.profiles(page)).toHaveText(['Home']);
    await expect(arrow(page, 'Home', 'Move up')).toBeHidden();
    await expect(arrow(page, 'Home', 'Move down')).toBeHidden();
  });

  test('the arrows work from the keyboard and keep the focus', async ({ extensity }) => {
    await extensity.seed({ sync: { profiles: { Home: [], Play: [], Work: [] } } });
    const page = await extensity.openProfiles();
    await sidebar.profile(page, 'Work').locator('a').first().focus();
    await page.keyboard.press('Enter'); // select it
    await page.keyboard.press('Tab');
    await expect(arrow(page, 'Work', 'Move up')).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(sidebar.profiles(page)).toHaveText(['Home', 'Work', 'Play']);
    await expect(arrow(page, 'Work', 'Move up')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(sidebar.profiles(page)).toHaveText(['Work', 'Home', 'Play']);
    await expect(arrow(page, 'Work', 'Move up')).toBeFocused(); // still there, though it can't go further

    await page.keyboard.press('Tab');
    await expect(arrow(page, 'Work', 'Move down')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(sidebar.profiles(page)).toHaveText(['Home', 'Work', 'Play']);
    await expect(arrow(page, 'Work', 'Move down')).toBeFocused();
  });

  test('a profile can be dragged to another place', async ({ extensity }) => {
    await extensity.seed({ sync: { profiles: { Home: [], Play: [], Work: [] } } });
    const page = await extensity.openProfiles();

    await sidebar.profile(page, 'Work').dragTo(sidebar.profile(page, 'Home'));
    await expect(sidebar.profiles(page)).toHaveText(['Work', 'Home', 'Play']);
    await expect(unsaved(page)).toBeVisible();
    await expect(page.locator('.extensions input[type=checkbox]')).toHaveCount(0); // dragging doesn't select

    await sidebar.profile(page, 'Work').dragTo(sidebar.profile(page, 'Play'));
    await expect(sidebar.profiles(page)).toHaveText(['Home', 'Play', 'Work']);
    await expect(unsaved(page)).toBeHidden(); // alphabetical again

    await sidebar.profile(page, 'Home').dragTo(sidebar.profile(page, 'Play'));
    await save(page);
    expect((await extensity.storage()).profileOrder).toEqual(['Play', 'Home', 'Work']);
  });

  test('the list follows the drag: dropped anywhere on the sidebar it stays, dropped elsewhere it goes back', async ({ extensity }) => {
    await extensity.seed({ sync: { profiles: { Home: [], Play: [], Work: [] } } });
    const page = await extensity.openProfiles();
    // What dragTo does, in two halves, to look at the list before letting go.
    const dragOver = async (name: string, over: string) => {
      await sidebar.profile(page, name).hover();
      await page.mouse.down();
      await sidebar.profile(page, over).hover(); // starts the drag
      await sidebar.profile(page, over).hover(); // dragover
    };
    const dropOn = async (selector: string) => {
      await page.locator(selector).hover();
      await page.mouse.up();
    };

    await dragOver('Home', 'Work');
    await expect(sidebar.profiles(page)).toHaveText(['Play', 'Work', 'Home']); // already, while dragging
    await expect(sidebar.profile(page, 'Home')).toHaveClass(/dragged/);
    await dropOn('.sidebar .actions'); // overshoots the list, still on the sidebar
    await expect(sidebar.profiles(page)).toHaveText(['Play', 'Work', 'Home']);
    await expect(sidebar.profile(page, 'Home')).not.toHaveClass(/dragged/);

    await dragOver('Home', 'Play');
    await expect(sidebar.profiles(page)).toHaveText(['Home', 'Play', 'Work']);
    await dropOn('.extensions'); // the other half of the page: not a place for a profile
    await expect(sidebar.profiles(page)).toHaveText(['Play', 'Work', 'Home']);
    await expect(sidebar.profile(page, 'Home')).not.toHaveClass(/dragged/);
  });

  test('Sort alphabetically undoes a custom order', async ({ extensity }) => {
    await extensity.seed({ sync: { profiles: { Home: [], Play: [], Work: [] }, profileOrder: ['Work', 'Play', 'Home'] } });
    const page = await extensity.openProfiles();
    await expect(sidebar.profiles(page)).toHaveText(['Work', 'Play', 'Home']);
    await expect(unsaved(page)).toBeHidden();

    await sortLink(page).click();
    await expect(sidebar.profiles(page)).toHaveText(['Home', 'Play', 'Work']);
    await expect(sortLink(page)).toBeHidden();
    await expect(unsaved(page)).toBeVisible();
    expect((await extensity.storage()).profileOrder).toEqual(['Work', 'Play', 'Home']); // nothing stored until Save

    await save(page);
    expect((await extensity.storage()).profileOrder).toEqual([]);
    const list = await extensity.openPopup();
    await expect(popup.profiles(list).locator('span')).toHaveText(['Home', 'Play', 'Work']);
  });

  test('profiles with no place in the stored order follow the ones that have, alphabetically', async ({ extensity }) => {
    // As when another computer, running a version without ordering, added Zulu and alpha and removed Gone.
    await extensity.seed({
      sync: { profiles: { Zulu: [], Home: [], alpha: [], Work: [], __always_on: [] }, profileOrder: ['Work', 'Gone', 'Home'] },
    });
    const page = await extensity.openProfiles();
    await expect(sidebar.profiles(page)).toHaveText(['Work', 'Home', 'alpha', 'Zulu']);
    await expect(unsaved(page)).toBeHidden();

    await save(page);
    expect((await extensity.storage()).profileOrder).toEqual(['Work', 'Home', 'alpha', 'Zulu']);
  });

  for (const [what, stored] of [
    ['a string', 'Work'],
    ['a list of other things', [1, null, ['Work'], { Work: 0 }]],
  ] as const) {
    test(`a stored order that is ${what} is ignored: the profiles load, alphabetically`, async ({ extensity }) => {
      await extensity.seed({ sync: { profiles: { Home: [], Work: [] }, profileOrder: stored } });
      const page = await extensity.openProfiles();
      await expect(sidebar.profiles(page)).toHaveText(['Home', 'Work']);
      await expect(page.locator('#messages')).toBeHidden();
      await expect(sortLink(page)).toBeHidden();
    });
  }

  test('a new profile goes where its name belongs, or last once the order is custom', async ({ extensity }) => {
    await extensity.seed({ sync: { profiles: { Home: [], Work: [] } } });
    const page = await extensity.openProfiles();
    await createProfile(page, 'Play');
    await expect(sidebar.profiles(page)).toHaveText(['Home', 'Play', 'Work']);
    await expect(sidebar.profile(page, 'Play')).toHaveClass(/active/);
    await expect(sortLink(page)).toBeHidden();

    await arrow(page, 'Play', 'Move up').click();
    await createProfile(page, 'Alpha');
    await expect(sidebar.profiles(page)).toHaveText(['Play', 'Home', 'Work', 'Alpha']);
    await expect(sidebar.profile(page, 'Alpha')).toHaveClass(/active/);

    await save(page);
    expect((await extensity.storage()).profileOrder).toEqual(['Play', 'Home', 'Work', 'Alpha']);
  });

  test('a renamed profile moves to where its name belongs, or stays put once the order is custom', async ({ extensity }) => {
    await extensity.seed({ sync: { profiles: { Home: [], Play: [], Work: [] } } });
    const page = await extensity.openProfiles();
    const rename = async (name: string) => {
      await page.locator('#rename').fill(name);
      await page.locator('#rename').press('Enter');
    };

    await sidebar.profile(page, 'Home').click();
    await rename('Zoo');
    await expect(sidebar.profiles(page)).toHaveText(['Play', 'Work', 'Zoo']);
    await expect(sidebar.profile(page, 'Zoo')).toHaveClass(/active/);
    await expect(sortLink(page)).toBeHidden();

    await arrow(page, 'Zoo', 'Move up').click();
    await rename('Abc');
    await expect(sidebar.profiles(page)).toHaveText(['Play', 'Abc', 'Work']);

    await save(page);
    const stored = await extensity.storage();
    expect(stored.profileOrder).toEqual(['Play', 'Abc', 'Work']);
    expect(Object.keys(stored.profiles).sort()).toEqual(['Abc', 'Play', 'Work']);
  });

  test('profiles whose names differ only in case can be put in either order', async ({ extensity }) => {
    await extensity.seed({ sync: { profiles: { Alpha: [], Work: [] } } });
    const page = await extensity.openProfiles();
    await createProfile(page, 'work');
    await expect(sidebar.profiles(page)).toHaveText(['Alpha', 'Work', 'work']); // capitals first: still alphabetical
    await expect(sortLink(page)).toBeHidden();
    await save(page);
    expect((await extensity.storage()).profileOrder).toEqual([]);

    // By position: a locator by name finds both.
    await sidebar.profiles(page).nth(2).getByRole('link', { name: 'Move up' }).click();
    await expect(sidebar.profiles(page)).toHaveText(['Alpha', 'work', 'Work']);
    await expect(unsaved(page)).toBeVisible();
    await expect(sortLink(page)).toBeVisible();

    await save(page);
    expect((await extensity.storage()).profileOrder).toEqual(['Alpha', 'work', 'Work']);
    await page.reload();
    await waitForPageReady(page);
    await expect(sidebar.profiles(page)).toHaveText(['Alpha', 'work', 'Work']);

    await sortLink(page).click();
    await expect(sidebar.profiles(page)).toHaveText(['Alpha', 'Work', 'work']);
    await expect(unsaved(page)).toBeVisible();
  });

  test('the order is stored in this browser when the profiles are', async ({ extensity }) => {
    await extensity.seed({
      sync: { localProfiles: true, profiles: { Old: [] }, profileOrder: ['Old'] },
      local: { profiles: { Home: [], Play: [], Work: [] }, profileOrder: ['Work', 'Home', 'Play'] },
    });
    const before = await extensity.storage('sync');
    const page = await extensity.openProfiles([{ area: 'sync', method: 'set', key: 'profiles' }]); // as when over the quota
    await expect(sidebar.profiles(page)).toHaveText(['Work', 'Home', 'Play']); // the order of the local copy

    await sidebar.profile(page, 'Work').click();
    await arrow(page, 'Work', 'Move down').click();
    await save(page);

    expect((await extensity.storage('local')).profileOrder).toEqual(['Home', 'Work', 'Play']);
    expect(await extensity.storage('sync')).toEqual(before); // the synced copy keeps its own order
  });

  test('the synced copy shown when the profiles saved in this browser are missing comes in its own order', async ({ extensity }) => {
    await extensity.seed({ sync: { localProfiles: true, profiles: { Home: [], Work: [] }, profileOrder: ['Work', 'Home'] } });
    const page = await extensity.openProfiles();
    await expect(page.locator('#synced-copy')).toBeVisible();
    await expect(sidebar.profiles(page)).toHaveText(['Work', 'Home']);
  });
});

test.describe('profiles page: names', () => {
  test('a name starting with two underscores is refused', async ({ extensity }) => {
    const page = await extensity.openProfiles();
    await createProfile(page, '__hidden');

    await expect(page.locator('#name-error')).toContainText("can't start with two underscores");
    await expect(page.locator('#name')).toHaveValue('__hidden'); // left there to be corrected
    expect(await page.evaluate(() => window.vm.profiles.items().length)).toBe(0);

    await createProfile(page, 'Work');
    await expect(page.locator('#messages')).toBeHidden();
    await expect(sidebar.profiles(page)).toHaveText(['Work']);
  });

  test('Always On and Favorites still open, and leave a typed name alone', async ({ extensity }) => {
    const page = await extensity.openProfiles();
    await page.locator('#name').fill('Half typed');
    await sidebar.reserved(page, 'Favorites').click();
    await expect(sidebar.reserved(page, 'Favorites')).toHaveClass(/active/);
    await expect(page.locator('#name')).toHaveValue('Half typed');
  });

  test('a profile can be renamed, and stays the active one in the popup', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { activeProfile: 'Work', profiles: { Home: [ids.bravo], Work: [ids.alpha] } } });
    const page = await extensity.openProfiles();
    await sidebar.profile(page, 'Work').click();
    await expect(page.locator('#rename')).toHaveValue('Work');

    await page.locator('#rename').fill('Office');
    await page.locator('#rename').press('Enter');
    await expect(sidebar.profiles(page)).toHaveText(['Home', 'Office']);
    await expect(sidebar.profile(page, 'Office')).toHaveClass(/active/);
    await expectChecked(page, { alpha: true, bravo: false, charlie: false });
    await expect(page.locator('#unsaved')).toBeVisible();
    expect((await extensity.storage()).profiles).toHaveProperty('Work'); // nothing stored until Save

    await page.locator('#save').click();
    await expect(page.locator('#save-result')).toHaveClass('visible');
    await expect.poll(() => extensity.storage()).toMatchObject({ activeProfile: 'Office', profiles: { Home: [ids.bravo], Office: [ids.alpha] } });
    expect((await extensity.storage()).profiles).not.toHaveProperty('Work');

    const list = await extensity.openPopup();
    await expect(popup.profiles(list).filter({ hasText: 'Office' }).locator('i.fa-check')).toBeVisible();
  });

  test('a rename to a taken, reserved or empty name is refused and the field goes back', async ({ extensity }) => {
    await extensity.seed({ sync: { profiles: { Home: [], Work: [] } } });
    const page = await extensity.openProfiles();
    await sidebar.profile(page, 'Work').click();

    for (const [name, message] of [['Home', 'already a profile with that name'], ['__hidden', "can't start with two underscores"]]) {
      await page.locator('#rename').fill(name);
      await page.locator('#rename').press('Enter');
      await expect(page.locator('#name-error')).toContainText(message);
      await expect(page.locator('#rename')).toHaveValue('Work');
    }
    await page.locator('#rename').fill('  ');
    await page.locator('#rename').press('Enter');
    await expect(page.locator('#rename')).toHaveValue('Work');
    await expect(page.locator('#messages')).toBeHidden();
    await expect(sidebar.profiles(page)).toHaveText(['Home', 'Work']);
    await expect(page.locator('#unsaved')).toBeHidden();

    await sidebar.reserved(page, 'Favorites').click(); // built-in profiles keep their names
    await expect(page.locator('#rename')).toHaveCount(0);
  });

  test('names of built-in object properties work like any other', async ({ extensity }) => {
    const ids = await extensity.ids();
    const page = await extensity.openProfiles();
    for (const name of ['constructor', 'toString']) await createProfile(page, name);
    await expect(sidebar.profiles(page)).toHaveText(['constructor', 'toString']);

    await page.locator('#save').click();
    await expect(page.locator('#save-result')).toHaveClass('visible');
    const all = [ids.alpha, ids.bravo, ids.charlie];
    expect(Object.entries((await extensity.storage()).profiles)).toEqual([['constructor', all], ['toString', all]]);

    const list = await extensity.openPopup();
    await expect(popup.profiles(list)).toHaveText(['constructor', 'toString']);
  });

  test('a stored profile named __proto__ survives a save', async ({ extensity }) => {
    // Can't be created on the page; it could only come from older versions. Seeded and read as JSON,
    // since passing such an object through Playwright would drop the key.
    const stored = () => extensity.helper.evaluate(async () => JSON.stringify((await chrome.storage.sync.get('profiles')).profiles));
    await extensity.helper.evaluate((json) => chrome.storage.sync.set({ profiles: JSON.parse(json) }), '{"Work":[],"__proto__":["x"]}');
    expect(await stored()).toBe('{"Work":[],"__proto__":["x"]}');

    const page = await extensity.openProfiles();
    await page.locator('#save').click();
    await expect(page.locator('#save-result')).toHaveClass('visible');
    expect(await stored()).toBe('{"Work":[],"__proto__":["x"]}');
  });
});

test.describe('profiles page: storage safety', () => {
  const loadError = (page: Page) => page.locator('#load-error');
  const syncedCopyWarning = (page: Page) => page.locator('#synced-copy');

  /** Click Save and answer the "replace stored profiles?" confirmation. */
  async function saveAnswering(page: Page, accept: boolean) {
    let message = '';
    page.once('dialog', (d) => {
      message = d.message();
      void (accept ? d.accept() : d.dismiss());
    });
    await page.locator('#save').click();
    expect(message).toContain('Saving will replace them');
  }

  /** Call the model's save() directly, without the page's confirmation; resolves to its error, if any. */
  const modelSave = (page: Page) =>
    page.evaluate(() => new Promise<{ reason: string } | null>((resolve) => window.vm.profiles.save(resolve)));

  for (const key of ['localProfiles', 'profiles']) {
    test(`a failed read of "${key}" is explained, and Save asks before replacing anything`, async ({ extensity }) => {
      const ids = await extensity.ids();
      await extensity.seed({ sync: { profiles: { Work: [ids.alpha] } } });
      const before = await extensity.storage('sync');
      const page = await extensity.openProfiles([{ area: 'sync', method: 'get', key }]);

      await expect(loadError(page)).toContainText("Your profiles couldn't be loaded.");
      await expect(loadError(page)).toHaveClass(/\berror\b/); // red: a failure
      await expect(loadError(page)).toContainText('simulated sync.get failure');
      await expect(loadError(page)).toContainText('Saving now replaces your stored profiles');
      await expect(sidebar.profiles(page)).toHaveCount(0);

      // Full width of the content, right below the header and above the profiles card.
      const alert = (await loadError(page).boundingBox())!;
      const card = (await page.locator('#profiles').boundingBox())!;
      const aside = (await page.locator('#content aside').boundingBox())!;
      expect(alert.x).toBeCloseTo(card.x, 0);
      expect(alert.x + alert.width).toBeCloseTo(aside.x + aside.width, 0);
      expect(alert.y + alert.height).toBeLessThan(card.y);
      // One column: Try again sits below the text, not beside it.
      const text = (await loadError(page).locator('p').nth(1).boundingBox())!;
      const retry = (await page.locator('#retry').boundingBox())!;
      expect(retry.y).toBeGreaterThan(text.y + text.height);

      await createProfile(page, 'New');
      await saveAnswering(page, false);
      expect(await modelSave(page)).toEqual({ reason: 'notLoaded' }); // the model needs an explicit overwrite
      expect(await extensity.storage('sync')).toEqual(before);
    });
  }

  test('Try again reloads the profiles after a failed read', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: { Work: [ids.alpha] } } });
    const page = await extensity.openProfiles([{ area: 'sync', method: 'get', key: 'profiles', times: 1 }]);
    await expect(loadError(page)).toBeVisible();
    await createProfile(page, 'Unsaved');

    await page.locator('#retry').click();

    await expect(page.locator('#messages')).toBeHidden(); // no empty gap left above the content
    await expect(sidebar.profiles(page)).toHaveText(['Work']); // what is stored; the unsaved profile is dropped
    await expect(page.locator('.extensions input[type=checkbox]')).toHaveCount(0); // nothing selected
    expect((await extensity.storage('sync')).profiles).toEqual({ Work: [ids.alpha] });
  });

  test('Try again shows the error again if the read still fails', async ({ extensity }) => {
    const page = await extensity.openProfiles([{ area: 'sync', method: 'get', key: 'profiles' }]);
    await expect(loadError(page)).toBeVisible();
    await page.locator('#retry').click();
    await expect.poll(() => page.evaluate(() => window.vm.profiles.state())).toBe('failed');
    await expect(loadError(page)).toBeVisible();
  });

  test('confirming Save after a failed read replaces the stored profiles', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: { Work: [ids.alpha] } } });
    const page = await extensity.openProfiles([{ area: 'sync', method: 'get', key: 'profiles' }]);
    await createProfile(page, 'New');

    await saveAnswering(page, true);

    await expect(page.locator('#save-result')).toHaveClass('visible');
    await expect(loadError(page)).toBeHidden();
    expect(Object.keys((await extensity.storage('sync')).profiles)).toEqual(['New']);
  });

  test('a failed read of the local copy is a load error, not a missing copy', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({
      sync: { localProfiles: true, profiles: { Old: [ids.bravo] } },
      local: { profiles: { Work: [ids.alpha] } },
    });
    const page = await extensity.openProfiles([{ area: 'local', method: 'get', key: 'profiles' }]);

    await expect(loadError(page)).toContainText('simulated local.get failure');
    await expect(syncedCopyWarning(page)).toBeHidden();
    await saveAnswering(page, false);
    expect((await extensity.storage('local')).profiles).toEqual({ Work: [ids.alpha] });
    expect((await extensity.storage('sync')).profiles).toEqual({ Old: [ids.bravo] });
  });

  for (const [what, stored] of [
    ['a string', 'garbage'],
    ['an array', ['Work']],
    ['a profile that is not a list', { Work: 'abc' }],
    ['null', null],
  ] as const) {
    test(`stored profiles that are ${what} are reported as damaged and replaced only if confirmed`, async ({ extensity }) => {
      await extensity.seed({ sync: { profiles: stored } });
      const page = await extensity.openProfiles();
      await expect(loadError(page)).toContainText('Your saved profiles are damaged.');
      await createProfile(page, 'Fresh');

      await saveAnswering(page, false);
      expect((await extensity.storage('sync')).profiles).toEqual(stored);

      await saveAnswering(page, true);
      await expect(loadError(page)).toBeHidden();
      expect(Object.keys((await extensity.storage('sync')).profiles)).toEqual(['Fresh']);
    });
  }

  test('Save stays off until the profiles have loaded', async ({ extensity, context }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: { Work: [ids.alpha] } } });
    const page = await context.newPage();
    await failStorageCalls(page, [{ area: 'sync', method: 'get', key: 'profiles', hang: true }]);
    await page.goto(extensity.url('profiles.html'));
    await page.waitForFunction(() => !!window.vm);

    await expect(page.locator('#save')).toBeDisabled();
    expect(await page.evaluate(() => window.vm.profiles.state())).toBe('loading');
    await page.evaluate(() => window.vm.save()); // no confirmation to bypass: still refused
    await expect(page.locator('#save-error', { hasText: 'still loading' })).toBeVisible();
    expect((await extensity.storage('sync')).profiles).toEqual({ Work: [ids.alpha] });
  });

  test('when the profiles saved in this browser are missing, shows the synced copy with a warning', async ({ extensity }) => {
    const ids = await extensity.ids();
    // localProfiles synced from another computer, or local storage wiped by a reinstall: no local copy here.
    await extensity.seed({ sync: { localProfiles: true, profiles: { Old: [ids.bravo] } } });
    const page = await extensity.openProfiles();

    await expect(syncedCopyWarning(page)).toBeVisible();
    await expect(syncedCopyWarning(page)).toHaveClass(/\bwarning\b/); // yellow: works, with a catch
    await expect(page.locator('#quota-note')).toBeHidden(); // "saved only for this browser" isn't true here
    await expect(sidebar.profiles(page)).toHaveText(['Old']);
    await expect(page.locator('#save')).toBeEnabled();

    // Saving stores what the page shows (in sync, where it fits) and clears the warning.
    await createProfile(page, 'New');
    await page.locator('#save').click();
    await expect(page.locator('#save-result')).toHaveClass('visible');
    await expect(syncedCopyWarning(page)).toBeHidden();
    const sync = await extensity.storage('sync');
    expect(Object.keys(sync.profiles).sort()).toEqual(['New', 'Old']);
    expect(sync.localProfiles).toBe(false);
  });

  test('an empty local copy is an empty list, not a missing one', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { localProfiles: true, profiles: { Old: [ids.bravo] } }, local: { profiles: {} } });
    const page = await extensity.openProfiles();

    await expect(syncedCopyWarning(page)).toBeHidden();
    await expect(page.locator('#quota-note')).toBeVisible();
    await expect(sidebar.profiles(page)).toHaveCount(0);
  });

  test('a save that fails in both sync and local storage says so and changes nothing', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: { Work: [ids.alpha] } } });
    const before = { sync: await extensity.storage('sync'), local: await extensity.storage('local') };
    const page = await extensity.openProfiles([
      { area: 'sync', method: 'set', key: 'profiles' },
      { area: 'local', method: 'set', key: 'profiles' },
    ]);

    await createProfile(page, 'New');
    await page.locator('#save').click();

    await expect(page.locator('#save-error', { hasText: "Your profiles couldn't be saved." })).toBeVisible();
    await expect(page.locator('#save-error')).toHaveClass(/\berror\b/);
    await expect(page.locator('#save-result')).not.toHaveClass('visible');
    await expect(page.locator('#quota-note')).toBeHidden(); // localProfiles still points to the sync copy
    expect(await extensity.storage('sync')).toEqual(before.sync);
    expect(await extensity.storage('local')).toEqual(before.local);
  });

  test('a save that lands in local storage but cannot record that is not reported as saved', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: { Work: [ids.alpha] } } });
    const before = await extensity.storage('sync');
    const page = await extensity.openProfiles([
      { area: 'sync', method: 'set', key: 'profiles' }, // as when over the quota
      { area: 'sync', method: 'set', key: 'localProfiles', times: 1 },
    ]);

    await createProfile(page, 'New');
    await page.locator('#save').click();

    await expect(page.locator('#save-error', { hasText: "Your profiles couldn't be saved." })).toBeVisible();
    await expect(page.locator('#save-result')).not.toHaveClass('visible');
    await expect(page.locator('#quota-note')).toBeHidden();
    expect(await extensity.storage('sync')).toEqual(before); // still points to the sync copy, which is unchanged

    await page.locator('#save').click(); // this time the pointer can be written
    await expect(page.locator('#save-result')).toHaveClass('visible');
    await expect(page.locator('#save-error')).toBeHidden();
    await expect(page.locator('#quota-note')).toBeVisible();
    expect((await extensity.storage('sync')).localProfiles).toBe(true);
    expect(Object.keys((await extensity.storage('local')).profiles).sort()).toEqual(['New', 'Work']);
  });

  test('profiles already in local storage save there without touching sync', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { localProfiles: true }, local: { profiles: { Work: [ids.alpha] } } });
    const page = await extensity.openProfiles([
      { area: 'sync', method: 'set', key: 'profiles' },
      { area: 'sync', method: 'set', key: 'localProfiles' }, // nothing to record: sync already says so
    ]);

    await createProfile(page, 'New');
    await page.locator('#save').click();

    await expect(page.locator('#save-result')).toHaveClass('visible');
    await expect(page.locator('#messages .error:visible')).toHaveCount(0);
    expect(await extensity.storage('sync')).toEqual({ localProfiles: true });
    expect(Object.keys((await extensity.storage('local')).profiles).sort()).toEqual(['New', 'Work']);
  });
});
