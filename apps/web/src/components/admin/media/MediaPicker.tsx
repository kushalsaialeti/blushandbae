'use client';

import type { AdminMediaAsset, AdminMediaList, MediaKind } from '@bb/shared';
import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Overlay';
import { cn } from '@/lib/cn';
import { Empty, ErrorNote, Loading, Pager, useAdminData } from '../ui';
import { describeAsset, MediaFilterBar, mediaQuery, MediaThumb, NO_FILTERS } from './shared';

const PAGE = 24;

/** Which files are picked, in the order they were picked; `max` 1 swaps the choice. */
export function togglePick(
  picked: readonly AdminMediaAsset[],
  asset: AdminMediaAsset,
  max: number,
): AdminMediaAsset[] {
  if (picked.some((p) => p.id === asset.id)) return picked.filter((p) => p.id !== asset.id);
  if (max === 1) return [asset];
  return picked.length >= max ? [...picked] : [...picked, asset];
}

/**
 * Choose files already in the media library for a field: search, filter, tick up to `max`, add.
 * Deleted files never show here.
 */
export function MediaPicker({
  open,
  onOpenChange,
  kind,
  max,
  title = 'choose from the library',
  onPick,
  excludeId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: MediaKind;
  max: number;
  title?: string;
  onPick: (assets: AdminMediaAsset[]) => void;
  /** A file not to offer (replacing a file with itself makes no sense). */
  excludeId?: string;
}) {
  const [filters, setFilters] = useState({ ...NO_FILTERS, kind });
  const [picked, setPicked] = useState<AdminMediaAsset[]>([]);
  const [query, setQuery] = useState(() => mediaQuery({ ...NO_FILTERS, kind }, PAGE));
  useEffect(() => {
    if (!open) return;
    // Typing waits a moment before searching.
    const t = window.setTimeout(() => {
      setQuery(mediaQuery(filters, PAGE));
    }, 250);
    return () => {
      window.clearTimeout(t);
    };
  }, [open, filters]);
  const { data, error } = useAdminData<AdminMediaList>(open ? query : null);
  const items = data?.items.filter((a) => a.id !== excludeId) ?? [];
  const noun = kind === 'video' ? 'video' : 'photo';
  const setOpen = (next: boolean) => {
    if (!next) setPicked([]);
    onOpenChange(next);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title={title}
      description={
        max === 1
          ? `Pick a ${noun}.`
          : `Pick up to ${String(max)} ${noun}s, in the order to add them.`
      }
      width={960}
    >
      <div className="flex flex-col gap-4">
        <MediaFilterBar
          value={filters}
          onChange={(f) => {
            setFilters({ ...f, kind });
          }}
          tags={data?.tags ?? []}
          fixedKind
          showDeleted={false}
        />
        <ErrorNote message={error} />
        {!data && !error ? <Loading /> : null}
        {data && !items.length ? (
          <Empty>No {noun}s match. Upload one in the field, or change the filters.</Empty>
        ) : null}
        {items.length ? (
          <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3 lg:grid-cols-6">
            {items.map((a) => {
              const order = picked.findIndex((p) => p.id === a.id);
              const on = order !== -1;
              return (
                <li key={a.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    className={cn(
                      'relative flex w-full flex-col gap-1 rounded-[14px] p-1 text-left outline-offset-2',
                      on ? 'bg-blush ring-2 ring-ink' : 'hover:bg-blush',
                    )}
                    onClick={() => {
                      setPicked((p) => togglePick(p, a, max));
                    }}
                  >
                    <MediaThumb asset={a} sizes="160px" />
                    {on ? (
                      <span
                        aria-hidden
                        className="absolute top-2 right-2 grid size-7 place-items-center rounded-pill bg-ink text-[12px] text-paper"
                      >
                        {max === 1 ? <Check size={14} /> : order + 1}
                      </span>
                    ) : null}
                    <span className="truncate px-1 text-[12px]">{describeAsset(a)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
        {data ? (
          <Pager
            page={data.page}
            limit={data.limit}
            total={data.total}
            onPage={(page) => {
              setFilters((f) => ({ ...f, page }));
            }}
          />
        ) : null}
        <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 border-t border-line bg-paper pt-3">
          <span aria-live="polite" className="text-[14px]">
            {picked.length ? `${String(picked.length)} picked` : 'nothing picked yet'}
          </span>
          <div className="flex gap-2">
            <Button
              variant="line"
              size="sm"
              onClick={() => {
                setOpen(false);
              }}
            >
              cancel
            </Button>
            <Button
              variant="dark"
              size="sm"
              disabled={!picked.length}
              onClick={() => {
                onPick(picked);
                setOpen(false);
              }}
            >
              {max === 1
                ? `use this ${noun}`
                : picked.length
                  ? `add ${String(picked.length)} ${noun}${picked.length === 1 ? '' : 's'}`
                  : `add ${noun}s`}
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
