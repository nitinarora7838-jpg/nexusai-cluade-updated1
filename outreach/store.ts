import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getSupabaseAdmin, isSupabaseConfigured } from '../lib/supabase-server';
import { normalizeEmail } from '../lib/unsubscribe-token';
import { loadOutreachEnv } from './config';
import type {
  AccountTier,
  ApprovalStatus,
  CityTier,
  LeadStatus,
  NewLeadInput,
  NexusIndustryKey,
  NexusServiceSlug,
  OutreachDraft,
  OutreachLead,
  OutreachSendLog,
  SenderProvider,
} from './types';

export interface LeadFilter {
  status?: LeadStatus | LeadStatus[];
  cityTier?: CityTier;
  accountTier?: AccountTier;
  matchedService?: NexusServiceSlug;
  industry?: NexusIndustryKey;
  limit?: number;
}

export interface DraftFilter {
  campaignKey?: string;
  approvalStatus?: ApprovalStatus | ApprovalStatus[];
  stepNumber?: number;
  limit?: number;
}

export interface NewDraftInput {
  lead_id: string;
  campaign_key: string;
  step_number: number;
  delay_days: number;
  subject: string;
  body_text: string;
  body_html: string;
  unsubscribe_url: string;
  approval_status?: ApprovalStatus;
}

export interface NewSendLogInput {
  lead_id: string;
  draft_id: string | null;
  provider: SenderProvider;
  provider_message_id: string | null;
  status: 'sent' | 'enrolled' | 'dry-run' | 'failed';
  error?: string | null;
}

interface LocalDb {
  leads: OutreachLead[];
  drafts: OutreachDraft[];
  send_logs: OutreachSendLog[];
}

const LOCAL_STORE_PATH = path.join(process.cwd(), 'outreach', 'data', 'store.json');

function readLocalDb(): LocalDb {
  if (!fs.existsSync(LOCAL_STORE_PATH)) {
    return { leads: [], drafts: [], send_logs: [] };
  }
  try {
    return JSON.parse(fs.readFileSync(LOCAL_STORE_PATH, 'utf8')) as LocalDb;
  } catch {
    return { leads: [], drafts: [], send_logs: [] };
  }
}

function writeLocalDb(db: LocalDb): void {
  fs.mkdirSync(path.dirname(LOCAL_STORE_PATH), { recursive: true });
  fs.writeFileSync(LOCAL_STORE_PATH, JSON.stringify(db, null, 2), 'utf8');
}

export function getStoreBackend(): 'supabase' | 'local-json' {
  loadOutreachEnv();
  return isSupabaseConfigured() ? 'supabase' : 'local-json';
}

export async function upsertLeads(inputs: NewLeadInput[]): Promise<{ insertedOrUpdated: OutreachLead[] }> {
  loadOutreachEnv();
  if (inputs.length === 0) return { insertedOrUpdated: [] };

  const now = new Date().toISOString();
  const normalizedRows = inputs.map((item) => ({
    apollo_person_id: item.apollo_person_id ?? null,
    apollo_contact_id: item.apollo_contact_id ?? null,
    email: normalizeEmail(item.email),
    email_status: item.email_status ?? null,
    first_name: item.first_name ?? null,
    last_name: item.last_name ?? null,
    full_name: item.full_name ?? null,
    title: item.title ?? null,
    seniority: item.seniority ?? null,
    linkedin_url: item.linkedin_url ?? null,
    company_name: item.company_name ?? null,
    company_domain: item.company_domain ?? null,
    company_size: item.company_size ?? null,
    industry: item.industry ?? 'other',
    city: item.city ?? null,
    state: item.state ?? null,
    country: item.country ?? null,
    city_tier: item.city_tier ?? 'other',
    account_tier: item.account_tier ?? 'tier2',
    fit_score: item.fit_score ?? 0,
    matched_service: item.matched_service ?? 'automation',
    qualification_reason: item.qualification_reason ?? null,
    status: item.status ?? 'new',
    raw_apollo: item.raw_apollo ?? null,
    updated_at: now,
  }));

  if (getStoreBackend() === 'supabase') {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('outreach_leads')
      .upsert(normalizedRows, { onConflict: 'email' })
      .select();
    if (error) {
      throw new Error(`Supabase upsertLeads failed: ${error.message}`);
    }
    return { insertedOrUpdated: (data || []) as OutreachLead[] };
  }

  const db = readLocalDb();
  const results: OutreachLead[] = [];
  for (const row of normalizedRows) {
    const existingIdx = db.leads.findIndex((l) => l.email === row.email);
    if (existingIdx >= 0) {
      const updated: OutreachLead = {
        ...db.leads[existingIdx],
        ...row,
      };
      db.leads[existingIdx] = updated;
      results.push(updated);
    } else {
      const created: OutreachLead = {
        id: randomUUID(),
        created_at: now,
        ...row,
      };
      db.leads.push(created);
      results.push(created);
    }
  }
  writeLocalDb(db);
  return { insertedOrUpdated: results };
}

