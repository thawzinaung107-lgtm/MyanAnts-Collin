'use server'

import { revalidatePath } from 'next/cache'
import { createServerClient } from '@/lib/supabase-auth'
import { supabaseAdmin } from '@/lib/supabase'
import {
  getPaymentSettings,
  type PaymentSetting,
  type PaymentSettingsInput,
  validatePaymentSettings,
} from '@/lib/payment-settings'

export type AdminPaymentSettingRow = PaymentSetting

export async function getPaymentSettingsAction(): Promise<AdminPaymentSettingRow[]> {
  return getPaymentSettings()
}

export async function savePaymentSettingsAction(
  input: PaymentSettingsInput[]
): Promise<{ success: boolean; error?: string }> {
  const validationError = validatePaymentSettings(input)
  if (validationError) return { success: false, error: validationError }

  const authClient = await createServerClient()
  const { data: { user } } = await authClient.auth.getUser()
  if (!user?.id) return { success: false, error: 'Admin session မတွေ့ပါ' }

  const { data: previousRows, error: previousError } = await supabaseAdmin
    .from('payment_settings')
    .select('method, display_name, account_number, enabled')

  if (previousError) return { success: false, error: `Settings table မဖတ်နိုင်ပါ: ${previousError.message}` }

  const rows = input.map((row) => ({
    method: row.method,
    display_name: row.displayName.trim(),
    account_number: row.method === 'MMQR' ? null : row.accountNumber.trim(),
    enabled: row.enabled,
    updated_at: new Date().toISOString(),
  }))

  const { error: updateError } = await supabaseAdmin
    .from('payment_settings')
    .upsert(rows, { onConflict: 'method' })

  if (updateError) return { success: false, error: `Settings မသိမ်းနိုင်ပါ: ${updateError.message}` }

  const changedRows = input.map((row) => {
    const previous = (previousRows ?? []).find((oldRow) => oldRow?.method === row.method)
    return {
      method: row.method,
      old: {
        displayName: previous?.display_name ?? null,
        accountNumber: previous?.account_number ?? null,
        enabled: previous?.enabled ?? null,
      },
      new: {
        displayName: row.displayName.trim(),
        accountNumber: row.method === 'MMQR' ? null : row.accountNumber.trim(),
        enabled: row.enabled,
      },
    }
  })

  const { error: auditError } = await supabaseAdmin.from('request_events').insert({
    request_id: null,
    event_type: 'ops_edit',
    actor_type: 'ops',
    actor_id: user.id,
    source: 'admin_settings',
    metadata: { entity: 'payment_settings', changes: changedRows },
  })
  if (auditError) console.error('[payment-settings] Audit log failed:', auditError.message)

  revalidatePath('/admin/settings')
  revalidatePath('/admin')
  return { success: true }
}
