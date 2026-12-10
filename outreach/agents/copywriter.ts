import { GoogleGenAI, Type } from '@google/genai';
import { getOutreachConfig, requireEnv } from '../config';
import { renderEmailBodies } from '../email-template';
import { NEXUS_INDUSTRIES, NEXUS_SERVICES } from '../icp';
import { listDrafts, listLeads, updateLead, upsertDrafts } from '../store';
import type { AccountTier, CityTier, NexusServiceSlug, OutreachDraft, OutreachLead } from '../types';
import { buildUnsubscribeUrls } from '../unsubscribe-sync';

export interface CopywriterOptions {
  campaignKey: string;
  cityTier?: CityTier;
  accountTier?: AccountTier;
  service?: NexusServiceSlug;
  limit: number;
  autoApprove?: boolean;
}

export interface CopywriterResult {
  leadsProcessed: number;
  draftsCreated: number;
}

interface GeneratedStep {
  stepNumber: number;
  delayDays: number;
  subject: string;
  bodyText: string;
}

async function generateSequenceWithGemini(lead: OutreachLead): Promise<GeneratedStep[]> {
  const cfg = getOutreachConfig();
  const apiKey = requireEnv(cfg.geminiApiKey, 'GEMINI_API_KEY');
  const ai = new GoogleGenAI({ vertexai: false, apiKey, apiVersion: 'v1beta' });

  const service = NEXUS_SERVICES[lead.matched_service];
  const industry =
    lead.industry !== 'other'
      ? NEXUS_INDUSTRIES[lead.industry]
      : {
          label: 'Growing B2B / Consumer Business',
          painPoints: [
            'Leads waiting hours for a callback go cold before a rep reaches them',
            'Teams spend hours daily on manual CRM updates, WhatsApp follow-ups, and scheduling',
          ],
        };

  const firstName = lead.first_name || lead.full_name?.split(' ')[0] || 'there';
  const company = shortCompanyName(lead.company_name);
  const location = [lead.city, lead.country].filter(Boolean).join(', ') || 'your region';
  const isIndiaMarket = lead.city_tier === 'tier1' || lead.city_tier === 'tier2';
  const isUsMarket = lead.city_tier === 'us';
  const marketGuidance = isIndiaMarket
    ? 'Market context: India. You may reference local channels like WhatsApp Business or multi-language support (English/Hindi/regional) where relevant.'
    : isUsMarket
      ? 'Market context: United States. Write crisp, natural US business English. Focus on Website Voice Integration, AI Chatbots (website & SMS), AI Automation, or 24/7 inbound call answering. NEVER pitch unsolicited outbound cold AI calling (TCPA compliance), and do NOT mention WhatsApp, Hindi, or India-specific portals.'
      : 'Market context: Australia/International. Write crisp, natural native business English tailored to local businesses. Do NOT mention Hindi, Hinglish, or India-specific portals like 99acres/MagicBricks.';

  const prompt = `You are writing a 3-email personal founder-to-founder outreach sequence from Nitin Arora, founder of Nexus AI (https://www.nexus-aisolution.com).

PROSPECT:
- First name: ${firstName}
- Title: ${lead.title || 'Decision Maker'}
- Company: ${company} (${lead.company_size ? `${lead.company_size} employees` : 'growing team'})
- Location: ${location} (Market/Tier: ${lead.city_tier}, Priority: ${lead.account_tier})
- Industry: ${industry.label}
${marketGuidance}

MATCHED NEXUS AI SERVICE:
- Service: ${service.name} (${service.landingUrl})
- Summary: ${service.oneLiner}
- Verified capabilities (use only these facts):
${service.proofPoints.map((p) => `  * ${p}`).join('\n')}
- Typical industry pain points:
${industry.painPoints.map((p) => `  * ${p}`).join('\n')}

EXAMPLE OF NITIN'S EXACT VOICE & FRAMING (match this personal, concrete style):
"""
Hi Jim,

Following up on the "what should we do about AI" question your clients ask. Rather than describe it, I can set up a white-label demo on one Proper Sky client's site (your pick), showing their visitors' questions answered and inquiries booked at any hour.

You'd have something concrete to show clients before deciding whether to offer it.

Would Wednesday or Thursday work for 15 minutes to walk through it?
"""

STRICT FORMAT & STYLE RULES:
1. EVERY email MUST start with "Hi ${firstName}," on its own line followed by a blank line (\\n\\n). NEVER start a sentence on the same line after "Hi ${firstName},".
2. NEVER write one giant block paragraph. Break EVERY email into 3 short, conversational paragraphs separated by blank lines (\\n\\n):
   - Paragraph 1 (1-2 sentences): Specific, natural observation about ${company} or ${industry.label} in ${lead.city || 'their market'} — avoid robotic clichés like "Running a growing X brand often means..."
   - Paragraph 2 (1-2 sentences): Concrete, low-pressure offer (e.g., setting up a quick working demo or 2-week live pilot tailored to ${company} so they can see/hear it firsthand before deciding anything).
   - Paragraph 3 (1 short question): Simple human CTA like "Would Tuesday or Wednesday work for 15 minutes to walk through it?" Do NOT paste URLs inside the body (the email button handles the booking link).
3. Step lengths:
   - Step 1 (delayDays: 0): 65-95 words total across the 3 short paragraphs.
   - Step 2 (delayDays: 3): 45-65 words total, short friendly follow-up offering to send a custom 2-minute prototype/recording for ${company}.
   - Step 3 (delayDays: 7): 30-45 words total, polite close-the-loop note.
4. No hype/buzzwords ("synergy", "revolutionary", "game-changer"), no fabricated case studies, no guaranteed revenue claims, no sign-off or unsubscribe text (appended automatically).
5. Subject lines: 3-6 words, lowercase/sentence-case, natural, zero emojis.`;

  const modelCandidates = Array.from(
    new Set([
      cfg.geminiModel,
      'gemini-2.5-flash',
      'gemini-3.5-flash-lite',
      'gemini-3.6-flash',
      'gemini-3.5-flash',
      'gemini-3.7-flash',
    ]),
  );

  let response: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
  let lastError: unknown = null;

  for (const model of modelCandidates) {
    try {
      response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          abortSignal: AbortSignal.timeout(10000),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              steps: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    stepNumber: { type: Type.INTEGER },
                    delayDays: { type: Type.INTEGER },
                    subject: { type: Type.STRING },
                    bodyText: { type: Type.STRING },
                  },
                  required: ['stepNumber', 'delayDays', 'subject', 'bodyText'],
                },
              },
            },
            required: ['steps'],
          },
        },
      });
      break;
    } catch (err) {
      lastError = err;
      const status = (err as { status?: number })?.status;
      const isTimeout =
        (err as { name?: string })?.name === 'TimeoutError' ||
        (err as { name?: string })?.name === 'AbortError';
      if (isTimeout || status === 429 || status === 500 || status === 503 || status === 504) {
        console.warn(`[copywriter] Model ${model} returned ${isTimeout ? 'timeout' : status}, trying fallback...`);
        continue;
      }
      throw err;
    }
  }

  if (!response) {
    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  }

  const rawText = response.text;
  if (!rawText) {
    throw new Error(`Gemini returned empty response for lead ${lead.email}`);
  }
  const parsed = JSON.parse(rawText) as { steps: GeneratedStep[] };
  if (!Array.isArray(parsed.steps) || parsed.steps.length === 0) {
    throw new Error(`Gemini returned invalid sequence structure for lead ${lead.email}`);
  }
  return parsed.steps.slice(0, 3).sort((a, b) => a.stepNumber - b.stepNumber);
}

