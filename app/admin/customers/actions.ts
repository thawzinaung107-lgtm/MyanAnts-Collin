'use server'

import { requireAdmin } from '@/lib/supabase-auth'
import { revalidatePath } from 'next/cache'
import { supabaseAdmin } from '@/lib/supabase'

/**
 * Expire (manually cancel) a customer package.
 * DB constraint only allows: 'active' | 'expired' | 'fully_used'
 * We use 'expired' to represent a manual cancellation.
 */
export async function expirePackageAction(packageId: string, customerId: string) {
  await requireAdmin()
  const { error } = await supabaseAdmin
    .from('customer_packages')
    .update({ status: 'expired' })
    .eq('id', packageId)

  if (error) throw new Error(`Failed to expire package: ${error.message}`)

  revalidatePath(`/admin/customers/${customerId}`)
  revalidatePath('/admin/customers')
  revalidatePath('/admin/packages')
}
