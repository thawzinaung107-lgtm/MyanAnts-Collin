import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { sanitizePhone } from '@/lib/phone-utils'
import { getAuthenticatedAdmin } from '@/lib/supabase-auth'

/** All plausible `customers.phone` values for one typed number (0-prefixed vs stripped, etc.). */
function customerPhoneLookupVariants(input: string): string[] {
  const trimmed = input.trim()
  const digits = sanitizePhone(trimmed)
  const out = new Set<string>()
  if (trimmed.length > 0) out.add(trimmed.replace(/\s+/g, ''))
  if (digits.length > 0) {
    out.add(digits)
    if (digits.startsWith('09')) {
      out.add(digits.slice(1))
    }
    if (digits.startsWith('9') && !digits.startsWith('09')) {
      out.add(`0${digits}`)
    }
    if (digits.startsWith('959') && digits.length >= 11) {
      out.add(`0${digits.slice(3)}`)
    }
  }
  return Array.from(out).filter(Boolean)
}

// Always fetch fresh lookup data (customer + saved addresses).
// Without this, GET route caching can serve stale `addresses: []`.
export const dynamic = 'force-dynamic'
export const revalidate = 0

/**
 * GET /api/admin/customer-lookup?phone=
 * Returns customer row, active packages, and booking_count — or null if not found.
 * Used by NewBookingForm to pre-fill customer info on phone entry.
 */
export async function GET(req: NextRequest) {
  if (!(await getAuthenticatedAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const raw = req.nextUrl.searchParams.get('phone')?.trim() ?? ''
  const variants = customerPhoneLookupVariants(raw)

  if (variants.length === 0) {
    return NextResponse.json({ error: 'phone required' }, { status: 400 })
  }

  const { data: rows, error: customerError } = await supabaseAdmin
    .from('customers')
    .select('id, name, phone, township, address, notes, branch, created_at')
    .in('phone', variants)
    .order('created_at', { ascending: false })
    .limit(1)

  const customer = rows?.[0] ?? null

  if (customerError) {
    return NextResponse.json(
      { error: `customer lookup failed: ${customerError.message}` },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  if (!customer) {
    return NextResponse.json(
      { customer: null, packages: [], addresses: [], booking_count: 0 },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  }

  // ── Active packages ────────────────────────────────────────────────────────
  const { data: packages, error: packagesError } = await supabaseAdmin
    .from('customer_packages')
    .select('id, package_name, service_id, remaining_sessions, total_sessions, expiry_date, status')
    .eq('customer_id', customer.id)
    .eq('status', 'active')
    .gt('remaining_sessions', 0)
    .gte('expiry_date', new Date().toISOString().split('T')[0])
    .order('expiry_date', { ascending: true })

  if (packagesError) {
    return NextResponse.json(
      { error: `package lookup failed: ${packagesError.message}` },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  // ── Saved addresses ────────────────────────────────────────────────────────
  const {
    data: addresses,
    error: addressesError,
  } = await supabaseAdmin
    .from('customer_addresses')
    .select('*')
    .eq('customer_id', customer.id)
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: false })

  if (addressesError) {
    return NextResponse.json(
      { error: `address lookup failed: ${addressesError.message}` },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  // ── Booking count (non-cancelled) ─────────────────────────────────────────
  const { count, error: bookingCountError } = await supabaseAdmin
    .from('bookings')
    .select('id', { count: 'exact', head: true })
    .eq('customer_id', customer.id)
    .neq('status', 'cancelled')

  if (bookingCountError) {
    return NextResponse.json(
      { error: `booking count failed: ${bookingCountError.message}` },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  return NextResponse.json({
    customer,
    packages: packages ?? [],
    addresses: addresses ?? [],
    booking_count: count ?? 0,
  }, {
    headers: { 'Cache-Control': 'no-store' },
  })
}
