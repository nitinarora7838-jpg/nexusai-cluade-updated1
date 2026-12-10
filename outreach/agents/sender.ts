import { normalizeEmail } from '../../lib/unsubscribe-token';
import { getOutreachConfig } from '../config';
import { createSenderAdapter } from '../senders';
import {
  countSentToday,
  listDrafts,
  listLeads,
  listSendLogs,
  recordSendLog,
  updateDraftStatus,
  updateLead,
} from '../store';
import type { OutreachDraft, OutreachLead, OutreachSendLog, SenderProvider } from '../types';
import { buildUnsubscribeUrls, fetchSuppressionSet } from '../unsubscribe-sync';

export interface SendOptions {
  provider: Exclude<SenderProvider, 'dry-run'>;
  campaignKey?: string;
  stepNumber?: number;
  limit?: number;
  live?: boolean;
  ignoreHours?: boolean;
  apolloSequenceId?: string;
}

export interface SendRunResult {
  dryRun: boolean;
  provider: SenderProvider;
  sentCount: number;
  skippedSuppressed: number;
  skippedNotDue: number;
  failedCount: number;
  dailyRemainingBeforeRun: number;
}

function timezoneForTier(tier: OutreachLead['city_tier']): string {
  if (tier === 'australia') return 'Australia/Sydney';
  if (tier === 'us') return 'America/New_York';
  return 'Asia/Kolkata';
}

function isWithinTargetBusinessHours(tier: OutreachLead['city_tier'], now = new Date()): boolean {
  const timeZone = timezoneForTier(tier);
  const hour = Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: 'numeric',
      hour12: false,
    }).format(now),
  );
  return hour >= 9 && hour < 19;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isDraftDue(
  draft: OutreachDraft,
  lead: OutreachLead,
  logsByLead: Map<string, OutreachSendLog[]>,
  draftsById: Map<string, OutreachDraft>,
  provider: Exclude<SenderProvider, 'dry-run'>,
): boolean {
  if (lead.status === 'unsubscribed' || lead.status === 'replied' || lead.status === 'bounced' || lead.status === 'skipped') {
    return false;
  }

  const leadLogs = (logsByLead.get(lead.id) || []).filter(
    (l) => l.status === 'sent' || l.status === 'enrolled',
  );

  // Apollo sequence handles multi-step timing internally, so only enroll on step 1 once.
  if (provider === 'apollo') {
    if (draft.step_number !== 1) return false;
    return !leadLogs.some((l) => l.provider === 'apollo' && l.status === 'enrolled');
  }

  if (draft.step_number === 1) return true;

  // For follow-up steps, confirm previous step in same campaign was sent >= delay_days ago.
  const prevStepLog = leadLogs.find((l) => {
    if (!l.draft_id) return false;
    const prevDraft = draftsById.get(l.draft_id);
    return (
      prevDraft &&
      prevDraft.campaign_key === draft.campaign_key &&
      prevDraft.step_number === draft.step_number - 1
    );
  });

  if (!prevStepLog) return false;
  const elapsedMs = Date.now() - new Date(prevStepLog.sent_at).getTime();
  return elapsedMs >= draft.delay_days * 24 * 60 * 60 * 1000;
}

/**
 * Sender & Sequence Agent:
 * Syncs /api/unsubscribe/list, enforces daily caps and IST business hours,
 * verifies step delays, and dispatches via G Suite, Brevo, or Apollo Sequences.
 */
