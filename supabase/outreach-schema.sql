-- Email marketing & outreach pipeline tables for Nexus AI.
-- Run this once in the Supabase SQL editor.

create table if not exists public.outreach_leads (
  id                   uuid primary key default gen_random_uuid(),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  apollo_person_id     text unique,
  apollo_contact_id    text,
  email                text not null unique,
  email_status         text,
  first_name           text,
  last_name            text,
  full_name            text,
  title                text,
  seniority            text,
  linkedin_url         text,
  company_name         text,
  company_domain       text,
  company_size         integer,
  industry             text not null default 'other',
  city                 text,
  state                text,
  country              text,
  city_tier            text not null default 'other',
  account_tier         text not null default 'tier2',
  fit_score            integer not null default 0,
  matched_service      text not null default 'automation',
  qualification_reason text,
  status               text not null default 'new',
  raw_apollo           jsonb
);

create index if not exists idx_outreach_leads_status on public.outreach_leads (status);
create index if not exists idx_outreach_leads_tiers on public.outreach_leads (city_tier, account_tier);
create index if not exists idx_outreach_leads_service on public.outreach_leads (matched_service);

create table if not exists public.outreach_drafts (
  id               uuid primary key default gen_random_uuid(),
  created_at       timestamptz not null default now(),
  lead_id          uuid not null references public.outreach_leads(id) on delete cascade,
  campaign_key     text not null,
  step_number      integer not null default 1,
  delay_days       integer not null default 0,
  subject          text not null,
  body_text        text not null,
  body_html        text not null,
  unsubscribe_url  text not null,
  approval_status  text not null default 'pending',
  unique (lead_id, campaign_key, step_number)
);

create index if not exists idx_outreach_drafts_approval on public.outreach_drafts (approval_status, step_number);

create table if not exists public.outreach_send_logs (
  id                  uuid primary key default gen_random_uuid(),
  sent_at             timestamptz not null default now(),
  lead_id             uuid not null references public.outreach_leads(id) on delete cascade,
  draft_id            uuid references public.outreach_drafts(id) on delete set null,
  provider            text not null,
  provider_message_id text,
  status              text not null,
  error               text
);

create index if not exists idx_outreach_send_logs_sent_at on public.outreach_send_logs (sent_at desc);
create index if not exists idx_outreach_send_logs_lead_id on public.outreach_send_logs (lead_id);

-- Row level security is ON with no public policies.
-- Only the server/CLI using SUPABASE_SERVICE_ROLE_KEY can read or write these tables.
alter table public.outreach_leads enable row level security;
alter table public.outreach_drafts enable row level security;
alter table public.outreach_send_logs enable row level security;

grant usage on schema public to service_role;
grant all on table public.outreach_leads, public.outreach_drafts, public.outreach_send_logs to service_role;
grant all on all sequences in schema public to service_role;
