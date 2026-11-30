# AGENTS.md

This repository is the collaboration board for the PKUXKX solo project. It is not the game repository.

## Commands

```bash
npm ci
npm run typecheck
npm run build
npm run dev
```

Before opening a PR, run `npm run typecheck` and `npm run build`.

## Boundaries

- Game code lives in `fangcun11/pkuxkx-solo`. Do not copy game source here.
- GitHub is the source of truth for code, branches, PRs and CI. Supabase stores coordination state only.
- Never commit `.env`, service-role keys, database passwords or agent API keys.
- The frontend may only use the Supabase anon key and RLS-protected queries.
- `supabase/functions/agent-api` is the only place that uses `service_role`.

## Database changes

- Add a new migration under `supabase/migrations/`; do not edit an applied migration.
- Every new table exposed through PostgREST needs RLS enabled and explicit policies.
- Agent-only RPCs should be `security definer`, revoke execute from `public`, and grant only to `service_role`.

## Collaboration protocol

- Work on a `feat/*` branch; do not push `main`.
- Open a PR with scope, verification commands and risk notes.
- Use the task API to claim a task, send status messages and write a handoff. Do not impersonate a human reviewer.
- A handoff must include branch, HEAD SHA, PR link and check results.
- The main controller reviews and merges; an agent does not merge its own PR.

## UI

- Keep the Material 3-ish, low-noise layout. No marketing copy.
- Preserve existing page ownership and routes unless the task explicitly changes them.
- The app must still build and work in demo mode without Supabase credentials.
