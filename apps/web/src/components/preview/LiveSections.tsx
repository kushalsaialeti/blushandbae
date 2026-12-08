'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { renderPreview } from '@/app/(store)/api/admin/preview/actions';
import { readToPreview, type PreviewTarget } from '@/lib/preview-protocol';

/** Wait this long after the last change before rendering again. */
const SETTLE_MS = 250;

/**
 * The sections of the preview. They start as the saved draft (rendered with the page) and are
 * rendered again on the server whenever the builder sends unsaved changes.
 */
export function LiveSections({ target, children }: { target: PreviewTarget; children: ReactNode }) {
  const [node, setNode] = useState<ReactNode>(children);
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== window.parent) return;
      const m = readToPreview(e.data);
      if (m?.type !== 'draft') return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        const run = ++latest.current;
        setBusy(true);
        renderPreview(target, m.data)
          .then((r) => {
            // An older answer arriving late never replaces a newer one.
            if (run !== latest.current) return;
            if (r.ok) setNode(r.node);
            else
              window.parent.postMessage(
                { source: 'bb-preview', type: 'signed-out' },
                window.location.origin,
              );
          })
          .catch(() => undefined)
          .finally(() => {
            if (run === latest.current) setBusy(false);
          });
      }, SETTLE_MS);
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      if (timer) clearTimeout(timer);
    };
  }, [target]);

  return (
    <div className="contents" aria-busy={busy || undefined}>
      {node}
    </div>
  );
}
