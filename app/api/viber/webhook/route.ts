import { NextRequest, NextResponse } from 'next/server'
import type { ViberWebhookEvent } from '@/lib/viber'
import { sendText } from '@/lib/viber'
import { supabaseAdmin } from '@/lib/supabase'
import type { InsertMessageLog } from '@/types/database'
import { createHmac, timingSafeEqual } from 'node:crypto'

export const dynamic = 'force-dynamic'

// ── POST — Viber sends all events to this single endpoint ────────────────────

export async function POST(req: NextRequest) {
  const rawBody = await req.text()
  const authToken = process.env.VIBER_AUTH_TOKEN
  const signature = req.headers.get('x-viber-content-signature')

  if (authToken) {
    const expected = createHmac('sha256', authToken).update(rawBody, 'utf8').digest()
    const provided = signature && /^[0-9a-fA-F]{64}$/.test(signature)
      ? Buffer.from(signature, 'hex')
      : null
    if (!provided || provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
      return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
    }
  }

  let event: ViberWebhookEvent
  try {
    event = JSON.parse(rawBody) as ViberWebhookEvent
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  console.log(`[Viber] Event: ${event.event}`)

  switch (event.event) {
    case 'message':
      await handleMessage(event)
      break

    case 'conversation_started':
      // Worker opened bot for first time — send welcome
      if (event.sender) {
        await sendText(
          event.sender.id,
          `မင်္ဂလာပါ ${event.sender.name}! မြန်အံ့ Worker Bot မှ ကြိုဆိုပါတယ်။`
        )
      }
      break

    case 'subscribed':
      console.log(`[Viber] Worker subscribed: ${event.sender?.id}`)
      break

    case 'unsubscribed':
      console.log(`[Viber] Worker unsubscribed: ${event.sender?.id}`)
      break

    case 'delivered':
    case 'seen':
      // No action needed for delivery receipts
      break

    default:
      console.log(`[Viber] Unhandled event type: ${event.event}`)
  }

  // Viber requires HTTP 200
  return NextResponse.json({ status: 0, status_message: 'ok' })
}

// ── Message handler ──────────────────────────────────────────────────────────

async function handleMessage(event: ViberWebhookEvent): Promise<void> {
  if (!event.sender || !event.message) return

  const viberId = event.sender.id
  const text = event.message.text ?? ''

  // Log inbound message
  await logMessage({
    channel: 'viber',
    direction: 'inbound',
    sender_id: viberId,
    recipient_id: 'bot',
    message_text: text,
    message_type: 'text',
    related_booking_id: null,
  })

  // Handle quick reply payloads (ACCEPT/REJECT/AVAIL)
  if (text.startsWith('ACCEPT:')) {
    const bookingId = text.replace('ACCEPT:', '')
    await handleWorkerAccept(viberId, bookingId)
    return
  }

  if (text.startsWith('REJECT:')) {
    const bookingId = text.replace('REJECT:', '')
    await handleWorkerReject(viberId, bookingId)
    return
  }

  if (text.startsWith('AVAIL:')) {
    const day = text.replace('AVAIL:', '')
    await handleAvailabilityReply(viberId, day)
    return
  }

  // Free-text fallback
  await sendText(viberId, 'ခဏစောင့်ပေးပါနော်၊ မကြာမီ ပြန်ဆက်သွယ်ပါမယ်။')
}

// ── Worker response handlers ─────────────────────────────────────────────────

async function handleWorkerAccept(viberId: string, bookingId: string): Promise<void> {
  // Find the assignment for this worker + booking
  const { data: worker } = await supabaseAdmin
    .from('workers')
    .select('id')
    .eq('viber_id', viberId)
    .single()

  if (!worker) {
    console.error(`[Viber] Worker not found for Viber ID: ${viberId}`)
    return
  }

  const { error } = await supabaseAdmin
    .from('booking_assignments')
    .update({ assignment_status: 'accepted', responded_at: new Date().toISOString() })
    .eq('booking_id', bookingId)
    .eq('worker_id', worker.id)
    .eq('assignment_status', 'offered')

  if (error) {
    console.error('[Viber] Failed to update assignment:', error.message)
    await sendText(viberId, 'အမှားတစ်ခု ဖြစ်သွားပါတယ်။ ထပ်မံကြိုးစားပေးပါ။')
    return
  }

  // Update booking status to assigned
  await supabaseAdmin
    .from('bookings')
    .update({ status: 'assigned' })
    .eq('id', bookingId)
    .eq('status', 'pending_assignment')

  // TODO: Send Stage 2 confirmation message via sendJobConfirmed()
  await sendText(viberId, 'ကျေးဇူးတင်ပါတယ်! အတည်ပြုချက် လက်ခံရရှိပါပြီ။')
}

async function handleWorkerReject(viberId: string, bookingId: string): Promise<void> {
  const { data: worker } = await supabaseAdmin
    .from('workers')
    .select('id')
    .eq('viber_id', viberId)
    .single()

  if (!worker) return

  await supabaseAdmin
    .from('booking_assignments')
    .update({ assignment_status: 'rejected', responded_at: new Date().toISOString() })
    .eq('booking_id', bookingId)
    .eq('worker_id', worker.id)

  // TODO: Trigger auto-assignment to next available worker
  await sendText(viberId, 'နားလည်ပါတယ်။ ကျေးဇူးတင်ပါတယ်!')
}

async function handleAvailabilityReply(viberId: string, day: string): Promise<void> {
  // TODO: Accumulate day selections and save WorkerSchedule when worker is done
  console.log(`[Viber] Worker ${viberId} available on: ${day}`)
  await sendText(viberId, `${day} ကို မှတ်သားလိုက်ပါပြီ။ အခြားရက်များ ဆက်ရွေးနိုင်ပါသည်။`)
}

// ── Logging ──────────────────────────────────────────────────────────────────

async function logMessage(entry: InsertMessageLog): Promise<void> {
  const { error } = await supabaseAdmin.from('message_log').insert(entry)
  if (error) console.error('[Viber] Failed to log message:', error.message)
}
