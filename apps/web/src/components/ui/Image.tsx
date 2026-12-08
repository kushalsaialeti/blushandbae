'use client';

import { focalPosition, mediaBaseUrl } from '@bb/shared';
import NextImage, { type ImageLoader, type ImageProps } from 'next/image';
import { cloudinaryImageUrl, isCloudinaryImage } from '@/lib/cloudinary';

/** Cloudinary resizes and converts (AVIF/WebP) on its CDN; no trip through the Next server. */
const cloudinaryLoader: ImageLoader = ({ src, width }) => cloudinaryImageUrl(src, width);

/**
 * next/image with Cloudinary delivery for store photos. Local files (/brand/…) keep the built-in
 * optimiser, which serves them as AVIF or WebP too (next.config `images.formats`).
 *
 * A link carrying a focal point (`#fp=x,y`, set in the media library) keeps that part of the
 * photo in view wherever it's cropped.
 */
export default function Image(props: ImageProps) {
  const { src, unoptimized, style } = props;
  if (typeof src !== 'string') return <NextImage {...props} />;
  const position = focalPosition(src);
  const clean = {
    ...props,
    src: mediaBaseUrl(src),
    ...(position ? { style: { objectPosition: position, ...style } } : {}),
  };
  if (!unoptimized && isCloudinaryImage(src)) {
    return <NextImage {...clean} loader={cloudinaryLoader} />;
  }
  return <NextImage {...clean} />;
}
