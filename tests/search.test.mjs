import assert from 'node:assert/strict';
import { glob } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { parse } from 'ultrahtml';
import { querySelector } from 'ultrahtml/selector';
import { chromiumOptions, launchChromium } from './helpers/chromium.mjs';
import { textContent } from './helpers/html.mjs';
import { almanacTitle, hangulSample, hangulTitleTerm, preparePublishedSite } from './helpers/published-site.mjs';
import { startPreview } from './helpers/site.mjs';

test('indexes public posts and serves search', async (t) => {
  const { root, dist, readDistFile, rebuild } = await preparePublishedSite(t);
  rebuild();
  const origin = await startPreview(t, root);
  const home = await readDistFile('index.html');

  await t.test('omits stock Pagefind widgets from the published bundle', async () => {
    const widgets = await Array.fromAsync(glob('pagefind/pagefind-*ui.*', { cwd: dist }));
    assert.deepEqual(widgets, []);
  });

  await t.test('searches published titles and bodies with English and Hangul queries', async (t) => {
    assert.ok(querySelector(parse(home), 'a[aria-label="Search"][href="/search/"]'));

    await t.test('prerenders the labeled searchbox without linking Pagefind assets', async () => {
      const response = await fetch(new URL('search/', origin));
      assert.equal(response.status, 200);
      const page = await response.text();
      const search = querySelector(parse(page), 'form[role="search"]');
      assert.ok(search);
      const input = querySelector(search, 'input[type="search"]');
      assert.ok(input?.attributes.id);
      assert.equal(textContent(querySelector(search, `label[for="${input.attributes.id}"]`)), 'Search the blog');
      assert.ok(querySelector(search, '[role="status"]'));
      assert.ok(page.trimEnd().endsWith('</html>'), 'search scripts must be inside the document');
      assert.doesNotMatch(page, /\b(?:src|href)="\/pagefind\//);
    });

    const pagefind = await import(pathToFileURL(path.join(root, 'dist/pagefind/pagefind.js')));
    await pagefind.options({ basePath: new URL('pagefind/', origin).href, baseUrl: '/' });

    for (const [term, expected] of [
      ['Midwinter', [['/posts/winter-note/', 'Midwinter notes']]],
      ['Almanac', [['/posts/old/', almanacTitle]]],
      [hangulTitleTerm, [['/posts/old/', almanacTitle]]],
      ['revised', [['/posts/revised/', 'Recently revised post']]],
      ['Icicle', [['/posts/notes/recent/', 'Latest post']]],
      [hangulSample, [['/posts/notes/recent/', 'Latest post']]],
      ['Observatory', [['/posts/notes/recent/', 'Latest post'], ['/posts/winter-note/', 'Midwinter notes']]],
      ['backpressure', [['/posts/old/', almanacTitle]]],
      ['station', [['/posts/winter-note/', 'Midwinter notes']]],
      ['Private', []],
      ['Unpublished', []],
      ['"Archive"', []],
      ['"Table of contents"', []],
      ['plaintext', []],
      ['Dendrochronology', []],
      ['summary', []],
      ['Published', []],
      ['min', []],
    ]) {
      const { results } = await pagefind.search(term);
      const matches = await Promise.all(results.map((result) => result.data()));
      const hits = matches.map(({ url, meta }) => [url, meta.title]);
      assert.deepEqual(hits.sort(([a], [b]) => a.localeCompare(b)), expected, term);
    }
  });

  await t.test('runs the search interface in Chromium', chromiumOptions, async (t) => {
    const browser = await launchChromium(t);

    await t.test('loads only Pagefind core assets and only for a nonblank search', async () => {
      for (const width of [320, 1280]) {
        const view = await browser.newPage({ viewport: { width, height: 720 } });
        try {
          const requests = [];
          view.context().on('request', (request) => {
            const { pathname } = new URL(request.url());
            if (pathname.startsWith('/pagefind/')) requests.push(pathname);
          });
          await view.goto(new URL('search/', origin).href);
          const input = view.getByRole('searchbox');
          await input.press('Space');
          await view.waitForLoadState('networkidle');
          assert.deepEqual(requests, [], `${width}px: Pagefind must wait for a nonblank query`);

          await input.fill('backpressure');
          const results = view.getByRole('search').getByRole('listitem');
          const result = results.filter({ has: view.getByRole('link', { name: almanacTitle }) });
          await result.locator('mark').getByText('backpressure', { exact: true }).waitFor();
          assert.match(await result.textContent(), /<img src=x> & text/);
          assert.equal(await result.locator('img').count(), 0);
          assert.ok(requests.includes('/pagefind/pagefind.js'));
          assert.ok(!requests.some((asset) => /(?:-ui\b|\.css$)/.test(asset)), requests.join(', '));
        } finally {
          await view.close();
        }
      }
    });

    await t.test('loads result batches on demand and ignores a superseded response', async (t) => {
      const view = await browser.newPage();
      const release = Promise.withResolvers();
      t.after(async () => {
        release.resolve();
        await view.close();
      });
      await view.route('**/pagefind/pagefind.js', (route) => route.fulfill({
        contentType: 'text/javascript',
        body: `export async function search(term) {
          return { results: Array.from({ length: term === 'many' ? 17 : 1 }, (_, index) => ({
            data: async () => (await fetch('/search-fixture/' + term + '/' + index)).json(),
          })) };
        }`,
      }));
      const requested = [];
      await view.route('**/search-fixture/**', async (route) => {
        const [term, index] = new URL(route.request().url()).pathname.split('/').slice(-2);
        requested.push(term);
        if (term === 'slow') await release.promise;
        await route.fulfill({ json: { url: '/posts/old/', meta: { title: `${term} ${index}` }, excerpt: term } });
      });
      await view.goto(new URL('search/', origin).href);
      const search = view.getByRole('search');
      const input = search.getByRole('searchbox');
      await Promise.all([view.waitForRequest('**/search-fixture/slow/0'), input.fill('slow')]);
      await input.fill('many');
      const status = search.getByRole('status').filter({ hasText: '17 results for "many"' });
      await status.waitFor();
      const initial = await search.getByRole('link').count();
      assert.ok(initial > 0 && initial < 17);
      assert.equal(requested.filter((term) => term === 'many').length, initial);

      const slowResponse = view.waitForResponse('**/search-fixture/slow/0');
      release.resolve();
      await (await slowResponse).finished();
      await search.getByRole('button', { name: 'Show more results' }).press('Enter');
      const next = search.getByRole('link', { name: `many ${initial}`, exact: true });
      await next.waitFor();
      assert.ok(await next.evaluate((el) => el === document.activeElement));
      assert.ok(await status.isVisible());
      assert.equal(await search.getByRole('link', { name: 'slow 0' }).count(), 0);
    });

    await t.test('wraps long result titles and search terms inside the search UI', async (t) => {
      const view = await browser.newPage({ viewport: { width: 320, height: 640 } });
      t.after(() => view.close());
      await view.goto(new URL('search/', origin).href);
      const input = view.getByRole('searchbox');
      await input.fill('Almanac');
      const result = view.getByRole('link', { name: almanacTitle });
      assert.ok(await result.evaluate((link) => {
        const card = link.closest('li').getBoundingClientRect();
        const text = document.createRange();
        text.selectNodeContents(link);
        return [...text.getClientRects()].every((rect) => rect.left >= card.left && rect.right <= card.right);
      }), 'long technical names stay inside the result');

      const query = 'qzxunmatchable'.repeat(8);
      await input.fill(query);
      const summary = view.getByRole('status').filter({ hasText: `0 results for "${query}"` });
      assert.ok(await summary.evaluate((el) => el.scrollWidth <= el.clientWidth), 'the search term fits the summary');
    });
  });
});
