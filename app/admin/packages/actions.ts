'use server'

import { requireAdmin } from '@/lib/supabase-auth'
import { revalidatePath } from 'next/cache'
import { supabaseAdmin } from '@/lib/supabase'

export async function createPackageAction(data: {
  customerId: string
  packageName: string
  serviceId: string
  totalSessions: number
  pricePaid: number
  perVisitPrice: number
  validityMonths: number
  expiryDate: string
  workerIds: string[]
}) {
  await requireAdmin()
  const { data: newPkg, error } = await supabaseAdmin
    .from('customer_packages')
    .insert({
      customer_id: data.customerId,
      package_name: data.packageName,
      service_id: data.serviceId,
      total_sessions: data.totalSessions,
      used_sessions: 0,
      total_amount: data.pricePaid,
      validity_months: data.validityMonths,
      purchase_date: new Date().toISOString().split('T')[0],
      expiry_date: data.expiryDate,
      status: 'active',
      price_paid: data.pricePaid,
      per_visit_price: data.perVisitPrice,
    })
    .select()
    .single()

  if (error) throw new Error(`Failed to create package: ${error.message}`)

  if (data.workerIds.length > 0) {
    const { error: wErr } = await supabaseAdmin
      .from('package_workers')
      .insert(
        data.workerIds.map((wId, i) => ({
          package_id: newPkg.id,
          worker_id: wId,
          rotation_order: i + 1,
        }))
      )
    if (wErr) console.error('Workers insert failed:', wErr.message)
  }

  revalidatePath('/admin/packages')
  return newPkg
}

export async function renewSameTypePackageAction(data: {
  packageId: string
  newRemainingSessions: number
  newExpiryDate: string
}) {
  await requireAdmin()
  const { error } = await supabaseAdmin
    .from('customer_packages')
    .update({
      remaining_sessions: data.newRemainingSessions,
      expiry_date: data.newExpiryDate,
      status: 'active',
    })
    .eq('id', data.packageId)

  if (error) throw new Error(`Failed to renew package: ${error.message}`)
  revalidatePath('/admin/packages')
}

export async function expirePackageAction(packageId: string) {
  await requireAdmin()
  const { error } = await supabaseAdmin
    .from('customer_packages')
    .update({ status: 'expired' })
    .eq('id', packageId)

  if (error) throw new Error(`Failed to expire package: ${error.message}`)
  revalidatePath('/admin/packages')
}
