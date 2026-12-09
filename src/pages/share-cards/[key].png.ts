import type { APIRoute, GetStaticPaths } from 'astro';
import { generatedPostCard } from '../../lib/post-card';
import { getPublishedPosts } from '../../lib/posts';
import { renderPostCard, type PostCard } from '../../lib/render-post-card';

export const getStaticPaths = (async () => {
  const posts = await getPublishedPosts();
  return posts.filter((post) => !post.data.cover).map((post) => {
    const { key, card } = generatedPostCard(post);
    return { params: { key }, props: { card } };
  });
}) satisfies GetStaticPaths;

export const GET: APIRoute<{ card: PostCard }> = async ({ props }) => {
  const png = await renderPostCard(props.card);
  return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } });
};
