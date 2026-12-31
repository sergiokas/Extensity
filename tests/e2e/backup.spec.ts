import fs from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect, popup, type Extensity } from './fixtures';

declare const chrome: any;

/** Every option with its default, as a backup of a fresh install holds them. */
const OPTIONS = {
  showHeader: true,
  groupApps: true,
  appsFirst: false,
  enabledFirst: false,
  searchBox: true,
  showOptions: true,
  keepAlwaysOn: false,
  showReserved: false,
};

/** The size past which a file isn't read (BackupFile.MAX_BYTES). */
const MAX_BYTES = 16 * 1024 * 1024;

const preview = (page: Page) => page.locator('#preview');
const contents = (page: Page) => page.locator('#preview li');
const fileError = (page: Page) => page.locator('#file-error');
const loadError = (page: Page) => page.locator('#load-error');
const restoreError = (page: Page) => page.locator('#restore-error');

/** What a backup file holds, in the format this version writes; `parts` replaces or adds top-level keys. */
function backupFile(parts: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    type: 'extensity-backup',
    format: 1,
    created: '2026-11-05T10:20:30.000Z',
    extensityVersion: '1.17.0',
    options: OPTIONS,
    profiles: {},
    profileOrder: [],
    ...parts,
  };
}

/** Choose a file on the page: `file` is its text, or an object to write as JSON. */
async function choose(page: Page, file: unknown, name = 'backup.json') {
  const text = typeof file === 'string' ? file : JSON.stringify(file);
  await page.locator('#file').setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
}

/** Click "Download backup" and read the file Chrome was given. */
async function download(page: Page): Promise<{ name: string; path: string; text: string; backup: any }> {
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#download').click()]);
  const path = test.info().outputPath(file.suggestedFilename());
  await file.saveAs(path);
  const text = fs.readFileSync(path, 'utf8');
  return { name: file.suggestedFilename(), path, text, backup: JSON.parse(text) };
}

/** Click Restore and wait until the page says it is done. */
async function restore(page: Page) {
  await page.locator('#restore').click();
  await expect(page.locator('#restore-result')).toContainText('were restored');
}

/** Click Restore and answer the confirmation it is expected to ask for. */
async function restoreAnswering(page: Page, accept: boolean) {
  const dialog = page.waitForEvent('dialog');
  const click = page.locator('#restore').click();
  const asked = await dialog;
  expect(asked.message()).toContain("couldn't be loaded");
  await (accept ? asked.accept() : asked.dismiss());
  await click;
}

/** The stored profiles as JSON text: an object with a `__proto__` key doesn't survive the trip to the test. */
const storedProfiles = (extensity: Extensity, area: 'sync' | 'local' = 'sync') =>
  extensity.helper.evaluate(async (a) => JSON.stringify((await chrome.storage[a].get('profiles')).profiles), area);

