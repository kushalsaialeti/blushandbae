'use client';

import { Monitor, Smartphone, Tablet, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import {
  previewPath,
  readFromPreview,
  type PreviewTarget,
  type ToPreview,
} from '@/lib/preview-protocol';

export const PREVIEW_WIDTHS = [
  { id: 'phone', label: 'phone', width: 390, icon: Smartphone },
  { id: 'tablet', label: 'tablet', width: 768, icon: Tablet },
  { id: 'computer', label: 'computer', width: 1440, icon: Monitor },
] as const satisfies readonly { id: string; label: string; width: number; icon: LucideIcon }[];
type WidthId = (typeof PREVIEW_WIDTHS)[number]['id'];

function sendTo(frame: HTMLIFrameElement | null, m: ToPreview) {
  frame?.contentWindow?.postMessage(m, window.location.origin);
}

/** How far to shrink a frame of `frame` px to fit `room` px (never enlarged). */
export function previewScale(room: number, frame: number): number {
  if (room <= 0 || frame <= 0) return 1;
  return Math.min(1, room / frame);
}

/**
 * The real storefront page in a frame, showing the unsaved draft as it's edited. Clicking a
 * section in the frame opens it in the builder; the section open in the builder is outlined.
 */
export function LivePreview({
  target,
  draft,
  selected,
  onSelect,
  height = '72vh',
  initialWidth = 'computer',
}: {
  target: PreviewTarget;
  draft: unknown;
  selected: string | null;
  onSelect: (id: string) => void;
  height?: string;
  initialWidth?: WidthId;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [widthId, setWidthId] = useState<WidthId>(initialWidth);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  const [ready, setReady] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const width = PREVIEW_WIDTHS.find((w) => w.id === widthId)?.width ?? 1440;
  const scale = previewScale(room.w, width);

  // The latest draft and selection, for when the frame (re)loads.
  const latest = useRef({ draft, selected, onSelect });
  useEffect(() => {
    latest.current = { draft, selected, onSelect };
  });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      if (entry) setRoom({ w: entry.contentRect.width, h: entry.contentRect.height });
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, []);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return;
      const m = readFromPreview(e.data);
      if (!m) return;
      if (m.type === 'ready') {
        // The frame (re)loaded: give it the current draft and selection.
        setReady(true);
        const { draft: d, selected: s } = latest.current;
        sendTo(frame.current, { source: 'bb-admin', type: 'draft', data: d });
        sendTo(frame.current, { source: 'bb-admin', type: 'focus', id: s });
      } else if (m.type === 'select') {
        latest.current.onSelect(m.id);
      } else {
        setSignedOut(true);
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
    };
  }, []);

  useEffect(() => {
    if (ready) sendTo(frame.current, { source: 'bb-admin', type: 'draft', data: draft });
  }, [ready, draft]);

  useEffect(() => {
    if (ready) sendTo(frame.current, { source: 'bb-admin', type: 'focus', id: selected });
  }, [ready, selected]);

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Preview width" className="flex gap-1">
          {PREVIEW_WIDTHS.map((w) => {
            const Icon = w.icon;
            return (
              <button
                key={w.id}
                type="button"
                aria-pressed={w.id === widthId}
                onClick={() => {
                  setWidthId(w.id);
                }}
                className={cn(
                  'flex h-11 items-center gap-1.5 rounded-pill border border-line px-3 text-[13px]',
                  w.id === widthId && 'border-ink bg-blush',
                )}
              >
                <Icon aria-hidden size={16} strokeWidth={1.6} />
                {w.label}
              </button>
            );
          })}
        </div>
        <a
          href={previewPath(target)}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[13px] text-rose underline"
        >
          open the saved draft in a new tab<span className="sr-only"> (opens in a new tab)</span>
        </a>
      </div>
      {signedOut ? (
        <p role="alert" className="m-0 rounded-[12px] bg-blush px-3 py-2 text-[14px]">
          Your admin session ended, so the preview can’t show changes. Sign in again.
        </p>
      ) : null}
      <div
        ref={box}
        className="relative overflow-hidden rounded-[16px] border border-line bg-blush"
        style={{ height }}
      >
        <iframe
          ref={frame}
          title="Draft preview of the page"
          src={previewPath(target)}
          className="absolute top-0 left-1/2 origin-top border-0 bg-paper"
          style={{
            width,
            height: room.h > 0 ? room.h / scale : '100%',
            transform: `translateX(-50%) scale(${String(scale)})`,
          }}
        />
      </div>
    </div>
  );
}
