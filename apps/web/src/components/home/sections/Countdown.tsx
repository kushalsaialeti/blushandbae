'use client';

import type { SectionInstance } from '@bb/shared';
import Link from 'next/link';
import { useSyncExternalStore } from 'react';
import { cn } from '@/lib/cn';
import { BAND_CLASS, SectionTitle } from './parts';

/** One shared second-by-second clock for every countdown on the page. */
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let nowMs = 0;

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!timer) {
    nowMs = Date.now();
    timer = setInterval(() => {
      nowMs = Date.now();
      for (const l of listeners) l();
    }, 1000);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}
const snapshot = () => (timer ? nowMs : Date.now());
/** On the server (and the first paint) there's no clock: the end time shows instead. */
const serverSnapshot = () => null;

/** Days, hours, minutes and seconds left (none below zero). */
export function timeLeft(endsAt: number, now: number) {
  const s = Math.max(0, Math.floor((endsAt - now) / 1000));
  return {
    days: Math.floor(s / 86_400),
    hours: Math.floor((s % 86_400) / 3600),
    minutes: Math.floor((s % 3600) / 60),
    seconds: s % 60,
    over: s === 0,
  };
}

const endLabel = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'long',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso));

/** Time left until a sale or drop ends; it hides itself once the time has passed. */
export function CountdownSection({ section }: { section: SectionInstance<'countdown'> }) {
  const p = section.props;
  const now = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  if (!p.endsAt) return null;
  const end = Date.parse(p.endsAt);
  const left = now === null ? null : timeLeft(end, now);
  if (left?.over) return null;
  const id = `${section.id}-title`;
  const units = left
    ? ([
        ['days', left.days],
        ['hrs', left.hours],
        ['min', left.minutes],
        ['sec', left.seconds],
      ] as const)
    : null;
  return (
    <section aria-labelledby={id} className="reveal page-x pt-10 lg:pt-24">
      <div
        className={cn(
          'flex flex-col items-center gap-4 rounded-[24px] px-5 py-8 text-center lg:py-14',
          BAND_CLASS[p.background],
        )}
      >
        <SectionTitle id={id} eyebrow={p.eyebrow} heading={p.heading} align="center" />
        {p.body ? <p className="muted m-0 max-w-[560px] text-[15px]">{p.body}</p> : null}
        {/* The ticking numbers aren't announced; the end time is, once. */}
        <p className="sr-only">Ends {endLabel(p.endsAt)} (India time).</p>
        <div aria-hidden className="flex gap-3 lg:gap-5">
          {units ? (
            units.map(([label, n]) => (
              <span key={label} className="flex min-w-[60px] flex-col items-center">
                <span className="price text-[32px] leading-none lg:text-[44px]">
                  {String(n).padStart(2, '0')}
                </span>
                <span className="text-[12px] tracking-[0.12em]">{label}</span>
              </span>
            ))
          ) : (
            <span className="text-[15px]">ends {endLabel(p.endsAt)}</span>
          )}
        </div>
        {p.cta ? (
          <Link href={p.cta.href} className="btn btn-dark">
            {p.cta.label}
          </Link>
        ) : null}
      </div>
    </section>
  );
}
