import { extname } from 'node:path';
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { isCardImageFormat } from './lib/social-image';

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
  schema: ({ image }) => z.object({
    title: nonemptyText,
    date: postDate,
    description: z.string().optional(),
    draft: z.boolean().default(false),
    tags: uniqueTextList,
    categories: uniqueTextList,
    updated: postDate.optional(),
    author: nonemptyText.optional(),
    cover: z.preprocess((value, ctx) => {
      const path = typeof value === 'string' ? value.trim() : '';
      const isRelative = !path.startsWith('/') && !URL.canParse(path) && !/[\\?#]/.test(path);
      if (!isRelative || !isCardImageFormat(extname(path).slice(1))) {
        ctx.addIssue({ code: 'custom', message: 'Cover must be a post-relative path to a PNG, JPEG, WebP, or GIF image.' });
        return z.NEVER;
      }
      return path.startsWith('./') || path.startsWith('../') ? path : `./${path}`;
    }, image()).optional(),
    coverAlt: z.string().trim().optional(),
  }).refine(({ date, updated }) => updated === undefined || updated >= date, {
    path: ['updated'],
    message: 'Updated date must be on or after the publication date.',
  }).refine(({ cover, coverAlt }) => cover === undefined || !!coverAlt, {
    path: ['coverAlt'],
    message: 'Cover alt text is required when a cover is set.',
  }),
});

export const collections = { posts };
