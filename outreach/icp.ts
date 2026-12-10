import type { CityTier, NexusIndustryKey, NexusServiceSlug } from './types';

export interface ServiceOffer {
  slug: NexusServiceSlug;
  name: string;
  landingUrl: string;
  oneLiner: string;
  proofPoints: string[];
  bestIndustries: NexusIndustryKey[];
  targetTitles: string[];
}

export interface IndustryProfile {
  key: NexusIndustryKey;
  label: string;
  painPoints: string[];
  apolloKeywords: string[];
  defaultService: NexusServiceSlug;
}

/**
 * Nexus AI service positioning aligned with lib/services.ts, lib/home-content.ts,
 * and the 4 core offers: AI Automation, Website Voice Integration, AI Chatbots, and AI Voice Agents.
 */
export const NEXUS_SERVICES: Record<NexusServiceSlug, ServiceOffer> = {
  'voice-agents': {
    slug: 'voice-agents',
    name: 'AI Voice Agents',
    landingUrl: 'https://voice.nexus-aisolution.com',
    oneLiner: 'AI that answers and makes real phone calls 24/7 to qualify leads and book appointments.',
    proofPoints: [
      'Calls new portal, ad, and web leads within 60 seconds, day or night',
      'Qualifies budget, urgency, and requirements and books calendar slots or site visits',
      'Sends confirmations and logs call summaries & recordings directly to your CRM or Google Sheet',
      'Starts with a 2-week live pilot so you can hear real call recordings before scaling',
    ],
    bestIndustries: ['real-estate', 'healthcare', 'education', 'bfsi'],
    targetTitles: [
      'Founder',
      'Co-Founder',
      'Managing Director',
      'CEO',
      'Director',
      'Owner',
      'Principal',
      'Head of Sales',
      'VP Sales',
      'Sales Director',
    ],
  },
  'voice-chat': {
    slug: 'voice-chat',
    name: 'Website Voice Integration',
    landingUrl: 'https://www.nexus-aisolution.com/voice-chat',
    oneLiner: 'An interactive voice assistant embedded directly on your website or app so visitors can speak and book in real time.',
    proofPoints: [
      'Lets website visitors talk naturally instead of filling out long static forms',
      'Answers questions on services, timings, and pricing instantly and books consultations',
      'Hands over to a human agent seamlessly with full transcript and summary',
      'Connects directly to your existing website, calendar, and CRM',
    ],
    bestIndustries: ['healthcare', 'education', 'ecommerce-d2c', 'real-estate'],
    targetTitles: [
      'Founder',
      'Co-Founder',
      'CEO',
      'Director',
      'Head of Growth',
      'Head of Marketing',
      'Digital Marketing Head',
      'Customer Experience Head',
      'Practice Manager',
    ],
  },
  chatbots: {
    slug: 'chatbots',
    name: 'AI Chatbots',
    landingUrl: 'https://www.nexus-aisolution.com/voice-chat',
    oneLiner: '24/7 AI chatbots on your website and WhatsApp that answer FAQs, capture leads, and route conversations automatically.',
    proofPoints: [
      'Responds instantly on your website and WhatsApp Business 24/7 in multiple languages',
      'Qualifies incoming inquiries, collects key details, and books demos or appointments',
      'Transfers edge cases to your team with full conversation context',
      'Syncs captured leads straight into HubSpot, Zoho CRM, Salesforce, or Google Sheets',
    ],
    bestIndustries: ['ecommerce-d2c', 'healthcare', 'education', 'real-estate'],
    targetTitles: [
      'Founder',
      'Co-Founder',
      'CEO',
      'Head of Marketing',
      'Head of Customer Support',
      'Customer Experience Head',
      'E-commerce Manager',
      'Admissions Director',
      'Marketing Director',
    ],
  },
  automation: {
    slug: 'automation',
    name: 'AI Automation',
    landingUrl: 'https://www.nexus-aisolution.com/automation',
    oneLiner: 'Done-for-you CRM, lead-routing, WhatsApp/email follow-up, and document workflows that eliminate manual copy-paste.',
    proofPoints: [
      'Captures leads from ads, forms, and portals and routes them to the right rep in seconds',
      'Automates follow-ups, reminders, order confirmations, and payment-link workflows',
      'Extracts data from invoices, PDFs, and forms directly into Google Sheets or your CRM',
      'Integrates with HubSpot, Zoho CRM, Salesforce, Freshdesk, Google Sheets, and Calendly',
    ],
    bestIndustries: ['ecommerce-d2c', 'logistics', 'bfsi', 'real-estate'],
    targetTitles: [
      'Founder',
      'Co-Founder',
      'COO',
      'CEO',
      'Operations Director',
      'Head of Operations',
      'VP Operations',
      'CTO',
      'Managing Director',
    ],
  },
};

