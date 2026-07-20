# MicroManus — Setup Guide

This app needs four external services, all free/test-tier: **Supabase** (auth
+ database + storage), **Stripe** (test-mode payments), **Serper**
(server-side web search tool key), and **Vercel** (hosting). Nothing else —
reviewers/users bring their own LLM API key at runtime; none is stored in
this codebase or its environment.

Estimated setup time: ~20 minutes.

---

## 1. Create a Supabase project

1. Go to [supabase.com](https://supabase.com) → **New project**. Pick any name/region, set a database password (you won't need it directly).
2. Once it's provisioned, open **Project Settings → API**. Copy:
   - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon public` key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` key (Project Settings → API → reveal) → `SUPABASE_SERVICE_ROLE_KEY`
     (⚠️ never expose this to the browser — it's only used in server routes)

### 1a. Run the database migration

1. Open **SQL Editor** in the Supabase dashboard.
2. Paste the entire contents of [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql) and click **Run**.
3. This creates all tables (`profiles`, `payments`, `coupon_redemptions`, `llm_configs`, `threads`, `messages`, `usage_records`), RLS policies, the `consume_credit`/`grant_credits` functions, the new-user trigger, and a public `reports` storage bucket for generated PDFs.

### 1b. Enable Google + GitHub OAuth

Go to **Authentication → Providers**.

**Google:**
1. Toggle it on. You'll need a Google OAuth Client ID/Secret — create one at [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials) → **Create Credentials → OAuth client ID → Web application**.
2. Under **Authorized redirect URIs**, add the callback URL Supabase shows on this provider's config screen — it looks like:
   `https://<your-project-ref>.supabase.co/auth/v1/callback`
3. Paste the resulting Client ID + Client Secret back into Supabase and Save.

**GitHub:**
1. Toggle it on. Create an OAuth App at [github.com/settings/developers](https://github.com/settings/developers) → **New OAuth App**.
2. **Authorization callback URL**: same Supabase callback URL as above.
3. Paste the Client ID + Client Secret into Supabase and Save.

### 1c. Set the site URL + redirect URLs

Go to **Authentication → URL Configuration**:
- **Site URL**: your deployed app URL (e.g. `https://micromanus.vercel.app`)
- **Redirect URLs**: add `https://<your-app-url>/auth/callback` (and `http://localhost:3000/auth/callback` if you also want local dev to work)

---

## 2. Set up Stripe (test mode)

1. Create a free account at [stripe.com](https://stripe.com) (or use an existing one) and make sure you're in **Test mode** (toggle top-right of the dashboard).
2. **Developers → API keys** → copy the **Secret key** → `STRIPE_SECRET_KEY`.
3. **Developers → Webhooks → Add endpoint**:
   - Endpoint URL: `https://<your-app-url>/api/stripe/webhook`
   - Events to send: select `checkout.session.completed`
   - After creating it, copy the **Signing secret** (`whsec_...`) → `STRIPE_WEBHOOK_SECRET`
4. Test card for the paywall: **4242 4242 4242 4242**, any future expiry, any CVC, any ZIP. (This is shown on the paywall page too.)

You can also test the webhook locally with the Stripe CLI (`stripe listen --forward-to localhost:3000/api/stripe/webhook`), but this isn't required for the deployed app — the success-redirect route (`/api/stripe/success`) also grants credits immediately as a fallback, so checkout works end-to-end even before the webhook is wired up.

---

## 3. Get a Serper API key

1. Sign up at [serper.dev](https://serper.dev) — **no credit card required**. You get **2,500 free queries** on signup (one-time, not monthly), which is plenty for this project.
2. Copy your API key from the dashboard → `SERPER_API_KEY`.

Serper is a Google Search API wrapper — the agent's `web_search` tool calls `POST https://google.serper.dev/search`. This is a **search key**, not an LLM key — it's fine for it to live in the server environment, per the assignment's "no pre-loaded LLM key" rule. (The assignment's own tips list "Brave Search API or SERP api or any other web search api" as acceptable options — Serper falls under "SERP api".)

---

## 4. Generate an encryption secret

User-supplied LLM API keys are encrypted at rest (AES-256-GCM) before being stored in `llm_configs`. Generate a 32-byte hex secret:

```sh
openssl rand -hex 32
```

Put the result in `ENCRYPTION_SECRET`.

---

## 5. Environment variables

Copy `.env.example` to `.env.local` for local dev, and add the same variables in **Vercel → Project Settings → Environment Variables** for deployment:

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
SERPER_API_KEY=
ENCRYPTION_SECRET=
NEXT_PUBLIC_APP_URL=https://<your-app-url>   # http://localhost:3000 for local dev
```

---

## 6. Deploy to Vercel

1. Push this repo to GitHub (or import it directly).
2. In [vercel.com](https://vercel.com) → **New Project** → import the repo.
3. Framework preset should auto-detect **Next.js**. No build command changes needed.
4. Add all the environment variables from step 5.
5. Deploy. Once live, go back to Supabase (step 1c) and Stripe (step 2) and make sure the redirect/webhook URLs point at the **actual deployed URL**, not a placeholder.
6. Update `NEXT_PUBLIC_APP_URL` in Vercel to match the final URL and redeploy if it changed.

The agent loop runs inside a Vercel serverless function with `maxDuration = 60` (the Hobby plan ceiling) and streams its response — no filesystem writes, no long-running server, so it's compatible with Vercel's execution model out of the box. If you're on a Pro plan and want more headroom for deep multi-step research turns, bump `maxDuration` in `src/app/api/threads/[threadId]/messages/route.ts`.

---

## Try it end-to-end

1. Visit your deployed URL → **Sign in with Google or GitHub**.
2. You'll land on the paywall. Either:
   - Enter coupon `SID_DRDROID`, or
   - Pay $5 with the Stripe test card above.
   Either path grants 5 credits.
3. Go to **Settings**, pick a provider (OpenAI / Anthropic / Kimi), paste an API key you own, hit **Test connection**, then **Save**.
4. Go to **Chat**, click the example prompt (or type your own) — e.g. *"Create a report explaining the recent forest fires in California, what is causing them, and what can be done to avoid it."* Watch it search, read sources, and (if it decides a report is warranted) attach a downloadable PDF.
5. Check **Usage** to see per-thread token/cost breakdown.

## Notes on scope / trade-offs

- **Next.js version**: pinned to the latest `14.2.x` patch (14.2.35) rather than jumping to Next 16, since 15/16 made `params`/`cookies()` async across every route — a wide-reaching rewrite out of scope here. 14.2.35 includes the fix for the critical middleware-auth-bypass CVE; the remaining `npm audit` findings are for features this app doesn't use (`next/image` remotePatterns, i18n middleware, CSP nonces, custom rewrites).
- **Kimi/Moonshot pricing** in `src/lib/pricing.ts` is approximate (Moonshot's published international rates weren't independently re-verified at build time) — OpenAI and Anthropic prices were confirmed live against each provider's current pricing pages.
- **Cross-turn context** persists final user/assistant messages only — intermediate tool-call scaffolding from a turn's research loop isn't replayed into later turns, keeping context lean (standard practice; the model still sees full source text within the turn that fetched it).
- **`fetch_page`** extracts text with a lightweight regex-based HTML stripper (no headless browser/JS rendering), truncated to ~4k tokens — good enough for most article/news pages, not for JS-rendered SPAs.
