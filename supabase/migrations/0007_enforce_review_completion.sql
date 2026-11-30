-- A task can only become done through review_task().
-- Direct REST updates from a logged-in member are rejected, even if they
-- try to set status = 'done' from the review column.

create or replace function public.guard_task_completion()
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
    if new.status = 'done' and old.status is distinct from 'done' then
      if old.status <> 'review'
        or new.reviewed_by is null
        or new.reviewed_at is not distinct from old.reviewed_at then
        raise exception '任务必须经审阅通过后才能完成' using errcode = 'P0001';
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists tasks_guard_completion on public.tasks;
create trigger tasks_guard_completion
before update on public.tasks
for each row execute procedure public.guard_task_completion();
