---
title: "Writing your first post in Markdown"
date: "2026-01-01"
description: "Where to save a new post and how to add a code block with syntax highlighting."
tags: [Markdown]
categories: [Blog]
---

The source for this post is `src/content/posts/welcome.md`. To publish your own
post, create `my-note.md` in the same folder and add a `title` and a `date` to
its frontmatter. After you build the site, you can read it at `/posts/my-note/`.

## <span id="코드-예제">Code example</span>

Add a language name such as `ts` after the opening backticks to turn on syntax
highlighting.

```ts
const greeting = 'Hello!';
console.log(greeting);
```
