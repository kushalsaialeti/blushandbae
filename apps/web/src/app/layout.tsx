import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { MotionProvider } from '@/components/ui/MotionProvider';
import { Toaster } from '@/components/ui/Toast';
import './globals.css';

export const metadata: Metadata = {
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
      </body>
    </html>
  );
}
