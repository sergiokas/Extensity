import {
  test as base,
  expect,
  chromium,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// `chrome` only exists inside the browser (extension pages).
declare const chrome: any;
declare global {
  interface Window { vm: any }
}

const ROOT = path.resolve(__dirname, '..', '..');

/** Directory loaded as Extensity: the `src` folder, or EXTENSITY_PATH (e.g. `dist`) to test the build. */
export const EXTENSITY_PATH = path.resolve(ROOT, process.env.EXTENSITY_PATH || 'src');

const FIXTURE_DIR = path.join(ROOT, 'tests', 'fixtures', 'extensions');

/** Dummy extensions loaded next to Extensity so it has something to manage. */
export const FIXTURES = {
  alpha: 'Fixture Alpha',
  bravo: 'Fixture Bravo',
  charlie: 'Fixture Charlie', // has an options page
} as const;
export type FixtureKey = keyof typeof FIXTURES;
export const ALL_NAMES = Object.values(FIXTURES);

/** A theme, also loaded so tests can check that Extensity leaves themes out of its lists. Not in FIXTURES. */
export const THEME_NAME = 'Fixture Theme';

type ExtensionPage = 'index.html' | 'options.html' | 'profiles.html';
type StorageArea = 'sync' | 'local';

/** Helpers bound to one test's browser context. */
export class Extensity {
  constructor(
    readonly context: BrowserContext,
    /**
     * An Extensity page (options.html) kept open in the background to run chrome.* calls with Extensity's
     * privileges, since Extensity has no service worker. Loading it only reads storage.
     */
    readonly helper: Page,
    readonly id: string,
  ) {}

  url(file: ExtensionPage): string {
    return `chrome-extension://${this.id}/${file}`;
  }

  /** Open an Extensity page in a new tab and wait until it is ready for interaction (see waitForPageReady). */
  async open(file: ExtensionPage): Promise<Page> {
    const page = await this.context.newPage();
    await page.goto(this.url(file));
    await waitForPageReady(page);
    return page;
  }

  openPopup() { return this.open('index.html'); }
  openOptions() { return this.open('options.html'); }
  openProfiles() { return this.open('profiles.html'); }

  /** Write chrome.storage values before opening a page (e.g. options, profiles). */
  async seed(values: Partial<Record<StorageArea, Record<string, unknown>>>): Promise<void> {
    await this.helper.evaluate(async (v) => {
      if (v.sync) await chrome.storage.sync.set(v.sync);
      if (v.local) await chrome.storage.local.set(v.local);
    }, values);
  }

  storage(area: StorageArea = 'sync'): Promise<Record<string, any>> {
    return this.helper.evaluate((a) => chrome.storage[a].get(null), area);
  }

  /** Every installed extension (Extensity included), as chrome.management reports it. */
  installed(): Promise<{ id: string; name: string; type: string; enabled: boolean }[]> {
    return this.helper.evaluate(() => chrome.management.getAll());
  }

  /** Fixture key -> extension id. */
  async ids(): Promise<Record<FixtureKey, string>> {
    const all = await this.installed();
    const out = {} as Record<FixtureKey, string>;
    for (const key of Object.keys(FIXTURES) as FixtureKey[]) {
      const match = all.find((e) => e.name === FIXTURES[key]);
      if (!match) throw new Error(`Fixture extension "${FIXTURES[key]}" is not installed`);
      out[key] = match.id;
    }
    return out;
  }

  async isEnabled(key: FixtureKey): Promise<boolean> {
    const id = (await this.ids())[key];
    return this.helper.evaluate(async (i) => (await chrome.management.get(i)).enabled, id);
  }

  /** Fixture key -> enabled, read from chrome.management (the source of truth). */
  async enabledState(): Promise<Record<FixtureKey, boolean>> {
    const ids = await this.ids();
    const out = {} as Record<FixtureKey, boolean>;
    for (const key of Object.keys(ids) as FixtureKey[]) {
      out[key] = await this.helper.evaluate(async (i) => (await chrome.management.get(i)).enabled, ids[key]);
    }
    return out;
  }

  /** Enable/disable a fixture behind Extensity's back (as the user would on chrome://extensions). */
  async setEnabled(key: FixtureKey, enabled: boolean): Promise<void> {
    const id = (await this.ids())[key];
    await this.helper.evaluate(([i, e]) => chrome.management.setEnabled(i, e), [id, enabled] as const);
  }
}

/**
 * Pages build their view models asynchronously (chrome.management.getAll + chrome.storage reads), so
 * interacting too early races the initial load. Call this after any manual reload or navigation;
 * `extensity.open*()` already does.
 */
export async function waitForPageReady(page: Page): Promise<void> {
  await page.waitForFunction(() => !!window.vm); // set right after the view model issued its reads
  await waitForStorageLoaded(page);
  await page.waitForFunction((n) => {
    const exts = window.vm.exts; // popup and profiles page; options page has none
    return !exts || exts.extensions().length >= n;
  }, ALL_NAMES.length);
}

/**
 * Wait until the page's initial chrome.storage reads have been answered. Values using the
 * `persistable` extender (toggled, activeProfile, localProfiles) only start saving once their first
 * read returns, so a click before that is applied in memory but never written to storage.
 * Storage requests are answered in order, so reads issued now resolve after the page's own; the
 * second round covers reads the page issues from its first callbacks (profiles after localProfiles).
 */
async function waitForStorageLoaded(page: Page): Promise<void> {
  await page.evaluate(async () => {
    for (let round = 0; round < 2; round++) {
      await Promise.all([chrome.storage.sync.get(null), chrome.storage.local.get(null)]);
    }
  });
}

/**
 * Id Chromium gives an unpacked extension: the first 32 hex digits of the SHA-256 of its absolute path,
 * mapped 0-f to a-p. (Windows hashes the UTF-16 path instead; the tests run on macOS and Linux.)
 */
function unpackedExtensionId(dir: string): string {
  const hex = createHash('sha256').update(fs.realpathSync(dir)).digest('hex').slice(0, 32);
  return [...hex].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
}

/** Popup helpers (index.html). */
export const popup = {
  /** Extension rows; scope with `section` when Favorites duplicates rows. */
  rows: (page: Page): Locator => page.locator('#content li.extension'),
  row: (page: Page, name: string): Locator => page.locator('#content li.extension').filter({ hasText: name }),
  rowNames: (page: Page): Locator => page.locator('#content li.extension > span'),
  profiles: (page: Page): Locator => page.locator('section#profiles li'),
  switchIcon: (page: Page): Locator => page.locator('#header a.switch i'),
};

export const test = base.extend<{ context: BrowserContext; extensity: Extensity }>({
  // Every test gets a throwaway Chromium profile with Extensity + fixtures loaded unpacked.
  // Must be Playwright's bundled Chromium: branded Google Chrome ignores --load-extension.
  context: async ({ headless }, use) => {
    const dirs = [EXTENSITY_PATH, ...['alpha', 'bravo', 'charlie', 'theme'].map((d) => path.join(FIXTURE_DIR, d))].join(',');
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium', // full Chromium in new-headless mode; headless-shell can't load extensions
      headless,
      slowMo: Number(process.env.SLOWMO) || 0,
      args: [`--disable-extensions-except=${dirs}`, `--load-extension=${dirs}`],
    });
    await use(context);
    await context.close();
  },

  extensity: async ({ context }, use) => {
    const id = unpackedExtensionId(EXTENSITY_PATH);
    const helper = await context.newPage();
    // Extensions finish loading shortly after the browser starts; until then the page is blocked.
    await expect(async () => {
      await helper.goto(`chrome-extension://${id}/options.html`);
    }, `Extensity did not load as ${id} from ${EXTENSITY_PATH}`).toPass({ timeout: 10_000 });
    const extensity = new Extensity(context, helper, id);
    await expect
      .poll(async () => (await extensity.installed()).map((e) => e.name), { message: 'fixtures did not load' })
      .toEqual(expect.arrayContaining([...ALL_NAMES, THEME_NAME]));
    await use(extensity);
  },
});

export { expect };
