import { getCollection, type CollectionEntry } from 'astro:content';

export async function getPublishedPosts() {
  const posts = await getCollection('posts', ({ data }) => !data.draft);
  return posts.sort((a, b) =>
    b.data.date.localeCompare(a.data.date) || a.id.localeCompare(b.id)
  );
}

/** Ranks related posts from getPublishedPosts(), preserving publication order for ties. */
export function getRelatedPosts(
  post: CollectionEntry<'posts'>,
  publishedPosts: ReadonlyArray<CollectionEntry<'posts'>>,
) {
  const tags = new Set(post.data.tags);
  const categories = new Set(post.data.categories);
  if (tags.size === 0 && categories.size === 0) return [];

  return publishedPosts
    .filter((candidate) => candidate.id !== post.id)
    .map((candidate) => ({
      candidate,
      score: candidate.data.tags.filter((tag) => tags.has(tag)).length +
        candidate.data.categories.filter((category) => categories.has(category)).length,
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ candidate }) => candidate);
}

export const POST_LABEL_GROUPS = [
  { field: 'categories', title: 'Categories', singular: 'Category' },
  { field: 'tags', title: 'Tags', singular: 'Tag' },
] as const;

export type PostLabelField = (typeof POST_LABEL_GROUPS)[number]['field'];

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
