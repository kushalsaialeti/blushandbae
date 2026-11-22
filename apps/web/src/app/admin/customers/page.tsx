import type { Metadata } from 'next';
import { CustomersAdmin } from '@/components/admin/CustomersAdmin';

export const metadata: Metadata = { title: 'customers' };

export default function Page() {
  return <CustomersAdmin />;
}
