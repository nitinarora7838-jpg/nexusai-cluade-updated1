import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { normalizeEmail, tokenFor } from '../lib/unsubscribe-token';
import { getOutreachConfig } from './config';

/**
 * Generates the exact signed unsubscribe URL expected by app/unsubscribe/page.tsx
 * and app/api/unsubscribe/route.ts.
 */
export function buildUnsubscribeUrls(email: string): {
  pageUrl: string;
  oneClickApiUrl: string;
  hasSecret: boolean;
} {
  const { siteUrl, unsubscribeSecret } = getOutreachConfig();
  const normalized = normalizeEmail(email);
  const encodedEmail = Buffer.from(normalized, 'utf8').toString('base64url');
  const token = tokenFor(normalized);

  if (!token || !unsubscribeSecret) {
    return {
      pageUrl: `${siteUrl}/unsubscribe`,
      oneClickApiUrl: `${siteUrl}/api/unsubscribe`,
      hasSecret: false,
    };
  }

  const query = `e=${encodeURIComponent(encodedEmail)}&t=${encodeURIComponent(token)}`;
  return {
    pageUrl: `${siteUrl}/unsubscribe?${query}`,
    oneClickApiUrl: `${siteUrl}/api/unsubscribe?${query}`,
    hasSecret: true,
  };
}

/**
 * Fetches all unsubscribed emails from GET /api/unsubscribe/list using the
 * HMAC("unsubscribe-list") bearer key, merged with any local suppressed.txt entries.
 */
export async function fetchSuppressionSet(): Promise<{
  emails: Set<string>;
  remoteCount: number;
  localCount: number;
  remoteSynced: boolean;
}> {
  const { siteUrl, unsubscribeSecret } = getOutreachConfig();
  const suppressed = new Set<string>();
  let remoteCount = 0;
  let remoteSynced = false;

  if (unsubscribeSecret && unsubscribeSecret.length >= 32) {
    const bearerKey = createHmac('sha256', unsubscribeSecret).update('unsubscribe-list').digest('hex');
    try {
      const res = await fetch(`${siteUrl}/api/unsubscribe/list`, {
        headers: { Authorization: `Bearer ${bearerKey}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { unsubscribes?: Array<{ email: string }> };
        for (const entry of data.unsubscribes || []) {
          if (entry.email) {
            suppressed.add(normalizeEmail(entry.email));
            remoteCount += 1;
          }
        }
        remoteSynced = true;
      } else {
        console.warn(`[unsubscribe-sync] Remote list returned HTTP ${res.status}; continuing with local list.`);
      }
    } catch (err) {
      console.warn('[unsubscribe-sync] Could not reach remote /api/unsubscribe/list:', (err as Error).message);
    }
  }

  let localCount = 0;
  const localPath = path.join(process.cwd(), 'outreach', 'data', 'suppressed.txt');
  if (fs.existsSync(localPath)) {
    const lines = fs.readFileSync(localPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const clean = line.trim();
      if (!clean || clean.startsWith('#')) continue;
      suppressed.add(normalizeEmail(clean));
      localCount += 1;
    }
  }

  return { emails: suppressed, remoteCount, localCount, remoteSynced };
}
