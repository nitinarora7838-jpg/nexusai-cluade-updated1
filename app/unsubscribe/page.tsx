import type { Metadata } from 'next';
import { decodeEmailParam, isValidToken } from '@/lib/unsubscribe-token';
import { siteConfig } from '@/lib/site';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Unsubscribe',
  robots: { index: false, follow: false },
};

type Props = { searchParams: { e?: string; t?: string } };

export default function UnsubscribePage({ searchParams }: Props) {
  const e = typeof searchParams.e === 'string' ? searchParams.e : '';
  const t = typeof searchParams.t === 'string' ? searchParams.t : '';
  const email = decodeEmailParam(e);
  const valid = Boolean(email && isValidToken(email, t));

  return (
    <section aria-labelledby="unsubscribe-heading" className="py-16 sm:py-24">
      <div className="mx-auto max-w-content px-5 sm:px-6">
        <div className="glass-card mx-auto max-w-lg rounded-2xl p-8 sm:p-10">
          <p className="label-mono mb-[18px]">Email preferences</p>
          {valid ? (
            <>
              <h1 id="unsubscribe-heading" className="text-3xl font-semibold tracking-[-0.03em]">
                Unsubscribe from Nexus AI emails
              </h1>
              <p className="mt-4 leading-relaxed text-muted">
                Confirm below and we won’t email <span className="font-medium text-fg">{email}</span> again.
              </p>
              <form method="post" action={`/api/unsubscribe?e=${encodeURIComponent(e)}&t=${encodeURIComponent(t)}`}>
                <button
                  type="submit"
                  className="mt-8 inline-flex h-11 items-center justify-center rounded-lg bg-brand-solid px-6 font-medium text-white transition hover:bg-brand-solid-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  Confirm unsubscribe
                </button>
              </form>
            </>
          ) : (
            <>
              <h1 id="unsubscribe-heading" className="text-3xl font-semibold tracking-[-0.03em]">
                This link isn’t valid
              </h1>
              <p className="mt-4 leading-relaxed text-muted">
                It may have been cut short when it was copied. To stop our emails, just reply “no thanks” to any
                email from us, or write to{' '}
                <a href={`mailto:${siteConfig.email}?subject=Unsubscribe`} className="font-medium text-brand hover:underline">
                  {siteConfig.email}
                </a>
                .
              </p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
