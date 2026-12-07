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
  await writeFile(path.join(root, 'src/site.ts'),
    `export const site = ${JSON.stringify({ ...site, pageSize: 1 })};\n`);

  const posts = path.join(root, 'src/content/posts');
  await mkdir(path.join(posts, 'notes'), { recursive: true });
  const html = (name) => readFile(path.join(root, 'dist', name), 'utf8');
  const rebuild = () => execFileSync(process.execPath, [cli, 'build'], { cwd: root, stdio: 'pipe' });

  await writeFile(path.join(posts, 'private.md'),
    '---\ntitle: 비공개 글\ndate: 2026-03-01\ndraft: true\n---\n초안입니다.\n');
  rebuild();
  const empty = await html('index.html');
  assert.match(empty, /<main\b/);
  assert.doesNotMatch(empty, /비공개 글/);
  await assert.rejects(html('posts/private/index.html'), { code: 'ENOENT' });

  await writeFile(path.join(posts, 'old.md'),
    '---\ntitle: 이전 글\ndate: 2026-01-01\n---\n이전 글입니다.\n');
  await writeFile(path.join(posts, 'notes/recent.md'),
    '---\ntitle: 최신 글\ndate: "2026-02-01"\n---\n**본문 확인**\n');
  rebuild();

  const home = await html('index.html');
  const second = await html('2/index.html');
  assert.match(home, /href="\/posts\/notes\/recent\/"/);
  assert.match(home, /href="\/2\/"/);
  assert.doesNotMatch(home, /이전 글|비공개 글/);
  assert.match(second, /href="\/posts\/old\/"/);
  assert.match(second, /rel="prev"/);
  assert.doesNotMatch(second, /최신 글|비공개 글/);
  assert.match(await html('posts/notes/recent/index.html'), /<strong>본문 확인<\/strong>/);

  await writeFile(path.join(posts, 'invalid.md'), '---\ntitle: 잘못된 날짜\ndate: nope\n---\n');
  assert.throws(rebuild, /date/);
});
