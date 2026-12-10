# Nexus AI Email Marketing Agents

Multi-agent B2B email marketing pipeline for Nexus AI (`outreach/`):

1. **Prospector Agent** ([agents/prospector.ts](./agents/prospector.ts)): Uses Apollo's two-step search (`/mixed_people/api_search` → `/people/bulk_match`) to scrape & enrich **Tier 1**, **Tier 2**, **US**, and **Australia** leads mapped to Nexus AI's 4 services (`automation`, `voice-chat`, `chatbots`, `voice-agents`) and industries, deduplicating before spending credits and syncing against `/api/unsubscribe/list`.
2. **Qualifier & Tiering Agent** ([agents/qualifier.ts](./agents/qualifier.ts)): Scores leads (`0–100`), classifies `city_tier` (`tier1` | `tier2` | `global`) and `account_tier` (`tier1` | `tier2`), and assigns the highest-fit Nexus AI service.
3. **Copywriter Agent** ([agents/copywriter.ts](./agents/copywriter.ts)): Uses Gemini (`@google/genai`) to generate a 3-step personalized outreach sequence (Day 0, Day 3, Day 7) with signed `/unsubscribe?e=...&t=...` HMAC links matching [lib/unsubscribe-token.ts](../lib/unsubscribe-token.ts).
4. **Sender & Sequence Agent** ([agents/sender.ts](./agents/sender.ts)): Dispatches approved drafts through pluggable adapters in [senders/](./senders/) (**G Suite SMTP**, **Brevo API**, or **Apollo Sequences**) with daily caps, business-hours enforcement (09:00–19:00 IST), and dry-run protection.

## Setup

1. **(Recommended) Database**: Run [../supabase/outreach-schema.sql](../supabase/outreach-schema.sql) in your Supabase SQL editor. If Supabase env vars are not set yet, the pipeline automatically stores state locally in `outreach/data/store.json`.
2. **Environment variables**: Copy keys from `.env.example` into `.env.local`:
   - `APOLLO_API_KEY` (required for `scrape` and `apollo` sender)
   - `GEMINI_API_KEY` (already in `.env.local`; optional `GEMINI_MODEL`, defaults to `gemini-2.5-flash` with fallback)
   - `UNSUBSCRIBE_SECRET` (same 32+ char secret set on Vercel so unsubscribe links and `/api/unsubscribe/list` sync match)
   - Choose your sender env vars:
     - **G Suite (recommended for cold outreach):** `GSUITE_USER`, `GSUITE_APP_PASSWORD`, `OUTREACH_FROM_EMAIL`
     - **Apollo Sequences:** `APOLLO_EMAIL_ACCOUNT_ID`, `APOLLO_SEQUENCE_ID` (run `npm run outreach -- apollo-sequences` to view IDs)
     - **Brevo (warm/opted-in follow-ups):** `BREVO_API_KEY`, `OUTREACH_FROM_EMAIL`

## Typical workflow

```bash
# 1. Preview Apollo search without spending credits (requires paid Apollo plan)
npm run outreach -- scrape --tier tier1 --service voice-agents --industry real-estate --limit 25 --dry-run

# 2. Scrape & enrich Tier 1 and Tier 2 leads (or import an Apollo CSV export on the Free plan)
npm run outreach -- scrape --tier tier1 --service voice-agents --industry real-estate --limit 25
npm run outreach -- scrape --tier tier2 --service automation --industry ecommerce-d2c --limit 25
# Or on Apollo Free plan: save leads in app.apollo.io and sync via API, or import CSV:
npm run outreach -- sync-contacts
npm run outreach -- import-csv --file ./outreach/data/apollo-export.csv

# 3. Qualify & score leads into Tier 1 / Tier 2
npm run outreach -- qualify

# 4. Generate 3-step personalized drafts with Gemini
npm run outreach -- draft --campaign re-tier1-may --tier tier1 --limit 20

# 5. Export & review drafts before approving
npm run outreach -- review --campaign re-tier1-may --export
npm run outreach -- review --campaign re-tier1-may --approve-all

# 6. Dry-run send check, then live send via G Suite (or --provider apollo / --provider brevo)
npm run outreach -- send --provider gsuite --campaign re-tier1-may
npm run outreach -- send --provider gsuite --campaign re-tier1-may --live

# Check funnel status anytime
npm run outreach -- status
```
