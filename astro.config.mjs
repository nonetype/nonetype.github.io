import { glob, readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import * as pagefind from 'pagefind';
import { parse } from 'ultrahtml';
import { querySelector } from 'ultrahtml/selector';
import { postMarkdown, shikiConfig } from './src/lib/post-markdown.ts';
import { site } from './src/site.ts';

const RENDERER_URL_MODULE = 'virtual:constellation-renderer-url';
const RESOLVED_RENDERER_URL_MODULE = `\0${RENDERER_URL_MODULE}`;
const RENDERER_PATH = 'src/lib/constellation-animation.ts';

function sitemapWithPostDates() {
  const updatedByUrl = new Map();
  return [{
    name: 'post-sitemap-dates',
    hooks: {
      'astro:build:done': async ({ assets }) => {
        updatedByUrl.clear();
        for (const file of assets.get('/posts/[...id]') ?? []) {
          const document = parse(await readFile(file, 'utf8'));
          const script = querySelector(document, 'head > script[data-page-metadata]');
          const json = script?.children[0]?.value;
          if (!json) throw new Error(`Missing structured post metadata in ${fileURLToPath(file)}`);
          const { url, dateModified } = JSON.parse(json);
          if (dateModified) updatedByUrl.set(url, dateModified);
        }
      },
    },
  }, sitemap({
    serialize(item) {
      const lastmod = updatedByUrl.get(item.url);
      return lastmod ? { ...item, lastmod } : item;
    },
  })];
}

export default defineConfig({
  site: site.url,
  prefetch: site.postLinkPrefetch !== undefined,
  output: 'static',
  trailingSlash: 'always',
  prerenderConflictBehavior: 'error',
  image: {
    layout: 'constrained',
    breakpoints: [360, 480, 640, 750, 828, 1080, 1280, 1668, 2048, 2560],
  },
  vite: {
    plugins: [{
      name: 'constellation-renderer-url',
      applyToEnvironment: (environment) => environment.name === 'client',
      resolveId(id) {
        if (id === RENDERER_URL_MODULE) return RESOLVED_RENDERER_URL_MODULE;
      },
      load(id) {
        if (id !== RESOLVED_RENDERER_URL_MODULE) return;
        if (this.environment.mode === 'dev') {
          return `export default import.meta.env.BASE_URL.replace(/\\/?$/, '/') + ${JSON.stringify(RENDERER_PATH)};`;
        }
        const reference = this.emitFile({
          type: 'chunk',
          id: fileURLToPath(new URL(RENDERER_PATH, import.meta.url)),
          preserveSignature: 'strict',
        });
        return `export default import.meta.ROLLUP_FILE_URL_${reference};`;
      },
    }],
  },
  markdown: { processor: postMarkdown, shikiConfig },
  integrations: [...sitemapWithPostDates(), {
    name: 'pagefind',
    hooks: {
      'astro:build:done': async ({ dir }) => {
        const buildDir = fileURLToPath(dir);
        try {
          const { index, errors: createErrors } = await pagefind.createIndex();
          if (createErrors.length > 0) {
            throw new Error(`Could not create Pagefind index: ${createErrors.join('\n')}`);
          }

          const { page_count: pageCount, errors: addErrors } = await index.addDirectory({
            path: buildDir,
            glob: 'posts/**/index.html',
          });
          if (addErrors.length > 0) {
            throw new Error(`Could not index posts with Pagefind: ${addErrors.join('\n')}`);
          }
          if (pageCount === 0) return;

          const outputPath = join(buildDir, 'pagefind');
          const { errors: writeErrors } = await index.writeFiles({ outputPath });
          if (writeErrors.length > 0) {
            throw new Error(`Could not write Pagefind index: ${writeErrors.join('\n')}`);
          }
          for await (const widget of glob('pagefind-{component-ui,modular-ui,ui,highlight}.{js,css}', { cwd: outputPath })) {
            await unlink(join(outputPath, widget));
          }
        } finally {
          await pagefind.close();
        }
      },
    },
  }],
});
