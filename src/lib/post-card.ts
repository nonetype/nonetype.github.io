import { createHash } from 'node:crypto';
import type { CollectionEntry } from 'astro:content';
import { markdownToMdast, type MdastNode } from 'satteri';
import { site } from '../site';
import type { PostCard } from './render-post-card';

function inlineText(node: MdastNode): string {
  if (node.type === 'text' || node.type === 'inlineCode') return node.value;
  if (node.type === 'break') return ' ';
  return 'children' in node ? node.children.map(inlineText).join('') : '';
}

function firstParagraph(body: string): string {
  for (const block of markdownToMdast(body).children) {
    if (block.type !== 'paragraph') continue;
    const text = inlineText(block).trim();
    if (text) return text;
  }
  return '';
}

export function generatedPostCard(post: CollectionEntry<'posts'>) {
  const { title, description, date, categories, tags } = post.data;
  const card: PostCard = {
    brand: site.name,
    title,
    summary: (description?.trim() || firstParagraph(post.body ?? '')).replace(/\s+/gu, ' '),
    topics: [...new Set([...categories, ...tags])].join('  /  '),
    date,
  };
  const key = createHash('sha256').update(JSON.stringify(['terminal-v1', post.id, card]))
    .digest('hex').slice(0, 32);
  return { card, key, image: { path: `/share-cards/${key}.png`, alt: `${title} | ${site.name}` } };
}
