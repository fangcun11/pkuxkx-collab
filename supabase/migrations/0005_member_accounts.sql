-- Closed member accounts, password credentials and login lockout.

alter table public.profiles
  add column if not exists role text not null default 'member'
  check (role in ('owner', 'member'));

alter table public.profiles
  add column if not exists username text;

alter table public.profiles
  add column if not exists status text not null default 'active'
  check (status in ('active', 'disabled'));

create unique index if not exists profiles_username_key
  on public.profiles (lower(username))
  where username is not null;

create table if not exists public.member_credentials (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  username text not null unique,
  email text not null,
  password_hash text not null,
  failed_count integer not null default 0,
  first_failed_at timestamptz,
  locked_at timestamptz,
  locked_until timestamptz,
  permanent_lock boolean not null default false,
  lock_count integer not null default 0,
  lock_window_started_at timestamptz,
  must_change_password boolean not null default false,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.login_events (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  username text,
  ip text,
  success boolean not null default false,
  reason text,
  created_at timestamptz not null default now()
);

create index if not exists login_events_username_idx
  on public.login_events (username, created_at desc);
create index if not exists login_events_ip_idx
  on public.login_events (ip, created_at desc);

drop trigger if exists member_credentials_touch_updated_at on public.member_credentials;
create trigger member_credentials_touch_updated_at
before update on public.member_credentials
for each row execute procedure public.touch_updated_at();

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'owner' and status = 'active'
  );
$$;

revoke all on function public.is_owner() from public;
grant execute on function public.is_owner() to authenticated, service_role;

alter table public.member_credentials enable row level security;
alter table public.login_events enable row level security;

drop policy if exists "member credentials read own" on public.member_credentials;
create policy "member credentials read own" on public.member_credentials
for select to authenticated using (user_id = auth.uid());

drop policy if exists "login events read owner" on public.login_events;
create policy "login events read owner" on public.login_events
for select to authenticated using (public.is_owner());

grant select on public.member_credentials to authenticated;
grant select on public.login_events to authenticated;
grant all privileges on public.member_credentials to service_role;
grant all privileges on public.login_events to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Authenticated users may edit their display name, but only the service role
-- may change role, status or username.
create or replace function public.guard_profile_privileges()
returns trigger
language plpgsql
as $$
declare
  jwt_role text;
begin
  jwt_role := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
    ''
  );

  if jwt_role <> 'service_role' and current_user not in ('postgres', 'supabase_admin') then
    if new.role is distinct from old.role
      or new.status is distinct from old.status
      or new.username is distinct from old.username then
      raise exception 'profile role, status and username can only be changed by service role';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists profiles_guard_privileges on public.profiles;
create trigger profiles_guard_privileges
before update on public.profiles
for each row execute procedure public.guard_profile_privileges();
