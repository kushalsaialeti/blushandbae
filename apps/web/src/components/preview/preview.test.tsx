import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SectionBoundary } from '@/components/home/sections/SectionBoundary';
import { previewScale } from '@/components/admin/content/LivePreview';
import { previewPath, readFromPreview, readToPreview } from '@/lib/preview-protocol';
import { contentSecurityPolicy, previewHeaders, securityHeaders } from '@/lib/security-headers';
import { refreshAreasFor, refreshTagsOf } from '@/lib/storefront-refresh';

const header = (list: { key: string; value: string }[], key: string) =>
  list.find((h) => h.key === key)?.value;

describe('draft preview headers', () => {
  const options = { dev: false, analytics: false };

  it('lets only the preview be framed, by the same site', () => {
    expect(header(securityHeaders(options), 'X-Frame-Options')).toBe('DENY');
    expect(contentSecurityPolicy(options)).toContain("frame-ancestors 'none'");
    const preview = previewHeaders(options);
    expect(header(preview, 'X-Frame-Options')).toBe('SAMEORIGIN');
    expect(header(preview, 'Content-Security-Policy')).toContain("frame-ancestors 'self'");
    expect(header(preview, 'X-Robots-Tag')).toBe('noindex, nofollow');
    expect(header(preview, 'Cache-Control')).toBe('private, no-store');
  });
});

describe('preview messages', () => {
  it('accepts only well-formed messages from the other side', () => {
    expect(readToPreview({ source: 'bb-admin', type: 'draft', data: { a: 1 } })).toEqual({
      source: 'bb-admin',
      type: 'draft',
      data: { a: 1 },
    });
    expect(readToPreview({ source: 'bb-admin', type: 'focus', id: null })?.type).toBe('focus');
    expect(readToPreview({ source: 'bb-preview', type: 'draft' })).toBeNull();
    expect(readToPreview({ source: 'bb-admin', type: 'focus', id: 3 })).toBeNull();
    expect(readFromPreview({ source: 'bb-preview', type: 'select', id: 'faq' })).toEqual({
      source: 'bb-preview',
      type: 'select',
      id: 'faq',
    });
    expect(readFromPreview('ready')).toBeNull();
  });

  it('knows where each page previews', () => {
    expect(previewPath({ kind: 'home' })).toBe('/api/admin/preview/home');
    expect(previewPath({ kind: 'collection', slug: 'old-money' })).toBe(
      '/api/admin/preview/collection?slug=old-money',
    );
  });

  it('shrinks a wide page to fit, never enlarging it', () => {
    expect(previewScale(720, 1440)).toBe(0.5);
    expect(previewScale(1000, 390)).toBe(1);
    expect(previewScale(0, 1440)).toBe(1);
  });
});

describe('single-page refresh', () => {
  it('refreshes one collection page after its landing is saved', () => {
    expect(refreshAreasFor('PUT', '/admin/collections/abc/landing')).toEqual([]);
    expect(refreshAreasFor('PUT', '/admin/collections/abc')).toEqual(['catalog']);
    expect(refreshTagsOf({ tags: ['collection:old-money', 'collection:old-money'] })).toEqual([
      'collection:old-money',
    ]);
    expect(refreshTagsOf({ tags: ['catalog', 'collection:../x', 5] })).toEqual([]);
    expect(refreshTagsOf(null)).toEqual([]);
  });
});

describe('section boundary', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function Broken(): never {
    throw new Error('boom');
  }

  it('leaves a broken section out and keeps the rest of the page', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(
      <div>
        <SectionBoundary id="broken">
          <Broken />
        </SectionBoundary>
        <SectionBoundary id="fine">
          <p>still here</p>
        </SectionBoundary>
      </div>,
    );
    expect(screen.getByText('still here')).toBeTruthy();
    expect(console.error).toHaveBeenCalledWith(
      'page section "broken" failed to render',
      expect.any(Error),
    );
  });
});
