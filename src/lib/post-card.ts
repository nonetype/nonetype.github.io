import { createHash } from 'node:crypto';
import type { CollectionEntry } from 'astro:content';
import { markdownToMdast, type MdastNode } from 'satteri';
import { site } from '../site';
import { renderPostCard, type PostCard } from './render-post-card';

const buildCards = import.meta.env.PROD ? new Map<string, ReturnType<typeof createPostCard>>() : undefined;

function inlineText(node: MdastNode): string {
  if (node.type === 'text' || node.type === 'inlineCode') return node.value;
  if (node.type === 'break' || (node.type === 'html' && /^<br[\s/>]/i.test(node.value))) return ' ';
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

async function createPostCard(post: CollectionEntry<'posts'>) {
  const { title, description, date, categories, tags } = post.data;
  const card: PostCard = {
    brand: site.name,
    title,
    summary: (description?.trim() || firstParagraph(post.body ?? '')).replace(/\s+/gu, ' '),
    topics: [...new Set([...categories, ...tags])].join('  /  '),
    date,
  };
  const png = await renderPostCard(card);
  const key = createHash('sha256').update(png).digest('hex').slice(0, 32);
  return { png, key, image: { path: `/share-cards/${key}.png`, alt: `${title} | ${site.name}` } };
}

export function generatedPostCard(post: CollectionEntry<'posts'>) {
  const cached = buildCards?.get(post.id);
  if (cached) return cached;
  const card = createPostCard(post);
  buildCards?.set(post.id, card);
  return card;
}
