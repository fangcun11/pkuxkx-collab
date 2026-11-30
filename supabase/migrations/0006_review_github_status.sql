-- Review workflow and GitHub PR/CI status.

alter table public.tasks
  add column if not exists reviewed_by uuid references auth.users(id) on delete set null,
  add column if not exists reviewed_by_name text,
  add column if not exists reviewed_at timestamptz,
  add column if not exists review_note text,
  add column if not exists pr_state text check (pr_state in ('draft', 'open', 'merged', 'closed')),
  add column if not exists pr_number integer,
  add column if not exists pr_title text,
  add column if not exists pr_updated_at timestamptz,
  add column if not exists ci_status text check (ci_status in ('pending', 'success', 'failure', 'neutral', 'cancelled')),
  add column if not exists ci_url text,
  add column if not exists ci_updated_at timestamptz;

create index if not exists tasks_pr_url_idx
  on public.tasks (pr_url)
  where pr_url is not null;

create index if not exists tasks_branch_idx
  on public.tasks (branch)
  where branch is not null;

create table if not exists public.github_deliveries (
  delivery_id text primary key,
  event text not null,
  action text,
  task_id uuid references public.tasks(id) on delete set null,
  received_at timestamptz not null default now()
);

alter table public.github_deliveries enable row level security;
revoke all on public.github_deliveries from anon, authenticated;
grant all privileges on public.github_deliveries to service_role;

-- Humans approve or return a task that is waiting for review. The function
-- records the reviewer from auth.uid() so the client cannot impersonate one.
create or replace function public.review_task(
  p_task_id uuid,
  p_decision text,
  p_note text default null
)
returns public.tasks
language plpgsql
security definer
set search_path = public
as $$
declare
  v_task public.tasks;
  v_profile public.profiles;
  v_actor text;
  v_action text;
  v_body text;
  v_note text;
  v_status text;
begin
  if auth.uid() is null then
    raise exception '请先登录' using errcode = 'P0001';
  end if;

  select *
  into v_profile
  from public.profiles
  where id = auth.uid() and status = 'active';

  if not found then
    raise exception '当前账号不可用' using errcode = 'P0001';
  end if;

  if p_decision not in ('approve', 'return') then
    raise exception '审阅动作必须是 approve 或 return' using errcode = 'P0001';
  end if;

  select *
  into v_task
  from public.tasks
  where id = p_task_id
  for update;

  if not found then
    raise exception '任务不存在' using errcode = 'P0001';
  end if;

  if v_task.status <> 'review' then
    raise exception '只有待审阅的任务可以审阅' using errcode = 'P0001';
  end if;

  v_status := case when p_decision = 'approve' then 'done' else 'in_progress' end;
  v_note := nullif(btrim(coalesce(p_note, '')), '');
  v_actor := 'human:' || coalesce(v_profile.display_name, v_profile.username, auth.uid()::text);

  update public.tasks
  set status = v_status,
      reviewed_by = auth.uid(),
      reviewed_by_name = coalesce(v_profile.display_name, v_profile.username, '成员'),
      reviewed_at = now(),
      review_note = v_note,
      lease_until = null,
      updated_at = now()
  where id = p_task_id
  returning * into v_task;

  v_action := case when p_decision = 'approve' then 'review.approved' else 'review.returned' end;

  insert into public.events (task_id, actor, action, detail)
  values (
    p_task_id,
    v_actor,
    v_action,
    jsonb_build_object(
      'decision', p_decision,
      'note', v_note,
      'reviewer', v_task.reviewed_by_name,
      'from', 'review',
      'to', v_status
    )
  );

  v_body := case
    when p_decision = 'approve' then '审阅通过，任务完成。'
    else '审阅退回，请继续处理。'
  end;

  if v_note is not null then
    v_body := v_body || E'\n' || v_note;
  end if;

  insert into public.messages (task_id, author_id, author_name, body, kind)
  values (
    p_task_id,
    auth.uid(),
    coalesce(v_profile.display_name, v_profile.username, '成员'),
    v_body,
    'status'
  );

  return v_task;
end;
$$;

revoke all on function public.review_task(uuid, text, text) from public;
grant execute on function public.review_task(uuid, text, text) to authenticated, service_role;

-- Review and GitHub fields are written by trusted server paths only:
-- review_task() and the github-webhook Edge Function (service_role).
create or replace function public.guard_task_privileged_fields()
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
    if new.reviewed_by is distinct from old.reviewed_by
      or new.reviewed_by_name is distinct from old.reviewed_by_name
      or new.reviewed_at is distinct from old.reviewed_at
      or new.review_note is distinct from old.review_note
      or new.pr_state is distinct from old.pr_state
      or new.pr_number is distinct from old.pr_number
      or new.pr_title is distinct from old.pr_title
      or new.pr_updated_at is distinct from old.pr_updated_at
      or new.ci_status is distinct from old.ci_status
      or new.ci_url is distinct from old.ci_url
      or new.ci_updated_at is distinct from old.ci_updated_at then
      raise exception 'review and GitHub fields can only be changed by the server' using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists tasks_guard_privileged_fields on public.tasks;
create trigger tasks_guard_privileged_fields
before update on public.tasks
for each row execute procedure public.guard_task_privileged_fields();

-- Keep the task list live when a webhook updates PR/CI state.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tasks'
    ) then
      alter publication supabase_realtime add table public.tasks;
    end if;
  end if;
end;
$$;
