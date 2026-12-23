import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, webkit } from 'playwright';

export async function checkSite(origin) {
  const screenshotDir = process.env.PLAYWRIGHT_SCREENSHOT_DIR || path.join(os.tmpdir(), 'freebench-browser-smoke');
  mkdirSync(screenshotDir, { recursive: true });
  const paths = [
    '/',
    '/models',
    '/providers',
    '/benchmarks',
    '/research',
    '/best/agentic-coding',
    '/models/llama-4-maverick',
    '/models/gemini-2.5-flash',
    '/providers/openrouter',
    '/guides',
    '/guides/opencode',
    '/compare',
    '/stack',
    '/proxy',
  ];
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage();
      page.setDefaultTimeout(10000);
      const errors = [];
      const consoleErrors = [];
      let currentRoute = 'initial page load';
      let delayedModelNavigation = false;
      let delayedNavigationMs = 0;
      page.on('pageerror', error => {
        const route = new URL(page.url()).pathname;
        errors.push(`${currentRoute} (actual ${route}): ${error.stack ?? error.message}`);
      });
      page.on('console', message => {
        if (message.type() !== 'error') return;
        const text = message.text();
        if (text.includes('Failed to fetch RSC payload')
          && text.includes('Falling back to browser navigation')) return;
        consoleErrors.push(`${currentRoute}: ${text}`);
      });
      await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname.startsWith('/_vercel/')) {
          return route.fulfill({ status: 204, body: '' });
        }
        if (url.pathname === '/models' && !delayedModelNavigation) {
          delayedModelNavigation = true;
          const startedAt = Date.now();
          return new Promise(resolve => setTimeout(resolve, 400)).then(() => {
            delayedNavigationMs = Date.now() - startedAt;
            return route.continue();
          });
        }
        return route.continue();
      });
      for (const width of [375, 490, 768, 1440]) {
        const height = width === 490 ? 420 : 900;
        await page.setViewportSize({ width, height });
        for (const routePath of paths) {
          currentRoute = `${engine.name()} ${routePath} at ${width}px`;
          const response = await page.goto(origin + routePath, { waitUntil: 'networkidle' });
          assert.equal(response.status(), 200, `${engine.name()} ${routePath} at ${width}`);
          await page.getByRole('heading', { level: 1 }).first().waitFor();
          if (routePath === '/models') {
            assert.ok(delayedModelNavigation, `${engine.name()} delayed models navigation was exercised`);
            assert.ok(delayedNavigationMs >= 350,
              `${engine.name()} simulated network delay was ${delayedNavigationMs}ms`);
          }
          if (routePath === '/') {
            const search = page.getByLabel('Search models', { exact: true });
            await search.fill('no-such-fixture');
            await page.getByText('No free models match your filters in this view.', { exact: true }).waitFor();
            await page.getByRole('button', { name: 'Reset all filters', exact: true }).click();
            assert.equal(await search.inputValue(), '');
            await page.getByText('No free models match your filters in this view.', { exact: true })
              .waitFor({ state: 'detached' });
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
          } else if (routePath === '/compare') {
            const select = page.getByLabel('Add model to comparison');
            await select.selectOption({ index: 1 });
            await page.getByRole('button', { name: 'Add Model', exact: true }).click();
            await page.waitForURL(url => url.searchParams.get('models')?.split(',').length === 4);
            await page.reload();
            assert.ok(await select.isDisabled());
            await page.getByRole('button', { name: /^Remove / }).first().click();
            await page.waitForURL(url => url.searchParams.get('models')?.split(',').length === 3);
          } else if (routePath === '/stack') {
            await page.getByRole('button', { name: 'Route Prompt' }).click();
            await page.getByText(/^Recommended:/).first().waitFor();
          } else if (routePath === '/proxy') {
            const proxyCopy = await page.locator('body').innerText();
            assert.match(proxyCopy, /positive eligible balance/i);
            assert.match(proxyCopy, /cannot resume a response/i);
            assert.doesNotMatch(proxyCopy, /mid-stream/i);
          }
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
          const routeSlug = routePath === '/' ? 'home' : routePath.slice(1).replaceAll('/', '-');
          await page.screenshot({
            path: path.join(screenshotDir, `${engine.name()}-${width}-${routeSlug}.png`),
            fullPage: true,
          });
          if (width === 490 && [
            '/models',
            '/models/llama-4-maverick',
            '/providers',
            '/benchmarks',
            '/research',
            '/guides',
          ].includes(routePath)) {
            await page.screenshot({
              path: path.join(screenshotDir, `reference-${engine.name()}-${routeSlug}.png`),
            });
          }
          const overflowDetails = overflow > 1 ? await page.evaluate(() => {
            return [...document.querySelectorAll('body *')]
              .map((element) => ({
                element,
                rect: element.getBoundingClientRect(),
              }))
              .filter(({ element, rect }) => rect.right > innerWidth + 1
                && rect.width > 0 && getComputedStyle(element).position !== 'fixed'
                && !(() => {
                  let parent = element.parentElement;
                  while (parent) {
                    const style = getComputedStyle(parent);
                    if (style.overflowX === 'auto' || style.overflowX === 'scroll') {
                      return parent.getBoundingClientRect().right <= innerWidth + 1;
                    }
                    parent = parent.parentElement;
                  }
                  return false;
                })())
              .sort((a, b) => b.rect.right - a.rect.right)
              .slice(0, 8)
              .map(({ element, rect }) => {
                let scrollParent = element.parentElement;
                while (scrollParent && getComputedStyle(scrollParent).overflowX === 'visible') {
                  scrollParent = scrollParent.parentElement;
                }
                const parentStyle = scrollParent ? getComputedStyle(scrollParent) : null;
                const parentRect = scrollParent?.getBoundingClientRect();
                const elementStyle = getComputedStyle(element);
                const offsetRect = element.offsetParent?.getBoundingClientRect();
                return `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''}.${String(element.className).replaceAll(' ', '.').slice(0, 100)} right=${Math.round(rect.right)} position=${elementStyle.position} left=${elementStyle.left} width=${elementStyle.width} offsetParent=${element.offsetParent?.tagName.toLowerCase() ?? 'none'}:${offsetRect ? Math.round(offsetRect.left) : 'none'} scrollParent=${scrollParent?.tagName.toLowerCase() ?? 'none'}:${parentStyle?.overflowX ?? 'none'}:${parentRect ? Math.round(parentRect.right) : 'none'}:${scrollParent?.scrollWidth ?? 'none'} text=${element.textContent?.trim().slice(0, 80)}`;
              });
          }) : [];
          assert.ok(overflow <= 1,
            `${engine.name()} ${routePath} at ${width} overflows by ${overflow}px: ${overflowDetails.join(' | ')}`);
          console.log(engine.name(), width, routePath);
        }
      }
      assert.deepEqual(errors, [], errors.join('\n'));
      assert.deepEqual(consoleErrors, [], consoleErrors.join('\n'));
    } finally {
      await browser.close();
    }
  }
}
