import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function middleware(request: NextRequest) {
  const host = request.headers.get('host') || ''
  const { pathname } = request.nextUrl

  // ─────────────────────────────────────────────
  // Host-based routing: review.myanants.com
  // Rewrite review.myanants.com/[order] → /review/[order]
  // Must run BEFORE admin auth check (review is public)
  // ─────────────────────────────────────────────
  if (host.startsWith('review.')) {
    if (!pathname.startsWith('/review')) {
      const url = request.nextUrl.clone()
      url.pathname = `/review${pathname}`
      return NextResponse.rewrite(url)
    }
    // Already under /review, let it pass through
    return NextResponse.next()
  }

  // ─────────────────────────────────────────────
  // Admin auth protection (existing logic)
  // ─────────────────────────────────────────────

  // Only protect /admin routes
  if (!pathname.startsWith('/admin')) {
    return NextResponse.next()
  }

  // Public paths — skip auth check to prevent redirect loops
  const publicPaths = ['/admin/login', '/admin/auth/callback', '/r/', '/api/feedback']
  if (publicPaths.some((p) => pathname.startsWith(p))) {
    return NextResponse.next()
  }

  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // Refresh session — MUST await before checking user
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const isLoginPage = pathname === '/admin/login'

  if (!user && !isLoginPage) {
    // Not authenticated → redirect to login
    const loginUrl = request.nextUrl.clone()
    loginUrl.pathname = '/admin/login'
    return NextResponse.redirect(loginUrl)
  }

  if (user && isLoginPage) {
    // Already authenticated → redirect to dashboard
    const dashboardUrl = request.nextUrl.clone()
    dashboardUrl.pathname = '/admin'
    return NextResponse.redirect(dashboardUrl)
  }

  return supabaseResponse
}

// Matcher expanded: admin paths + all non-asset paths
// (host-based review rewrite needs to see all traffic to review.* host)
export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image|favicon.ico|.*\\.).*)',
  ],
}
