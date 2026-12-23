'use client'

// BROWSER-SIDE ONLY — safe to import from 'use client' components
import { createBrowserClient as _createBrowserClient } from '@supabase/ssr'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

// ─────────────────────────────────────────────────────────────────────────────
// BROWSER CLIENT — for 'use client' components (login, logout, etc.)
// ─────────────────────────────────────────────────────────────────────────────
export function createBrowserClient() {
  return _createBrowserClient(supabaseUrl, supabaseAnonKey)
}