export async function runSenderAgent(opts: SendOptions): Promise<SendRunResult> {
  const cfg = getOutreachConfig();
  const dryRun = !opts.live;

  const suppression = await fetchSuppressionSet();
  const sentToday = await countSentToday(opts.provider);
  const dailyRemaining = Math.max(0, cfg.dailyCap - sentToday);

  if (!dryRun && dailyRemaining === 0) {
    return {
      dryRun,
      provider: opts.provider,
      sentCount: 0,
      skippedSuppressed: 0,
      skippedNotDue: 0,
      failedCount: 0,
      dailyRemainingBeforeRun: 0,
    };
  }

  const adapter = createSenderAdapter(opts.provider, { apolloSequenceId: opts.apolloSequenceId });
  if (!dryRun) {
    await adapter.verifyConfig();
  }

  const [leads, approvedDrafts, allDrafts, allLogs] = await Promise.all([
    listLeads(),
    listDrafts({
      campaignKey: opts.campaignKey,
      approvalStatus: 'approved',
      stepNumber: opts.stepNumber,
    }),
    listDrafts(),
    listSendLogs(),
  ]);

  const leadsById = new Map(leads.map((l) => [l.id, l]));
  const draftsById = new Map(allDrafts.map((d) => [d.id, d]));
  const logsByLead = new Map<string, OutreachSendLog[]>();
  for (const log of allLogs) {
    const arr = logsByLead.get(log.lead_id) || [];
    arr.push(log);
    logsByLead.set(log.lead_id, arr);
  }

  const maxToProcess = Math.min(opts.limit ?? dailyRemaining, dryRun ? opts.limit ?? 20 : dailyRemaining);

  let sentCount = 0;
  let skippedSuppressed = 0;
  let skippedNotDue = 0;
  let failedCount = 0;

  for (const draft of approvedDrafts) {
    if (sentCount >= maxToProcess) break;

    const lead = leadsById.get(draft.lead_id);
    if (!lead) continue;

    if (suppression.emails.has(normalizeEmail(lead.email))) {
      skippedSuppressed += 1;
      await updateLead(lead.id, { status: 'unsubscribed' });
      await updateDraftStatus(draft.id, 'rejected');
      continue;
    }

    if (lead.status === 'unsubscribed') {
      await updateLead(lead.id, { status: 'qualified' });
      lead.status = 'qualified';
    }

    if (!isDraftDue(draft, lead, logsByLead, draftsById, opts.provider)) {
      skippedNotDue += 1;
      continue;
    }

    if (!dryRun && cfg.businessHoursOnly && !opts.ignoreHours && !isWithinTargetBusinessHours(lead.city_tier)) {
      skippedNotDue += 1;
      continue;
    }

    const unsub = buildUnsubscribeUrls(lead.email);

    if (dryRun) {
      console.log(
        `[DRY-RUN:${opts.provider}] -> ${lead.email} (${lead.company_name || 'N/A'}, ${lead.city_tier}/${lead.account_tier}, ${lead.matched_service}) | Step ${draft.step_number}: "${draft.subject}"`,
      );
      sentCount += 1;
      continue;
    }

    try {
      const result = await adapter.send({
        lead,
        draft,
        oneClickUnsubscribeUrl: unsub.oneClickApiUrl,
      });

      await recordSendLog({
        lead_id: lead.id,
        draft_id: draft.id,
        provider: result.provider,
        provider_message_id: result.providerMessageId,
        status: result.status,
      });
      await updateDraftStatus(draft.id, 'sent');
      await updateLead(lead.id, { status: 'sent' });
      sentCount += 1;

      if (sentCount < maxToProcess) {
        await sleep(cfg.sendDelayMs);
      }
    } catch (err) {
      failedCount += 1;
      const msg = (err as Error).message;
      console.error(`[SEND-ERROR:${opts.provider}] ${lead.email}: ${msg}`);
      await recordSendLog({
        lead_id: lead.id,
        draft_id: draft.id,
        provider: opts.provider,
        provider_message_id: null,
        status: 'failed',
        error: msg,
      });
    }
  }

  return {
    dryRun,
    provider: dryRun ? 'dry-run' : opts.provider,
    sentCount,
    skippedSuppressed,
    skippedNotDue,
    failedCount,
    dailyRemainingBeforeRun: dailyRemaining,
  };
}
