export type NexusServiceSlug = 'voice-agents' | 'voice-chat' | 'chatbots' | 'automation';

export type NexusIndustryKey =
  | 'real-estate'
  | 'healthcare'
  | 'education'
  | 'bfsi'
  | 'ecommerce-d2c'
  | 'logistics'
  | 'other';

export type CityTier = 'tier1' | 'tier2' | 'us' | 'australia' | 'global' | 'other';
export type AccountTier = 'tier1' | 'tier2';
export type LeadStatus =
  | 'new'
  | 'qualified'
  | 'drafted'
  | 'sent'
  | 'replied'
  | 'bounced'
  | 'unsubscribed'
  | 'skipped';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'sent';
export type SenderProvider = 'gsuite' | 'brevo' | 'apollo' | 'dry-run';

export interface OutreachLead {
  id: string;
  created_at: string;
  updated_at: string;
  apollo_person_id: string | null;
  apollo_contact_id: string | null;
  email: string;
  email_status: string | null;
  first_name: string | null;
  last_name: string | null;
  full_name: string | null;
  title: string | null;
  seniority: string | null;
  linkedin_url: string | null;
  company_name: string | null;
  company_domain: string | null;
  company_size: number | null;
  industry: NexusIndustryKey;
  city: string | null;
  state: string | null;
  country: string | null;
  city_tier: CityTier;
  account_tier: AccountTier;
  fit_score: number;
  matched_service: NexusServiceSlug;
  qualification_reason: string | null;
  status: LeadStatus;
  raw_apollo: Record<string, unknown> | null;
}

export interface OutreachDraft {
  id: string;
  created_at: string;
  lead_id: string;
  campaign_key: string;
  step_number: number;
  delay_days: number;
  subject: string;
  body_text: string;
  body_html: string;
  unsubscribe_url: string;
  approval_status: ApprovalStatus;
}

export interface OutreachSendLog {
  id: string;
  sent_at: string;
  lead_id: string;
  draft_id: string | null;
  provider: SenderProvider;
  provider_message_id: string | null;
  status: 'sent' | 'enrolled' | 'dry-run' | 'failed';
  error: string | null;
}

export interface NewLeadInput {
  apollo_person_id?: string | null;
  apollo_contact_id?: string | null;
  email: string;
  email_status?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  full_name?: string | null;
  title?: string | null;
  seniority?: string | null;
  linkedin_url?: string | null;
  company_name?: string | null;
  company_domain?: string | null;
  company_size?: number | null;
  industry?: NexusIndustryKey;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  city_tier?: CityTier;
  account_tier?: AccountTier;
  fit_score?: number;
  matched_service?: NexusServiceSlug;
  qualification_reason?: string | null;
  status?: LeadStatus;
  raw_apollo?: Record<string, unknown> | null;
}
