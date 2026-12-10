import { GoogleGenAI, Type } from '@google/genai';
import { escapeHtml } from '../../lib/escape-html';
import { getOutreachConfig, requireEnv } from '../config';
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

function renderEmailBodies(
  bodyText: string,
  unsubscribePageUrl: string,
  senderName: string,
): { text: string; html: string } {
  const cleanBody = bodyText.trim();
  const signature = `\n\nBest,\n${senderName}\nNexus AI | https://www.nexus-aisolution.com`;
  const footerText = `\n\n---\nIf you'd prefer not to hear from us, unsubscribe here: ${unsubscribePageUrl}`;
  const fullText = `${cleanBody}${signature}${footerText}`;

  const paragraphs = cleanBody
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 12px 0;line-height:1.55;">${escapeHtml(p).replace(/\n/g, '<br>')}</p>`)
    .join('\n');

  const safeSender = escapeHtml(senderName);
  const safeUnsub = escapeHtml(unsubscribePageUrl);

  const html = `<!doctype html>
<html>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:14px;color:#111827;margin:0;padding:0;">
${paragraphs}
<p style="margin:16px 0 0 0;line-height:1.5;">Best,<br>${safeSender}<br><a href="https://www.nexus-aisolution.com" style="color:#2563eb;text-decoration:none;">Nexus AI</a></p>
<p style="margin:24px 0 0 0;padding-top:12px;border-top:1px solid #e5e7eb;font-size:11px;color:#6b7280;">
  Don't want these emails? <a href="${safeUnsub}" style="color:#6b7280;">Unsubscribe</a>.
</p>
</body>
</html>`;

  return { text: fullText, html };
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
  const company = lead.company_name || 'your team';
  const location = [lead.city, lead.country].filter(Boolean).join(', ') || 'your region';
  const isIndiaMarket = lead.city_tier === 'tier1' || lead.city_tier === 'tier2';
  const marketGuidance = isIndiaMarket
    ? 'Market context: India. You may reference local channels like WhatsApp Business or multi-language support (English/Hindi/regional) where relevant.'
    : 'Market context: US/Australia/International. Write crisp, natural native business English tailored to US or Australian businesses. Do NOT mention Hindi, Hinglish, or India-specific portals like 99acres/MagicBricks.';

  const prompt = `You are writing a 3-email cold B2B outreach sequence on behalf of Nitin Arora, founder of Nexus AI (https://www.nexus-aisolution.com).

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

STRICT RULES:
1. Write 3 steps:
   - Step 1 (delayDays: 0): 75–105 words max. Personalized hook referencing their role/company/city or industry workflow, 1 concrete way ${service.name} helps, and soft CTA offering a quick 15-min consultation or 2-week live pilot (${cfg.siteUrl}/contact).
   - Step 2 (delayDays: 3): 45–70 words max. Quick bump offering to share a live sample recording/workflow demo tailored to ${industry.label}.
   - Step 3 (delayDays: 7): 35–55 words max. Polite close-the-loop note.
2. Plain, respectful founder-to-founder tone. NO buzzwords ("synergy", "revolutionary", "game-changer"), NO exclamation marks overload, NO fabricated case studies or client names, NO fake revenue promises ("2x your sales").
3. Do NOT include a sign-off ("Best, Nitin") or unsubscribe footer — those are appended automatically.
4. Subject lines must be 3–6 words, lowercase/sentence-case, non-spammy, no emojis.`;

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

function buildTemplateSequence(lead: OutreachLead): GeneratedStep[] {
  const cfg = getOutreachConfig();
  const service = NEXUS_SERVICES[lead.matched_service];
  const industryLabel = lead.industry !== 'other' ? NEXUS_INDUSTRIES[lead.industry].label : 'your team';
  const firstName = lead.first_name || lead.full_name?.split(' ')[0] || 'there';
  const company = lead.company_name || 'your company';
  const city = lead.city || lead.country || 'your market';
  const pain =
    lead.industry !== 'other'
      ? NEXUS_INDUSTRIES[lead.industry].painPoints[0]
      : 'inbound inquiries wait too long for a callback and manual follow-ups slow the team down';

  return [
    {
      stepNumber: 1,
      delayDays: 0,
      subject: `quick question for ${company}`,
      bodyText: `Hi ${firstName},\n\nLeading growth at ${company} in ${city}, you probably see how often ${pain.toLowerCase()}.\n\nAt Nexus AI, we build done-for-you ${service.name} (${service.landingUrl}) — ${service.proofPoints[0].toLowerCase()}, ${service.proofPoints[1].toLowerCase()}, and log every summary straight into your CRM.\n\nWe run a 2-week live pilot before you scale so you can verify real results first. Open to a quick 15-minute chat via ${cfg.siteUrl}/contact?`,
    },
    {
      stepNumber: 2,
      delayDays: 3,
      subject: `demo for ${company}`,
      bodyText: `Hi ${firstName},\n\nWanted to bump this briefly — happy to share a 2-minute sample ${service.name.toLowerCase()} recording/workflow tailored for ${industryLabel} teams in ${city} so you can judge the quality firsthand.\n\nShould I send a sample link over, or feel free to pick a slot at ${cfg.siteUrl}/contact.`,
    },
    {
      stepNumber: 3,
      delayDays: 7,
      subject: `closing the loop`,
      bodyText: `Hi ${firstName},\n\nI know things move fast at ${company}, so I won't crowd your inbox. If automating inquiries or callbacks becomes a priority later this quarter, you can always reach us at ${service.landingUrl}.`,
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
        const rendered = renderEmailBodies(s.bodyText, unsub.pageUrl, cfg.fromName);
        return {
          lead_id: lead.id,
          campaign_key: opts.campaignKey,
          step_number: s.stepNumber || idx + 1,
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
