# MicroManus — Complete Project Walkthrough

This doc is written so you can explain the project end-to-end without needing
to re-read code — what it does, why each piece of tech was chosen, how the
pieces connect, and the exact step-by-step flow for every feature. Read it
top to bottom once; the later sections assume the earlier ones.

---

## 1. What it is, in one paragraph

MicroManus is a chat-based "deep research" AI agent, similar in spirit to
Perplexity — you ask it something, it searches the web, reads sources, and
answers (optionally producing a downloadable PDF report). It's wrapped in a
SaaS shell: Google sign-in, a paywall that unlocks 5 credits (via coupon or a
real Stripe payment), a bring-your-own-key (BYOK) model picker so *you*
supply the OpenAI/Anthropic/Kimi API key, and a cost dashboard that shows
exactly what each conversation cost, split by input/output/cached tokens.

---

## 2. Tech stack — what, and why

| Piece | What it's for | Why this one |
|---|---|---|
| **Next.js 14 (App Router)** | Frontend + backend in one codebase | One deployable unit on Vercel — pages *and* API routes live in the same project, no separate backend service to stand up. App Router's Route Handlers give you a plain HTTP function per route (`route.ts`), which is exactly the shape needed for streaming responses. |
| **Supabase** | Auth, Postgres database, file storage | One vendor for three things that would otherwise be three separate services (an auth provider, a hosted Postgres, an S3-like blob store). Ships with **Row Level Security (RLS)** built into Postgres itself, so "a user can only see their own rows" is enforced by the *database*, not by application code that could have a bug. Free tier is generous enough for this whole assignment. |
| **Google OAuth (via Supabase Auth)** | Sign-in | The assignment requires social-login-only, no passwords. Supabase wraps the OAuth handshake so the app never sees Google credentials directly — Supabase's Auth server (not `api.openai.com` or anything app-specific) talks to Google, and hands the app back a signed session. *(Google Cloud enters the picture only because that's where you register an OAuth Client ID/Secret — "Google Cloud" here just means the Google Cloud Console screen for creating OAuth credentials, not that anything is hosted on Google Cloud.)* |
| **Stripe (test mode)** | The $5 paywall-unlock payment | Industry-standard, has a first-class "Checkout Session" product that handles the entire card-entry UI/PCI compliance for you — the app never touches raw card numbers. Test mode + Stripe's `4242...` test card means the whole payment flow is provably real without moving real money. |
| **Serper** | Web search tool for the agent | The agent needs to search the internet. Serper is a thin wrapper around Google Search results, returned as clean JSON (title/link/snippet) — no scraping, no CAPTCHA fighting. Chosen over Brave Search specifically because Brave requires a credit card even for its free tier; Serper gives 2,500 free queries with no card. The assignment's own tips explicitly list "Brave Search API or SERP api or any other web search api" as acceptable — Serper is a SERP API. |
| **pdfkit** | Generates the downloadable PDF report artifact | A pure-Node PDF renderer — builds the file in memory (no filesystem writes), which matters because Vercel's serverless functions only allow writes to `/tmp`, not arbitrary paths. |
| **OpenAI SDK + Anthropic SDK** | Talking to the LLM providers | Each vendor's *own* SDK, not one universal client — because OpenAI, Anthropic, and Kimi (which is OpenAI-compatible) don't share a request/response shape. See §5c for how the app decides which one to use. |
| **Vercel** | Hosting | The assignment explicitly disallows "localhost" or a bare GitHub repo — it needs a real URL. Vercel deploys a Next.js app with zero config, and its serverless functions are exactly the execution model the agent loop needs (a request comes in, does work, streams a response, exits — no long-running server to manage). |

---

## 3. Codebase map

