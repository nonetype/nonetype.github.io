import assert from 'node:assert/strict';
import { cp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { preparePublishedSite, seedDraft } from './helpers/published-site.mjs';
import { createTestSite, fixtures } from './helpers/site.mjs';

test('rejects duplicate static URLs and builds once the collision is removed', async (t) => {
  const testSite = await createTestSite(t);
  const { root, posts, rebuild, assertBuildFails } = testSite;
  await seedDraft(testSite);
  await cp(path.join(fixtures, 'welcome.md'), path.join(posts, 'welcome.md'));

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

test('post frontmatter validation', async (t) => {
  const { root, posts, rebuild, assertBuildFails, readDistFile } = await preparePublishedSite(t);

  await writeFile(path.join(root, 'src/pages/frontmatter.json.js'), `
    import { getCollection } from 'astro:content';
    export async function GET() {
      const posts = await getCollection('posts');
      return Response.json(Object.fromEntries(posts.map(({ id, data }) => [id, data])));
    }
  `);
  rebuild();

  await t.test('reads optional frontmatter and keeps legacy posts valid', async () => {
    const entries = JSON.parse(await readDistFile('frontmatter.json'));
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
