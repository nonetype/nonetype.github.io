interface SiteConfig {
  name: string;
  description: string;
  homeMetadata: { title: string; description: string };
  lang: string;
  url: string;
  author: string;
  socialImage: { path: string; alt: string };
  socialLinks: ReadonlyArray<{ label: string; href: string }>;
  pageSize: number;
  postLinkPrefetch?: 'hover';
}

export const site: Readonly<SiteConfig> = {
  name: 'nonetype',
  description: 'I write about what I learn while coding and how I solve problems.',
  homeMetadata: {
    title: 'Security research notes',
    description: 'Wonyoung Jung writes about fuzzing, binary analysis, and how software vulnerabilities arise.',
  },
  lang: 'en',
  url: 'https://nonetype.github.io',
  author: 'nonetype',
  socialImage: { path: '/social-card.png', alt: 'The name nonetype followed by an underscore cursor in a terminal' },
  socialLinks: [],
  pageSize: 10,
  postLinkPrefetch: process.env.POST_LINK_PREFETCH === '1' ? 'hover' : undefined,
};
