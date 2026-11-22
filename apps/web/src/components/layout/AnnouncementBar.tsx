export interface AnnouncementBarProps {
  /** Desktop marquee messages (built from checkout settings: lib/announcements.ts). */
  messages: readonly string[];
  /** The single static line shown on mobile. */
  short: string;
}

/**
 * 34 px deeprose bar with a seamless 30 s marquee that pauses on hover and on focus (it is
 * focusable so keyboard users can pause it, WCAG 2.2.2). Reduced motion stops it. The second
 * copy that makes the loop seamless is hidden from assistive tech.
 */
export function AnnouncementBar({ messages, short }: AnnouncementBarProps) {
  return (
    <>
      <div
        className="ann hidden lg:flex"
        role="region"
        aria-label="Announcements (focus to pause)"
        tabIndex={0}
      >
        <div className="track">
          <ul className="m-0 flex list-none gap-12 p-0">
            {messages.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
          <ul className="m-0 flex list-none gap-12 p-0" aria-hidden>
            {messages.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      </div>
      <p className="m-0 flex h-8 items-center justify-center bg-deeprose-band px-4 text-center text-[11px] tracking-[0.12em] text-paper lg:hidden">
        {short}
      </p>
    </>
  );
}
