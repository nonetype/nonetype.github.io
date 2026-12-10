import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFile, cp, glob, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { preview } from 'astro';
import { imageMetadata } from 'astro/assets/utils';
import astro from 'astro/package.json' with { type: 'json' };
import { XMLParser } from 'fast-xml-parser';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { parse } from 'ultrahtml';
import { querySelector, querySelectorAll } from 'ultrahtml/selector';
import { constellations } from '../src/lib/constellations.ts';
import { site } from '../src/site.ts';
import { testAccessibility } from './accessibility.mjs';
import { testConstellations } from './constellations.mjs';

const textContent = (node) => node.children?.map(textContent).join('') ?? node.value;
const linkPair = (link) => [link.attributes.href, link.attributes['aria-label'] ?? textContent(link).trim()];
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
const project = fileURLToPath(new URL('../', import.meta.url));
const cli = fileURLToPath(new URL(astro.bin.astro, import.meta.resolve('astro/package.json')));

test('constellation charts stay in bounds and connect only to earlier stars', () => {
  const names = constellations.map(({ name }) => name);
  for (const required of ['Ursa Major', 'Ursa Minor', 'Orion', 'Cassiopeia', 'Cygnus', 'Leo', 'Scorpius',
    'Taurus', 'Crux', 'Gemini', 'Lyra', 'Pegasus']) {
    assert.ok(names.some((name) => name === required || name.startsWith(`${required} (`)), required);
  }
  for (const { name, stars } of constellations) {
    const linked = new Set();
    for (const [index, [x, y, magnitude, connectsTo, colorIndex]] of stars.entries()) {
      assert.ok([x, y].every((p) => p >= 0 && p <= 100) && Number.isFinite(magnitude), name);
      assert.ok(colorIndex === undefined || Number.isFinite(colorIndex), name);
      for (const earlier of connectsTo) {
        assert.ok(Number.isInteger(earlier) && earlier >= 0 && earlier < index, name);
        linked.add(earlier).add(index);
      }
    }
    assert.ok(stars.length > 1 && linked.size === stars.length, name);
  }
});

