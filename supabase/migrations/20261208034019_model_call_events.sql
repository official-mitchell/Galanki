create extension if not exists pgcrypto;

create table if not exists public.model_call_events (
  id uuid primary key default gen_random_uuid(),
  user_key_hash text not null,
  role text not null check (role in ('spec', 'question_author', 'grader')),
  provider text not null check (provider in ('openai', 'anthropic', 'perplexity')),
  model_name text not null,
  prompt_version text not null,
  status text not null default 'pending' check (status in ('pending', 'succeeded', 'failed')),
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create index if not exists model_call_events_created_at_idx
  on public.model_call_events (created_at desc);

create index if not exists model_call_events_user_created_at_idx
  on public.model_call_events (user_key_hash, created_at desc);

alter table public.model_call_events enable row level security;
revoke all on public.model_call_events from anon, authenticated;
grant select, insert, update on public.model_call_events to service_role;

create or replace function public.reserve_model_call(
  p_user_key_hash text,
  p_role text,
  p_provider text,
  p_model_name text,
  p_prompt_version text,
  p_user_daily_limit integer,
  p_total_daily_limit integer
)
returns uuid
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  utc_day_start timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  user_calls integer;
  total_calls integer;
  reserved_id uuid;
begin
  if p_user_daily_limit < 1 or p_total_daily_limit < 1 then
    raise exception using errcode = '22023', message = 'daily_limits_must_be_positive';
  end if;

  -- Serialize reservations so simultaneous requests cannot pass the same cap.
  perform pg_advisory_xact_lock(717203381);

  select count(*) into total_calls
  from public.model_call_events
  where created_at >= utc_day_start;
  if total_calls >= p_total_daily_limit then
    raise exception using errcode = 'P0001', message = 'total_daily_limit_reached';
  end if;

  select count(*) into user_calls
  from public.model_call_events
  where user_key_hash = p_user_key_hash and created_at >= utc_day_start;
  if user_calls >= p_user_daily_limit then
    raise exception using errcode = 'P0001', message = 'user_daily_limit_reached';
  end if;

  insert into public.model_call_events (user_key_hash, role, provider, model_name, prompt_version)
  values (p_user_key_hash, p_role, p_provider, p_model_name, p_prompt_version)
  returning id into reserved_id;

  return reserved_id;
end;
$$;

revoke all on function public.reserve_model_call(text, text, text, text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.reserve_model_call(text, text, text, text, text, integer, integer) to service_role;
