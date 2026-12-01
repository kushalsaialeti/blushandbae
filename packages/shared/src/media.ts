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
