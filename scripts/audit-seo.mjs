import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    origin: { type: 'string', default: 'https://www.freebench.org' },
    canonical: { type: 'string' },
  },
});
const origin = new URL(values.origin).origin;
const canonical = new URL(values.canonical ?? origin).origin;
const failures = [];
const linkedModels = new Map();
const titles = new Map();

async function get(path) {
  return fetch(origin + path, {
    headers: { 'User-Agent': 'Twitterbot' },
    redirect: 'manual',
    signal: AbortSignal.timeout(15_000),
  });
}

function attribute(html, name) {
  return html.match(new RegExp(`\\b${name}="([^"]*)"`, 'i'))?.[1];
}

const robots = await get('/robots.txt');
const robotsText = await robots.text();
if (!robots.ok || !robotsText.split(/\r?\n/).includes(`Sitemap: ${canonical}/sitemap.xml`)) {
  failures.push('/robots.txt has an incorrect status or sitemap URL');
}
const sitemap = await get('/sitemap.xml');
const sitemapText = await sitemap.text();
const urls = Array.from(sitemapText.matchAll(/<loc>([^<]+)<\/loc>/g), (match) => match[1]);
if (!sitemap.ok || !urls.length || new Set(urls).size !== urls.length) {
  failures.push('/sitemap.xml has an incorrect status, no URLs, or duplicate URLs');
}

let nextUrl = 0;
await Promise.all(Array.from({ length: 8 }, async () => {
  while (nextUrl < urls.length) {
    const url = urls[nextUrl++];
    if (!url.startsWith(canonical + '/')) {
      failures.push(`Sitemap uses the wrong origin for ${url}`);
      continue;
    }
    const path = url.slice(canonical.length);
    try {
      const response = await get(path);
      if (response.status !== 200) {
        failures.push(`${path} returned ${response.status}`);
        continue;
      }
      const html = await response.text();
      const links = Array.from(html.matchAll(/<link\b[^>]+>/gi), (match) => match[0]);
      const canonicals = links.filter((link) => attribute(link, 'rel') === 'canonical');
      const declaredCanonical = canonicals.length === 1 ? attribute(canonicals[0], 'href') : null;
      if (!declaredCanonical || new URL(declaredCanonical).href !== new URL(url).href) {
        failures.push(`${path} lacks exactly one matching canonical`);
      }
      const title = html.match(/<title>([^<]+)<\/title>/i)?.[1];
      const description = Array.from(html.matchAll(/<meta\b[^>]+>/gi), (match) => match[0])
        .find((meta) => attribute(meta, 'name') === 'description');
      if (!title || !description || !attribute(description, 'content')) {
        failures.push(`${path} is missing a title or description`);
      } else if (titles.has(title)) {
        failures.push(`${path} shares a title with ${titles.get(title)}`);
      } else {
        titles.set(title, path);
      }
      if ((html.match(/<h1(?:\s|>)/gi) ?? []).length !== 1) {
        failures.push(`${path} should have one H1`);
      }
      if (/<meta\b[^>]*\bname="robots"[^>]*\bnoindex\b/i.test(html)) {
        failures.push(`${path} is in the sitemap and says noindex`);
      }
      for (const [, href] of html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/gi)) {
        const candidate = new URL(href, origin);
        if ([origin, canonical].includes(candidate.origin) && /^\/models\/[^/]+$/.test(candidate.pathname)) {
          const sources = linkedModels.get(candidate.pathname) ?? new Set();
          sources.add(path);
          linkedModels.set(candidate.pathname, sources);
        }
      }
    } catch (error) {
      failures.push(`${path} could not be checked: ${error.message}`);
    }
  }
}));

const known = new Set(urls.map((url) => new URL(url).pathname));
const additionalModels = [...linkedModels.keys()].filter((path) => !known.has(path));
for (const path of additionalModels) {
  try {
    const response = await get(path);
    await response.body?.cancel();
    if (response.status !== 200) {
      const sources = [...linkedModels.get(path)].sort().join(', ');
      failures.push(`Linked model ${path} from ${sources} returned ${response.status}`);
    }
  } catch (error) {
    failures.push(`Linked model ${path} could not be checked: ${error.message}`);
  }
}
console.log(`Checked ${urls.length} sitemap URLs and ${additionalModels.length} additional linked model URLs on ${origin}.`);
if (failures.length) {
  for (const failure of failures.sort()) console.error(failure);
  console.error(`${failures.length} failed checks.`);
  process.exitCode = 1;
}

