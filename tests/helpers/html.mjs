import { querySelector } from 'ultrahtml/selector';

export const textContent = (node) => node.children?.map(textContent).join('') ?? node.value;
export const feedHref = (document) =>
  querySelector(document, 'head link[rel="alternate"][type="application/rss+xml"]')?.attributes.href;