```
src/
  app/                          Next.js App Router — pages AND api routes
    page.tsx                    Landing page (sign-in buttons)
    paywall/page.tsx            Coupon / Stripe checkout UI
    settings/page.tsx           BYOK model config UI
    chat/[threadId]/page.tsx    Chat UI (server component, fetches initial data)
    usage/page.tsx              Cost dashboard
    api/
      coupon/route.ts           POST — redeem SID_DRDROID
      stripe/checkout/route.ts  POST — create a Stripe Checkout Session
      stripe/success/route.ts  GET  — Stripe redirects here after payment
      stripe/webhook/route.ts  POST — Stripe calls this async (source of truth)
      llm-config/route.ts       GET/POST — save/read BYOK settings
      llm-config/test/route.ts POST — "Test connection" button
      threads/route.ts          GET/POST — list / create chat threads
      threads/[id]/route.ts     GET/DELETE — one thread + its messages
      threads/[id]/messages/route.ts   POST — THE CORE: runs the agent loop, streams back progress
    auth/callback/route.ts      Where Supabase sends the browser after OAuth
  components/                   React components (Nav, SettingsForm, chat UI parts)
  lib/
    supabase/{client,server,admin}.ts   3 different Supabase clients (see §6)
    crypto.ts                   AES-256-GCM encrypt/decrypt for the stored API key
    pricing.ts                  Hardcoded $/1M-token table per model
    billing.ts                  Coupon code + credit constants
    stripe.ts                   Stripe SDK client factory
    llm/
      types.ts                  Shared message/tool/usage types
      openaiCompatible.ts        Calls OpenAI, or anything OpenAI-shaped (incl. Kimi)
      anthropic.ts               Calls Anthropic's native Messages API
      router.ts                 Decides which of the two to use
      errors.ts                 Turns a raw provider error into a human message
    agent/
      loop.ts                   THE AGENT LOOP — think → tool call → observe → repeat
      tools.ts                  Tool definitions + dispatcher
    tools/
      webSearch.ts               Calls Serper
      fetchPage.ts               Fetches + strips HTML from a URL
      generatePdf.ts             Renders markdown → PDF → uploads to Supabase Storage
  middleware.ts                  Runs before every request — auth + paywall gating
supabase/migrations/0001_init.sql  The entire DB schema, paste-and-run once
```

---

## 4. Database schema (Postgres, via Supabase)

Seven tables, all with **Row Level Security** turned on (a user's Postgres
query — even if the API route had a bug — physically cannot return another
user's rows, because Postgres itself checks `auth.uid() = user_id` on every
query):

- **`profiles`** — one row per user: `credits` (int), `unlocked_at` (timestamp,
  null until they pay/redeem). Auto-created by a Postgres **trigger** the
  instant a new `auth.users` row appears (`on_auth_user_created`), so there's
  never a race condition between "user signs up" and "profile exists."
- **`payments`** — one row per Stripe Checkout Session (`pending` →
  `completed`), so re-processing the same session (webhook fires twice, or
  both the webhook *and* the redirect-back handler fire) is idempotent.
- **`coupon_redemptions`** — `unique(user_id, code)` constraint is what
  actually prevents redeeming `SID_DRDROID` twice — the second insert just
  fails with a Postgres unique-violation, which the API route catches and
  turns into "already redeemed."
- **`llm_configs`** — one row per user: provider, base URL, model, and the
  **encrypted** API key (see §5c).
- **`threads`** / **`messages`** — the chat history. A message row can carry
  an `artifact` (the PDF card) and `status_steps` (the "Searching…",
  "Reading…" lines shown while the agent works).
- **`usage_records`** — one row *per LLM call* (not per chat message — a
  single user message can trigger several LLM calls if the agent loops), each
  with input/output/cached token counts and a computed `cost_usd`.

Two Postgres **functions** (`security definer`, meaning they run with
elevated privileges regardless of who calls them) do the credit math
*atomically*, right inside the database:
- `consume_credit(user_id)` — `UPDATE ... SET credits = credits - 1 WHERE credits > 0 RETURNING credits` — this single atomic statement is what prevents a race condition where two simultaneous requests could both see "1 credit left" and both let it through.
- `grant_credits(user_id, amount)` — adds credits and stamps `unlocked_at` on first grant.

---

## 5. The complete request flows

### 5a. Sign-up → paywall

1. Landing page → "Continue with Google" → `supabase.auth.signInWithOAuth({provider: 'google'})`. This redirects the *browser* to Google, then Google redirects to Supabase's own auth server, which redirects to `/auth/callback` in the app with a code.
2. `/auth/callback` exchanges that code for a session (sets cookies) and redirects to `/chat`.
3. **`middleware.ts`** runs on every request. It reads the session cookie, checks the user's `profiles.unlocked_at`. If null, it force-redirects to `/paywall` — this is enforced server-side on every request, not just hidden by the UI.
4. On `/paywall`: either type `SID_DRDROID` (→ `POST /api/coupon`, checked against an exact string match, insert into `coupon_redemptions` which fails if already redeemed, then `grant_credits`), or click pay (→ `POST /api/stripe/checkout` creates a Checkout Session, browser navigates to Stripe's hosted page, Stripe redirects back to `/api/stripe/success` which verifies payment and grants credits — the webhook is a second, independent path to the same `grant_credits` call, so it's correct even if the browser never returns).

