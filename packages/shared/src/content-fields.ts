/**
 * Building blocks shared by website content (content.ts) and page sections (sections.ts): text
 * limits, links, headings, images and the colour tones.
 */
import { z } from 'zod';

// ---------- building blocks ----------

export const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, { message: `Keep it under ${max} characters.` });
export const required = (max: number, message = 'Fill this in.') => text(max).min(1, { message });
/** Optional fact: empty text is stored as null. */
export const fact = (max: number) =>
  z
    .string()
    .trim()
    .max(max, { message: `Keep it under ${max} characters.` })
    .nullable()
    .transform((v) => (v === '' ? null : v));

/** A page on this site ("/shop/jewellery?style=earrings"), a full https link, mailto: or tel:. */
export const hrefSchema = z
  .string()
  .trim()
  .min(1, { message: 'Add a link.' })
  .max(300)
  .refine(
    (v) => /^\/(?!\/)/.test(v) || /^https:\/\/[^\s]+$/.test(v) || /^(mailto|tel):\S+$/.test(v),
    {
      message: 'Use a page path like /shop, or a full https:// link.',
    },
  );

/** Store images come from Cloudinary (the storefront optimises only that host) or /brand/. */
export const contentImageSchema = z
  .string()
  .trim()
  .max(500)
  .refine(
    (v) =>
      /^https:\/\/res\.cloudinary\.com\/[^\s]+$/.test(v) ||
      /^\/brand\/[\w./-]+\.(png|jpe?g|webp|avif|svg)$/i.test(v),
    { message: 'Upload the image, or paste a res.cloudinary.com link.' },
  );

export const linkSchema = z.object({ label: required(40), href: hrefSchema });
export type ContentLink = z.infer<typeof linkSchema>;

/** Headings: plain words, the one script word (or short phrase), then optional plain words. */
export const headingSchema = z.object({
  before: text(60),
  script: required(30, 'Add the script word.'),
  after: text(60),
});
export type ContentHeading = z.infer<typeof headingSchema>;

export const contentSlugSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { message: 'Pick one from the list.' });

export const CONTENT_TONES = ['blush', 't2', 't3', 't4', 'dark'] as const;
export type ContentTone = (typeof CONTENT_TONES)[number];

/** A Cloudinary video link (…/video/upload/…); videos never autoplay on the shop. */
export const contentVideoSchema = z
  .string()
  .trim()
  .max(500)
  .refine((v) => /^https:\/\/res\.cloudinary\.com\/[^\s]+\/video\/upload\/[^\s]+$/.test(v), {
    message: 'Upload the video, or paste a res.cloudinary.com video link.',
  });

export const h = (before: string, script: string, after = ''): ContentHeading => ({
  before,
  script,
  after,
});
