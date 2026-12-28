'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/supabase-auth'
import { supabaseAdmin } from '@/lib/supabase'
import { getFollowupSettings, runFollowupCycle, updateFollowupSettings } from '@/lib/followup-server'
import { renderFollowupTemplate, validateFollowupSettings, type FollowupSettings } from '@/lib/followup-engine'

const message = (error: unknown) => error instanceof Error ? error.message : 'လုပ်ဆောင်မှု မအောင်မြင်ပါ'

export async function saveFollowupSettingsAction(input: Partial<FollowupSettings>) {
  try {
    await requireAdmin()
    const validation = validateFollowupSettings(input)
    if (!validation.valid) throw new Error(validation.errors.join(', '))
    const settings = await updateFollowupSettings(input)
    revalidatePath('/admin/follow-ups')
    return { ok: true as const, settings }
  } catch (error) { return { ok: false as const, error: message(error) } }
}

export async function previewDueFollowupsAction() {
  try {
    await requireAdmin()
    const result = await runFollowupCycle({ dryRun: true })
    const { settings } = await getFollowupSettings()
    const items = [...result.postService.items, ...result.dormant.items]
    const customers = new Map<string, string>()
    const bookingData = new Map<string, { serviceName: string; date: string; token: string | null }>()
    const lastServices = new Map<string, { serviceName: string; date: string }>()
    const customerIds = Array.from(new Set(items.map(item => item.customerId)))
    const today = new Date(Date.parse(result.ranAt) + 390 * 60000).toISOString().slice(0, 10)
    for (let i = 0; i < customerIds.length; i += 100) {
      const ids = customerIds.slice(i, i + 100)
      const { data: customerRows, error: customerError } = await supabaseAdmin.from('customers').select('id,name').in('id', ids)
      if (customerError) throw new Error(customerError.message)
      for (const row of customerRows ?? []) customers.set(row?.id, row?.name ?? '')
      // Fetch all relevant rows so the last service is correct beyond PostgREST's page limit.
      for (let start = 0; ; start += 1000) {
        const { data, error } = await supabaseAdmin.from('bookings').select('id,customer_id,service_date,status,feedback_link_token,services(name)').in('customer_id', ids).order('id').range(start, start + 999)
        if (error) throw new Error(error.message)
        for (const row of data ?? []) {
          const service = row?.services as unknown as { name: string | null } | null
          const info = { serviceName: service?.name ?? '', date: row?.service_date, token: row?.feedback_link_token ?? null }
          bookingData.set(row?.id, info)
          if (row?.service_date < today && ['completed', 'confirmed', 'assigned'].includes(row?.status)) {
            const previous = lastServices.get(row?.customer_id)
            if (!previous || row.service_date > previous.date) lastServices.set(row.customer_id, info)
          }
        }
        if ((data?.length ?? 0) < 1000) break
      }
    }
    const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://agent.myanants.com').replace(/\/$/, '')
    const enrich = (item: typeof items[number], type: 'post_service' | 'dormant') => {
      const name = customers.get(item.customerId) ?? ''
      const service = item.bookingId ? bookingData.get(item.bookingId) : lastServices.get(item.customerId)
      const days = service?.date ? Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${service.date}T00:00:00Z`)) / 86400000) : 0
      const token = item.bookingId ? bookingData.get(item.bookingId)?.token : null
      return { ...item, customerName: name || item.customerId, messagePreview: renderFollowupTemplate(type === 'post_service' ? settings.post_service_template : settings.dormant_template, { customer_name: name, service_name: service?.serviceName, last_service_name: service?.serviceName, days_since_last: days, review_url: token ? `${appUrl}/r/${encodeURIComponent(token)}` : '' }) }
    }
    return { ok: true as const, result: { ...result, postService: { ...result.postService, items: result.postService.items.map(item => enrich(item, 'post_service')) }, dormant: { ...result.dormant, items: result.dormant.items.map(item => enrich(item, 'dormant')) } } }
  } catch (error) { return { ok: false as const, error: message(error) } }
}

export async function runDueFollowupsAction() {
  try {
    await requireAdmin()
    const result = await runFollowupCycle({ dryRun: false })
    revalidatePath('/admin/follow-ups')
    revalidatePath('/admin/ops-tasks')
    return { ok: true as const, result }
  } catch (error) { return { ok: false as const, error: message(error) } }
}

export async function toggleCustomerOptOutAction(customerId: string, optOut: boolean) {
  try {
    await requireAdmin()
    if (typeof optOut !== 'boolean') throw new Error('Invalid opt-out value')
    const { data, error } = await supabaseAdmin.from('customers').update({ marketing_opt_out: optOut }).eq('id', customerId).select('id,marketing_opt_out').single()
    if (error) throw new Error(error.message)
    if (!data) throw new Error('Customer not found')
    revalidatePath(`/admin/customers/${customerId}`)
    revalidatePath('/admin/follow-ups')
    return { ok: true as const, marketing_opt_out: data?.marketing_opt_out as boolean }
  } catch (error) { return { ok: false as const, error: message(error) } }
}
