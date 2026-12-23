import { NextRequest, NextResponse } from 'next/server'
import { getDateContext, effectiveServicePrice } from '@/lib/booking-engine'
import { supabaseAdmin } from '@/lib/supabase'

export const dynamic = 'force-dynamic'

/**
 * POST /api/admin/price-preview
 * Body: { service_id, addon_ids?, booking_date, worker_count? }
 *
 * PRICING RULES (per CLAUDE.md §2.5 — updated):
 *   Weekday (Mon–Fri, not holiday): base_price, NO extra fee
 *   Weekend (Sat/Sun, not holiday):  weekend_price + 10,000 weekend fee
 *   Public Holiday (any day):        weekend_price + 10,000 holiday fee
 *   Weekend + Holiday overlap:       weekend_price + 10,000 ONCE (is_holiday takes priority for label)
 *   Same-day / Urgent:               +10,000 on top of any of the above
 *   2nd worker:                      80% of service_fee (20% off)
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      service_id: string
      addon_ids?: string[]
      booking_date: string
      worker_count?: number
    }

    // Trim all string inputs — prevents whitespace from breaking DATE comparisons
    const booking_date = (body.booking_date ?? '').trim()
    const service_id = (body.service_id ?? '').trim()
    const addon_ids = body.addon_ids ?? []
    const worker_count = body.worker_count ?? 1

    if (!service_id || !booking_date) {
      return NextResponse.json(
        { error: 'service_id and booking_date required' },
        { status: 400 },
      )
    }

    // ── Fetch service ─────────────────────────────────────────────────────────
    const { data: service, error: svcErr } = await supabaseAdmin
      .from('services')
      .select('id, base_price, weekend_price, duration_hours, tier, name')
      .eq('id', service_id)
      .single()

    if (svcErr || !service) {
      return NextResponse.json({ error: 'Service not found' }, { status: 404 })
    }

    // ── Fetch addon prices ────────────────────────────────────────────────────
    let addon_fees = 0
    if (addon_ids.length > 0) {
      const { data: addonRows } = await supabaseAdmin
        .from('addons')
        .select('price')
        .in('id', addon_ids)
      addon_fees = (addonRows ?? []).reduce((sum, a) => sum + a.price, 0)
    }

    // ── Date context (trimmed date prevents whitespace mismatch on DATE column) ─
    const dateCtx = await getDateContext(booking_date)

    // Debug log — visible in server logs for holiday diagnosis
    console.log(
      `[price-preview] date=${booking_date}` +
      ` isHoliday=${dateCtx.isHoliday}` +
      (dateCtx.holidayName ? ` holiday="${dateCtx.holidayName}"` : '') +
      ` isWeekend=${dateCtx.isWeekend}` +
      ` isSameDay=${dateCtx.isSameDay}`,
    )

    // ── Service fee: base_price on weekdays, weekend_price on weekends/holidays ─
    const service_fee = effectiveServicePrice(
      service as Parameters<typeof effectiveServicePrice>[0],
      dateCtx,
    )

    // ── Additional workers (2nd–4th): 20% off service_fee each ──────────────
    // Formula: (worker_count - 1) × (service_fee × 80%)
    const second_worker_fee =
      worker_count >= 2 ? Math.round(service_fee * 0.8) * (worker_count - 1) : 0

    // ── Urgent fee: +10,000 for same-day bookings ─────────────────────────────
    const urgent_fee = dateCtx.isSameDay ? 10_000 : 0

    // ── Weekend / Holiday fee: +10,000 for EITHER weekend OR holiday (not doubled)
    // holiday takes priority for label when both conditions are true.
    const holiday_fee = (dateCtx.isHoliday || dateCtx.isWeekend) ? 10_000 : 0

    // ── Fee label for UI display ──────────────────────────────────────────────
    const fee_label: string = dateCtx.isHoliday
      ? 'ရုံးပိတ်ရက် အပိုကြေး'
      : dateCtx.isWeekend
        ? 'စနေ/တနင်္ဂနွေ အပိုကြေး'
        : ''

    // ── Day type ──────────────────────────────────────────────────────────────
    const day_type: 'weekday' | 'weekend' | 'holiday' = dateCtx.isHoliday
      ? 'holiday'
      : dateCtx.isWeekend
        ? 'weekend'
        : 'weekday'

    // ── Total ─────────────────────────────────────────────────────────────────
    const total = service_fee + second_worker_fee + addon_fees + holiday_fee + urgent_fee

    return NextResponse.json({
      breakdown: {
        service_fee,
        second_worker_fee,
        addon_fees,
        holiday_fee,   // 10,000 for weekends OR holidays (stored in holiday_fee DB column)
        urgent_fee,
        total,
        day_type,
        fee_label,     // Myanmar label for UI: 'ရုံးပိတ်ရက် အပိုကြေး' | 'စနေ/တနင်္ဂနွေ အပိုကြေး' | ''
      },
      is_weekend: dateCtx.isWeekend,
      is_holiday: dateCtx.isHoliday,
      is_same_day: dateCtx.isSameDay,
      holiday_name: dateCtx.holidayName,
      service_name: service.name,
      service_duration_hours: service.duration_hours,
    })
  } catch (err) {
    console.error('[price-preview] error:', err)
    return NextResponse.json({ error: 'Price calculation failed' }, { status: 500 })
  }
}
