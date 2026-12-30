import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// One JSON file per post in src/content/blog/. The file name is the URL slug.
// If you already have a src/content.config.ts, add only the `blog` collection to it.
const blog = defineCollection({
  loader: glob({ pattern: '*.json', base: './src/content/blog' }),
  schema: z.object({
    title: z.string().min(1),
    date: z.coerce.date(),                       // publish date
    updated: z.coerce.date().optional(),
    excerpt: z.string().max(300),                // card text and meta description
    cover: z.string(),                           // wide image for cards and social sharing, e.g. /images/blog/x-cover.webp
    coverAlt: z.string().default(''),
    poster: z.string().optional(),               // optional full-size image shown in the post
    posterAlt: z.string().default(''),
    tags: z.array(z.string()).default([]),
    draft: z.boolean().default(false),
    ctaLabel: z.string().optional(),             // e.g. "Register now"
    ctaUrl: z.string().url().optional(),         // registration / enquiry link
    event: z
      .object({
        start: z.string(),                       // ISO with offset, e.g. 2027-01-14T10:00:00+08:00
        end: z.string().optional(),
        checkIn: z.string().optional(),          // e.g. 09:45
        venue: z.string().optional(),
        language: z.string().optional(),
        fee: z.string().optional(),              // display text, e.g. HK$580 per person
        priceHKD: z.number().optional(),         // number for search-engine event data
        capacity: z.number().optional(),
        audience: z.string().optional(),
      })
      .optional(),
    body: z.string(),                            // Markdown
  }),
});

export const collections = { blog };
