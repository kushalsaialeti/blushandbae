'use client';

import { formatINR, type AdminCustomer, type Paged } from '@bb/shared';
import { useState } from 'react';
import { Input } from '@/components/ui/Field';
import { Switch } from '@/components/ui/Switch';
import { api } from '@/lib/api';
import { apiErrors } from '@/lib/forms';
import { AdminPage, Empty, ErrorNote, Loading, Pager, Table, Td, useAdminData } from './ui';

const LIMIT = 25;

/** /admin/customers: search; orders, RTO count, amount paid; COD block toggle. */
export function CustomersAdmin() {
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const { data, setData, error } = useAdminData<Paged<AdminCustomer>>(
    `/admin/customers?page=${page}&limit=${LIMIT}${search ? `&q=${encodeURIComponent(search)}` : ''}`,
  );
  const [message, setMessage] = useState<string | null>(null);

  const toggle = (c: AdminCustomer, codBlocked: boolean) => {
    setMessage(null);
    api
      .patch<{ customer: AdminCustomer }>(`/admin/customers/${c.id}`, { codBlocked })
      .then(({ customer }) => {
        setData((d) =>
          d ? { ...d, items: d.items.map((x) => (x.id === customer.id ? customer : x)) } : d,
        );
      })
      .catch((err: unknown) => {
        setMessage(apiErrors(err).message);
      });
  };

  return (
    <AdminPage
      title="customers"
      intro="Shoppers with an account. Guest orders are matched by phone for the COD rules."
    >
      <form
        role="search"
        className="max-w-[420px]"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(q.trim());
          setPage(1);
        }}
      >
        <Input
          id="cust-q"
          label="search"
          placeholder="name, email or phone"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
          }}
        />
      </form>
      <ErrorNote message={error ?? message} />
      {!data ? (
        <Loading />
      ) : data.items.length === 0 ? (
        <Empty>No customers match.</Empty>
      ) : (
        <>
          <Table label="Customers" head={['customer', 'orders', 'RTO', 'paid', 'COD']}>
            {data.items.map((c) => (
              <tr key={c.id}>
                <Td>
                  {c.name}
                  <span className="block text-[12px] text-cocoa-700">
                    {c.email}
                    {c.phone ? ` · ${c.phone}` : ''}
                  </span>
                </Td>
                <Td>{c.orders}</Td>
                <Td className={c.rtoCount ? 'text-rose' : ''}>{c.rtoCount}</Td>
                <Td className="price">{formatINR(c.amountPaid)}</Td>
                <Td>
                  <Switch
                    checked={c.codBlocked}
                    onCheckedChange={(v) => {
                      toggle(c, v);
                    }}
                    label={<span className="sr-only">Block cash on delivery for {c.name}</span>}
                    description={c.codBlocked ? 'blocked' : 'allowed'}
                  />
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