export const NEXUS_INDUSTRIES: Record<Exclude<NexusIndustryKey, 'other'>, IndustryProfile> = {
  'real-estate': {
    key: 'real-estate',
    label: 'Real Estate',
    painPoints: [
      'Property inquiries from portals and ads go cold if not called back within 60 seconds',
      'Sales teams waste hours calling unqualified leads instead of hosting viewings or site visits',
    ],
    apolloKeywords: ['real estate', 'property', 'realty', 'builders', 'developers', 'housing', 'brokerage'],
    defaultService: 'voice-agents',
  },
  healthcare: {
    key: 'healthcare',
    label: 'Clinics & Healthcare',
    painPoints: [
      'Front desk misses patient calls during peak clinic hours and after-hours',
      'Manual appointment reminders and rescheduling create no-shows and staff overload',
    ],
    apolloKeywords: ['hospital', 'clinic', 'healthcare', 'health care', 'dental', 'diagnostics', 'medical', 'wellness', 'assisted living', 'labs', 'behavior analysis', 'therapy'],
    defaultService: 'voice-agents',
  },
  education: {
    key: 'education',
    label: 'Education & EdTech',
    painPoints: [
      'Student and admission inquiries pile up unanswered after hours and on weekends',
      'Counsellors spend days on repetitive callback qualification and follow-up reminders',
    ],
    apolloKeywords: ['education', 'edtech', 'university', 'college', 'coaching', 'academy', 'school', 'training'],
    defaultService: 'voice-agents',
  },
  bfsi: {
    key: 'bfsi',
    label: 'Banking, Finance & Insurance',
    painPoints: [
      'Qualifying high volumes of loan, mortgage, and insurance inquiries quickly strains outbound teams',
      'Due-date reminders and document collection create constant manual follow-up work',
    ],
    apolloKeywords: ['financial services', 'insurance', 'fintech', 'lending', 'mortgage', 'wealth management', 'capital', 'investment', 'agencies', 'unbank'],
    defaultService: 'voice-agents',
  },
  'ecommerce-d2c': {
    key: 'ecommerce-d2c',
    label: 'E-commerce & D2C',
    painPoints: [
      'Support teams get flooded with repetitive order-status questions and abandoned carts',
      'Manual order confirmations and post-purchase follow-ups slow down small ops teams',
    ],
    apolloKeywords: ['e-commerce', 'ecommerce', 'd2c', 'direct to consumer', 'retail', 'consumer goods', 'apparel', 'naturals', 'cannabis', 'marketing'],
    defaultService: 'chatbots',
  },
  logistics: {
    key: 'logistics',
    label: 'Logistics & Supply Chain',
    painPoints: [
      'Confirming delivery addresses, time slots, and shipment updates manually slows dispatch',
      'Waybills, invoices, and delivery exceptions require heavy manual data entry',
    ],
    apolloKeywords: ['logistics', 'supply chain', 'freight', 'courier', 'warehousing', 'transportation'],
    defaultService: 'automation',
  },
};

export const TIER1_INDIA_CITIES = [
  'Delhi',
  'New Delhi',
  'Noida',
  'Gurugram',
  'Gurgaon',
  'Mumbai',
  'Bengaluru',
  'Bangalore',
  'Hyderabad',
  'Pune',
  'Chennai',
  'Kolkata',
  'Ahmedabad',
] as const;

