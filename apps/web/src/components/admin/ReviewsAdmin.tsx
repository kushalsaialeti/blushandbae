'use client';

import { REVIEW_STATUSES, type AdminReview, type Paged, type ReviewStatus } from '@bb/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Field';
import { Select } from '@/components/ui/Select';
import { api } from '@/lib/api';
import { apiErrors } from '@/lib/forms';
import { when } from './Dashboard';
import { AdminPage, Empty, ErrorNote, Loading, Pager, StatusPill, useAdminData } from './ui';

const LIMIT = 20;

/** /admin/reviews: approve, hide, reply. Approved reviews appear on the product page at once. */
export function ReviewsAdmin() {
  const [status, setStatus] = useState<ReviewStatus | 'all'>('pending');
  const [page, setPage] = useState(1);
  const { data, error, reload } = useAdminData<Paged<AdminReview>>(
    `/admin/reviews?page=${page}&limit=${LIMIT}${status === 'all' ? '' : `&status=${status}`}`,
  );
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const update = (id: string, body: object) => {
    setBusy(id);
    setMessage(null);
    api
      .patch(`/admin/reviews/${id}`, body)
      .then(reload)
      .catch((err: unknown) => {
        setMessage(apiErrors(err).message);
      })
      .finally(() => {
        setBusy(null);
      });
  };

  return (
    <AdminPage
      title="reviews"
      intro="Only buyers of delivered orders can write one. Nothing is public until you approve it."
    >
      <div className="max-w-[260px]">
        <Select
          label="show"
          value={status}
          onValueChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
          options={[
            { value: 'all', label: 'all reviews' },
            ...REVIEW_STATUSES.map((s) => ({ value: s, label: s })),
          ]}
        />
      </div>
      <ErrorNote message={error ?? message} />
      {!data ? (
        <Loading />
      ) : data.items.length === 0 ? (
        <Empty>Nothing here.</Empty>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-4 p-0">
          {data.items.map((r) => (
            <li key={r.id} className="flex flex-col gap-2 rounded-[18px] border border-line p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                <span>
                  <b className="font-medium">{r.productName}</b> · {r.rating}★ · {r.author}
                  {r.orderNumber ? ` · ${r.orderNumber}` : ''} · {when(r.createdAt)}
                </span>
                <StatusPill
                  tone={r.status === 'approved' ? 'good' : r.status === 'hidden' ? 'bad' : 'plain'}
                >
                  {r.status}
                </StatusPill>
              </div>
              <h2 className="m-0 text-[16px] font-medium">{r.title}</h2>
              <p className="m-0 text-[14px] leading-[1.6]">{r.body}</p>
              <Textarea
                id={`reply-${r.id}`}
                label="reply (shown under the review)"
                value={replies[r.id] ?? r.reply ?? ''}
                maxLength={1000}
                onChange={(e) => {
                  setReplies((s) => ({ ...s, [r.id]: e.target.value }));
                }}
              />
              <div className="flex flex-wrap gap-2">
                {r.status !== 'approved' ? (
                  <Button
                    variant="dark"
                    size="sm"
                    disabled={busy === r.id}
                    onClick={() => {
                      update(r.id, { status: 'approved' });
                    }}
                  >
                    approve<span className="sr-only">: {r.title}</span>
                  </Button>
                ) : null}
                {r.status !== 'hidden' ? (
                  <Button
                    variant="line"
                    size="sm"
                    disabled={busy === r.id}
                    onClick={() => {
                      update(r.id, { status: 'hidden' });
                    }}
                  >
                    hide<span className="sr-only">: {r.title}</span>
                  </Button>
                ) : null}
                <Button
                  variant="line"
                  size="sm"
                  disabled={busy === r.id || replies[r.id] === undefined}
                  onClick={() => {
                    const reply = (replies[r.id] ?? '').trim();
                    update(r.id, { reply: reply || null });
                  }}
                >
                  save reply
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {data ? <Pager page={page} limit={LIMIT} total={data.total} onPage={setPage} /> : null}
    </AdminPage>
  );
}
