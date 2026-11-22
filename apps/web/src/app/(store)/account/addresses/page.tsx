import type { Metadata } from 'next';
import { AddressBook } from '@/components/account/AddressBook';

export const metadata: Metadata = { title: 'addresses' };

export default function AddressesPage() {
  return <AddressBook />;
}
