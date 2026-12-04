import { NextRequest, NextResponse } from 'next/server';
import { isUnsubscribeConfigured, isValidListKey, listUnsubscribes } from '@/lib/unsubscribe';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/unsubscribe/list — for the outreach sending script only (Bearer key derived from UNSUBSCRIBE_SECRET). */
export async function GET(req: NextRequest) {
  if (!isUnsubscribeConfigured()) {
    return NextResponse.json({ error: 'Unsubscribe storage is not configured.' }, { status: 503 });
  }
  if (!isValidListKey(req.headers.get('authorization'))) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }
  try {
    const unsubscribes = await listUnsubscribes();
    return NextResponse.json(
      { count: unsubscribes.length, unsubscribes },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    console.error('[unsubscribe] Failed to list unsubscribes:', err);
    return NextResponse.json({ error: 'Could not read the list.' }, { status: 500 });
  }
}
