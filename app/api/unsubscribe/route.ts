import { NextRequest, NextResponse } from 'next/server';
import { decodeEmailParam, isUnsubscribeConfigured, isValidToken, recordUnsubscribe } from '@/lib/unsubscribe';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/unsubscribe?e=...&t=...
 *
 * Two callers:
 *  - The "Confirm unsubscribe" button on /unsubscribe (a form post; we redirect to the done page).
 *  - Gmail/Yahoo one-click unsubscribe (RFC 8058): body "List-Unsubscribe=One-Click"; we answer 200.
 * GET does nothing here on purpose: link scanners open GET links, and must never unsubscribe anyone.
 */
export async function POST(req: NextRequest) {
  const url = new URL(req.url);
  let e = url.searchParams.get('e');
  let t = url.searchParams.get('t');
  let oneClick = false;

  const type = req.headers.get('content-type') || '';
  if (type.includes('application/x-www-form-urlencoded') || type.includes('multipart/form-data')) {
    const form = await req.formData().catch(() => null);
    if (form) {
      oneClick = form.get('List-Unsubscribe') === 'One-Click';
      e = (form.get('e') as string | null) ?? e;
      t = (form.get('t') as string | null) ?? t;
    }
  }

  const done = (status: 'ok' | 'invalid' | 'error') =>
    oneClick
      ? new NextResponse(status === 'ok' ? 'Unsubscribed' : 'Not processed', { status: status === 'ok' ? 200 : 400 })
      : NextResponse.redirect(new URL(`/unsubscribe/done?status=${status}`, req.url), 303);

  const email = decodeEmailParam(e);
  if (!email || !isValidToken(email, t)) return done('invalid');
  if (!isUnsubscribeConfigured()) {
    console.error('[unsubscribe] UNSUBSCRIBE_SECRET or BLOB_READ_WRITE_TOKEN is not set.');
    return done('error');
  }

  try {
    await recordUnsubscribe(email, oneClick ? 'one-click' : 'page', req.headers.get('user-agent'));
    return done('ok');
  } catch (err) {
    console.error('[unsubscribe] Failed to record unsubscribe:', err);
    return done('error');
  }
}
