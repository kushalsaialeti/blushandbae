import { ImageResponse } from 'next/og';

export const alt = 'blush & bae: everything she loves, all in one place';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/** The default share card: the brand on blush (products and collections use their photos). */
export default function OpengraphImage() {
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