### 5b. Sending a chat message (credits)

`POST /api/threads/:id/messages` — this is the request that does everything:
1. Confirms the user is signed in and the thread belongs to them.
2. Calls `consume_credit` — if it returns `false` (0 credits), the request stops here with a 402 and the UI shows "out of credits." This is the *only* place credits are checked — enforced server-side regardless of what the frontend shows.
3. Inserts the user's message into `messages`.
4. Loads the **full prior message history** for this thread and hands it to the agent loop (this is "context held within the same chat" — every turn re-sends the whole conversation).

### 5c. BYOK — how "bring your own key" actually works

1. Settings page: pick a provider (OpenAI / Anthropic / Kimi), a model, a base URL (pre-filled per provider), paste an API key.
2. **"Test connection"** → `POST /api/llm-config/test` → makes one real, tiny (`max_tokens: 1`) call to whatever provider/model/URL you specified, and reports success or a specific failure reason (bad key vs. wrong model vs. rate-limited vs. **insufficient quota/billing** — these look identical as a bare HTTP 429 unless you inspect the error body, which the app does).
3. **"Save"** → `POST /api/llm-config` → the key is encrypted with **AES-256-GCM** (`lib/crypto.ts`) using a server-only secret (`ENCRYPTION_SECRET`, 32 random bytes, never sent to the browser, never logged) and stored as `encrypted_api_key`. The plaintext key is never written to the database.
4. When you actually chat, the messages route reads that row, **decrypts** the key server-side, and uses it for exactly one outbound call to the provider — the decrypted key never leaves the server, never touches the client.
5. **Which SDK gets used?** — `lib/llm/router.ts` checks: if `provider === 'anthropic'` OR the base URL contains the word "anthropic", it uses Anthropic's native Messages API (different request/response shape, different auth header). Otherwise it treats the endpoint as OpenAI-compatible (covers OpenAI itself, and Kimi/Moonshot, since Moonshot's API deliberately mirrors OpenAI's).

### 5d. The agent loop — the core of the assignment

This is `lib/agent/loop.ts`, called `runAgentLoop`. The shape is exactly what
the assignment describes — *think → tool call → observe → think again*:

```
messages = [system prompt, ...full conversation so far]
repeat up to 8 times:
  response = call the LLM with (messages, [web_search, fetch_page, generate_pdf_report])
  record token usage for this call
  if response has no tool calls:
    → done, this is the final answer
  else:
    append the assistant's tool-call request to messages
    for each tool call:
      run it for real (hit Serper, fetch a URL, or render+upload a PDF)
      append the tool's result to messages
    → loop back to the top with the LLM now able to see that result
```

Three tools, defined once in `lib/agent/tools.ts` in OpenAI's function-calling
JSON-schema format (Anthropic's translator converts the same schema into its
own `input_schema` format, so tools are defined exactly once):