test.describe('backup page: download', () => {
  test('downloads a file with the stored options, the profiles and their order', async ({ extensity }) => {
    const ids = await extensity.ids();
    const version = await extensity.helper.evaluate(() => chrome.runtime.getManifest().version);
    const profiles = { Work: [ids.alpha, ids.charlie], Home: [ids.bravo], __always_on: [ids.alpha], __favorites: [] };
    await extensity.seed({ sync: {
      showHeader: false, enabledFirst: true, profiles, profileOrder: ['Work', 'Home'],
      toggled: [ids.bravo], activeProfile: 'Work', // what the popup remembers isn't part of a backup
    } });
    const page = await extensity.openBackup();
    await expect(page.locator('#messages')).toBeHidden();
    const before = Date.now();

    const file = await download(page);

    expect(file.name).toMatch(/^extensity-backup-\d{4}-\d{2}-\d{2}\.json$/);
    expect(file.backup).toEqual({
      type: 'extensity-backup',
      format: 1,
      created: expect.any(String),
      extensityVersion: version,
      options: { ...OPTIONS, showHeader: false, enabledFirst: true },
      profiles,
      profileOrder: ['Work', 'Home'],
    });
    expect(Object.keys(file.backup)).toEqual(['type', 'format', 'created', 'extensityVersion', 'options', 'profiles', 'profileOrder']);
    expect(new Date(file.backup.created).getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(new Date(file.backup.created).getTime()).toBeLessThanOrEqual(Date.now() + 1000);
    expect(file.text).toContain('\n  "format": 1,\n'); // laid out to be read by a person too
    await expect(page.locator('#download-result')).toHaveText(`Download started: ${file.name}`);
    await expect(page.locator('#download-result code')).toHaveText(file.name);
  });

  test('a fresh install backs up the default options and no profiles', async ({ extensity }) => {
    const page = await extensity.openBackup();
    const { backup } = await download(page);
    expect(backup.options).toEqual(OPTIONS);
    expect(backup.profiles).toEqual({});
    expect(backup.profileOrder).toEqual([]);
    expect(await extensity.storage()).toEqual({}); // making a backup stores nothing
  });

  test('a backup holds what is stored when it is made, not when the page was opened', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: { Work: [ids.alpha] } } });
    const page = await extensity.openBackup();

    // Changed since, as from the profiles and options pages in another tab.
    await extensity.seed({ sync: { profiles: { Work: [ids.alpha], Play: [ids.bravo] }, profileOrder: ['Work', 'Play'], searchBox: false } });

    const { backup } = await download(page);
    expect(backup.profiles).toEqual({ Work: [ids.alpha], Play: [ids.bravo] });
    expect(backup.profileOrder).toEqual(['Work', 'Play']);
    expect(backup.options).toEqual({ ...OPTIONS, searchBox: false });
  });

  test('profiles kept in this browser only are backed up from there, with a reminder that there is no other copy', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({
      sync: { localProfiles: true, profiles: { Old: [ids.bravo] }, profileOrder: ['Old'] },
      local: { profiles: { Work: [ids.alpha], Home: [] }, profileOrder: ['Work', 'Home'] },
    });
    const page = await extensity.openBackup();
    await expect(page.locator('#quota-note')).toContainText('a backup file is the only other copy');

    const { backup } = await download(page);
    expect(backup.profiles).toEqual({ Work: [ids.alpha], Home: [] });
    expect(backup.profileOrder).toEqual(['Work', 'Home']);
  });

  test('when the profiles kept in this browser are missing, the backup holds the synced ones and says so', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { localProfiles: true, profiles: { Old: [ids.bravo] } } });
    const page = await extensity.openBackup();
    await expect(page.locator('#synced-copy')).toContainText('A backup made now holds the ones last synced');
    await expect(page.locator('#quota-note')).toBeHidden();

    const { backup } = await download(page);
    expect(backup.profiles).toEqual({ Old: [ids.bravo] });
  });

  test('no backup is made of what could not be read, until Try again reads it', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: { Work: [ids.alpha] }, showHeader: false } });
    const page = await extensity.openBackup([{ area: 'sync', method: 'get', key: 'profiles', times: 1 }]);

    await expect(loadError(page)).toContainText("Your options and profiles couldn't be loaded.");
    await expect(loadError(page)).toContainText('simulated sync.get failure');
    await expect(loadError(page)).toContainText("No backup can be made of what couldn't be loaded.");
    await expect(page.locator('#download')).toBeDisabled();

    await page.locator('#retry').click();
    await expect(page.locator('#messages')).toBeHidden();
    const { backup } = await download(page);
    expect(backup.profiles).toEqual({ Work: [ids.alpha] });
    expect(backup.options.showHeader).toBe(false);
  });

  test('a read that fails when the backup is asked for downloads nothing', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: { Work: [ids.alpha] } } });
    // The read that opens the page works; the one made for the backup doesn't.
    const page = await extensity.openBackup([{ area: 'sync', method: 'get', key: 'profiles', skip: 1 }]);
    await expect(page.locator('#download')).toBeEnabled();
    let downloads = 0;
    page.on('download', () => downloads++);

    await page.locator('#download').click();

    await expect(loadError(page)).toContainText("Your options and profiles couldn't be loaded.");
    await expect(page.locator('#download')).toBeDisabled();
    await expect(page.locator('#download-result')).toHaveText('');
    expect(downloads).toBe(0);
  });

  test('a failed read of the profiles kept in this browser stops the backup too', async ({ extensity }) => {
    await extensity.seed({ sync: { localProfiles: true }, local: { profiles: { Work: [] } } });
    const page = await extensity.openBackup([{ area: 'local', method: 'get', key: 'profiles' }]);
    await expect(loadError(page)).toContainText("Your profiles couldn't be loaded.");
    await expect(loadError(page)).toContainText('simulated local.get failure');
    await expect(page.locator('#download')).toBeDisabled();
  });

  test('stored profiles that are damaged are not backed up', async ({ extensity }) => {
    await extensity.seed({ sync: { profiles: 'nonsense' } });
    const page = await extensity.openBackup();
    await expect(loadError(page)).toContainText('Your saved profiles are damaged.');
    await expect(page.locator('#download')).toBeDisabled();
  });
});

