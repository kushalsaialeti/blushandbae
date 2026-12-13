import Link from 'next/link';
import { Wordmark } from '@/components/brand/Wordmark';
import { Accordion } from '@/components/ui/Accordion';
import type { NavigationContent, PolicySlug, StoreContent } from '@bb/shared';
import { liveLinks } from '@/lib/routes';
import { whatsappUrl } from '@/lib/site-content';

/** Deeprose band, ivory wordmark, link columns (accordion on mobile), payment line. */
export function Footer({
  navigation,
  store,
  published,
}: {
  navigation: NavigationContent;
  store: StoreContent;
  published: readonly PolicySlug[];
}) {
  const wa = whatsappUrl(store);
  const footerColumns = navigation.footer
    .map((c) => ({ ...c, links: liveLinks(c.links, published) }))
    .filter((c) => c.links.length > 0);
  const year = new Date().getFullYear();
  return (
    <footer className="ftr">
      <div className="page-x pt-[30px] pb-[calc(var(--tabbar-h)+24px)] lg:pt-16 lg:pb-7">
        <div
          className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[2fr_repeat(var(--cols),minmax(0,1fr))]"
          style={{ ['--cols' as string]: Math.max(1, footerColumns.length) }}
        >
          <div className="text-center lg:text-left">
            <Link href="/" aria-label="blush & bae home" className="tap-44 inline-block">
              <Wordmark height={40} tone="ivory" alt="" className="mx-auto lg:mx-0" />
            </Link>
            <p className="mx-auto mt-4 mb-0 max-w-[300px] text-[14px] leading-[1.6] text-paper lg:mx-0">
              {navigation.footerBlurb}
            </p>
            <div className="mt-[18px] flex justify-center gap-2.5 text-[14px] lg:justify-start">
              <a
                href={store.instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center rounded-pill border border-blush-ink px-3.5"
              >
                instagram<span className="sr-only"> (opens in a new tab)</span>
              </a>
              {wa ? (
                <a
                  href={wa}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center rounded-pill border border-blush-ink px-3.5"
                >
                  whatsapp<span className="sr-only"> (opens in a new tab)</span>
                </a>
              ) : null}
            </div>
          </div>

          {/* Desktop: four columns. */}
          {footerColumns.map((col) => (
            <nav
              key={col.title}
              aria-label={col.title}
              className="hidden flex-col gap-[9px] text-[14px] lg:flex"
            >
              <h2 className="colh m-0 font-normal">{col.title}</h2>
              {col.links.map((l) => (
                <Link key={l.href + l.label} href={l.href} className="py-0.5">
                  {l.label}
                </Link>
              ))}
            </nav>
          ))}

          {/* Mobile: accordion columns. */}
          <div className="lg:hidden">
            <Accordion
              tone="on-dark"
              items={footerColumns.map((col) => ({
                id: col.title,
                title: col.title,
                content: (
                  <nav aria-label={col.title} className="flex flex-col">
                    {col.links.map((l) => (
                      <Link key={l.href + l.label} href={l.href} className="py-1.5 leading-[1.6]">
                        {l.label}
                      </Link>
                    ))}
                  </nav>
                ),
              }))}
            />
          </div>
        </div>

        <div className="mt-[18px] flex flex-col items-center gap-2 border-blush-ink/40 pt-[22px] lg:border-t text-[12px] text-paper lg:mt-12 lg:flex-row lg:justify-between">
          <span>
            © {year} blush &amp; bae{navigation.footerNote ? ` · ${navigation.footerNote}` : ''}
          </span>
          {navigation.footerPayments ? <span>{navigation.footerPayments}</span> : null}
        </div>
      </div>
    </footer>
  );
}
