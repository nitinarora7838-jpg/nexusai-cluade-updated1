import type { OutreachDraft, OutreachLead, SenderProvider } from '../types';

export interface SendMessagePayload {
  lead: OutreachLead;
  draft: OutreachDraft;
  oneClickUnsubscribeUrl: string;
}

export interface SendMessageResult {
  provider: SenderProvider;
  providerMessageId: string | null;
  status: 'sent' | 'enrolled';
}

export interface EmailSenderAdapter {
  readonly name: SenderProvider;
  verifyConfig(): Promise<void>;
  send(payload: SendMessagePayload): Promise<SendMessageResult>;
}
