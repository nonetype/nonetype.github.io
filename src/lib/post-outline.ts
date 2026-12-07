import type { MarkdownHeading } from 'astro';

export interface OutlineItem extends MarkdownHeading {
  children: OutlineItem[];
}

export function buildPostOutline(headings: readonly MarkdownHeading[]): OutlineItem[] {
  const roots: OutlineItem[] = [];
  const ancestors: OutlineItem[] = [];

  for (const heading of headings) {
    while (ancestors.length && ancestors[ancestors.length - 1].depth >= heading.depth) {
      ancestors.pop();
    }
    const item: OutlineItem = { ...heading, children: [] };
    const siblings = ancestors.at(-1)?.children ?? roots;
    siblings.push(item);
    ancestors.push(item);
  }
  return roots;
}
