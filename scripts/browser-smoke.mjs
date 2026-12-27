import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';

export async function checkSite(origin) {
  const portfolioPaths = [
    '/models',
    '/models/llama-3.3-70b-instruct',
    '/providers',
    '/benchmarks',
    '/research',
    '/guides',
  ];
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
        for (const path of ['/', '/compare', '/stack', ...portfolioPaths]) {
          const response = await page.goto(origin + path);
          assert.equal(response.status(), 200);
          if (path === '/') {
            const search = page.getByLabel('Search models', { exact: true });
            await search.fill('no-such-fixture');
            await page.getByRole('button', { name: 'Clear search', exact: true }).click();
            assert.equal(await search.inputValue(), '');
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
            await page.locator('main h1').first().waitFor();
          }
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
          assert.ok(overflow <= 1, `${engine.name()} ${path} at ${width} overflows by ${overflow}px`);
          console.log(engine.name(), width, path);
        }
      }
      await page.goto(origin + '/models');
      await page.keyboard.press('Tab');
      const focus = await page.evaluate(() => {
        const active = document.activeElement;
        return { tag: active?.tagName, visible: active instanceof HTMLElement && getComputedStyle(active).outlineStyle !== 'none' };
      });
      assert.ok(focus.tag === 'A' || focus.tag === 'BUTTON', `${engine.name()} keyboard focus did not reach a link or button`);
      assert.ok(focus.visible, `${engine.name()} keyboard focus has no visible outline`);
      const modelSearch = page.getByRole('textbox', { name: 'Search models' });
      for (let step = 0; step < 20 && !(await modelSearch.evaluate((element) => element === document.activeElement)); step++) {
        await page.keyboard.press('Tab');
      }
      assert.ok(await modelSearch.evaluate((element) => element === document.activeElement), `${engine.name()} keyboard navigation did not reach model search`);
      assert.equal(await modelSearch.locator('..').evaluate((element) => getComputedStyle(element).outlineStyle), 'solid');
      assert.equal(await page.getByRole('region', { name: 'Model catalog results' }).count(), 1);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  }
}
