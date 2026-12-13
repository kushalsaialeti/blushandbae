'use client';

import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { useEffect } from 'react';
import { create } from 'zustand';
import { duration, ease } from '@/lib/motion';

export interface ToastAction {
  label: string;
  href: string;
}

export interface ToastMessage {
  id: number;
  message: string;
  action?: ToastAction | undefined;
}

interface ToastState {
  current: ToastMessage | null;
  show: (message: string, action?: ToastAction) => void;
  dismiss: () => void;
}

let nextId = 1;

/** One toast at a time, replaced by the next. `toast("added to bag", { label: "view bag", href: "/bag" })`. */
export const useToastStore = create<ToastState>((set) => ({
  current: null,
  show: (message, action) => {
    set({ current: { id: nextId++, message, action } });
  },
  dismiss: () => {
    set({ current: null });
  },
}));

export function toast(message: string, action?: ToastAction): void {
  useToastStore.getState().show(message, action);
}

export const TOAST_MS = 2400;

/**
 * Bottom-centre pill: "♡ added to bag · view bag". The live region is always mounted so screen
 * readers announce every new message.
 */
export function Toaster() {
  const current = useToastStore((s) => s.current);
  const dismiss = useToastStore((s) => s.dismiss);
  const reduced = useReducedMotion() ?? false;

  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(dismiss, TOAST_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [current, dismiss]);

  const t = { duration: reduced ? duration.reduced : duration.ui, ease: ease.out };
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--tabbar-h)+18px)] z-[70] flex justify-center px-5 lg:bottom-[30px]"
    >
      <AnimatePresence>
        {current ? (
          <m.div
            key={current.id}
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0, transition: t }}
            exit={{ opacity: 0, transition: t }}
            className="pointer-events-auto rounded-pill bg-ink px-[22px] py-3.5 text-[14px] text-paper shadow-[var(--shadow-toast)]"
          >
            <span aria-hidden>♡ </span>
            {current.message}
            {current.action ? (
              <>
                <span aria-hidden> · </span>
                <Link
                  href={current.action.href}
                  className="text-petal underline-offset-2 hover:underline focus-visible:outline-paper"
                >
                  {current.action.label}
                </Link>
              </>
            ) : null}
          </m.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
