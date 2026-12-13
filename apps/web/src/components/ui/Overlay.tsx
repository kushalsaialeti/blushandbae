'use client';

import * as RadixDialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { AnimatePresence, m, useDragControls, useReducedMotion, type PanInfo } from 'motion/react';
import { useRef, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { duration, ease, panelMotion, scrimMotion, type DrawerSide } from '@/lib/motion';

/**
 * Our overlays open from buttons elsewhere on the page (not a Radix Trigger), so Radix has no
 * trigger to send focus back to. Remember what had focus when the overlay opened and restore it
 * on close.
 */
export function useReturnFocus() {
  const returnTo = useRef<HTMLElement | null>(null);
  return {
    onOpenAutoFocus: () => {
      const active = document.activeElement;
      returnTo.current = active instanceof HTMLElement && active !== document.body ? active : null;
    },
    onCloseAutoFocus: (event: Event) => {
      const target = returnTo.current;
      if (target?.isConnected) {
        event.preventDefault();
        target.focus();
      }
      returnTo.current = null;
    },
  };
}

interface BaseOverlayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Accessible dialog title. Shown in the panel header unless `header` replaces it. */
  title: string;
  description?: string;
  /** Custom header content (still labelled by `title`). */
  header?: ReactNode;
  hideHeader?: boolean;
  children: ReactNode;
  className?: string;
}

export interface DrawerProps extends BaseOverlayProps {
  side?: Exclude<DrawerSide, 'bottom'>;
  /** Panel width in px on wider screens (bag drawer: 440). */
  width?: number;
}

const SWIPE_DISTANCE = 100;
const SWIPE_VELOCITY = 500;

function Header({
  title,
  header,
  onClose,
}: {
  title: string;
  header?: ReactNode;
  onClose: () => void;
}) {
  return (
    <div className="flex h-[76px] shrink-0 items-center justify-between border-b border-line px-6">
      <RadixDialog.Title className="m-0 text-[24px] font-light tracking-[0.05em] text-cocoa lowercase">
        {header ?? title}
      </RadixDialog.Title>
      <button type="button" className="ico" onClick={onClose} aria-label={`Close ${title}`}>
        <X aria-hidden size={22} strokeWidth={1.6} />
      </button>
    </div>
  );
}

/**
 * Side drawer: slides in 340 ms ease-in-out over a fading scrim; focus is trapped and restored;
 * Esc, the scrim and a swipe toward the edge close it.
 */
export function Drawer({
  open,
  onOpenChange,
  title,
  description,
  header,
  hideHeader,
  side = 'right',
  width = 440,
  children,
  className,
}: DrawerProps) {
  const reduced = useReducedMotion() ?? false;
  const focusReturn = useReturnFocus();
  const close = () => {
    onOpenChange(false);
  };
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open ? (
          <RadixDialog.Portal forceMount>
            <RadixDialog.Overlay asChild forceMount>
              <m.div className="scrim fixed inset-0 z-50" {...scrimMotion(reduced)} />
            </RadixDialog.Overlay>
            <RadixDialog.Content
              {...focusReturn}
              asChild
              forceMount
              {...(description ? {} : { 'aria-describedby': undefined })}
            >
              <m.div
                {...panelMotion(side, reduced)}
                style={{ width: `min(${width}px, 100vw)` }}
                className={cn(
                  'fixed top-0 bottom-0 z-[51] flex flex-col bg-paper pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] outline-none',
                  side === 'right'
                    ? 'right-0 rounded-l-[24px] shadow-[var(--shadow-drawer)]'
                    : 'left-0 rounded-r-[24px] shadow-[30px_0_60px_-30px_rgba(74,46,36,0.5)]',
                  className,
                )}
              >
                {hideHeader ? (
                  <RadixDialog.Title className="sr-only">{title}</RadixDialog.Title>
                ) : (
                  <Header title={title} header={header} onClose={close} />
                )}
                {description ? (
                  <RadixDialog.Description className="sr-only">
                    {description}
                  </RadixDialog.Description>
                ) : null}
                {children}
              </m.div>
            </RadixDialog.Content>
          </RadixDialog.Portal>
        ) : null}
      </AnimatePresence>
    </RadixDialog.Root>
  );
}

export type SheetProps = BaseOverlayProps;

