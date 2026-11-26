import Link from 'next/link';
import type { Announcement } from '@/lib/site-content';

export interface AnnouncementBarProps {
  /** Desktop marquee messages (admin → announcement bar, amounts from checkout settings). */
  messages: readonly Announcement[];
  /** The single static line shown on mobile. */
  short: string;
}

function Message({ m, copy }: { m: Announcement; copy: boolean }) {
  if (!m.href) return <>{m.text}</>;
  return (
    <Link
      href={m.href}
      // The second, aria-hidden copy must not be reachable by keyboard either.
      tabIndex={copy ? -1 : undefined}
      className="underline decoration-1 underline-offset-[3px]"
    >
      {m.text}
    </Link>
  );
}

/**
 * 34 px deeprose bar with a seamless 30 s marquee that pauses on hover and on focus (it is
 * focusable so keyboard users can pause it, WCAG 2.2.2). Reduced motion stops it. The second
 * copy that makes the loop seamless is hidden from assistive tech.
 */
export function AnnouncementBar({ messages, short }: AnnouncementBarProps) {
  if (messages.length === 0 && !short) return null;
  return (
    <>
      {messages.length ? (
        <div
          className="ann hidden lg:flex"
          role="region"
          aria-label="Announcements (focus to pause)"
          tabIndex={0}
        >
          <div className="track">
            <ul className="m-0 flex list-none gap-12 p-0">
              {messages.map((m) => (
                <li key={m.text}>
                  <Message m={m} copy={false} />
                </li>
              ))}
            </ul>
            <ul className="m-0 flex list-none gap-12 p-0" aria-hidden>
              {messages.map((m) => (
                <li key={m.text}>
                  <Message m={m} copy />
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
      {short ? (
        <p className="m-0 flex h-8 items-center justify-center bg-deeprose-band px-4 text-center text-[11px] tracking-[0.12em] text-paper lg:hidden">
          {short}
        </p>
      ) : null}
    </>
  );
}