function shortCompanyName(raw: string | null | undefined): string {
  const clean = (raw || '').split('|')[0].split(' - ')[0].replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  return clean || 'your company';
}

function buildTemplateSequence(lead: OutreachLead): GeneratedStep[] {
  const cfg = getOutreachConfig();
  const service = NEXUS_SERVICES[lead.matched_service];
  const industryLabel =
    lead.industry !== 'other' ? NEXUS_INDUSTRIES[lead.industry].label.toLowerCase() : 'growing';
  const firstName = lead.first_name || lead.full_name?.split(' ')[0] || 'there';
  const company = shortCompanyName(lead.company_name);
  const city = lead.city || lead.country || 'your region';
  const pain =
    lead.industry !== 'other'
      ? NEXUS_INDUSTRIES[lead.industry].painPoints[0]
      : 'inbound inquiries wait too long for a callback and manual follow-ups slow the team down';

  const servicePitch =
    lead.matched_service === 'voice-agents'
      ? lead.city_tier === 'us'
        ? 'answer inbound phone calls 24/7, handle missed inquiries after hours, and book appointments directly onto your calendar'
        : 'answer and dial inbound leads within 60 seconds 24/7, qualify requirements, and book appointments directly onto your calendar'
      : lead.matched_service === 'voice-chat'
        ? 'let website visitors speak naturally in real time, get instant answers, and book consultations before bouncing'
        : lead.matched_service === 'chatbots'
          ? 'respond instantly across your website and messaging channels 24/7, qualify inquiries, and sync leads into your CRM'
          : 'capture incoming leads from ads and forms, route them in seconds, and automate CRM updates and follow-ups';

  return [
    {
      stepNumber: 1,
      delayDays: 0,
      subject: `quick demo idea for ${company}`,
      bodyText: `Hi ${firstName},\n\nI was looking at ${company} in ${city} — teams in ${industryLabel} often tell us ${pain.charAt(0).toLowerCase() + pain.slice(1)}.\n\nRather than just describe how we fix it, I can put together a quick live ${service.name} demo tailored to ${company} showing how it can ${servicePitch}. You would have something concrete to test before deciding whether to run a 2-week pilot.\n\nWould Tuesday or Wednesday work for 15 minutes to walk through it?`,
    },
    {
      stepNumber: 2,
      delayDays: 3,
      subject: `sample ${service.name.toLowerCase()} demo for ${company}`,
      bodyText: `Hi ${firstName},\n\nFollowing up briefly on my note — I can share a short 2-minute ${service.name.toLowerCase()} walkthrough built for ${industryLabel} teams in ${city} so you can test the flow firsthand.\n\nShould I send that sample link over?`,
    },
    {
      stepNumber: 3,
      delayDays: 7,
      subject: `closing the loop`,
      bodyText: `Hi ${firstName},\n\nI know things move fast at ${company}, so I won't crowd your inbox.\n\nIf automating customer inquiries or callbacks becomes a priority later this quarter, feel free to reply anytime.`,
    },
  ];
}

