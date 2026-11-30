-- PKUXKX collab: table and sequence privileges.
-- Supabase projects created with "Grant API access to new tables" disabled
-- need these grants explicitly; RLS policies alone do not grant access.

grant usage on schema public to anon, authenticated, service_role;

grant select, update on public.profiles to authenticated;
grant select on public.agents to authenticated;
grant select, insert, update on public.tasks to authenticated;
grant select, insert on public.messages to authenticated;
grant select on public.handoffs to authenticated;
grant select on public.events to authenticated;

grant all privileges on public.profiles to service_role;
grant all privileges on public.agents to service_role;
grant all privileges on public.tasks to service_role;
grant all privileges on public.messages to service_role;
grant all privileges on public.handoffs to service_role;
grant all privileges on public.events to service_role;

grant usage, select on all sequences in schema public to service_role;

alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public
  grant usage, select on sequences to service_role;
