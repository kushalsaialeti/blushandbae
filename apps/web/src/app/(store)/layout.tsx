import type { ReactNode } from 'react';
import { ContentProvider } from '@/components/content/ContentProvider';
import { AnnouncementBar } from '@/components/layout/AnnouncementBar';
import { Footer } from '@/components/layout/Footer';
import { MobileTabBar } from '@/components/layout/MobileTabBar';
import { StoreChrome } from '@/components/layout/StoreChrome';
import { getContent, getStorefrontSettings } from '@/lib/server';
import { announcementMessages, announcementShort, publishedPolicies } from '@/lib/site-content';

/** Storefront shell: announcement bar, sticky header, bag drawer, footer, mobile tab bar. */
export default async function StoreLayout({ children }: { children: ReactNode }) {
  const [settings, content] = await Promise.all([getStorefrontSettings(), getContent()]);
  const published = publishedPolicies(content.pages);
  return (
    <ContentProvider
      value={{
        navigation: content.navigation,
        store: content.store,
        productLines: content.pages.productLines,
        published,
      }}
    >
      <a
        href="#main"
        className="sr-only z-[80] rounded-pill bg-ink px-4 py-2 text-paper focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        skip to content
      </a>
      <AnnouncementBar
        messages={announcementMessages(content.announcements, settings, content.store)}
        short={announcementShort(content.announcements, settings, content.store)}
      />
      <StoreChrome settings={settings} />
      <main id="main" tabIndex={-1} className="overflow-x-clip outline-none">
        {children}
      </main>
      <Footer navigation={content.navigation} store={content.store} published={published} />
      <MobileTabBar />
    </ContentProvider>
  );
}
