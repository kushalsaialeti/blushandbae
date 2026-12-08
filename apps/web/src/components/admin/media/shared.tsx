'use client';

import {
  MEDIA_FOLDER_LABELS,
  MEDIA_FOLDER_NEEDS,
  MEDIA_FOLDERS,
  type AdminMe,
  type AdminMediaAsset,
  type MediaFolder,
  type MediaKind,
} from '@bb/shared';
import { Play } from 'lucide-react';
import NextImage from 'next/image';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Field';
import Image from '@/components/ui/Image';
import { Select } from '@/components/ui/Select';
import { can } from '@/lib/admin-session';
import { cloudinaryVideoPoster } from '@/lib/cloudinary';

export const USAGE_LABELS = { all: 'used or not', used: 'in use', unused: 'not used' } as const;
export type UsageFilter = keyof typeof USAGE_LABELS;

export interface MediaFilters {
  q: string;
  folder: MediaFolder | 'all';
  kind: MediaKind | 'all';
  usage: UsageFilter;
  tag: string;
  deleted: boolean;
  page: number;
}

export const NO_FILTERS: MediaFilters = {
  q: '',
  folder: 'all',
  kind: 'all',
  usage: 'all',
  tag: '',
  deleted: false,
  page: 1,
};

/** The API query for a set of filters (defaults left out). */
export function mediaQuery(f: MediaFilters, limit: number): string {
  const p = new URLSearchParams();
  if (f.q.trim()) p.set('q', f.q.trim());
  if (f.folder !== 'all') p.set('folder', f.folder);
  if (f.kind !== 'all') p.set('kind', f.kind);
  if (f.usage !== 'all') p.set('usage', f.usage);
  if (f.tag) p.set('tag', f.tag);
  if (f.deleted) p.set('deleted', 'true');
  if (f.page > 1) p.set('page', String(f.page));
  p.set('limit', String(limit));
  return `/admin/media?${p.toString()}`;
}

/** Folders this admin may upload into ('library' is open to everyone who sees the library). */
export function uploadFolders(admin: AdminMe | null): MediaFolder[] {
  return MEDIA_FOLDERS.filter((f) => {
    const need = MEDIA_FOLDER_NEEDS[f];
    return need === null || can(admin, need);
  });
}

export const folderOptions = (withAll: boolean) => [
  ...(withAll ? [{ value: 'all' as const, label: 'every folder' }] : []),
  ...MEDIA_FOLDERS.map((f) => ({ value: f, label: MEDIA_FOLDER_LABELS[f] })),
];

const KB = 1024;
export function fileSize(bytes: number | null): string {
  if (bytes === null) return 'unknown size';
  if (bytes < KB * KB) return `${String(Math.max(1, Math.round(bytes / KB)))} KB`;
  return `${(bytes / KB / KB).toFixed(1)} MB`;
}

export const describeAsset = (a: AdminMediaAsset) => a.alt || a.name || 'untitled file';

/** A square-ish preview of a photo (focal point respected) or a video's first frame. */
export function MediaThumb({
  asset,
  sizes = '200px',
  aspect = 'aspect-[4/5]',
}: {
  asset: AdminMediaAsset;
  sizes?: string;
  aspect?: string;
}) {
  return (
    <span className={`relative block ${aspect} overflow-hidden rounded-[12px] bg-blush`}>
      {asset.kind === 'video' ? (
        <>
          <NextImage
            src={cloudinaryVideoPoster(asset.url, 400) ?? asset.url}
            alt=""
            fill
            sizes={sizes}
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
        <Image src={asset.url} alt="" fill sizes={sizes} className="object-cover" />
      )}
    </span>
  );
}

/** Search box and filters; `fixedKind` hides the kind filter (a photo field only takes photos). */
export function MediaFilterBar({
  value,
  onChange,
  tags,
  fixedKind,
  showDeleted = true,
}: {
  value: MediaFilters;
  onChange: (next: MediaFilters) => void;
  tags: readonly string[];
  fixedKind?: boolean;
  showDeleted?: boolean;
}) {
  const set = (patch: Partial<MediaFilters>) => {
    onChange({ ...value, page: 1, ...patch });
  };
  return (
    <div className="grid gap-3 md:grid-cols-2 md:items-end xl:grid-cols-[2fr_1fr_1fr_1fr]">
      <Input
        label="search the library"
        type="search"
        placeholder="name, description or tag"
        value={value.q}
        onChange={(e) => {
          set({ q: e.target.value });
        }}
      />
      <Select
        label="folder"
        value={value.folder}
        onValueChange={(v) => {
          set({ folder: v });
        }}
        options={folderOptions(true)}
      />
      <Select
        label="in use"
        value={value.usage}
        onValueChange={(v) => {
          set({ usage: v });
        }}
        options={(Object.keys(USAGE_LABELS) as UsageFilter[]).map((k) => ({
          value: k,
          label: USAGE_LABELS[k],
        }))}
      />
      {fixedKind ? (
        <Select
          label="tag"
          value={value.tag || 'any'}
          onValueChange={(v) => {
            set({ tag: v === 'any' ? '' : v });
          }}
          options={[
            { value: 'any', label: 'any tag' },
            ...tags.map((t) => ({ value: t, label: t })),
          ]}
        />
      ) : (
        <Select
          label="type"
          value={value.kind}
          onValueChange={(v) => {
            set({ kind: v });
          }}
          options={[
            { value: 'all', label: 'photos and videos' },
            { value: 'image', label: 'photos' },
            { value: 'video', label: 'videos' },
          ]}
        />
      )}
      {!fixedKind && (tags.length || showDeleted) ? (
        <div className="flex flex-wrap items-center gap-2 md:col-span-2 xl:col-span-4">
          {tags.length ? (
            <Select
              label="tag"
              value={value.tag || 'any'}
              onValueChange={(v) => {
                set({ tag: v === 'any' ? '' : v });
              }}
              options={[
                { value: 'any', label: 'any tag' },
                ...tags.map((t) => ({ value: t, label: t })),
              ]}
            />
          ) : null}
          {showDeleted ? (
            <Checkbox
              className="min-h-11"
              label="show deleted files"
              checked={value.deleted}
              onCheckedChange={(on) => {
                set({ deleted: on });
              }}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
