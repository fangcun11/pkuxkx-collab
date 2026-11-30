-- Fix create_agent on hosted Supabase: pgcrypto lives in the extensions schema.
create extension if not exists pgcrypto with schema extensions;

create or replace function public.create_agent(
  p_name text,
  p_role text,
  p_kind text default 'external'
)
returns table (agent_id uuid, api_key text)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_key text;
  v_id uuid;
begin
  v_key := 'pkx_' || encode(extensions.gen_random_bytes(24), 'hex');

  insert into public.agents (name, role, kind, api_key_hash, api_key_prefix)
  values (
    p_name,
    p_role,
    p_kind,
    encode(extensions.digest(v_key, 'sha256'), 'hex'),
    left(v_key, 10)
  )
  returning id into v_id;

  return query select v_id, v_key;
end;
$$;

revoke all on function public.create_agent(text, text, text) from public;
grant execute on function public.create_agent(text, text, text) to service_role;
