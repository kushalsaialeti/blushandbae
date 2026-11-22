import { AccountOrder } from '@/components/account/AccountOrder';

export default async function AccountOrderPage(props: PageProps<'/account/orders/[number]'>) {
  const { number } = await props.params;
  return <AccountOrder number={number} />;
}
