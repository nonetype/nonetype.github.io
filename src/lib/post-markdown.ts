import { satteri, satteriHeadingIdsPlugin } from '@astrojs/markdown-satteri';
import type { ShikiConfig } from 'astro';

const postsDirectory = new URL('../content/posts/', import.meta.url);

export const shikiConfig: ShikiConfig = {
  transformers: [{
    name: 'markdown-code-block',
    root(root) {
      root.children = [{
        type: 'element',
        tagName: 'figure',
        properties: {
          className: ['code-block'],
          style: `--line-number-width: ${String(this.lines.length).length}ch`,
        },
        children: [{
          type: 'element',
          tagName: 'figcaption',
          properties: { dataPagefindIgnore: 'all' },
          children: [{ type: 'text', value: this.options.lang }],
        }, this.pre],
      }];
    },
  }],
};

export const postMarkdown = satteri({
  mdastPlugins: [{
    name: 'shiki-code-fences',
    code(node, ctx) {
      // Astro reserves math fences for a separate renderer. This site displays them as text.
      if (node.lang === 'math') ctx.setField(node, 'lang', 'plaintext');
      // Astro's Shiki adapter strips one final newline after Sätteri removed the fence terminator.
      if (node.value.endsWith('\n')) ctx.setField(node, 'value', `${node.value}\n`);
    },
  }],
  hastPlugins: [({ fileURL }) => {
    if (!fileURL?.href.startsWith(postsDirectory.href)) return;

    // Astro normally assigns heading IDs after user plugins.
    return [satteriHeadingIdsPlugin(), {
      name: 'post-heading-links',
      element: {
        filter: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
        visit(node, ctx) {
          let id = node.properties.id;
          if (typeof id !== 'string') return;
          if (id === '' || id === 'main') {
            id = `post:${id || 'heading'}`;
            ctx.setProperty(node, 'id', id);
          }
          ctx.appendChild(node, {
            type: 'element',
            tagName: 'a',
            properties: {
              className: ['heading-permalink'],
              href: `#${id}`,
              ariaLabel: `${ctx.textContent(node).trim() || '제목 없음'} 고유 링크`,
              dataPagefindIgnore: 'all',
            },
            children: [],
          });
        },
      },
    }];
  }],
});
