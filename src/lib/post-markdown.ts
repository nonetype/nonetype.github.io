import { satteri, satteriHeadingIdsPlugin } from '@astrojs/markdown-satteri';

const postsDirectory = new URL('../content/posts/', import.meta.url);

export const postMarkdown = satteri({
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
