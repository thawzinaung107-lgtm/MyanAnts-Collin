import { NextRequest, NextResponse } from 'next/server'
import { searchBusStops } from '@/lib/bus-stops'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const branch = params.get('branch')
  const township = params.get('township')?.trim() ?? ''
  const query = params.get('q')?.trim() ?? ''
  if ((branch !== 'yangon' && branch !== 'mandalay') || !query || query.length > 100 || township.length > 100) {
    return NextResponse.json({ error: 'Invalid stop search' }, { status: 400 })
  }
  try {
    const stops = await searchBusStops(branch, township, query)
    return NextResponse.json({ stops }, { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return NextResponse.json({ error: 'Could not search stops' }, { status: 503 })
  }
}
