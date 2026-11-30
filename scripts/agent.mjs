#!/usr/bin/env node
/**
 * Minimal CLI for an external agent.
 *
 * Environment:
 *   PKUXKX_AGENT_API  https://<project-ref>.supabase.co/functions/v1/agent-api
 *   PKUXKX_AGENT_KEY  pkx_...
 *
 * Usage:
 *   node scripts/agent.mjs me
 *   node scripts/agent.mjs claim '{"role":"build-release","lease_seconds":1800}'
 *   node scripts/agent.mjs task.message '{"task_id":"...","body":"开始处理","kind":"status"}'
 *   node scripts/agent.mjs task.handoff '{"task_id":"...","summary":"...","branch":"feat/x","head_sha":"...","pr_url":"...","checks":{"tsc":"pass"}}'
 */
const endpoint = process.env.PKUXKX_AGENT_API
const apiKey = process.env.PKUXKX_AGENT_KEY
const action = process.argv[2]
const payload = process.argv[3]

if (!endpoint || !apiKey) {
  console.error('Missing PKUXKX_AGENT_API or PKUXKX_AGENT_KEY')
  process.exit(1)
}
if (!action) {
  console.error('Usage: node scripts/agent.mjs <action> [json-payload]')
  process.exit(1)
}

let extra = {}
if (payload) {
  try {
    extra = JSON.parse(payload)
  } catch {
    console.error('Payload must be valid JSON')
    process.exit(1)
  }
}

const response = await fetch(endpoint, {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    'x-agent-key': apiKey,
  },
  body: JSON.stringify({ action, ...extra }),
})

const text = await response.text()
console.log(text)
if (!response.ok) process.exit(1)
