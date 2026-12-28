import { NextResponse, type NextRequest } from 'next/server'
import { getAuthenticatedAdmin } from '@/lib/supabase-auth'
import { runFollowupCycle } from '@/lib/followup-server'

export const dynamic = 'force-dynamic'

async function handle(request: NextRequest) {
  const secret = process.env.CRON_SECRET
  const authorized = Boolean(secret?.trim()) && request.headers.get('authorization') === `Bearer ${secret}`
  if (!authorized && !await getAuthenticatedAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  let dryRun = request.nextUrl.searchParams.get('dryRun') === '1'
  if (request.method === 'POST') {
    const body = await request.json().catch(() => null)
    dryRun ||= body?.dryRun === true
  }
  try {
    return NextResponse.json(await runFollowupCycle({ dryRun }))
  } catch (error) {
    console.error('[follow-up cron] run failed:', error)
    return NextResponse.json({ error: 'Follow-up cycle failed' }, { status: 500 })
  }
}

export const GET = handle
export const POST = handle
