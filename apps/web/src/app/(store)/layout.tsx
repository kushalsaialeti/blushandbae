import type { ReactNode } from 'react';
import { AnnouncementBar } from '@/components/layout/AnnouncementBar';
import { Footer } from '@/components/layout/Footer';
import { MobileTabBar } from '@/components/layout/MobileTabBar';
import { StoreChrome } from '@/components/layout/StoreChrome';
import { announcementMessages, announcementShort } from '@/lib/announcements';
import { getStorefrontSettings } from '@/lib/server';

/** Storefront shell: announcement bar, sticky header, bag drawer, footer, mobile tab bar. */
export default async function StoreLayout({ children }: { children: ReactNode }) {
  const settings = await getStorefrontSettings();
  return (
    <>
      <a
        href="#main"
        className="sr-only z-[80] rounded-pill bg-ink px-4 py-2 text-paper focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        skip to content
      </a>
      <AnnouncementBar
        messages={announcementMessages(settings)}
        short={announcementShort(settings)}
      />
      <StoreChrome settings={settings} />
      <main id="main" tabIndex={-1} className="outline-none">
        {children}
      </main>
      <Footer />
      <MobileTabBar />
    </>
  );
}
