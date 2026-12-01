/**
 * Delivery links for the shop's Cloudinary media. Cloudinary's CDN converts on the fly and
 * caches each version, so the storefront never ships the uploaded original:
 *
 * - photos: `f_auto` sends AVIF or WebP to browsers that take them (JPEG/PNG otherwise),
 *   `q_auto:good` picks the smallest file that still looks the same, `c_limit,w_N` resizes to
 *   the width next/image asks for (never upscaling);
 * - videos: VP9 WebM first, H.264 MP4 for browsers without VP9, both `q_auto` and capped at
 *   1080 px wide; a still from the first frame is the poster, so nothing heavy loads until play.
 */

const UPLOAD = /^(https:\/\/res\.cloudinary\.com\/[^/?#]+\/(image|video)\/upload\/)([^?#]+)/;

interface Parts {
  base: string;
  kind: 'image' | 'video';
  rest: string;
}

function parts(src: string): Parts | null {
  const m = UPLOAD.exec(src);
  if (!m?.[1] || !m[3]) return null;
  return { base: m[1], kind: m[2] === 'video' ? 'video' : 'image', rest: m[3] };
}

/** True for a Cloudinary photo link next/image should resize through Cloudinary. */
export function isCloudinaryImage(src: string): boolean {
  return parts(src)?.kind === 'image';
}

/** A resized photo in the browser's best format. Other links come back unchanged. */
export function cloudinaryImageUrl(src: string, width: number): string {
  const p = parts(src);
  if (p?.kind !== 'image') return src;
  return `${p.base}f_auto,q_auto:good,c_limit,w_${Math.round(width)}/${p.rest}`;
}

/** The public ID path without its file extension (keeps any version and folders). */
function withoutExtension(rest: string): string {
  return rest.replace(/\.[a-z0-9]+$/i, '');
}

export interface VideoSource {
  src: string;
  type: string;
}

/** WebM (VP9) then MP4 (H.264): the browser plays the first it supports. */
export function cloudinaryVideoSources(src: string, width = 1080): VideoSource[] {
  const p = parts(src);
  if (p?.kind !== 'video') return [{ src, type: 'video/mp4' }];
  const id = withoutExtension(p.rest);
  const size = `q_auto,c_limit,w_${width}`;
  return [
    { src: `${p.base}${size},vc_vp9/${id}.webm`, type: 'video/webm' },
    { src: `${p.base}${size},vc_h264/${id}.mp4`, type: 'video/mp4' },
  ];
}

/** A still of the video's first frame, in the browser's best image format. */
export function cloudinaryVideoPoster(src: string, width = 960): string | undefined {
  const p = parts(src);
  if (p?.kind !== 'video') return undefined;
  return `${p.base}so_0,f_auto,q_auto:good,c_limit,w_${width}/${withoutExtension(p.rest)}.jpg`;
}
