import { createHmac, timingSafeEqual } from 'crypto';

/**
 * Email unsubscribes for Nexus AI outreach.
 *
 * Each outreach email links to /unsubscribe?e=<email, base64url>&t=<token>. The token is an HMAC of the
 * address made with UNSUBSCRIBE_SECRET, which only this site and the sending script know, so nobody can
 * unsubscribe an address they weren't emailed at. Unsubscribes are kept in a private Vercel Blob store
 * (BLOB_READ_WRITE_TOKEN), one small file per address, and the sending script fetches the list from
 * /api/unsubscribe/list before every run.
 */



function secret(): string | null {
  // Trim: a value pasted into the Vercel dashboard can pick up a stray space or line break.
  const s = process.env.UNSUBSCRIBE_SECRET?.trim();
  return s && s.length >= 32 ? s : null;
}

export function isUnsubscribeConfigured(): boolean {
  return Boolean(secret() && process.env.BLOB_READ_WRITE_TOKEN);
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

const EMAIL_RE = /^[^@\s,;<>]+@[^@\s,;<>]+\.[A-Za-z]{2,}$/;

export function decodeEmailParam(e: string | null | undefined): string | null {
  if (!e || e.length > 400) return null;
  try {
    const email = normalizeEmail(Buffer.from(e, 'base64url').toString('utf8'));
    return EMAIL_RE.test(email) ? email : null;
  } catch {
    return null;
  }
}

function hmacHex(message: string): string | null {
  const s = secret();
  if (!s) return null;
  return createHmac('sha256', s).update(message).digest('hex');
}

/** The first 32 hex characters of HMAC-SHA256(secret, email). Must match the sending script. */
export function tokenFor(email: string): string | null {
  const h = hmacHex(normalizeEmail(email));
  return h ? h.slice(0, 32) : null;
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export function isValidToken(email: string, token: string | null | undefined): boolean {
  const expected = tokenFor(email);
  return Boolean(expected && token && safeEqual(expected, token.trim().toLowerCase()));
}

/**
 * Bearer key for reading the list: HMAC(secret, "unsubscribe-list"), so the secret itself never travels.
 */
export function isValidListKey(authHeader: string | null): boolean {
  const expected = hmacHex('unsubscribe-list');
  const m = authHeader?.match(/^Bearer\s+(\S+)$/i);
  return Boolean(expected && m && safeEqual(expected, m[1].toLowerCase()));
}
