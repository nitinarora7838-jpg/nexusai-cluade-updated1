import { NextRequest, NextResponse } from 'next/server';
import {
  decodeEmailParam,
  isUnsubscribeConfigured,
  isValidToken,
  recordUnsubscribe,
  removeUnsubscribe,
} from '@/lib/unsubscribe';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/unsubscribe?e=...&t=...[&action=resubscribe]
 *
 * Three callers:
 *  - The "Confirm unsubscribe" button on /unsubscribe (redirects to done?status=ok).
 *  - The "Resubscribe" button on /unsubscribe or /unsubscribe/done (redirects to done?status=resubscribed).
 *  - Gmail/Yahoo one-click unsubscribe (RFC 8058): body "List-Unsubscribe=One-Click"; answers 200.
 * GET does nothing here on purpose: link scanners open GET links, and must never mutate preferences.
 */
export async function POST(req: NextRequest) {
  const url = new URL(req.url);
  let e = url.searchParams.get('e');
  let t = url.searchParams.get('t');
  let action = url.searchParams.get('action');
  let oneClick = false;

  const type = req.headers.get('content-type') || '';
  if (type.includes('application/x-www-form-urlencoded') || type.includes('multipart/form-data')) {
    const form = await req.formData().catch(() => null);
    if (form) {
      oneClick = form.get('List-Unsubscribe') === 'One-Click';
      e = (form.get('e') as string | null) ?? e;
      t = (form.get('t') as string | null) ?? t;
      action = (form.get('action') as string | null) ?? action;
    }
  }

  const done = (status: 'ok' | 'resubscribed' | 'invalid' | 'error') => {
    if (oneClick) {
      return new NextResponse(status === 'ok' ? 'Unsubscribed' : 'Not processed', { status: status === 'ok' ? 200 : 400 });
    }
    const doneUrl = new URL('/unsubscribe/done', req.url);
    doneUrl.searchParams.set('status', status);
    if ((status === 'ok' || status === 'resubscribed') && e && t) {
      doneUrl.searchParams.set('e', e);
      doneUrl.searchParams.set('t', t);
    }
    return NextResponse.redirect(doneUrl, 303);
  };

  const email = decodeEmailParam(e);
  if (!email || !isValidToken(email, t)) return done('invalid');
  if (!isUnsubscribeConfigured()) {
    console.error('[unsubscribe] UNSUBSCRIBE_SECRET or BLOB_READ_WRITE_TOKEN is not set.');
    return done('error');
  }

  try {
    if (!oneClick && action === 'resubscribe') {
      await removeUnsubscribe(email);
      return done('resubscribed');
    }
    await recordUnsubscribe(email, oneClick ? 'one-click' : 'page', req.headers.get('user-agent'));
    return done('ok');
  } catch (err) {
    console.error('[unsubscribe] Failed to update preference:', err);
    return done('error');
  }
}
