import { glob, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import * as pagefind from 'pagefind';
import { postMarkdown, shikiConfig } from './src/lib/post-markdown.ts';
import { site } from './src/site.ts';

export default defineConfig({
  site: site.url,
  output: 'static',
  trailingSlash: 'always',
  markdown: { processor: postMarkdown, shikiConfig },
  integrations: [sitemap(), {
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
