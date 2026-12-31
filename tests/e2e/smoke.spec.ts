import fs from 'node:fs';
import path from 'node:path';
import { test, expect, popup, ALL_NAMES, EXTENSITY_PATH } from './fixtures';

declare const chrome: any;

test.describe('smoke', () => {
  test('loads Extensity from EXTENSITY_PATH', async ({ extensity }) => {
    test.info().annotations.push({ type: 'extension path', description: EXTENSITY_PATH });
    const page = await extensity.openOptions();
    const served = await page.evaluate(() => fetch('js/engine.js').then((r) => r.text()));
    expect(served).toBe(fs.readFileSync(path.join(EXTENSITY_PATH, 'js', 'engine.js'), 'utf8'));
  });

  test('has no background service worker', async ({ extensity }) => {
    expect(extensity.id).toMatch(/^[a-p]{32}$/);
    const manifest = await extensity.helper.evaluate(() => chrome.runtime.getManifest());
    expect(manifest.background).toBeUndefined();
    expect(extensity.context.serviceWorkers().map((w) => w.url())).not.toContainEqual(expect.stringContaining(extensity.id));
  });

  test('fixture extensions are installed and enabled', async ({ extensity }) => {
    expect(await extensity.enabledState()).toEqual({ alpha: true, bravo: true, charlie: true });
  });

  for (const file of ['index.html', 'options.html', 'profiles.html', 'backup.html'] as const) {
    test(`${file} refuses inline styles, inline scripts and requests to other servers`, async ({ extensity }) => {
      const page = await extensity.context.newPage();
      await page.goto(extensity.url(file));
      const blocked = await page.evaluate(async () => {
        const violations: string[] = [];
        document.addEventListener('securitypolicyviolation', (e) => violations.push(e.effectiveDirective));
        document.body.insertAdjacentHTML('beforeend', '<p id="probe" style="position: fixed">probe</p>');
        const script = document.createElement('script');
        script.textContent = 'window.inlineRan = true';
        document.body.appendChild(script);
        const fetched = await fetch('https://example.com/').then(() => true, () => false);
        await new Promise((resolve) => setTimeout(resolve, 100));
        return {
          inlineStyle: getComputedStyle(document.getElementById('probe')!).position,
          inlineRan: (window as any).inlineRan === true,
          fetched,
          violations: [...new Set(violations)].sort(),
        };
      });
      expect(blocked).toEqual({
        inlineStyle: 'static',
        inlineRan: false,
        fetched: false,
        violations: ['connect-src', 'script-src-elem', 'style-src-attr'],
      });
    });

    test(`${file} loads without errors`, async ({ extensity }) => {
      const page = await extensity.context.newPage();
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
      await page.goto(extensity.url(file));
      await page.waitForLoadState('load');
      await page.waitForTimeout(250); // let async chrome.* callbacks settle
      expect(errors).toEqual([]);
    });
  }

  test('popup lists the installed extensions, excluding Extensity itself', async ({ extensity }) => {
    const page = await extensity.openPopup();
    await expect(popup.rowNames(page)).toHaveText(ALL_NAMES);
    await expect(page.getByText('Extensity', { exact: true })).toBeVisible(); // header title only
  });
});
