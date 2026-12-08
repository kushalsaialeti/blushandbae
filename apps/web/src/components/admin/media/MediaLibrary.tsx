'use client';

import { MEDIA_FOLDER_LABELS, type AdminMediaList, type MediaFolder } from '@bb/shared';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Select } from '@/components/ui/Select';
import { useAdminSession } from '@/lib/admin-session';
import { MediaField } from '../MediaField';
import { AdminPage, Empty, ErrorNote, Loading, Pager, StatusPill, useAdminData } from '../ui';
import {
  describeAsset,
  MediaFilterBar,
  mediaQuery,
  MediaThumb,
  NO_FILTERS,
  uploadFolders,
  type MediaFilters,
} from './shared';

const PAGE = 40;

/** /admin/media: every photo and video the shop has, with search, filters and uploads. */
export function MediaLibrary() {
  const admin = useAdminSession((s) => s.admin);
  const folders = uploadFolders(admin);
  const [folder, setFolder] = useState<MediaFolder>('library');
  const [filters, setFilters] = useState<MediaFilters>(NO_FILTERS);
  const [query, setQuery] = useState(() => mediaQuery(NO_FILTERS, PAGE));
  useEffect(() => {
    const t = window.setTimeout(() => {
      setQuery(mediaQuery(filters, PAGE));
    }, 250);
    return () => {
      window.clearTimeout(t);
    };
  }, [filters]);
  const { data, error, reload } = useAdminData<AdminMediaList>(query);

  return (
    <AdminPage
      title="media library"
      intro="Every photo and video on the shop. Uploads from any screen land here, and photos already in use are added automatically. Open a file to describe it, set the part to keep in view when it’s cropped, replace it everywhere, or delete it."
    >
      <section
        aria-labelledby="media-upload"
        className="flex flex-col gap-3 rounded-[20px] border border-line p-4 md:p-5"
      >
        <h2 id="media-upload" className="m-0 text-[20px] font-light text-ink">
          upload photos
        </h2>
        <Select
          label="file them under"
          value={folders.includes(folder) ? folder : 'library'}
          onValueChange={setFolder}
          options={folders.map((f) => ({ value: f, label: MEDIA_FOLDER_LABELS[f] }))}
          className="max-w-[320px]"
        />
        <MediaField
          label="photos"
          folder={folder}
          value={[]}
          max={20}
          library={false}
          allowLinks={false}
          onChange={() => {
            reload();
          }}
        />
      </section>

      <MediaFilterBar value={filters} onChange={setFilters} tags={data?.tags ?? []} />
      <ErrorNote message={error} />
      {!data && !error ? <Loading /> : null}
      {data && !data.items.length ? (
        <Empty>
          {filters.deleted
            ? 'No deleted files.'
            : 'Nothing here yet. Upload a photo above, or change the filters.'}
        </Empty>
      ) : null}
      {data?.items.length ? (
        <>
          <p className="muted m-0 text-[14px]" aria-live="polite">
            {data.total} {data.total === 1 ? 'file' : 'files'}
          </p>
          <ul className="m-0 grid list-none grid-cols-2 gap-4 p-0 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {data.items.map((a) => (
              <li key={a.id}>
                <Link
                  href={`/admin/media/${a.id}`}
                  className="flex h-full flex-col gap-2 rounded-[16px] p-1 transition-shadow hover:shadow-[var(--shadow-lift)]"
                >
                  <MediaThumb asset={a} sizes="(min-width: 1280px) 200px, 45vw" />
                  <span className="truncate px-1 text-[14px] text-ink">{describeAsset(a)}</span>
                  <span className="flex flex-wrap gap-1 px-1">
                    {a.deletedAt ? (
                      <StatusPill tone="bad">deleted</StatusPill>
                    ) : (
                      <StatusPill tone={a.uses ? 'good' : 'plain'}>
                        {a.uses ? `used in ${String(a.uses)}` : 'not used'}
                      </StatusPill>
                    )}
                    {a.kind === 'video' ? <StatusPill tone="plain">video</StatusPill> : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <Pager
            page={data.page}
            limit={data.limit}
            total={data.total}
            onPage={(page) => {
              setFilters((f) => ({ ...f, page }));
            }}
          />
        </>
      ) : null}
    </AdminPage>
  );
}
