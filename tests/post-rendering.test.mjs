import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { imageMetadata } from 'astro/assets/utils';
import { parse } from 'ultrahtml';
import { querySelector, querySelectorAll } from 'ultrahtml/selector';
import { chromiumOptions, launchChromium } from './helpers/chromium.mjs';
import { textContent } from './helpers/html.mjs';
import { preparePublishedSite, publicScreenshot } from './helpers/published-site.mjs';
import { startPreview } from './helpers/site.mjs';

const observationCode = "const observation = { station: 'north_ridge', date: '2025-02-28', depthCm: 14 };";

const screenshots = [
  { slug: 'winter-note', alt: 'Screenshot of the snow-depth dashboard', width: 1600, height: 900 },
  { slug: 'notes/recent', alt: 'Screenshot of the icicle dashboard', width: 1536, height: 1024 },
];
const widthCandidates = (srcset, pageUrl) => (srcset ? srcset.split(',') : []).map((candidate) => {
  const descriptor = /^(\S+)\s+([1-9]\d*)w$/.exec(candidate.trim());
  assert.ok(descriptor, `${pageUrl} must have width descriptors in srcset: ${srcset}`);
  return { url: new URL(descriptor[1], pageUrl).href, width: Number(descriptor[2]) };
});

const timings = (header) => querySelectorAll(header, '.post-timing > *').map((item) => textContent(item).trim());

test('renders Markdown articles, outlines, and media', async (t) => {
  const { root, posts, readDistFile, rebuild } = await preparePublishedSite(t);
  rebuild();
  const origin = await startPreview(t, root);
  const home = await readDistFile('index.html');
  const article = await readDistFile('posts/notes/recent/index.html');
  const publicScreenshotSource = path.join(posts, 'notes/image.png');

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
      const page = parse(await readDistFile(`posts/${slug}/index.html`));
      const header = querySelector(page, 'article header');
      assert.ok(header, slug);
      assert.ok(timings(header).includes('1 min read'), slug);
      if (slug === 'old') assert.doesNotMatch(textContent(header), /Updated|Categories|Tags/);
    }
    for (const page of [home, await readDistFile('archive/index.html')]) {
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

  await t.test('publishes responsive candidates and intrinsic dimensions for local Markdown screenshots', async () => {
    const urls = new Set();
    for (const { slug, alt, width, height } of screenshots) {
      const pageUrl = new URL(`posts/${slug}/`, origin);
      const post = parse(await readDistFile(`posts/${slug}/index.html`));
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

  await t.test('renders post content in Chromium', chromiumOptions, async (t) => {
    const browser = await launchChromium(t);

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

    await t.test('wraps table prose without breaking labels or wide columns', async (t) => {
      const page = await browser.newPage({ viewport: { width: 360, height: 720 } });
      t.after(() => page.close());
      await page.goto(new URL('./fixtures/table-layout.html', import.meta.url).href);
      assert.equal(await page.locator('#result').textContent(), 'PASS');
    });

    const page = await browser.newPage({
      viewport: { width: 360, height: 720 },
      permissions: ['clipboard-read', 'clipboard-write'],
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
  });
});
