'use client';

import { CONTENT_KEYS, CONTENT_LABELS } from '@bb/shared';
import Link from 'next/link';
import { AdminPage, ErrorNote, Loading, useAdminData } from '../ui';
import { CONTENT_INTROS, type AdminContentResponse } from './ContentEditor';

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

/** Every editable part of the shop, with when it was last changed and by whom. */
export function ContentOverview() {
  const { data, error } = useAdminData<AdminContentResponse>('/admin/content');
  return (
    <AdminPage
      title="website content"
      intro="Every word, link and picture on the shop. Saving puts a change live straight away, and every save can be undone from its history."
    >
      <ErrorNote message={error} />
      {!data && !error ? <Loading /> : null}
      {data ? (
        <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-2">
          {CONTENT_KEYS.map((k) => {
            const meta = data.meta[k];
            return (
              <li key={k}>
                <Link
                  href={`/admin/content/${k}`}
                  className="flex h-full flex-col gap-2 rounded-[20px] border border-line p-5 transition-shadow hover:shadow-[var(--shadow-lift)]"
                >
                  <span className="text-[20px] font-normal text-ink">{CONTENT_LABELS[k]}</span>
                  <span className="muted text-[14px]">{CONTENT_INTROS[k]}</span>
                  <span className="mt-auto text-[12px] text-cocoa-700">
                    {meta.updatedAt
                      ? `last saved ${when(meta.updatedAt)}${meta.updatedBy ? ` by ${meta.updatedBy}` : ''}`
                      : 'launch text, not edited yet'}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}
    </AdminPage>
  );
}
