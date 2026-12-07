import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import astro from 'astro/package.json' with { type: 'json' };
import { site } from '../src/site.ts';

const project = fileURLToPath(new URL('../', import.meta.url));
const cli = fileURLToPath(new URL(astro.bin.astro, import.meta.resolve('astro/package.json')));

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
  const configureSite = (overrides) => writeFile(path.join(root, 'src/site.ts'),
    `export const site = ${JSON.stringify({ ...site, ...overrides })};\n`);
  await configureSite({ socialLinks: [] });

  const posts = path.join(root, 'src/content/posts');
  await mkdir(path.join(posts, 'notes'), { recursive: true });
  const html = (name) => readFile(path.join(root, 'dist', name), 'utf8');
  const rebuild = () => execFileSync(process.execPath, [cli, 'build'], { cwd: root, stdio: 'pipe' });

  await writeFile(path.join(posts, 'private.md'),
    '---\ntitle: 비공개 글\ndate: 2026-03-01\ndraft: true\n---\n초안입니다.\n');
  rebuild();
  const empty = await html('index.html');
  assert.match(empty, /<main\b/);
  assert.match(empty, /아직 공개한 글이 없습니다\./);
  assert.doesNotMatch(empty, /aria-label="글 목록 페이지"|비공개 글/);
  await assert.rejects(html('posts/private/index.html'), { code: 'ENOENT' });

  await configureSite({
    name: '테스트 블로그',
    description: '사이트 기본 설명',
    lang: 'ko-KR',
    url: 'https://blog.example.test',
    author: '테스트 작성자',
    socialLinks: [
      { label: '코드', href: 'https://code.example.test/me' },
      { label: '프로필', href: 'https://social.example.test/@writer' },
    ],
    pageSize: 1,
  });
  await writeFile(path.join(posts, 'old.md'),
    '---\ntitle: 이전 글\ndate: 2026-01-01\n---\n이전 글입니다.\n');
  await writeFile(path.join(posts, 'notes/recent.md'),
    '---\ntitle: 최신 글\ndate: "2026-02-01"\ndescription: 최신 글 요약\n---\n**본문 확인**\n');
  rebuild();

  const home = await html('index.html');
  const second = await html('2/index.html');
  assert.match(home, /<h2>\s*<a href="\/posts\/notes\/recent\/">최신 글<\/a>\s*<\/h2>/);
  assert.match(home, /href="\/2\/"/);
  assert.doesNotMatch(home, /이전 글|비공개 글/);
  assert.match(second, /href="\/posts\/old\/"/);
  assert.match(second, /rel="prev"/);
  assert.doesNotMatch(second, /최신 글|비공개 글/);
  const article = await html('posts/notes/recent/index.html');
  assert.match(article, /<h1>최신 글<\/h1>/);
  assert.match(article, /<strong>본문 확인<\/strong>/);

  await t.test('applies site settings to the list and post pages', async () => {
    assert.doesNotMatch(empty, /aria-label="소셜 링크"/);
    for (const [page, pathname] of [
      [home, '/'],
      [second, '/2/'],
      [article, '/posts/notes/recent/'],
    ]) {
      const canonical = `https://blog.example.test${pathname}`;
      assert.ok(page.includes(`<link rel="canonical" href="${canonical}">`), canonical);
      assert.match(page, /<html lang="ko-KR">/);
      assert.match(page, /<a href="\/">테스트 블로그<\/a>/);
      assert.match(page, /<meta name="author" content="테스트 작성자">/);
      assert.match(page, /href="https:\/\/code\.example\.test\/me"[^>]*>코드<\/a>/);
      assert.match(page, /href="https:\/\/social\.example\.test\/@writer"[^>]*>프로필<\/a>/);
    }
    assert.match(home, /<title>글 목록 \| 테스트 블로그<\/title>/);
    assert.match(home, /<p>사이트 기본 설명<\/p>/);
    assert.match(home, /<meta name="description" content="사이트 기본 설명">/);
    assert.match(article, /<meta name="description" content="최신 글 요약">/);
    assert.match(await html('posts/old/index.html'), /<meta name="description" content="사이트 기본 설명">/);
  });

  for (const page of [home, article]) {
    assert.match(page, /<time datetime="2026-02-01">2026-02-01<\/time>/);
    assert.match(page, /<p>최신 글 요약<\/p>/);
  }

  await t.test('rejects an invalid publication date', async () => {
    await writeFile(path.join(posts, 'invalid.md'), '---\ntitle: 잘못된 날짜\ndate: nope\n---\n');
    assert.throws(rebuild, /date/);
  });
});
