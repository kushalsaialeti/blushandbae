import Link from 'next/link';

/** Shown in the preview to anyone who isn't a signed-in admin allowed to see the draft. */
export function PreviewSignIn() {
  return (
    <section className="page-x flex flex-col items-start gap-4 py-16">
      <h1 className="h2 m-0">
        draft <span className="script">preview</span>
      </h1>
      <p className="muted m-0 max-w-[520px]">
        Drafts are only for the shop’s team. Sign in to the admin with access to this page to see
        it.
      </p>
      <Link href="/admin/login" className="btn btn-dark">
        admin sign in
      </Link>
    </section>
  );
}

/**
 * A thin bar over the draft when it's opened on its own, outside the builder, or over an older
 * published version opened from the history.
 */
export function PreviewBar({
  until,
  note,
  revision,
}: {
  until: 'published' | 'saved';
  note?: string;
  revision?: number;
}) {
  return (
    <p
      data-preview-bar
      className="m-0 bg-blush px-5 py-2 text-center text-[13px] text-ink"
      role="status"
    >
      {revision === undefined
        ? `Preview: shoppers don’t see changes until they’re ${until}.`
        : `Preview of version #${String(revision)} from the history. To use it again, restore it to the draft and publish.`}
      {note ? ` ${note}` : ''}
    </p>
  );
}
