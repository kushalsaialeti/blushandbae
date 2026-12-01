/**
 * Store images live on the shop's own Cloudinary account. A link to any other account (anyone can
 * open a free one) is refused, so nobody can point the shop at pictures they control.
 */
import { IMAGE_UPLOAD_FORMATS, type MediaKind, VIDEO_UPLOAD_FORMATS } from '@bb/shared';
import { HttpError } from './http';

/** Formats a signed upload accepts, per kind (no SVG: it can carry scripts). */
export const ALLOWED_UPLOAD_FORMATS: Record<MediaKind, string> = {
  image: IMAGE_UPLOAD_FORMATS.join(','),
  video: VIDEO_UPLOAD_FORMATS.join(','),
};

const HOST = 'res.cloudinary.com';

/**
 * True for an https link on res.cloudinary.com, and, once CLOUDINARY_CLOUD_NAME is set, only
 * under that account's path (res.cloudinary.com/<cloud name>/…).
 */
export function isOwnImageUrl(url: string, cloudName: string | undefined): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' || u.hostname !== HOST) return false;
  return cloudName ? u.pathname.startsWith(`/${cloudName}/`) : true;
}

/** The first Cloudinary link anywhere in `value` that isn't the shop's own account, if any. */
export function foreignCloudinaryUrl(value: unknown, cloudName: string | undefined): string | null {
  if (typeof value === 'string') {
    return value.includes(HOST) && !isOwnImageUrl(value.trim(), cloudName) ? value : null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = foreignCloudinaryUrl(item, cloudName);
      if (hit) return hit;
    }
    return null;
  }
  if (typeof value === 'object' && value !== null) {
    return foreignCloudinaryUrl(Object.values(value), cloudName);
  }
  return null;
}

/** The shop's own Cloudinary video link (…/<cloud name>/video/upload/…). */
export function isOwnVideoUrl(url: string, cloudName: string | undefined): boolean {
  return isOwnImageUrl(url, cloudName) && new URL(url).pathname.includes('/video/upload/');
}

export const foreignImageError = (field: string) =>
  new HttpError(400, 'validation', 'Images must be uploaded to the shop’s Cloudinary account.', {
    [field]: ['Images must be uploaded to the shop’s Cloudinary account.'],
  });
