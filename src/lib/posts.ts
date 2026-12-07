import { getCollection } from 'astro:content';

export async function getPublishedPosts() {
  const posts = await getCollection('posts', ({ data }) => !data.draft);
  return posts.sort((a, b) =>
    b.data.date.localeCompare(a.data.date) || a.id.localeCompare(b.id)
  );
}

export type PostLabelField = 'tags' | 'categories';

/** Groups published posts by label, preserving publication order in each group. */
export async function getPostsByLabel(field: PostLabelField) {
  const posts = await getPublishedPosts();
  const byLabel = new Map<string, typeof posts>();
  for (const post of posts) {
    for (const label of post.data[field]) {
      const group = byLabel.get(label);
      if (group) {
        group.push(post);
      } else {
        byLabel.set(label, [post]);
      }
    }
  }
  return byLabel;
}
