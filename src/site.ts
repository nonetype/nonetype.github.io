interface SiteConfig {
  name: string;
  description: string;
  lang: string;
  url: string;
  author: string;
  socialLinks: ReadonlyArray<{ label: string; href: string }>;
  pageSize: number;
}

export const site: Readonly<SiteConfig> = {
  name: 'nonetype',
  description: '코드를 작성하며 배운 점과 문제를 해결한 과정을 기록합니다.',
  lang: 'ko',
  url: 'https://nonetype.github.io',
  author: 'nonetype',
  socialLinks: [],
  pageSize: 10,
};
