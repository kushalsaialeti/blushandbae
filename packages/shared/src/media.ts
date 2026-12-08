/**
 * Media rules shared by the API (upload signatures, saved links) and the admin (drag-and-drop
 * uploads). Photos are compressed in the browser before upload; the storefront then asks
 * Cloudinary for the best format each browser supports (AVIF, WebP, JPEG) at the size it shows.
 */

/** Formats a signed photo upload accepts. No SVG: it can carry scripts. */
export const IMAGE_UPLOAD_FORMATS = ['jpg', 'png', 'webp', 'avif', 'heic', 'gif'] as const;
/** Formats a signed video upload accepts (phones record MP4 or MOV). */
export const VIDEO_UPLOAD_FORMATS = ['mp4', 'mov', 'webm'] as const;

export const MEDIA_KINDS = ['image', 'video'] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

/** MIME types the admin's file picker and drop zone accept, per kind. */
export const MEDIA_ACCEPT: Record<MediaKind, readonly string[]> = {
  image: [
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/avif',
    'image/heic',
    'image/heif',
    'image/gif',
  ],
  video: ['video/mp4', 'video/quicktime', 'video/webm'],
};

/** File extensions for the same formats (some systems send HEIC/MOV with an empty MIME type). */
export const MEDIA_EXTENSIONS: Record<MediaKind, readonly string[]> = {
  image: ['jpg', 'jpeg', 'png', 'webp', 'avif', 'heic', 'heif', 'gif'],
  video: ['mp4', 'mov', 'webm'],
};

const MB = 1024 * 1024;
export const MEDIA_LIMITS = {
  /** Largest photo the admin accepts; it is compressed in the browser before upload. */
  imagePickBytes: 25 * MB,
  /** Largest photo Cloudinary's free plan stores, after compression. */
  imageUploadBytes: 10 * MB,
  /** Largest video Cloudinary's free plan stores (videos are not compressed in the browser). */
  videoBytes: 100 * MB,
  /** Videos per product. */
  productVideos: 3,
} as const;

/** True for a Cloudinary video link (…/video/upload/…). */
export function isCloudinaryVideoUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return (
      u.protocol === 'https:' &&
      u.hostname === 'res.cloudinary.com' &&
      u.pathname.includes('/video/upload/')
    );
  } catch {
    return false;
  }
}

// ---------- media library ----------

/** Where an upload is filed (a Cloudinary folder under blushandbae/). */
export const MEDIA_FOLDERS = [
  'products',
  'categories',
  'collections',
  'gift-boxes',
  'content',
  'library',
] as const;
export type MediaFolder = (typeof MEDIA_FOLDERS)[number];

export const MEDIA_FOLDER_LABELS: Readonly<Record<MediaFolder, string>> = {
  products: 'products',
  categories: 'categories',
  collections: 'collections',
  'gift-boxes': 'gift boxes',
  content: 'website content',
  library: 'library',
};

/** The permission an upload into each folder needs ('library': products or content). */
export const MEDIA_FOLDER_NEEDS: Readonly<Record<MediaFolder, 'products' | 'content' | null>> = {
  products: 'products',
  categories: 'products',
  collections: 'products',
  'gift-boxes': 'products',
  content: 'content',
  library: null,
};

export const isMediaFolder = (v: string): v is MediaFolder =>
  (MEDIA_FOLDERS as readonly string[]).includes(v);

/**
 * The part of a photo kept in view when it's cropped (object-fit: cover), as percentages from
 * the left and top. It travels with the link as `#fp=x,y`, so every place that shows the photo
 * crops it the same way without looking anything up.
 */
export interface FocalPoint {
  x: number;
  y: number;
}

const FOCAL = /#fp=(\d{1,3}),(\d{1,3})$/;

/** The link without its `#…` part: the same file whatever its focal point. */
export function mediaBaseUrl(url: string): string {
  const i = url.indexOf('#');
  return i === -1 ? url : url.slice(0, i);
}

export function focalPointOf(url: string): FocalPoint | null {
  const m = FOCAL.exec(url);
  if (!m) return null;
  const x = Number(m[1]);
  const y = Number(m[2]);
  return x <= 100 && y <= 100 ? { x, y } : null;
}

/** The link with this focal point (none, or the centre, = the plain link). */
export function withFocalPoint(url: string, focal: FocalPoint | null): string {
  const base = mediaBaseUrl(url);
  if (!focal || (focal.x === 50 && focal.y === 50)) return base;
  const clamp = (n: number) => Math.min(100, Math.max(0, Math.round(n)));
  return `${base}#fp=${String(clamp(focal.x))},${String(clamp(focal.y))}`;
}

/** CSS object-position for a link (undefined when it has no focal point). */
export function focalPosition(url: string): string | undefined {
  const f = focalPointOf(url);
  return f ? `${String(f.x)}% ${String(f.y)}%` : undefined;
}