export async function listLeads(filter: LeadFilter = {}): Promise<OutreachLead[]> {
  loadOutreachEnv();
  if (getStoreBackend() === 'supabase') {
    const supabase = getSupabaseAdmin();
    let q = supabase.from('outreach_leads').select('*').order('fit_score', { ascending: false });
    if (filter.status) {
      q = Array.isArray(filter.status) ? q.in('status', filter.status) : q.eq('status', filter.status);
    }
    if (filter.cityTier) q = q.eq('city_tier', filter.cityTier);
    if (filter.accountTier) q = q.eq('account_tier', filter.accountTier);
    if (filter.matchedService) q = q.eq('matched_service', filter.matchedService);
    if (filter.industry) q = q.eq('industry', filter.industry);
    if (filter.limit) q = q.limit(filter.limit);
    const { data, error } = await q;
    if (error) throw new Error(`Supabase listLeads failed: ${error.message}`);
    return (data || []) as OutreachLead[];
  }

  const db = readLocalDb();
  let rows = [...db.leads];
  if (filter.status) {
    const allowed = Array.isArray(filter.status) ? filter.status : [filter.status];
    rows = rows.filter((r) => allowed.includes(r.status));
  }
  if (filter.cityTier) rows = rows.filter((r) => r.city_tier === filter.cityTier);
  if (filter.accountTier) rows = rows.filter((r) => r.account_tier === filter.accountTier);
  if (filter.matchedService) rows = rows.filter((r) => r.matched_service === filter.matchedService);
  if (filter.industry) rows = rows.filter((r) => r.industry === filter.industry);
  rows.sort((a, b) => b.fit_score - a.fit_score);
  return filter.limit ? rows.slice(0, filter.limit) : rows;
}

export async function updateLead(
  leadId: string,
  patch: Partial<
    Pick<
      OutreachLead,
      | 'apollo_contact_id'
      | 'industry'
      | 'city_tier'
      | 'account_tier'
      | 'fit_score'
      | 'matched_service'
      | 'qualification_reason'
      | 'status'
    >
  >,
): Promise<void> {
  loadOutreachEnv();
  const updatedAt = new Date().toISOString();
  if (getStoreBackend() === 'supabase') {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from('outreach_leads')
      .update({ ...patch, updated_at: updatedAt })
      .eq('id', leadId);
    if (error) throw new Error(`Supabase updateLead failed: ${error.message}`);
    return;
  }

  const db = readLocalDb();
  const idx = db.leads.findIndex((l) => l.id === leadId);
  if (idx >= 0) {
    db.leads[idx] = { ...db.leads[idx], ...patch, updated_at: updatedAt };
    writeLocalDb(db);
  }
}

export async function upsertDrafts(inputs: NewDraftInput[]): Promise<OutreachDraft[]> {
  loadOutreachEnv();
  if (inputs.length === 0) return [];
  const now = new Date().toISOString();
  const rows = inputs.map((d) => ({
    ...d,
    approval_status: d.approval_status ?? 'pending',
  }));

  if (getStoreBackend() === 'supabase') {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('outreach_drafts')
      .upsert(rows, { onConflict: 'lead_id,campaign_key,step_number' })
      .select();
    if (error) throw new Error(`Supabase upsertDrafts failed: ${error.message}`);
    return (data || []) as OutreachDraft[];
  }

  const db = readLocalDb();
  const results: OutreachDraft[] = [];
  for (const row of rows) {
    const idx = db.drafts.findIndex(
      (d) => d.lead_id === row.lead_id && d.campaign_key === row.campaign_key && d.step_number === row.step_number,
    );
    if (idx >= 0) {
      const updated: OutreachDraft = { ...db.drafts[idx], ...row };
      db.drafts[idx] = updated;
      results.push(updated);
    } else {
      const created: OutreachDraft = { id: randomUUID(), created_at: now, ...row };
      db.drafts.push(created);
      results.push(created);
    }
  }
  writeLocalDb(db);
  return results;
}

