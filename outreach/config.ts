import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

let loaded = false;

export function loadOutreachEnv(): void {
  if (loaded) return;
  loaded = true;
  const root = process.cwd();
  for (const filename of ['.env.local', '.env']) {
    const filePath = path.join(root, filename);
    if (fs.existsSync(filePath)) {
      dotenv.config({ path: filePath, override: false });
    }
  }
}

export interface OutreachConfig {
  siteUrl: string;
  apolloApiKey: string;
  apolloEmailAccountId: string;
  apolloSequenceId: string;
  geminiApiKey: string;
  geminiModel: string;
  unsubscribeSecret: string;
  fromName: string;
  fromTitle: string;
  fromEmail: string;
  replyTo: string;
  postalAddress: string;
  gsuiteHost: string;
  gsuitePort: number;
  gsuiteUser: string;
  gsuiteAppPassword: string;
  brevoApiKey: string;
  dailyCap: number;
  sendDelayMs: number;
  businessHoursOnly: boolean;
}

export function getOutreachConfig(): OutreachConfig {
  loadOutreachEnv();
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.nexus-aisolution.com').replace(/\/+$/, '');
  const fromEmail = (process.env.OUTREACH_FROM_EMAIL || process.env.GSUITE_USER || 'info@nexus-aisolution.com').trim();
  const replyTo = (process.env.OUTREACH_REPLY_TO || fromEmail).trim();

  return {
    siteUrl,
    apolloApiKey: (process.env.APOLLO_API_KEY || '').trim(),
    apolloEmailAccountId: (process.env.APOLLO_EMAIL_ACCOUNT_ID || '').trim(),
    apolloSequenceId: (process.env.APOLLO_SEQUENCE_ID || '').trim(),
    geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
    geminiModel: (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim(),
    unsubscribeSecret: (process.env.UNSUBSCRIBE_SECRET || '').trim(),
    fromName: (process.env.OUTREACH_FROM_NAME || 'Nitin Arora').trim(),
    fromTitle: (process.env.OUTREACH_FROM_TITLE || 'Founder, Nexus AI').trim(),
    fromEmail,
    replyTo,
    postalAddress: (
      process.env.OUTREACH_POSTAL_ADDRESS ||
      '14th Floor, Tower 5, Block B, Candor Techspace, Sector 62, Noida, UP 201309, India'
    ).trim(),
    gsuiteHost: (process.env.GSUITE_SMTP_HOST || 'smtp.gmail.com').trim(),
    gsuitePort: Number(process.env.GSUITE_SMTP_PORT || '465'),
    gsuiteUser: (process.env.GSUITE_USER || '').trim(),
    gsuiteAppPassword: (process.env.GSUITE_APP_PASSWORD || '').trim(),
    brevoApiKey: (process.env.BREVO_API_KEY || '').trim(),
    dailyCap: Math.max(1, Number(process.env.OUTREACH_DAILY_CAP || '35')),
    sendDelayMs: Math.max(500, Number(process.env.OUTREACH_SEND_DELAY_MS || '4000')),
    businessHoursOnly: process.env.OUTREACH_BUSINESS_HOURS_ONLY !== 'false',
  };
}

export function requireEnv(value: string, name: string): string {
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}. Add it to .env.local.`);
  }
  return value;
}
