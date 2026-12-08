'use client';

import type { ContentKey } from '@bb/shared';
import type { ReactNode } from 'react';
import {
  AnnouncementsEditor,
  CategoriesEditor,
  GiftingEditor,
  NavigationEditor,
  PagesEditor,
  SeoEditor,
  StoreEditor,
} from './BlockEditors';
import { ContentEditor } from './ContentEditor';
import { PageBuilder } from './PageBuilder';

const EDITORS: Record<ContentKey, () => ReactNode> = {
  home: () => <PageBuilder />,
  announcements: () => <AnnouncementsEditor />,
  navigation: () => <NavigationEditor />,
  store: () => <StoreEditor />,
  pages: () => <PagesEditor />,
  categories: () => <CategoriesEditor />,
  gifting: () => <GiftingEditor />,
  seo: () => <SeoEditor />,
};

/** /admin/content/[key]: the editor for one block. */
export function ContentBlockPage({ blockKey }: { blockKey: ContentKey }) {
  return <ContentEditor blockKey={blockKey}>{EDITORS[blockKey]()}</ContentEditor>;
}
