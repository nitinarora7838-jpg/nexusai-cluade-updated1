import type { Metadata } from 'next';
import { siteConfig } from '@/lib/site';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Unsubscribed',
  robots: { index: false, follow: false },
};

type Props = { searchParams: { status?: string } };

const messages = {
  ok: {
    title: 'You’re unsubscribed',
    text: 'You won’t receive any more emails from Nexus AI. Sorry for the interruption.',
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
  const key = searchParams.status === 'ok' || searchParams.status === 'invalid' ? searchParams.status : 'error';
  const m = messages[key];
  return (
    <section aria-labelledby="unsubscribed-heading" className="py-16 sm:py-24">
      <div className="mx-auto max-w-content px-5 sm:px-6">
        <div className="glass-card mx-auto max-w-lg rounded-2xl p-8 sm:p-10">
          <p className="label-mono mb-[18px]">Email preferences</p>
          <h1 id="unsubscribed-heading" className="text-3xl font-semibold tracking-[-0.03em]">
            {m.title}
          </h1>
          <p className="mt-4 leading-relaxed text-muted">{m.text}</p>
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