test.describe('backup page: restore', () => {
  test('shows what a chosen backup holds, and changes nothing until Restore', async ({ extensity }) => {
    const ids = await extensity.ids();
    const stored = { profiles: { Old: [ids.alpha] }, showHeader: false };
    await extensity.seed({ sync: stored });
    const page = await extensity.openBackup();
    await expect(preview(page)).toHaveCount(0);

    await choose(page, backupFile({
      profiles: { Home: [ids.bravo], Work: [ids.alpha, ids.charlie], __always_on: [ids.alpha], __favorites: [] },
      profileOrder: ['Work', 'Home'],
    }), 'my-backup.json');

    await expect(preview(page).locator('h3')).toHaveText('my-backup.json');
    await expect(preview(page).locator('.origin')).toContainText('with Extensity 1.17.0.');
    await expect(preview(page).locator('.origin')).toContainText('2026');
    // The profiles in the order they will be listed; Favorites is empty, so it isn't mentioned.
    await expect(contents(page)).toHaveText(['8 options', '2 profiles: Work, Home', 'Always On: 1 extension']);
    await expect(preview(page).locator('.skipped')).toBeHidden();
    await expect(preview(page)).toContainText('Restoring replaces your options and all your profiles');
    expect(await extensity.storage()).toEqual(stored);

    await page.locator('#cancel').click();
    await expect(preview(page)).toHaveCount(0);
    expect(await extensity.storage()).toEqual(stored);
  });

  test('Restore replaces the options, the profiles and their order', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: {
      profiles: { Old: [ids.alpha], Work: [] }, profileOrder: ['Work', 'Old'], showHeader: false, searchBox: false,
      toggled: [ids.charlie], activeProfile: 'Old',
    } });
    const page = await extensity.openBackup();
    const profiles = { Home: [ids.bravo], Work: [ids.alpha, ids.charlie], __always_on: [ids.alpha] };
    await choose(page, backupFile({ options: { ...OPTIONS, enabledFirst: true }, profiles, profileOrder: ['Work', 'Home'] }), 'my-backup.json');

    await restore(page);

    await expect(page.locator('#restore-result')).toHaveText('Your options and profiles were restored from my-backup.json.');
    await expect(page.locator('#restore-result i.fa-check')).toBeVisible();
    await expect(page.locator('#restore-result code')).toHaveText('my-backup.json');
    await expect(preview(page)).toHaveCount(0);
    await expect(page.locator('#messages')).toBeHidden();
    expect(await extensity.storage()).toEqual({
      ...OPTIONS, enabledFirst: true, // showHeader and searchBox are back to what the backup holds
      profiles,
      profileOrder: ['Work', 'Home'],
      localProfiles: false,
      toggled: [ids.charlie], activeProfile: 'Old', // not part of a backup: left as they were
    });

    const list = await extensity.openPopup();
    await expect(popup.profiles(list)).toHaveText(['Work', 'Home']);
    await expect(popup.rowNames(list).first()).toBeVisible();
  });

  test('a downloaded backup puts everything back as it was', async ({ extensity }) => {
    const ids = await extensity.ids();
    const then = {
      ...OPTIONS, showHeader: false, keepAlwaysOn: true,
      profiles: { Work: [ids.alpha, ids.charlie], Home: [ids.bravo], __always_on: [ids.alpha], __favorites: [ids.bravo] },
      profileOrder: ['Work', 'Home'],
    };
    await extensity.seed({ sync: then });
    const page = await extensity.openBackup();
    const file = await download(page);

    // Everything is changed afterwards.
    await extensity.seed({ sync: { ...OPTIONS, searchBox: false, profiles: { Other: [ids.charlie] }, profileOrder: [] } });

    await page.locator('#file').setInputFiles(file.path);
    await expect(preview(page).locator('h3')).toHaveText(file.name);
    await expect(contents(page)).toHaveText(['8 options', '2 profiles: Work, Home', 'Always On: 1 extension', 'Favorites: 1 extension']);
    await restore(page);

    expect(await extensity.storage()).toEqual({ ...then, localProfiles: false });
    // And a backup made now is the same as the one restored, apart from when it was made.
    const again = await download(page);
    expect({ ...again.backup, created: '' }).toEqual({ ...file.backup, created: '' });
  });

  test('profiles too large to sync are restored to this browser, and the page says they are only there', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: { Old: [ids.alpha] } } });
    const page = await extensity.openBackup();
    const hugeName = 'Huge ' + 'x'.repeat(9000); // > chrome.storage.sync QUOTA_BYTES_PER_ITEM (8192)
    await choose(page, backupFile({ profiles: { [hugeName]: [ids.bravo], Work: [] }, profileOrder: ['Work', hugeName] }));
    await expect(contents(page).nth(1)).toHaveText('2 profiles: Work, Huge...'); // a long name is shortened

    await restore(page);

    await expect(page.locator('#quota-note')).toBeVisible();
    expect(await extensity.storage('local')).toEqual({ profiles: { [hugeName]: [ids.bravo], Work: [] }, profileOrder: ['Work', hugeName] });
    const sync = await extensity.storage('sync');
    expect(sync.localProfiles).toBe(true);
    expect(sync.profiles).toEqual({ Old: [ids.alpha] }); // the synced copy keeps its older value
  });

  test('a restore goes by where the profiles are kept now, not when the page was opened', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { localProfiles: true }, local: { profiles: { Local: [ids.alpha] } } });
    const page = await extensity.openBackup();
    await expect(page.locator('#quota-note')).toBeVisible();

    // Saved again from the profiles page in another tab, small enough to sync this time.
    await extensity.seed({ sync: { localProfiles: false, profiles: { Synced: [ids.bravo] } } });

    const hugeName = 'Huge ' + 'x'.repeat(9000);
    await choose(page, backupFile({ profiles: { [hugeName]: [ids.charlie] } }));
    await restore(page);

    // Too large to sync: kept in this browser, and sync has to be told so again.
    expect((await extensity.storage('sync')).localProfiles).toBe(true);
    expect(Object.keys((await extensity.storage('local')).profiles)).toEqual([hugeName]);
  });

  test('options that a backup does not hold keep the value stored when it is restored', async ({ extensity }) => {
    await extensity.seed({ sync: { keepAlwaysOn: true, showHeader: true } });
    const page = await extensity.openBackup();
    await extensity.seed({ sync: { showReserved: true } }); // changed in another tab since

    // As a backup made before the other options existed.
    await choose(page, backupFile({ options: { showHeader: false } }));
    await expect(contents(page)).toHaveText(['1 option', 'No profiles']);
    await restore(page);

    expect(await extensity.storage()).toEqual({
      ...OPTIONS, showHeader: false, keepAlwaysOn: true, showReserved: true,
      profiles: {}, profileOrder: [], localProfiles: false,
    });
  });

  test('options and other parts that this version does not know are skipped, and it says so', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { searchBox: false } });
    const page = await extensity.openBackup();

    // As a backup made by a newer version: an option added since, one whose values changed, a new part.
    await choose(page, backupFile({
      options: { ...OPTIONS, showHeader: false, searchBox: 'compact', futureOption: 3 },
      profiles: { Work: [ids.alpha] },
      somethingNew: { a: 1 },
    }));
    await expect(contents(page)).toHaveText(['7 options', '1 profile: Work']);
    await expect(preview(page).locator('.skipped')).toHaveText("2 options in it aren't known to this version of Extensity, and will be skipped.");
    await restore(page);

    expect(await extensity.storage()).toEqual({
      ...OPTIONS, showHeader: false, searchBox: false, // searchBox keeps the stored value
      profiles: { Work: [ids.alpha] }, profileOrder: [], localProfiles: false,
    });
  });

  test('profile names that are also properties of every object are restored as they are', async ({ extensity }) => {
    const page = await extensity.openBackup();
    const profiles = '{"Work":[],"__proto__":["x"],"constructor":["y"],"toString":[]}';
    await choose(page, JSON.stringify(backupFile()).replace('"profiles":{}', `"profiles":${profiles}`));
    await expect(contents(page).nth(1)).toHaveText('3 profiles: constructor, toString, Work');
    await expect(contents(page).nth(2)).toHaveText('__proto__: 1 extension');
    await restore(page);

    expect(await storedProfiles(extensity)).toBe(profiles);
    // The same in a backup made now. Compared as entries: the order of the keys in the file doesn't matter.
    const entries = (o: object) => Object.entries(o).sort();
    expect(entries((await download(page)).backup.profiles)).toEqual(entries(JSON.parse(profiles)));
  });

  test('a profile order that is not usable leaves the profiles alphabetical, and a nameless profile is dropped', async ({ extensity }) => {
    const page = await extensity.openBackup();
    await choose(page, backupFile({ profiles: { Work: [], Home: [], '': ['x'] }, profileOrder: 'Work' }));
    await expect(contents(page).nth(1)).toHaveText('2 profiles: Home, Work');
    await restore(page);

    const stored = await extensity.storage();
    expect(stored.profiles).toEqual({ Home: [], Work: [] });
    expect(stored.profileOrder).toEqual([]);
  });

  test('a backup with many profiles names the first ones only', async ({ extensity }) => {
    const page = await extensity.openBackup();
    const names = Array.from({ length: 300 }, (_, i) => `Profile ${String(i + 1).padStart(3, '0')}`);
    await choose(page, backupFile({ profiles: Object.fromEntries(names.map((name) => [name, []])) }));
    await expect(contents(page).nth(1)).toHaveText(`300 profiles: ${names.slice(0, 12).join(', ')} and 288 more`);
    await restore(page);
    expect(Object.keys((await extensity.storage()).profiles)).toEqual(names);
  });

  test('a file that says nothing of when or by what it was made is restored all the same', async ({ extensity }) => {
    const page = await extensity.openBackup();
    await choose(page, { type: 'extensity-backup', format: 1, created: 'yesterday', extensityVersion: '<b>1</b>', options: {}, profiles: { Work: [] } });
    await expect(preview(page).locator('.origin')).toHaveText('');
    await expect(contents(page)).toHaveText(['0 options', '1 profile: Work']);
    await restore(page);
    expect((await extensity.storage()).profiles).toEqual({ Work: [] });
  });

  test('the file is chosen with a button that works from the keyboard', async ({ extensity }) => {
    const page = await extensity.openBackup();
    await page.locator('#choose').focus();
    const chooser = page.waitForEvent('filechooser');
    await page.keyboard.press('Enter');
    await (await chooser).setFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backupFile({ profiles: { Work: [] } }))) });
    await expect(preview(page)).toBeVisible();

    await page.keyboard.press('Tab');
    await expect(page.locator('#restore')).toBeFocused(); // next after the button that chose the file
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter'); // Cancel
    await expect(preview(page)).toHaveCount(0);
    await expect(page.locator('#choose')).toBeFocused(); // not lost with the buttons that went away

    await choose(page, backupFile({ profiles: { Work: [] } }));
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter'); // Restore
    await expect(page.locator('#restore-result')).toContainText('were restored');
    await expect(page.locator('#choose')).toBeFocused();
    expect((await extensity.storage()).profiles).toEqual({ Work: [] });
  });

  test('options that pass for a list are counted as they are', async ({ extensity }) => {
    const page = await extensity.openBackup();
    await choose(page, backupFile({ options: { length: 3, showHeader: false } }));
    await expect(contents(page).first()).toHaveText('1 option');
    await expect(preview(page).locator('.skipped')).toContainText("1 option in it isn't known");
  });

  test('the other pages link to the backup page, and it links back', async ({ extensity }) => {
    const page = await extensity.openOptions();
    await page.locator('#menu a', { hasText: 'Backup' }).click();
    await expect(page).toHaveURL(extensity.url('backup.html'));
    await expect(page.locator('#menu a.selected')).toHaveText('Backup');

    await page.locator('#menu a', { hasText: 'Profiles' }).click();
    await expect(page).toHaveURL(extensity.url('profiles.html'));
    await page.locator('#menu a', { hasText: 'Backup' }).click();
    await expect(page).toHaveURL(extensity.url('backup.html'));
  });
});

