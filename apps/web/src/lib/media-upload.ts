/**
 * Admin uploads: check the file, compress photos in the browser, then send it straight to
 * Cloudinary with a signature from the API (the API never sees the bytes).
 */
import {
  MEDIA_ACCEPT,
  MEDIA_EXTENSIONS,
  MEDIA_LIMITS,
  type MediaKind,
  type MediaSignature,
} from '@bb/shared';
import { api } from './api';
import { compressImage } from './compress-image';

export type MediaFolder = 'products' | 'categories' | 'collections' | 'gift-boxes' | 'content';

const MB = 1024 * 1024;
const mb = (bytes: number) => `${Math.round(bytes / MB)} MB`;

function extension(name: string): string {
  return /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? '';
}

/** Whether a dropped or picked file is the right kind (by MIME type, or extension if missing). */
export function acceptsFile(file: Pick<File, 'name' | 'type'>, kind: MediaKind): boolean {
  if (file.type && MEDIA_ACCEPT[kind].includes(file.type)) return true;
  return MEDIA_EXTENSIONS[kind].includes(extension(file.name));
}

/** The reason a file can't be uploaded before any work starts, or null. */
export function rejectReason(file: Pick<File, 'name' | 'type' | 'size'>, kind: MediaKind) {
  if (!acceptsFile(file, kind)) {
    return kind === 'image'
      ? `${file.name} isn’t a photo we can use (JPG, PNG, WebP, AVIF, HEIC or GIF).`
      : `${file.name} isn’t a video we can use (MP4, MOV or WebM).`;
  }
  const limit = kind === 'image' ? MEDIA_LIMITS.imagePickBytes : MEDIA_LIMITS.videoBytes;
  if (file.size > limit) return `${file.name} is over ${mb(limit)}.`;
  return null;
}

/** The `accept` attribute for a file input. */
export function acceptAttribute(kind: MediaKind): string {
  return [...MEDIA_ACCEPT[kind], ...MEDIA_EXTENSIONS[kind].map((e) => `.${e}`)].join(',');
}

export interface UploadProgress {
  phase: 'compressing' | 'uploading';
  /** 0–1 while uploading. */
  fraction: number;
}

function send(
  file: File,
  sig: MediaSignature,
  onProgress: (fraction: number) => void,
): Promise<string> {
  const form = new FormData();
  form.append('file', file);
  form.append('api_key', sig.apiKey);
  form.append('timestamp', String(sig.timestamp));
  form.append('signature', sig.signature);
  form.append('folder', sig.folder);
  form.append('allowed_formats', sig.allowedFormats);
  // XMLHttpRequest, not fetch: it reports upload progress.
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `https://api.cloudinary.com/v1_1/${sig.cloudName}/${sig.resourceType}/upload`);
    xhr.responseType = 'json';
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onerror = () => {
      reject(new Error(`${file.name} didn’t upload. Check the connection and try again.`));
    };
    xhr.onload = () => {
      const body: unknown = xhr.response;
      if (
        xhr.status >= 200 &&
        xhr.status < 300 &&
        typeof body === 'object' &&
        body !== null &&
        'secure_url' in body &&
        typeof body.secure_url === 'string'
      ) {
        resolve(body.secure_url);
        return;
      }
      const detail =
        typeof body === 'object' &&
        body !== null &&
        'error' in body &&
        typeof body.error === 'object' &&
        body.error !== null &&
        'message' in body.error &&
        typeof body.error.message === 'string'
          ? ` (${body.error.message})`
          : '';
      reject(new Error(`${file.name} didn’t upload${detail}. Please try again.`));
    };
    xhr.send(form);
  });
}

/** Compresses (photos), uploads and returns the Cloudinary https link. */
export async function uploadMedia(
  file: File,
  kind: MediaKind,
  folder: MediaFolder,
  onProgress: (p: UploadProgress) => void,
): Promise<string> {
  const reason = rejectReason(file, kind);
  if (reason) throw new Error(reason);
  let ready = file;
  if (kind === 'image') {
    onProgress({ phase: 'compressing', fraction: 0 });
    ready = await compressImage(file);
    if (ready.size > MEDIA_LIMITS.imageUploadBytes) {
      throw new Error(
        `${file.name} is still over ${mb(MEDIA_LIMITS.imageUploadBytes)} after compressing. Please export it as a JPG and try again.`,
      );
    }
  }
  onProgress({ phase: 'uploading', fraction: 0 });
  // Content editors sign through the content area (they may not manage products).
  const sig = await api.post<MediaSignature>(
    folder === 'content' ? '/admin/content/media/sign' : '/admin/media/sign',
    { folder, kind },
  );
  return send(ready, sig, (fraction) => {
    onProgress({ phase: 'uploading', fraction });
  });
}
