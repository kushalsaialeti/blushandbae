'use client';

import { CONTENT_KEYS, CONTENT_LABELS } from '@bb/shared';
import Link from 'next/link';
import { AdminPage, ErrorNote, Loading, StatusPill, useAdminData } from '../ui';
import { blockState, CONTENT_INTROS, when, type AdminContentResponse } from './ContentEditor';
import { indiaTime } from './india-time';

/** Every editable part of the shop: whether it's live, has an unpublished draft, or is untouched. */
export function ContentOverview() {
  const { data, error } = useAdminData<AdminContentResponse>('/admin/content');
  return (
    <AdminPage
      title="website content"
      intro="Every word, link and picture on the shop. Changes are saved as drafts first; the shop only changes when they’re published (now or at a time you pick), and every published version stays in the history."
    >
      <ErrorNote message={error} />
      {!data && !error ? <Loading /> : null}
      {data ? (
        <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-2">
          {CONTENT_KEYS.map((k) => {
            const b = data.blocks[k];
            const state = blockState(b);
            const next = b.schedules.find((x) => x.status === 'pending');
            return (
              <li key={k}>
                <Link
                  href={`/admin/content/${k}`}
                  className="flex h-full flex-col gap-2 rounded-[20px] border border-line p-5 transition-shadow hover:shadow-[var(--shadow-lift)]"
                >
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[20px] font-normal text-ink">{CONTENT_LABELS[k]}</span>
                    <StatusPill tone={state.tone}>{state.label}</StatusPill>
                  </span>
                  <span className="muted text-[14px]">{CONTENT_INTROS[k]}</span>
                  <span className="mt-auto text-[12px] text-cocoa-700">
                    {b.published
                      ? `published ${when(b.published.at)}${b.published.by ? ` by ${b.published.by}` : ''}`
                      : 'launch text, never published'}
                    {next ? ` · next publish ${indiaTime(next.runAt)}` : ''}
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
