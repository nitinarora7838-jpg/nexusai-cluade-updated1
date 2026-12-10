import { normalizeEmail } from '../../lib/unsubscribe-token';
import { getOutreachConfig, requireEnv } from '../config';
import {
  classifyCityTier,
  inferIndustryKey,
  locationsForTier,
  NEXUS_INDUSTRIES,
  NEXUS_SERVICES,
} from '../icp';
import { listLeads, upsertLeads } from '../store';
import type { CityTier, NewLeadInput, NexusIndustryKey, NexusServiceSlug, OutreachLead } from '../types';
import { fetchSuppressionSet } from '../unsubscribe-sync';

const APOLLO_BASE = 'https://api.apollo.io/api/v1';

interface ApolloSearchPerson {
  id: string;
  first_name?: string;
  last_name?: string;
  last_name_obfuscated?: string;
  title?: string;
  has_email?: boolean;
  organization?: {
    name?: string;
    primary_domain?: string;
  };
}

interface ApolloEnrichedPerson {
  id?: string;
  first_name?: string;
  last_name?: string;
  name?: string;
  title?: string;
  seniority?: string;
  email?: string;
  email_status?: string;
  linkedin_url?: string;
  city?: string;
  state?: string;
  country?: string;
  organization?: {
    name?: string;
    primary_domain?: string;
    website_url?: string;
    estimated_num_employees?: number;
    industry?: string;
    keywords?: string[];
  };
}

export interface ScrapeOptions {
  service?: NexusServiceSlug;
  industry?: Exclude<NexusIndustryKey, 'other'>;
  tier: CityTier;
  limit: number;
  maxPages?: number;
  dryRun?: boolean;
  customKeywords?: string[];
}

export interface ScrapeResult {
  candidatesFound: number;
  alreadyKnownSkipped: number;
  enrichedCount: number;
  suppressedSkipped: number;
  savedCount: number;
  savedLeads: OutreachLead[];
}

