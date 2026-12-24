import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const routes = [
  ['/models', 'Explore free AI models'],
  ['/models/gemini-2.5-pro', /Gemini/i],
  ['/providers', /Compare|Providers/i],
  ['/benchmarks', /benchmark/i],
  ['/research', /Research/i],
  ['/guides', /guides/i],
];
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
try {
  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport });
    for (const [route, heading] of routes) {
      const response = await page.goto(`http://127.0.0.1:4191${route}`, { waitUntil: 'domcontentloaded' });
      assert.equal(response.status(), 200, `${route} response at ${viewport.width}px`);
      await page.locator('h1').filter({ hasText: heading }).waitFor();
      assert.equal(await page.locator('html').evaluate((node) => node.scrollWidth), viewport.width, `${route} overflow at ${viewport.width}px`);
      for (const label of ['Models', 'Providers', 'Benchmarks', 'Research', 'Guides']) {
        assert.ok(await page.getByRole('link', { name: label }).count(), `${label} nav link at ${route}`);
      }
    }
    await page.close();
  }
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto('http://127.0.0.1:4191/models#model-search');
  const search = page.locator('#model-search');
  await search.fill('DeepSeek');
  await page.waitForTimeout(100);
  assert.match(await page.locator('body').innerText(), /DeepSeek/i);
  assert.equal(new URL(page.url()).hash, '#model-search');
  console.log('PASS: 6 routes at desktop/mobile sizes; shared nav, no overflow, model search and hash persistence.');
  await page.close();
} finally {
  await browser.close();
}
