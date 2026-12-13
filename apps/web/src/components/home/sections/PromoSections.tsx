import type { SectionInstance, Testimonial, TrustIcon } from '@bb/shared';
import {
  Gift,
  Heart,
  Leaf,
  Package,
  Phone,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Star,
  Truck,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { Placeholder } from '@/components/brand/Placeholder';
import { Accordion } from '@/components/ui/Accordion';
import Image from '@/components/ui/Image';
import { cloudinaryVideoPoster, cloudinaryVideoSources } from '@/lib/cloudinary';
import { cn } from '@/lib/cn';
import { apiGetOrNull } from '@/lib/server';
import { BAND_CLASS, SectionTitle } from './parts';

/** A photo with an optional different crop for phones (only the one on screen loads). */
function ResponsivePhoto({
  image,
  mobileImage,
  alt,
  sizes,
}: {
  image: string | null;
  mobileImage: string | null;
  alt: string;
  sizes: string;
}) {
  if (!mobileImage || !image) {
    const src = image ?? mobileImage;
    return src ? <Image src={src} alt={alt} fill sizes={sizes} className="object-cover" /> : null;
  }
  return (
    <>
      <Image src={mobileImage} alt={alt} fill sizes="100vw" className="object-cover md:hidden" />
      <Image src={image} alt={alt} fill sizes={sizes} className="object-cover max-md:hidden" />
    </>
  );
}

/** A photo beside a heading, words and a button. */
export function SplitBannerSection({ section }: { section: SectionInstance<'splitBanner'> }) {
  const p = section.props;
  const id = `${section.id}-title`;
  return (
    <section aria-labelledby={id} className="reveal page-x pt-10 lg:pt-24">
      <div
        className={cn(
          'grid overflow-hidden rounded-[24px] md:grid-cols-2',
          BAND_CLASS[p.background],
        )}
      >
        <div
          className={cn(
            'relative aspect-[4/5] md:aspect-auto md:min-h-[420px]',
            p.imageSide === 'right' && 'md:order-2',
          )}
        >
          {p.image || p.mobileImage ? (
            <ResponsivePhoto
              image={p.image}
              mobileImage={p.mobileImage}
              alt={p.imageAlt}
              sizes="(min-width: 768px) 50vw, 100vw"
            />
          ) : (
            <Placeholder className="absolute inset-0" />
          )}
        </div>
        <div className="flex flex-col justify-center gap-4 p-6 lg:p-14">
          <SectionTitle
            id={id}
            eyebrow={p.eyebrow}
            heading={p.heading}
            mobileHeading={p.mobileHeading}
          />
          {p.body ? <p className="muted m-0 text-[15px] leading-[1.6]">{p.body}</p> : null}
          {p.cta ? (
            <Link href={p.cta.href} className="btn btn-dark w-fit">
              {p.cta.label}
            </Link>
          ) : null}
        </div>
      </div>
    </section>
  );
}

/** One wide or tall picture; the whole picture may be a link. */
export function PromoImageSection({ section }: { section: SectionInstance<'promoImage'> }) {
  const p = section.props;
  if (!p.image && !p.mobileImage) return null;
  const frame = (
    <span
      className={cn(
        'relative block overflow-hidden rounded-[24px]',
        p.shape === 'wide'
          ? 'aspect-[4/5] md:aspect-[16/6]'
          : 'aspect-[4/5] md:mx-auto md:max-w-[560px]',
      )}
    >
      <ResponsivePhoto
        image={p.image}
        mobileImage={p.mobileImage}
        alt={p.imageAlt}
        sizes={p.shape === 'wide' ? '(min-width: 1440px) 1344px, 100vw' : '560px'}
      />
    </span>
  );
  return (
    <figure className="reveal page-x m-0 pt-10 lg:pt-24" data-section-kind="promo">
      {p.link ? (
        <Link href={p.link} className="block">
          {frame}
        </Link>
      ) : (
        frame
      )}
      {p.caption ? (
        <figcaption className="muted mt-3 text-center text-[14px]">{p.caption}</figcaption>
      ) : null}
    </figure>
  );
}

/** A heading beside a video that plays only when the shopper presses play. */
export function VideoHeroSection({ section }: { section: SectionInstance<'videoHero'> }) {
  const p = section.props;
  if (!p.video) return null;
  const video = p.video;
  const id = `${section.id}-title`;
  const player = (poster: string | null, className: string) => (
    <video
      className={cn('size-full rounded-[24px] bg-blush object-cover', className)}
      controls
      playsInline
      preload="none"
      poster={poster ?? cloudinaryVideoPoster(video)}
      aria-label={p.videoLabel}
    >
      {cloudinaryVideoSources(video).map((s) => (
        <source key={s.type} src={s.src} type={s.type} />
      ))}
    </video>
  );
  return (
    <section
      aria-labelledby={id}
      className="reveal page-x grid grid-cols-[minmax(0,1fr)] items-center gap-6 pt-10 md:grid-cols-[2fr_3fr] lg:gap-14 lg:pt-24"
    >
      <div className="flex flex-col gap-4">
        <SectionTitle id={id} eyebrow={p.eyebrow} heading={p.heading} />
        {p.body ? <p className="muted m-0 text-[15px] leading-[1.6]">{p.body}</p> : null}
        {p.cta ? (
          <Link href={p.cta.href} className="btn btn-dark w-fit">
            {p.cta.label}
          </Link>
        ) : null}
      </div>
      <div className="aspect-[4/5] md:aspect-video">
        {p.mobilePoster ? (
          <>
            {player(p.mobilePoster, 'md:hidden')}
            {player(p.poster, 'max-md:hidden')}
          </>
        ) : (
          player(p.poster, '')
        )}
      </div>
    </section>
  );
}

const TRUST_ICON: Readonly<Record<TrustIcon, LucideIcon>> = {
  truck: Truck,
  gift: Gift,
  shield: ShieldCheck,
  heart: Heart,
  sparkles: Sparkles,
  package: Package,
  returns: RotateCcw,
  phone: Phone,
  star: Star,
  leaf: Leaf,
};

/** Short promises with icons (only those the owner wrote). */
export function TrustBadgesSection({ section }: { section: SectionInstance<'trustBadges'> }) {
  const { items } = section.props;
  if (items.length === 0) return null;
  return (
    <section aria-label="Our promises" className="reveal page-x pt-10 lg:pt-24">
      <ul className="m-0 grid list-none grid-cols-2 gap-4 rounded-[24px] bg-blush p-5 lg:grid-cols-[repeat(auto-fit,minmax(180px,1fr))] lg:gap-8 lg:p-10">
        {items.map((it, i) => {
          const Icon = TRUST_ICON[it.icon];
          return (
            <li
              key={`${it.title}-${String(i)}`}
              className="flex flex-col items-center gap-2 p-3 text-center"
            >
              <Icon aria-hidden size={26} strokeWidth={1.6} className="text-cocoa" />
              <span className="text-[15px] font-medium text-ink">{it.title}</span>
              {it.text ? <span className="muted text-[13px]">{it.text}</span> : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Questions and answers, one open at a time. */
export function FaqSection({ section }: { section: SectionInstance<'faq'> }) {
  const p = section.props;
  if (p.items.length === 0) return null;
  const id = `${section.id}-title`;
  return (
    <section aria-labelledby={id} className="reveal page-x pt-10 lg:pt-24">
      <div className="mx-auto max-w-[820px]">
        <SectionTitle id={id} eyebrow={p.eyebrow} heading={p.heading} align="center" />
        <Accordion
          className="mt-6 lg:mt-10"
          items={p.items.map((it, i) => ({
            id: `${section.id}-${String(i)}`,
            title: it.question,
            content: <p className="m-0 whitespace-pre-line">{it.answer}</p>,
          }))}
        />
      </div>
    </section>
  );
}

/** Approved reviews only (first names), each linking to its product. */
export async function TestimonialsSection({
  section,
}: {
  section: SectionInstance<'testimonials'>;
}) {
  const p = section.props;
  const r = await apiGetOrNull<{ testimonials: Testimonial[] }>(
    `/catalog/testimonials?minRating=${String(p.minRating)}&limit=${String(p.limit)}`,
  );
  const list = r?.testimonials ?? [];
  if (list.length === 0) return null;
  const id = `${section.id}-title`;
  return (
    <section aria-labelledby={id} className="reveal page-x pt-10 lg:pt-24">
      <SectionTitle id={id} eyebrow={p.eyebrow} heading={p.heading} align="center" />
      <ul className="m-0 mt-6 grid grid-cols-[minmax(0,1fr)] list-none gap-4 p-0 md:grid-cols-2 lg:mt-10 lg:grid-cols-3 lg:gap-6">
        {list.map((t) => (
          <li
            key={t.id}
            className="flex flex-col gap-3 rounded-[20px] border border-line p-5 lg:p-6"
          >
            <span className="text-[15px] text-rose">
              <span aria-hidden>{'★'.repeat(t.rating)}</span>
              <span className="sr-only">{t.rating} out of 5 stars</span>
            </span>
            <blockquote className="m-0 flex flex-col gap-1.5">
              <p className="m-0 text-[15px] font-medium text-ink">{t.title}</p>
              <p className="muted m-0 text-[14px] leading-[1.6]">{t.body}</p>
            </blockquote>
            <p className="m-0 mt-auto text-[13px] text-cocoa-700">
              {t.author} on{' '}
              <Link href={`/products/${t.product.slug}`} className="underline">
                {t.product.name}
              </Link>
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
