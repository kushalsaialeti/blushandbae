/**
 * Admin uploads: check the file, compress photos in the browser, send it straight to Cloudinary
 * with a signature from the API (the API never sees the bytes), then add it to the media library
 * (the API checks with Cloudinary that the file is really there).
 */
import {
  MEDIA_ACCEPT,
  MEDIA_EXTENSIONS,
  MEDIA_LIMITS,
  type AdminMediaAsset,
  type MediaFolder,
  type MediaKind,
  type MediaSignature,
} from '@bb/shared';
import { api, ClientApiError } from './api';
import { compressImage } from './compress-image';

export type { MediaFolder };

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

/**
 * The `accept` attribute for a file input. `image/*` first, so phones offer the camera as well as
 * the gallery; anything we can't use is turned away by rejectReason.
 */
export function acceptAttribute(kind: MediaKind): string {
  return [
    ...(kind === 'image' ? ['image/*'] : []),
    ...MEDIA_ACCEPT[kind],
    ...MEDIA_EXTENSIONS[kind].map((e) => `.${e}`),
  ].join(',');
}

interface Uploaded {
  url: string;
  publicId: string;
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
): Promise<Uploaded> {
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
        typeof body.secure_url === 'string' &&
        'public_id' in body &&
        typeof body.public_id === 'string'
      ) {
        resolve({ url: body.secure_url, publicId: body.public_id });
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

export interface UploadResult {
  url: string;
  /** The library entry, or null if it couldn't be added (the upload itself still worked). */
  asset: AdminMediaAsset | null;
  libraryError: string | null;
}

/** Compresses (photos), uploads, adds the file to the media library and returns its link. */
export async function uploadMedia(
  file: File,
  kind: MediaKind,
  folder: MediaFolder,
  onProgress: (p: UploadProgress) => void,
): Promise<UploadResult> {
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
  const sig = await api.post<MediaSignature>('/admin/media/sign', { folder, kind });
  const sent = await send(ready, sig, (fraction) => {
    onProgress({ phase: 'uploading', fraction });
  });
  try {
    const r = await api.post<{ asset: AdminMediaAsset }>('/admin/media', {
      publicId: sent.publicId,
      kind,
      name: file.name.slice(0, 200),
    });
    return { url: sent.url, asset: r.asset, libraryError: null };
  } catch (err: unknown) {
    // The photo is uploaded and usable; the library picks it up once it's used.
    return {
      url: sent.url,
      asset: null,
      libraryError: err instanceof ClientApiError ? err.message : 'It wasn’t added to the library.',
    };
  }
}
