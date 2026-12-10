import fs from 'node:fs';
import path from 'node:path';
import { rerenderCampaignDrafts, runCopywriterAgent } from './agents/copywriter';
import { importLeadsFromCsv } from './agents/csv-importer';
import { runProspectorAgent, syncApolloSavedContacts } from './agents/prospector';
import { runQualifierAgent } from './agents/qualifier';
import { runSenderAgent } from './agents/sender';
import { loadOutreachEnv } from './config';
import { listApolloEmailAccounts, listApolloSequences } from './senders/apollo';
import { approvePendingDrafts, getStoreBackend, listDrafts, listLeads, listSendLogs } from './store';
import type { AccountTier, CityTier, NexusIndustryKey, NexusServiceSlug, SenderProvider } from './types';

function parseArgs(argv: string[]): { command: string; flags: Record<string, string | boolean> } {
  const [, , command = 'help', ...rest] = argv;
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < rest.length; i += 1) {
    const token = rest[i];
    if (!token.startsWith('--')) continue;
    const eq = token.indexOf('=');
    if (eq > 0) {
      flags[token.slice(2, eq)] = token.slice(eq + 1);
      continue;
    }
    const key = token.slice(2);
    const next = rest[i + 1];
    if (next && !next.startsWith('--')) {
      flags[key] = next;
      i += 1;
    } else {
      flags[key] = true;
    }
  }
  return { command, flags };
}

function strFlag(flags: Record<string, string | boolean>, key: string): string | undefined {
  const v = flags[key];
  return typeof v === 'string' ? v : undefined;
}

