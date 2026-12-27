import { NextRequest, NextResponse } from 'next/server'
import { getDateContext, effectiveServicePrice, getPricingSettings, calculatePrice } from '@/lib/booking-engine'
import { supabaseAdmin } from '@/lib/supabase'
import { getAuthenticatedAdmin } from '@/lib/supabase-auth'

export const dynamic = 'force-dynamic'

/**
 * POST /api/admin/price-preview
 * Body: { service_id, addon_ids?, booking_date, worker_count? }
 *
 */
export async function POST(req: NextRequest) {
  if (!(await getAuthenticatedAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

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
      const { data: addonRows, error: addonError } = await supabaseAdmin
        .from('addons')
        .select('price')
        .in('id', addon_ids)
      if (addonError) throw new Error(addonError.message)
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

    const settings = await getPricingSettings()
    const breakdown = calculatePrice({ servicePrice: service_fee, dateCtx, teamSize: worker_count,
      addonsTotal: addon_fees, pricingSettings: settings, hasExplicitWeekendPrice: service?.weekend_price != null })
    const second_worker_fee = breakdown.basePrice - service_fee
    const urgent_fee = breakdown.urgentFee
    const holiday_fee = breakdown.holidayFee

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
    const total = breakdown.totalPrice

    return NextResponse.json({
      breakdown: {
        service_fee,
        second_worker_fee,
        addon_fees,
        holiday_fee,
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
