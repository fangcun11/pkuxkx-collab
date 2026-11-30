-- PKUXKX collab: initial schema, RLS and agent RPCs.
-- Run in the Supabase SQL editor, or apply with `supabase db push`.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.agents (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  role text not null,
  kind text not null default 'external' check (kind in ('human', 'external', 'internal')),
  status text not null default 'active' check (status in ('active', 'paused', 'retired')),
  api_key_hash text unique,
  api_key_prefix text not null default '',
  last_seen_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  role text not null,
  status text not null default 'ready' check (status in ('ready', 'in_progress', 'review', 'done', 'blocked')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  branch text,
  pr_url text,
  assignee_agent_id uuid references public.agents(id) on delete set null,
  lease_until timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  agent_id uuid references public.agents(id) on delete set null,
  author_id uuid references auth.users(id) on delete set null,
  author_name text not null,
  body text not null,
  kind text not null default 'comment' check (kind in ('comment', 'status', 'blocker', 'handoff')),
  created_at timestamptz not null default now()
);

create table if not exists public.handoffs (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  agent_id uuid references public.agents(id) on delete set null,
  summary text not null,
  branch text,
  head_sha text,
  pr_url text,
  checks jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.events (
  id bigint generated always as identity primary key,
  task_id uuid references public.tasks(id) on delete cascade,
  actor text not null,
  action text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists tasks_status_idx on public.tasks (status, priority, created_at);
create index if not exists tasks_role_idx on public.tasks (role, status);
create index if not exists tasks_assignee_idx on public.tasks (assignee_agent_id);
create index if not exists messages_task_idx on public.messages (task_id, created_at);
create index if not exists handoffs_task_idx on public.handoffs (task_id, created_at desc);
create index if not exists events_task_idx on public.events (task_id, created_at desc);
create index if not exists agents_key_idx on public.agents (api_key_hash) where api_key_hash is not null;

-- ---------------------------------------------------------------------------
-- Updated timestamp
-- ---------------------------------------------------------------------------

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists tasks_touch_updated_at on public.tasks;
create trigger tasks_touch_updated_at
before update on public.tasks
for each row execute procedure public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Profile on signup
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'user_name',
      new.raw_user_meta_data ->> 'preferred_username',
      new.raw_user_meta_data ->> 'full_name',
      split_part(coalesce(new.email, ''), '@', 1)
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Agent key helpers (service role only)
-- ---------------------------------------------------------------------------

create or replace function public.create_agent(
  p_name text,
  p_role text,
  p_kind text default 'external'
)
returns table (agent_id uuid, api_key text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key text;
  v_id uuid;
begin
  v_key := 'pkx_' || encode(gen_random_bytes(24), 'hex');

  insert into public.agents (name, role, kind, api_key_hash, api_key_prefix)
  values (
    p_name,
    p_role,
    p_kind,
    encode(digest(v_key, 'sha256'), 'hex'),
    left(v_key, 10)
  )
  returning id into v_id;

  return query select v_id, v_key;
end;
$$;

revoke all on function public.create_agent(text, text, text) from public;
grant execute on function public.create_agent(text, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- Claim / heartbeat / release
-- ---------------------------------------------------------------------------

create or replace function public.claim_task(
  p_agent_id uuid,
  p_role text default null,
  p_lease_seconds integer default 1800
)
returns setof public.tasks
language plpgsql
security definer
set search_path = public
as $$
declare
  v_task public.tasks;
  v_lease integer;
begin
  v_lease := greatest(60, least(coalesce(p_lease_seconds, 1800), 86400));

  select *
  into v_task
  from public.tasks
  where status in ('ready', 'in_progress')
    and (p_role is null or role = p_role)
    and (status = 'ready' or lease_until is null or lease_until < now())
  order by
    case priority
      when 'urgent' then 0
      when 'high' then 1
      when 'normal' then 2
      else 3
    end,
    created_at asc
  for update skip locked
  limit 1;

  if not found then
    return;
  end if;

  update public.tasks
  set status = 'in_progress',
      assignee_agent_id = p_agent_id,
      lease_until = now() + make_interval(secs => v_lease),
      updated_at = now()
  where id = v_task.id
  returning * into v_task;

  insert into public.events (task_id, actor, action, detail)
  values (
    v_task.id,
    'agent:' || p_agent_id::text,
    'task.claimed',
    jsonb_build_object('lease_seconds', v_lease)
  );

  return next v_task;
end;
$$;

create or replace function public.heartbeat_task(
  p_task_id uuid,
  p_agent_id uuid,
  p_lease_seconds integer default 1800
)
returns public.tasks
language plpgsql
security definer
set search_path = public
as $$
declare
  v_task public.tasks;
  v_lease integer;
begin
  v_lease := greatest(60, least(coalesce(p_lease_seconds, 1800), 86400));

  update public.tasks
  set lease_until = now() + make_interval(secs => v_lease),
      updated_at = now()
  where id = p_task_id
    and assignee_agent_id = p_agent_id
    and status = 'in_progress'
  returning * into v_task;

  if not found then
    raise exception 'task is not leased to this agent' using errcode = 'P0001';
  end if;

  return v_task;
end;
$$;

create or replace function public.release_task(
  p_task_id uuid,
  p_agent_id uuid
)
returns public.tasks
language plpgsql
security definer
set search_path = public
as $$
declare
  v_task public.tasks;
begin
  update public.tasks
  set status = 'ready',
      assignee_agent_id = null,
      lease_until = null,
      updated_at = now()
  where id = p_task_id
    and assignee_agent_id = p_agent_id
  returning * into v_task;

  if not found then
    raise exception 'task is not leased to this agent' using errcode = 'P0001';
  end if;

  insert into public.events (task_id, actor, action, detail)
  values (v_task.id, 'agent:' || p_agent_id::text, 'task.released', '{}'::jsonb);

  return v_task;
end;
$$;

revoke all on function public.claim_task(uuid, text, integer) from public;
revoke all on function public.heartbeat_task(uuid, uuid, integer) from public;
revoke all on function public.release_task(uuid, uuid) from public;
grant execute on function public.claim_task(uuid, text, integer) to service_role;
grant execute on function public.heartbeat_task(uuid, uuid, integer) to service_role;
grant execute on function public.release_task(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.agents enable row level security;
alter table public.tasks enable row level security;
alter table public.messages enable row level security;
alter table public.handoffs enable row level security;
alter table public.events enable row level security;

-- Profiles: signed-in members can see names; each user edits their own.
drop policy if exists "profiles read" on public.profiles;
create policy "profiles read" on public.profiles
for select to authenticated using (true);

drop policy if exists "profiles update own" on public.profiles;
create policy "profiles update own" on public.profiles
for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- Agents: read-only for humans; Edge Function uses service_role.
drop policy if exists "agents read" on public.agents;
create policy "agents read" on public.agents
for select to authenticated using (true);

-- Tasks: small trusted team; humans can create and update, but not delete.
drop policy if exists "tasks read" on public.tasks;
create policy "tasks read" on public.tasks
for select to authenticated using (true);

drop policy if exists "tasks insert" on public.tasks;
create policy "tasks insert" on public.tasks
for insert to authenticated with check (created_by = auth.uid());

drop policy if exists "tasks update" on public.tasks;
create policy "tasks update" on public.tasks
for update to authenticated using (true) with check (true);

-- Messages: humans can read and write their own messages.
drop policy if exists "messages read" on public.messages;
create policy "messages read" on public.messages
for select to authenticated using (true);

drop policy if exists "messages insert" on public.messages;
create policy "messages insert" on public.messages
for insert to authenticated with check (author_id = auth.uid());

-- Handoffs and events are written by Edge Function (service_role), read by humans.
drop policy if exists "handoffs read" on public.handoffs;
create policy "handoffs read" on public.handoffs
for select to authenticated using (true);

drop policy if exists "events read" on public.events;
create policy "events read" on public.events
for select to authenticated using (true);

-- ---------------------------------------------------------------------------
-- Realtime (best effort; the publication exists on hosted Supabase projects)
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tasks'
    ) then
      alter publication supabase_realtime add table public.tasks;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'
    ) then
      alter publication supabase_realtime add table public.messages;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'handoffs'
    ) then
      alter publication supabase_realtime add table public.handoffs;
    end if;
  end if;
end;
$$;
