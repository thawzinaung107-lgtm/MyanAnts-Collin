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

/** Return the currently authenticated Supabase user, if any. */
export async function getAuthenticatedAdmin() {
  const supabase = await createServerClient()
  const { data, error } = await supabase.auth.getUser()
  if (error) return null
  return data?.user ?? null
}

/** Require an authenticated admin request. */
export async function requireAdmin() {
  const user = await getAuthenticatedAdmin()
  if (!user) throw new Error('Unauthorized')
  return user
}
