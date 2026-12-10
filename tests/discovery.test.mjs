import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { parse } from 'ultrahtml';
import { querySelector, querySelectorAll } from 'ultrahtml/selector';
import { chromiumOptions, launchChromium } from './helpers/chromium.mjs';
import { textContent } from './helpers/html.mjs';
import { hangulSample, preparePublishedSite } from './helpers/published-site.mjs';
import { startPreview } from './helpers/site.mjs';

const labelCounts = (source) => new Map(querySelectorAll(parse(source), 'main li').map((row) =>
  [textContent(querySelector(row, 'a')), textContent(querySelector(row, 'span')).trim()]));

test('discovers posts by date, topic, and related content', async (t) => {
  const { root, posts, readDistFile, rebuild } = await preparePublishedSite(t);
  rebuild();
  const home = await readDistFile('index.html');
  const article = await readDistFile('posts/notes/recent/index.html');

  await t.test('archives all published posts by publication year and month on one page', async () => {
    const archive = await readDistFile('archive/index.html');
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

  await t.test('links tags to paginated lists of matching published posts', async () => {
    const index = await readDistFile('tags/index.html');
    const revised = await readDistFile('posts/revised/index.html');
    assert.doesNotMatch(home, /href="\/tags\//);
    assert.doesNotMatch(index, /Draft-only/);
    await assert.rejects(readDistFile('tags/Draft-only/index.html'), { code: 'ENOENT' });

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
      const page = await readDistFile(`${pathname.slice(1)}index.html`);
      assert.equal(textContent(querySelector(parse(page), 'h1')), tag, href);
      assert.ok(querySelector(parse(page), 'main a[href="/tags/"]'));
      const onRecent = ['Astro', 'astro', 'Markdown'].includes(tag);
      assert.deepEqual([...page.matchAll(/href="(\/posts\/[^"]+\/)"/g)].map(([, url]) => url),
        [onRecent ? '/posts/notes/recent/' : '/posts/revised/']);
      assert.ok((onRecent ? article : revised).includes(`href="${href}"`), href);
    }

    const first = await readDistFile('tags/Markdown/index.html');
    const second = await readDistFile('tags/Markdown/2/index.html');
    assert.match(first, /href="\/tags\/Markdown\/2\/" rel="next"/);
    assert.match(second, /href="\/posts\/revised\/"/);
    assert.match(second, /href="\/tags\/Markdown\/" rel="prev"/);
    assert.doesNotMatch(second, /rel="next"/);
    assert.doesNotMatch(await readDistFile('tags/Astro/index.html'), /rel="next"/);
    const [, lowerCaseHref] = links.find(([, , tag]) => tag === 'astro');
    assert.match(await readDistFile(`${lowerCaseHref.slice(1)}2/index.html`), /href="\/posts\/revised\/"/);
  });

  await t.test('links categories to matching published posts in publication order', async () => {
    const index = await readDistFile('categories/index.html');
    const revised = await readDistFile('posts/revised/index.html');
    assert.doesNotMatch(home, /href="\/categories\//);
    const counts = labelCounts(index);
    assert.equal(counts.get('Development notes'), '2 posts');
    assert.equal(counts.get('Dev'), '1 post');
    assert.doesNotMatch(index, /Draft category/);
    await assert.rejects(readDistFile('categories/Draft category/index.html'), { code: 'ENOENT' });

    const links = [...index.matchAll(/<a href="(\/categories\/[^"]+\/)"[^>]*>([^<]+)<\/a>/g)];
    assert.deepEqual(links.map(([, , name]) => name), ['dev', 'Dev', 'Development notes', 'Documents/records']);
    const postLinks = (page) => [...page.matchAll(/href="(\/posts\/[^"]+\/)"/g)].map(([, href]) => href);
    for (const [, href, name] of links) {
      const pathname = decodeURIComponent(href);
      assert.match(pathname, /^\/categories\/[^/?#]+\/$/);
      const page = await readDistFile(`${pathname.slice(1)}index.html`);
      assert.equal(textContent(querySelector(parse(page), 'h1')), name, href);
      assert.ok(querySelector(parse(page), 'main a[href="/categories/"]'));
      const onRecent = name === 'Development notes' || name === 'Dev';
      assert.deepEqual(postLinks(page), [onRecent ? '/posts/notes/recent/' : '/posts/revised/']);
      assert.ok((onRecent ? article : revised).includes(`href="${href}"`), href);

      if (name === 'Development notes') {
        assert.equal(decodeURIComponent(page.match(/href="([^"]+)" rel="next"/)?.[1] ?? ''), `${pathname}2/`);
        const next = await readDistFile(`${pathname.slice(1)}2/index.html`);
        assert.deepEqual(postLinks(next), ['/posts/revised/']);
        assert.equal(decodeURIComponent(next.match(/href="([^"]+)" rel="prev"/)?.[1] ?? ''), pathname);
        assert.doesNotMatch(next, /rel="next"/);
      } else {
        assert.doesNotMatch(page, /rel="next"/);
      }
    }
  });

  await t.test('navigates post topics in Chromium', chromiumOptions, async (t) => {
    const browser = await launchChromium(t);

    const origin = await startPreview(t, root);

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
  });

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

    const recent = await readDistFile('posts/notes/recent/index.html');
    const related = recent.match(/<h2\b[^>]*>Related posts<\/h2>[\s\S]*?<\/ul>/)?.[0];
    assert.ok(related, 'a post with matches must show a related list');
    assert.deepEqual([...related.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map((m) => m.slice(1)), [
      ['/posts/revised/', 'Recently revised post'],
      ['/posts/category-match/', 'category-match'],
      ['/posts/notes/tag-match/', 'notes/tag-match'],
    ]);
    for (const id of ['old', 'cross-field']) {
      assert.doesNotMatch(await readDistFile(`posts/${id}/index.html`), /Related posts/, id);
    }
  });
});
