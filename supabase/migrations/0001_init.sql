-- ============================================================================
-- MicroManus — initial schema
-- Paste this entire file into the Supabase SQL editor and run it once.
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- profiles: 1 row per auth user. Tracks paywall/credit state.
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  credits integer not null default 0,
  unlocked_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = user_id);

create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = user_id);

-- profiles are created by a trigger (service role), and mutated by server
-- routes using the service role key, so no public insert policy is needed.

-- Auto-create a profile row the moment a new auth user is created.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (user_id, credits, unlocked_at)
  values (new.id, 0, null)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Atomically consume one credit. Returns true if a credit was available
-- and was consumed, false otherwise. Called from server routes with the
-- service role key so it bypasses RLS by design (security definer).
create or replace function public.consume_credit(p_user_id uuid)
returns boolean
language plpgsql
security definer set search_path = public
as $$
declare
  remaining integer;
begin
  update public.profiles
    set credits = credits - 1
    where user_id = p_user_id and credits > 0
    returning credits into remaining;

  return remaining is not null;
end;
$$;

-- Grant credits (used by coupon redemption + stripe webhook).
create or replace function public.grant_credits(p_user_id uuid, p_amount integer)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  update public.profiles
    set credits = credits + p_amount,
        unlocked_at = coalesce(unlocked_at, now())
    where user_id = p_user_id;
end;
$$;

-- ----------------------------------------------------------------------------
-- payments: stripe checkout sessions
-- ----------------------------------------------------------------------------
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  stripe_session_id text unique not null,
  amount_cents integer not null default 500,
  status text not null default 'pending', -- pending | completed | failed
  created_at timestamptz not null default now()
);

alter table public.payments enable row level security;

create policy "payments_select_own" on public.payments
  for select using (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- coupon_redemptions: prevents a user from redeeming the same code twice
-- ----------------------------------------------------------------------------
create table if not exists public.coupon_redemptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  code text not null,
  redeemed_at timestamptz not null default now(),
  unique (user_id, code)
);

alter table public.coupon_redemptions enable row level security;

create policy "coupon_redemptions_select_own" on public.coupon_redemptions
  for select using (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- llm_configs: per-user BYOK model settings. api key is encrypted at rest
-- with AES-256-GCM using ENCRYPTION_SECRET (server-side only, see lib/crypto.ts)
-- ----------------------------------------------------------------------------
create table if not exists public.llm_configs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  provider text not null default 'openai', -- openai | anthropic | kimi
  base_url text not null default 'https://api.openai.com/v1',
  model text not null default 'gpt-4o-mini',
  encrypted_api_key text not null,
  last_test_ok boolean,
  last_test_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.llm_configs enable row level security;

create policy "llm_configs_select_own" on public.llm_configs
  for select using (auth.uid() = user_id);

create policy "llm_configs_insert_own" on public.llm_configs
  for insert with check (auth.uid() = user_id);

create policy "llm_configs_update_own" on public.llm_configs
  for update using (auth.uid() = user_id);

create policy "llm_configs_delete_own" on public.llm_configs
  for delete using (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- threads + messages: chat history
-- ----------------------------------------------------------------------------
create table if not exists public.threads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New chat',
  model text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.threads enable row level security;

create policy "threads_select_own" on public.threads
  for select using (auth.uid() = user_id);
create policy "threads_insert_own" on public.threads
  for insert with check (auth.uid() = user_id);
create policy "threads_update_own" on public.threads
  for update using (auth.uid() = user_id);
create policy "threads_delete_own" on public.threads
  for delete using (auth.uid() = user_id);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.threads(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null, -- system | user | assistant | tool
  content text not null default '',
  tool_calls jsonb,
  tool_call_id text,
  tool_name text,
  artifact jsonb, -- { type: 'pdf', title, url }
  status_steps jsonb, -- agent progress steps shown in UI (searching, reading, etc.)
  created_at timestamptz not null default now()
);

alter table public.messages enable row level security;

create policy "messages_select_own" on public.messages
  for select using (auth.uid() = user_id);
create policy "messages_insert_own" on public.messages
  for insert with check (auth.uid() = user_id);

create index if not exists messages_thread_id_idx on public.messages(thread_id, created_at);

-- ----------------------------------------------------------------------------
-- usage_records: per-LLM-call token + cost accounting
-- ----------------------------------------------------------------------------
create table if not exists public.usage_records (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.threads(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  model text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cached_tokens integer not null default 0,
  cost_usd numeric(12,6) not null default 0,
  created_at timestamptz not null default now()
);

alter table public.usage_records enable row level security;

create policy "usage_records_select_own" on public.usage_records
  for select using (auth.uid() = user_id);

create index if not exists usage_records_user_idx on public.usage_records(user_id, created_at);

-- ----------------------------------------------------------------------------
-- Storage bucket for generated PDF reports
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('reports', 'reports', true)
on conflict (id) do nothing;

create policy "reports_public_read" on storage.objects
  for select using (bucket_id = 'reports');

-- Uploads happen via the service role key from server routes, so no public
-- insert policy is required (service role bypasses RLS entirely).

-- ============================================================================
-- End of migration
-- ============================================================================
