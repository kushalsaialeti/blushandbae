'use server';

/**
 * Renders a draft's sections for the preview frame, with the same renderers the shop uses.
 * Signed-in admins with the right permission only; the draft is read leniently (a section the
 * admin is still filling in is left out rather than failing the whole preview).
 */
import { readHome, readLanding } from '@bb/shared';
import type { ReactNode } from 'react';
import { HomeSections } from '@/components/preview/HomeSections';
import { SectionList, sectionData } from '@/components/home/sections/SectionList';
import { adminWith } from '@/lib/admin-server';
import type { PreviewTarget } from '@/lib/preview-protocol';

export type PreviewResult = { ok: true; node: ReactNode } | { ok: false; reason: 'signed-out' };

export async function renderPreview(target: PreviewTarget, draft: unknown): Promise<PreviewResult> {
  const need = target.kind === 'home' ? 'content' : 'products';
  if (!(await adminWith(need))) return { ok: false, reason: 'signed-out' };
  const data = await sectionData();
  if (target.kind === 'home') {
    const page = readHome(draft) ?? { sections: [] };
    return { ok: true, node: <HomeSections sections={page.sections} data={data} /> };
  }
  return {
    ok: true,
    node: <SectionList sections={readLanding(draft).sections} data={data} />,
  };
}
