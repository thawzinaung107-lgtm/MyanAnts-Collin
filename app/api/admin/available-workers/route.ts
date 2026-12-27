import { NextRequest, NextResponse } from 'next/server'
import { getAvailableWorkers } from '@/lib/booking-engine'
import type { WorkerTier, Branch } from '@/types/database'
import { getAuthenticatedAdmin } from '@/lib/supabase-auth'

export const dynamic = 'force-dynamic'

/**
 * GET /api/admin/available-workers
 * Query params: date, shift, tier, branch
 * Returns: AvailableWorker[] — workers eligible to be assigned to this booking
 */
export async function GET(req: NextRequest) {
  if (!(await getAuthenticatedAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { searchParams } = req.nextUrl
  const date = searchParams.get('date')
  const shift = searchParams.get('shift') as 'morning' | 'noon' | null
  const tier = searchParams.get('tier') as WorkerTier | null
  const branch = searchParams.get('branch') as Branch | null
  const gender = searchParams.get('gender') as 'female' | 'male' | null
  const includeConflicts = searchParams.get('include_conflicts') === '1'

  if (!date || !shift || !tier || !branch) {
    return NextResponse.json(
      { error: 'Missing required params: date, shift, tier, branch' },
      { status: 400 }
    )
  }

  try {
    const workers = await getAvailableWorkers(date, shift, tier, branch, gender ?? undefined, includeConflicts)
    return NextResponse.json({ workers })
  } catch (err) {
    console.error('[available-workers]', err)
    return NextResponse.json({ error: 'Failed to fetch workers' }, { status: 500 })
  }
}
