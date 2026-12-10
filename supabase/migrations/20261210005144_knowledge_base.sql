create table public.sources (
  id uuid primary key default gen_random_uuid(),
  title text not null check (title ~ '[^[:space:]]'),
  content text not null check (content ~ '[^[:space:]]'),
  created_at timestamptz not null default now()
);

create table public.chunks (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.sources (id),
  position integer not null check (position >= 0),
  content text not null check (content ~ '[^[:space:]]'),
  created_at timestamptz not null default now(),
  unique (source_id, position)
);

create table public.nodes (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('domain', 'topic', 'module', 'concept')),
  title text not null check (title ~ '[^[:space:]]'),
  created_at timestamptz not null default now()
);

create table public.edges (
  id uuid primary key default gen_random_uuid(),
  from_node_id uuid not null references public.nodes (id),
  to_node_id uuid not null references public.nodes (id),
  kind text not null check (kind ~ '[^[:space:]]'),
  created_at timestamptz not null default now(),
  check (from_node_id <> to_node_id),
  unique (from_node_id, to_node_id, kind)
);

create index edges_to_node_id_idx on public.edges (to_node_id);

create table public.claims (
  id uuid primary key default gen_random_uuid(),
  chunk_id uuid not null references public.chunks (id),
  node_id uuid references public.nodes (id),
  statement text not null check (statement ~ '[^[:space:]]'),
  created_at timestamptz not null default now()
);

create index claims_chunk_id_idx on public.claims (chunk_id);
create index claims_node_id_idx on public.claims (node_id);

create table public.modules (
  id uuid primary key default gen_random_uuid(),
  node_id uuid not null unique references public.nodes (id),
  description text check (description ~ '[^[:space:]]'),
  created_at timestamptz not null default now()
);

create table public.objectives (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.modules (id),
  position integer not null check (position >= 0),
  statement text not null check (statement ~ '[^[:space:]]'),
  created_at timestamptz not null default now(),
  unique (module_id, position)
);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  objective_id uuid not null references public.objectives (id),
  question text not null check (question ~ '[^[:space:]]'),
  answer text not null check (answer ~ '[^[:space:]]'),
  created_at timestamptz not null default now()
);

create index items_objective_id_idx on public.items (objective_id);

create table public.attempts (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items (id),
  learner_id uuid not null,
  interaction_type text not null check (interaction_type ~ '[^[:space:]]'),
  answer text not null,
  created_at timestamptz not null default now()
);

create index attempts_item_id_idx on public.attempts (item_id);
create index attempts_learner_history_idx on public.attempts (learner_id, created_at, id);

alter table public.sources enable row level security;
alter table public.chunks enable row level security;
alter table public.claims enable row level security;
alter table public.nodes enable row level security;
alter table public.edges enable row level security;
alter table public.modules enable row level security;
alter table public.objectives enable row level security;
alter table public.items enable row level security;
alter table public.attempts enable row level security;

revoke all on table
  public.sources, public.chunks, public.claims, public.nodes, public.edges,
  public.modules, public.objectives, public.items, public.attempts
  from public, anon, authenticated, service_role;

grant select, insert, update, delete on table
  public.sources, public.chunks, public.claims, public.nodes, public.edges,
  public.modules, public.objectives, public.items
  to service_role;

grant select, insert on table public.attempts to service_role;

create function public.reject_attempt_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception using errcode = '55000', message = 'attempts is append-only';
end;
$$;

revoke all on function public.reject_attempt_mutation()
  from public, anon, authenticated, service_role;

create trigger attempts_are_append_only
before update or delete or truncate on public.attempts
for each statement execute function public.reject_attempt_mutation();
