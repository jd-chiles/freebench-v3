import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';

export async function checkSite(origin) {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage();
      page.setDefaultTimeout(10000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.route('**/*', route => new URL(route.request().url()).origin === origin
        ? route.continue() : route.abort());
      for (const width of [375, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        for (const path of ['/', '/compare', '/stack', '/proxy']) {
          const response = await page.goto(origin + path);
          assert.equal(response.status(), 200);
          if (path === '/') {
            const search = page.getByLabel('Search models', { exact: true });
            await search.fill('no-such-fixture');
            await page.getByRole('button', { name: 'Clear search', exact: true }).click();
            assert.equal(await search.inputValue(), '');
            const providerTrigger = page.getByRole('button', { name: /^Providers(?: \(\d+\))?$/ });
            await providerTrigger.click();
            const providerSearch = page.getByLabel('Search providers', { exact: true });
            assert.equal(await providerSearch.getAttribute('placeholder'), 'Search providers...');
            await providerSearch.fill('Mistral');
            assert.equal(await page.getByRole('status').innerText(), 'No providers match this search.');
            await providerSearch.fill('');
            await page.keyboard.press('Escape');
            assert.equal(await providerTrigger.getAttribute('aria-expanded'), 'false');
            await page.waitForFunction(() => document.activeElement?.getAttribute('aria-expanded') === 'false'
              && document.activeElement?.textContent?.includes('Providers'));
            assert.equal(await providerTrigger.evaluate((element) => element === document.activeElement), true);

            const keyMenuTrigger = page.getByRole('button', { name: 'Configure my free API keys' });
            await keyMenuTrigger.click();
            await page.keyboard.press('Escape');
            assert.equal(await keyMenuTrigger.getAttribute('aria-expanded'), 'false');
            await page.waitForFunction(() => document.activeElement?.getAttribute('aria-expanded') === 'false'
              && document.activeElement?.getAttribute('aria-label') === 'Configure my free API keys');
            assert.equal(await keyMenuTrigger.evaluate((element) => element === document.activeElement), true);
          } else if (path === '/compare') {
            const select = page.getByLabel('Add model to comparison');
            await select.selectOption({ index: 1 });
            await page.getByRole('button', { name: 'Add Model', exact: true }).click();
            await page.waitForURL(url => url.searchParams.get('models')?.split(',').length === 4);
            await page.reload();
            assert.ok(await select.isDisabled());
            await page.getByRole('button', { name: /^Remove / }).first().click();
            await page.waitForURL(url => url.searchParams.get('models')?.split(',').length === 3);
          } else if (path === '/stack') {
            await page.getByRole('button', { name: 'Route Prompt' }).click();
            await page.getByText(/^Recommended:/).first().waitFor();
          } else {
            const proxyCopy = await page.locator('body').innerText();
            assert.match(proxyCopy, /positive eligible balance/i);
            assert.match(proxyCopy, /cannot resume a response/i);
            assert.doesNotMatch(proxyCopy, /mid-stream/i);
          }
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
          assert.ok(overflow <= 1, `${engine.name()} ${path} at ${width} overflows by ${overflow}px`);
          console.log(engine.name(), width, path);
        }
      }
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  }
}
