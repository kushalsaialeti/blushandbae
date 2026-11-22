import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/layout/PageHeader';
import { buttonClass } from '@/components/ui/Button';
import { storeConfig, whatsappUrl } from '@/lib/config';
import { POLICY_META, publishedPolicies } from '@/lib/policies';
import { liveLinks } from '@/lib/routes';

export const metadata: Metadata = {
  title: 'contact',
  description: 'Ways to reach blush & bae.',
  alternates: { canonical: '/contact' },
};

interface ContactOption {
  title: string;
  detail: string;
  href: string;
  action: string;
  external: boolean;
}

/** Only channels the owner has set up are listed (rule 8); Instagram is always there. */
function contactOptions(): ContactOption[] {
  const c = storeConfig;
  const wa = whatsappUrl();
  return [
    ...(wa
      ? [
          {
            title: 'whatsapp',
            detail: c.whatsappHours ? `replies ${c.whatsappHours}` : 'message us any time',
            href: wa,
            action: 'chat on whatsapp',
            external: true,
          },
        ]
      : []),
    {
      title: 'instagram',
      detail: `DM us at ${c.instagram.handle}`,
      href: c.instagram.url,
      action: 'open instagram',
      external: true,
    },
    ...(c.supportEmail
      ? [
          {
            title: 'email',
            detail: c.supportEmail,
            href: `mailto:${c.supportEmail}`,
            action: 'write to us',
            external: false,
          },
        ]
      : []),
    ...(c.supportPhone
      ? [
          {
            title: 'phone',
            detail: c.supportPhone,
            href: `tel:${c.supportPhone.replace(/[^\d+]/g, '')}`,
            action: 'call us',
            external: false,
          },
        ]
      : []),
  ];
}

/** Contact options, the store (once its address is set) and the help pages. */
export default function ContactPage() {
  const { store, legal } = storeConfig;
  const help = [
    ...liveLinks([{ label: 'track an order', href: '/track' }]),
    ...publishedPolicies().map((s) => ({ label: POLICY_META[s].label, href: `/policies/${s}` })),
  ];
  const hasLegal = Boolean(legal.businessName ?? legal.gstin ?? legal.grievanceOfficer);

  return (
    <>
      <PageHeader id="contact-title" eyebrow="contact" before="come say" script="hi">
        Questions about an order, a gift or a custom name? We’d love to help.
      </PageHeader>

      <div className="page-x flex flex-col gap-12 py-10 lg:py-16">
        <section aria-labelledby="reach-title">
          <h2 id="reach-title" className="eyebrow m-0 font-medium">
            reach us
          </h2>
          <ul className="m-0 mt-4 grid list-none gap-4 p-0 md:grid-cols-2 lg:grid-cols-4">
            {contactOptions().map((o) => (
              <li
                key={o.title}
                className="flex flex-col gap-2 rounded-[20px] border border-line bg-paper p-6"
              >
                <h3 className="m-0 text-[20px] font-light tracking-[0.05em]">{o.title}</h3>
                <p className="muted m-0 text-[15px] break-words">{o.detail}</p>
                <a
                  href={o.href}
                  {...(o.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                  className={buttonClass({ variant: 'line', size: 'sm', className: 'mt-2 w-fit' })}
                >
                  {o.action}
                  {o.external ? <span className="sr-only"> (opens in a new tab)</span> : null}
                </a>
              </li>
            ))}
          </ul>
        </section>

        {store.address ? (
          <section
            aria-labelledby="store-title"
            className="rounded-[24px] bg-ink p-6 text-paper lg:p-11"
          >
            <div className="text-[12px] tracking-[0.24em] text-petal">visit us</div>
            <h2
              id="store-title"
              className="mt-2 mb-0 text-[30px] font-light tracking-[0.05em] lg:text-[40px]"
            >
              our <span className="script text-[40px] text-petal lg:text-[52px]">store</span>
            </h2>
            <p className="my-3 text-[15px] leading-[1.6] text-petal">
              {store.address}
              {store.hours ? (
                <>
                  <br />
                  {store.hours}
                </>
              ) : null}
            </p>
            {store.mapsUrl ? (
              <a
                href={store.mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonClass({ variant: 'light', size: 'sm' })}
              >
                get directions<span className="sr-only"> (opens in a new tab)</span>
              </a>
            ) : null}
          </section>
        ) : null}

        <section aria-labelledby="help-title">
          <h2 id="help-title" className="eyebrow m-0 font-medium">
            help
          </h2>
          <ul className="m-0 mt-3 flex list-none flex-wrap gap-2 p-0">
            {help.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="chip">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {hasLegal ? (
          <section aria-labelledby="legal-title" className="text-[14px] leading-[1.7]">
            <h2 id="legal-title" className="eyebrow m-0 font-medium">
              business details
            </h2>
            <dl className="m-0 mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
              {legal.businessName ? (
                <>
                  <dt className="muted">registered name</dt>
                  <dd className="m-0">{legal.businessName}</dd>
                </>
              ) : null}
              {legal.gstin ? (
                <>
                  <dt className="muted">GSTIN</dt>
                  <dd className="m-0">{legal.gstin}</dd>
                </>
              ) : null}
              {legal.grievanceOfficer ? (
                <>
                  <dt className="muted">grievance officer</dt>
                  <dd className="m-0">{legal.grievanceOfficer}</dd>
                </>
              ) : null}
            </dl>
          </section>
        ) : null}
      </div>
    </>
  );
}
