import { ProductEditor } from '@/components/admin/ProductEditor';

export default async function Page(props: PageProps<'/admin/products/[id]'>) {
  const { id } = await props.params;
  return <ProductEditor id={id} />;
}
