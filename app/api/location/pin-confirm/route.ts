import { NextRequest, NextResponse } from 'next/server'
import { nearestBusStop } from '@/lib/bus-stops'
import { ADDRESS_PROMPT, LOCATION_ACK, setLocation, validMyanmarCoordinates } from '@/lib/location-prompt'
import { consumeLocationSession, findLocationSession, uuidPattern } from '@/lib/location-session'
import { sendText, sendTextWithQuickReplies } from '@/lib/messenger'
import { continueTelegramLocation, createSupabaseDependencies, sendLocationReply } from '@/lib/telegram-webhook'

export const dynamic = 'force-dynamic'

const expired = () => NextResponse.json({ error: 'Location session expired' }, { status: 409 })

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null)
  const { sessionId, lat, lng, busStopId } = body ?? {}
  if (typeof sessionId !== 'string' || !uuidPattern.test(sessionId) || !validMyanmarCoordinates(lat, lng) ||
      (busStopId != null && (typeof busStopId !== 'string' || !uuidPattern.test(busStopId)))) {
    return NextResponse.json({ error: 'Invalid pin' }, { status: 400 })
  }

  let saved = false
  try {
    const session = await findLocationSession(sessionId)
    if (!session) return expired()
    const fields = { ...session.fields }
    const nearest = busStopId ? await nearestBusStop(session.branch, lat, lng).catch(() => null) : null
    setLocation(fields, { source: 'pin_drop', lat, lng, stop: nearest && nearest.id === busStopId ? nearest : undefined })

    if (session.channel === 'telegram') {
      // Persist the next question/confirmation card AND consume the link in one conditional write.
      const deps = createSupabaseDependencies()
      deps.updateServiceRequest = async (_, updates) => {
        saved = await consumeLocationSession(session, sessionId, updates.collected_fields_json as Record<string, unknown>)
        return {}
      }
      const next = await continueTelegramLocation({ id: session.id, ai_reply_count: session.count,
        collected_fields_json: session.fields }, session.recipient, fields, deps)
      if (!saved) return expired()
      await sendLocationReply(deps, session.recipient, next.text, next.markup, true)
    } else {
      if (!fields.address) fields.awaiting_street_address = true
      saved = await consumeLocationSession(session, sessionId, fields)
      if (!saved) return expired()
      if (fields.address) {
        await sendTextWithQuickReplies(session.recipient,
          `${LOCATION_ACK}\n${fields.address}၊ ${fields.township} လိပ်စာ မှန်ပါသလားရှင်။`, [
            { content_type: 'text', title: 'ဟုတ်ပါတယ်', payload: 'ADDR_OK' },
            { content_type: 'text', title: 'ပြင်ရိုက်မယ်', payload: 'ADDR_REDO' },
          ])
      } else await sendText(session.recipient, `${LOCATION_ACK}\n${ADDRESS_PROMPT}`)
    }
    return NextResponse.json({ ok: true, notified: true })
  } catch {
    // A failed transport must not make the customer submit an already consumed link again.
    if (saved) {
      console.error('[pin-confirm] Could not deliver confirmation')
      return NextResponse.json({ ok: true, notified: false })
    }
    return NextResponse.json({ error: 'Could not save pin' }, { status: 503 })
  }
}
