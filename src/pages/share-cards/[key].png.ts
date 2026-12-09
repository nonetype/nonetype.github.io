import type { APIRoute, GetStaticPaths } from 'astro';
import { generatedPostCard } from '../../lib/post-card';
import { getPublishedPosts } from '../../lib/posts';

export const getStaticPaths = (async () => {
  const images = new Map<string, Buffer>();
  for (const post of await getPublishedPosts()) {
    if (post.data.cover) continue;
    const { key, png } = await generatedPostCard(post);
    images.set(key, png);
  }
  return Array.from(images, ([key, png]) => ({ params: { key }, props: { png } }));
}) satisfies GetStaticPaths;

export const GET: APIRoute<{ png: Buffer }> = ({ props }) =>
  new Response(new Uint8Array(props.png), { headers: { 'Content-Type': 'image/png' } });
