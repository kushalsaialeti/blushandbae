'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { Button } from '@/components/ui/Button';

/** Admin error boundary: keeps the shell, offers a retry. */
export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <section aria-labelledby="admin-err" className="flex max-w-[520px] flex-col gap-3 py-10">
      <h1 id="admin-err" className="m-0 text-[30px] font-light text-cocoa">
        something went wrong
      </h1>
      <p className="muted m-0">This page couldn’t load. Nothing was changed.</p>
      <div className="flex gap-3">
        <Button variant="dark" size="sm" onClick={reset}>
          try again
        </Button>
        <Link href="/admin" className="btn btn-line btn-sm">
          dashboard
        </Link>
      </div>
    </section>
  );
}
