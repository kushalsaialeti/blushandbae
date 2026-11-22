const HEARTS = [
  { dx: '-70px', dy: '-90px', delay: '0.5s' },
  { dx: '-20px', dy: '-120px', delay: '0.6s' },
  { dx: '40px', dy: '-105px', delay: '0.55s' },
  { dx: '80px', dy: '-70px', delay: '0.7s' },
  { dx: '-90px', dy: '-40px', delay: '0.65s' },
];

/**
 * The success page mark (section 6.2): the confirmed tick draws itself and a few hearts float up
 * once. Reduced motion shows the finished tick and no hearts.
 */
export function ConfirmedMark({ confirmed }: { confirmed: boolean }) {
  return (
    <div aria-hidden className="relative size-[76px]">
      <div className="pop flex size-full items-center justify-center rounded-full bg-ink text-paper">
        {confirmed ? (
          <svg viewBox="0 0 40 40" className="size-9" fill="none">
            <path
              d="M10 21 L17 28 L30 13"
              stroke="currentColor"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="ribbon-draw"
              style={{
                strokeDasharray: 32,
                ['--len' as string]: 32,
                animationDelay: '0.25s',
              }}
            />
          </svg>
        ) : (
          <span className="text-[34px]">♡</span>
        )}
      </div>
      {confirmed
        ? HEARTS.map((h, i) => (
            <span
              key={i}
              className="success-heart absolute top-1/2 left-1/2 text-[18px] text-heart"
              style={{
                ['--dx' as string]: h.dx,
                ['--dy' as string]: h.dy,
                animationDelay: h.delay,
              }}
            >
              ♡
            </span>
          ))
        : null}
    </div>
  );
}
