import type { Metadata } from 'next';
import { siteConfig } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description:
    'How Nexus AI collects, uses and protects personal data from enquiries, lead forms, calls with our AI voice agent and WhatsApp messages.',
  alternates: { canonical: '/privacy' },
};

const updated = '6 December 2026';

const sections: { id: string; title: string; body: React.ReactNode }[] = [
  {
    id: 'who-we-are',
    title: 'Who we are',
    body: (
      <p>
        Nexus AI (“we”, “us”) builds AI voice agents, website voice chat and business automation. We are based in
        Noida, Uttar Pradesh, India. This policy explains how we handle personal data when you use{' '}
        {siteConfig.url.replace('https://', '')}, fill in one of our forms (including forms inside our Facebook and
        Instagram ads), call our demo line, or message us on WhatsApp. We process personal data in line with India’s
        Digital Personal Data Protection Act, 2023.
      </p>
    ),
  },
  {
    id: 'what-we-collect',
    title: 'What we collect',
    body: (
      <ul>
        <li>
          <strong>Details you give us:</strong> your name, phone number, email address, company name, city and role,
          and your answers to questions such as how many leads your business receives in a month.
        </li>
        <li>
          <strong>Calls with our AI voice agent:</strong> when you call our demo line, the call is answered by an AI
          voice agent. We keep the call’s transcript and a summary of what was discussed, such as a meeting time you
          asked for. Our ads and forms say that this line is answered by an AI, and the agent confirms it is an AI
          if you ask.
        </li>
        <li>
          <strong>WhatsApp and email:</strong> the messages you send us and our replies.
        </li>
        <li>
          <strong>Website usage:</strong> basic technical data such as pages visited, device and browser type, which
          our hosting and analytics providers collect to keep the site running and to measure our ads.
        </li>
      </ul>
    ),
  },
  {
    id: 'how-we-use',
    title: 'How we use it',
    body: (
      <ul>
        <li>To reply to your enquiry and, if you ask for one, to arrange a demo or consultation.</li>
        <li>To show you how our product works, for example by having our AI agent run a short demo call.</li>
        <li>To send you information about Nexus AI that you asked for. You can tell us to stop at any time.</li>
        <li>To measure and improve our advertising and our service.</li>
      </ul>
    ),
  },
  {
    id: 'legal-basis',
    title: 'Consent',
    body: (
      <p>
        We process your personal data because you gave it to us for these purposes, for example by submitting a form
        or calling us. You can withdraw your consent at any time by writing to us. Withdrawing consent stops future
        processing; it does not affect what was done before.
      </p>
    ),
  },
  {
    id: 'sharing',
    title: 'Who we share it with',
    body: (
      <>
        <p>We do not sell your personal data. We share it only with service providers that help us run Nexus AI:</p>
        <ul>
          <li>Meta Platforms (Facebook, Instagram and WhatsApp), for ads, lead forms and messaging.</li>
          <li>Our voice AI and telephony providers, which answer and transcribe calls to our demo line.</li>
          <li>Our email, hosting and spreadsheet or CRM providers, which store enquiries and messages.</li>
        </ul>
        <p>
          These providers may store data outside India. We also share data if the law requires it, for example in
          response to a valid request from a government authority.
        </p>
      </>
    ),
  },
  {
    id: 'retention',
    title: 'How long we keep it',
    body: (
      <p>
        We keep enquiry and lead details, call transcripts and messages for as long as we need them to talk to you
        about our service, and for no more than 12 months after our last contact, unless you become a customer or the
        law requires us to keep them longer. After that we delete them.
      </p>
    ),
  },
  {
    id: 'rights',
    title: 'Your rights',
    body: (
      <>
        <p>You can ask us to:</p>
        <ul>
          <li>tell you what personal data we hold about you and how we use it;</li>
          <li>correct or complete it;</li>
          <li>delete it;</li>
          <li>stop contacting you.</li>
        </ul>
        <p>
          Write to{' '}
          <a href={`mailto:${siteConfig.email}?subject=Privacy%20request`} className="font-medium text-brand hover:underline">
            {siteConfig.email}
          </a>{' '}
          with the subject “Privacy request”. We reply within 30 days. If you are not satisfied with our reply, you can
          complain to the Data Protection Board of India.
        </p>
      </>
    ),
  },
  {
    id: 'security',
    title: 'Security',
    body: (
      <p>
        We use access controls and reputable providers to protect your data. No system is completely secure, so if we
        become aware of a breach that affects your data, we will tell you and the authorities as the law requires.
      </p>
    ),
  },
  {
    id: 'children',
    title: 'Children',
    body: <p>Our services are meant for businesses. We do not knowingly collect data from anyone under 18.</p>,
  },
  {
    id: 'changes',
    title: 'Changes to this policy',
    body: <p>If we change this policy, we will update the date at the top of this page.</p>,
  },
  {
    id: 'contact',
    title: 'Contact and grievances',
    body: (
      <p>
        For any question or complaint about your personal data, write to{' '}
        <a href={`mailto:${siteConfig.email}`} className="font-medium text-brand hover:underline">
          {siteConfig.email}
        </a>
        . Nexus AI, Noida, Uttar Pradesh, India.
      </p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <section aria-labelledby="privacy-heading" className="py-16 sm:py-24">
      <div className="mx-auto max-w-content px-5 sm:px-6">
        <div className="mx-auto max-w-[68ch]">
          <p className="label-mono mb-[18px]">Legal</p>
          <h1 id="privacy-heading" className="text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
            Privacy Policy
          </h1>
          <p className="mt-3 text-muted">Last updated {updated}</p>

          <div className="mt-10 grid gap-10">
            {sections.map((s) => (
              <section key={s.id} id={s.id} aria-labelledby={`${s.id}-heading`} className="scroll-mt-20">
                <h2 id={`${s.id}-heading`} className="text-xl font-semibold tracking-[-0.02em]">
                  {s.title}
                </h2>
                <div className="mt-3 grid gap-3 leading-relaxed text-muted [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1 [&_strong]:font-medium [&_strong]:text-fg [&_ul]:grid [&_ul]:gap-2">
                  {s.body}
                </div>
              </section>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