export const TIER2_INDIA_CITIES = [
  'Jaipur',
  'Chandigarh',
  'Indore',
  'Lucknow',
  'Surat',
  'Kochi',
  'Nagpur',
  'Coimbatore',
  'Vadodara',
  'Bhopal',
  'Mohali',
  'Thane',
  'Navi Mumbai',
  'Visakhapatnam',
  'Bhubaneswar',
  'Ludhiana',
  'Nashik',
  'Rajkot',
] as const;

export const US_TARGET_CITIES = [
  'New York',
  'Los Angeles',
  'Chicago',
  'Houston',
  'Miami',
  'Austin',
  'San Francisco',
  'Dallas',
  'Atlanta',
  'Seattle',
  'Boston',
  'Phoenix',
  'Denver',
  'Charlotte',
  'Tampa',
  'Nashville',
  'Raleigh',
  'Orlando',
] as const;

export const AUSTRALIA_TARGET_CITIES = [
  'Sydney',
  'Melbourne',
  'Brisbane',
  'Perth',
  'Adelaide',
  'Gold Coast',
  'Canberra',
  'Newcastle',
  'Sunshine Coast',
  'Geelong',
  'Hobart',
] as const;

export const GLOBAL_TIER1_CITIES = [
  'Dubai',
  'Abu Dhabi',
  'Singapore',
  'London',
  'Toronto',
] as const;

/** Apollo `person_locations` strings for each market/tier preset. */
export function locationsForTier(tier: CityTier): string[] {
  if (tier === 'tier1') {
    return TIER1_INDIA_CITIES.map((c) => `${c}, India`);
  }
  if (tier === 'tier2') {
    return TIER2_INDIA_CITIES.map((c) => `${c}, India`);
  }
  if (tier === 'us') {
    return ['United States', ...US_TARGET_CITIES.slice(0, 10).map((c) => `${c}, United States`)];
  }
  if (tier === 'australia') {
    return ['Australia', ...AUSTRALIA_TARGET_CITIES.slice(0, 8).map((c) => `${c}, Australia`)];
  }
  if (tier === 'global') {
    return [
      'Dubai, United Arab Emirates',
      'Singapore',
      'London, United Kingdom',
      'United States',
      'Australia',
    ];
  }
  return ['India'];
}

export function classifyCityTier(city: string | null | undefined, country: string | null | undefined): CityTier {
  const c = (city || '').trim().toLowerCase();
  const co = (country || '').trim().toLowerCase();

  if (co.includes('australia')) return 'australia';
  if (co.includes('united states') || co === 'usa' || co === 'us') return 'us';

  if (c) {
    if (AUSTRALIA_TARGET_CITIES.some((t) => c === t.toLowerCase() || c.includes(t.toLowerCase()))) {
      return 'australia';
    }
    if (US_TARGET_CITIES.some((t) => c === t.toLowerCase() || c.includes(t.toLowerCase()))) {
      return 'us';
    }
    if (TIER1_INDIA_CITIES.some((t) => c === t.toLowerCase() || c.includes(t.toLowerCase()))) {
      return 'tier1';
    }
    if (TIER2_INDIA_CITIES.some((t) => c === t.toLowerCase() || c.includes(t.toLowerCase()))) {
      return 'tier2';
    }
    if (GLOBAL_TIER1_CITIES.some((t) => c === t.toLowerCase() || c.includes(t.toLowerCase()))) {
      return 'global';
    }
  }

  if (co && !co.includes('india')) return 'global';
  return 'other';
}

export function inferIndustryKey(rawIndustry: string | null | undefined, keywords?: string | null): NexusIndustryKey {
  const haystack = `${rawIndustry || ''} ${keywords || ''}`.toLowerCase();
  for (const profile of Object.values(NEXUS_INDUSTRIES)) {
    if (profile.apolloKeywords.some((kw) => haystack.includes(kw))) {
      return profile.key;
    }
  }
  return 'other';
}
