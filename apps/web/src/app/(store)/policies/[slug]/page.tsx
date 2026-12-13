import type { StorefrontSettings } from '@bb/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/layout/PageHeader';
import { isPolicySlug, POLICY_META, policyFacts } from '@/lib/policies';
import { apiGet, getContent, SETTINGS_TAG } from '@/lib/server';
import { publishedPolicies } from '@/lib/site-content';

export async function generateMetadata(props: PageProps<'/policies/[slug]'>): Promise<Metadata> {
  const { slug } = await props.params;
  if (!isPolicySlug(slug)) return {};
  return {
    title: POLICY_META[slug].label,
    alternates: { canonical: `/policies/${slug}` },
  };
}

/**
 * A policy page: the rules checkout applies today (shipping, COD) and the owner's text. The
 * settings are fetched without the shell's fallback, so a policy never shows guessed numbers.
 */
export default async function PolicyPage(props: PageProps<'/policies/[slug]'>) {
  const { slug } = await props.params;
  const content = await getContent();
  const published = publishedPolicies(content.pages);
  if (!isPolicySlug(slug) || !published.includes(slug)) notFound();
  const meta = POLICY_META[slug];
  const text = content.pages.policies[slug].paragraphs;
  const facts = policyFacts(
    slug,
    await apiGet<StorefrontSettings>('/catalog/settings', { revalidate: 30, tags: [SETTINGS_TAG] }),
  );
  const others = published.filter((s) => s !== slug);

  return (
    <>
      <PageHeader id="policy-title" eyebrow="policies" before={meta.before} script={meta.script} />
      <div className="page-x grid grid-cols-[minmax(0,1fr)] gap-10 py-10 lg:grid-cols-[minmax(0,720px)_1fr] lg:gap-16 lg:py-16">
        <article className="flex flex-col gap-8 text-[16px] leading-[1.7]">
          {facts.length ? (
            <section
              aria-labelledby="policy-facts"
              className="rounded-[20px] border border-line p-6 lg:p-8"
            >
              <h2 id="policy-facts" className="eyebrow m-0 font-medium">
                how it works at checkout
              </h2>
              <ul className="m-0 mt-4 flex list-none flex-col gap-3 p-0">
                {facts.map((f) => (
                  <li key={f} className="flex gap-2.5">
                    <span aria-hidden className="text-rose">
                      ♡
                    </span>
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {text.map((para) => (
            <p key={para} className="m-0">
              {para}
            </p>
          ))}
        </article>
        {others.length ? (
          <nav aria-label="Other policies" className="text-[15px]">
            <h2 className="eyebrow m-0 font-medium">more policies</h2>
            <ul className="m-0 mt-3 flex list-none flex-col p-0">
              {others.map((s) => (
                <li key={s}>
                  <Link href={`/policies/${s}`} className="flex min-h-11 items-center">
                    {POLICY_META[s].label}
                  </Link>
                </li>
              ))}
              <li>
                <Link href="/contact" className="flex min-h-11 items-center">
                  contact us
                </Link>
              </li>
            </ul>
          </nav>
        ) : null}
      </div>
    </>
  );
}
