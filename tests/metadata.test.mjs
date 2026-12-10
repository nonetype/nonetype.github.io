import assert from 'node:assert/strict';
import { cp, glob, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { imageMetadata } from 'astro/assets/utils';
import { XMLParser } from 'fast-xml-parser';
import sharp from 'sharp';
import { parse } from 'ultrahtml';
import { querySelector, querySelectorAll } from 'ultrahtml/selector';
import { site } from '../src/site.ts';
import { feedHref, textContent } from './helpers/html.mjs';
import { blogUrl, coverAlt, literalDescription, preparePublishedSite, seedDraft, seedRevisedSite } from './helpers/published-site.mjs';
import { readFeed } from './helpers/rss.mjs';
import { createTestSite, fixtures, startPreview } from './helpers/site.mjs';

const metaValues = (head, key) => {
  const attr = key.startsWith('twitter:') ? 'name' : 'property';
  return querySelectorAll(head, `meta[${attr}="${key}"]`).map((tag) => tag.attributes.content);
};
const structuredData = (head) => {
  const scripts = querySelectorAll(head, 'script[type="application/ld+json"][data-page-metadata]');
  assert.equal(scripts.length, 1);
  return JSON.parse(textContent(scripts[0]));
};
const sharingImage = (head, expectedAlt) => {
  const { image } = structuredData(head);
  for (const key of ['og:image', 'twitter:image']) {
    assert.deepEqual(metaValues(head, key), [image], key);
    assert.deepEqual(metaValues(head, `${key}:alt`), [expectedAlt], `${key}:alt`);
  }
  return image;
};

async function assertPostCover(dist, head, expectedOrigin) {
  const image = new URL(sharingImage(head, coverAlt));
  assert.equal(image.origin, expectedOrigin);
  const asset = await readFile(path.join(dist, decodeURIComponent(image.pathname)));
  const { width, height, format } = await imageMetadata(asset, image.href);
  assert.deepEqual([width, height, format], [1600, 900, 'png'], 'the published image must be the PNG cover fixture');
}

async function readSitemapDates({ readDistFile, dist }, siteUrl) {
  const robots = await readDistFile('robots.txt');
  assert.match(robots, /^User-agent: \*$/m);
  assert.match(robots, /^Allow: \/$/m);
  const indexUrl = robots.match(/^Sitemap: (\S+)$/m)?.[1];
  assert.equal(indexUrl, `${siteUrl}/sitemap-index.xml`);

  const published = [];
  for await (const file of glob(['**/index.html', '404.html'], { cwd: dist })) {
    const head = querySelector(parse(await readDistFile(file)), 'head');
    const links = querySelectorAll(head, 'link[rel="sitemap"]');
    assert.deepEqual(links.map((link) => link.attributes.href), [indexUrl], file);
    if (file !== '404.html') published.push(querySelector(head, 'link[rel="canonical"]').attributes.href);
  }

  const xml = new XMLParser({ isArray: (name) => name === 'sitemap' || name === 'url' });
  const readSitemap = async (url) => {
    const { origin, pathname } = new URL(url);
    assert.equal(origin, siteUrl);
    return xml.parse(await readDistFile(pathname.slice(1)));
  };
  const { sitemapindex } = await readSitemap(indexUrl);
  const entries = [];
  for (const { loc } of sitemapindex.sitemap) {
    const { urlset } = await readSitemap(loc);
    entries.push(...urlset.url);
  }

  assert.deepEqual(entries.map(({ loc }) => loc).sort(), published.sort());
  const dated = entries.filter((entry) => 'lastmod' in entry);
  return Object.fromEntries(dated.map(({ loc, lastmod }) => [loc, lastmod]));
}

test('publishes localized page and feed metadata', async (t) => {
  const testSite = await createTestSite(t);
  const { posts, configureSite, readDistFile, rebuild } = testSite;
  await seedDraft(testSite);
  const welcome = path.join(posts, 'welcome.md');
  await cp(path.join(fixtures, 'welcome.md'), welcome);

  await t.test('declares English in the default page and feed metadata', async () => {
    rebuild();
    const document = parse(await readDistFile('index.html'));
    const head = querySelector(document, 'head');
    assert.equal(querySelector(document, 'html').attributes.lang, 'en');
    assert.equal(querySelector(head, 'meta[property="og:locale"]').attributes.content, 'en_US');
    assert.equal(structuredData(head).inLanguage, 'en');
    assert.equal((await readFeed(readDistFile)).channel.language, 'en');
  });

  await rm(welcome);

  for (const [lang, locales] of [['ko-KR', ['ko_KR']], ['x-blog', []], ['und', []]]) {
    await configureSite({ lang, socialLinks: [] });
    rebuild();
    const document = parse(await readDistFile('index.html'));
    const head = querySelector(document, 'head');
    assert.equal(querySelector(document, 'html')?.attributes.lang, lang);
    assert.deepEqual(metaValues(head, 'og:locale'), locales, lang);
    assert.equal(structuredData(head).inLanguage, lang);
  }
});

test('generates content-addressed social cards', async (t) => {
  const testSite = await createTestSite(t);
  const { root, posts, dist, readDistFile, rebuild } = testSite;
  await seedDraft(testSite);
  const welcome = path.join(posts, 'welcome.md');

  await t.test('updates the share URL when the rendered PNG changes', async () => {
    const host = 'https://cards.example.test';
    const title = 'Markdown with \uD55C\uAE00';
    const buildCard = async (description, paragraph) => {
      const fields = description ? `description: ${JSON.stringify(description)}\n` : '';
      await writeFile(welcome, `---\ntitle: ${title}\ndate: "2026-01-01"\n${fields}---\n` +
        `# Heading\n\n> Quotation\n\n- List item\n\n![Diagram](/social-card.png)\n\n~~~txt\ncode block\n~~~\n\n${paragraph}\n`);
      rebuild('--site', host);
      const head = querySelector(parse(await readDistFile('posts/welcome/index.html')), 'head');
      const url = new URL(sharingImage(head, `${title} | ${site.name}`));
      assert.equal(url.origin, host);
      const file = url.pathname.slice(1);
      assert.deepEqual(await Array.fromAsync(glob('share-cards/*.png', { cwd: dist })), [file]);
      const png = await readFile(path.join(dist, file));
      const { width, height, format } = await imageMetadata(png, url.href);
      assert.deepEqual([width, height, format], [1200, 630, 'png']);
      return { url: url.href, pixels: await sharp(png).raw().toBuffer() };
    };
    const extracted = await buildCard(undefined, 'First &amp;<BR />**second**, [typed](/about/)<br>`<T>`.');
    const explicit = await buildCard('First & second, typed <T>.', 'A different paragraph.');
    assert.equal(extracted.url, explicit.url);
    assert.ok(extracted.pixels.equals(explicit.pixels), 'the first prose paragraph supplies the same plain text as description');
    const edited = await buildCard(undefined, 'A different paragraph.');
    assert.notEqual(edited.url, explicit.url);
    assert.ok(!edited.pixels.equals(explicit.pixels), 'changing the visible summary changes the image itself');

    const renderer = path.join(root, 'src/lib/render-post-card.ts');
    const original = await readFile(renderer, 'utf8');
    const duplicate = path.join(posts, 'same-card.md');
    try {
      await cp(welcome, duplicate);
      await writeFile(renderer, `import sharp from 'sharp';
export function renderPostCard() {
  return sharp({ create: { width: 1200, height: 630, channels: 3, background: 'navy' } }).png().toBuffer();
}
`);
      const restyled = await buildCard(undefined, 'A different paragraph.');
      assert.ok(!restyled.pixels.equals(edited.pixels));
      assert.notEqual(restyled.url, edited.url, 'a design-only edit must invalidate cached previews');
      const head = querySelector(parse(await readDistFile('posts/same-card/index.html')), 'head');
      assert.equal(sharingImage(head, `${title} | ${site.name}`), restyled.url);
    } finally {
      await writeFile(renderer, original);
      await rm(duplicate, { force: true });
    }
  });
});

test('publishes metadata for a single post with a site URL override', async (t) => {
  const testSite = await createTestSite(t);
  const { root, dist, readDistFile, rebuild } = testSite;
  await seedDraft(testSite);
  await seedRevisedSite(testSite);

  const previewSite = 'https://preview.example.test';
  const layout = path.join(root, 'src/layouts/Layout.astro');
  const originalLayout = await readFile(layout, 'utf8');
  const organization = '<script type="application/ld+json" is:inline>{"@type":"Organization"}</script>';
  await writeFile(layout, originalLayout.replace('<head>', `<head>${organization}`));
  rebuild('--site', previewSite);
  await writeFile(layout, originalLayout);
  const single = await readDistFile('index.html');
  assert.equal(feedHref(parse(single)), `${previewSite}/rss.xml`);
  assert.equal((await readFeed(readDistFile)).channel.item.link, `${previewSite}/posts/revised/`);
  assert.match(single, /href="\/posts\/revised\/"/);
  assert.doesNotMatch(single, /aria-label="Post pagination"|No posts yet/);
  assert.doesNotMatch(await readDistFile('posts/revised/index.html'), /Table of contents|Related posts|Private post/);

  await t.test('uses the --site host for sharing images without adding thumbnails', async () => {
    const post = parse(await readDistFile('posts/revised/index.html'));
    const home = parse(single);
    await assertPostCover(dist, querySelector(post, 'head'), previewSite);
    assert.deepEqual(await Array.fromAsync(glob('share-cards/*.png', { cwd: dist })), [], 'a custom cover and a draft need no generated PNG');
    assert.equal(sharingImage(querySelector(home, 'head'), 'Test cover'), `${previewSite}/social-card.png?edition=2`);
    assert.equal(querySelector(post, 'main img'), undefined);
    assert.equal(querySelector(home, 'main img'), undefined);
  });

  await t.test('advertises the sitemap and post update date under --site despite another JSON-LD block', async () => {
    const article = parse(await readDistFile('posts/revised/index.html'));
    const firstSchema = querySelector(article, 'head > script[type="application/ld+json"]');
    assert.equal(JSON.parse(textContent(firstSchema))['@type'], 'Organization');
    assert.deepEqual(await readSitemapDates(testSite, previewSite), {
      [`${previewSite}/posts/revised/`]: '2026-02-20T00:00:00.000Z',
    });
  });
});

test('publishes metadata for the full site', async (t) => {
  const testSite = await preparePublishedSite(t);
  const { root, dist, readDistFile, rebuild } = testSite;
  rebuild();

  await t.test('keeps only explicit public post update dates across identical sitemap builds', async () => {
    const dates = await readSitemapDates(testSite, blogUrl);
    assert.deepEqual(dates, {
      [`${blogUrl}/posts/notes/recent/`]: '2026-02-10T00:00:00.000Z',
      [`${blogUrl}/posts/revised/`]: '2026-02-20T00:00:00.000Z',
    });
    rebuild();
    assert.deepEqual(await readSitemapDates(testSite, blogUrl), dates);
  });

  const origin = await startPreview(t, root);

  await t.test('publishes page-specific metadata, social cards, and JSON-LD in the static head', async () => {
    const image = 'https://blog.example.test/social-card.png?edition=2';
    for (const [pathname, title, description, type] of [
      ['/', 'Research notes', 'Home-only description', 'WebSite'],
      ['/2/', 'Posts · Page 2', 'Default site description', 'WebPage'],
      ['/about/', 'Author notes', 'Research activities', 'WebPage'],
      ['/search/', 'Search posts', 'Default site description', 'WebPage'],
      ['/archive/', 'Archive', 'Default site description', 'WebPage'],
      ['/tags/Markdown/2/', 'Tag: Markdown · Page 2', 'Default site description', 'WebPage'],
      ['/categories/Development notes/2/', 'Category: Development notes · Page 2', 'Default site description', 'WebPage'],
      ['/posts/notes/recent/', 'Latest post', 'Latest post summary', 'BlogPosting'],
    ]) {
      const head = querySelector(parse(await readDistFile(`${pathname.slice(1)}index.html`)), 'head');
      const url = new URL(pathname, blogUrl).href;
      const pageTitle = `${title} | Test Blog`;
      assert.deepEqual(querySelectorAll(head, 'title').map(textContent), [pageTitle], pathname);
      assert.equal(querySelector(head, 'meta[name="description"]')?.attributes.content, description, pathname);
      assert.deepEqual(querySelectorAll(head, 'link[rel="canonical"]').map((tag) => tag.attributes.href), [url], pathname);
      for (const [key, value] of Object.entries({
        'og:type': type === 'BlogPosting' ? 'article' : 'website',
        'og:url': url, 'og:title': pageTitle, 'og:description': description,
        'og:site_name': 'Test Blog', 'og:locale': 'en_GB',
        'twitter:card': 'summary_large_image', 'twitter:title': pageTitle, 'twitter:description': description,
      })) {
        assert.deepEqual(metaValues(head, key), [value], `${pathname} ${key}`);
      }
      const data = structuredData(head);
      assert.equal(data['@context'], 'https://schema.org');
      assert.equal(data['@type'], type);
      assert.equal(data.url, url);
      assert.equal(data.description, description);
      assert.equal(data.inLanguage, 'en-GB');
      if (type === 'BlogPosting') {
        const card = new URL(sharingImage(head, pageTitle));
        assert.equal(card.origin, blogUrl);
        assert.notEqual(card.href, image);
        const response = await fetch(new URL(card.pathname, origin));
        assert.equal(response.status, 200);
        assert.match(response.headers.get('content-type') ?? '', /^image\/png\b/);
        const { width, height } = await imageMetadata(new Uint8Array(await response.arrayBuffer()), card.href);
        assert.deepEqual([width, height], [1200, 630]);
        assert.equal(data.headline, title);
        assert.equal(data.author['@type'], 'Person');
        assert.equal(data.author.name, 'Haneul Kim');
        assert.equal(data.datePublished, '2026-02-01');
        assert.equal(data.dateModified, '2026-02-10');
        assert.deepEqual(data.keywords, ['Markdown', 'Astro', 'astro']);
        assert.deepEqual(data.articleSection, ['Development notes', 'Dev']);
        assert.deepEqual(metaValues(head, 'article:published_time'), ['2026-02-01']);
        assert.deepEqual(metaValues(head, 'article:modified_time'), ['2026-02-10']);
        assert.deepEqual(metaValues(head, 'article:tag'), ['Markdown', 'Astro', 'astro']);
      } else {
        assert.equal(sharingImage(head, 'Test cover'), image, pathname);
        assert.equal(data.name, type === 'WebSite' ? 'Test Blog' : title);
        assert.equal(querySelectorAll(head, 'meta[property^="article:"]').length, 0);
      }
    }
    const old = querySelector(parse(await readDistFile('posts/old/index.html')), 'head');
    const oldData = structuredData(old);
    assert.equal(oldData.author.name, 'Test Author');
    assert.equal(oldData.description, 'Default site description');
    assert.equal(oldData.dateModified, undefined);
    assert.equal(querySelector(old, 'meta[property="article:modified_time"]'), undefined);

    const revised = querySelector(parse(await readDistFile('posts/revised/index.html')), 'head');
    assert.equal(structuredData(revised).description, literalDescription);

    const { pathname, search } = new URL(image);
    const response = await fetch(new URL(pathname + search, origin));
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^image\/png\b/);
  });

  await t.test('publishes the cover when Markdown optimizes a separate copy of the same image', async () => {
    await assertPostCover(dist, querySelector(parse(await readDistFile('posts/revised/index.html')), 'head'), blogUrl);
  });
});
