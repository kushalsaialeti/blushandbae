import type { SectionInstance } from '@bb/shared';
import { SectionList, type PageData } from '@/components/home/sections/SectionList';

/** The home page's sections, with the hidden h1 when no hero is showing. */
export function HomeSections({
  sections,
  data,
}: {
  sections: readonly SectionInstance[];
  data: PageData;
}) {
  return (
    <>
      {sections.some((s) => s.visible && s.type === 'hero') ? null : (
        <h1 className="sr-only">{data.content.seo.title}</h1>
      )}
      <SectionList sections={sections} data={data} />
    </>
  );
}
