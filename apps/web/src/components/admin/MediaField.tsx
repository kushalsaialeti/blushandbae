'use client';

import { isCloudinaryVideoUrl, type MediaKind } from '@bb/shared';
import { ArrowDown, ArrowUp, ImageUp, Play, X } from 'lucide-react';
import NextImage from 'next/image';
import { useEffect, useId, useRef, useState, type DragEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import Image from '@/components/ui/Image';
import { ClientApiError } from '@/lib/api';
import { cloudinaryVideoPoster } from '@/lib/cloudinary';
import { cn } from '@/lib/cn';
import { acceptAttribute, rejectReason, uploadMedia, type MediaFolder } from '@/lib/media-upload';
import { MediaPicker } from './media/MediaPicker';

/** Uploads running at once; the rest wait their turn. */
const PARALLEL = 3;

/** Links the storefront can show: Cloudinary photos, or Cloudinary videos for a video field. */
function isUsableLink(url: string, kind: MediaKind): boolean {
  if (kind === 'video') return isCloudinaryVideoUrl(url);
  try {
    const u = new URL(url);
    return (
      u.protocol === 'https:' &&
      u.hostname === 'res.cloudinary.com' &&
      u.pathname.includes('/image/upload/')
    );
  } catch {
    return false;
  }
}

interface Job {
  id: string;
  name: string;
  phase: 'waiting' | 'compressing' | 'uploading' | 'failed';
  fraction: number;
  error?: string;
}

const messageOf = (err: unknown) =>
  err instanceof ClientApiError || err instanceof Error ? err.message : 'Upload failed.';

/**
 * Photos or videos: drag files onto the box (or pick them), several at once. Photos are
 * compressed in the browser first; every file shows its own progress, finished ones are added in
 * the order they were picked, and a failed one doesn't stop the rest. A Cloudinary link can be
 * pasted instead. `max` 1 = a single hero image.
 */
export function MediaField({
  label,
  folder,
  value,
  onChange,
  max = 12,
  kind = 'image',
  library = true,
  allowLinks = true,
}: {
  label: string;
  folder: MediaFolder;
  value: string[];
  onChange: (urls: string[]) => void;
  max?: number;
  kind?: MediaKind;
  /** Offer "choose from the library" (off on the library page itself). */
  library?: boolean;
  /** Offer pasting a Cloudinary link. */
  allowLinks?: boolean;
}) {
  const id = useId();
  const [link, setLink] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [over, setOver] = useState(false);
  const [picking, setPicking] = useState(false);
  const dragDepth = useRef(0);
  // The newest list, including uploads finished since the parent last re-rendered.
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);

  const noun = kind === 'video' ? 'video' : 'photo';
  const full = value.length >= max;
  const single = max === 1;

  const commit = (next: string[]) => {
    latest.current = next;
    onChange(next);
  };
  const move = (i: number, d: -1 | 1) => {
    const next = [...value];
    const a = next[i];
    const b = next[i + d];
    if (a === undefined || b === undefined) return;
    next[i] = b;
    next[i + d] = a;
    commit(next);
  };
  const patchJob = (jobId: string, patch: Partial<Job>) => {
    setJobs((list) => list.map((j) => (j.id === jobId ? { ...j, ...patch } : j)));
  };

  const start = (picked: File[]) => {
    if (!picked.length) return;
    setError(null);
    const problems: string[] = [];
    const usable = picked.filter((f) => {
      const reason = rejectReason(f, kind);
      if (reason) problems.push(reason);
      return !reason;
    });
    const room = single ? 1 : Math.max(0, max - latest.current.length);
    const files = usable.slice(0, room);
    if (usable.length > files.length) {
      problems.push(
        room === 0
          ? `This holds ${max} ${noun}s; remove one to add another.`
          : `Only ${max} ${noun}s fit; ${usable.length - files.length} were left out.`,
      );
    }
    if (problems.length) setError(problems.join(' '));
    if (!files.length) return;

    const batch: Job[] = files.map((f, i) => ({
      id: `${Date.now()}-${i}-${f.name}`,
      name: f.name,
      phase: 'waiting',
      fraction: 0,
    }));
    setJobs((list) => [...list.filter((j) => j.phase !== 'failed'), ...batch]);

    // Results land in pick order: a photo is added once every one before it has finished.
    const results: (string | null | undefined)[] = files.map(() => undefined);
    let flushed = 0;
    const flush = () => {
      const ready: string[] = [];
      while (flushed < results.length && results[flushed] !== undefined) {
        const url = results[flushed];
        if (url) ready.push(url);
        flushed += 1;
      }
      if (!ready.length) return;
      commit(single ? ready.slice(-1) : [...latest.current, ...ready].slice(0, max));
    };

    let nextIndex = 0;
    const worker = async () => {
      while (nextIndex < files.length) {
        const i = nextIndex++;
        const file = files[i];
        const job = batch[i];
        if (!file || !job) continue;
        try {
          const { url } = await uploadMedia(file, kind, folder, (p) => {
            patchJob(job.id, { phase: p.phase, fraction: p.fraction });
          });
          results[i] = url;
          setJobs((list) => list.filter((j) => j.id !== job.id));
        } catch (err: unknown) {
          results[i] = null;
          patchJob(job.id, { phase: 'failed', error: messageOf(err) });
        }
        flush();
      }
    };
    for (let w = 0; w < Math.min(PARALLEL, files.length); w++) void worker();
  };

  const filesOf = (e: DragEvent) => Array.from(e.dataTransfer.files);
  const dragHandlers = {
    onDragEnter: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes('Files')) return;
      e.preventDefault();
      dragDepth.current += 1;
      setOver(true);
    },
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes('Files')) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    },
    onDragLeave: () => {
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setOver(false);
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      dragDepth.current = 0;
      setOver(false);
      start(filesOf(e));
    },
  };

  const pending = jobs.filter((j) => j.phase !== 'failed').length;
  const status = pending
    ? `Uploading ${pending} ${noun}${pending === 1 ? '' : 's'}…`
    : jobs.length
      ? `${jobs.length} ${noun}${jobs.length === 1 ? '' : 's'} didn’t upload.`
      : '';

  return (
    <fieldset className="m-0 border-0 p-0">
      <legend className="field-label p-0">{label}</legend>
      {value.length ? (
        <ul className="m-0 mb-3 flex list-none flex-wrap gap-3 p-0">
          {value.map((url, i) => (
            <li key={url} className="relative w-[112px]">
              <span className="relative block aspect-[4/5] overflow-hidden rounded-[12px] bg-blush">
                {kind === 'video' ? (
                  <>
                    <NextImage
                      src={cloudinaryVideoPoster(url, 240) ?? url}
                      alt={`${label} ${i + 1}`}
                      fill
                      sizes="112px"
                      className="object-cover"
                      unoptimized
                    />
                    <span className="absolute inset-0 grid place-items-center" aria-hidden>
                      <span className="grid size-9 place-items-center rounded-pill bg-paper/85 text-ink">
                        <Play size={16} strokeWidth={1.6} />
                      </span>
                    </span>
                  </>
                ) : (
                  <Image
                    src={url}
                    alt={`${label} ${i + 1}`}
                    fill
                    sizes="112px"
                    className="object-cover"
                  />
                )}
              </span>
              <span className="mt-1 flex justify-between">
                {!single ? (
                  <>
                    <button
                      type="button"
                      className="ico size-8"
                      aria-label={`Move ${noun} ${i + 1} earlier`}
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
                      aria-label={`Move ${noun} ${i + 1} later`}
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
                  aria-label={`Remove ${noun} ${i + 1}`}
                  onClick={() => {
                    commit(value.filter((_, k) => k !== i));
                  }}
                >
                  <X aria-hidden size={14} />
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      {!full || single ? (
        <div
          {...dragHandlers}
          className={cn(
            'flex flex-col items-center gap-2 rounded-[18px] border-2 border-dashed px-5 py-6 text-center transition-colors duration-150',
            over ? 'border-rose bg-blush' : 'border-line bg-paper',
          )}
        >
          <ImageUp aria-hidden size={28} strokeWidth={1.6} className="text-cocoa-700" />
          <p className="m-0 text-[14px] text-ink">
            {over ? `drop to upload` : `drag ${single ? `a ${noun}` : `${noun}s`} here, or`}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <label htmlFor={`${id}-file`} className="btn btn-line btn-sm cursor-pointer">
              {single ? `choose a ${noun}` : `choose ${noun}s`}
              <input
                id={`${id}-file`}
                type="file"
                accept={acceptAttribute(kind)}
                multiple={!single}
                className="sr-only"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  e.target.value = '';
                  start(files);
                }}
              />
            </label>
            {library ? (
              <Button
                type="button"
                variant="line"
                size="sm"
                onClick={() => {
                  setPicking(true);
                }}
              >
                choose from the library
              </Button>
            ) : null}
          </div>
          <p className="m-0 text-[12px] text-cocoa-700">
            {kind === 'video'
              ? 'MP4, MOV or WebM, up to 100 MB each.'
              : 'JPG, PNG, WebP, AVIF, HEIC or GIF, up to 25 MB each. Big photos are compressed before upload.'}
            {!single ? ` ${value.length} of ${max} added.` : ''}
          </p>
        </div>
      ) : (
        <p className="m-0 text-[13px] text-cocoa-700">
          {value.length} of {max} {noun}s added. Remove one to add another.
        </p>
      )}

      {jobs.length ? (
        <ul className="m-0 mt-3 flex list-none flex-col gap-2 p-0">
          {jobs.map((j) => (
            <li key={j.id} className="text-[13px]">
              <span className="flex justify-between gap-3">
                <span className="truncate">{j.name}</span>
                <span className={j.phase === 'failed' ? 'text-rose' : 'text-cocoa-700'}>
                  {j.phase === 'waiting'
                    ? 'waiting'
                    : j.phase === 'compressing'
                      ? 'compressing'
                      : j.phase === 'uploading'
                        ? `${Math.round(j.fraction * 100)}%`
                        : 'failed'}
                </span>
              </span>
              {j.phase === 'failed' ? (
                <span className="field-error block">{j.error}</span>
              ) : (
                <span
                  role="progressbar"
                  aria-label={`${j.name} upload`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(j.fraction * 100)}
                  className="mt-1 block h-1 overflow-hidden rounded-pill bg-blush"
                >
                  <span
                    className="block h-full origin-left bg-rose transition-transform duration-200"
                    style={{ transform: `scaleX(${j.phase === 'uploading' ? j.fraction : 0})` }}
                  />
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="sr-only" aria-live="polite">
        {status}
      </p>

      {library ? (
        <MediaPicker
          open={picking}
          onOpenChange={setPicking}
          kind={kind}
          max={single ? 1 : Math.max(1, max - value.length)}
          onPick={(assets) => {
            const urls = assets.map((a) => a.url).filter((u) => !latest.current.includes(u));
            commit(single ? urls.slice(0, 1) : [...latest.current, ...urls].slice(0, max));
          }}
        />
      ) : null}

      {allowLinks && (!full || single) ? (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <Input
            id={`${id}-link`}
            label={
              kind === 'video'
                ? 'or paste a Cloudinary video link'
                : 'or paste a Cloudinary image link'
            }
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
              if (!isUsableLink(url, kind)) {
                setError(
                  kind === 'video'
                    ? 'Paste a Cloudinary video link (https://res.cloudinary.com/…/video/upload/…).'
                    : 'Paste a Cloudinary image link (https://res.cloudinary.com/…/image/upload/…).',
                );
                return;
              }
              setError(null);
              commit(single ? [url] : [...value, url].slice(0, max));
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