async function apolloPost<T>(endpoint: string, apiKey: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${APOLLO_BASE}${endpoint}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-cache',
      'X-Api-Key': apiKey,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Apollo ${endpoint} failed (${res.status}): ${errText.slice(0, 300)}`);
  }
  return (await res.json()) as T;
}

function buildSearchPayload(opts: ScrapeOptions, page: number, perPage: number): Record<string, unknown> {
  const serviceOffer = opts.service ? NEXUS_SERVICES[opts.service] : undefined;
  const industryProfile = opts.industry ? NEXUS_INDUSTRIES[opts.industry] : undefined;

  const titles = serviceOffer?.targetTitles ?? [
    'Founder',
    'Co-Founder',
    'CEO',
    'Managing Director',
    'Director',
    'Head of Operations',
    'Head of Sales',
  ];

  const keywords = [
    ...(industryProfile?.apolloKeywords ?? []),
    ...(opts.customKeywords ?? []),
  ];

  const payload: Record<string, unknown> = {
    page,
    per_page: perPage,
    person_titles: titles,
    person_locations: locationsForTier(opts.tier),
    organization_num_employees_ranges: ['1,10', '11,50', '51,200', '201,500'],
    contact_email_status: ['verified'],
  };

  if (keywords.length > 0) {
    payload.q_keywords = keywords.slice(0, 5).join(' OR ');
  }
  return payload;
}

/**
 * Apollo Prospector Agent:
 * 1) Searches free `/mixed_people/api_search` to collect candidate IDs with `has_email: true`.
 * 2) Skips IDs already in our store before spending enrichment credits.
 * 3) Enriches net-new candidates in batches of 10 via `/people/bulk_match`.
 * 4) Filters against `/api/unsubscribe/list` + local suppression list before saving.
 */
export async function runProspectorAgent(opts: ScrapeOptions): Promise<ScrapeResult> {
  const cfg = getOutreachConfig();
  const apiKey = requireEnv(cfg.apolloApiKey, 'APOLLO_API_KEY');

  const existingLeads = await listLeads();
  const knownPersonIds = new Set(existingLeads.map((l) => l.apollo_person_id).filter(Boolean));
  const knownEmails = new Set(existingLeads.map((l) => normalizeEmail(l.email)));

  const suppression = await fetchSuppressionSet();
  const maxPages = opts.maxPages ?? Math.max(1, Math.ceil((opts.limit * 2) / 25));
  const perPage = Math.min(25, Math.max(10, opts.limit));

  const candidateIds: string[] = [];
  let candidatesFound = 0;
  let alreadyKnownSkipped = 0;

  for (let page = 1; page <= maxPages && candidateIds.length < opts.limit; page += 1) {
    const payload = buildSearchPayload(opts, page, perPage);
    const searchRes = await apolloPost<{ people?: ApolloSearchPerson[] }>(
      '/mixed_people/api_search',
      apiKey,
      payload,
    );
    const people = searchRes.people ?? [];
    if (people.length === 0) break;

    for (const p of people) {
      candidatesFound += 1;
      if (!p.id || p.has_email === false) continue;
      if (knownPersonIds.has(p.id)) {
        alreadyKnownSkipped += 1;
        continue;
      }
      if (!candidateIds.includes(p.id)) {
        candidateIds.push(p.id);
      }
      if (candidateIds.length >= opts.limit) break;
    }
  }

  if (opts.dryRun) {
    return {
      candidatesFound,
      alreadyKnownSkipped,
      enrichedCount: 0,
      suppressedSkipped: 0,
      savedCount: 0,
      savedLeads: [],
    };
  }

  const enrichedPeople: ApolloEnrichedPerson[] = [];
  for (let i = 0; i < candidateIds.length; i += 10) {
    const batch = candidateIds.slice(i, i + 10);
    const enrichRes = await apolloPost<{ matches?: ApolloEnrichedPerson[] }>(
      '/people/bulk_match',
      apiKey,
      {
        reveal_personal_emails: false,
        reveal_phone_number: false,
        details: batch.map((id) => ({ id })),
      },
    );
    for (const m of enrichRes.matches ?? []) {
      if (m && m.email) enrichedPeople.push(m);
    }
  }

  let suppressedSkipped = 0;
  const toInsert: NewLeadInput[] = [];

  for (const person of enrichedPeople) {
    if (!person.email) continue;
    const email = normalizeEmail(person.email);
    if (suppression.emails.has(email)) {
      suppressedSkipped += 1;
      continue;
    }
    if (knownEmails.has(email)) {
      alreadyKnownSkipped += 1;
      continue;
    }
    knownEmails.add(email);

    const org = person.organization;
    const industryKey =
      opts.industry ??
      inferIndustryKey(org?.industry, Array.isArray(org?.keywords) ? org?.keywords.join(' ') : '');
    const defaultService =
      opts.service ??
      (industryKey !== 'other' ? NEXUS_INDUSTRIES[industryKey].defaultService : 'automation');

    toInsert.push({
      apollo_person_id: person.id ?? null,
      email,
      email_status: person.email_status ?? null,
      first_name: person.first_name ?? null,
      last_name: person.last_name ?? null,
      full_name: person.name ?? ([person.first_name, person.last_name].filter(Boolean).join(' ') || null),
      title: person.title ?? null,
      seniority: person.seniority ?? null,
      linkedin_url: person.linkedin_url ?? null,
      company_name: org?.name ?? null,
      company_domain: org?.primary_domain ?? null,
      company_size: org?.estimated_num_employees ?? null,
      industry: industryKey,
      city: person.city ?? null,
      state: person.state ?? null,
      country: person.country ?? null,
      city_tier: classifyCityTier(person.city, person.country) === 'other' ? opts.tier : classifyCityTier(person.city, person.country),
      account_tier: 'tier2',
      fit_score: 0,
      matched_service: defaultService,
      status: 'new',
      raw_apollo: person as unknown as Record<string, unknown>,
    });
  }

  const { insertedOrUpdated } = await upsertLeads(toInsert);
  return {
    candidatesFound,
    alreadyKnownSkipped,
    enrichedCount: enrichedPeople.length,
    suppressedSkipped,
    savedCount: insertedOrUpdated.length,
    savedLeads: insertedOrUpdated,
  };
}

interface ApolloSavedContact {
  id: string;
  person_id?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  name?: string | null;
  title?: string | null;
  seniority?: string | null;
  email?: string | null;
  email_status?: string | null;
  linkedin_url?: string | null;
  organization_name?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  organization?: {
    name?: string;
    primary_domain?: string;
    estimated_num_employees?: number;
    industry?: string;
    keywords?: string[];
  } | null;
}

export interface SyncContactsOptions {
  defaultTier?: CityTier;
  defaultService?: NexusServiceSlug;
  defaultIndustry?: Exclude<NexusIndustryKey, 'other'>;
  maxPages?: number;
}

/**
 * Syncs contacts already saved in your Apollo account via POST /api/v1/contacts/search.
 * Works on Apollo's Free plan (unlike /mixed_people/api_search).
 */
export async function syncApolloSavedContacts(opts: SyncContactsOptions = {}): Promise<{
  totalFetched: number;
  alreadyKnownSkipped: number;
  suppressedSkipped: number;
  savedCount: number;
}> {
  const cfg = getOutreachConfig();
  const apiKey = requireEnv(cfg.apolloApiKey, 'APOLLO_API_KEY');
  const [existingLeads, suppression] = await Promise.all([listLeads(), fetchSuppressionSet()]);
  const knownEmails = new Set(existingLeads.map((l) => normalizeEmail(l.email)));

  const maxPages = opts.maxPages ?? 10;
  let totalFetched = 0;
  let alreadyKnownSkipped = 0;
  let suppressedSkipped = 0;
  const toInsert: NewLeadInput[] = [];

  for (let page = 1; page <= maxPages; page += 1) {
    const res = await apolloPost<{
      contacts?: ApolloSavedContact[];
      pagination?: { total_pages?: number };
    }>('/contacts/search', apiKey, { page, per_page: 100 });

    const contacts = res.contacts ?? [];
    if (contacts.length === 0) break;

    for (const c of contacts) {
      totalFetched += 1;
      if (!c.email || !c.email.includes('@')) continue;
      const email = normalizeEmail(c.email);
      if (suppression.emails.has(email)) {
        suppressedSkipped += 1;
        continue;
      }
      if (knownEmails.has(email)) {
        alreadyKnownSkipped += 1;
        continue;
      }
      knownEmails.add(email);

      const org = c.organization;
      const industryKey =
        opts.defaultIndustry ??
        inferIndustryKey(
          org?.industry,
          [org?.name, c.organization_name, ...(Array.isArray(org?.keywords) ? org?.keywords ?? [] : [])]
            .filter(Boolean)
            .join(' '),
        );
      const detectedTier = classifyCityTier(c.city, c.country);
      const cityTier = detectedTier !== 'other' ? detectedTier : opts.defaultTier ?? 'other';
      const matchedService =
        opts.defaultService ??
        (industryKey !== 'other' ? NEXUS_INDUSTRIES[industryKey].defaultService : 'automation');

      toInsert.push({
        apollo_person_id: c.person_id ?? null,
        apollo_contact_id: c.id,
        email,
        email_status: c.email_status ?? 'verified',
        first_name: c.first_name ?? null,
        last_name: c.last_name ?? null,
        full_name: c.name ?? ([c.first_name, c.last_name].filter(Boolean).join(' ') || null),
        title: c.title ?? null,
        seniority: c.seniority ?? null,
        linkedin_url: c.linkedin_url ?? null,
        company_name: org?.name ?? c.organization_name ?? null,
        company_domain: org?.primary_domain ?? null,
        company_size: org?.estimated_num_employees ?? null,
        industry: industryKey,
        city: c.city ?? null,
        state: c.state ?? null,
        country: c.country ?? null,
        city_tier: cityTier,
        account_tier: 'tier2',
        fit_score: 0,
        matched_service: matchedService,
        status: 'new',
        raw_apollo: c as unknown as Record<string, unknown>,
      });
    }

    const totalPages = res.pagination?.total_pages ?? 1;
    if (page >= totalPages) break;
  }

  const { insertedOrUpdated } = await upsertLeads(toInsert);
  return {
    totalFetched,
    alreadyKnownSkipped,
    suppressedSkipped,
    savedCount: insertedOrUpdated.length,
  };
}
