import { satteri, satteriHeadingIdsPlugin } from '@astrojs/markdown-satteri';
import type { ShikiConfig } from 'astro';

const postsDirectory = new URL('../content/posts/', import.meta.url);

export const shikiConfig: ShikiConfig = {
  themes: { light: 'github-light', dark: 'github-dark' },
  defaultColor: false,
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
    name: 'task-labels',
    listItem(item, ctx) {
      const paragraph = item.children[0];
      if (item.checked == null || paragraph?.type !== 'paragraph') return;
      const name = ctx.textContent(paragraph, { includeHtml: false }).trim() || 'Task item';
      ctx.setField(item, 'data', { hProperties: { dataTaskName: name } });
    },
  }, {
    name: 'shiki-code-fences',
    code(node, ctx) {
      // Astro reserves math fences for a separate renderer. This site displays them as text.
      if (node.lang === 'math') ctx.setField(node, 'lang', 'plaintext');
      // Astro's Shiki adapter strips one final newline after Sätteri removed the fence terminator.
      if (node.value.endsWith('\n')) ctx.setField(node, 'value', `${node.value}\n`);
    },
  }],
  hastPlugins: [{
    name: 'accessible-markdown',
    element: [{
      filter: ['li'],
      visit(item, ctx) {
        const name = item.properties.dataTaskName;
        if (typeof name !== 'string') return;
        const first = item.children.find((child) => child.type === 'element');
        const checkbox = first?.tagName === 'p' ? first.children[0] : first;
        if (checkbox?.type === 'element' && checkbox.properties.type === 'checkbox') {
          ctx.setProperty(checkbox, 'ariaLabel', name);
        }
        ctx.setProperty(item, 'dataTaskName', null);
      },
    }, {
      filter: ['table'],
      visit(table, ctx) {
        ctx.wrapNode(table, {
          type: 'element', tagName: 'div',
          properties: { className: ['table-scroll'] },
          children: [],
        });
      },
    }],
  }, ({ fileURL, source }) => {
    if (!fileURL?.href.startsWith(postsDirectory.href)) return;
    let labelNamespace: string;

    // Astro normally assigns heading IDs after user plugins.
    return [satteriHeadingIdsPlugin(), {
      name: 'post-heading-links',
      async before() {
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source));
        labelNamespace = `heading:${new DataView(digest).getBigUint64(0).toString(16)}:`;
      },
      element: {
        filter: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
        visit(node, ctx) {
          let id = node.properties.id;
          if (typeof id !== 'string') return;
          if (id === '' || id === 'main') {
            id = `post:${id || 'heading'}`;
            ctx.setProperty(node, 'id', id);
          }
          const textId = `${labelNamespace}${id}`;
          ctx.setProperty(node, 'tabIndex', -1);
          ctx.setProperty(node, 'ariaLabelledBy', textId);
          ctx.setField(node, 'children', [{
            type: 'element', tagName: 'span', properties: { id: textId }, children: node.children,
          }, {
            type: 'element', tagName: 'a',
            properties: {
              className: ['heading-permalink'], href: `#${id}`,
              ariaLabel: `Permalink to ${ctx.textContent(node).trim() || 'Untitled heading'}`,
              dataPagefindIgnore: 'all',
            },
            children: [],
          }]);
        },
      },
    }];
  }],
});
