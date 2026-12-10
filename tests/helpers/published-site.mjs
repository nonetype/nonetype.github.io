import { appendFile, cp, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createTestSite, fixtures } from './site.mjs';

export const blogUrl = 'https://blog.example.test';
export const literalDescription = 'How to write <T>, "</script>", and &amp; in HTML';
export const coverAlt = 'Dashboard comparing snow depths with blue and white bars';
export const hangulSample = '\uAC00\uB098\uB2E4';
export const hangulTitleTerm = '\uB77C\uB9C8\uBC14';
export const almanacTitle = `Earlier Almanac entry · Exploring ReadableStreamDefaultController.desiredSize · ${hangulTitleTerm}`;
export const publicScreenshot = '/fixed-screenshot.png?version=1';

export async function seedDraft({ posts }) {
  await writeFile(path.join(posts, 'private.md'),
    '---\ntitle: Private post\ndate: 2026-03-01\nupdated: "2026-03-01"\ntags: [Markdown, Draft-only]\ncategories: [Development notes, Draft category]\ndraft: true\n---\nUnpublished draft. Internal observatory records.\n');
}

export async function seedRevisedSite({ root, posts, configureSite }) {
  await writeFile(path.join(root, 'src/content/about.md'), `---
title: Author notes
description: Research activities
---
I am the **Test Author**.

## Research interests

- Dendrochronology

~~~math
a + b
~~~

## Social links

[Researcher profile](https://social.example.test/researcher)

<iframe title="Research schedule" src="about:blank" width="800" height="240"></iframe>
`);
  await configureSite({
    name: 'Test Blog',
    description: 'Default site description',
    homeMetadata: { title: 'Research notes', description: 'Home-only description' },
    lang: 'en-GB',
    url: blogUrl,
    author: 'Test Author',
    socialImage: { path: '/social-card.png?edition=2', alt: 'Test cover' },
    socialLinks: [
      { label: 'Code', href: 'https://code.example.test/me' },
      { label: 'Profile', href: 'https://social.example.test/@writer' },
    ],
    pageSize: 1,
    postLinkPrefetch: 'hover',
  });
  await cp(path.join(fixtures, 'posts/image.png'), path.join(posts, 'ridge-cover.png'));
  await writeFile(path.join(posts, 'revised.md'),
    `---\ntitle: Recently revised post\ndate: 2025-02-01\ncover: ./ridge-cover.png\ncoverAlt: " ${coverAlt} "\ndescription: ${JSON.stringify(literalDescription)}\nupdated: 2026-02-20\ntags: [Markdown, astro, "Development notes", "Development / notes", "..", "C++", Con, "${hangulSample}"]\ncategories: [Development notes, "Documents/records", dev]\n---\n`);
}

export async function preparePublishedSite(t) {
  const testSite = await createTestSite(t);
  const { root, posts } = testSite;
  await seedDraft(testSite);
  await seedRevisedSite(testSite);

  await writeFile(path.join(posts, 'old.md'),
    `---\ntitle: ${almanacTitle}\ndate: 2026-01-01\n---\n${'Winter\tobservations  '.repeat(95)}Stream backpressure for literal \`<img src=x>\` & text.\n`);
  await cp(path.join(fixtures, 'posts'), posts, { recursive: true });
  const publicScreenshotSource = path.join(posts, 'notes/image.png');
  await cp(publicScreenshotSource, path.join(root, 'public/fixed-screenshot.png'));
  await appendFile(path.join(posts, 'winter-note.md'), Array.from({ length: 28 }, (_, index) =>
    `\n## Day ${index + 1} observations\n\nWe compared snow depths on the north ridge and in the south valley.\n`).join(''));
  await writeFile(path.join(posts, 'notes/Recent.md'),
    `---
title: Latest post
date: "2026-02-01"
draft: false
description: Latest post summary
coverAlt: Description without a cover image
tags: [" Markdown ", Astro, astro]
categories: [" Development notes ", Dev]
updated: 2026-02-10
author: " Haneul Kim "
---
**Post body**

Icicle observation log.

Search sample: ${hangulSample}

${'Snow trail '.repeat(100).trimEnd()}

![Icicle observation diagram](./snow-depth.svg)

![Screenshot of the icicle dashboard](./image.png)

![Archived dashboard screenshot](${publicScreenshot})

<p id="heading:preparation-and-setup">Observatory contact information</p>

<hgroup>

### Preparation and **setup**

</hgroup>

##### Detailed \`settings\`

###### Verification

#### Detailed [settings](/about/)

## main

## Site sidebar label

## 🧭

~~~md
## Heading inside a code block
~~~
`);
  return testSite;
}
