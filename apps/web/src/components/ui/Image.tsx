'use client';

import NextImage, { type ImageLoader, type ImageProps } from 'next/image';
import { cloudinaryImageUrl, isCloudinaryImage } from '@/lib/cloudinary';

/** Cloudinary resizes and converts (AVIF/WebP) on its CDN; no trip through the Next server. */
const cloudinaryLoader: ImageLoader = ({ src, width }) => cloudinaryImageUrl(src, width);

/**
 * next/image with Cloudinary delivery for store photos. Local files (/brand/…) keep the built-in
 * optimiser, which serves them as AVIF or WebP too (next.config `images.formats`).
 */
export default function Image(props: ImageProps) {
  const { src, unoptimized } = props;
  if (!unoptimized && typeof src === 'string' && isCloudinaryImage(src)) {
    return <NextImage {...props} loader={cloudinaryLoader} />;
  }
  return <NextImage {...props} />;
}
