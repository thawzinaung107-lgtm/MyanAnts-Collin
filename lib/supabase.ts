import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

// ─────────────────────────────────────────────────────────────────────────────
// PUBLIC CLIENT — browser-side, anon key, respects RLS
// ─────────────────────────────────────────────────────────────────────────────
export const supabase = createClient(supabaseUrl, supabaseAnonKey)

// ─────────────────────────────────────────────────────────────────────────────
// READ CLIENT — server components / page.tsx SELECT queries only.
//
// Uses `cache: 'no-store'` on every fetch so Next.js 14 never returns a stale
// cached empty-array response from a cold-start DB call.
// DO NOT use this for INSERT / UPDATE / DELETE — Next.js 14 fetch
// instrumentation corrupts non-GET request bodies when cache options are set.
// ─────────────────────────────────────────────────────────────────────────────
export const supabaseRead = createClient(supabaseUrl, supabaseServiceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
  global: {
    fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }),
  },
})

// ─────────────────────────────────────────────────────────────────────────────
// ADMIN CLIENT — server actions + booking-engine + API routes.
//
// Plain client with NO custom fetch override. Used for all writes
// (INSERT / UPDATE / DELETE) and any reads inside server actions or API routes
// where Next.js fetch instrumentation does not interfere with POST/PATCH bodies.
// ─────────────────────────────────────────────────────────────────────────────
export const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})
