import type { Metadata } from 'next';
import Link from 'next/link';
import { Wordmark } from '@/components/brand/Wordmark';
import { NotFoundContent } from '@/components/layout/NotFoundContent';

export const metadata: Metadata = { title: 'page not found', robots: { index: false } };

/** For URLs outside every route: same 404 with just the wordmark on top. */
export default function NotFound() {
  return (
    <>
      <header className="flex justify-center border-b border-line py-5">
        <Link href="/" aria-label="blush & bae home">
          <Wordmark height={30} alt="" />
        </Link>
      </header>
      <main id="main">
        <NotFoundContent />
      </main>
    </>
  );
}