export async function listDrafts(filter: DraftFilter = {}): Promise<OutreachDraft[]> {
  loadOutreachEnv();
  if (getStoreBackend() === 'supabase') {
    const supabase = getSupabaseAdmin();
    let q = supabase.from('outreach_drafts').select('*').order('created_at', { ascending: true });
    if (filter.campaignKey) q = q.eq('campaign_key', filter.campaignKey);
    if (filter.approvalStatus) {
      q = Array.isArray(filter.approvalStatus)
        ? q.in('approval_status', filter.approvalStatus)
        : q.eq('approval_status', filter.approvalStatus);
    }
    if (filter.stepNumber) q = q.eq('step_number', filter.stepNumber);
    if (filter.limit) q = q.limit(filter.limit);
    const { data, error } = await q;
    if (error) throw new Error(`Supabase listDrafts failed: ${error.message}`);
    return (data || []) as OutreachDraft[];
  }

  const db = readLocalDb();
  let rows = [...db.drafts];
  if (filter.campaignKey) rows = rows.filter((d) => d.campaign_key === filter.campaignKey);
  if (filter.approvalStatus) {
    const allowed = Array.isArray(filter.approvalStatus) ? filter.approvalStatus : [filter.approvalStatus];
    rows = rows.filter((d) => allowed.includes(d.approval_status));
  }
  if (filter.stepNumber) rows = rows.filter((d) => d.step_number === filter.stepNumber);
  return filter.limit ? rows.slice(0, filter.limit) : rows;
}

export async function updateDraftStatus(draftId: string, approvalStatus: ApprovalStatus): Promise<void> {
  loadOutreachEnv();
  if (getStoreBackend() === 'supabase') {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from('outreach_drafts')
      .update({ approval_status: approvalStatus })
      .eq('id', draftId);
    if (error) throw new Error(`Supabase updateDraftStatus failed: ${error.message}`);
    return;
  }

  const db = readLocalDb();
  const idx = db.drafts.findIndex((d) => d.id === draftId);
  if (idx >= 0) {
    db.drafts[idx].approval_status = approvalStatus;
    writeLocalDb(db);
  }
}

export async function approvePendingDrafts(campaignKey?: string): Promise<number> {
  loadOutreachEnv();
  if (getStoreBackend() === 'supabase') {
    const supabase = getSupabaseAdmin();
    let q = supabase
      .from('outreach_drafts')
      .update({ approval_status: 'approved' })
      .eq('approval_status', 'pending');
    if (campaignKey) q = q.eq('campaign_key', campaignKey);
    const { data, error } = await q.select('id');
    if (error) throw new Error(`Supabase approvePendingDrafts failed: ${error.message}`);
    return data?.length ?? 0;
  }

  const db = readLocalDb();
  let count = 0;
  for (const d of db.drafts) {
    if (d.approval_status === 'pending' && (!campaignKey || d.campaign_key === campaignKey)) {
      d.approval_status = 'approved';
      count += 1;
    }
  }
  writeLocalDb(db);
  return count;
}

export async function recordSendLog(input: NewSendLogInput): Promise<void> {
  loadOutreachEnv();
  const now = new Date().toISOString();
  if (getStoreBackend() === 'supabase') {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from('outreach_send_logs').insert({
      sent_at: now,
      lead_id: input.lead_id,
      draft_id: input.draft_id,
      provider: input.provider,
      provider_message_id: input.provider_message_id,
      status: input.status,
      error: input.error ?? null,
    });
    if (error) throw new Error(`Supabase recordSendLog failed: ${error.message}`);
    return;
  }

  const db = readLocalDb();
  db.send_logs.push({
    id: randomUUID(),
    sent_at: now,
    lead_id: input.lead_id,
    draft_id: input.draft_id,
    provider: input.provider,
    provider_message_id: input.provider_message_id,
    status: input.status,
    error: input.error ?? null,
  });
  writeLocalDb(db);
}

export async function listSendLogs(): Promise<OutreachSendLog[]> {
  loadOutreachEnv();
  if (getStoreBackend() === 'supabase') {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('outreach_send_logs')
      .select('*')
      .order('sent_at', { ascending: false });
    if (error) throw new Error(`Supabase listSendLogs failed: ${error.message}`);
    return (data || []) as OutreachSendLog[];
  }

  const db = readLocalDb();
  return [...db.send_logs].sort((a, b) => b.sent_at.localeCompare(a.sent_at));
}

export async function countSentToday(provider?: SenderProvider): Promise<number> {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const sinceIso = startOfDay.toISOString();

  if (getStoreBackend() === 'supabase') {
    const supabase = getSupabaseAdmin();
    let q = supabase
      .from('outreach_send_logs')
      .select('id', { count: 'exact', head: true })
      .gte('sent_at', sinceIso)
      .in('status', ['sent', 'enrolled']);
    if (provider) q = q.eq('provider', provider);
    const { count, error } = await q;
    if (error) throw new Error(`Supabase countSentToday failed: ${error.message}`);
    return count ?? 0;
  }

  const db = readLocalDb();
  return db.send_logs.filter(
    (log) =>
      log.sent_at >= sinceIso &&
      (log.status === 'sent' || log.status === 'enrolled') &&
      (!provider || log.provider === provider),
  ).length;
}
