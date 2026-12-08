'use client';

import { useEffect } from 'react';
import { readToPreview, type FromPreview } from '@/lib/preview-protocol';

/** The element to outline and scroll to (a `display: contents` wrapper has no box). */
function boxOf(id: string): HTMLElement | null {
  const el = document.querySelector<HTMLElement>(`[data-section="${CSS.escape(id)}"]`);
  if (!el) return null;
  if (getComputedStyle(el).display !== 'contents') return el;
  return el.querySelector<HTMLElement>('section, figure, div') ?? null;
}

/**
 * Inside the builder's preview frame: links and forms do nothing (the frame stays on the draft),
 * a click on a section tells the builder to open it, and the builder's open section is
 * outlined and scrolled into view.
 */
export function PreviewBridge() {
  useEffect(() => {
    const framed = window.parent !== window;
    const post = (m: FromPreview) => {
      if (framed) window.parent.postMessage(m, window.location.origin);
    };
    const onClick = (e: MouseEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (!target) return;
      if (target.closest('a[href]')) e.preventDefault();
      const section = target.closest<HTMLElement>('[data-section]');
      const id = section?.dataset.section;
      if (id) post({ source: 'bb-preview', type: 'select', id });
    };
    const onSubmit = (e: SubmitEvent) => {
      e.preventDefault();
    };
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== window.parent) return;
      const m = readToPreview(e.data);
      if (m?.type !== 'focus') return;
      for (const el of document.querySelectorAll('[data-preview-selected]')) {
        el.removeAttribute('data-preview-selected');
      }
      const box = m.id ? boxOf(m.id) : null;
      if (!box) return;
      box.setAttribute('data-preview-selected', '');
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      box.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('submit', onSubmit, true);
    window.addEventListener('message', onMessage);
    post({ source: 'bb-preview', type: 'ready' });
    return () => {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('submit', onSubmit, true);
      window.removeEventListener('message', onMessage);
    };
  }, []);
  return null;
}