test('Markdown files become published posts and paginated HTML', async (t) => {
  const scratch = path.join(project, '.astro');
  await mkdir(scratch, { recursive: true });
  const root = await mkdtemp(path.join(scratch, 'blog-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  const src = path.join(project, 'src');
  await cp(src, path.join(root, 'src'), {
    recursive: true,
    filter: (file) => file !== path.join(src, 'content', 'posts'),
  });
  await cp(path.join(project, 'astro.config.mjs'), path.join(root, 'astro.config.mjs'));
  await cp(path.join(project, 'public'), path.join(root, 'public'), { recursive: true });
  const configureSite = (overrides) => writeFile(path.join(root, 'src/site.ts'),
    `export const site = ${JSON.stringify({ ...site, ...overrides })};\n`);

  const posts = path.join(root, 'src/content/posts');
  await mkdir(path.join(posts, 'notes'), { recursive: true });
  const dist = path.join(root, 'dist');
  const html = (name) => readFile(path.join(dist, name), 'utf8');
  const readFeed = async () => {
    const xml = await html('rss.xml');
    return new XMLParser({ ignoreAttributes: false }).parse(xml).rss;
  };
  const feedHref = (document) =>
    querySelector(document, 'head link[rel="alternate"][type="application/rss+xml"]')?.attributes.href;
  const rebuild = (...args) => execFileSync(process.execPath, [cli, 'build', ...args], { cwd: root, stdio: 'pipe' });
  const assertBuildFails = (diagnostic) => assert.throws(rebuild, ({ status, stderr }) => {
    assert.ok(Number.isInteger(status) && status !== 0, `Expected a nonzero exit code, got ${status}`);
    assert.match(stripVTControlCharacters(stderr.toString()), diagnostic);
    return true;
  });

  await writeFile(path.join(posts, 'private.md'),
    '---\ntitle: Private post\ndate: 2026-03-01\nupdated: "2026-03-01"\ntags: [Markdown, Draft-only]\ncategories: [Development notes, Draft category]\ndraft: true\n---\nUnpublished draft. Internal observatory records.\n');
  const welcome = path.join(posts, 'welcome.md');
  await cp(path.join(project, 'tests/fixtures/welcome.md'), welcome);

  await t.test('rejects duplicate static URLs and builds once the collision is removed', async () => {
    const collision = path.join(root, 'src/pages/[collision].astro');
    try {
      await writeFile(collision, `---
export function getStaticPaths() {
  return [{ params: { collision: 'about' } }];
}
---
<p>Duplicate About route</p>
`);
      assertBuildFails(/\[PrerenderRouteConflict\].*\/about\b/);
    } finally {
      await rm(collision, { force: true });
    }
    rebuild();
  });

  await t.test('declares English in the default page and feed metadata', async () => {
    rebuild();
    const document = parse(await html('index.html'));
    const head = querySelector(document, 'head');
    assert.equal(querySelector(document, 'html').attributes.lang, 'en');
    assert.equal(querySelector(head, 'meta[property="og:locale"]').attributes.content, 'en_US');
    assert.equal(structuredData(head).inLanguage, 'en');
    assert.equal((await readFeed()).channel.language, 'en');
  });

  await t.test('only marks home titles when the build opts in', async () => {
    const link = querySelector(parse(await html('index.html')), 'h2 a[href="/posts/welcome/"]');
    assert.equal(link.attributes['data-astro-prefetch'], process.env.POST_LINK_PREFETCH === '1' ? 'hover' : undefined);
  });

  await t.test('publishes English section IDs on the profile and welcome post', async () => {
    for (const [file, ids] of [
      ['posts/welcome/index.html', ['code-example']],
      ['about/index.html', ['research-interests', 'find-me-online']],
    ]) {
      const source = await html(file);
      assert.doesNotMatch(source, /\p{Script=Hangul}/u, file);
      const page = parse(source);
      for (const id of ids) {
        const targets = querySelectorAll(page, `[id="${id}"]`);
        assert.deepEqual(targets.map((node) => node.name), ['h2'], `${file}#${id}`);
      }
    }
  });
  await t.test('updates the share URL when the rendered PNG changes', async () => {
    const host = 'https://cards.example.test';
    const title = 'Markdown with \uD55C\uAE00';
    const buildCard = async (description, paragraph) => {
      const fields = description ? `description: ${JSON.stringify(description)}\n` : '';
      await writeFile(welcome, `---\ntitle: ${title}\ndate: "2026-01-01"\n${fields}---\n` +
        `# Heading\n\n> Quotation\n\n- List item\n\n![Diagram](/social-card.png)\n\n~~~txt\ncode block\n~~~\n\n${paragraph}\n`);
      rebuild('--site', host);
      const head = querySelector(parse(await html('posts/welcome/index.html')), 'head');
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
      const head = querySelector(parse(await html('posts/same-card/index.html')), 'head');
      assert.equal(sharingImage(head, `${title} | ${site.name}`), restyled.url);
    } finally {
      await writeFile(renderer, original);
      await rm(duplicate, { force: true });
    }
  });
  await rm(welcome);

  for (const [lang, locales] of [['ko-KR', ['ko_KR']], ['x-blog', []], ['und', []]]) {
    await configureSite({ lang, socialLinks: [] });
    rebuild();
    const document = parse(await html('index.html'));
    const head = querySelector(document, 'head');
    assert.equal(querySelector(document, 'html')?.attributes.lang, lang);
    assert.deepEqual(metaValues(head, 'og:locale'), locales, lang);
    assert.equal(structuredData(head).inLanguage, lang);
  }
  assert.equal((await readFeed()).channel.item, undefined);
  const empty = await html('index.html');
  assert.match(empty, /<main\b/);
  assert.match(empty, /No posts yet\./);
  assert.equal(querySelector(parse(empty), 'main ul'), undefined);
  assert.doesNotMatch(empty, /aria-label="Post pagination"|Private post/);
  await assert.rejects(html('posts/private/index.html'), { code: 'ENOENT' });
  const emptySearch = await html('search/index.html');
  assert.match(emptySearch, /No posts yet/);
  const emptySearchDocument = parse(emptySearch);
  assert.equal(querySelector(emptySearchDocument, 'input[type="search"]'), undefined);
  const modules = (doc) => querySelectorAll(doc, 'script[type="module"]').map((script) =>
    script.attributes.src ?? textContent(script));
  assert.deepEqual(modules(emptySearchDocument), modules(parse(empty)), 'empty search needs only shared page scripts');
  await assert.rejects(html('pagefind/pagefind.js'), { code: 'ENOENT' });
  const emptyArchive = await html('archive/index.html');
  assert.match(emptyArchive, /No posts yet\./);
  assert.doesNotMatch(emptyArchive, /<h[23]\b|href="\/posts\//);
  const emptyTags = await html('tags/index.html');
  assert.match(emptyTags, /No posts have tags yet/);
  assert.doesNotMatch(emptyTags, /Draft-only|Markdown/);
  const emptyCategories = await html('categories/index.html');
  assert.match(emptyCategories, /No posts have categories yet/);
  assert.doesNotMatch(emptyCategories, /Draft category|Development notes/);

  await writeFile(path.join(root, 'src/content/about.md'), `---
title: Author notes
description: Research activities
---
I am the **Test Author**.

## Research interests

- Dendrochronology

~~~math
a + b
~~~

## Social links

[Researcher profile](https://social.example.test/researcher)

<iframe title="Research schedule" src="about:blank" width="800" height="240"></iframe>
`);
  const blogUrl = 'https://blog.example.test';
  await configureSite({
    name: 'Test Blog',
    description: 'Default site description',
    homeMetadata: { title: 'Research notes', description: 'Home-only description' },
    lang: 'en-GB',
    url: blogUrl,
    author: 'Test Author',
    socialImage: { path: '/social-card.png?edition=2', alt: 'Test cover' },
    socialLinks: [
      { label: 'Code', href: 'https://code.example.test/me' },
      { label: 'Profile', href: 'https://social.example.test/@writer' },
    ],
    pageSize: 1,
    postLinkPrefetch: 'hover',
  });
  const literalDescription = 'How to write <T>, "</script>", and &amp; in HTML';
  const coverAlt = 'Dashboard comparing snow depths with blue and white bars';
  const hangulSample = '\uAC00\uB098\uB2E4';
  await cp(path.join(project, 'tests/fixtures/posts/image.png'), path.join(posts, 'ridge-cover.png'));
  await writeFile(path.join(posts, 'revised.md'),
    `---\ntitle: Recently revised post\ndate: 2025-02-01\ncover: ./ridge-cover.png\ncoverAlt: " ${coverAlt} "\ndescription: ${JSON.stringify(literalDescription)}\nupdated: 2026-02-20\ntags: [Markdown, astro, "Development notes", "Development / notes", "..", "C++", Con, "${hangulSample}"]\ncategories: [Development notes, "Documents/records", dev]\n---\n`);
  const previewSite = 'https://preview.example.test';
  const layout = path.join(root, 'src/layouts/Layout.astro');
  const originalLayout = await readFile(layout, 'utf8');
  const organization = '<script type="application/ld+json" is:inline>{"@type":"Organization"}</script>';
  await writeFile(layout, originalLayout.replace('<head>', `<head>${organization}`));
  rebuild('--site', previewSite);
  await writeFile(layout, originalLayout);
  const single = await html('index.html');
  assert.equal(feedHref(parse(single)), `${previewSite}/rss.xml`);
  assert.equal((await readFeed()).channel.item.link, `${previewSite}/posts/revised/`);
  assert.match(single, /href="\/posts\/revised\/"/);
  assert.doesNotMatch(single, /aria-label="Post pagination"|No posts yet/);
  assert.doesNotMatch(await html('posts/revised/index.html'), /Table of contents|Related posts|Private post/);

  const assertPostCover = async (head, expectedOrigin) => {
    const image = new URL(sharingImage(head, coverAlt));
    assert.equal(image.origin, expectedOrigin);
    const asset = await readFile(path.join(dist, decodeURIComponent(image.pathname)));
    const { width, height, format } = await imageMetadata(asset, image.href);
    assert.deepEqual([width, height, format], [1600, 900, 'png'], 'the published image must be the PNG cover fixture');
  };

  await t.test('uses the --site host for sharing images without adding thumbnails', async () => {
    const post = parse(await html('posts/revised/index.html'));
    const home = parse(single);
    await assertPostCover(querySelector(post, 'head'), previewSite);
    assert.deepEqual(await Array.fromAsync(glob('share-cards/*.png', { cwd: dist })), [], 'a custom cover and a draft need no generated PNG');
    assert.equal(sharingImage(querySelector(home, 'head'), 'Test cover'), `${previewSite}/social-card.png?edition=2`);
    assert.equal(querySelector(post, 'main img'), undefined);
    assert.equal(querySelector(home, 'main img'), undefined);
  });

  async function readSitemapDates(siteUrl) {
    const robots = await html('robots.txt');
    assert.match(robots, /^User-agent: \*$/m);
    assert.match(robots, /^Allow: \/$/m);
    const indexUrl = robots.match(/^Sitemap: (\S+)$/m)?.[1];
    assert.equal(indexUrl, `${siteUrl}/sitemap-index.xml`);

    const published = [];
    for await (const file of glob(['**/index.html', '404.html'], { cwd: dist })) {
      const head = querySelector(parse(await html(file)), 'head');
      const links = querySelectorAll(head, 'link[rel="sitemap"]');
      assert.deepEqual(links.map((link) => link.attributes.href), [indexUrl], file);
      if (file !== '404.html') published.push(querySelector(head, 'link[rel="canonical"]').attributes.href);
    }

    const xml = new XMLParser({ isArray: (name) => name === 'sitemap' || name === 'url' });
    const readSitemap = async (url) => {
      const { origin, pathname } = new URL(url);
      assert.equal(origin, siteUrl);
      return xml.parse(await html(pathname.slice(1)));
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

  await t.test('advertises the sitemap and post update date under --site despite another JSON-LD block', async () => {
    const article = parse(await html('posts/revised/index.html'));
    const firstSchema = querySelector(article, 'head > script[type="application/ld+json"]');
    assert.equal(JSON.parse(textContent(firstSchema))['@type'], 'Organization');
    assert.deepEqual(await readSitemapDates(previewSite), {
      [`${previewSite}/posts/revised/`]: '2026-02-20T00:00:00.000Z',
    });
  });

  await writeFile(path.join(root, 'src/pages/frontmatter.json.js'), `
    import { getCollection } from 'astro:content';
    export async function GET() {
      const posts = await getCollection('posts');
      return Response.json(Object.fromEntries(posts.map(({ id, data }) => [id, data])));
    }
  `);
  const hangulTitleTerm = '\uB77C\uB9C8\uBC14';
  const almanacTitle = `Earlier Almanac entry · Exploring ReadableStreamDefaultController.desiredSize · ${hangulTitleTerm}`;
  await writeFile(path.join(posts, 'old.md'),
    `---\ntitle: ${almanacTitle}\ndate: 2026-01-01\n---\n${'Winter\tobservations  '.repeat(95)}Stream backpressure for literal \`<img src=x>\` & text.\n`);
  await cp(path.join(project, 'tests/fixtures/posts'), posts, { recursive: true });
  const publicScreenshot = '/fixed-screenshot.png?version=1';
  const publicScreenshotSource = path.join(posts, 'notes/image.png');
  await cp(publicScreenshotSource, path.join(root, 'public/fixed-screenshot.png'));
  await appendFile(path.join(posts, 'winter-note.md'), Array.from({ length: 28 }, (_, index) =>
    `\n## Day ${index + 1} observations\n\nWe compared snow depths on the north ridge and in the south valley.\n`).join(''));
  await writeFile(path.join(posts, 'notes/Recent.md'),
    `---
title: Latest post
date: "2026-02-01"
draft: false
description: Latest post summary
coverAlt: Description without a cover image
tags: [" Markdown ", Astro, astro]
categories: [" Development notes ", Dev]
updated: 2026-02-10
author: " Haneul Kim "
---
**Post body**

Icicle observation log.

Search sample: ${hangulSample}

${'Snow trail '.repeat(100).trimEnd()}

![Icicle observation diagram](./snow-depth.svg)

![Screenshot of the icicle dashboard](./image.png)

![Archived dashboard screenshot](${publicScreenshot})

<p id="heading:preparation-and-setup">Observatory contact information</p>

<hgroup>

### Preparation and **setup**

</hgroup>

##### Detailed \`settings\`

###### Verification

#### Detailed [settings](/about/)

## main

## Site sidebar label

## 🧭

~~~md
## Heading inside a code block
~~~
`);
  rebuild();

  const home = await html('index.html');
  const second = await html('2/index.html');
  const third = await html('3/index.html');
  const last = await html('4/index.html');
  assert.match(last, /href="\/posts\/revised\/"/, 'an update must not reorder published posts');
  assert.equal(textContent(querySelector(parse(home), 'h2 a[href="/posts/notes/recent/"]')), 'Latest post');
  assert.doesNotMatch(home, /Earlier Almanac entry|Private post/);
  assert.match(second, /href="\/posts\/old\/"/);
  assert.doesNotMatch(second, /Latest post|Private post/);

  await t.test('links to Archive and RSS in the site footer on every page', async () => {
    const expected = [['/archive/', 'Archive'], ['/rss.xml', 'RSS']];
    for await (const file of glob('**/*.html', { cwd: dist })) {
      const footers = querySelectorAll(parse(await html(file)), 'body > footer');
      assert.equal(footers.length, 1, file);
      const nav = querySelector(footers[0], 'nav[aria-label="More from the blog"]');
      assert.ok(nav, file);
      const links = querySelectorAll(nav, 'a');
      assert.deepEqual(links.map(linkPair), expected, file);
      assert.equal(links[0].attributes['aria-current'], file === 'archive/index.html' ? 'page' : undefined, file);
    }
    for (const page of [empty, home, second, third, last]) {
      const footer = querySelector(parse(page), 'body > footer');
      assert.ok(footer);
      assert.deepEqual(querySelectorAll(footer, 'a').map(linkPair), expected);
      assert.equal(querySelector(footer, 'select'), undefined);
    }
  });

  await t.test('keeps only explicit public post update dates across identical sitemap builds', async () => {
    const dates = await readSitemapDates(blogUrl);
    assert.deepEqual(dates, {
      [`${blogUrl}/posts/notes/recent/`]: '2026-02-10T00:00:00.000Z',
      [`${blogUrl}/posts/revised/`]: '2026-02-20T00:00:00.000Z',
    });
    rebuild();
    assert.deepEqual(await readSitemapDates(blogUrl), dates);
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
      const page = parse(await html(file));
      const target = expected.get(file);
      const links = querySelectorAll(page, '[data-astro-prefetch]');
      assert.deepEqual(links.map(({ name, attributes }) =>
        [name, attributes.href, attributes['data-astro-prefetch']]), target ? [['a', target, 'hover']] : [], file);
    }
  });

  await t.test('omits stock Pagefind widgets from the published bundle', async () => {
    const widgets = await Array.fromAsync(glob('pagefind/pagefind-*ui.*', { cwd: dist }));
    assert.deepEqual(widgets, []);
  });

  await t.test('publishes all public posts in a single RSS feed in publication order', async () => {
    const rss = await readFeed();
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
  const article = await html('posts/notes/recent/index.html');
  assert.match(article, /<h1\b[^>]*>Latest post<\/h1>/);
  assert.match(article, /<strong>Post body<\/strong>/);

  const timings = (header) => querySelectorAll(header, '.post-timing > *').map((item) => textContent(item).trim());
  await t.test('shows dates, reading time, and ordered label links in the post header', () => {
    const header = querySelector(parse(article), 'article header');
    assert.ok(header);
    assert.deepEqual(timings(header), ['Published 2026-02-01', 'Updated 2026-02-10', '2 min read']);
    assert.deepEqual(querySelectorAll(header, 'time').map((time) =>
      [time.attributes.datetime, textContent(time).trim()]), [
      ['2026-02-01', '2026-02-01'], ['2026-02-10', '2026-02-10'],
    ]);
    for (const [path, label, names] of [
      ['categories', 'Categories', ['Development notes', 'Dev']],
      ['tags', 'Tags', ['Markdown', 'Astro', 'astro']],
    ]) {
      assert.equal(textContent(querySelector(header, `a[href="/${path}/"]`)), label);
      assert.deepEqual(querySelectorAll(header, `dd a[href^="/${path}/"]`).map((link) =>
        textContent(link).trim()), names);
    }
  });

  await t.test('shows only populated optional fields and keeps reading time off lists', async () => {
    for (const slug of ['old', 'revised']) {
      const page = parse(await html(`posts/${slug}/index.html`));
      const header = querySelector(page, 'article header');
      assert.ok(header, slug);
      assert.ok(timings(header).includes('1 min read'), slug);
      if (slug === 'old') assert.doesNotMatch(textContent(header), /Updated|Categories|Tags/);
    }
    for (const page of [home, await html('archive/index.html')]) {
      const list = querySelector(parse(page), 'main');
      assert.ok(list);
      assert.doesNotMatch(textContent(list), /Published|Updated|Estimated reading time|\b\d+ min\b/);
    }
  });

  await t.test('nests the contents and links each entry and permalink to the same heading', () => {
    const page = parse(article);
    const contents = querySelector(page, 'nav[aria-label="Table of contents"]');
    assert.ok(contents, 'a post with headings must show a table of contents');
    const links = querySelectorAll(contents, 'a');
    const outline = links.map((link) => {
      let level = 0;
      for (let node = link.parent; node !== contents; node = node.parent) {
        if (node.name === 'li') level++;
      }
      return [level, textContent(link).trim()];
    });
    assert.deepEqual(outline, [
      [1, 'Preparation and setup'], [2, 'Detailed settings'], [3, 'Verification'], [2, 'Detailed settings'],
      [1, 'main'], [1, 'Site sidebar label'], [1, '🧭'],
    ]);

    const targets = querySelectorAll(page, '[id]');
    const body = querySelector(page, '.prose');
    assert.ok(querySelector(body, 'hgroup > h3'), 'an hgroup must keep its heading as a direct child');
    assert.equal(targets.filter(({ attributes }) => attributes.id === 'heading:preparation-and-setup').length, 1,
      'the author’s fragment must not be duplicated');
    const headings = querySelectorAll(body, '[id]').filter((node) => /^h[1-6]$/.test(node.name));
    const permalinks = querySelectorAll(body, 'a[aria-label]');
    assert.equal(headings.length, links.length);
    assert.deepEqual(headings.slice(0, 4).map(({ attributes }) => attributes.id),
      ['preparation-and-setup', 'detailed-settings', 'verification', 'detailed-settings-1']);
    for (const [i, { attributes: { href } }] of links.entries()) {
      const id = headings[i].attributes.id;
      assert.ok(id);
      assert.equal(decodeURIComponent(href), `#${id}`);
      assert.equal(targets.filter((node) => node.attributes.id === id).length, 1, id);
      assert.ok(permalinks.some(({ attributes }) => decodeURIComponent(attributes.href) === `#${id}` &&
        attributes['aria-label'] === `Permalink to ${outline[i][1]}`), id);
    }
    assert.match(article, /<a href="\/about\/"[^>]*>settings<\/a>/);
  });

  await t.test('opens the standalone Markdown profile from the main menu', async () => {
    for (const page of [home, article]) {
      assert.match(page, /href="\/about\/"[^>]*>About<\/a>/);
    }
    const about = await html('about/index.html');
    assert.match(about, /<title>Author notes \| Test Blog<\/title>/);
    assert.match(about, /<meta name="description" content="Research activities">/);
    assert.match(about, /<h1\b[^>]*>Author notes<\/h1>/);
    assert.match(about, /<strong>Test Author<\/strong>/);
    assert.match(about, /<li>Dendrochronology<\/li>/);
    assert.deepEqual(querySelectorAll(parse(about), 'figcaption').map(textContent), ['plaintext']);
    assert.doesNotMatch(about, /Table of contents|href="#research-interests"/);
    assert.match(about, /href="https:\/\/social\.example\.test\/researcher"[^>]*>Researcher profile<\/a>/);
  });

  const server = await preview({ root, server: { host: '127.0.0.1', port: 0 }, logLevel: 'silent' });
  t.after(() => server.stop());
  const origin = server.urls.local[0];
  const observationCode = "const observation = { station: 'north_ridge', date: '2025-02-28', depthCm: 14 };";

  await t.test('resolves internal links and their fragments in generated HTML pages', async () => {
    const links = new Map();
    for await (const file of glob('**/*.html', { cwd: dist })) {
      const source = new URL(file.split(path.sep).join('/').replace(/(^|\/)index\.html$/, '$1'), blogUrl);
      for (const { attributes: { href } } of querySelectorAll(parse(await html(file)), 'a[href]')) {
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
      const head = querySelector(parse(await html(`${pathname.slice(1)}index.html`)), 'head');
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
    const old = querySelector(parse(await html('posts/old/index.html')), 'head');
    const oldData = structuredData(old);
    assert.equal(oldData.author.name, 'Test Author');
    assert.equal(oldData.description, 'Default site description');
    assert.equal(oldData.dateModified, undefined);
    assert.equal(querySelector(old, 'meta[property="article:modified_time"]'), undefined);

    const revised = querySelector(parse(await html('posts/revised/index.html')), 'head');
    assert.equal(structuredData(revised).description, literalDescription);

    const { pathname, search } = new URL(image);
    const response = await fetch(new URL(pathname + search, origin));
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^image\/png\b/);
  });

  await t.test('publishes the cover when Markdown optimizes a separate copy of the same image', async () => {
    await assertPostCover(querySelector(parse(await html('posts/revised/index.html')), 'head'), blogUrl);
  });

  await t.test('renders GFM and Markdown elements in a published post', async () => {
    const response = await fetch(new URL('posts/winter-note/', origin));
    assert.equal(response.status, 200);
    const post = await response.text();
    const table = post.match(/<table\b[^>]*>([\s\S]*?)<\/table>/)?.[1] ?? '';
    assert.match(table, /<th\b[^>]*>Observatory<\/th>/);
    assert.match(table, /<td\b[^>]*>14 cm<\/td>/);
    assert.match(post, /<ol\b[^>]*>\s*<li\b[^>]*>Measure the snow depth\s*<ul\b[^>]*>\s*<li\b[^>]*>Hold the ruler upright\.<\/li>/);
    const body = parse(post);
    assert.ok(!querySelector(body, 'label label'), 'author-supplied field labels must not be nested');
    const boxes = querySelectorAll(body, '.task-list-item input[type="checkbox"]');
    assert.deepEqual(boxes.map(({ attributes }) => ['checked' in attributes, 'disabled' in attributes]),
      [[true, true], [false, true], [false, true], [false, true]]);
    assert.match(post, /<blockquote>\s*<p>We took measurements out of the wind\.<\/p>/);
    assert.match(post, /<a\b[^>]*href="\/about\/"[^>]*>observer profile<\/a>/);
    assert.match(post, /<del>millimeters<\/del>/);
    assert.match(post, /<code>depthCm<\/code>/);
    const labels = querySelectorAll(body, 'figcaption').map(textContent);
    assert.deepEqual(labels, ['js', 'plaintext', 'plaintext']);
    assert.equal(textContent(querySelector(body, 'pre code')), observationCode);
  });

  await t.test('serves each Markdown post its own sibling image when filenames match', async () => {
    for (const [slug, alt, width] of [
      ['winter-note', 'Snow depth on the north ridge and in the south valley', '840'],
      ['notes/recent', 'Icicle observation diagram', '120'],
    ]) {
      const page = await fetch(new URL(`posts/${slug}/`, origin));
      assert.equal(page.status, 200, slug);
      const image = querySelector(parse(await page.text()), `.prose img[alt="${alt}"]`);
      assert.ok(image?.attributes.src, `${slug} must have an image with alt text "${alt}" and a source`);
      const asset = await fetch(new URL(image.attributes.src, page.url));
      assert.equal(asset.status, 200, slug);
      assert.match(asset.headers.get('content-type') ?? '', /^image\/svg\+xml\b/, slug);
      const svg = querySelector(parse(await asset.text()), 'svg');
      assert.equal(svg?.attributes.width, width, slug);
    }
  });

  const screenshots = [
    { slug: 'winter-note', alt: 'Screenshot of the snow-depth dashboard', width: 1600, height: 900 },
    { slug: 'notes/recent', alt: 'Screenshot of the icicle dashboard', width: 1536, height: 1024 },
  ];
  const widthCandidates = (srcset, pageUrl) => (srcset ? srcset.split(',') : []).map((candidate) => {
    const descriptor = /^(\S+)\s+([1-9]\d*)w$/.exec(candidate.trim());
    assert.ok(descriptor, `${pageUrl} must have width descriptors in srcset: ${srcset}`);
    return { url: new URL(descriptor[1], pageUrl).href, width: Number(descriptor[2]) };
  });

  await t.test('publishes responsive candidates and intrinsic dimensions for local Markdown screenshots', async () => {
    const urls = new Set();
    for (const { slug, alt, width, height } of screenshots) {
      const pageUrl = new URL(`posts/${slug}/`, origin);
      const post = parse(await html(`posts/${slug}/index.html`));
      const attributes = querySelector(post, `.prose img[alt="${alt}"]`)?.attributes;
      assert.ok(attributes?.src, `${slug} must have an image with alt text "${alt}" and a source`);
      assert.equal(attributes.width, String(width), slug);
      assert.equal(attributes.height, String(height), slug);
      assert.match(attributes.sizes ?? '', /\S/, `${slug} must have sizes`);
      const candidates = widthCandidates(attributes.srcset, pageUrl);
      const widths = new Set(candidates.map((candidate) => candidate.width));
      assert.ok(widths.size > 1 && widths.size === candidates.length, `${slug} must have distinct widths`);
      assert.ok(Math.max(...widths) <= width, `${slug} must not upscale its source`);
      for (const { url, width: candidateWidth } of candidates) {
        assert.equal(new URL(url).origin, pageUrl.origin, url);
        assert.ok(!urls.has(url), `${slug} repeats the candidate ${url}`);
        urls.add(url);
        const response = await fetch(url, { redirect: 'manual' });
        assert.equal(response.status, 200, url);
        assert.match(response.headers.get('content-type') ?? '', /^image\//, url);
        const asset = await imageMetadata(new Uint8Array(await response.arrayBuffer()), url);
        assert.equal(asset.width, candidateWidth, url);
        assert.ok(Math.abs(asset.height - candidateWidth * height / width) < 1,
          `${url} must preserve the aspect ratio of ${slug}`);
      }
    }
  });

  await t.test('keeps the fixed public URL of a Markdown screenshot', async () => {
    const image = querySelector(parse(article), '.prose img[alt="Archived dashboard screenshot"]');
    assert.equal(image?.attributes.src, publicScreenshot);
    assert.equal(image.attributes.srcset, undefined);
    assert.equal(image.attributes.sizes, undefined);
    const response = await fetch(new URL(publicScreenshot, origin), { redirect: 'manual' });
    assert.equal(response.status, 200);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), await readFile(publicScreenshotSource));
  });

  await t.test('renders blog pages in Chromium', {
    skip: !process.env.CHROME_BIN && 'set CHROME_BIN to run the browser checks',
  }, async (t) => {
    const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
    t.after(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 360, height: 720 },
      permissions: ['clipboard-read', 'clipboard-write'],
    });

    await t.test('loads the home theme without chained stylesheet requests', async (t) => {
      const view = await browser.newPage({ javaScriptEnabled: false });
      t.after(() => view.close());
      const sheets = [];
      view.on('request', (request) => {
        if (request.resourceType() === 'stylesheet') sheets.push(request.url());
      });
      await view.goto(origin);
      const linked = await view.locator('link[rel~="stylesheet"]').evaluateAll((links) => links.map((link) => link.href));
      assert.deepEqual(sheets.filter((url) => !linked.includes(url)), []);
    });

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

    await t.test('preserves literal summary text in RSS readers that render HTML', async () => {
      const summary = (await readFeed()).channel.item.at(-1).description;
      const visibleText = await page.evaluate((html) =>
        new DOMParser().parseFromString(html, 'text/html').body.textContent, summary);
      assert.equal(visibleText, literalDescription);
    });

    await t.test('selects and transfers a smaller screenshot on mobile without changing its shape', async (t) => {
      const screenshot = screenshots[0];
      const deviceScaleFactor = 1;
      const measurements = [];
      for (const { width, isMobile } of [{ width: 360, isMobile: true }, { width: 1280, isMobile: false }]) {
        const name = isMobile ? 'mobile' : 'desktop';
        const viewport = { width, height: 800 };
        const context = await browser.newContext({ viewport, deviceScaleFactor, isMobile, hasTouch: isMobile });
        try {
          const view = await context.newPage();
          const response = await view.goto(new URL(`posts/${screenshot.slug}/`, origin).href);
          assert.equal(response?.status(), 200);
          const target = view.locator('article .prose').getByRole('img', { name: screenshot.alt, exact: true });
          await target.scrollIntoViewIfNeeded();
          const { srcset, currentSrc, dpr, transferSize, encodedBodySize, image, prose, pageWidth } =
            await target.evaluate(async (img) => {
              await img.decode();
              const resource = performance.getEntriesByName(img.currentSrc, 'resource')
                .find((entry) => entry.initiatorType === 'img');
              return {
                srcset: img.srcset,
                currentSrc: img.currentSrc,
                dpr: window.devicePixelRatio,
                transferSize: resource?.transferSize ?? 0,
                encodedBodySize: resource?.encodedBodySize ?? 0,
                image: img.getBoundingClientRect().toJSON(),
                prose: img.closest('.prose').getBoundingClientRect().toJSON(),
                pageWidth: document.documentElement.scrollWidth,
              };
            });
          const candidateWidth = widthCandidates(srcset, view.url()).find(({ url }) => url === currentSrc)?.width;
          const { pathname, search } = new URL(currentSrc);
          t.diagnostic(`${name} ${width}×${viewport.height} DPR ${dpr}: ${pathname}${search} ` +
            `(${candidateWidth}w), ${transferSize} B transferred, ${encodedBodySize} B encoded; ` +
            `rendered ${image.width}×${image.height}px (ratio ${(image.width / image.height).toFixed(4)}), ` +
            `image x=${image.left}..${image.right}, prose x=${prose.left}..${prose.right}`);
          assert.equal(dpr, deviceScaleFactor, name);
          assert.ok(candidateWidth, `${name} must select a width candidate from srcset`);
          if (isMobile) {
            assert.ok(candidateWidth >= image.width * dpr && candidateWidth <= viewport.width * dpr,
              'the phone candidate must cover the rendered screenshot without exceeding the screen width');
          }
          assert.ok(transferSize > 0 && encodedBodySize > 0, `${name} must download the selected image`);
          assert.ok(image.width > 0 && image.height > 0, name);
          assert.ok(image.left >= prose.left - 1 && image.right <= prose.right + 1, `${name} image must fit the prose`);
          assert.ok(Math.abs(image.width - prose.width) < 1, `${name} screenshot must fill the prose width`);
          assert.ok(Math.abs(image.height - image.width * screenshot.height / screenshot.width) < 1,
            `${name} screenshot must preserve its aspect ratio`);
          assert.ok(pageWidth <= viewport.width, `${name} page must fit the viewport`);
          measurements.push({ candidateWidth, transferSize, encodedBodySize });
        } finally {
          await context.close();
        }
      }
      const [mobile, desktop] = measurements;
      assert.ok(mobile.candidateWidth < desktop.candidateWidth, 'mobile must select a smaller width candidate');
      assert.ok(mobile.encodedBodySize < desktop.encodedBodySize, 'the mobile image must encode to fewer bytes');
      assert.ok(mobile.transferSize < desktop.transferSize, 'mobile must transfer fewer image bytes');
    });

    await t.test('accessible browsing', (t) => testAccessibility(t, browser, origin, hangulSample));
    await t.test('dark-mode constellations', (t) => testConstellations(t, browser, origin));

    const paperColor = (view) => view.locator('body').evaluate((body) => getComputedStyle(body).backgroundColor);

    await t.test('follows the system palette and remembers the selected theme on another page', async (t) => {
      const context = await browser.newContext({ colorScheme: 'light' });
      t.after(() => context.close());
      const home = await context.newPage();
      const picker = (view) => view.getByRole('combobox', { name: 'Theme', exact: true });
      await home.goto(origin);
      assert.equal(await picker(home).inputValue(), 'system');
      const about = await context.newPage();
      await about.goto(new URL('about/', origin).href);
      assert.equal(await picker(about).inputValue(), 'system');
      const light = await paperColor(home);
      await home.emulateMedia({ colorScheme: 'dark' });
      const dark = await paperColor(home);
      assert.notEqual(dark, light);

      const waitForHomePalette = (color) => home.waitForFunction((expected) =>
        getComputedStyle(document.body).backgroundColor === expected, color);
      await picker(home).selectOption({ label: 'Light' });
      assert.equal(await paperColor(home), light);
      assert.equal(await home.evaluate(() => localStorage.getItem('nonetype-theme')), 'light');
      await picker(about).getByRole('option', { name: 'Light', selected: true }).waitFor({ state: 'attached' });
      await about.getByRole('banner').getByRole('link', { name: 'Search' }).press('Tab');
      assert.ok(await picker(about).evaluate((el) => el.matches(':focus-visible')));
      await about.keyboard.press('Space');
      await about.keyboard.press('End');
      await about.keyboard.press('Enter');
      assert.equal(await picker(about).inputValue(), 'dark');
      await waitForHomePalette(dark);
      await home.emulateMedia({ colorScheme: 'light' });
      assert.equal(await paperColor(home), dark);

      const search = await context.newPage();
      await search.goto(new URL('search/', origin).href);
      assert.equal(await picker(search).inputValue(), 'dark');
      assert.equal(await paperColor(search), dark);
      const fieldColor = () => search.getByRole('searchbox').evaluate((field) => getComputedStyle(field).backgroundColor);
      const darkField = await fieldColor();
      await picker(search).selectOption({ label: 'System' });
      assert.equal(await search.evaluate(() => localStorage.getItem('nonetype-theme')), null);
      assert.equal(await paperColor(search), light);
      assert.notEqual(await fieldColor(), darkField);
      await picker(about).getByRole('option', { name: 'System', selected: true }).waitFor({ state: 'attached' });
      await waitForHomePalette(light);
      await search.reload();
      assert.equal(await picker(search).inputValue(), 'system');
      await search.emulateMedia({ colorScheme: 'dark' });
      assert.equal(await paperColor(search), dark);
    });

    await t.test('uses the selected site palette for Markdown code backgrounds and syntax tokens', async (t) => {
      const view = await browser.newPage();
      t.after(() => view.close());
      await view.goto(new URL('posts/winter-note/', origin).href);
      const picker = view.getByRole('combobox', { name: 'Theme' });
      const pre = view.locator('pre').first();
      const tokenColor = (text) => pre.getByText(text, { exact: true }).evaluate((el) => getComputedStyle(el).color);
      const light = { background: 'rgb(255, 255, 255)', keyword: 'rgb(215, 58, 73)', string: 'rgb(3, 47, 98)' };
      const dark = { background: 'rgb(36, 41, 46)', keyword: 'rgb(249, 117, 131)', string: 'rgb(158, 203, 255)' };
      for (const [os, selection, expected] of [
        ['light', 'system', light], ['dark', 'system', dark],
        ['dark', 'light', light], ['light', 'dark', dark],
      ]) {
        await view.emulateMedia({ colorScheme: os });
        if (await picker.inputValue() !== selection) await picker.selectOption(selection);
        assert.deepEqual({
          background: await pre.evaluate((el) => getComputedStyle(el).backgroundColor),
          keyword: await tokenColor('const'),
          string: await tokenColor("'north_ridge'"),
        }, expected, `OS ${os}, site ${selection}`);
      }
    });

    await t.test('follows system changes without JavaScript and switches when storage is blocked', async (t) => {
      const reader = await browser.newPage({ javaScriptEnabled: false, colorScheme: 'dark' });
      t.after(() => reader.close());
      await reader.goto(new URL('about/', origin).href);
      assert.equal(await reader.getByRole('combobox', { name: 'Theme' }).count(), 0);
      const dark = await paperColor(reader);
      await reader.emulateMedia({ colorScheme: 'light' });
      const light = await paperColor(reader);
      assert.notEqual(light, dark);

      const restricted = await browser.newPage({ colorScheme: 'light' });
      t.after(() => restricted.close());
      const errors = [];
      restricted.on('pageerror', (error) => errors.push(error.message));
      await restricted.addInitScript(() => {
        Object.defineProperty(window, 'localStorage', {
          get() { throw new DOMException('Storage is blocked', 'SecurityError'); },
        });
      });
      await restricted.goto(new URL('about/', origin).href);
      const picker = restricted.getByRole('combobox', { name: 'Theme' });
      assert.equal(await picker.inputValue(), 'system');
      await picker.selectOption({ label: 'Dark' });
      assert.equal(await paperColor(restricted), dark);
      assert.deepEqual(errors, []);
    });

    await t.test('paints the post background all the way to the viewport edge', async (t) => {
      const view = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      t.after(() => view.close());
      await view.goto(new URL('posts/winter-note/', origin).href);
      const body = await view.locator('body').boundingBox();
      const swatch = (x) => view.screenshot({ clip: { x, y: 1, width: 1, height: 1 } });
      for (const colorScheme of ['light', 'dark']) {
        await view.emulateMedia({ colorScheme });
        assert.deepEqual(await swatch(0), await swatch(Math.ceil(body.x) + 1), colorScheme);
      }
    });

    await t.test('fits every published page and its header theme picker on phones, tablets, and desktops', async (t) => {
      const files = await Array.fromAsync(glob('**/*.html', { cwd: path.join(root, 'dist') }));
      for (const [width, height, touch] of [[320, 640, true], [768, 1024, true], [1280, 800, false]]) {
        const view = await browser.newPage({ viewport: { width, height }, isMobile: touch, hasTouch: touch });
        t.after(() => view.close());
        for (const file of files) {
          const missing = file === '404.html';
          const url = new URL(missing ? 'missing-page/' : file.replace(/index\.html$/, ''), origin);
          const response = await view.goto(url.href);
          const screen = `${url.pathname} at ${width}px`;
          assert.equal(response.status(), missing ? 404 : 200, screen);
          const picker = view.getByRole('banner').getByRole('combobox', { name: 'Theme', exact: true });
          assert.ok(await picker.isVisible(), `${screen} has no theme picker in the header`);
          const [pageWidth, available] = await view.evaluate(() => {
            const root = document.documentElement;
            return [root.scrollWidth, root.clientWidth];
          });
          assert.ok(pageWidth <= Math.min(width, available), `${screen} needs ${pageWidth}px`);
        }
      }
    });

    await t.test('keeps mobile navigation and theme controls large enough to tap', async (t) => {
      const view = await browser.newPage({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });
      t.after(() => view.close());
      const header = view.getByRole('banner');
      const picker = header.getByRole('combobox', { name: 'Theme', exact: true });
      for (const route of ['', 'about/']) {
        await view.goto(new URL(route, origin).href);
        for (const control of await view.locator('nav a').or(picker).all()) {
          const box = await control.boundingBox();
          assert.ok(box && box.width >= 44 && box.height >= 44, await control.textContent());
        }
        const search = await header.getByRole('link', { name: 'Search' }).boundingBox();
        const theme = await picker.boundingBox();
        assert.ok(search && theme && theme.x >= search.x + search.width &&
          theme.y < search.y + search.height && search.y < theme.y + theme.height,
          'the theme picker should sit to the right of Search on the same row');
      }
      await view.addStyleTag({ content: ':root { font-size: 200%; }' });
      const box = await picker.boundingBox();
      assert.ok(box && box.x >= 0 && box.x + box.width <= view.viewportSize().width,
        'the theme picker should stay on screen with enlarged text');
    });

    await t.test('shows a distinct icon for each mode without resizing the header control', async (t) => {
      const view = await browser.newPage();
      t.after(() => view.close());
      await view.goto(new URL('about/', origin).href);
      const header = view.getByRole('banner');
      const search = await header.getByRole('link', { name: 'Search' }).boundingBox();
      const picker = header.getByRole('combobox', { name: 'Theme', exact: true });
      await view.addStyleTag({ content: ':root { color-scheme: light !important; }' });
      for (const spacing of ['normal', '0.12em']) {
        await view.addStyleTag({ content: `select { letter-spacing: ${spacing}; }` });
        const faces = new Set();
        for (const label of ['System', 'Light', 'Dark']) {
          await picker.selectOption({ label });
          const { width, height } = await picker.boundingBox();
          assert.deepEqual([width, height], [search.width, search.height], `${label} at ${spacing} spacing`);
          faces.add((await picker.screenshot()).toString('base64'));
        }
        assert.equal(faces.size, 3, 'the three icons must differ even in the same color palette');
      }
    });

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

    await t.test('emphasizes post titles on the home index and section titles on topic pages', async () => {
      const headingSize = (level) => page.getByRole('main').getByRole('heading', { level }).first()
        .evaluate((heading) => parseFloat(getComputedStyle(heading).fontSize));
      for (const [route, titleFirst] of [
        ['/', true], ['/2/', true], ['/tags/Markdown/', false], ['/categories/Dev/', false],
      ]) {
        await page.goto(new URL(route, origin).href);
        const sectionSize = await headingSize(1);
        const postSize = await headingSize(2);
        assert.ok(titleFirst ? postSize > sectionSize : sectionSize > postSize, `heading hierarchy on ${route}`);
      }
    });

    await t.test('keeps a long post title readable with its publication date', async (t) => {
      const list = await browser.newPage({ viewport: { width: 320, height: 720 } });
      t.after(() => list.close());
      await list.goto(new URL('2/', origin).href);
      const title = list.getByRole('heading', { level: 2, name: almanacTitle }).getByRole('link');
      const date = list.getByText('2026-01-01', { exact: true });

      const mobileTitle = await title.boundingBox();
      const mobileDate = await date.boundingBox();
      assert.ok(mobileDate.y >= mobileTitle.y + mobileTitle.height, 'the date follows the full title');
      assert.ok(await title.evaluate((link) => {
        const text = document.createRange();
        text.selectNodeContents(link);
        return [...text.getClientRects()].every((rect) => rect.left >= 0 && rect.right <= innerWidth);
      }), 'the whole technical name fits on screen');

      await list.setViewportSize({ width: 1280, height: 720 });
      const wideTitle = await title.boundingBox();
      const wideDate = await date.boundingBox();
      assert.ok(wideDate.x >= wideTitle.x + wideTitle.width &&
        wideDate.y < wideTitle.y + wideTitle.height && wideTitle.y < wideDate.y + wideDate.height,
        'the date sits beside the title');
      await title.press('Enter');
      await list.waitForURL(new URL('posts/old/', origin).href);
    });

    await t.test('marks the section being read without moving focus or changing the fragment', async (t) => {
      const reader = await browser.newPage({ viewport: { width: 1280, height: 640 } });
      t.after(() => reader.close());
      const outline = reader.getByRole('navigation', { name: 'Table of contents' });
      const current = outline.locator('a[aria-current="location"]');
      const expectCurrent = (hrefs) => t.waitFor(async () => {
        assert.deepEqual(await current.evaluateAll((links) => links.map((a) => a.getAttribute('href'))), hrefs);
      }, { timeout: 5000 });

      const deepLink = new URL('posts/winter-note/#day-27-observations', origin).href;
      await reader.goto(deepLink);
      await expectCurrent(['#day-27-observations']);
      assert.ok(await current.evaluate((el) => {
        const style = getComputedStyle(el);
        return style.textDecorationLine === 'underline' && style.textDecorationStyle === 'solid' &&
          Number(style.fontWeight) >= 600;
      }), 'the current link has heavier text and a single underline');
      const focus = await reader.evaluate(() => document.activeElement.id);

      await reader.getByRole('heading', { name: 'Day 8 observations' }).evaluate((el) => el.scrollIntoView());
      await expectCurrent(['#day-8-observations']);
      await reader.getByRole('heading', { name: 'Day 21 observations' }).evaluate((el) => el.scrollIntoView());
      await expectCurrent(['#day-21-observations']);
      assert.ok(await current.evaluate((el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return document.elementFromPoint(x + width / 2, y + height / 2) === el;
      }), 'the current link stays visible inside the long outline');

      await reader.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      await expectCurrent(['#day-28-observations']);
      assert.equal(reader.url(), deepLink);
      assert.equal(await reader.evaluate(() => document.activeElement.id), focus);

      await outline.getByRole('link', { name: 'Day 27 observations' }).press('Enter');
      await expectCurrent(['#day-27-observations']);
      await reader.evaluate(() => scrollTo(0, 0));
      await expectCurrent([]);

      await reader.setViewportSize({ width: 360, height: 640 });
      await reader.goto(new URL('posts/notes/recent/', origin).href);
      await outline.getByRole('link', { name: 'Detailed settings', exact: true }).last().press('Enter');
      await expectCurrent(['#detailed-settings-1']);
      assert.equal(new URL(reader.url()).hash, '#detailed-settings-1');
    });

    await t.test('keeps the outline within reach while reading a long post', async (t) => {
      const height = 640;
      const reader = await browser.newPage({ viewport: { width: 1280, height }, javaScriptEnabled: false });
      t.after(() => reader.close());
      await reader.goto(new URL('posts/winter-note/', origin).href);
      const outline = reader.getByRole('navigation', { name: 'Table of contents' });
      const prose = reader.locator('article .prose');
      const contents = await outline.boundingBox();
      const body = await prose.boundingBox();
      assert.ok(contents.x + contents.width <= body.x, 'the outline sits to the left of the text');

      await prose.getByRole('heading', { name: /^Day 14/ }).evaluate((heading) => heading.scrollIntoView());
      const scrolled = await outline.boundingBox();
      assert.ok(scrolled.y >= 0 && scrolled.y + scrolled.height <= height,
        'the outline stays on screen in the middle of the post');
      await outline.getByRole('link', { name: 'Day 21 observations' }).press('Enter');
      assert.equal(decodeURIComponent(new URL(reader.url()).hash), '#day-21-observations');
      const heading = prose.getByRole('heading', { name: 'Day 21 observations', exact: true });
      assert.ok(await heading.count(), 'the heading name excludes the permalink');
      assert.ok(await heading.evaluate((el) => el.matches(':focus-visible')));
      await reader.keyboard.press('Tab');
      assert.ok(await prose.getByRole('link', { name: 'Permalink to Day 21 observations' }).evaluate((el) => el === document.activeElement));
      const target = await heading.boundingBox();
      assert.ok(target.y >= 0 && target.y + target.height <= height);

      await reader.setViewportSize({ width: 768, height });
      const portrait = await prose.boundingBox();
      await reader.setViewportSize({ width: 1024, height });
      const landscape = await prose.boundingBox();
      assert.ok(landscape.width >= portrait.width, 'a wider tablet must not narrow the text column');

      await reader.setViewportSize({ width: 320, height });
      await reader.goto(new URL('posts/winter-note/', origin).href);
      const narrowOutline = await outline.boundingBox();
      const narrowBody = await prose.boundingBox();
      assert.ok(narrowOutline.y + narrowOutline.height <= narrowBody.y, 'the narrow outline precedes the body');
      assert.ok(narrowOutline.height < height / 2, 'a long outline leaves room to start reading');
      const toggle = outline.getByText('Table of contents', { exact: true });
      await toggle.press('Enter');
      assert.equal(await outline.getByRole('link').count(), 0, 'the reader can fold the outline');
      await toggle.press('Enter');
      await outline.getByRole('link', { name: 'Day 28 observations' }).press('Enter');
      assert.equal(decodeURIComponent(new URL(reader.url()).hash), '#day-28-observations');

      const image = prose.getByRole('img', { name: 'Snow depth on the north ridge and in the south valley' });
      await image.scrollIntoViewIfNeeded();
      const aspectRatio = await image.evaluate(async (img) => {
        await img.decode();
        return img.naturalWidth / img.naturalHeight;
      });
      const diagram = await image.boundingBox();
      assert.ok(diagram.x >= narrowBody.x && diagram.x + diagram.width <= narrowBody.x + narrowBody.width);
      assert.ok(Math.abs(diagram.height - diagram.width / aspectRatio) < 1, 'the diagram keeps its aspect ratio');
      const inline = await prose.getByRole('img', { name: 'Ridge cross section' }).boundingBox();
      assert.ok(inline.width > 0 && inline.width <= narrowBody.width);
      assert.ok(Math.abs(inline.height - inline.width / 3) < 1, 'the inline SVG keeps its viewBox ratio');
      assert.ok(await reader.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    });

    await t.test('wraps table prose without breaking labels or wide columns', async () => {
      await page.goto(new URL('./fixtures/table-layout.html', import.meta.url).href);
      assert.equal(await page.locator('#result').textContent(), 'PASS');
    });

    await t.test('discovers topics through posts instead of the home page', async (t) => {
      const view = await browser.newPage({ viewport: { width: 360, height: 720 }, javaScriptEnabled: false });
      t.after(() => view.close());
      for (const [topic, index, title] of [['Markdown', 'All tags', 'Tags'], ['Dev', 'All categories', 'Categories']]) {
        await view.goto(origin);
        assert.equal(await view.locator('a[href^="/tags/"], a[href^="/categories/"]').count(), 0);
        await view.getByRole('main').getByRole('link', { name: 'Latest post' }).click();
        await view.getByRole('article').getByRole('link', { name: topic, exact: true }).click();
        assert.equal(await view.getByRole('main').getByRole('link', { name: 'Latest post' }).count(), 1);
        await view.getByRole('main').getByRole('link', { name: index }).click();
        assert.equal(await view.getByRole('heading', { level: 1, name: title }).count(), 1);
      }
    });

    await page.goto(new URL('posts/winter-note/', origin).href);
    await t.test('numbers blank lines and scrolls long lines inside the block', async () => {
      const session = await page.context().newCDPSession(page);
      const { documents: [{ layout }], strings } = await session.send('DOMSnapshot.captureSnapshot', {
        computedStyles: [],
      });
      const visibleText = layout.text.map((index) => strings[index]).join('');
      assert.match(visibleText, /1 *North <ridge> & valley\n2 *\n3 +14 cm/);
      assert.ok(await page.locator('pre').first().evaluate((pre) => pre.scrollWidth > pre.clientWidth));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    });

    await t.test('copies only the chosen block with its original spacing', async () => {
      const blocks = page.getByRole('figure').filter({ has: page.getByRole('button', { name: 'Copy', exact: true }) });
      const snippets = [
        observationCode,
        '  North <ridge> & valley\n\n    14 cm\n',
        'End of ridge observations',
      ];
      assert.equal(await blocks.count(), snippets.length);
      for (const [i, snippet] of snippets.entries()) {
        const block = blocks.nth(i);
        await block.getByRole('button').press('Enter');
        assert.equal(await page.evaluate(() => navigator.clipboard.readText()), snippet);
        await block.getByRole('status').filter({ hasText: 'Copied.' }).waitFor();
      }
    });

    await t.test('applies root design token overrides to the published page', async () => {
      await page.addStyleTag({ content: `:root {
        --prose-tint: rgb(31 70 80);
        --font-size-meta: 18px;
        --space-sm: 11px;
        --space-lg: 23px;
        --border-width: 3px;
        --content-width: 300px;
      }` });
      for (const [selector, property, expected] of [
        ['.prose th', 'background-color', 'rgb(31, 70, 80)'],
        ['time', 'font-size', '18px'],
        ['body', 'padding-inline-start', '23px'],
        ['.site-header nav', 'column-gap', '11px'],
        ['.site-header', 'border-bottom-width', '3px'],
        ['.prose td', 'border-bottom-width', '3px'],
        ['body', 'width', '300px'],
      ]) {
        const actual = await page.locator(selector).first().evaluate(
          (element, name) => getComputedStyle(element).getPropertyValue(name), property);
        assert.equal(actual, expected, `${selector} { ${property} }`);
      }
    });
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

  await t.test('archives all published posts by publication year and month on one page', async () => {
    const archive = await html('archive/index.html');
    assert.match(archive, /<h1\b[^>]*>Archive<\/h1>/);
    assert.match(archive, /<time datetime="2025-02-01">2025-02-01<\/time>/);
    assert.match(archive, /href="\/posts\/revised\/"[^>]*>Recently revised post<\/a>/);
    assert.doesNotMatch(archive, /Private post|No posts yet|aria-label="Post pagination"/);
    assert.doesNotMatch(archive, /Latest post summary|Categories: |rel="tag"/);
    const outline = [...archive.matchAll(/<h[23]\b[^>]*>([^<]+)<\/h[23]>|href="(\/posts\/[^"]+\/)"/g)]
      .map(([, heading, href]) => heading ?? href);
    assert.deepEqual(outline, [
      '2026', 'February', '/posts/notes/recent/', 'January', '/posts/old/',
      '2025', 'February', '/posts/winter-note/', '/posts/revised/',
    ]);
  });

  const labelCounts = (html) => new Map(querySelectorAll(parse(html), 'main li').map((row) =>
    [textContent(querySelector(row, 'a')), textContent(querySelector(row, 'span')).trim()]));

  await t.test('links tags to paginated lists of matching published posts', async () => {
    const index = await html('tags/index.html');
    const revised = await html('posts/revised/index.html');
    assert.doesNotMatch(home, /href="\/tags\//);
    assert.doesNotMatch(index, /Draft-only/);
    await assert.rejects(html('tags/Draft-only/index.html'), { code: 'ENOENT' });

    const counts = labelCounts(index);
    assert.equal(counts.get('Markdown'), '2 posts');
    assert.equal(counts.get('C++'), '1 post');
    assert.match(index, /href="\/tags\/C\+\+\/"/);
    assert.ok(index.includes(`href="/tags/${encodeURIComponent(hangulSample)}/"`), 'Hangul labels keep readable URLs');
    const links = [...index.matchAll(/<a href="(\/tags\/[^"]+\/)"[^>]*>([^<]+)<\/a>/g)];
    assert.deepEqual(links.map(([, , tag]) => tag),
      ['..', 'astro', 'Astro', 'C++', 'Con', 'Development / notes', 'Development notes', 'Markdown', hangulSample]);
    const directories = links.map(([, href]) => decodeURIComponent(href).normalize('NFD').toLowerCase());
    assert.equal(new Set(directories).size, links.length, 'tag directories must also differ without case');
    assert.ok(!directories.includes('/tags/con/'), 'CON is a reserved directory name on Windows');
    for (const [, href, tag] of links) {
      const url = new URL(href, 'https://blog.example.test');
      const pathname = decodeURIComponent(url.pathname);
      assert.match(pathname, /^\/tags\/[^/]+\/$/);
      assert.equal(url.search + url.hash, '');
      const page = await html(`${pathname.slice(1)}index.html`);
      assert.equal(textContent(querySelector(parse(page), 'h1')), tag, href);
      assert.ok(querySelector(parse(page), 'main a[href="/tags/"]'));
      const onRecent = ['Astro', 'astro', 'Markdown'].includes(tag);
      assert.deepEqual([...page.matchAll(/href="(\/posts\/[^"]+\/)"/g)].map(([, url]) => url),
        [onRecent ? '/posts/notes/recent/' : '/posts/revised/']);
      assert.ok((onRecent ? article : revised).includes(`href="${href}"`), href);
    }

    const first = await html('tags/Markdown/index.html');
    const second = await html('tags/Markdown/2/index.html');
    assert.match(first, /href="\/tags\/Markdown\/2\/" rel="next"/);
    assert.match(second, /href="\/posts\/revised\/"/);
    assert.match(second, /href="\/tags\/Markdown\/" rel="prev"/);
    assert.doesNotMatch(second, /rel="next"/);
    assert.doesNotMatch(await html('tags/Astro/index.html'), /rel="next"/);
    const [, lowerCaseHref] = links.find(([, , tag]) => tag === 'astro');
    assert.match(await html(`${lowerCaseHref.slice(1)}2/index.html`), /href="\/posts\/revised\/"/);
  });

  await t.test('links categories to matching published posts in publication order', async () => {
    const index = await html('categories/index.html');
    const revised = await html('posts/revised/index.html');
    assert.doesNotMatch(home, /href="\/categories\//);
    const counts = labelCounts(index);
    assert.equal(counts.get('Development notes'), '2 posts');
    assert.equal(counts.get('Dev'), '1 post');
    assert.doesNotMatch(index, /Draft category/);
    await assert.rejects(html('categories/Draft category/index.html'), { code: 'ENOENT' });

    const links = [...index.matchAll(/<a href="(\/categories\/[^"]+\/)"[^>]*>([^<]+)<\/a>/g)];
    assert.deepEqual(links.map(([, , name]) => name), ['dev', 'Dev', 'Development notes', 'Documents/records']);
    const postLinks = (page) => [...page.matchAll(/href="(\/posts\/[^"]+\/)"/g)].map(([, href]) => href);
    for (const [, href, name] of links) {
      const pathname = decodeURIComponent(href);
      assert.match(pathname, /^\/categories\/[^/?#]+\/$/);
      const page = await html(`${pathname.slice(1)}index.html`);
      assert.equal(textContent(querySelector(parse(page), 'h1')), name, href);
      assert.ok(querySelector(parse(page), 'main a[href="/categories/"]'));
      const onRecent = name === 'Development notes' || name === 'Dev';
      assert.deepEqual(postLinks(page), [onRecent ? '/posts/notes/recent/' : '/posts/revised/']);
      assert.ok((onRecent ? article : revised).includes(`href="${href}"`), href);

      if (name === 'Development notes') {
        assert.equal(decodeURIComponent(page.match(/href="([^"]+)" rel="next"/)?.[1] ?? ''), `${pathname}2/`);
        const next = await html(`${pathname.slice(1)}2/index.html`);
        assert.deepEqual(postLinks(next), ['/posts/revised/']);
        assert.equal(decodeURIComponent(next.match(/href="([^"]+)" rel="prev"/)?.[1] ?? ''), pathname);
        assert.doesNotMatch(next, /rel="next"/);
      } else {
        assert.doesNotMatch(page, /rel="next"/);
      }
    }
  });

  await t.test('reads optional frontmatter and keeps legacy posts valid', async () => {
    const entries = JSON.parse(await readFile(path.join(root, 'dist/frontmatter.json'), 'utf8'));
    const recent = entries['notes/recent'];
    assert.deepEqual(recent.tags, ['Markdown', 'Astro', 'astro']);
    assert.deepEqual(recent.categories, ['Development notes', 'Dev']);
    assert.equal(recent.updated, '2026-02-10');
    assert.equal(recent.author, 'Haneul Kim');
    assert.deepEqual(entries.old.tags, []);
    assert.deepEqual(entries.old.categories, []);
    assert.equal(entries.old.updated, undefined);
    assert.equal(entries.old.author, undefined);
    assert.equal(entries.private.updated, '2026-03-01');
  });

  await t.test('applies site settings to the list and post pages', async () => {
    for (const [page, pathname] of [
      [home, '/'],
      [second, '/2/'],
      [article, '/posts/notes/recent/'],
      [await html('about/index.html'), '/about/'],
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
    const oldArticle = await html('posts/old/index.html');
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

  await t.test('shows the closest published posts by shared tags and categories', async () => {
    for (const [id, date, labels] of [
      ['notes/tag-match', '2026-04-01', 'tags: [Astro]'],
      ['category-match', '2026-04-01', 'categories: [Dev]'],
      ['a-older-match', '2026-03-01', 'tags: [Markdown]'],
      ['cross-field', '2026-05-01', 'tags: [Dev, ASTRO]\ncategories: [Markdown]'],
    ]) {
      await writeFile(path.join(posts, `${id}.md`), `---\ntitle: ${id}\ndate: ${date}\n${labels}\n---\n`);
    }
    rebuild();

    const recent = await html('posts/notes/recent/index.html');
    const related = recent.match(/<h2\b[^>]*>Related posts<\/h2>[\s\S]*?<\/ul>/)?.[0];
    assert.ok(related, 'a post with matches must show a related list');
    assert.deepEqual([...related.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map((m) => m.slice(1)), [
      ['/posts/revised/', 'Recently revised post'],
      ['/posts/category-match/', 'category-match'],
      ['/posts/notes/tag-match/', 'notes/tag-match'],
    ]);
    for (const id of ['old', 'cross-field']) {
      assert.doesNotMatch(await html(`posts/${id}/index.html`), /Related posts/, id);
    }
  });

  await t.test('rejects an invalid publication date', async () => {
    await writeFile(path.join(posts, 'invalid.md'), '---\ntitle: Invalid date\ndate: nope\n---\n');
    assertBuildFails(/\bdate\b/);
  });

  const assertInvalidFrontmatter = async (fields, error) => {
    await writeFile(path.join(posts, 'invalid.md'), `---\ntitle: Validation post\ndate: 2026-01-01\n${fields}\n---\n`);
    assertBuildFails(error);
  };

  for (const [field, value] of [
    ['tags', 'Astro'],
    ['tags', '[" Astro ", Astro]'],
    ['categories', '[42]'],
    ['categories', '[" "]'],
    ['updated', '"2026-02-30"'],
    ['updated', '"2025-12-31"'],
    ['author', '"  "'],
    ['author', '[Haneul Kim]'],
  ]) {
    await t.test(`rejects ${field}: ${value}`, () =>
      assertInvalidFrontmatter(`${field}: ${value}`, new RegExp(`\\b${field}\\b`)));
  }

  await cp(path.join(posts, 'snow-depth.svg'), path.join(posts, 'mislabeled.png'));
  for (const [name, fields, error] of [
    ['missing alt', 'cover: ./ridge-cover.png', /\bcoverAlt\b/],
    ['blank alt', 'cover: ./ridge-cover.png\ncoverAlt: "  "', /\bcoverAlt\b/],
    ['absolute path', 'cover: /src/content/posts/ridge-cover.png\ncoverAlt: Dashboard', /\bcover\b/],
    ['an SVG file', 'cover: ./snow-depth.svg\ncoverAlt: Chart', /\bcover\b/i],
    ['SVG data in a PNG file', 'cover: ./mislabeled.png\ncoverAlt: Chart', /cover.*svg/i],
    ['remote URL', 'cover: https://example.test/card.png\ncoverAlt: Cover', /\bcover\b/],
    ['a non-image in a draft', 'draft: true\ncover: ./revised.md\ncoverAlt: Cover', /\bcover\b/],
    ['missing image', 'cover: ./missing-card.png\ncoverAlt: Missing cover', /missing-card\.png/],
  ]) {
    await t.test(`rejects a post cover with ${name}`, () => assertInvalidFrontmatter(fields, error));
  }
});
