import rss from '@astrojs/rss';
import type { APIRoute } from 'astro';
import { getPublishedPosts } from '../lib/posts';
import { site } from '../site';

export const GET: APIRoute = async (context) => {
  const posts = await getPublishedPosts();

  return rss({
    title: site.name,
    description: site.description,
    site: context.site ?? site.url,
    customData: `<language>${site.lang}</language>`,
    items: posts.map(({ id, data }) => ({
      title: data.title,
      description: data.description
        ?.replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;'),
      pubDate: new Date(data.date),
      link: `/posts/${id}/`,
    })),
  });
};
