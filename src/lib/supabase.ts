import { createClient } from '@supabase/supabase-js'

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim()
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim()

export const supabaseUrl = url ?? ''
export const supabaseAnonKey = anonKey ?? ''

export const isSupabaseConfigured = Boolean(url && anonKey)

export const supabase = isSupabaseConfigured
  ? createClient(url as string, anonKey as string, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null

export const appBaseUrl = (() => {
  if (typeof window === 'undefined') return ''
  return `${window.location.origin}${window.location.pathname}`
})()

export const agentApiUrl = isSupabaseConfigured
  ? `${url}/functions/v1/agent-api`
  : 'https://<project-ref>.supabase.co/functions/v1/agent-api'
