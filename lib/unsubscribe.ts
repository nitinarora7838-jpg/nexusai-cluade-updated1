import { del, get, list, put } from '@vercel/blob';
import { decodeEmailParam, normalizeEmail } from '@/lib/unsubscribe-token';

export * from '@/lib/unsubscribe-token';

/** Storage half: one private Vercel Blob file per unsubscribed address. Server routes only. */

const PREFIX = 'unsubscribes/';

function pathFor(email: string): string {
  return `${PREFIX}${Buffer.from(normalizeEmail(email), 'utf8').toString('base64url')}.json`;
}

export type UnsubscribeSource = 'page' | 'one-click';

/**
 * Store one unsubscribe. `userAgent` (shortened) helps tell a person pressing the button apart from a mail
 * provider or company security system sending the one-click request automatically.
 */
export async function recordUnsubscribe(email: string, source: UnsubscribeSource, userAgent?: string | null): Promise<void> {
  const record = {
    email: normalizeEmail(email),
    at: new Date().toISOString(),
    source,
    userAgent: (userAgent || '').slice(0, 200),
  };
  await put(pathFor(email), JSON.stringify(record), {
    access: 'private',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: 'application/json',
  });
}

export type UnsubscribeEntry = { email: string; at: string; source: UnsubscribeSource | 'unknown'; userAgent: string };

async function readRecord(pathname: string): Promise<{ source?: string; userAgent?: string; at?: string } | null> {
  try {
    const res = await get(pathname, { access: 'private' });
    if (!res || res.statusCode !== 200) return null;
    return JSON.parse(await new Response(res.stream).text());
  } catch {
    return null;
  }
}

export async function isUnsubscribed(email: string): Promise<boolean> {
  return (await readRecord(pathFor(email))) !== null;
}

export async function removeUnsubscribe(email: string): Promise<void> {
  await del(pathFor(email));
}

export async function listUnsubscribes(): Promise<UnsubscribeEntry[]> {
  const out: UnsubscribeEntry[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ prefix: PREFIX, cursor, limit: 1000 });
    const entries = await Promise.all(
      page.blobs.map(async (b) => {
        const encoded = b.pathname.slice(PREFIX.length).replace(/\.json$/, '');
        const email = decodeEmailParam(encoded);
        if (!email) return null;
        const rec = await readRecord(b.pathname);
        const source: UnsubscribeEntry['source'] =
          rec?.source === 'page' || rec?.source === 'one-click' ? rec.source : 'unknown';
        return {
          email,
          at: rec?.at || new Date(b.uploadedAt).toISOString(),
          source,
          userAgent: rec?.userAgent || '',
        };
      }),
    );
    for (const e of entries) if (e) out.push(e);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return out;
}
