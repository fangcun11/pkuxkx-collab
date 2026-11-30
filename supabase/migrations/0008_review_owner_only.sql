-- Only the owner can approve or return a task.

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

  if v_profile.role <> 'owner' then
    raise exception '只有主控可以审阅任务' using errcode = 'P0001';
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
