export const siteConfig = {
  name: 'Nexus AI',
  url: 'https://www.nexus-aisolution.com',
  email: 'info@nexus-aisolution.com',
  title: 'Nexus AI | AI Voice Agents, Voice Chat & Business Automation',
  description:
    'Nexus AI builds AI voice agents, website voice chat and business automation for growing businesses. We set it up, connect it to your tools and run it for you.',
  shortDescription:
    'Done-for-you AI voice agents, website voice chat and business automation.',
} as const;

/** The AI Voice Agents tab opens the dedicated Nexus AI Voice site. */
export const voiceSiteUrl = 'https://voice.nexus-aisolution.com';

export const mainNav = [
  { label: 'AI Automation', href: '/automation' },
  { label: 'AI Voice Chat', href: '/voice-chat' },
  { label: 'AI Voice Agents', href: voiceSiteUrl },
  { label: 'How it works', href: '/#how-it-works' },
  { label: 'FAQ', href: '/#faq' },
] as const;

export type SocialNetwork = 'facebook' | 'instagram' | 'x' | 'linkedin';

/**
 * Official Nexus AI social profiles. Shown as icons in the footer and listed as `sameAs`
 * in the Organization JSON-LD. Add X and LinkedIn here once their profile URLs are known,
 * e.g. { network: 'x', label: 'X (Twitter)', href: 'https://x.com/...' } — the icons are ready.
 */
export const socialLinks: readonly { network: SocialNetwork; label: string; href: string }[] = [
  { network: 'facebook', label: 'Facebook', href: 'https://www.facebook.com/profile.php?id=61596924615839' },
  { network: 'instagram', label: 'Instagram', href: 'https://www.instagram.com/nexusaisolution/' },
];

export const ctaLabel = 'Book a free consultation';
export const ctaHref = '/contact';
