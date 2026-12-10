import assert from 'node:assert/strict';
import { cp, glob } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { parse } from 'ultrahtml';
import { querySelector, querySelectorAll } from 'ultrahtml/selector';
import { chromiumOptions, launchChromium } from './helpers/chromium.mjs';
import { feedHref, textContent } from './helpers/html.mjs';
import { blogUrl, literalDescription, preparePublishedSite, seedDraft } from './helpers/published-site.mjs';
import { readFeed } from './helpers/rss.mjs';
import { createTestSite, fixtures, startPreview } from './helpers/site.mjs';

const linkPair = (link) => [link.attributes.href, link.attributes['aria-label'] ?? textContent(link).trim()];
const expectedFooterLinks = [['/archive/', 'Archive'], ['/rss.xml', 'RSS']];

function assertFooterLinks(page) {
  const footer = querySelector(parse(page), 'body > footer');
  assert.ok(footer);
  assert.deepEqual(querySelectorAll(footer, 'a').map(linkPair), expectedFooterLinks);
  assert.equal(querySelector(footer, 'select'), undefined);
}

test('publishes the English welcome post and profile', async (t) => {
  const testSite = await createTestSite(t);
  const { posts, readDistFile, rebuild } = testSite;
  await seedDraft(testSite);
  await cp(path.join(fixtures, 'welcome.md'), path.join(posts, 'welcome.md'));
  rebuild();

  await t.test('only marks home titles when the build opts in', async () => {
    const link = querySelector(parse(await readDistFile('index.html')), 'h2 a[href="/posts/welcome/"]');
    assert.equal(link.attributes['data-astro-prefetch'], process.env.POST_LINK_PREFETCH === '1' ? 'hover' : undefined);
  });

  await t.test('publishes English section IDs on the profile and welcome post', async () => {
    for (const [file, ids] of [
      ['posts/welcome/index.html', ['code-example']],
      ['about/index.html', ['research-interests', 'find-me-online']],
    ]) {
      const source = await readDistFile(file);
      assert.doesNotMatch(source, /\p{Script=Hangul}/u, file);
      const page = parse(source);
      for (const id of ids) {
        const targets = querySelectorAll(page, `[id="${id}"]`);
        assert.deepEqual(targets.map((node) => node.name), ['h2'], `${file}#${id}`);
      }
    }
  });
});

