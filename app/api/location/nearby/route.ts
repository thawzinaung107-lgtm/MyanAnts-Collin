import { NextRequest, NextResponse } from 'next/server'
import { nearestBusStop } from '@/lib/bus-stops'
import { validMyanmarCoordinates } from '@/lib/location-prompt'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const lat = Number(params.get('lat')), lng = Number(params.get('lng'))
  const branch = params.get('branch')
  if (!validMyanmarCoordinates(lat, lng) || (branch !== 'yangon' && branch !== 'mandalay')) {
    return NextResponse.json({ error: 'Invalid location' }, { status: 400 })
  }
  try {
    return NextResponse.json({ stop: await nearestBusStop(branch, lat, lng) }, { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return NextResponse.json({ error: 'Could not load stops' }, { status: 503 })
  }
}