function numFlag(flags: Record<string, string | boolean>, key: string, fallback: number): number {
  const v = strFlag(flags, key);
  if (!v) return fallback;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function boolFlag(flags: Record<string, string | boolean>, key: string): boolean {
  return flags[key] === true || flags[key] === 'true';
}

function printHelp(): void {
  console.log(`
Nexus AI Email Marketing Agents CLI (store: ${getStoreBackend()})

Commands:
  scrape             Search & enrich leads from Apollo (requires paid Apollo API)
                     --tier tier1|tier2|us|australia|global (default: tier1)
                     --service automation|voice-chat|chatbots|voice-agents
                     --industry real-estate|healthcare|education|bfsi|ecommerce-d2c|logistics
                     --limit 25  --keywords "solar,clinic"  --dry-run

  import-csv         Import Apollo CSV export (works on Apollo Free plan)
                     --file ./leads.csv  --tier tier1|tier2|us|australia|global
                     --service automation|voice-chat|chatbots|voice-agents
                     --industry real-estate|healthcare|education|bfsi|ecommerce-d2c|logistics

  sync-contacts      Pull leads already saved in Apollo Contacts (works on Apollo Free plan)
                     --tier tier1|tier2|us|australia|global
                     --service automation|voice-chat|chatbots|voice-agents
                     --industry real-estate|healthcare|education|bfsi|ecommerce-d2c|logistics

  qualify            Score leads into account tier1/tier2 and match Nexus AI service
                     --all  --service automation|voice-chat|chatbots|voice-agents

  draft              Generate 3-step personalized sequences via Gemini
                     --campaign default  --tier tier1|tier2|us|australia|global  --account-tier tier1|tier2
                     --service automation|voice-chat|chatbots|voice-agents  --limit 20  --auto-approve

  review             Inspect pending drafts, export markdown, or approve
                     --campaign <key>  --export  --approve-all

  rerender           Re-render existing pending/approved drafts with current HTML template
                     --campaign <key>

  send               Send approved emails (dry-run by default; pass --live to send)
                     --provider gsuite|brevo|apollo (default: gsuite)
                     --campaign <key>  --step 1|2|3  --limit 35  --live  --ignore-hours
                     --sequence-id <apollo_sequence_id>

  apollo-sequences   List your Apollo email accounts and sequences
  status             Show pipeline funnel counts
`);
}

async function handleReview(flags: Record<string, string | boolean>): Promise<void> {
  const campaignKey = strFlag(flags, 'campaign');
  if (boolFlag(flags, 'approve-all')) {
    const approved = await approvePendingDrafts(campaignKey);
    console.log(`Approved ${approved} pending draft(s)${campaignKey ? ` in campaign "${campaignKey}"` : ''}.`);
    return;
  }

  const drafts = await listDrafts({ campaignKey, approvalStatus: 'pending' });
  const leads = await listLeads();
  const leadsById = new Map(leads.map((l) => [l.id, l]));

  if (drafts.length === 0) {
    console.log('No pending drafts found.');
    return;
  }

  if (boolFlag(flags, 'export')) {
    const outDir = path.join(process.cwd(), 'outreach', 'data');
    fs.mkdirSync(outDir, { recursive: true });
    const file = path.join(outDir, `review_${campaignKey || 'all'}.md`);
    const sections = drafts.map((d) => {
      const l = leadsById.get(d.lead_id);
      return [
        `## ${l?.full_name || l?.email || d.lead_id} (${l?.company_name || 'N/A'} — ${l?.city_tier}/${l?.account_tier} — ${l?.matched_service})`,
        `- Campaign: \`${d.campaign_key}\` | Step ${d.step_number} (Day ${d.delay_days})`,
        `- Subject: **${d.subject}**`,
        '',
        '```text',
        d.body_text,
        '```',
      ].join('\n');
    });
    fs.writeFileSync(file, sections.join('\n\n---\n\n'), 'utf8');
    console.log(`Exported ${drafts.length} pending draft(s) to ${file}`);
    return;
  }

  for (const d of drafts.slice(0, 15)) {
    const l = leadsById.get(d.lead_id);
    console.log(
      `[${d.campaign_key} | step ${d.step_number}] ${l?.email || d.lead_id} (${l?.company_name || 'N/A'}) -> Subject: "${d.subject}"`,
    );
  }
  if (drafts.length > 15) {
    console.log(`...and ${drafts.length - 15} more. Pass --export to inspect all or --approve-all to approve.`);
  }
}

async function handleStatus(): Promise<void> {
  const [leads, drafts, logs] = await Promise.all([listLeads(), listDrafts(), listSendLogs()]);
  const byStatus: Record<string, number> = {};
  const byService: Record<string, number> = {};
  const byTier: Record<string, number> = {};

  for (const l of leads) {
    byStatus[l.status] = (byStatus[l.status] || 0) + 1;
    byService[l.matched_service] = (byService[l.matched_service] || 0) + 1;
    const tKey = `${l.city_tier}/${l.account_tier}`;
    byTier[tKey] = (byTier[tKey] || 0) + 1;
  }

  const draftCounts: Record<string, number> = {};
  for (const d of drafts) {
    draftCounts[d.approval_status] = (draftCounts[d.approval_status] || 0) + 1;
  }

  console.log(`Store backend: ${getStoreBackend()}`);
  console.log(`Total leads: ${leads.length}`, byStatus);
  console.log('By tier (city/account):', byTier);
  console.log('By Nexus AI service:', byService);
  console.log(`Drafts (${drafts.length}):`, draftCounts);
  console.log(`Send log entries: ${logs.length}`);
}

async function main(): Promise<void> {
  loadOutreachEnv();
  const { command, flags } = parseArgs(process.argv);

  switch (command) {
    case 'scrape': {
      const tier = (strFlag(flags, 'tier') as CityTier) || 'tier1';
      const service = strFlag(flags, 'service') as NexusServiceSlug | undefined;
      const industry = strFlag(flags, 'industry') as Exclude<NexusIndustryKey, 'other'> | undefined;
      const limit = numFlag(flags, 'limit', 25);
      const dryRun = boolFlag(flags, 'dry-run');
      const kwRaw = strFlag(flags, 'keywords');
      const customKeywords = kwRaw ? kwRaw.split(',').map((s) => s.trim()).filter(Boolean) : undefined;

      const res = await runProspectorAgent({ tier, service, industry, limit, dryRun, customKeywords });
      console.log('Scrape result:', {
        candidatesFound: res.candidatesFound,
        alreadyKnownSkipped: res.alreadyKnownSkipped,
        enrichedCount: res.enrichedCount,
        suppressedSkipped: res.suppressedSkipped,
        savedCount: res.savedCount,
        dryRun,
      });
      break;
    }

    case 'import-csv': {
      const filePath = strFlag(flags, 'file');
      if (!filePath) {
        throw new Error('Missing --file <path.csv> for import-csv.');
      }
      const res = await importLeadsFromCsv({
        filePath: path.resolve(process.cwd(), filePath),
        defaultTier: strFlag(flags, 'tier') as CityTier | undefined,
        defaultService: strFlag(flags, 'service') as NexusServiceSlug | undefined,
        defaultIndustry: strFlag(flags, 'industry') as Exclude<NexusIndustryKey, 'other'> | undefined,
      });
      console.log('CSV import result:', {
        totalRows: res.totalRows,
        skippedNoEmail: res.skippedNoEmail,
        skippedDuplicate: res.skippedDuplicate,
        skippedSuppressed: res.skippedSuppressed,
        savedCount: res.savedCount,
      });
      break;
    }

    case 'sync-contacts': {
      const res = await syncApolloSavedContacts({
        defaultTier: strFlag(flags, 'tier') as CityTier | undefined,
        defaultService: strFlag(flags, 'service') as NexusServiceSlug | undefined,
        defaultIndustry: strFlag(flags, 'industry') as Exclude<NexusIndustryKey, 'other'> | undefined,
      });
      console.log('Apollo contacts sync result:', res);
      break;
    }

    case 'qualify': {
      const res = await runQualifierAgent({
        reprocessAll: boolFlag(flags, 'all'),
        forceService: strFlag(flags, 'service') as NexusServiceSlug | undefined,
      });
      console.log('Qualify result:', res);
      break;
    }

    case 'draft': {
      const campaignKey = strFlag(flags, 'campaign') || `nexus-${new Date().toISOString().slice(0, 10)}`;
      const res = await runCopywriterAgent({
        campaignKey,
        cityTier: strFlag(flags, 'tier') as CityTier | undefined,
        accountTier: strFlag(flags, 'account-tier') as AccountTier | undefined,
        service: strFlag(flags, 'service') as NexusServiceSlug | undefined,
        limit: numFlag(flags, 'limit', 20),
        autoApprove: boolFlag(flags, 'auto-approve'),
      });
      console.log(`Draft result (campaign="${campaignKey}"):`, res);
      break;
    }

    case 'review': {
      await handleReview(flags);
      break;
    }

    case 'rerender': {
      const count = await rerenderCampaignDrafts(strFlag(flags, 'campaign'));
      console.log(`Re-rendered ${count} draft(s) with updated centered template.`);
      break;
    }

    case 'send': {
      const provider = (strFlag(flags, 'provider') as Exclude<SenderProvider, 'dry-run'>) || 'gsuite';
      const res = await runSenderAgent({
        provider,
        campaignKey: strFlag(flags, 'campaign'),
        stepNumber: strFlag(flags, 'step') ? numFlag(flags, 'step', 1) : undefined,
        limit: strFlag(flags, 'limit') ? numFlag(flags, 'limit', 35) : undefined,
        live: boolFlag(flags, 'live'),
        ignoreHours: boolFlag(flags, 'ignore-hours'),
        apolloSequenceId: strFlag(flags, 'sequence-id'),
      });
      console.log('Send result:', res);
      break;
    }

    case 'apollo-sequences': {
      const [accounts, sequences] = await Promise.all([listApolloEmailAccounts(), listApolloSequences()]);
      console.log('Apollo Email Accounts:', accounts);
      console.log('Apollo Sequences:', sequences);
      break;
    }

    case 'status': {
      await handleStatus();
      break;
    }

    default:
      printHelp();
  }
}

main().catch((err) => {
  console.error('[outreach] Error:', (err as Error).message);
  process.exit(1);
});
