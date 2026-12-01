import { describe, expect, it } from 'vitest';
import {
  cloudinaryImageUrl,
  cloudinaryVideoPoster,
  cloudinaryVideoSources,
  isCloudinaryImage,
} from './cloudinary';
import { COMPRESSION, fitWithin, shouldCompress } from './compress-image';
import { acceptAttribute, acceptsFile, rejectReason } from './media-upload';

const MB = 1024 * 1024;
const photo = 'https://res.cloudinary.com/bb/image/upload/v17/blushandbae/products/clip.jpg';
const video = 'https://res.cloudinary.com/bb/video/upload/v17/blushandbae/products/clip.mov';

describe('Cloudinary delivery links', () => {
  it('resize photos and let Cloudinary pick AVIF or WebP', () => {
    expect(isCloudinaryImage(photo)).toBe(true);
    expect(cloudinaryImageUrl(photo, 640)).toBe(
      'https://res.cloudinary.com/bb/image/upload/f_auto,q_auto:good,c_limit,w_640/v17/blushandbae/products/clip.jpg',
    );
  });

  it('leave local files and videos to their own handling', () => {
    expect(isCloudinaryImage('/brand/wordmark.png')).toBe(false);
    expect(isCloudinaryImage(video)).toBe(false);
    expect(cloudinaryImageUrl('/brand/wordmark.png', 640)).toBe('/brand/wordmark.png');
    expect(isCloudinaryImage('https://res.cloudinary.com.evil.test/bb/image/upload/a.jpg')).toBe(
      false,
    );
  });

  it('stream videos as VP9 WebM with an H.264 MP4 fallback and a first-frame poster', () => {
    expect(cloudinaryVideoSources(video)).toEqual([
      {
        src: 'https://res.cloudinary.com/bb/video/upload/q_auto,c_limit,w_1080,vc_vp9/v17/blushandbae/products/clip.webm',
        type: 'video/webm',
      },
      {
        src: 'https://res.cloudinary.com/bb/video/upload/q_auto,c_limit,w_1080,vc_h264/v17/blushandbae/products/clip.mp4',
        type: 'video/mp4',
      },
    ]);
    expect(cloudinaryVideoPoster(video, 480)).toBe(
      'https://res.cloudinary.com/bb/video/upload/so_0,f_auto,q_auto:good,c_limit,w_480/v17/blushandbae/products/clip.jpg',
    );
    expect(cloudinaryVideoPoster(photo)).toBeUndefined();
  });
});

describe('photo compression rules', () => {
  it('scale the long side down to the limit, never up', () => {
    expect(fitWithin(6000, 4000)).toEqual({ width: COMPRESSION.maxEdge, height: 1920 });
    expect(fitWithin(3000, 6000, 1500)).toEqual({ width: 750, height: 1500 });
    expect(fitWithin(800, 1000)).toEqual({ width: 800, height: 1000 });
  });

  it('leave small photos that already fit untouched', () => {
    expect(shouldCompress(400 * 1024, 1600, 2000)).toBe(false);
    expect(shouldCompress(4 * MB, 1600, 2000)).toBe(true);
    expect(shouldCompress(400 * 1024, 4000, 3000)).toBe(true);
  });
});

describe('upload checks', () => {
  it('accept photos and videos by type, or by extension when the type is missing', () => {
    expect(acceptsFile({ name: 'a.jpg', type: 'image/jpeg' }, 'image')).toBe(true);
    expect(acceptsFile({ name: 'IMG_1.HEIC', type: '' }, 'image')).toBe(true);
    expect(acceptsFile({ name: 'clip.mov', type: 'video/quicktime' }, 'video')).toBe(true);
    expect(acceptsFile({ name: 'logo.svg', type: 'image/svg+xml' }, 'image')).toBe(false);
    expect(acceptsFile({ name: 'clip.mp4', type: 'video/mp4' }, 'image')).toBe(false);
    expect(acceptAttribute('video')).toContain('.mov');
  });

  it('allow photos up to 25 MB (compressed later) and videos up to 100 MB', () => {
    expect(rejectReason({ name: 'a.jpg', type: 'image/jpeg', size: 24 * MB }, 'image')).toBeNull();
    expect(rejectReason({ name: 'a.jpg', type: 'image/jpeg', size: 26 * MB }, 'image')).toMatch(
      /over 25 MB/,
    );
    expect(rejectReason({ name: 'v.mp4', type: 'video/mp4', size: 90 * MB }, 'video')).toBeNull();
    expect(rejectReason({ name: 'v.mp4', type: 'video/mp4', size: 101 * MB }, 'video')).toMatch(
      /over 100 MB/,
    );
    expect(rejectReason({ name: 'x.svg', type: 'image/svg+xml', size: 1 }, 'image')).toMatch(
      /isn’t a photo/,
    );
  });
});
