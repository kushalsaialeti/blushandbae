'use client';

/**
 * The parts of the website content that client components need (menus, store facts, product
 * page lines, which policies are published). Set once by the store layout.
 */
import {
  DEFAULT_CONTENT,
  type NavigationContent,
  type PagesContent,
  type PolicySlug,
  type StoreContent,
} from '@bb/shared';
import { createContext, useContext, type ReactNode } from 'react';
import { publishedPolicies } from '@/lib/site-content';

export interface ClientContent {
  navigation: NavigationContent;
  store: StoreContent;
  productLines: PagesContent['productLines'];
  published: PolicySlug[];
}

const FALLBACK: ClientContent = {
  navigation: DEFAULT_CONTENT.navigation,
  store: DEFAULT_CONTENT.store,
  productLines: DEFAULT_CONTENT.pages.productLines,
  published: publishedPolicies(DEFAULT_CONTENT.pages),
};

const ContentContext = createContext<ClientContent>(FALLBACK);

export function ContentProvider({
  value,
  children,
}: {
  value: ClientContent;
  children: ReactNode;
}) {
  return <ContentContext.Provider value={value}>{children}</ContentContext.Provider>;
}

export function useContent(): ClientContent {
  return useContext(ContentContext);
}