test('shows empty views when all posts are drafts', async (t) => {
  const testSite = await createTestSite(t);
  const { readDistFile, rebuild } = testSite;
  await seedDraft(testSite);
  rebuild();

  assert.equal((await readFeed(readDistFile)).channel.item, undefined);
  const empty = await readDistFile('index.html');
  assert.match(empty, /<main\b/);
  assert.match(empty, /No posts yet\./);
  assert.equal(querySelector(parse(empty), 'main ul'), undefined);
  assert.doesNotMatch(empty, /aria-label="Post pagination"|Private post/);
  await assert.rejects(readDistFile('posts/private/index.html'), { code: 'ENOENT' });
  const emptySearch = await readDistFile('search/index.html');
  assert.match(emptySearch, /No posts yet/);
  const emptySearchDocument = parse(emptySearch);
  assert.equal(querySelector(emptySearchDocument, 'input[type="search"]'), undefined);
  const modules = (doc) => querySelectorAll(doc, 'script[type="module"]').map((script) =>
    script.attributes.src ?? textContent(script));
  assert.deepEqual(modules(emptySearchDocument), modules(parse(empty)), 'empty search needs only shared page scripts');
  await assert.rejects(readDistFile('pagefind/pagefind.js'), { code: 'ENOENT' });
  const emptyArchive = await readDistFile('archive/index.html');
  assert.match(emptyArchive, /No posts yet\./);
  assert.doesNotMatch(emptyArchive, /<h[23]\b|href="\/posts\//);
  const emptyTags = await readDistFile('tags/index.html');
  assert.match(emptyTags, /No posts have tags yet/);
  assert.doesNotMatch(emptyTags, /Draft-only|Markdown/);
  const emptyCategories = await readDistFile('categories/index.html');
  assert.match(emptyCategories, /No posts have categories yet/);
  assert.doesNotMatch(emptyCategories, /Draft category|Development notes/);

  assertFooterLinks(empty);
});

test('publishes and serves post listings and navigation', async (t) => {
  const { root, dist, readDistFile, rebuild } = await preparePublishedSite(t);
  rebuild();
  const origin = await startPreview(t, root);

  const home = await readDistFile('index.html');
  const second = await readDistFile('2/index.html');
  const third = await readDistFile('3/index.html');
  const last = await readDistFile('4/index.html');
  assert.match(last, /href="\/posts\/revised\/"/, 'an update must not reorder published posts');
  assert.equal(textContent(querySelector(parse(home), 'h2 a[href="/posts/notes/recent/"]')), 'Latest post');
  assert.doesNotMatch(home, /Earlier Almanac entry|Private post/);
  assert.match(second, /href="\/posts\/old\/"/);
  assert.doesNotMatch(second, /Latest post|Private post/);

  await t.test('links to Archive and RSS in the site footer on every page', async () => {
    for await (const file of glob('**/*.html', { cwd: dist })) {
      const footers = querySelectorAll(parse(await readDistFile(file)), 'body > footer');
      assert.equal(footers.length, 1, file);
      const nav = querySelector(footers[0], 'nav[aria-label="More from the blog"]');
      assert.ok(nav, file);
      const links = querySelectorAll(nav, 'a');
      assert.deepEqual(links.map(linkPair), expectedFooterLinks, file);
      assert.equal(links[0].attributes['aria-current'], file === 'archive/index.html' ? 'page' : undefined, file);
    }
    for (const page of [home, second, third, last]) assertFooterLinks(page);
  });

  const publishedPaths = ['/posts/notes/recent/', '/posts/old/', '/posts/winter-note/', '/posts/revised/'];
  await t.test('generates a detail page for every published post and none for drafts', async () => {
    const files = await Array.fromAsync(glob('posts/**/*.html', { cwd: dist }));
    assert.deepEqual(files.sort(), publishedPaths.map((url) => path.join(url.slice(1), 'index.html')).sort());
  });

  await t.test('opts only home and related post titles into hover prefetch', async () => {
    const expected = new Map([
      ['index.html', '/posts/notes/recent/'],
      ['posts/notes/recent/index.html', '/posts/revised/'],
      ['posts/revised/index.html', '/posts/notes/recent/'],
    ]);
    for await (const file of glob('**/*.html', { cwd: dist })) {
      const page = parse(await readDistFile(file));
      const target = expected.get(file);
      const links = querySelectorAll(page, '[data-astro-prefetch]');
      assert.deepEqual(links.map(({ name, attributes }) =>
        [name, attributes.href, attributes['data-astro-prefetch']]), target ? [['a', target, 'hover']] : [], file);
    }
  });

  await t.test('publishes all public posts in a single RSS feed in publication order', async () => {
    const rss = await readFeed(readDistFile);
    assert.equal(rss['@_version'], '2.0');
    const { title, description, link, language, item: items } = rss.channel;
    assert.equal(title, 'Test Blog');
    assert.equal(description, 'Default site description');
    assert.equal(link, `${blogUrl}/`);
    assert.equal(language, 'en-GB');
    assert.deepEqual(items.map((item) => item.link), publishedPaths.map((pathname) => `${blogUrl}${pathname}`));
    assert.equal(items[0].title, 'Latest post');
    assert.equal(items[0].pubDate, 'Sun, 01 Feb 2026 00:00:00 GMT');
    assert.equal(items[0].description, 'Latest post summary');
  });

  await t.test('shows page numbers and links only to adjacent pages', () => {
    for (const [index, page] of [home, second, third, last].entries()) {
      assert.match(page, /aria-label="Post pagination"/);
      assert.ok(page.includes(`${index + 1} / 4`));
    }
    assert.doesNotMatch(home, /rel="prev"/);
    assert.match(home, /href="\/2\/" rel="next">Next page/);
    assert.match(second, /href="\/" rel="prev">Previous page/);
    assert.match(second, /href="\/3\/" rel="next">Next page/);
    assert.match(last, /href="\/3\/" rel="prev">Previous page/);
    assert.doesNotMatch(last, /rel="next"/);
  });

  const article = await readDistFile('posts/notes/recent/index.html');
  assert.match(article, /<h1\b[^>]*>Latest post<\/h1>/);
  assert.match(article, /<strong>Post body<\/strong>/);

  await t.test('opens the standalone Markdown profile from the main menu', async () => {
    for (const page of [home, article]) {
      assert.match(page, /href="\/about\/"[^>]*>About<\/a>/);
    }
    const about = await readDistFile('about/index.html');
    assert.match(about, /<title>Author notes \| Test Blog<\/title>/);
    assert.match(about, /<meta name="description" content="Research activities">/);
    assert.match(about, /<h1\b[^>]*>Author notes<\/h1>/);
    assert.match(about, /<strong>Test Author<\/strong>/);
    assert.match(about, /<li>Dendrochronology<\/li>/);
    assert.deepEqual(querySelectorAll(parse(about), 'figcaption').map(textContent), ['plaintext']);
    assert.doesNotMatch(about, /Table of contents|href="#research-interests"/);
    assert.match(about, /href="https:\/\/social\.example\.test\/researcher"[^>]*>Researcher profile<\/a>/);
  });

  await t.test('resolves internal links and their fragments in generated HTML pages', async () => {
    const links = new Map();
    for await (const file of glob('**/*.html', { cwd: dist })) {
      const source = new URL(file.split(path.sep).join('/').replace(/(^|\/)index\.html$/, '$1'), blogUrl);
      for (const { attributes: { href } } of querySelectorAll(parse(await readDistFile(file)), 'a[href]')) {
        const target = new URL(href, source);
        if (target.origin === source.origin) links.set(target.href, source.pathname);
      }
    }
    const previewOrigin = new URL(origin).origin;
    for (const [href, source] of links) {
      const { pathname, search, hash } = new URL(href);
      const response = await fetch(`${previewOrigin}${pathname}${search}`, {
        method: hash ? 'GET' : 'HEAD', redirect: 'manual',
      });
      const message = `${source} links to ${href}`;
      assert.equal(response.status, 200, message);
      if (hash) {
        const id = decodeURIComponent(hash.slice(1));
        const targets = querySelectorAll(parse(await response.text()), '[id]');
        assert.ok(targets.some((node) => node.attributes.id === id), message);
      }
    }
  });

  await t.test('serves an English 404 page with the main menu and a link home', async () => {
    const response = await fetch(new URL('/posts/notes/missing-post/', origin), { redirect: 'manual' });
    assert.equal(response.status, 404);
    const page = await response.text();
    assert.match(page, /<title>404[^<]* \| Test Blog<\/title>/);
    assert.match(page, /<nav\b[^>]*aria-label="Main menu"/);
    assert.match(page, /<h1\b[^>]*>[^<]*Page not found<\/h1>/);
    assert.match(page, /href="\/"[^>]*>Back to home<\/a>/);
  });

  await t.test('applies site settings to the list and post pages', async () => {
    for (const [page, pathname] of [
      [home, '/'],
      [second, '/2/'],
      [article, '/posts/notes/recent/'],
      [await readDistFile('about/index.html'), '/about/'],
    ]) {
      assert.match(page, /<html lang="en-GB">/);
      const document = parse(page);
      assert.equal(feedHref(document), 'https://blog.example.test/rss.xml');
      assert.ok(querySelector(document, 'a[href="#main"]') && querySelector(document, 'main#main'));
      const menu = querySelector(document, 'header nav[aria-label="Main menu"]');
      assert.ok(menu);
      const current = querySelectorAll(menu, 'a[aria-current="page"]').map((link) => link.attributes.href);
      assert.deepEqual(current, ['/', '/about/'].includes(pathname) ? [pathname] : []);
      assert.deepEqual(querySelectorAll(menu, 'a').map(linkPair), [
        ['/', 'Test Blog'], ['/about/', 'About'], ['/search/', 'Search'],
      ]);
      if (page === home || page === second) {
        assert.equal(querySelector(document, 'aside'), undefined);
        assert.ok(querySelector(menu, 'select'), `No header theme picker on ${pathname}`);
      } else {
        const social = querySelector(document, 'footer nav[aria-label="Social links"]');
        assert.ok(social);
        assert.deepEqual(querySelectorAll(social, 'a[rel="me"]').map(linkPair), [
          ['https://code.example.test/me', 'Code'], ['https://social.example.test/@writer', 'Profile'],
        ]);
      }
    }
    const main = querySelector(parse(home), 'main');
    assert.equal(textContent(querySelector(main, 'h1')), 'Posts');
    assert.ok(!textContent(main).includes('Home-only description'));
    assert.match(article, /<meta name="description" content="Latest post summary">/);
    const oldArticle = await readDistFile('posts/old/index.html');
    assert.match(oldArticle, /<meta name="description" content="Default site description">/);
    assert.match(article, /<meta name="author" content="Haneul Kim">/);
    for (const page of [home, second, oldArticle]) {
      assert.match(page, /<meta name="author" content="Test Author">/);
    }
  });

  for (const page of [home, article]) {
    assert.match(page, /<time datetime="2026-02-01">2026-02-01<\/time>/);
    assert.ok(textContent(querySelector(parse(page), 'main')).includes('Latest post summary'));
  }

  await t.test('opens links and renders the feed in Chromium', chromiumOptions, async (t) => {
    const browser = await launchChromium(t);

    await t.test('opens home and related post titles without JavaScript', async (t) => {
      const context = await browser.newContext({ javaScriptEnabled: false });
      t.after(() => context.close());
      const page = await context.newPage();
      await page.goto(origin);
      for (const [section, title, pathname] of [
        ['main', 'Latest post', '/posts/notes/recent/'],
        ['article footer section', 'Recently revised post', '/posts/revised/'],
      ]) {
        await page.locator(section).getByRole('link', { name: title, exact: true }).click();
        const target = new URL(pathname, origin).href;
        await page.waitForURL(target);
        assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), title);
      }
    });

    await t.test('preserves literal summary text in RSS readers that render HTML', async (t) => {
      const page = await browser.newPage();
      t.after(() => page.close());
      const summary = (await readFeed(readDistFile)).channel.item.at(-1).description;
      const visibleText = await page.evaluate((html) =>
        new DOMParser().parseFromString(html, 'text/html').body.textContent, summary);
      assert.equal(visibleText, literalDescription);
    });
  });
});
