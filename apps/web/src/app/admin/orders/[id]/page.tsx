import { OrderAdmin } from '@/components/admin/OrderAdmin';

export default async function Page(props: PageProps<'/admin/orders/[id]'>) {
  const { id } = await props.params;
  return <OrderAdmin id={id} />;
}
