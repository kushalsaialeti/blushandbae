import type { Metadata } from 'next';
import { ShopListing } from '@/components/shop/ShopListing';
import { readFilters } from '@/lib/shop';

export const metadata: Metadata = {
  title: 'shop all',
  description: 'Jewellery, handbags, watches, tumblers, hair accessories, beauty and hampers.',
  alternates: { canonical: '/shop' },
};

export default async function ShopPage(props: PageProps<'/shop'>) {
  const filters = readFilters(await props.searchParams);
  return (
    <ShopListing
      basePath="/shop"
      filters={filters}
      scope={{}}
      breadcrumb={[{ label: 'home', href: '/' }, { label: 'shop all' }]}
      title="shop all"
      intro="Everything she loves, all in one place: jewellery, bags, tumblers and little gifts."
    />
  );
}
