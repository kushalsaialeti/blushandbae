import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { MotionProvider } from '@/components/ui/MotionProvider';
import { Analytics } from '@/components/layout/Analytics';
import { Toaster } from '@/components/ui/Toast';
import { getContent } from '@/lib/server';
import { SITE_URL } from '@/lib/site';
import './globals.css';

/** Site-wide title and description come from the admin (search & sharing; the share image is app/opengraph-image.tsx). */
export async function generateMetadata(): Promise<Metadata> {
  const { seo } = await getContent();
  return {
    metadataBase: new URL(SITE_URL),
    applicationName: 'blush & bae',
    openGraph: {
      type: 'website',
      siteName: 'blush & bae',
      locale: 'en_IN',
    },
    twitter: { card: 'summary_large_image' },
    title: {
      default: seo.title,
      template: '%s · blush & bae',
    },
    description: seo.description,
  };
}

export const viewport: Viewport = {
  themeColor: '#FFF6F4',
  width: 'device-width',
  initialScale: 1,
  /* Edge to edge on notched phones; the tab bar and page padding use the safe-area insets. */
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN">
      <body>
        <MotionProvider>
          {children}
          <Toaster />
        </MotionProvider>
        <Analytics />
      </body>
    </html>
  );
}
