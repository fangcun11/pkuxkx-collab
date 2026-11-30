-- Let signed-in members create agents from the Agents page.
-- The function is security definer and returns the one-time plaintext key.
grant execute on function public.create_agent(text, text, text) to authenticated;