test.describe('backup page: files that are refused', () => {
  const without = (key: string) => {
    const file = backupFile();
    delete file[key];
    return file;
  };

  const refused: [string, unknown, string][] = [
    ['is not JSON', '{"type":"extensity-backup","format":1,"options":{"showHea', "It isn't an Extensity backup, or it was cut short or changed."],
    ['is empty', '', "It isn't an Extensity backup, or it was cut short or changed."],
    ['is some other JSON', { profiles: { Work: [] }, options: {} }, "It isn't an Extensity backup."],
    ['is a list', [backupFile()], "It isn't an Extensity backup."],
    ['has a format that is not a whole number', backupFile({ format: '1' }), "It isn't an Extensity backup."],
    ['has format 0', backupFile({ format: 0 }), "It isn't an Extensity backup."],
    ['is in a format from a newer version', backupFile({ format: 2 }), 'It was made by a newer version of Extensity. Update Extensity, then restore it.'],
    ['has profiles that are not lists', backupFile({ profiles: { Work: 'abc' } }), 'the options or profiles in it are damaged'],
    ['has extension ids that are not text', backupFile({ profiles: { Work: ['abc', 5] } }), 'the options or profiles in it are damaged'],
    ['has a list for its profiles', backupFile({ profiles: [] }), 'the options or profiles in it are damaged'],
    ['has profiles that pass for an empty list', backupFile({ profiles: { length: 0 } }), 'the options or profiles in it are damaged'],
    ['has no profiles', without('profiles'), 'the options or profiles in it are damaged'],
    ['has no options', without('options'), 'the options or profiles in it are damaged'],
    ['has options that are not an object', backupFile({ options: null }), 'the options or profiles in it are damaged'],
  ];

  for (const [what, file, why] of refused) {
    test(`a file that ${what} is refused, and nothing changes`, async ({ extensity }) => {
      const ids = await extensity.ids();
      const stored = { profiles: { Work: [ids.alpha] }, showHeader: false };
      await extensity.seed({ sync: stored });
      const page = await extensity.openBackup();

      await choose(page, file, 'holiday.json');

      await expect(fileError(page)).toContainText("“holiday.json” can't be restored.");
      await expect(fileError(page)).toContainText(why);
      await expect(fileError(page)).toContainText('Nothing was changed.');
      await expect(preview(page)).toHaveCount(0);
      expect(await extensity.storage()).toEqual(stored);
    });
  }

  test('a file too large to be a backup is refused without being read', async ({ extensity }) => {
    const page = await extensity.openBackup();
    const large = test.info().outputPath('large.json');
    fs.writeFileSync(large, Buffer.alloc(MAX_BYTES + 1, ' '));
    await page.evaluate(() => { (window as any).FileReader = function() { throw new Error('the file was read'); }; });

    await page.locator('#file').setInputFiles(large);

    await expect(fileError(page)).toContainText('It is too large to be an Extensity backup.');
    await expect(preview(page)).toHaveCount(0);
  });

  test('choosing another file replaces the one before it, and the same file can be chosen again', async ({ extensity }) => {
    const page = await extensity.openBackup();
    await choose(page, 'not a backup', 'notes.txt');
    await expect(fileError(page)).toContainText("“notes.txt” can't be restored.");

    await choose(page, backupFile({ profiles: { Work: [] } }));
    await expect(fileError(page)).toBeHidden();
    await expect(page.locator('#messages')).toBeHidden();
    await expect(contents(page).nth(1)).toHaveText('1 profile: Work');

    await page.locator('#cancel').click();
    await choose(page, backupFile({ profiles: { Work: [] } }));
    await expect(contents(page).nth(1)).toHaveText('1 profile: Work');

    await choose(page, 'not a backup', 'notes.txt');
    await expect(preview(page)).toHaveCount(0); // the one chosen before isn't left there to be restored
    await expect(fileError(page)).toBeVisible();
  });
});

