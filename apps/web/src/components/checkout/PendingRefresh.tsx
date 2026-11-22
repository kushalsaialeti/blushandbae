'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

const EVERY_MS = 3000;
const TRIES = 10;

/** While a payment is being confirmed (webhook still on its way), re-check a few times. */
export function PendingRefresh() {
  const router = useRouter();
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (tries >= TRIES) return;
    const t = setTimeout(() => {
      router.refresh();
      setTries((n) => n + 1);
    }, EVERY_MS);
    return () => {
      clearTimeout(t);
    };
  }, [router, tries]);
  return (
    <p className="muted m-0 text-[14px]" role="status">
      {tries < TRIES
        ? 'Checking with the bank…'
        : 'Still waiting. If money left your account, it will be confirmed shortly; you can refresh this page.'}
    </p>
  );
}
