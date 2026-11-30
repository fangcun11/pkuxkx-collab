#!/usr/bin/env node
/**
 * Create an agent and print its one-time API key.
 *
 * Requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment.
 * This is an admin script. Never run it in a browser or commit the key.
 *
 * Usage:
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
 *     node scripts/new-agent.mjs "豆包 App · build-release" build-release external
 */
import { createClient } from '@supabase/supabase-js'

const [name, role, kind = 'external'] = process.argv.slice(2)
const url = process.env.SUPABASE_URL
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!name || !role) {
  console.error('Usage: node scripts/new-agent.mjs "<name>" <role> [external|internal|human]')
  process.exit(1)
}
if (!url || !serviceRoleKey) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY')
  process.exit(1)
}

const supabase = createClient(url, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
})

const { data, error } = await supabase.rpc('create_agent', {
  p_name: name,
  p_role: role,
  p_kind: kind,
})

if (error) {
  console.error(error.message)
  process.exit(1)
}

const row = Array.isArray(data) ? data[0] : data
console.log(JSON.stringify(row, null, 2))
console.error('\nSave the api_key now. It is not stored in plaintext and cannot be shown again.')