- **`web_search(query)`** → real Serper API call, returns top ~8 results.
- **`fetch_page(url)`** → fetches a page, strips HTML down to readable text (regex-based, no headless browser — good enough for articles, truncated to ~4k tokens so one page can't blow the context budget).
- **`generate_pdf_report(title, markdown_content)`** → renders the markdown with pdfkit (headings, bullets, bold), uploads the resulting file to a public Supabase Storage bucket, returns a real downloadable URL. This is what shows up as the PDF card in chat.

While the loop runs, each step (`"Searching: …"`, `"Reading: …"`, an artifact
appearing) is pushed to the browser as a line of a streaming NDJSON response
— that's the "Perplexity-style" live status the UI shows.

**Why only the final text is saved across turns, not the tool-call scaffolding:**
When a *new* user message comes in later in the same thread, the loop is
re-seeded from the DB with just the past user/assistant *text* — not the
intermediate tool_use/tool_result messages from earlier turns. That keeps
context lean over a long conversation while still giving the model everything
it actually needs (it already "used" those tool results to produce the
answer it gave; it doesn't need to re-see the raw search results from three
turns ago).

### 5e. Cost & caching — how the token math works

Every single LLM call (not just the final answer — every iteration of the
loop) writes one row to `usage_records` with `{model, input_tokens,
output_tokens, cached_tokens, cost_usd}`. Cost is computed from a hardcoded
price table (`lib/pricing.ts`, $/1M tokens per model, sourced from each
provider's published pricing) — `cost = input*price_in + output*price_out +
cached*price_cached_in`.

**Caching specifically:** OpenAI caches automatically once a prompt passes
~1024 tokens — nothing to configure, the app just reads
`prompt_tokens_details.cached_tokens` back from the response. Anthropic
requires *opting in* explicitly with a `cache_control: {type: "ephemeral"}`
marker on a content block — the app marks the system prompt (which is
byte-identical on every single call, since it's a hardcoded string) and the
last block of the growing conversation. This matters a lot *specifically*
for this app, because one user message can trigger up to 8 LLM calls in a
loop, each resending the same growing tool-history — caching means only the
first call in that loop pays full price for the shared prefix.

The `/usage` page just aggregates `usage_records` by thread: sum tokens,
sum cost, show a totals row.

---

## 6. Security model, concretely

- **Three different Supabase clients**, each with a distinct trust level:
  - `lib/supabase/client.ts` — browser client, anon key, RLS fully applies.
  - `lib/supabase/server.ts` — server-side, still the *user's* identity (reads their session cookie), RLS still applies. Used for anything "do this as the logged-in user."
  - `lib/supabase/admin.ts` — the **service role key**, bypasses RLS entirely. Used *only* for things no user should be able to do themselves via a normal query: crediting an account, writing `usage_records`, uploading to Storage.
- **Middleware** (`middleware.ts`) is the single choke point for two things: "are you logged in" and "have you unlocked the paywall" — checked before the request ever reaches a page. API routes are deliberately *excluded* from middleware's redirect behavior (they do their own `401`/`402` JSON) — redirecting a `fetch()` call turns a clean error into a followed redirect to an HTML page, which breaks the frontend's error handling.
- **No LLM key ever lives in the codebase or environment** — grep the repo, there isn't one. Every LLM call uses a key that came from that specific user's `llm_configs` row, decrypted just-in-time.
- **The Stripe webhook signature is verified** (`stripe.webhooks.constructEvent`) before trusting anything in the payload — otherwise anyone could POST a fake "payment succeeded" event.

---

## 7. Design decisions worth mentioning proactively

- **Why not stream every LLM call token-by-token?** The agent loop's
  intermediate calls (deciding to search, reading a tool result) aren't shown
  to the user anyway — only the *final* answer needs to feel live, and status
  events (`"Searching: …"`) give the "it's working" feedback in the meantime.
  This trades a small amount of "real-time" feel for dramatically simpler,
  more robust code across two very different provider streaming formats.
- **Why credits are deducted *before* the agent loop runs, not after success:**
  matches the assignment's literal spec ("1 credit per user message sent to
  the agent") — the cost was already incurred in "the agent tried," even if
  the specific provider call then failed for an unrelated reason (bad key,
  rate limit).
- **Why the error messages distinguish "rate limited" from "insufficient quota/billing":**
  both come back from providers as a bare HTTP 429 — but they mean completely
  different things (wait a minute, vs. add money to the account) and a
  bad key/billing message is explicitly called out in the assignment's
  quality bar ("bad API key → clear message").

---

## 8. Likely questions, and how you'd answer them

**"Walk me through what happens when I click send on a message."**
→ Use §5b then §5d, in order — credit check, save message, load history, run the loop, stream status + final answer, save the assistant's reply + usage rows.

**"Why Supabase over rolling your own auth/DB?"**
→ One vendor for auth + Postgres + storage; RLS pushes the "can only see your own data" guarantee into the database itself instead of trusting application code to get every query right.

**"How do you support three completely different LLM providers with one codebase?"**
→ A shared internal message format (`AgentMessage`), and two translator modules that each convert it to/from that provider's actual wire format — the agent loop itself never knows which provider it's talking to.

**"What happens if the API key is wrong, or the provider is down?"**
→ Every provider call is wrapped so a failure produces a specific, human-readable message (bad key / wrong model / rate-limited / out of quota / provider down) rather than a crash — shown both in Settings' "Test connection" and inline in the chat as an error bubble, without losing the credit-and-message bookkeeping already done.

**"How would you scale this?"** (if asked) → The agent loop already runs as a
stateless serverless function per request; the main thing that doesn't scale
today is the 8-iteration cap and doing the loop synchronously inside one
HTTP request — a "real" version would move long-running research into a
background job/queue and let the client poll or subscribe for updates instead
of holding one HTTP connection open for the whole loop.
