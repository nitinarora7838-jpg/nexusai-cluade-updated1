import fs from 'node:fs';
import { normalizeEmail } from '../../lib/unsubscribe-token';
import { classifyCityTier, inferIndustryKey, NEXUS_INDUSTRIES } from '../icp';
import { listLeads, upsertLeads } from '../store';
import type { CityTier, NewLeadInput, NexusIndustryKey, NexusServiceSlug, OutreachLead } from '../types';
import { fetchSuppressionSet } from '../unsubscribe-sync';

export interface CsvImportOptions {
  filePath: string;
  defaultTier?: CityTier;
  defaultService?: NexusServiceSlug;
  defaultIndustry?: Exclude<NexusIndustryKey, 'other'>;
}

export interface CsvImportResult {
  totalRows: number;
  skippedNoEmail: number;
  skippedDuplicate: number;
  skippedSuppressed: number;
  savedCount: number;
  savedLeads: OutreachLead[];
}

/** Minimal RFC-4180 CSV parser handling quoted commas, escaped quotes (""), and CRLF. */
export function parseCsv(content: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < content.length; i += 1) {
    const ch = content[i];
    if (inQuotes) {
      if (ch === '"' && content[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && content[i + 1] === '\n') i += 1;
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell.length > 0)) rows.push(row);
  }

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.replace(/^\uFEFF/, '').toLowerCase().trim());
  return rows.slice(1).map((vals) => {
    const record: Record<string, string> = {};
    headers.forEach((h, idx) => {
      record[h] = vals[idx] ?? '';
    });
    return record;
  });
}

function pickCol(row: Record<string, string>, keys: string[]): string | null {
  for (const k of keys) {
    const val = row[k]?.trim();
    if (val) return val;
  }
  return null;
}

/**
 * Imports leads from an Apollo CSV export (or generic B2B CSV), filters out
 * duplicates and unsubscribed emails, and persists them into the outreach store.
 */
export async function importLeadsFromCsv(opts: CsvImportOptions): Promise<CsvImportResult> {
  if (!fs.existsSync(opts.filePath)) {
    throw new Error(`CSV file not found: ${opts.filePath}`);
  }
  const raw = fs.readFileSync(opts.filePath, 'utf8');
  const records = parseCsv(raw);

  const [existingLeads, suppression] = await Promise.all([listLeads(), fetchSuppressionSet()]);
  const knownEmails = new Set(existingLeads.map((l) => normalizeEmail(l.email)));

  let skippedNoEmail = 0;
  let skippedDuplicate = 0;
  let skippedSuppressed = 0;
  const toInsert: NewLeadInput[] = [];

  for (const row of records) {
    const rawEmail = pickCol(row, ['email', 'work email', 'email address']);
    if (!rawEmail || !rawEmail.includes('@')) {
      skippedNoEmail += 1;
      continue;
    }
    const email = normalizeEmail(rawEmail);
    if (suppression.emails.has(email)) {
      skippedSuppressed += 1;
      continue;
    }
    if (knownEmails.has(email)) {
      skippedDuplicate += 1;
      continue;
    }
    knownEmails.add(email);

    const firstName = pickCol(row, ['first name', 'first_name']);
    const lastName = pickCol(row, ['last name', 'last_name']);
    const fullName =
      pickCol(row, ['name', 'full name', 'full_name']) ||
      ([firstName, lastName].filter(Boolean).join(' ') || null);
    const title = pickCol(row, ['title', 'job title']);
    const seniority = pickCol(row, ['seniority']);
    const companyName = pickCol(row, ['company', 'company name', 'company_name', 'organization']);
    const website = pickCol(row, ['website', 'company domain', 'domain']);
    const rawEmployees = pickCol(row, ['# employees', 'employees', 'company size', 'company_size']);
    const companySize = rawEmployees ? Number(rawEmployees.replace(/[^0-9]/g, '')) || null : null;
    const rawIndustry = pickCol(row, ['industry']);
    const keywords = pickCol(row, ['keywords', 'technologies']);
    const city = pickCol(row, ['city', 'company city']);
    const state = pickCol(row, ['state', 'company state']);
    const country = pickCol(row, ['country', 'company country']);
    const linkedinUrl = pickCol(row, ['person linkedin url', 'linkedin url', 'linkedin_url', 'linkedin']);
    const emailStatus = pickCol(row, ['email status', 'email_status']) || 'verified';

    const industryKey = opts.defaultIndustry ?? inferIndustryKey(rawIndustry, keywords);
    const detectedCityTier = classifyCityTier(city, country);
    const cityTier = detectedCityTier !== 'other' ? detectedCityTier : opts.defaultTier ?? 'other';
    const matchedService =
      opts.defaultService ??
      (industryKey !== 'other' ? NEXUS_INDUSTRIES[industryKey].defaultService : 'automation');

    toInsert.push({
      email,
      email_status: emailStatus.toLowerCase(),
      first_name: firstName,
      last_name: lastName,
      full_name: fullName,
      title,
      seniority,
      linkedin_url: linkedinUrl,
      company_name: companyName,
      company_domain: website ? website.replace(/^https?:\/\//i, '').replace(/\/.*$/, '') : null,
      company_size: companySize,
      industry: industryKey,
      city,
      state,
      country,
      city_tier: cityTier,
      account_tier: 'tier2',
      fit_score: 0,
      matched_service: matchedService,
      status: 'new',
    });
  }

  const { insertedOrUpdated } = await upsertLeads(toInsert);
  return {
    totalRows: records.length,
    skippedNoEmail,
    skippedDuplicate,
    skippedSuppressed,
    savedCount: insertedOrUpdated.length,
    savedLeads: insertedOrUpdated,
  };
}
