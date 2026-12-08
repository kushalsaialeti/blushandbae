import { mediaBaseUrl } from '@bb/shared';
import { ImageResponse } from 'next/og';
import { getContent } from '@/lib/server';

export const alt = 'blush & bae: everything she loves, all in one place';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/**
 * The default share card. The admin's share image (search & sharing) when one is set, otherwise
 * the brand on blush. Products and collections use their own photos.
 */
export default async function OpengraphImage() {
  const { seo } = await getContent();
  if (seo.shareImage) {
    return new ImageResponse(
      <div style={{ width: '100%', height: '100%', display: 'flex' }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- rendered to a PNG, not a page */}
        <img
          src={mediaBaseUrl(seo.shareImage)}
          alt=""
          width={size.width}
          height={size.height}
          style={{ objectFit: 'cover' }}
        />
      </div>,
      size,
    );
  }
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#FFE9E8',
        color: '#9C684E',
        fontSize: 96,
        letterSpacing: '0.06em',
      }}
    >
      <div>blush &amp; bae</div>
      <div style={{ fontSize: 34, color: '#7A4B37', marginTop: 24, letterSpacing: '0.04em' }}>
        everything she loves, all in one place ♡
      </div>
    </div>,
    size,
  );
}
