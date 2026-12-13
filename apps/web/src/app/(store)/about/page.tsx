import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/layout/PageHeader';
import { buttonClass } from '@/components/ui/Button';
import { getContent } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  const { store } = await getContent();
  return { title: 'our story', description: store.tagline, alternates: { canonical: '/about' } };
}

/** Brand page: the intro from the canvas, the owner's story (once written) and Instagram. */
export default async function AboutPage() {
  const content = await getContent();
  const page = content.pages.about;
  const store = content.store;
  const instagram = { handle: store.instagramHandle, url: store.instagramUrl };
  return (
    <>
      <PageHeader
        id="about-title"
        eyebrow={page.eyebrow}
        before={page.heading.before}
        script={page.heading.script}
        after={page.heading.after}
      >
        {store.tagline}
      </PageHeader>

      <div className="page-x grid grid-cols-[minmax(0,1fr)] gap-10 py-10 lg:grid-cols-[minmax(0,720px)_1fr] lg:gap-16 lg:py-16">
        <div className="flex flex-col gap-5 text-[17px] leading-[1.7]">
          {page.intro ? <p className="m-0">{page.intro}</p> : null}
          {page.story.map((para) => (
            <p key={para} className="m-0">
              {para}
            </p>
          ))}
          <div className="mt-2 flex flex-wrap gap-3">
            <Link href="/shop?sort=newest" className={buttonClass({ variant: 'dark' })}>
              shop new in
            </Link>
            <Link href="/contact" className={buttonClass({ variant: 'line' })}>
              say hi
            </Link>
          </div>
        </div>

        <aside
          aria-labelledby="about-ig"
          className="flex flex-col gap-3 self-start rounded-[24px] border border-line bg-paper p-6 lg:p-8"
        >
          <div className="eyebrow">#blushandbae</div>
          <h2 id="about-ig" className="m-0 text-[26px] font-light tracking-[0.05em]">
            follow the <span className="script text-[34px]">drops</span>
          </h2>
          <p className="muted m-0 text-[15px]">
            See the latest pieces, and tag us in yours to be featured.
          </p>
          <a
            href={instagram.url}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClass({ variant: 'line', size: 'sm', className: 'w-fit' })}
          >
            {instagram.handle}
            <span className="sr-only"> on Instagram (opens in a new tab)</span>
          </a>
        </aside>
      </div>
    </>
  );
}
