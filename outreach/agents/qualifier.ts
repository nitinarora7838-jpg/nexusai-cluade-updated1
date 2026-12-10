import { classifyCityTier, inferIndustryKey, NEXUS_INDUSTRIES } from '../icp';
import { listLeads, updateLead } from '../store';
import type { AccountTier, CityTier, NexusServiceSlug, OutreachLead } from '../types';

export interface QualifyOptions {
  reprocessAll?: boolean;
  forceService?: NexusServiceSlug;
}

export interface QualifyResult {
  processed: number;
  tier1Count: number;
  tier2Count: number;
  skippedCount: number;
}

const SKIP_EMAIL_PREFIXES = ['noreply@', 'no-reply@', 'donotreply@', 'mailer-daemon@', 'postmaster@'];

const TIER1_TITLES = [
  'founder',
  'co-founder',
  'cofounder',
  'ceo',
  'chief executive',
  'managing director',
  'owner',
  'partner',
  'president',
  'director',
];

const TIER2_TITLES = [
  'vp',
  'vice president',
  'head of',
  'chief operating',
  'coo',
  'cto',
  'general manager',
  'manager',
  'lead',
];

function pickServiceForLead(lead: OutreachLead, forceService?: NexusServiceSlug): NexusServiceSlug {
  if (forceService) return forceService;
  const title = (lead.title || '').toLowerCase();
  const industry = lead.industry !== 'other' ? lead.industry : inferIndustryKey(lead.industry, lead.company_name);

  if (title.includes('operations') || title.includes('coo') || title.includes('supply chain') || title.includes('crm')) {
    return 'automation';
  }
  if (title.includes('support') || title.includes('e-commerce') || title.includes('ecommerce')) {
    return 'chatbots';
  }
  if (title.includes('marketing') || title.includes('growth') || title.includes('customer experience')) {
    return 'voice-chat';
  }
  if (title.includes('sales') || title.includes('admissions') || title.includes('clinic') || title.includes('broker') || title.includes('principal')) {
    return 'voice-agents';
  }
  if (industry !== 'other') {
    return NEXUS_INDUSTRIES[industry].defaultService;
  }
  return 'automation';
}

export function scoreLead(
  lead: OutreachLead,
  forceService?: NexusServiceSlug,
): {
  cityTier: CityTier;
  accountTier: AccountTier;
  fitScore: number;
  matchedService: NexusServiceSlug;
  reason: string;
  shouldSkip: boolean;
} {
  const email = lead.email.toLowerCase();
  if (SKIP_EMAIL_PREFIXES.some((p) => email.startsWith(p))) {
    return {
      cityTier: lead.city_tier,
      accountTier: 'tier2',
      fitScore: 0,
      matchedService: lead.matched_service,
      reason: 'Skipped non-human mailbox prefix',
      shouldSkip: true,
    };
  }

  const detectedCityTier = classifyCityTier(lead.city, lead.country);
  const cityTier: CityTier = detectedCityTier !== 'other' ? detectedCityTier : lead.city_tier;
  const title = (lead.title || '').toLowerCase();
  const seniority = (lead.seniority || '').toLowerCase();

  let score = 20;
  const reasons: string[] = [];

  const isTier1Title =
    TIER1_TITLES.some((t) => title.includes(t)) ||
    ['founder', 'c_suite', 'owner', 'partner'].includes(seniority);
  const isTier2Title =
    !isTier1Title &&
    (TIER2_TITLES.some((t) => title.includes(t)) || ['vp', 'head', 'director', 'manager'].includes(seniority));

  if (isTier1Title) {
    score += 35;
    reasons.push('decision-maker title');
  } else if (isTier2Title) {
    score += 22;
    reasons.push('department head/manager');
  } else {
    score += 8;
  }

  if (lead.industry !== 'other') {
    score += 20;
    reasons.push(`core ICP (${lead.industry})`);
  }

  if (lead.company_size !== null) {
    if (lead.company_size >= 10 && lead.company_size <= 500) {
      score += 15;
      reasons.push(`ideal size (${lead.company_size})`);
    } else if (lead.company_size > 0) {
      score += 7;
    }
  }

  if ((lead.email_status || '').toLowerCase() === 'verified') {
    score += 10;
    reasons.push('verified email');
  }

  if (cityTier === 'tier1' || cityTier === 'tier2' || cityTier === 'us' || cityTier === 'australia' || cityTier === 'global') {
    reasons.push(`geo:${cityTier}`);
  }

  const fitScore = Math.min(100, score);
  const accountTier: AccountTier = fitScore >= 65 && isTier1Title ? 'tier1' : 'tier2';
  const matchedService = pickServiceForLead(lead, forceService);

  return {
    cityTier,
    accountTier,
    fitScore,
    matchedService,
    reason: reasons.join(', ') || 'baseline fit',
    shouldSkip: false,
  };
}

/**
 * Qualifier & Tiering Agent:
 * Assigns city_tier (tier1/tier2/global), account_tier (tier1/tier2),
 * best-fit Nexus AI service, and a 0-100 fit score.
 */
export async function runQualifierAgent(opts: QualifyOptions = {}): Promise<QualifyResult> {
  const leads = await listLeads(opts.reprocessAll ? {} : { status: 'new' });
  let tier1Count = 0;
  let tier2Count = 0;
  let skippedCount = 0;

  for (const lead of leads) {
    const scored = scoreLead(lead, opts.forceService);
    if (scored.shouldSkip) {
      skippedCount += 1;
      await updateLead(lead.id, {
        status: 'skipped',
        fit_score: 0,
        qualification_reason: scored.reason,
      });
      continue;
    }

    if (scored.accountTier === 'tier1') tier1Count += 1;
    else tier2Count += 1;

    await updateLead(lead.id, {
      city_tier: scored.cityTier,
      account_tier: scored.accountTier,
      fit_score: scored.fitScore,
      matched_service: scored.matchedService,
      qualification_reason: scored.reason,
      status: lead.status === 'new' ? 'qualified' : lead.status,
    });
  }

  return {
    processed: leads.length,
    tier1Count,
    tier2Count,
    skippedCount,
  };
}
