// SERVER-SIDE ONLY — do not import from 'use client' components
import { createServerClient as _createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

// ─────────────────────────────────────────────────────────────────────────────
// SERVER CLIENT — for server components, middleware, route handlers.
// Reads/writes auth cookies via next/headers.
// ─────────────────────────────────────────────────────────────────────────────
export async function createServerClient() {
  const cookieStore = await cookies()
  return _createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          )
        } catch {
          // setAll called from Server Component — middleware handles session refresh
        }
      },
    },
  })
}
