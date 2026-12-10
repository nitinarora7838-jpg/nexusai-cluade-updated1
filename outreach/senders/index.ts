import type { SenderProvider } from '../types';
import { ApolloSequenceSender } from './apollo';
import { BrevoSender } from './brevo';
import { GSuiteSender } from './gsuite';
import type { EmailSenderAdapter } from './types';

export function createSenderAdapter(
  provider: Exclude<SenderProvider, 'dry-run'>,
  opts?: { apolloSequenceId?: string },
): EmailSenderAdapter {
  switch (provider) {
    case 'gsuite':
      return new GSuiteSender();
    case 'brevo':
      return new BrevoSender();
    case 'apollo':
      return new ApolloSequenceSender(opts?.apolloSequenceId);
  }
}

export type { EmailSenderAdapter, SendMessagePayload, SendMessageResult } from './types';
