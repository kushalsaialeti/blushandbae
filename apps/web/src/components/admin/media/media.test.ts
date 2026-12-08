import {
  focalPointOf,
  focalPosition,
  mediaBaseUrl,
  withFocalPoint,
  type AdminMediaAsset,
} from '@bb/shared';
import { describe, expect, it } from 'vitest';
import { cloudinaryImageUrl } from '@/lib/cloudinary';
import { acceptAttribute } from '@/lib/media-upload';
import { refreshAreasFor } from '@/lib/storefront-refresh';
import { parseTags, updatedNote } from './MediaDetails';
import { togglePick } from './MediaPicker';
import { fileSize, mediaQuery, NO_FILTERS } from './shared';

const URL_ = 'https://res.cloudinary.com/bb/image/upload/v1/blushandbae/products/bow.jpg';

describe('focal points travel with the link', () => {
  it('adds, reads and strips #fp=x,y', () => {
    const withFp = withFocalPoint(URL_, { x: 30, y: 72 });
    expect(withFp).toBe(`${URL_}#fp=30,72`);
    expect(focalPointOf(withFp)).toEqual({ x: 30, y: 72 });
    expect(focalPosition(withFp)).toBe('30% 72%');
    expect(mediaBaseUrl(withFp)).toBe(URL_);
    // The centre is the same as none; moving it again replaces the old point.
    expect(withFocalPoint(withFp, { x: 50, y: 50 })).toBe(URL_);
    expect(withFocalPoint(withFp, { x: 10, y: 0 })).toBe(`${URL_}#fp=10,0`);
    expect(focalPointOf(`${URL_}#fp=300,2`)).toBeNull();
    expect(focalPosition(URL_)).toBeUndefined();
  });

  it('never sends the focal point to Cloudinary', () => {
    expect(cloudinaryImageUrl(`${URL_}#fp=30,72`, 400)).toBe(
      'https://res.cloudinary.com/bb/image/upload/f_auto,q_auto:good,c_limit,w_400/v1/blushandbae/products/bow.jpg',
    );
  });
});

describe('media library helpers', () => {
  const asset = (id: string) => ({ id }) as AdminMediaAsset;

  it('picks in order, up to the limit; one-photo fields swap the choice', () => {
    let picked = togglePick([], asset('a'), 2);
    picked = togglePick(picked, asset('b'), 2);
    expect(togglePick(picked, asset('c'), 2).map((a) => a.id)).toEqual(['a', 'b']);
    expect(togglePick(picked, asset('a'), 2).map((a) => a.id)).toEqual(['b']);
    expect(togglePick([asset('a')], asset('b'), 1).map((a) => a.id)).toEqual(['b']);
  });

  it('builds the list query with only the filters in use', () => {
    expect(mediaQuery(NO_FILTERS, 40)).toBe('/admin/media?limit=40');
    expect(
      mediaQuery({ ...NO_FILTERS, q: ' bow ', folder: 'content', usage: 'unused', page: 2 }, 24),
    ).toBe('/admin/media?q=bow&folder=content&usage=unused&page=2&limit=24');
  });

  it('reads tags, sizes and what a change updated', () => {
    expect(parseTags('Flowers, spring,, flowers ')).toEqual(['flowers', 'spring']);
    expect(fileSize(2048)).toBe('2 KB');
    expect(fileSize(3_250_000)).toBe('3.1 MB');
    expect(updatedNote(null)).toBe('');
    expect(updatedNote({ catalogue: 2, contentDrafts: 1 })).toBe(
      ' Updated in 2 catalogue items and 1 website content draft. Publish the content draft to show it there.',
    );
  });

  it('lets phones offer the camera for photos', () => {
    expect(acceptAttribute('image').startsWith('image/*,')).toBe(true);
    expect(acceptAttribute('video')).not.toContain('image/*');
  });

  it('refreshes the shop after a focal point change or a replace, not after uploads', () => {
    expect(refreshAreasFor('PATCH', '/admin/media/abc')).toEqual(['catalog']);
    expect(refreshAreasFor('POST', '/admin/media/abc/replace')).toEqual(['catalog']);
    expect(refreshAreasFor('POST', '/admin/media')).toEqual([]);
    expect(refreshAreasFor('POST', '/admin/media/sign')).toEqual([]);
    expect(refreshAreasFor('DELETE', '/admin/media/abc')).toEqual([]);
  });
});
