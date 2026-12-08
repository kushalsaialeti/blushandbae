'use client';

import { Component, type ReactNode } from 'react';

/**
 * Catches a page section that fails to render (on the server or in the browser) and shows
 * nothing in its place, so one broken section never takes the page down.
 */
export class SectionBoundary extends Component<
  { id: string; children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(error: unknown): void {
    // The section id only: never page data.
    console.error(`page section "${this.props.id}" failed to render`, error);
  }

  override render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}
