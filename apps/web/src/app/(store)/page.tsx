import type { Metadata } from 'next';
import { sectionData } from '@/components/home/sections/SectionList';
import { HomeSections } from '@/components/preview/HomeSections';

export const metadata: Metadata = { alternates: { canonical: '/' } };

/**
 * Home (section 5.1): the sections in the order the admin set, without the ones switched off.
 * Every word comes from website content; products come from the catalogue.
 */
export default async function HomePage() {
  const data = await sectionData();
  return <HomeSections sections={data.content.home.sections} data={data} />;
}
