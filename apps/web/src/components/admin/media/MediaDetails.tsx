'use client';

import {
  focalPosition,
  MEDIA_FOLDER_LABELS,
  mediaBaseUrl,
  withFocalPoint,
  type AdminMediaAsset,
  type FocalPoint,
  type MediaUse,
} from '@bb/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useState, type MouseEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Input, Textarea } from '@/components/ui/Field';
import Image from '@/components/ui/Image';
import { Dialog } from '@/components/ui/Overlay';
import { api, ClientApiError } from '@/lib/api';
import { acceptAttribute, uploadMedia } from '@/lib/media-upload';
import { when } from '../content/ContentEditor';
import { AdminPage, ErrorNote, Loading, StatusPill, useAdminData } from '../ui';
import { MediaPicker } from './MediaPicker';
import { describeAsset, fileSize, MediaThumb } from './shared';

interface Detail {
  asset: AdminMediaAsset;
  uses: MediaUse[];
}

interface Updated {
  catalogue: number;
  contentDrafts: number;
}

const messageOf = (err: unknown) =>
  err instanceof ClientApiError || err instanceof Error ? err.message : 'That didn’t work.';

/** "Updated in 2 catalogue items and 1 content draft (publish it to show the change)." */
export function updatedNote(u: Updated | null): string {
  if (!u || (!u.catalogue && !u.contentDrafts)) return '';
  const parts = [
    u.catalogue ? `${String(u.catalogue)} catalogue item${u.catalogue === 1 ? '' : 's'}` : '',
    u.contentDrafts
      ? `${String(u.contentDrafts)} website content draft${u.contentDrafts === 1 ? '' : 's'}`
      : '',
  ].filter(Boolean);
  const publish = u.contentDrafts
    ? ` Publish the content draft${u.contentDrafts === 1 ? '' : 's'} to show it there.`
    : '';
  return ` Updated in ${parts.join(' and ')}.${publish}`;
}

