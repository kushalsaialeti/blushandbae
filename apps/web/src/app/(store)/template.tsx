import type { ReactNode } from 'react';

/**
 * Page transitions (section 6.2): each route's content fades and rises 8 px in 240 ms. A template
 * remounts on navigation, so a CSS animation is enough (reduced motion: a plain fade).
 */
export default function StoreTemplate({ children }: { children: ReactNode }) {
  return <div className="route-in">{children}</div>;
}
