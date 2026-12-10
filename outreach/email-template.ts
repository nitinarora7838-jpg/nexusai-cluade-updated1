import { escapeHtml } from '../lib/escape-html';
import type { OutreachConfig } from './config';
import { NEXUS_SERVICES } from './icp';
import type { OutreachLead } from './types';

function ctaTextForDraft(
  lead: OutreachLead,
  stepNumber: number,
  siteUrl: string,
): { label: string; url: string } {
  const service = NEXUS_SERVICES[lead.matched_service];
  if (stepNumber === 1) {
    return {
      label: 'Book a quick 15-min consultation',
      url: `${siteUrl}/contact`,
    };
  }
  if (stepNumber === 2) {
    return {
      label: `See ${service.name} in action`,
      url: service.landingUrl,
    };
  }
  return {
    label: 'Explore Nexus AI',
    url: service.landingUrl,
  };
}

/** Strips previously appended signature/footer when re-rendering existing drafts. */
export function extractCoreBodyText(bodyText: string): string {
  const sigMarker = bodyText.indexOf('\n\nBest');
  const clean = sigMarker >= 0 ? bodyText.slice(0, sigMarker) : bodyText;
  return ensureParagraphBreaks(clean.trim());
}

/**
 * Ensures the greeting ("Hi <Name>,") stands on its own line with a blank line after it,
 * and cleans up duplicate raw contact URLs.
 */
export function ensureParagraphBreaks(raw: string): string {
  let text = raw.replace(/\r\n/g, '\n').trim();
  text = text.replace(/^(Hi|Hello|Hey)\s+([^,\n.!?]+)[,.]\s+(?!\n)/i, '$1 $2,\n\n');
  text = text.replace(
    /\s*(?:You can (?:also )?(?:pick a time|schedule|check (?:us )?out|review details|connect)(?: here| at)?[:\s]*)?https:\/\/www\.nexus-aisolution\.com\/contact\??\.?/gi,
    '',
  );
  return text.replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Renders lightweight 1-to-1 personal email HTML engineered for Gmail Primary Inbox placement
 * (avoids newsletter card borders, gray backgrounds, giant pill CTA buttons, and copyright banners
 * that trigger Gmail's Promotions tab), while keeping clean centered signature & compliance footer.
 */
export function renderEmailBodies(params: {
  lead: OutreachLead;
  stepNumber: number;
  bodyText: string;
  unsubscribePageUrl: string;
  cfg: OutreachConfig;
}): { text: string; html: string } {
  const { lead, stepNumber, bodyText, unsubscribePageUrl, cfg } = params;
  const cleanBody = extractCoreBodyText(bodyText);
  const cta = ctaTextForDraft(lead, stepNumber, cfg.siteUrl);
  const domainHost = cfg.siteUrl.replace(/^https?:\/\/(www\.)?/, '');

  const signature = `\n\nBest regards,\n${cfg.fromName}\n${cfg.fromTitle}\n${domainHost}`;
  const footerText = `\n\nNexus AI · ${cfg.postalAddress}\nNot interested? Unsubscribe (${unsubscribePageUrl}) or just reply "no thanks".`;
  const fullText = `${cleanBody}${signature}${footerText}`;

  const paragraphsHtml = cleanBody
    .split(/\n{2,}/)
    .map(
      (p) =>
        `<p style="margin:0 0 14px 0;font-size:14.5px;line-height:1.6;color:#111827;">${escapeHtml(p).replace(/\n/g, '<br>')}</p>`,
    )
    .join('\n');

  const safeFromName = escapeHtml(cfg.fromName);
  const safeFromTitle = escapeHtml(cfg.fromTitle);
  const safeSiteUrl = escapeHtml(cfg.siteUrl);
  const safeDomainHost = escapeHtml(domainHost);
  const safeCtaLabel = escapeHtml(cta.label);
  const safeCtaUrl = escapeHtml(cta.url);
  const safePostal = escapeHtml(cfg.postalAddress);
  const safeUnsub = escapeHtml(unsubscribePageUrl);

  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background-color:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">
  <div style="max-width:580px;margin:0 auto;padding:16px 12px;">
    ${paragraphsHtml}

    <p style="margin:18px 0 22px 0;font-size:14.5px;line-height:1.5;text-align:center;">
      <a href="${safeCtaUrl}" style="color:#2563EB;font-weight:600;text-decoration:underline;">${safeCtaLabel} &rarr;</a>
    </p>

    <div style="border-top:1px solid #e5e7eb;padding-top:18px;text-align:center;">
      <p style="margin:0 0 14px 0;font-size:13.5px;line-height:1.6;color:#374151;">
        Best regards,<br>
        <strong style="color:#111827;">${safeFromName}</strong><br>
        ${safeFromTitle}<br>
        <a href="${safeSiteUrl}" style="color:#2563EB;text-decoration:none;">${safeDomainHost}</a>
      </p>
      <p style="margin:0;font-size:12px;line-height:1.6;color:#6b7280;">
        <span style="color:#2563EB;">Nexus AI &middot; ${safePostal}</span><br>
        Not interested? <a href="${safeUnsub}" style="color:#6b7280;text-decoration:underline;">Unsubscribe</a> or just reply &ldquo;no thanks&rdquo;.
      </p>
    </div>
  </div>
</body>
</html>`;

  return { text: fullText, html };
}