test.describe('backup page: storage safety', () => {
  test('after a failed load, Restore asks before replacing what could not be read', async ({ extensity }) => {
    const ids = await extensity.ids();
    const stored = { profiles: { Work: [ids.alpha] }, showHeader: false };
    await extensity.seed({ sync: stored });
    const page = await extensity.openBackup([{ area: 'sync', method: 'get', key: 'profiles' }]);
    await expect(loadError(page)).toContainText('Restoring a backup replaces it.');
    await choose(page, backupFile({ profiles: { Home: [ids.bravo] }, options: { searchBox: false } }));

    await restoreAnswering(page, false);
    await expect(preview(page)).toBeVisible(); // still there to be restored
    await expect(page.locator('#restore-result')).toHaveText('');
    expect(await extensity.storage()).toEqual(stored);

    await restoreAnswering(page, true);
    await expect(page.locator('#restore-result')).toContainText('were restored');
    await expect(page.locator('#messages')).toBeHidden();
    // The options that the backup doesn't hold couldn't be read either: they are the defaults now.
    expect(await extensity.storage()).toEqual({
      ...OPTIONS, searchBox: false, profiles: { Home: [ids.bravo] }, profileOrder: [], localProfiles: false,
    });
  });

  test('a backup can be restored over stored profiles that are damaged', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: 'nonsense', showHeader: false } });
    const page = await extensity.openBackup();
    await expect(loadError(page)).toContainText('Your saved profiles are damaged.');
    await choose(page, backupFile({ profiles: { Home: [ids.bravo] }, options: { searchBox: false } }));

    await restoreAnswering(page, true);

    await expect(page.locator('#restore-result')).toContainText('were restored');
    await expect(page.locator('#messages')).toBeHidden();
    await expect(page.locator('#download')).toBeEnabled();
    // The options could be read: the ones the backup doesn't hold stay.
    expect(await extensity.storage()).toEqual({
      ...OPTIONS, showHeader: false, searchBox: false, profiles: { Home: [ids.bravo] }, profileOrder: [], localProfiles: false,
    });
  });

  test('no confirmation is asked for once what is stored can be read again', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: { Work: [ids.alpha] }, keepAlwaysOn: true } });
    const page = await extensity.openBackup([{ area: 'sync', method: 'get', key: 'profiles', times: 1 }]);
    await expect(loadError(page)).toBeVisible();
    const asked: string[] = [];
    page.on('dialog', (dialog) => { asked.push(dialog.message()); void dialog.dismiss(); });
    await choose(page, backupFile({ profiles: { Home: [ids.bravo] }, options: { searchBox: false } }));

    await restore(page); // reads storage again first, which works this time

    expect(asked).toEqual([]);
    await expect(page.locator('#messages')).toBeHidden();
    expect(await extensity.storage()).toEqual({
      ...OPTIONS, keepAlwaysOn: true, searchBox: false, profiles: { Home: [ids.bravo] }, profileOrder: [], localProfiles: false,
    });
  });

  test('a restore that cannot be saved says so, changes nothing and can be tried again', async ({ extensity }) => {
    const ids = await extensity.ids();
    const stored = { profiles: { Work: [ids.alpha] }, showHeader: false };
    await extensity.seed({ sync: stored });
    const page = await extensity.openBackup([
      { area: 'sync', method: 'set', key: 'profiles', times: 1 },
      { area: 'local', method: 'set', key: 'profiles', times: 1 },
    ]);
    await choose(page, backupFile({ profiles: { Home: [ids.bravo] } }));

    await page.locator('#restore').click();

    await expect(restoreError(page)).toContainText("The backup couldn't be restored.");
    await expect(restoreError(page)).toContainText('simulated local.set failure');
    await expect(restoreError(page)).toContainText('Nothing was changed, so you can try again.');
    await expect(page.locator('#restore-result')).toHaveText('');
    await expect(preview(page)).toBeVisible();
    expect(await extensity.storage()).toEqual(stored);
    expect(await extensity.storage('local')).toEqual({});

    await restore(page);
    await expect(page.locator('#messages')).toBeHidden();
    expect((await extensity.storage()).profiles).toEqual({ Home: [ids.bravo] });
  });

  test('when only the options cannot be saved, it says that the profiles were restored', async ({ extensity }) => {
    const ids = await extensity.ids();
    await extensity.seed({ sync: { profiles: { Work: [ids.alpha] }, showHeader: false } });
    const page = await extensity.openBackup([{ area: 'sync', method: 'set', key: 'showHeader', times: 1 }]);
    await choose(page, backupFile({ profiles: { Home: [ids.bravo] }, options: { ...OPTIONS, searchBox: false } }));

    await page.locator('#restore').click();

    await expect(restoreError(page)).toContainText('Only your profiles were restored.');
    await expect(restoreError(page)).toContainText("Your options couldn't be saved, and are as they were.");
    await expect(restoreError(page)).toContainText('simulated sync.set failure');
    await expect(preview(page)).toBeVisible();
    expect(await extensity.storage()).toEqual({
      showHeader: false, profiles: { Home: [ids.bravo] }, profileOrder: [], localProfiles: false,
    });

    await restore(page);
    await expect(page.locator('#messages')).toBeHidden();
    expect(await extensity.storage()).toEqual({
      ...OPTIONS, searchBox: false, profiles: { Home: [ids.bravo] }, profileOrder: [], localProfiles: false,
    });
  });

  test('nothing can be restored or backed up while what is stored is still loading', async ({ extensity }) => {
    const ids = await extensity.ids();
    const stored = { profiles: { Work: [ids.alpha] } };
    await extensity.seed({ sync: stored });
    const page = await extensity.context.newPage();
    await page.addInitScript(() => {
      // Never answered, like a browser that is busy.
      chrome.storage.sync.get = () => {};
    });
    await page.goto(extensity.url('backup.html'));
    await page.waitForFunction(() => !!window.vm);

    await expect(page.locator('#download')).toBeDisabled();
    await choose(page, backupFile({ profiles: { Home: [] } }));
    await expect(preview(page)).toBeVisible(); // a file can be looked at meanwhile
    await expect(page.locator('#restore')).toBeDisabled();
    expect(await extensity.storage()).toEqual(stored);
  });
});