/** Tags typed as "flowers, spring" → ["flowers", "spring"]. */
export function parseTags(text: string): string[] {
  return [
    ...new Set(
      text
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
}

const CROPS = [
  { label: 'product card (4:5)', aspect: 'aspect-[4/5]' },
  { label: 'square', aspect: 'aspect-square' },
  { label: 'wide banner', aspect: 'aspect-[16/9]' },
] as const;

/** Click (or use the sliders) to choose the part of the photo that stays in view. */
function FocalPicker({
  asset,
  value,
  onChange,
}: {
  asset: AdminMediaAsset;
  value: FocalPoint;
  onChange: (f: FocalPoint) => void;
}) {
  const id = useId();
  const ratio =
    asset.width && asset.height ? `${String(asset.width)} / ${String(asset.height)}` : '4 / 5';
  const pick = (e: MouseEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    onChange({
      x: Math.round(((e.clientX - box.left) / box.width) * 100),
      y: Math.round(((e.clientY - box.top) / box.height) * 100),
    });
  };
  const preview = withFocalPoint(asset.url, value);
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-[14px]">
        Click the part of the photo that should stay in view when it’s cropped, or use the sliders.
      </p>
      {/* The sliders below are the keyboard way to do the same thing. */}
      <div
        className="relative mx-auto w-full max-w-[420px] cursor-crosshair overflow-hidden rounded-[12px] bg-blush"
        style={{ aspectRatio: ratio }}
        onClick={pick}
        aria-hidden
      >
        <Image src={mediaBaseUrl(asset.url)} alt="" fill sizes="420px" className="object-cover" />
        <span
          className="absolute size-7 -translate-x-1/2 -translate-y-1/2 rounded-pill border-2 border-paper bg-ink/40 shadow"
          style={{ left: `${String(value.x)}%`, top: `${String(value.y)}%` }}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {(['x', 'y'] as const).map((axis) => (
          <label key={axis} htmlFor={`${id}-${axis}`} className="flex flex-col gap-1 text-[13px]">
            {axis === 'x' ? 'from the left' : 'from the top'}: {value[axis]}%
            <input
              id={`${id}-${axis}`}
              type="range"
              min={0}
              max={100}
              value={value[axis]}
              className="min-h-11 accent-ink"
              onChange={(e) => {
                onChange({ ...value, [axis]: Number(e.target.value) });
              }}
            />
          </label>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-3">
        {CROPS.map((c) => (
          <figure key={c.label} className="m-0 flex flex-col gap-1">
            <span className={`relative block ${c.aspect} overflow-hidden rounded-[10px] bg-blush`}>
              <Image
                src={preview}
                alt=""
                fill
                sizes="140px"
                className="object-cover"
                style={{ objectPosition: focalPosition(preview) ?? '50% 50%' }}
              />
            </span>
            <figcaption className="text-[12px] text-cocoa-700">{c.label}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}

function Editor({ detail, onChanged }: { detail: Detail; onChanged: (d: Detail) => void }) {
  const router = useRouter();
  const { asset, uses } = detail;
  const [name, setName] = useState(asset.name);
  const [alt, setAlt] = useState(asset.alt);
  const [tags, setTags] = useState(asset.tags.join(', '));
  const [focal, setFocal] = useState<FocalPoint>(asset.focal ?? { x: 50, y: 50 });
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fileId = useId();

  const run = async (label: string, work: () => Promise<void>) => {
    setBusy(label);
    setError(null);
    setMessage(null);
    try {
      await work();
    } catch (err: unknown) {
      setError(messageOf(err));
    } finally {
      setBusy(null);
    }
  };

  const save = () =>
    run('save', async () => {
      const r = await api.patch<Detail & { updated: Updated | null }>(`/admin/media/${asset.id}`, {
        name,
        alt,
        tags: parseTags(tags),
        ...(asset.kind === 'image' ? { focal } : {}),
      });
      onChanged({ asset: r.asset, uses: r.uses });
      setTags(r.asset.tags.join(', '));
      setMessage(`Saved.${updatedNote(r.updated)}`);
    });

  const replaceWith = (withId: string) =>
    run('replace', async () => {
      const r = await api.post<{ asset: AdminMediaAsset; updated: Updated }>(
        `/admin/media/${asset.id}/replace`,
        { withId },
      );
      router.push(`/admin/media/${r.asset.id}?replaced=1`);
    });

  const uploadReplacement = (file: File) =>
    run('replace', async () => {
      const up = await uploadMedia(file, asset.kind, asset.folder, () => undefined);
      if (!up.asset)
        throw new Error(up.libraryError ?? 'The new file wasn’t added to the library.');
      const r = await api.post<{ asset: AdminMediaAsset; updated: Updated }>(
        `/admin/media/${asset.id}/replace`,
        { withId: up.asset.id },
      );
      router.push(`/admin/media/${r.asset.id}?replaced=1`);
    });

  const remove = () =>
    run('delete', async () => {
      setConfirmDelete(false);
      await api.delete(`/admin/media/${asset.id}`);
      router.push('/admin/media');
    });

  const restore = () =>
    run('restore', async () => {
      const r = await api.post<{ asset: AdminMediaAsset }>(`/admin/media/${asset.id}/restore`);
      onChanged({ asset: r.asset, uses });
      setMessage('Back in the library.');
    });

  const noun = asset.kind === 'video' ? 'video' : 'photo';

  return (
    <AdminPage
      title={describeAsset(asset)}
      intro={`${MEDIA_FOLDER_LABELS[asset.folder]} · ${asset.kind === 'video' ? 'video' : 'photo'}${asset.deletedAt ? ' · deleted' : ''}`}
      actions={
        <Link href="/admin/media" className="btn btn-line btn-sm">
          ← media library
        </Link>
      }
    >
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          {asset.kind === 'image' ? (
            <FocalPicker asset={asset} value={focal} onChange={setFocal} />
          ) : (
            <div className="max-w-[320px]">
              <MediaThumb asset={asset} sizes="320px" />
            </div>
          )}
        </div>

        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Input
            label="name"
            value={name}
            maxLength={200}
            onChange={(e) => {
              setName(e.target.value);
            }}
          />
          <Textarea
            label="description"
            hint="What the photo shows, for search here (and for screen readers where a field uses it)."
            rows={3}
            maxLength={300}
            value={alt}
            onChange={(e) => {
              setAlt(e.target.value);
            }}
          />
          <Input
            label="tags"
            hint="Separate with commas, e.g. flowers, diwali"
            value={tags}
            onChange={(e) => {
              setTags(e.target.value);
            }}
          />
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[14px]">
            <dt className="text-cocoa-700">size</dt>
            <dd className="m-0">
              {fileSize(asset.bytes)}
              {asset.width && asset.height
                ? ` · ${String(asset.width)} × ${String(asset.height)} px`
                : ''}
              {asset.format ? ` · ${asset.format.toUpperCase()}` : ''}
            </dd>
            <dt className="text-cocoa-700">added</dt>
            <dd className="m-0">
              {when(asset.createdAt)}
              {asset.source === 'found'
                ? ' (already on the shop)'
                : asset.uploadedBy
                  ? ` by ${asset.uploadedBy}`
                  : ''}
            </dd>
          </dl>
          <div aria-live="polite" className="text-[14px]">
            {message ? <p className="m-0 text-sage">{message}</p> : null}
          </div>
          <ErrorNote message={error} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="dark" size="sm" disabled={busy !== null}>
              {busy === 'save' ? 'saving…' : 'save'}
            </Button>
            <Button
              variant="line"
              size="sm"
              onClick={() => {
                void navigator.clipboard.writeText(asset.url).then(() => {
                  setMessage('Link copied.');
                });
              }}
            >
              copy link
            </Button>
          </div>

          <section
            aria-labelledby="media-uses"
            className="flex flex-col gap-2 border-t border-line pt-4"
          >
            <h2 id="media-uses" className="m-0 text-[20px] font-light text-ink">
              where it’s used
            </h2>
            {uses.length ? (
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {uses.map((u) => (
                  <li key={`${u.area}-${u.id}`} className="text-[14px]">
                    <Link href={u.href} className="text-rose underline">
                      {u.label}
                    </Link>{' '}
                    <span className="muted">
                      · {u.area === 'gift-box' ? 'gift box' : u.area} · {u.detail}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted m-0 text-[14px]">Not used anywhere on the shop.</p>
            )}
          </section>

          {!asset.deletedAt ? (
            <section
              aria-labelledby="media-replace"
              className="flex flex-col gap-2 border-t border-line pt-4"
            >
              <h2 id="media-replace" className="m-0 text-[20px] font-light text-ink">
                replace everywhere
              </h2>
              <p className="muted m-0 text-[14px]">
                Puts another {noun} in every place this one is used: products, categories,
                collections and gift boxes at once, website content in its draft (publish to show
                it). This {noun} is then moved to deleted files.
              </p>
              <div className="flex flex-wrap gap-2">
                <label htmlFor={fileId} className="btn btn-line btn-sm cursor-pointer">
                  {busy === 'replace' ? 'replacing…' : `upload a new ${noun}`}
                  <input
                    id={fileId}
                    type="file"
                    accept={acceptAttribute(asset.kind)}
                    className="sr-only"
                    disabled={busy !== null}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) void uploadReplacement(file);
                    }}
                  />
                </label>
                <Button
                  variant="line"
                  size="sm"
                  disabled={busy !== null}
                  onClick={() => {
                    setPicking(true);
                  }}
                >
                  choose from the library
                </Button>
              </div>
              <MediaPicker
                open={picking}
                onOpenChange={setPicking}
                kind={asset.kind}
                max={1}
                title={`replace with another ${noun}`}
                excludeId={asset.id}
                onPick={(picked) => {
                  const next = picked[0];
                  if (next) void replaceWith(next.id);
                }}
              />
            </section>
          ) : null}

          <section className="flex flex-col gap-2 border-t border-line pt-4">
            {asset.deletedAt ? (
              <div>
                <Button
                  variant="line"
                  size="sm"
                  disabled={busy !== null}
                  onClick={() => void restore()}
                >
                  bring it back
                </Button>
              </div>
            ) : uses.length ? (
              <p className="muted m-0 text-[14px]">
                It can be deleted once nothing uses it (remove it there, or replace it).
              </p>
            ) : (
              <div>
                <Button
                  variant="line"
                  size="sm"
                  disabled={busy !== null}
                  onClick={() => {
                    setConfirmDelete(true);
                  }}
                >
                  delete
                </Button>
              </div>
            )}
          </section>
        </form>
      </div>
      <Dialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`delete this ${noun}?`}
        description="It leaves the library and the pickers. Nothing on the shop uses it, and you can bring it back from deleted files."
      >
        <div className="flex flex-wrap gap-2">
          <Button variant="dark" size="sm" onClick={() => void remove()}>
            delete
          </Button>
          <Button
            variant="line"
            size="sm"
            onClick={() => {
              setConfirmDelete(false);
            }}
          >
            keep it
          </Button>
        </div>
      </Dialog>
    </AdminPage>
  );
}

/** /admin/media/[id] */
export function MediaDetails({ id, replaced }: { id: string; replaced: boolean }) {
  const { data, setData, error } = useAdminData<Detail>(`/admin/media/${id}`);
  if (error) {
    return (
      <AdminPage title="media file">
        <ErrorNote message={error} />
      </AdminPage>
    );
  }
  if (!data) {
    return (
      <AdminPage title="media file">
        <Loading />
      </AdminPage>
    );
  }
  return (
    <>
      {replaced ? (
        <p role="status" className="m-0 mb-4 rounded-[14px] bg-blush px-4 py-3 text-[14px]">
          Replaced. This file now shows everywhere the old one did (website content in its drafts:
          publish them to show it). <StatusPill tone="good">used in {data.asset.uses}</StatusPill>
        </p>
      ) : null}
      <Editor key={data.asset.id} detail={data} onChanged={setData} />
    </>
  );
}
