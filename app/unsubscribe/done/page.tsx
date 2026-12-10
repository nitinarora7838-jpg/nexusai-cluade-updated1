import type { Metadata } from 'next';
import { siteConfig } from '@/lib/site';
import { decodeEmailParam, isValidToken } from '@/lib/unsubscribe-token';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Email preferences',
  robots: { index: false, follow: false },
};

type Props = { searchParams: { status?: string; e?: string; t?: string } };

const messages = {
  ok: {
    title: 'You’re unsubscribed',
    text: 'You won’t receive any more emails from Nexus AI. Sorry for the interruption.',
  },
  resubscribed: {
    title: 'You’re resubscribed',
    text: 'Welcome back — we’ve re-enabled Nexus AI email updates for your address.',
  },
  invalid: {
    title: 'This link isn’t valid',
    text: 'We couldn’t match this link to an email address. Reply “no thanks” to our email and we’ll remove you by hand.',
  },
  error: {
    title: 'Something went wrong',
    text: 'We couldn’t save your request just now. Please reply “no thanks” to our email, or try the link again in a minute.',
  },
} as const;

export default function UnsubscribeDonePage({ searchParams }: Props) {
  const status = searchParams.status;
  const key =
    status === 'ok' || status === 'resubscribed' || status === 'invalid' ? status : 'error';
  const m = messages[key];

  const e = typeof searchParams.e === 'string' ? searchParams.e : '';
  const t = typeof searchParams.t === 'string' ? searchParams.t : '';
  const email = decodeEmailParam(e);
  const valid = Boolean(email && isValidToken(email, t));

  return (
    <section aria-labelledby="unsubscribed-heading" className="py-16 sm:py-24">
      <div className="mx-auto max-w-content px-5 sm:px-6">
        <div className="glass-card mx-auto max-w-lg rounded-2xl p-8 sm:p-10">
          <p className="label-mono mb-[18px]">Email preferences</p>
          <h1 id="unsubscribed-heading" className="text-3xl font-semibold tracking-[-0.03em]">
            {m.title}
          </h1>
          <p className="mt-4 leading-relaxed text-muted">{m.text}</p>

          {valid && key === 'ok' && (
            <div className="mt-7 border-t border-line pt-6">
              <p className="text-sm text-muted">
                Unsubscribed <span className="font-medium text-fg">{email}</span> by mistake?
              </p>
              <form
                method="post"
                action={`/api/unsubscribe?e=${encodeURIComponent(e)}&t=${encodeURIComponent(t)}&action=resubscribe`}
              >
                <button
                  type="submit"
                  className="mt-3 inline-flex h-10 items-center justify-center rounded-lg border border-line-2 px-5 text-sm font-medium text-fg transition hover:border-brand hover:text-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  Resubscribe
                </button>
              </form>
            </div>
          )}

          {valid && key === 'resubscribed' && (
            <div className="mt-7 border-t border-line pt-6">
              <p className="text-sm text-muted">
                Enabled for <span className="font-medium text-fg">{email}</span>. Changed your mind?
              </p>
              <form method="post" action={`/api/unsubscribe?e=${encodeURIComponent(e)}&t=${encodeURIComponent(t)}`}>
                <button
                  type="submit"
                  className="mt-3 inline-flex h-10 items-center justify-center rounded-lg border border-line-2 px-5 text-sm font-medium text-muted transition hover:border-brand hover:text-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  Unsubscribe again
                </button>
              </form>
            </div>
          )}

          <p className="mt-6 text-sm text-muted">
            Questions? Write to{' '}
            <a href={`mailto:${siteConfig.email}`} className="font-medium text-brand hover:underline">
              {siteConfig.email}
            </a>
            .
          </p>
        </div>
      </div>
    </section>
  );
}
