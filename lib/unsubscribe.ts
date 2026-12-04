import { list, put } from '@vercel/blob';
import { decodeEmailParam, normalizeEmail } from '@/lib/unsubscribe-token';

export * from '@/lib/unsubscribe-token';

/** Storage half: one private Vercel Blob file per unsubscribed address. Server routes only. */

const PREFIX = 'unsubscribes/';

function pathFor(email: string): string {
  return `${PREFIX}${Buffer.from(normalizeEmail(email), 'utf8').toString('base64url')}.json`;
}

export async function recordUnsubscribe(email: string, source: 'page' | 'one-click'): Promise<void> {
  await put(pathFor(email), JSON.stringify({ email: normalizeEmail(email), at: new Date().toISOString(), source }), {
    access: 'private',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: 'application/json',
  });
}

export async function listUnsubscribes(): Promise<{ email: string; at: string }[]> {
  const out: { email: string; at: string }[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ prefix: PREFIX, cursor, limit: 1000 });
    for (const b of page.blobs) {
      const encoded = b.pathname.slice(PREFIX.length).replace(/\.json$/, '');
      const email = decodeEmailParam(encoded);
      if (email) out.push({ email, at: new Date(b.uploadedAt).toISOString() });
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return out;
}
