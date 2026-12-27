'use server'

import { requireAdmin } from '@/lib/supabase-auth'
import { revalidatePath } from 'next/cache'
import { assignWorkerDetailAction } from '../actions'

/**
 * batchAssignAction — Assign multiple workers to multiple bookings in sequence.
 *
 * Runs each assignment individually so partial success is possible.
 * Returns results array with success/failure per booking.
 * Revalidates all relevant paths once at the end (not per-assignment).
 */
export async function batchAssignAction(
  assignments: { bookingId: string; workerId: string }[],
): Promise<{
  bookingId: string; success: boolean; error?: string }[]> {
  await requireAdmin()
  const results: { bookingId: string; success: boolean; error?: string }[] = []

  for (const { bookingId, workerId } of assignments) {
    try {
      await assignWorkerDetailAction(bookingId, workerId)
      results.push({ bookingId, success: true })
    } catch (e) {
      results.push({
        bookingId,
        success: false,
        error: e instanceof Error ? e.message : 'Unknown error',
      })
    }
  }

  revalidatePath('/admin/assignments')
  revalidatePath('/admin')
  return results
}
