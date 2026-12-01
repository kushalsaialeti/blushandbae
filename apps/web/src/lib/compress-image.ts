/**
 * Shrinks a photo in the browser before upload, without visible loss: big photos are scaled to
 * at most 2880 px on the long side (sharp on a full-width 1440 px screen at 2×) and re-encoded as
 * WebP at quality 0.92. Small files that already fit are uploaded untouched (re-encoding them
 * would only cost quality), and a result that isn't smaller is thrown away. GIFs (may be
 * animated) and anything the browser can't decode (HEIC outside Safari) go up as they are;
 * Cloudinary reads those itself.
 */

export const COMPRESSION = {
  /** Longest side kept, in pixels. */
  maxEdge: 2880,
  /** WebP quality: visually lossless for photos. */
  quality: 0.92,
  /** Files under this size that also fit `maxEdge` are uploaded untouched. */
  skipBelowBytes: 1.5 * 1024 * 1024,
} as const;

/** The size a photo is scaled to so its long side fits `maxEdge` (never enlarged). */
export function fitWithin(
  width: number,
  height: number,
  maxEdge: number = COMPRESSION.maxEdge,
): { width: number; height: number } {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** Whether a decoded photo is worth re-encoding. */
export function shouldCompress(bytes: number, width: number, height: number): boolean {
  return bytes >= COMPRESSION.skipBelowBytes || Math.max(width, height) > COMPRESSION.maxEdge;
}

/** GIFs may be animated; a canvas would keep only the first frame. */
function keepAsIs(file: File): boolean {
  return file.type === 'image/gif' || /\.gif$/i.test(file.name);
}

async function encode(
  bitmap: ImageBitmap,
  width: number,
  height: number,
  type: string,
): Promise<Blob | null> {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, width, height);
    return canvas.convertToBlob({ type, quality: COMPRESSION.quality });
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, width, height);
  return new Promise((resolve) => {
    canvas.toBlob(resolve, type, COMPRESSION.quality);
  });
}

/** The compressed photo, or the original when compressing wouldn't help. */
export async function compressImage(file: File): Promise<File> {
  if (keepAsIs(file) || typeof createImageBitmap === 'undefined') return file;
  let bitmap: ImageBitmap;
  try {
    // Honour the camera's rotation flag, which re-encoding would otherwise drop.
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return file; // the browser can't decode it (e.g. HEIC); Cloudinary will
  }
  try {
    if (!shouldCompress(file.size, bitmap.width, bitmap.height)) return file;
    const size = fitWithin(bitmap.width, bitmap.height);
    const blob = await encode(bitmap, size.width, size.height, 'image/webp');
    // Browsers without a WebP encoder hand back PNG; that is rarely smaller, so keep the original.
    if (blob?.type !== 'image/webp' || blob.size >= file.size) return file;
    const name = `${file.name.replace(/\.[^.]+$/, '') || 'photo'}.webp`;
    return new File([blob], name, { type: 'image/webp', lastModified: file.lastModified });
  } catch {
    return file;
  } finally {
    bitmap.close();
  }
}
