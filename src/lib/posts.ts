import { getCollection } from 'astro:content';

export async function getPublishedPosts() {
  const posts = await getCollection('posts', ({ data }) => !data.draft);
  return posts.sort((a, b) =>
    b.data.date.localeCompare(a.data.date) || a.id.localeCompare(b.id)
  );
}

export async function getPostsByTag() {
  const posts = await getPublishedPosts();
  const byTag = new Map<string, typeof posts>();
  for (const post of posts) {
    for (const tag of post.data.tags) {
      const group = byTag.get(tag);
      if (group) {
        group.push(post);
      } else {
        byTag.set(tag, [post]);
      }
    }
  }
  return byTag;
}