/**
 * Copywriter Agent:
 * Uses Gemini to generate a personalized 3-step email sequence per qualified lead,
 * embeds Nexus AI's HMAC unsubscribe link, and stores drafts for review or sending.
 */
export async function runCopywriterAgent(opts: CopywriterOptions): Promise<CopywriterResult> {
  const cfg = getOutreachConfig();
  const candidates = await listLeads({
    status: ['qualified', 'new'],
    cityTier: opts.cityTier,
    accountTier: opts.accountTier,
    matchedService: opts.service,
    limit: opts.limit,
  });

  const existingDrafts = await listDrafts({ campaignKey: opts.campaignKey });
  const leadsWithDrafts = new Set(existingDrafts.map((d) => d.lead_id));

  let leadsProcessed = 0;
  let draftsCreated = 0;

  for (const lead of candidates) {
    if (leadsWithDrafts.has(lead.id)) continue;

    let steps: GeneratedStep[];
    let usedTemplateFallback = false;
    try {
      steps = await generateSequenceWithGemini(lead);
    } catch (err) {
      console.warn(
        `[copywriter] Gemini unavailable for ${lead.email} (${(err as Error).message}); using personalized template fallback.`,
      );
      steps = buildTemplateSequence(lead);
      usedTemplateFallback = true;
    }
    const unsub = buildUnsubscribeUrls(lead.email);
    const savedDrafts: OutreachDraft[] = await upsertDrafts(
      steps.map((s, idx) => {
        const stepNumber = s.stepNumber || idx + 1;
        const rendered = renderEmailBodies({
          lead,
          stepNumber,
          bodyText: s.bodyText,
          unsubscribePageUrl: unsub.pageUrl,
          cfg,
        });
        return {
          lead_id: lead.id,
          campaign_key: opts.campaignKey,
          step_number: stepNumber,
          delay_days: typeof s.delayDays === 'number' ? s.delayDays : idx === 0 ? 0 : idx === 1 ? 3 : 7,
          subject: s.subject.trim(),
          body_text: rendered.text,
          body_html: rendered.html,
          unsubscribe_url: unsub.pageUrl,
          approval_status: opts.autoApprove ? 'approved' : 'pending',
        };
      }),
    );

    await updateLead(lead.id, { status: 'drafted' });
    leadsProcessed += 1;
    draftsCreated += savedDrafts.length;
    console.log(
      `[copywriter] Drafted ${leadsProcessed} -> ${lead.email} (${lead.matched_service}${usedTemplateFallback ? ', template-fallback' : ''})`,
    );
  }

  return { leadsProcessed, draftsCreated };
}

/** Re-renders existing pending/approved drafts using the latest centered HTML/text template. */
export async function rerenderCampaignDrafts(campaignKey?: string): Promise<number> {
  const cfg = getOutreachConfig();
  const [leads, drafts] = await Promise.all([
    listLeads(),
    listDrafts({ campaignKey, approvalStatus: ['pending', 'approved'] }),
  ]);
  const leadsById = new Map(leads.map((l) => [l.id, l]));

  const updates = [];
  for (const d of drafts) {
    const lead = leadsById.get(d.lead_id);
    if (!lead) continue;
    const unsub = buildUnsubscribeUrls(lead.email);
    const rendered = renderEmailBodies({
      lead,
      stepNumber: d.step_number,
      bodyText: d.body_text,
      unsubscribePageUrl: unsub.pageUrl,
      cfg,
    });
    updates.push({
      lead_id: d.lead_id,
      campaign_key: d.campaign_key,
      step_number: d.step_number,
      delay_days: d.delay_days,
      subject: d.subject,
      body_text: rendered.text,
      body_html: rendered.html,
      unsubscribe_url: unsub.pageUrl,
      approval_status: d.approval_status,
    });
  }

  const saved = await upsertDrafts(updates);
  return saved.length;
}
