import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { MotionProvider } from '@/components/ui/MotionProvider';
import { Analytics } from '@/components/layout/Analytics';
import { Toaster } from '@/components/ui/Toast';
import { SITE_URL } from '@/lib/site';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: 'blush & bae',
  openGraph: {
    type: 'website',
    siteName: 'blush & bae',
    locale: 'en_IN',
  },
  twitter: { card: 'summary_large_image' },
  title: {
    default: 'blush & bae · everything she loves, all in one place',
    template: '%s · blush & bae',
  },
  description:
    'Jewellery, handbags, watches, tumblers, hampers and cute gifts, packed by hand in India.',
};

export const viewport: Viewport = {
  themeColor: '#FFF6F4',
  width: 'device-width',
  initialScale: 1,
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
