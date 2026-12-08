import { readHome } from '@bb/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { sectionData } from '@/components/home/sections/SectionList';
import { HomeSections } from '@/components/preview/HomeSections';
import { LiveSections } from '@/components/preview/LiveSections';
import { PreviewBridge } from '@/components/preview/PreviewBridge';
import { PreviewBar, PreviewSignIn } from '@/components/preview/PreviewNotice';
import { adminContentBlocks, adminContentRevision, adminWith } from '@/lib/admin-server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'draft preview',
  robots: { index: false, follow: false },
};

/** `?revision=12` as a revision number; anything else means the draft. */
function revisionOf(raw: string | string[] | undefined): number | undefined {
  if (typeof raw !== 'string' || !/^[1-9]\d{0,6}$/.test(raw)) return undefined;
  return Number(raw);
}

/**
 * /api/admin/preview/home (under /api/admin so the admin cookie, scoped there, is sent): the home
 * page's saved draft in the real store layout, for signed-in admins with the content permission.
 * In the builder's frame, unsaved edits replace it as they're made. `?revision=N` shows a
 * published version from the history instead.
 */
export default async function PreviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!(await adminWith('content'))) return <PreviewSignIn />;
  const revision = revisionOf((await searchParams).revision);
  const [stored, data] = await Promise.all([
    revision === undefined
      ? adminContentBlocks().then((b) => b?.blocks.home.draft)
      : adminContentRevision('home', revision).then((r) => r?.data),
    sectionData(),
  ]);
  if (revision !== undefined && stored === undefined) notFound();
  const page = readHome(stored) ?? data.content.home;
  return (
    <>
      <PreviewBar until="published" {...(revision === undefined ? {} : { revision })} />
      <PreviewBridge />
      <LiveSections target={{ kind: 'home' }}>
        <HomeSections sections={page.sections} data={data} />
      </LiveSections>
    </>
  );
}
