/**
 * Motion tokens (section 6.1). CSS mirrors these in globals.css (--ease-*, keyframes).
 * Animate only transform and opacity (and clip-path for reveals).
 */
import type { Transition, Variants } from 'motion/react';

export const ease = {
  /** Entrances and hovers. */
  out: [0.22, 1, 0.36, 1],
  /** Drawers, sheets, page-level moves. */
  inOut: [0.65, 0, 0.35, 1],
} as const satisfies Record<string, readonly [number, number, number, number]>;

export const spring = {
  /** Hearts, counters, gift items landing. */
  pop: { type: 'spring', stiffness: 500, damping: 22 },
  /** Layout changes, tabs, shared elements. */
  soft: { type: 'spring', stiffness: 260, damping: 30 },
} as const satisfies Record<string, Transition>;

/** Seconds: press / hover / small UI / entrances / hero. */
export const duration = {
  press: 0.12,
  hover: 0.2,
  ui: 0.32,
  enter: 0.56,
  hero: 0.9,
  drawer: 0.34,
  scrim: 0.3,
  reduced: 0.12,
} as const;

/** Seconds between staggered siblings (60–120 ms), at most 6 items staggered. */
export const stagger = { tight: 0.04, base: 0.06, loose: 0.12 } as const;
export const MAX_STAGGERED = 6;

export function staggerDelay(index: number, step: number = stagger.base): number {
  return Math.min(index, MAX_STAGGERED - 1) * step;
}

/** Fade + rise 24 px (sections, cards). */
export const rise: Variants = {
  hidden: { opacity: 0, y: 24 },
  show: { opacity: 1, y: 0, transition: { duration: duration.enter, ease: ease.out } },
};

/** The reduced-motion replacement for every movement: a 120 ms opacity fade. */
export const fadeOnly: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { duration: duration.reduced } },
};

export type DrawerSide = 'right' | 'left' | 'bottom';

/** Drawer / sheet slide. With reduced motion the panel only fades. */
export function panelMotion(side: DrawerSide, reduced: boolean) {
  if (reduced) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: { duration: duration.reduced } },
      exit: { opacity: 0, transition: { duration: duration.reduced } },
    };
  }
  const offscreen =
    side === 'right' ? { x: '100%' } : side === 'left' ? { x: '-100%' } : { y: '100%' };
  const t = { duration: duration.drawer, ease: ease.inOut };
  return {
    initial: offscreen,
    animate: { x: 0, y: 0, transition: t },
    exit: { ...offscreen, transition: t },
  };
}

export function scrimMotion(reduced: boolean) {
  const d = reduced ? duration.reduced : duration.scrim;
  return {
    initial: { opacity: 0 },
    animate: { opacity: 1, transition: { duration: d } },
    exit: { opacity: 0, transition: { duration: d } },
  };
}
