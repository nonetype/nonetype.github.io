import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { preview } from 'astro';
import astro from 'astro/package.json' with { type: 'json' };
import { site } from '../../src/site.ts';

const project = fileURLToPath(new URL('../../', import.meta.url));
const cli = fileURLToPath(new URL(astro.bin.astro, import.meta.resolve('astro/package.json')));
export const fixtures = fileURLToPath(new URL('../fixtures/', import.meta.url));

export async function createTestSite(t) {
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

  const posts = path.join(root, 'src/content/posts');
  await mkdir(path.join(posts, 'notes'), { recursive: true });
  const dist = path.join(root, 'dist');
  const readDistFile = (name) => readFile(path.join(dist, name), 'utf8');
  const configureSite = (overrides) => writeFile(path.join(root, 'src/site.ts'),
    `export const site = ${JSON.stringify({ ...site, ...overrides })};\n`);
  const rebuild = (...args) => execFileSync(process.execPath, [cli, 'build', ...args], { cwd: root, stdio: 'pipe' });
  const assertBuildFails = (diagnostic) => assert.throws(rebuild, ({ status, stderr }) => {
    assert.ok(Number.isInteger(status) && status !== 0, `Expected a nonzero exit code, got ${status}`);
    assert.match(stripVTControlCharacters(stderr.toString()), diagnostic);
    return true;
  });
  return { root, posts, dist, readDistFile, configureSite, rebuild, assertBuildFails };
}

export async function startPreview(t, root) {
  const server = await preview({ root, server: { host: '127.0.0.1', port: 0 }, logLevel: 'silent' });
  t.after(() => server.stop());
  return server.urls.local[0];
}
