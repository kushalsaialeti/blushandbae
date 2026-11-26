'use client';

import type { MediaSignature } from '@bb/shared';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import Image from 'next/image';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { api, ClientApiError } from '@/lib/api';

type Folder = 'products' | 'categories' | 'collections' | 'gift-boxes' | 'content';

/** Cloudinary's free plan stops at 10 MB per image; say so before uploading. */
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const UPLOAD_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Signed upload straight from the browser to Cloudinary; returns the https URL. */
async function upload(file: File, folder: Folder): Promise<string> {
  if (!UPLOAD_TYPES.includes(file.type)) {
    throw new Error(`${file.name} isn’t a JPG, PNG or WebP photo.`);
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(`${file.name} is over 10 MB. Please make it smaller and try again.`);
  }
  // Content editors sign through the content area (they may not manage products).
  const sig = await api.post<MediaSignature>(
    folder === 'content' ? '/admin/content/media/sign' : '/admin/media/sign',
    { folder },
  );
  const form = new FormData();
  form.append('file', file);
  form.append('api_key', sig.apiKey);
  form.append('timestamp', String(sig.timestamp));
  form.append('signature', sig.signature);
  form.append('folder', sig.folder);
  form.append('allowed_formats', sig.allowedFormats);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${sig.cloudName}/image/upload`, {
    method: 'POST',
    body: form,
  });
  const body: unknown = await res.json().catch(() => null);
  if (
    !res.ok ||
    typeof body !== 'object' ||
    body === null ||
    !('secure_url' in body) ||
    typeof body.secure_url !== 'string'
  ) {
    throw new Error('The upload didn’t finish. Please try again.');
  }
  return body.secure_url;
}

/** The storefront optimises images from Cloudinary only (next.config remotePatterns). */
function isCloudinary(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname === 'res.cloudinary.com';
  } catch {
    return false;
  }
}

/** Images with upload, "paste a link", reorder and remove. `max` 1 = a single hero image. */
export function MediaField({
  label,
  folder,
  value,
  onChange,
  max = 12,
}: {
  label: string;
  folder: Folder;
  value: string[];
  onChange: (urls: string[]) => void;
  max?: number;
}) {
  const id = useId();
  const [link, setLink] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const full = value.length >= max;

  const add = (url: string) => {
    onChange(max === 1 ? [url] : [...value, url].slice(0, max));
  };
  const move = (i: number, d: -1 | 1) => {
    const next = [...value];
    const j = i + d;
    const a = next[i];
    const b = next[j];
    if (a === undefined || b === undefined) return;
    next[i] = b;
    next[j] = a;
    onChange(next);
  };

  return (
    <fieldset className="m-0 border-0 p-0">
      <legend className="field-label p-0">{label}</legend>
      {value.length ? (
        <ul className="m-0 mb-3 flex list-none flex-wrap gap-3 p-0">
          {value.map((url, i) => (
            <li key={url} className="relative w-[112px]">
              <span className="relative block aspect-[4/5] overflow-hidden rounded-[12px] bg-blush">
                <Image
                  src={url}
                  alt={`${label} ${i + 1}`}
                  fill
                  sizes="112px"
                  className="object-cover"
                  unoptimized
                />
              </span>
              <span className="mt-1 flex justify-between">
                {max > 1 ? (
                  <>
                    <button
                      type="button"
                      className="ico size-8"
                      aria-label={`Move image ${i + 1} earlier`}
                      disabled={i === 0}
                      onClick={() => {
                        move(i, -1);
                      }}
                    >
                      <ArrowUp aria-hidden size={14} />
                    </button>
                    <button
                      type="button"
                      className="ico size-8"
                      aria-label={`Move image ${i + 1} later`}
                      disabled={i === value.length - 1}
                      onClick={() => {
                        move(i, 1);
                      }}
                    >
                      <ArrowDown aria-hidden size={14} />
                    </button>
                  </>
                ) : null}
                <button
                  type="button"
                  className="ico size-8"
                  aria-label={`Remove image ${i + 1}`}
                  onClick={() => {
                    onChange(value.filter((_, k) => k !== i));
                  }}
                >
                  <X aria-hidden size={14} />
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {max > 1 ? (
        <p className="m-0 mb-2 text-[13px] text-cocoa-700">
          {value.length} of {max} photos. Pick several files at once if you like.
        </p>
      ) : null}
      {!full || max === 1 ? (
        <div className="flex flex-wrap items-end gap-3">
          <label htmlFor={`${id}-file`} className="btn btn-line btn-sm cursor-pointer">
            {busy ? 'uploading…' : max === 1 ? 'upload a photo' : 'upload photos'}
            <input
              id={`${id}-file`}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple={max > 1}
              className="sr-only"
              disabled={busy}
              onChange={(e) => {
                const room = max === 1 ? 1 : max - value.length;
                const files = Array.from(e.target.files ?? []).slice(0, room);
                const skipped = (e.target.files?.length ?? 0) - files.length;
                e.target.value = '';
                if (!files.length) return;
                setBusy(true);
                setError(null);
                // One at a time, in the order picked; each finished photo is kept even if a later
                // one fails.
                void (async () => {
                  let urls = max === 1 ? [] : [...value];
                  try {
                    for (const file of files) {
                      const url = await upload(file, folder);
                      urls = max === 1 ? [url] : [...urls, url].slice(0, max);
                      onChange(urls);
                    }
                    if (skipped > 0) {
                      setError(`Only ${max} photos fit; ${skipped} were left out.`);
                    }
                  } catch (err: unknown) {
                    setError(
                      err instanceof ClientApiError || err instanceof Error
                        ? err.message
                        : 'Upload failed.',
                    );
                  } finally {
                    setBusy(false);
                  }
                })();
              }}
            />
          </label>
          <span className="text-[13px] text-cocoa-700">or</span>
          <Input
            id={`${id}-link`}
            label="Cloudinary image link"
            wrapperClassName="min-w-[240px] flex-1"
            value={link}
            onChange={(e) => {
              setLink(e.target.value);
            }}
          />
          <Button
            type="button"
            variant="line"
            size="sm"
            onClick={() => {
              const url = link.trim();
              if (!isCloudinary(url)) {
                setError('Paste a Cloudinary link (https://res.cloudinary.com/…).');
                return;
              }
              setError(null);
              add(url);
              setLink('');
            }}
          >
            add link
          </Button>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="field-error">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
