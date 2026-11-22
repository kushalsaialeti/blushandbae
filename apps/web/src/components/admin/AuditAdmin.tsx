'use client';

import type { AuditEntry, Paged } from '@bb/shared';
import { useState } from 'react';
import { when } from './Dashboard';
import { AdminPage, Empty, ErrorNote, Loading, Pager, Table, Td, useAdminData } from './ui';

const LIMIT = 50;

function summary(data: Record<string, unknown> | null): string {
  if (!data) return '';
  return Object.entries(data)
    .map(([k, v]) => {
      if (v && typeof v === 'object' && 'from' in v && 'to' in v) {
        return `${k}: ${JSON.stringify(v.from)} → ${JSON.stringify(v.to)}`;
      }
      return `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`;
    })
    .join(' · ');
}

/** /admin/audit (owner only): every admin sign-in and change, newest first. */
export function AuditAdmin() {
  const [page, setPage] = useState(1);
  const { data, error } = useAdminData<Paged<AuditEntry>>(
    `/admin/audit?page=${page}&limit=${LIMIT}`,
  );
  return (
    <AdminPage title="audit log" intro="Every admin sign-in and change, newest first.">
      <ErrorNote message={error} />
      {!data ? (
        <Loading />
      ) : data.items.length === 0 ? (
        <Empty>Nothing recorded yet.</Empty>
      ) : (
        <>
          <Table label="Audit log" head={['when', 'who', 'what', 'changes']}>
            {data.items.map((a) => (
              <tr key={a.id}>
                <Td className="whitespace-nowrap">{when(a.createdAt)}</Td>
                <Td>{a.actorEmail}</Td>
                <Td>{a.action.replace(/[._]/g, ' ')}</Td>
                <Td className="max-w-[520px] text-[13px] break-words text-cocoa-700">
                  {summary(a.data)}
                </Td>
              </tr>
            ))}
          </Table>
          <Pager page={page} limit={LIMIT} total={data.total} onPage={setPage} />
        </>
      )}
    </AdminPage>
  );
}
