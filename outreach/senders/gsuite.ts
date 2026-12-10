import nodemailer, { type Transporter } from 'nodemailer';
import { getOutreachConfig, requireEnv } from '../config';
import type { EmailSenderAdapter, SendMessagePayload, SendMessageResult } from './types';

/**
 * Google Workspace (G Suite) SMTP sender adapter.
 * Best for cold 1:1 B2B outreach (primary inbox delivery, 30-50 emails/day per warmed mailbox).
 * Supports RFC 8058 one-click List-Unsubscribe headers matching /api/unsubscribe.
 */
export class GSuiteSender implements EmailSenderAdapter {
  readonly name = 'gsuite' as const;
  private transporter: Transporter | null = null;

  private getTransporter(): Transporter {
    if (this.transporter) return this.transporter;
    const cfg = getOutreachConfig();
    const user = requireEnv(cfg.gsuiteUser, 'GSUITE_USER');
    const pass = requireEnv(cfg.gsuiteAppPassword, 'GSUITE_APP_PASSWORD');

    this.transporter = nodemailer.createTransport({
      host: cfg.gsuiteHost,
      port: cfg.gsuitePort,
      secure: cfg.gsuitePort === 465,
      auth: { user, pass },
    });
    return this.transporter;
  }

  async verifyConfig(): Promise<void> {
    const transporter = this.getTransporter();
    await transporter.verify();
  }

  async send(payload: SendMessagePayload): Promise<SendMessageResult> {
    const cfg = getOutreachConfig();
    const transporter = this.getTransporter();
    const fromEmail = cfg.fromEmail || cfg.gsuiteUser;
    const toName = payload.lead.full_name || payload.lead.first_name || undefined;

    const info = await transporter.sendMail({
      from: `${cfg.fromName} <${fromEmail}>`,
      to: toName ? `${toName} <${payload.lead.email}>` : payload.lead.email,
      replyTo: cfg.replyTo,
      subject: payload.draft.subject,
      text: payload.draft.body_text,
      html: payload.draft.body_html,
      headers: {
        'List-Unsubscribe': `<${payload.oneClickUnsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        'X-Nexus-Campaign': payload.draft.campaign_key,
        'X-Nexus-Service': payload.lead.matched_service,
      },
    });

    return {
      provider: this.name,
      providerMessageId: info.messageId || null,
      status: 'sent',
    };
  }
}
