import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const nonemptyText = z.string().trim().min(1);
const postDate = z.union([
  z.iso.date(),
  z.date().transform((date) => date.toISOString().slice(0, 10)),
]);
const uniqueTextList = z.array(nonemptyText)
  .refine((items) => new Set(items).size === items.length, {
    message: 'List items must be unique.',
  })
  .default([]);

const posts = defineCollection({
  loader: glob({ base: './src/content/posts', pattern: '**/*.md' }),
  schema: z.object({
    title: nonemptyText,
    date: postDate,
    description: z.string().optional(),
    draft: z.boolean().default(false),
    tags: uniqueTextList,
    categories: uniqueTextList,
    updated: postDate.optional(),
    author: nonemptyText.optional(),
  }).refine(({ date, updated }) => updated === undefined || updated >= date, {
    path: ['updated'],
    message: 'Updated date must be on or after the publication date.',
  }),
});

export const collections = { posts };
