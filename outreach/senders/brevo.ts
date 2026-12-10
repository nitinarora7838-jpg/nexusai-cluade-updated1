import { getOutreachConfig, requireEnv } from '../config';
import type { EmailSenderAdapter, SendMessagePayload, SendMessageResult } from './types';

const BREVO_SMTP_EMAIL_URL = 'https://api.brevo.com/v3/smtp/email';

/**
 * Brevo (formerly Sendinblue) v3 Transactional Email API adapter.
 * Note: Brevo automatically injects its own List-Unsubscribe header and
 * restricts cold scraped lists; best used for warm/opted-in nurturing.
 */
export class BrevoSender implements EmailSenderAdapter {
  readonly name = 'brevo' as const;

  async verifyConfig(): Promise<void> {
    const cfg = getOutreachConfig();
    const apiKey = requireEnv(cfg.brevoApiKey, 'BREVO_API_KEY');
    const res = await fetch('https://api.brevo.com/v3/account', {
      headers: { 'api-key': apiKey, Accept: 'application/json' },
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Brevo account check failed (${res.status}): ${text.slice(0, 200)}`);
    }
  }

  async send(payload: SendMessagePayload): Promise<SendMessageResult> {
    const cfg = getOutreachConfig();
    const apiKey = requireEnv(cfg.brevoApiKey, 'BREVO_API_KEY');

    const body = {
      sender: { name: cfg.fromName, email: cfg.fromEmail },
      to: [
        {
          email: payload.lead.email,
          name: payload.lead.full_name || payload.lead.first_name || payload.lead.email,
        },
      ],
      replyTo: { email: cfg.replyTo, name: cfg.fromName },
      subject: payload.draft.subject,
      htmlContent: payload.draft.body_html,
      textContent: payload.draft.body_text,
      tags: [payload.draft.campaign_key, payload.lead.matched_service, payload.lead.account_tier],
      headers: {
        'X-Nexus-Campaign': payload.draft.campaign_key,
        'X-Nexus-Tier': `${payload.lead.city_tier}-${payload.lead.account_tier}`,
      },
    };

    const res = await fetch(BREVO_SMTP_EMAIL_URL, {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Brevo send failed (${res.status}): ${errText.slice(0, 300)}`);
    }

    const data = (await res.json()) as { messageId?: string };
    return {
      provider: this.name,
      providerMessageId: data.messageId || null,
      status: 'sent',
    };
  }
}
