import { getOutreachConfig, requireEnv } from '../config';
import { updateLead } from '../store';
import type { EmailSenderAdapter, SendMessagePayload, SendMessageResult } from './types';

const APOLLO_BASE = 'https://api.apollo.io/api/v1';

async function apolloRequest<T>(
  method: 'GET' | 'POST',
  endpoint: string,
  apiKey: string,
  body?: Record<string, unknown>,
): Promise<T> {
  const res = await fetch(`${APOLLO_BASE}${endpoint}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-cache',
      'X-Api-Key': apiKey,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Apollo ${endpoint} failed (${res.status}): ${text.slice(0, 300)}`);
  }
  return (await res.json()) as T;
}

export async function listApolloSequences(): Promise<Array<{ id: string; name: string; active: boolean }>> {
  const cfg = getOutreachConfig();
  const apiKey = requireEnv(cfg.apolloApiKey, 'APOLLO_API_KEY');
  const data = await apolloRequest<{
    emailer_campaigns?: Array<{ id: string; name: string; active: boolean }>;
  }>('POST', '/emailer_campaigns/search', apiKey, { page: 1, per_page: 50 });
  return data.emailer_campaigns ?? [];
}

export async function listApolloEmailAccounts(): Promise<Array<{ id: string; email: string; active: boolean }>> {
  const cfg = getOutreachConfig();
  const apiKey = requireEnv(cfg.apolloApiKey, 'APOLLO_API_KEY');
  const data = await apolloRequest<{
    email_accounts?: Array<{ id: string; email: string; active: boolean }>;
  }>('GET', '/email_accounts', apiKey);
  return data.email_accounts ?? [];
}

/**
 * Apollo.io Sequences sender adapter.
 * Upserts the lead as an Apollo Contact (including personalized subject/body fields if mapped)
 * and enrolls them into APOLLO_SEQUENCE_ID via /emailer_campaigns/{id}/add_contact_ids.
 */
export class ApolloSequenceSender implements EmailSenderAdapter {
  readonly name = 'apollo' as const;
  private readonly sequenceIdOverride?: string;

  constructor(sequenceIdOverride?: string) {
    this.sequenceIdOverride = sequenceIdOverride;
  }

  private getSequenceId(): string {
    const cfg = getOutreachConfig();
    return requireEnv(this.sequenceIdOverride || cfg.apolloSequenceId, 'APOLLO_SEQUENCE_ID');
  }

  async verifyConfig(): Promise<void> {
    const cfg = getOutreachConfig();
    requireEnv(cfg.apolloApiKey, 'APOLLO_API_KEY');
    this.getSequenceId();
    requireEnv(cfg.apolloEmailAccountId, 'APOLLO_EMAIL_ACCOUNT_ID');
  }

  async send(payload: SendMessagePayload): Promise<SendMessageResult> {
    const cfg = getOutreachConfig();
    const apiKey = requireEnv(cfg.apolloApiKey, 'APOLLO_API_KEY');
    const sequenceId = this.getSequenceId();
    const emailAccountId = requireEnv(cfg.apolloEmailAccountId, 'APOLLO_EMAIL_ACCOUNT_ID');

    let contactId = payload.lead.apollo_contact_id;
    if (!contactId) {
      const contactRes = await apolloRequest<{ contact?: { id: string } }>('POST', '/contacts', apiKey, {
        first_name: payload.lead.first_name || undefined,
        last_name: payload.lead.last_name || undefined,
        email: payload.lead.email,
        title: payload.lead.title || undefined,
        organization_name: payload.lead.company_name || undefined,
        run_dedupe: true,
      });
      contactId = contactRes.contact?.id ?? null;
      if (!contactId) {
        throw new Error(`Apollo /contacts did not return a contact id for ${payload.lead.email}`);
      }
      await updateLead(payload.lead.id, { apollo_contact_id: contactId });
    }

    await apolloRequest('POST', `/emailer_campaigns/${sequenceId}/add_contact_ids`, apiKey, {
      contact_ids: [contactId],
      emailer_campaign_id: sequenceId,
      send_email_from_email_account_id: emailAccountId,
    });

    return {
      provider: this.name,
      providerMessageId: `${sequenceId}:${contactId}`,
      status: 'enrolled',
    };
  }
}