/** Bottom sheet (mobile filters, sort): slides up 340 ms; drag handle; swipe down to close. */
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  header,
  hideHeader,
  children,
  className,
}: SheetProps) {
  const reduced = useReducedMotion() ?? false;
  const focusReturn = useReturnFocus();
  const dragControls = useDragControls();
  const close = () => {
    onOpenChange(false);
  };
  const onDragEnd = (_e: unknown, info: PanInfo) => {
    if (info.offset.y > SWIPE_DISTANCE || info.velocity.y > SWIPE_VELOCITY) close();
  };
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open ? (
          <RadixDialog.Portal forceMount>
            <RadixDialog.Overlay asChild forceMount>
              <m.div
                className="fixed inset-0 z-50 bg-[rgba(74,46,36,0.4)]"
                {...scrimMotion(reduced)}
              />
            </RadixDialog.Overlay>
            <RadixDialog.Content
              {...focusReturn}
              asChild
              forceMount
              {...(description ? {} : { 'aria-describedby': undefined })}
            >
              <m.div
                {...panelMotion('bottom', reduced)}
                drag={reduced ? false : 'y'}
                dragControls={dragControls}
                dragListener={false}
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0, bottom: 0.6 }}
                onDragEnd={onDragEnd}
                className={cn(
                  'fixed inset-x-0 bottom-0 z-[51] max-h-[88dvh] overflow-y-auto rounded-t-[26px] bg-paper px-5 pt-2.5 pb-[max(22px,env(safe-area-inset-bottom))] shadow-[var(--shadow-sheet)] outline-none',
                  className,
                )}
              >
                {/* Drag handle: swipe down here to close (Esc and the scrim also close). */}
                <div
                  aria-hidden
                  className="-mx-5 -mt-2.5 flex cursor-grab touch-none justify-center pt-2.5 pb-3"
                  onPointerDown={(e) => {
                    dragControls.start(e);
                  }}
                >
                  <div className="h-1 w-10 rounded-[4px] bg-line" />
                </div>
                {hideHeader ? (
                  <RadixDialog.Title className="sr-only">{title}</RadixDialog.Title>
                ) : (
                  <div className="flex items-center justify-between">
                    <RadixDialog.Title className="m-0 text-[18px] font-medium tracking-[0.04em] lowercase">
                      {header ?? title}
                    </RadixDialog.Title>
                    <button
                      type="button"
                      className="ico"
                      onClick={close}
                      aria-label={`Close ${title}`}
                    >
                      <X aria-hidden size={22} strokeWidth={1.6} />
                    </button>
                  </div>
                )}
                {description ? (
                  <RadixDialog.Description className="sr-only">
                    {description}
                  </RadixDialog.Description>
                ) : null}
                {children}
              </m.div>
            </RadixDialog.Content>
          </RadixDialog.Portal>
        ) : null}
      </AnimatePresence>
    </RadixDialog.Root>
  );
}

export interface DialogProps extends BaseOverlayProps {
  /** Max width in px (default 520). */
  width?: number;
}

/** Centred dialog panel on paper (confirmations, the write-review form, mock payment). */
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  header,
  hideHeader,
  width = 520,
  children,
  className,
}: DialogProps) {
  const reduced = useReducedMotion() ?? false;
  const focusReturn = useReturnFocus();
  const close = () => {
    onOpenChange(false);
  };
  const t = { duration: reduced ? duration.reduced : duration.ui, ease: ease.out };
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open ? (
          <RadixDialog.Portal forceMount>
            <RadixDialog.Overlay asChild forceMount>
              <m.div className="scrim fixed inset-0 z-50" {...scrimMotion(reduced)} />
            </RadixDialog.Overlay>
            <div className="pointer-events-none fixed inset-0 z-[51] flex items-center justify-center p-5">
              <RadixDialog.Content
                {...focusReturn}
                asChild
                forceMount
                {...(description ? {} : { 'aria-describedby': undefined })}
              >
                <m.div
                  initial={reduced ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1, transition: t }}
                  exit={
                    reduced ? { opacity: 0, transition: t } : { opacity: 0, y: 8, transition: t }
                  }
                  style={{ maxWidth: width }}
                  className={cn(
                    'pointer-events-auto max-h-[90dvh] w-full overflow-y-auto rounded-[24px] bg-paper p-6 shadow-[var(--shadow-toast)] outline-none',
                    className,
                  )}
                >
                  {hideHeader ? (
                    <RadixDialog.Title className="sr-only">{title}</RadixDialog.Title>
                  ) : (
                    <div className="mb-4 flex items-start justify-between gap-4">
                      <RadixDialog.Title className="m-0 text-[26px] font-light tracking-[0.05em] text-cocoa lowercase">
                        {header ?? title}
                      </RadixDialog.Title>
                      <button
                        type="button"
                        className="ico -mt-1 -mr-2"
                        onClick={close}
                        aria-label={`Close ${title}`}
                      >
                        <X aria-hidden size={22} strokeWidth={1.6} />
                      </button>
                    </div>
                  )}
                  {description ? (
                    <RadixDialog.Description className="muted mt-0 mb-4 text-[14px]">
                      {description}
                    </RadixDialog.Description>
                  ) : null}
                  {children}
                </m.div>
              </RadixDialog.Content>
            </div>
          </RadixDialog.Portal>
        ) : null}
      </AnimatePresence>
    </RadixDialog.Root>
  );
}

/** Closes the nearest Drawer / Sheet / Dialog (wrap a button with it). */
export const OverlayClose = RadixDialog.Close;
