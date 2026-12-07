import { getCollection } from 'astro:content';

export async function getPublishedPosts() {
  const posts = await getCollection('posts', ({ data }) => !data.draft);
  return posts.sort((a, b) =>
    b.data.date.localeCompare(a.data.date) || a.id.localeCompare(b.id)
  );
}
