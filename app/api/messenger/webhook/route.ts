import { NextRequest, NextResponse } from 'next/server'
import type { MessengerWebhookBody, MessengerEvent, QuickReply } from '@/lib/messenger'
import { PAYMENT_INFO_LINES } from '@/lib/payment-info'
import { getPaymentInfoLines } from '@/lib/payment-settings'
import { QUICK_RATE_PREFIX, parseQuickRatePayload, recordQuickFeedback, buildQuickRateReplyText } from '@/lib/feedback-quick-rate'
import { verifyMessengerSignature } from '@/lib/messenger-signature'
import {
  sendText,
  sendTextWithQuickReplies,
  sendUrlButton,
  sendTypingIndicator,
  TEMPLATES,
} from '@/lib/messenger'
import {
  extractBookingIntentFromHistory,
  chat,
  buildMessengerSystemPrompt,
  type ChatMessage,
  type BookingIntent,
} from '@/lib/claude'

export const dynamic = 'force-dynamic'
import { supabaseAdmin } from '@/lib/supabase'
import type { InsertMessageLog } from '@/types/database'
import {
  getOrCreateCustomer,
  getDateContext,
  effectiveServicePrice,
  violates48HrRule,
  countAvailableWorkers,
  findMatchingService,
  findActivePackage,
  calculatePrice,
  createBooking,
  fetchPricingData,
  getPricingSettings,
  SHIFT_TIMES,
  type PendingPayload,
} from '@/lib/booking-engine'
import { getBusStopById } from '@/lib/bus-stops'
import {
  ADDRESS_PROMPT, bookingArea, bookingLocation, clearLocation, MANUAL_PROMPT, MAP_PIN_LABEL,
  mapPinUrl, messengerLocationReplies, prepareLocationPrompt, privateAddress, setLocation, STALE_CHOICE,
} from '@/lib/location-prompt'
import { deterministicAnswerFor, looksLikeQuestion, matchTypedDate } from '@/lib/telegram-fallback'
import {
  draftHistory, EDIT_LOCATION, expiredDraft, historyStart, isBookingFAQ, isChatter, isPriceInquiry,
  recoveryActions, recoveryText, RESTART, RESUME, wantsLocationEdit,
} from '@/lib/booking-recovery'
import { getNextSaturdayIso, getYangonDateOffsetIso, getYangonTodayIso } from '@/lib/date-helpers'

async function liveSystemPrompt(): Promise<string> {
  const [pricing, settings] = await Promise.all([fetchPricingData(), getPricingSettings()])
  return buildMessengerSystemPrompt({ ...pricing, settings })
}

const VERIFY_TOKEN = process.env.MESSENGER_VERIFY_TOKEN!
const HISTORY_WINDOW = 10
type MessengerShift = 'morning' | 'noon' | 'full_day'

function parseStoredShift(value: unknown): MessengerShift | undefined {
  return value === 'morning' || value === 'noon' || value === 'full_day'
    ? value
    : undefined
}

async function logWebhookError(errorMessage: string, eventData: Record<string, unknown>) {
  console.error(`[Messenger] ${errorMessage}`, eventData)
  try {
    const { error } = await supabaseAdmin.from('webhook_error_log').insert({
      error_message: errorMessage,
      error_stack: null,
      event_data: eventData,
    })
    if (error) console.error('[Messenger] Failed to log webhook error:', error.message)
  } catch (error) {
    console.error('[Messenger] Failed to log webhook error:', error)
  }
}

async function findCustomerIdByPsid(psid: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin
    .from('customers')
    .select('id')
    .eq('messenger_psid', psid)
    .maybeSingle()

  if (error) {
    await logWebhookError('Failed to resolve customer by Messenger PSID', { psid, error: error.message })
    return null
  }
  return data?.id ?? null
}

interface MessengerOpsContext {
  customerId: string | null
  customerPhone: string | null
  bookingId: string | null
}

async function getMessengerOpsContext(psid: string): Promise<MessengerOpsContext> {
  try {
    const { data: customer, error: customerError } = await supabaseAdmin
      .from('customers')
      .select('id, phone')
      .eq('messenger_psid', psid)
      .maybeSingle()

    if (customerError) {
      console.error('[Messenger] Failed to load ops task customer context:', customerError.message)
      return { customerId: null, customerPhone: null, bookingId: null }
    }

    if (!customer?.id) {
      return { customerId: null, customerPhone: null, bookingId: null }
    }

    const { data: booking, error: bookingError } = await supabaseAdmin
      .from('bookings')
      .select('id')
      .eq('customer_id', customer?.id)
      .not('status', 'in', '(completed,cancelled)')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (bookingError) {
      console.error('[Messenger] Failed to load active booking for ops task:', bookingError.message)
    }

    const phone = typeof customer?.phone === 'string' && !customer.phone.startsWith('FB-')
      ? customer.phone
      : null

    return {
      customerId: customer?.id ?? null,
      customerPhone: phone,
      bookingId: booking?.id ?? null,
    }
  } catch (error) {
    console.error('[Messenger] Failed to load ops task context:', error)
    return { customerId: null, customerPhone: null, bookingId: null }
  }
}

async function createMessengerOpsTask(task: {
  type: string
  bookingId: string | null
  customerId: string | null
  content: string
  customerPhone: string | null
  reason: string
}): Promise<void> {
  try {
    const { error } = await supabaseAdmin.from('ops_tasks').insert({
      type: task.type,
      booking_id: task.bookingId,
      customer_id: task.customerId,
      content: task.content,
      customer_phone: task.customerPhone,
      reason: task.reason,
      status: 'pending',
    })

    if (error) console.error('[Messenger] Failed to create ops task:', error.message)
  } catch (error) {
    console.error('[Messenger] Failed to create ops task:', error)
  }
}

async function persistConfirmedAddress(
  customer: { id: string; address?: string | null; township?: string | null },
  address: string,
  township: string,
  busStop: string,
) {
  if (!address && !township) return

  if (address) {
    const { data: existingAddress, error: lookupError } = await supabaseAdmin
      .from('customer_addresses')
      .select('id')
      .eq('customer_id', customer.id)
      .eq('address', address)
      .limit(1)
      .maybeSingle()

    if (lookupError) {
      await logWebhookError('Failed to look up confirmed customer address', {
        customerId: customer.id,
        error: lookupError.message,
      })
    } else if (existingAddress?.id) {
      const { error } = await supabaseAdmin
        .from('customer_addresses')
        .update({ township: township || null, bus_stop: busStop || null, is_default: true })
        .eq('id', existingAddress.id)
      if (error) {
        await logWebhookError('Failed to update confirmed customer address', {
          customerId: customer.id,
          error: error.message,
        })
      }
    } else {
      const { error: clearDefaultError } = await supabaseAdmin
        .from('customer_addresses')
        .update({ is_default: false })
        .eq('customer_id', customer.id)
        .eq('is_default', true)
      if (clearDefaultError) {
        await logWebhookError('Failed to clear previous default customer address', {
          customerId: customer.id,
          error: clearDefaultError.message,
        })
      }

      const { error: insertError } = await supabaseAdmin.from('customer_addresses').insert({
        customer_id: customer.id,
        label: 'Home',
        address,
        township: township || null,
        bus_stop: busStop || null,
        is_default: true,
      })
      if (insertError) {
        await logWebhookError('Failed to save confirmed customer address', {
          customerId: customer.id,
          error: insertError.message,
        })
      }
    }
  }

  const customerUpdates: Record<string, string> = {}
  if (township && !customer?.township) customerUpdates.township = township
  if (address && !customer?.address) customerUpdates.address = address
  if (Object.keys(customerUpdates).length) {
    const { error } = await supabaseAdmin
      .from('customers')
      .update({ ...customerUpdates, updated_at: new Date().toISOString() })
      .eq('id', customer.id)
    if (error) {
      await logWebhookError('Failed to update confirmed customer location', {
        customerId: customer.id,
        error: error.message,
      })
    }
  }
}

// ── GET — webhook verification ───────────────────────────────────────────────

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl
  const mode = searchParams.get('hub.mode')
  const token = searchParams.get('hub.verify_token')
  const challenge = searchParams.get('hub.challenge')

  if (mode === 'subscribe' && token === VERIFY_TOKEN) {
    console.log('[Messenger] Webhook verified')
    return new NextResponse(challenge, { status: 200 })
  }

  return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
}

// ── POST — receive messages ──────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const rawBody = await req.text()
  const signature = req.headers.get('x-hub-signature-256')

  const appSecret = process.env.MESSENGER_APP_SECRET
  if (appSecret && !verifyMessengerSignature(rawBody, signature, appSecret)) {
    try {
      await supabaseAdmin.from('webhook_error_log').insert({
        error_message: 'Invalid or missing Messenger webhook signature',
        error_stack: null,
        event_data: {
          signature_present: Boolean(signature),
          body_length: rawBody.length,
        },
      })
    } catch (err) {
      console.error('[Messenger] Failed to log invalid webhook signature:', err)
    }

    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
  }

  const body: MessengerWebhookBody = JSON.parse(rawBody)

  if (body.object !== 'page') {
    return NextResponse.json({ error: 'Not a page event' }, { status: 404 })
  }

  const events = body.entry.flatMap((e) => e.messaging)

  try {
    await Promise.all(events.map(handleEvent))
  } catch (err) {
    console.error('[Messenger] Unhandled event error:', err)
  }

  return NextResponse.json({ status: 'ok' })
}

// ── Reply result type ─────────────────────────────────────────────────────────

interface ReplyResult {
  text: string
  quickReplies?: QuickReply[]
  relatedBookingId?: string
  urlButton?: { title: string; url: string }
}

async function getOrCreateServiceRequest(psid: string, recipientId: string) {
  const { data: existing, error: lookupError } = await supabaseAdmin
    .from('service_requests')
    .select('*')
    .eq('source_channel', 'messenger')
    .eq('reply_channel_user_id', psid)
    .not('conversation_state', 'in', '(completed,cancelled,handed_off,closed)')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (lookupError) throw new Error('Failed to load Messenger request')
  if (existing) {
    // Attaching a customer writes updated_at. Check expiry against the untouched row.
    if (existing?.customer_id || existing?.is_bot_paused || expiredDraft(existing?.updated_at)) return existing
    const customerId = await findCustomerIdByPsid(psid)
    if (!customerId) return existing

    const { data: attached, error: attachError } = await supabaseAdmin
      .from('service_requests')
      .update({ customer_id: customerId, updated_at: new Date().toISOString() })
      .eq('id', existing.id)
      .select('*')
      .single()
    if (attachError) {
      await logWebhookError('Failed to attach customer to service request', {
        psid,
        serviceRequestId: existing.id,
        error: attachError.message,
      })
      return existing
    }
    return attached
  }

  const customerId = await findCustomerIdByPsid(psid)

  const { data: created, error } = await supabaseAdmin
    .from('service_requests')
    .insert({
      source: 'messenger',
      source_channel: 'messenger',
      reply_channel: 'messenger',
      reply_channel_user_id: psid,
      customer_id: customerId,
      status: 'new',
      conversation_state: 'new',
      collected_fields_json: {},
      ai_reply_count: 0,
      is_bot_paused: false,
      reply_window_expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    })
    .select('*')
    .single()

  if (error) {
    console.error('[Messenger] Failed to create service_request:', error.message)
    return null
  }

  return created
}

async function buildServiceQuickReplies(teamSize = 1): Promise<QuickReply[]> {
  const { data, error } = await supabaseAdmin
    .from('services')
    .select('duration_hours, tier, base_price')
    .eq('is_active', true)

  if (error) {
    console.error('[Messenger] Failed to load service prices for quick replies:', error.message)
  }

  const findPrice = (durationHours: number, tier: 'standard' | 'vip', fallback: number) =>
    Number(
      data?.find(
        (service) => service?.duration_hours === durationHours && service?.tier === tier
      )?.base_price ?? fallback
    )

  // Approved active-price fallbacks keep the menu usable if the pricing lookup fails.
  const prices = {
    standard3hr: findPrice(3, 'standard', 50000),
    vip3hr: findPrice(3, 'vip', 75000),
    standard8hr: findPrice(8, 'standard', 110000),
    vip8hr: findPrice(8, 'vip', 160000),
  }
  const mkTitle = (label: string, basePrice: number) =>
    `${label} ${(basePrice * teamSize).toLocaleString('en-US')}`.length <= 20
      ? `${label} ${(basePrice * teamSize).toLocaleString('en-US')}`
      : label.slice(0, 20)

  return [
    { content_type: 'text', title: mkTitle('3hr Std', prices.standard3hr), payload: 'SELECT_SERVICE|3hr standard' },
    { content_type: 'text', title: mkTitle('3hr VIP', prices.vip3hr), payload: 'SELECT_SERVICE|3hr vip' },
    { content_type: 'text', title: mkTitle('8hr Std', prices.standard8hr), payload: 'SELECT_SERVICE|8hr standard' },
    { content_type: 'text', title: mkTitle('8hr VIP', prices.vip8hr), payload: 'SELECT_SERVICE|8hr vip' },
  ]
}

type MessengerAddonType = 'tools' | 'chemicals' | 'pro_kit'

/** Resolve add-on row by catalog type (name ILIKE). No hardcoded UUIDs. */
async function resolveAddonByType(
  type: MessengerAddonType
): Promise<{ id: string; price: number } | null> {
  const pattern =
    type === 'pro_kit'
      ? '%Full Pro-Kit%'
      : type === 'chemicals'
        ? '%Chemicals Kit%'
        : '%Tools Kit%'
  const { data, error } = await supabaseAdmin
    .from('addons')
    .select('id, price')
    .ilike('name', pattern)
    .limit(1)
    .maybeSingle()
  if (error) {
    console.warn('[Messenger] resolveAddonByType', type, error.message)
    return null
  }
  if (!data?.id) {
    console.warn('[Messenger] resolveAddonByType: no addon row for type', type)
    return null
  }
  return { id: data.id, price: Number(data.price ?? 0) }
}

function parseAddonPayload(payload: string): { addon_type: MessengerAddonType; addon_qty: number } | null {
  const qtyMap: Record<string, { type: MessengerAddonType; qty: number }> = {
    ADDON_TOOLS: { type: 'tools', qty: 1 },
    ADDON_TOOLS_1: { type: 'tools', qty: 1 },
    ADDON_TOOLS_2: { type: 'tools', qty: 2 },
    ADDON_CHEM: { type: 'chemicals', qty: 1 },
    ADDON_CHEM_1: { type: 'chemicals', qty: 1 },
    ADDON_CHEM_2: { type: 'chemicals', qty: 2 },
    ADDON_PRO: { type: 'pro_kit', qty: 1 },
    ADDON_PRO_1: { type: 'pro_kit', qty: 1 },
    ADDON_PRO_2: { type: 'pro_kit', qty: 2 },
  }
  const row = qtyMap[payload]
  if (!row) return null
  return { addon_type: row.type, addon_qty: row.qty }
}

async function buildConfirmCardText(input: {
  name: string
  service: string
  teamSize: number
  date: string
  shift: string
  township: string
  busStop: string
  address: string
  servicePrice: number
  urgentFee: number
  holidayFee: number
  addonsTotal: number
  total: number
  packageLabel?: string
  showPaymentInfo: boolean
}): Promise<string> {
  const lines = [
    'Booking အတည်ပြုရန်',
    '',
    `👤 ${input.name}`,
    `📋 ${input.service} x ${input.teamSize} ယောက်`,
    `📅 ${input.date} | ${input.shift}`,
    `🏠 လိပ်စာ: ${input.address}၊ ${input.township}`,
    input.busStop ? `🚏 ကားမှတ်တိုင်: ${input.busStop}` : '📍 မြေပုံ Pin မှတ်သားပြီး',
    '───────────',
    'ပစ္စည်း ငှါးမယ်လား?',
    '───────────',
    `💰 Service: ${input.servicePrice.toLocaleString('en-US')} ks`,
  ]
  if (input.urgentFee) lines.push(`⚡ Urgent Fee: ${input.urgentFee.toLocaleString('en-US')} ks`)
  if (input.holidayFee) lines.push(`🎉 Holiday/Weekend Fee: ${input.holidayFee.toLocaleString('en-US')} ks`)
  if (input.addonsTotal) lines.push(`🛠 Add-ons: ${input.addonsTotal.toLocaleString('en-US')} ks`)
  if (input.packageLabel) lines.push(`📦 ${input.packageLabel}`)
  lines.push(`စုစုပေါင်း: ${input.total.toLocaleString('en-US')} ks`, '───────────')
  if (input.showPaymentInfo) {
    try {
      lines.push(...await getPaymentInfoLines())
    } catch {
      lines.push(...PAYMENT_INFO_LINES)
    }
  }
  return lines.join('\n')
}

// ── Main event dispatcher ─────────────────────────────────────────────────────

async function handleEvent(event: MessengerEvent): Promise<void> {
  try {
  const psid = event.sender.id

  if (!event.message && !event.postback) return

  const PAGE_ID = process.env.MESSENGER_PAGE_ID
  if (PAGE_ID && psid === PAGE_ID) return

  const incomingText = event.message?.text ?? event.postback?.payload ?? ''
  const quickReplyPayload = event.message?.quick_reply?.payload

  const hasAttachments = event.message?.attachments?.length && !event.message?.text && !quickReplyPayload
  if (hasAttachments) {
    await sendText(psid, 'ဆောရီပါ — ဓာတ်ပုံ/အသံ/ဗီဒီယို များကို ကျွန်မ ဖတ်မရပါဘူးရှင်။ စာနဲ့ ပြောပြပေးပါနော်။')
    await logMessage({
      channel: 'messenger',
      direction: 'inbound',
      sender_id: psid,
      recipient_id: event.recipient.id,
      message_text: '[media attachment — skipped]',
      message_type: 'attachment',
      related_booking_id: null,
    })
    const opsContext = await getMessengerOpsContext(psid)
    const attachmentType = event.message?.attachments?.[0]?.type ?? 'unknown'
    await createMessengerOpsTask({
      type: 'messenger_media',
      bookingId: opsContext.bookingId,
      customerId: opsContext.customerId,
      content: `[PSID:${psid}] Messenger ${attachmentType} attachment requires manual review.`,
      customerPhone: opsContext.customerPhone,
      reason: 'media_attachment',
    })
    return
  }

  const mid = event.message?.mid
  if (mid) {
    const { data: existing } = await supabaseAdmin
      .from('external_messages')
      .select('id')
      .eq('channel', 'messenger')
      .eq('external_message_id', mid)
      .maybeSingle()

    if (existing) {
      console.log(`[Messenger] Duplicate mid ${mid} — skipping`)
      return
    }

    await supabaseAdmin
      .from('external_messages')
      .insert({
        channel: 'messenger',
        external_message_id: mid,
        sender_handle: psid,
        text_body: incomingText || null,
        received_at: new Date(event.timestamp).toISOString(),
        direction: 'inbound',
        message_type: quickReplyPayload ? 'quick_reply' : 'text',
      })
  }

  await logMessage({
    channel: 'messenger',
    direction: 'inbound',
    sender_id: psid,
    recipient_id: event.recipient.id,
    message_text: quickReplyPayload === RESTART ? RESTART : incomingText || quickReplyPayload || null,
    message_type: quickReplyPayload ? 'quick_reply' : 'text',
    related_booking_id: null,
  })

  const serviceRequest = await getOrCreateServiceRequest(psid, event.recipient.id)

  if (serviceRequest?.is_bot_paused) {
    console.log(`[Messenger] Bot paused for ${psid} — skipping`)
    return
  }

  if (quickReplyPayload?.startsWith(QUICK_RATE_PREFIX)) {
    const parsed = parseQuickRatePayload(quickReplyPayload)
    const reply = parsed
      ? buildQuickRateReplyText(await recordQuickFeedback({ ...parsed, channel: 'messenger', senderId: psid }))
      : 'ဒီ button က မမှန်ကန်တော့ပါဘူးရှင်။'
    await sendText(psid, reply)
    await logMessage({ channel: 'messenger', direction: 'outbound', sender_id: event.recipient.id, recipient_id: psid, message_text: reply, message_type: 'text', related_booking_id: null })
    return
  }

  if (hasMessengerDraft(serviceRequest) &&
      expiredDraft(serviceRequest?.updated_at) && (serviceRequest?.ai_reply_count ?? 0) < 20) {
    if (!await saveMessengerDraft(serviceRequest, {}, true)) return
    serviceRequest.conversation_state = 'new'
    serviceRequest.collected_fields_json = {}
  }

  // First interaction greeting (PSID-based)
  if (serviceRequest?.conversation_state === 'new') {
    let greetingText = 'မင်္ဂလာပါ! မြန်အံ့ Home Service မှ ကြိုဆိုပါတယ်!'
    const customerId = serviceRequest?.customer_id as string | undefined

    if (customerId) {
      const { data: customerRow } = await supabaseAdmin
        .from('customers')
        .select('name')
        .eq('id', customerId)
        .maybeSingle()

      const customerName = customerRow?.name?.trim()
      if (customerName) {
        greetingText = `${customerName} ပြန်ကြိုဆိုပါတယ်!`
      }

      const { data: activeServices } = await supabaseAdmin
        .from('services')
        .select('id')
        .eq('is_active', true)
        .limit(8)

      let packageNote = ''
      for (const svc of activeServices ?? []) {
        const pkg = await findActivePackage(customerId, svc?.id)
        if (pkg) {
          packageNote = ` Package ${pkg.remaining_sessions}/${pkg.total_sessions} ကျန်ပါတယ်`
          break
        }
      }
      if (packageNote) greetingText += packageNote
    }

    const quickReplies: QuickReply[] = [
      { content_type: 'text' as const, title: 'သန့်ရှင်းရေး', payload: 'INTENT_CLEANING' },
      { content_type: 'text' as const, title: 'တခြားဝန်ဆောင်မှု', payload: 'INTENT_OTHER_SERVICE' },
      { content_type: 'text' as const, title: 'မေးမြန်းရန်', payload: 'INTENT_INQUIRY' },
      { content_type: 'text' as const, title: 'Booking စစ်ရန်', payload: 'INTENT_STATUS' },
    ]
    await sendTextWithQuickReplies(psid, greetingText, quickReplies)
    await logMessage({
      channel: 'messenger',
      direction: 'outbound',
      sender_id: event.recipient.id,
      recipient_id: psid,
      message_text: greetingText,
      message_type: 'quick_reply',
      related_booking_id: null,
    })

    await supabaseAdmin
      .from('service_requests')
      .update({
        conversation_state: 'collecting',
        ai_reply_count: (serviceRequest?.ai_reply_count ?? 0) + 1,
        last_ai_reply_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', serviceRequest.id)
    return
  }

  if ((serviceRequest?.ai_reply_count ?? 0) >= 20) {
    await supabaseAdmin
      .from('service_requests')
      .update({
        is_bot_paused: true,
        conversation_state: 'handed_off',
        handoff_reason: 'max_turns',
        updated_at: new Date().toISOString(),
      })
      .eq('id', serviceRequest.id)

    await sendText(psid, TEMPLATES.humanHandoff)
    await logMessage({
      channel: 'messenger',
      direction: 'outbound',
      sender_id: event.recipient.id,
      recipient_id: psid,
      message_text: TEMPLATES.humanHandoff,
      message_type: 'text',
      related_booking_id: null,
    })
    console.log(`[Messenger] Max turns reached for ${psid} — auto-handoff`)
    return
  }

  await sendTypingIndicator(psid, 'typing_on')

  let reply: ReplyResult = { text: TEMPLATES.humanHandoff }

  try {
    const draft = serviceRequest?.collected_fields_json ?? {}
    const active = hasMessengerDraft(serviceRequest)
    if (quickReplyPayload === RESTART || quickReplyPayload === RESUME || quickReplyPayload === EDIT_LOCATION) {
      if (!active) reply = { text: STALE_CHOICE }
      else if (quickReplyPayload === RESTART) {
        reply = await saveMessengerDraft(serviceRequest, {}, true) ? await handleQuickReplyPayload(psid, 'INTENT_CLEANING') : { text: STALE_CHOICE }
      } else if (quickReplyPayload === EDIT_LOCATION) {
        reply = await editMessengerLocation(serviceRequest)
      } else {
        reply = await resumeMessengerDraft(psid, draft)
      }
    } else if (active && quickReplyPayload === 'INTENT_INQUIRY') {
      reply = messengerRecovery(draft, (await handleInquiryIntent()).text)
    } else if (quickReplyPayload) {
      reply = await handleQuickReplyPayload(psid, quickReplyPayload)
    } else if (active && isChatter(incomingText)) {
      reply = messengerRecovery(draft)
    } else if (active && draft.addr_confirmed && wantsLocationEdit(incomingText)) {
      reply = await editMessengerLocation(serviceRequest)
    } else if (active && draft.addr_confirmed && /^(ပြင်ချင်ပါတယ်|ပြင်ချင်တယ်|edit)$/i.test(incomingText.trim())) {
      reply = await handleQuickReplyPayload(psid, 'EDIT_BOOKING')
    } else if (incomingText.trim()) {
      const history = await loadConversationHistory(psid)
      reply = await handleFreeText(psid, incomingText.trim(), history, serviceRequest)
    }
  } catch (err) {
    console.error('[Messenger] Error in handleEvent:', err)
    try {
      await supabaseAdmin.from('webhook_error_log').insert({
        error_message: err instanceof Error ? err.message : String(err),
        error_stack: err instanceof Error ? err.stack : null,
        event_data: { psid, incomingText, quickReplyPayload },
      })
    } catch {
      /* ignore log insert failures */
    }
    reply = { text: TEMPLATES.humanHandoff }
  }

  try {
    if (reply.urlButton) {
      await sendUrlButton(psid, reply.text, reply.urlButton.title, reply.urlButton.url)
    } else if (reply.quickReplies?.length) {
      await sendTextWithQuickReplies(psid, reply.text, reply.quickReplies)
    } else {
      await sendText(psid, reply.text)
    }

    if (serviceRequest?.id) {
      const updates: Record<string, unknown> = {
        ai_reply_count: (serviceRequest.ai_reply_count ?? 0) + 1,
        last_ai_reply_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }

      if (reply.relatedBookingId) {
        updates.conversation_state = 'completed'
        updates.status = 'completed'
        updates.booking_id = reply.relatedBookingId
      } else if (reply.text === TEMPLATES.humanHandoff || reply.text === TEMPLATES.complaintAck) {
        updates.conversation_state = 'handed_off'
        updates.is_bot_paused = true
        updates.handoff_reason = 'complaint_or_handoff'
      } else {
        updates.conversation_state = 'collecting'
      }

      await supabaseAdmin
        .from('service_requests')
        .update(updates)
        .eq('id', serviceRequest.id)
    }
  } catch (err) {
    console.error('[Messenger] Failed to send reply:', err)
  }

  await logMessage({
    channel: 'messenger',
    direction: 'outbound',
    sender_id: event.recipient.id,
    recipient_id: psid,
    message_text: reply.text,
    message_type: reply.quickReplies?.length ? 'quick_reply' : 'text',
    related_booking_id: reply.relatedBookingId ?? null,
  })

  await sendTypingIndicator(psid, 'typing_off')
  } catch (outerErr) {
    try {
      await supabaseAdmin.from('webhook_error_log').insert({
        error_message: outerErr instanceof Error ? outerErr.message : String(outerErr),
        error_stack: outerErr instanceof Error ? outerErr.stack : null,
        event_data: JSON.stringify(event).slice(0, 1000),
      })
    } catch {
      /* ignore log insert failures */
    }
  }
}

// ── Quick-reply payload router ────────────────────────────────────────────────

type MessengerRequest = NonNullable<Awaited<ReturnType<typeof getOrCreateServiceRequest>>>

function messengerRecovery(fields: Record<string, unknown>, answer?: string): ReplyResult {
  return { text: recoveryText(fields, answer), quickReplies: recoveryActions.map(action => ({ content_type: 'text', ...action })) }
}

function hasMessengerDraft(request: MessengerRequest | null) {
  return request?.conversation_state === 'collecting' && !request?.booking_id &&
    Object.keys(request?.collected_fields_json ?? {}).length > 0
}

async function resumeMessengerDraft(psid: string, fields: Record<string, unknown>): Promise<ReplyResult> {
  if (!fields.service_type && fields.team_size && !fields.pin_session_id && !fields.awaiting_location_manual) {
    return { text: 'ဝန်ဆောင်မှု ရွေးပေးပါရှင်။', quickReplies: await buildServiceQuickReplies(Number(fields.team_size)) }
  }
  return handleBookingIntent(psid, { intent: 'booking' }, [])
}

async function editMessengerLocation(request: MessengerRequest): Promise<ReplyResult> {
  const fields = { ...request?.collected_fields_json }
  if (!fields.township || !fields.addr_confirmed) return { text: STALE_CHOICE }
  clearLocation(fields)
  return showMessengerLocation(request, fields)
}

async function showMessengerLocation(request: MessengerRequest, fields: Record<string, unknown>): Promise<ReplyResult> {
  const prompt = await prepareLocationPrompt(fields)
  if (!await saveMessengerDraft(request, fields)) return { text: STALE_CHOICE }
  return { text: prompt.text, quickReplies: messengerLocationReplies(prompt.stops) }
}

async function saveMessengerDraft(request: MessengerRequest, fields: Record<string, unknown>, reset = false) {
  const { data, error } = await supabaseAdmin.from('service_requests')
    .update({ collected_fields_json: fields, ...(reset && { original_extracted_json: null }), updated_at: new Date().toISOString() })
    .eq('id', request?.id).eq('updated_at', request?.updated_at).eq('conversation_state', 'collecting')
    .eq('is_bot_paused', false).is('booking_id', null).select('id').maybeSingle()
  if (error) throw new Error('Failed to save Messenger draft')
  return Boolean(data?.id)
}

async function handleQuickReplyPayload(
  psid: string,
  payload: string
): Promise<ReplyResult> {

  if (payload === 'INTENT_CLEANING') {
    return {
      text: 'ဘယ်ဝန်ဆောင်မှု ရွေးချင်ပါသလဲရှင်။',
      quickReplies: [
        ...(await buildServiceQuickReplies(1)),
        { content_type: 'text' as const, title: '2 ယောက်နဲ့အထက်', payload: 'TEAM_MULTI' },
      ],
    }
  }

  if (payload === 'INTENT_OTHER_SERVICE') {
    return {
      text:
        'Deep Cleaning / Renovation / Home Repair ဝန်ဆောင်မှုအတွက် Survey ဆင်းကြည့်ပြီးမှ quotation ပေးပါမယ်ရှင်။\n' +
        `Survey fee ${(await getPricingSettings()).survey_fee.toLocaleString('en-US')} ks ဖြစ်ပါတယ်။\n` +
        'Survey ချိန်းချင်ရင် ပြောပြပေးပါရှင်',
    }
  }

  if (payload === 'INTENT_INQUIRY') {
    return handleInquiryIntent()
  }

  if (payload === 'INTENT_STATUS') {
    const history = await loadConversationHistory(psid)
    return handleFreeText(psid, 'booking စစ်ချင်တယ်', history)
  }

  if (payload.startsWith('BUSSTOP:')) {
    const serviceRequest = await getOrCreateServiceRequest(psid, '')
    const fields = { ...((serviceRequest?.collected_fields_json ?? {}) as Record<string, unknown>) }
    if (!serviceRequest?.id || serviceRequest?.booking_id || !fields.township || typeof fields.pin_session_id !== 'string') {
      return { text: STALE_CHOICE }
    }
    const action = payload.slice('BUSSTOP:'.length)
    if (action === 'PIN') {
      const sessionId = fields.pin_session_id
      if (Number(fields.pin_expires_at) <= Date.now()) return handleBookingIntent(psid, { intent: 'booking' }, [])
      return { text: 'မြေပုံပေါ်မှာ ဝန်ဆောင်မှုပေးမည့်နေရာကို pin ချပြီး အတည်ပြုပေးပါရှင်။', urlButton: { title: MAP_PIN_LABEL, url: mapPinUrl(sessionId) } }
    }
    if (action === 'MANUAL') {
      clearLocation(fields)
      fields.awaiting_location_manual = true
      return { text: await saveMessengerDraft(serviceRequest, fields) ? MANUAL_PROMPT : STALE_CHOICE }
    }
    const { branch, township } = bookingArea(fields)
    const stop = await getBusStopById(action, branch, township)
    if (!stop) return { text: 'ဒီကားမှတ်တိုင်က မမှန်ကန်တော့ပါဘူးရှင်။ ပြန်ရွေးပေးပါနော်။' }
    setLocation(fields, { source: 'bus_stop', stop })
    if (!await saveMessengerDraft(serviceRequest, fields)) return { text: STALE_CHOICE }
    return handleBookingIntent(psid, { intent: 'booking' }, [])
  }

  if (payload === 'CANCEL_BOOKING') {
    const serviceRequest = await getOrCreateServiceRequest(psid, '')
    if (serviceRequest?.id) {
      await supabaseAdmin
        .from('service_requests')
        .update({
          conversation_state: 'new',
          status: 'new',
          collected_fields_json: {},
          updated_at: new Date().toISOString(),
        })
        .eq('id', serviceRequest.id)
    }
    return { text: 'Booking ပယ်ဖျက်ပြီးပါပြီ' }
  }

  if (payload.startsWith('SELECT_SHIFT|')) {
    return handleShiftSelection(psid, payload)
  }

  if (payload.startsWith('SELECT_SERVICE|')) {
    const serviceHint = payload.replace('SELECT_SERVICE|', '')
    const serviceRequest = await getOrCreateServiceRequest(psid, '')
    const collected = (serviceRequest?.collected_fields_json ?? {}) as Record<string, unknown>
    const storedTeamSize =
      typeof collected?.team_size === 'number' ? Number(collected?.team_size) : undefined
    const history = await loadConversationHistory(psid)
    const syntheticIntent: BookingIntent = {
      intent: 'booking',
      service_type: serviceHint,
      team_size: storedTeamSize,
    }
    if (serviceRequest?.id) {
      await supabaseAdmin
        .from('service_requests')
        .update({
          collected_fields_json: {
            ...collected,
            service_type: serviceHint,
            team_size: storedTeamSize ?? 1,
          },
          updated_at: new Date().toISOString(),
        })
        .eq('id', serviceRequest.id)
    }
    return handleBookingIntent(psid, syntheticIntent, history)
  }

  if (payload === 'DATE_OK') {
    const serviceRequest = await getOrCreateServiceRequest(psid, '')
    const existingFields = (serviceRequest?.collected_fields_json ?? {}) as Record<string, unknown>
    const mergedFields = { ...existingFields, date_confirmed: true }
    if (serviceRequest?.id) {
      await supabaseAdmin
        .from('service_requests')
        .update({ collected_fields_json: mergedFields, updated_at: new Date().toISOString() })
        .eq('id', serviceRequest.id)
    }
    const history = await loadConversationHistory(psid)
    return handleBookingIntent(psid, {
      intent: 'booking',
      service_type: typeof existingFields?.service_type === 'string' ? String(existingFields?.service_type) : undefined,
      date: typeof existingFields?.date === 'string' ? String(existingFields?.date) : undefined,
      shift: parseStoredShift(existingFields?.shift),
      township: typeof existingFields?.township === 'string' ? String(existingFields?.township) : undefined,
      team_size: typeof existingFields?.team_size === 'number' ? Number(existingFields?.team_size) : undefined,
      bus_stop: typeof existingFields?.bus_stop === 'string' ? String(existingFields?.bus_stop) : null,
      address: typeof existingFields?.address === 'string' ? String(existingFields?.address) : null,
    }, history)
  }

  if (payload === 'DATE_REDO') {
    const serviceRequest = await getOrCreateServiceRequest(psid, '')
    const existingFields = (serviceRequest?.collected_fields_json ?? {}) as Record<string, unknown>
    const { date, date_confirmed, ...rest } = existingFields
    if (serviceRequest?.id) {
      await supabaseAdmin.from('service_requests').update({ collected_fields_json: rest, updated_at: new Date().toISOString() }).eq('id', serviceRequest.id)
    }
    return {
      text: 'ဘယ်ရက် ခေါ်ချင်ပါသလဲ?',
      quickReplies: [
        { content_type: 'text', title: 'ဒီနေ့', payload: 'TODAY' },
        { content_type: 'text', title: 'မနက်ဖြန်', payload: 'TOMORROW' },
        { content_type: 'text', title: 'ကိုယ်တိုင်ရိုက်', payload: 'DATE_CUSTOM' },
      ],
    }
  }

  if (payload === 'TODAY' || payload === 'TOMORROW' || payload === 'THIS_SAT') {
    const isoDate = payload === 'THIS_SAT'
      ? getNextSaturdayIso()
      : getYangonDateOffsetIso(payload === 'TOMORROW' ? 1 : 0)
    const serviceRequest = await getOrCreateServiceRequest(psid, '')
    const existingFields = (serviceRequest?.collected_fields_json ?? {}) as Record<string, unknown>
    const mergedFields = { ...existingFields, date: isoDate, date_confirmed: false }
    if (serviceRequest?.id) {
      await supabaseAdmin.from('service_requests').update({ collected_fields_json: mergedFields, updated_at: new Date().toISOString() }).eq('id', serviceRequest.id)
    }
    const history = await loadConversationHistory(psid)
    return handleBookingIntent(psid, {
      intent: 'booking',
      service_type: typeof existingFields?.service_type === 'string' ? String(existingFields?.service_type) : undefined,
      date: isoDate,
      shift: parseStoredShift(existingFields?.shift),
      township: typeof existingFields?.township === 'string' ? String(existingFields?.township) : undefined,
      team_size: typeof existingFields?.team_size === 'number' ? Number(existingFields?.team_size) : undefined,
      bus_stop: typeof existingFields?.bus_stop === 'string' ? String(existingFields?.bus_stop) : null,
      address: typeof existingFields?.address === 'string' ? String(existingFields?.address) : null,
    }, history)
  }

  if (payload === 'DATE_CUSTOM') {
    return { text: 'ဘယ်ရက် ခေါ်ချင်ပါသလဲ?' }
  }

  if (payload === 'ADDR_OK') {
    const serviceRequest = await getOrCreateServiceRequest(psid, '')
    const existingFields = (serviceRequest?.collected_fields_json ?? {}) as Record<string, unknown>
    const mergedFields = { ...existingFields, addr_confirmed: true }
    if (serviceRequest?.id) {
      await supabaseAdmin.from('service_requests').update({ collected_fields_json: mergedFields, updated_at: new Date().toISOString() }).eq('id', serviceRequest.id)
    }
    const history = await loadConversationHistory(psid)
    return handleBookingIntent(psid, {
      intent: 'booking',
      service_type: typeof existingFields?.service_type === 'string' ? String(existingFields?.service_type) : undefined,
      date: typeof existingFields?.date === 'string' ? String(existingFields?.date) : undefined,
      shift: parseStoredShift(existingFields?.shift),
      township: typeof existingFields?.township === 'string' ? String(existingFields?.township) : undefined,
      team_size: typeof existingFields?.team_size === 'number' ? Number(existingFields?.team_size) : undefined,
      bus_stop: typeof existingFields?.bus_stop === 'string' ? String(existingFields?.bus_stop) : null,
      address: typeof existingFields?.address === 'string' ? String(existingFields?.address) : null,
    }, history)
  }

  if (payload === 'ADDR_REDO') {
    const serviceRequest = await getOrCreateServiceRequest(psid, '')
    const existingFields = (serviceRequest?.collected_fields_json ?? {}) as Record<string, unknown>
    const { township, bus_stop, address, addr_confirmed, ...rest } = existingFields
    clearLocation(rest)
    if (serviceRequest?.id) {
      await supabaseAdmin.from('service_requests').update({ collected_fields_json: rest, updated_at: new Date().toISOString() }).eq('id', serviceRequest.id)
    }
    return { text: 'မြို့နယ်၊ အနီးဆုံးကားမှတ်တိုင်နဲ့ လိပ်စာ ပြောပြပေးပါ\nဥပမာ: ဗဟန်း၊ ရွှေတိဂုံဘုရားမှတ်တိုင်၊ အမှတ်(၁၂) ဗိုလ်ချုပ်လမ်း' }
  }

  if (payload === 'TEAM_MULTI') {
    return {
      text: 'အကူ ဘယ်နှစ်ယောက် လိုပါသလဲ?',
      quickReplies: [
        { content_type: 'text', title: '2 ယောက်', payload: 'TEAM_2' },
        { content_type: 'text', title: '3 ယောက်', payload: 'TEAM_3' },
        { content_type: 'text', title: '4+ ယောက်', payload: 'TEAM_4PLUS' },
      ],
    }
  }

  if (payload.startsWith('TEAM_')) {
    const parsedTeamSize = payload === 'TEAM_2' ? 2 : payload === 'TEAM_3' ? 3 : 4
    const serviceRequest = await getOrCreateServiceRequest(psid, '')
    const existingFields = (serviceRequest?.collected_fields_json ?? {}) as Record<string, unknown>
    const mergedFields = { ...existingFields, team_size: parsedTeamSize }
    if (serviceRequest?.id) {
      await supabaseAdmin.from('service_requests').update({ collected_fields_json: mergedFields, updated_at: new Date().toISOString() }).eq('id', serviceRequest.id)
    }
    if (payload === 'TEAM_4PLUS') {
      return { text: 'ဘယ်နှစ်ယောက်လဲ?' }
    }
    return {
      text: `${parsedTeamSize} ယောက်အတွက် ဝန်ဆောင်မှု ရွေးပါရှင်`,
      quickReplies: await buildServiceQuickReplies(parsedTeamSize),
    }
  }

  if (payload === 'ADDON_CHANGE') {
    const serviceRequest = await getOrCreateServiceRequest(psid, '')
    const existingFields = (serviceRequest?.collected_fields_json ?? {}) as Record<string, unknown>
    const { addon_type, addon_qty, addon_price, addon_locked, ...rest } = existingFields
    if (serviceRequest?.id) {
      await supabaseAdmin.from('service_requests').update({ collected_fields_json: { ...rest, addon_locked: false }, updated_at: new Date().toISOString() }).eq('id', serviceRequest.id)
    }
    const history = await loadConversationHistory(psid)
    return handleBookingIntent(psid, {
      intent: 'booking',
      service_type: typeof existingFields?.service_type === 'string' ? String(existingFields?.service_type) : undefined,
      date: typeof existingFields?.date === 'string' ? String(existingFields?.date) : undefined,
      shift: parseStoredShift(existingFields?.shift),
      township: typeof existingFields?.township === 'string' ? String(existingFields?.township) : undefined,
      team_size: typeof existingFields?.team_size === 'number' ? Number(existingFields?.team_size) : undefined,
      bus_stop: typeof existingFields?.bus_stop === 'string' ? String(existingFields?.bus_stop) : null,
      address: typeof existingFields?.address === 'string' ? String(existingFields?.address) : null,
    }, history)
  }

  if (payload === 'ADDON_NONE' || payload.startsWith('ADDON_')) {
    const serviceRequest = await getOrCreateServiceRequest(psid, '')
    const existingFields = (serviceRequest?.collected_fields_json ?? {}) as Record<string, unknown>
    let nextAddon: Record<string, unknown>
    if (payload === 'ADDON_NONE') {
      nextAddon = { addon_type: null, addon_qty: 0, addon_price: 0, addon_id: null }
    } else {
      const parsedAddon = parseAddonPayload(payload)
      if (!parsedAddon) {
        nextAddon = { addon_type: null, addon_qty: 0, addon_price: 0, addon_id: null }
      } else {
        const resolved = await resolveAddonByType(parsedAddon.addon_type)
        const qty = parsedAddon.addon_qty
        const unitPrice = resolved?.price ?? 0
        if (!resolved) {
          console.warn('[Messenger] ADDON_ selection: could not resolve addon', parsedAddon.addon_type)
        }
        nextAddon = {
          addon_type: parsedAddon.addon_type,
          addon_qty: qty,
          addon_price: unitPrice * qty,
          addon_id: resolved?.id ?? null,
        }
      }
    }
    const mergedFields = { ...existingFields, ...nextAddon, addon_locked: true }
    if (serviceRequest?.id) {
      await supabaseAdmin.from('service_requests').update({ collected_fields_json: mergedFields, updated_at: new Date().toISOString() }).eq('id', serviceRequest.id)
    }
    const history = await loadConversationHistory(psid)
    return handleBookingIntent(psid, {
      intent: 'booking',
      service_type: typeof existingFields?.service_type === 'string' ? String(existingFields?.service_type) : undefined,
      date: typeof existingFields?.date === 'string' ? String(existingFields?.date) : undefined,
      shift: parseStoredShift(existingFields?.shift),
      township: typeof existingFields?.township === 'string' ? String(existingFields?.township) : undefined,
      team_size: typeof existingFields?.team_size === 'number' ? Number(existingFields?.team_size) : undefined,
      bus_stop: typeof existingFields?.bus_stop === 'string' ? String(existingFields?.bus_stop) : null,
      address: typeof existingFields?.address === 'string' ? String(existingFields?.address) : null,
    }, history)
  }

  if (payload === 'EDIT_BOOKING') {
    return {
      text: 'ဘာကို ပြင်ချင်ပါသလဲရှင်။ ရွေးပေးပါ ဒါမှမဟုတ် ရိုက်ပို့ပေးပါနော်။',
      quickReplies: [
        { content_type: 'text', title: 'ရက်ပြင်', payload: 'EDIT_DATE' },
        { content_type: 'text', title: 'Shift ပြင်', payload: 'EDIT_SHIFT' },
        { content_type: 'text', title: 'လိပ်စာပြင်', payload: 'EDIT_ADDR' },
        { content_type: 'text', title: '📍 မှတ်တိုင်ပြင်မယ်', payload: EDIT_LOCATION },
        { content_type: 'text', title: 'Service ပြင်', payload: 'EDIT_SVC' },
      ],
    }
  }

  if (payload.startsWith('EDIT_')) {
    const serviceRequest = await getOrCreateServiceRequest(psid, '')
    const existingFields = (serviceRequest?.collected_fields_json ?? {}) as Record<string, unknown>

    if (payload === 'EDIT_DATE') {
      const { date, date_confirmed, ...rest } = existingFields
      if (serviceRequest?.id) { await supabaseAdmin.from('service_requests').update({ collected_fields_json: rest, updated_at: new Date().toISOString() }).eq('id', serviceRequest.id) }
      return { text: 'ဘယ်ရက် ခေါ်ချင်ပါသလဲ?', quickReplies: [{ content_type: 'text', title: 'ဒီနေ့', payload: 'TODAY' }, { content_type: 'text', title: 'မနက်ဖြန်', payload: 'TOMORROW' }, { content_type: 'text', title: 'ကိုယ်တိုင်ရိုက်', payload: 'DATE_CUSTOM' }] }
    }
    if (payload === 'EDIT_SHIFT') {
      const { shift, ...rest } = existingFields
      if (serviceRequest?.id) { await supabaseAdmin.from('service_requests').update({ collected_fields_json: rest, updated_at: new Date().toISOString() }).eq('id', serviceRequest.id) }
      const shiftBase = `SELECT_SHIFT|${existingFields?.service_type || ''}|${existingFields?.date || ''}|${typeof existingFields?.township === 'string' ? existingFields.township : ''}`
      return { text: 'ဘယ်အချိန်ဆိုင်း ရွေးချယ်လိုပါသလဲရှင်?', quickReplies: [{ content_type: 'text', title: 'မနက် (9AM-12PM)', payload: `${shiftBase}|morning` }, { content_type: 'text', title: 'နေ့ (2PM-5PM)', payload: `${shiftBase}|noon` }] }
    }
    if (payload === 'EDIT_ADDR') {
      const { township, bus_stop, address, addr_confirmed, ...rest } = existingFields
      clearLocation(rest)
      if (serviceRequest?.id) { await supabaseAdmin.from('service_requests').update({ collected_fields_json: rest, updated_at: new Date().toISOString() }).eq('id', serviceRequest.id) }
      return { text: 'မြို့နယ်၊ အနီးဆုံးကားမှတ်တိုင်နဲ့ လိပ်စာ ပြောပြပေးပါ\nဥပမာ: ဗဟန်း၊ ရွှေတိဂုံဘုရားမှတ်တိုင်၊ အမှတ်(၁၂) ဗိုလ်ချုပ်လမ်း' }
    }
    if (payload === 'EDIT_SVC') {
      const { service_type, team_size, ...rest } = existingFields
      if (serviceRequest?.id) { await supabaseAdmin.from('service_requests').update({ collected_fields_json: rest, updated_at: new Date().toISOString() }).eq('id', serviceRequest.id) }
      return { text: 'ဘယ် ဝန်ဆောင်မှု အမျိုးအစား ချင်ပါသလဲရှင်?', quickReplies: [...(await buildServiceQuickReplies(1)), { content_type: 'text', title: '2 ယောက်နဲ့အထက်', payload: 'TEAM_MULTI' }] }
    }
  }

  if (payload === 'CONFIRM_PAY') {
    const serviceRequest = await getOrCreateServiceRequest(psid, '')
    const fields = (serviceRequest?.collected_fields_json ?? {}) as Record<string, unknown>
    const customer = await getOrCreateCustomer(psid)
    const serviceType = typeof fields?.service_type === 'string' ? fields.service_type : ''
    const date = typeof fields?.date === 'string' ? fields.date : ''
    const shiftField = serviceType.toLowerCase().includes('8hr')
      ? 'full_day'
      : (parseStoredShift(fields?.shift) ?? 'morning')
    const township = typeof fields?.township === 'string' ? fields.township : ''
    const busStop = bookingLocation(fields).busStopName ?? ''
    const address = typeof fields?.address === 'string' ? fields.address : ''
    const teamSize = typeof fields?.team_size === 'number' ? Number(fields.team_size) : 1
    const addonPrice = typeof fields?.addon_price === 'number' ? Number(fields.addon_price) : 0

    if (fields.pin_session_id || fields.awaiting_location_manual) return { text: MANUAL_PROMPT }
    if (!serviceType || !date || !township) {
      return { text: TEMPLATES.humanHandoff }
    }

    const service = await findMatchingService(serviceType)
    if (!service) return { text: TEMPLATES.humanHandoff }
    const pkg = await findActivePackage(customer.id, service.id)
    const dateCtx = await getDateContext(date)
    const servicePrice = effectiveServicePrice(service, dateCtx)
    const priceBreakdown = calculatePrice({ servicePrice, dateCtx, teamSize, pkg, addonsTotal: addonPrice, pricingSettings: await getPricingSettings(), hasExplicitWeekendPrice: service.weekend_price != null })

    const pendingPayload: PendingPayload = {
      serviceId: service.id, serviceName: service.name, durationHours: service.duration_hours,
      tier: service.tier, date, shift: shiftField, township, teamSize,
      basePrice: priceBreakdown.basePrice, urgentFee: priceBreakdown.urgentFee,
      holidayFee: priceBreakdown.holidayFee, addonsTotal: addonPrice,
      discount: priceBreakdown.discount, totalPrice: priceBreakdown.totalPrice,
      packageId: pkg?.id ?? 'none', sessionLabel: priceBreakdown.sessionLabel ?? 'none',
      ...bookingLocation(fields),
    }

    const addonTypeRaw =
      typeof fields?.addon_type === 'string'
        ? (fields.addon_type as MessengerAddonType | string)
        : null
    const addonQtyRaw =
      typeof fields?.addon_qty === 'number' ? Math.max(1, Number(fields.addon_qty)) : 1
    const storedAddonId = typeof fields?.addon_id === 'string' ? fields.addon_id : null

    let addonIds: string[] = []
    if (addonTypeRaw && ['tools', 'chemicals', 'pro_kit'].includes(addonTypeRaw)) {
      const q = addonQtyRaw
      if (storedAddonId) {
        addonIds = Array.from({ length: q }, () => storedAddonId)
      } else {
        const resolved = await resolveAddonByType(addonTypeRaw as MessengerAddonType)
        if (resolved) addonIds = Array.from({ length: q }, () => resolved.id)
      }
    }

    try {
      await persistConfirmedAddress(customer, address.trim(), township.trim(), busStop.trim())
    } catch (error) {
      await logWebhookError('Confirmed address persistence failed before booking creation', {
        customerId: customer.id,
        error: error instanceof Error ? error.message : String(error),
      })
    }

    const booking = await createBooking(customer.id, bookingArea(fields).branch, pendingPayload, addonIds)

    if (pkg?.id) {
      const nextUsed = Math.min((pkg.used_sessions ?? 0) + 1, pkg.total_sessions ?? 0)
      const nextStatus = nextUsed >= (pkg.total_sessions ?? 0) ? 'fully_used' : 'active'
      await supabaseAdmin.from('customer_packages').update({ used_sessions: nextUsed, status: nextStatus }).eq('id', pkg.id)
    }

    if (serviceRequest?.id) {
      await supabaseAdmin.from('service_requests').update({ conversation_state: 'closed', status: 'closed', booking_id: booking.id, updated_at: new Date().toISOString() }).eq('id', serviceRequest.id)
    }

    return {
      text: `Booking #${booking.booking_number} မှတ်သားပြီးပါပြီ! ✅\nငွေလက်ခံရရှိပါက ဝန်ဆောင်မှုအဖွဲ့ ဆက်သွယ်ပေးပါမယ်`,
      relatedBookingId: booking.id,
    }
  }

  const history = await loadConversationHistory(psid)
  return handleFreeText(psid, payload, history)
}

// ── Free-text handler (AI-FIRST — no deterministic chain) ─────────────────────

async function handleFreeText(
  psid: string,
  text: string,
  history: ChatMessage[],
  serviceRequest?: any
): Promise<ReplyResult> {
  const serviceRequestCtx = serviceRequest ?? (await getOrCreateServiceRequest(psid, ''))
  const draft = { ...(serviceRequestCtx?.collected_fields_json ?? {}) }
  const active = hasMessengerDraft(serviceRequestCtx)
  const question = looksLikeQuestion(text) || isBookingFAQ(text)
  if ((draft.awaiting_location_manual || draft.pin_session_id) && !question) {
    if (privateAddress(text)) return { text: MANUAL_PROMPT }
    setLocation(draft, { source: 'text_only', name: text })
    if (!await saveMessengerDraft(serviceRequestCtx, draft)) return { text: STALE_CHOICE }
    return handleBookingIntent(psid, { intent: 'booking' }, history)
  }

  if (draft.awaiting_street_address && !question) {
    draft.address = text
    delete draft.awaiting_street_address
    if (!await saveMessengerDraft(serviceRequestCtx, draft)) return { text: STALE_CHOICE }
    return handleBookingIntent(psid, { intent: 'booking' }, history)
  }

  // ── AI-FIRST: Let AI extract intent + all fields from any message ──────────
  const intent = await extractBookingIntentFromHistory(history, text).catch(error => {
    if (!active || !question) throw error
    return null
  })

  // A side inquiry can contain service names, addresses or dates. Never merge those guesses.
  if (active && (!intent || intent.intent === 'inquiry' || intent.intent === 'other' ||
      (intent.intent === 'booking' && question && (isBookingFAQ(text) || !matchTypedDate(text))))) {
    if (isPriceInquiry(text)) return messengerRecovery(draft, (await handleInquiryIntent()).text)
    try {
      const answer = await chat([...history, { role: 'user', content: text }], await liveSystemPrompt())
      return messengerRecovery(draft, answer)
    } catch {
      return messengerRecovery(draft, deterministicAnswerFor(text))
    }
  }

  // Merge AI-extracted fields into collected_fields_json
  if (serviceRequestCtx?.id && intent) {
    const existingFields = (serviceRequestCtx?.collected_fields_json ?? {}) as Record<string, unknown>
    const newFields: Record<string, unknown> = {}
    if (intent.service_type) newFields.service_type = intent.service_type
    if (intent.date) newFields.date = intent.date
    if (intent.shift) newFields.shift = intent.shift
    if (intent.township) {
      if (existingFields.township && bookingArea(existingFields).township !== bookingArea(intent).township) {
        clearLocation(existingFields)
        delete existingFields.address
      }
      newFields.township = intent.township
    }
    if (intent.bus_stop && !privateAddress(intent.bus_stop) && !existingFields.location_source && intent.intent === 'booking') {
      setLocation(existingFields, { source: 'text_only', name: intent.bus_stop })
    }
    if (intent.address) newFields.address = intent.address
    if (intent.team_size) newFields.team_size = intent.team_size
    if (intent.customer_name) newFields.customer_name = intent.customer_name
    if (intent.phone) newFields.phone = intent.phone

    const mergedFields = { ...existingFields, ...newFields }

    const { data: saved, error: draftError } = await supabaseAdmin
      .from('service_requests')
      .update({
        collected_fields_json: mergedFields,
        original_extracted_json: serviceRequestCtx.original_extracted_json ?? intent,
        updated_at: new Date().toISOString(),
      })
      .eq('id', serviceRequestCtx?.id).eq('updated_at', serviceRequestCtx?.updated_at)
      .eq('is_bot_paused', false).is('booking_id', null).eq('conversation_state', 'collecting').select('id').maybeSingle()
    if (draftError) throw new Error('Failed to save Messenger draft')
    if (!saved?.id) return { text: STALE_CHOICE }

    // Update customer record if AI extracted name/phone
    if (intent.customer_name || intent.phone) {
      const customer = await getOrCreateCustomer(psid)
      if (intent.customer_name && (!customer?.name || customer?.name === 'Messenger Customer')) {
        await supabaseAdmin.from('customers').update({ name: intent.customer_name, updated_at: new Date().toISOString() }).eq('id', customer.id)
      }
      if (intent.phone && (!customer?.phone || customer?.phone?.startsWith('FB-'))) {
        await supabaseAdmin.from('customers').update({ phone: intent.phone, updated_at: new Date().toISOString() }).eq('id', customer.id)
      }
    }
  }

  if (!intent) {
    const reply = await chat(
      [...history, { role: 'user', content: text }],
      await liveSystemPrompt()
    )
    return { text: reply }
  }

  switch (intent.intent) {
    case 'booking':
      if (
        (intent?.service_type ?? '').toLowerCase().includes('deep') ||
        (intent?.service_type ?? '').toLowerCase().includes('renovation') ||
        (intent?.service_type ?? '').toLowerCase().includes('repair')
      ) {
        return {
          text: `Deep Cleaning / Renovation / Home Repair ဝန်ဆောင်မှုအတွက် Survey ဆင်းကြည့်ပြီးမှ quotation ပေးပါမယ်ရှင်။\nSurvey fee ${(await getPricingSettings()).survey_fee.toLocaleString('en-US')} ks ဖြစ်ပါတယ်။\nSurvey ချိန်းချင်ရင် ပြောပြပေးပါရှင်`,
        }
      }
      return handleBookingIntent(psid, intent, history)

    case 'rebook':
      return handleRebookIntent(psid, history)

    case 'status_check': {
      const customerId = serviceRequestCtx?.customer_id as string | undefined
      if (!customerId) {
        return { text: 'Booking စစ်ဖို့ အမည် သို့ ဖုန်းနံပါတ် ပြောပြပေးပါ' }
      }
      const { data: customerRow } = await supabaseAdmin.from('customers').select('name').eq('id', customerId).maybeSingle()
      const { data: rows } = await supabaseAdmin.from('bookings').select('booking_number, status, service_date, shift').eq('customer_id', customerId).not('status', 'in', '(completed,cancelled)').order('created_at', { ascending: false }).limit(3)
      if (!rows?.length) return { text: 'လက်ရှိ active booking မရှိပါ' }
      const headerName = customerRow?.name ?? 'Customer'
      const body = rows.map((b) => `#${b?.booking_number} | ${b?.service_date} | ${b?.shift} | ${b?.status}`).join('\n')
      return { text: `${headerName} ရဲ့ Booking များ:\n${body}` }
    }

    case 'inquiry':
      return handleInquiryIntent()

    case 'job_apply':
      return {
        text:
          'အလုပ်လျှောက်ထားချင်ရင် ကျွန်မ HR အဖွဲ့ကို ဆက်သွယ်ပေးပါရှင်။\n' +
          'Viber: 09 765 483 929\n' +
          'Email: ygnhr.myanants@gmail.com\n' +
          'CV နဲ့ အချက်အလက်တွေ ပို့ပေးပါနော်။',
      }

    case 'complaint': {
      const reply = await handleComplaintIntent(psid, text)
      const opsContext = await getMessengerOpsContext(psid)
      await createMessengerOpsTask({
        type: 'messenger_complaint',
        bookingId: opsContext.bookingId,
        customerId: opsContext.customerId,
        content: `[PSID:${psid}] Customer complaint via Messenger: "${text.slice(0, 480)}"`,
        customerPhone: opsContext.customerPhone,
        reason: 'customer_complaint',
      })
      return reply
    }

    case 'cancellation': {
      const reply = await handleCancellationIntent(psid, history)
      const opsContext = await getMessengerOpsContext(psid)
      if (opsContext.bookingId) {
        await createMessengerOpsTask({
          type: 'messenger_cancellation',
          bookingId: opsContext.bookingId,
          customerId: opsContext.customerId,
          content: `[PSID:${psid}] Customer requested booking cancellation via Messenger: "${text.slice(0, 480)}"`,
          customerPhone: opsContext.customerPhone,
          reason: 'customer_cancellation_request',
        })
      }
      return reply
    }

    default: {
      // AI-first: if AI generated a clarifying question, use it
      if (intent.clarifying_question) {
        return { text: intent.clarifying_question }
      }
      const reply = await chat(
        [...history, { role: 'user', content: text }],
      await liveSystemPrompt()
      )
      return { text: reply }
    }
  }
}

async function handleRebookIntent(psid: string, history: ChatMessage[]): Promise<ReplyResult> {
  const customer = await getOrCreateCustomer(psid).catch(() => null)
  if (!customer?.id) return handleBookingIntent(psid, { intent: 'booking' }, history)

  const { data: lastBooking } = await supabaseAdmin
    .from('bookings')
    .select('id, service_id, team_size, customer_id, service:services(name)')
    .eq('customer_id', customer.id)
    .eq('status', 'completed')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (!lastBooking) return handleBookingIntent(psid, { intent: 'booking' }, history)

  const { data: addrRow } = await supabaseAdmin
    .from('customer_addresses')
    .select('township, address, bus_stop')
    .eq('customer_id', customer.id)
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  const serviceType = Array.isArray(lastBooking?.service) ? lastBooking?.service?.[0]?.name : (lastBooking?.service as { name?: string } | null)?.name
  const teamSize = Number(lastBooking?.team_size ?? 1) || 1
  const township = addrRow?.township ?? customer?.township ?? ''
  const address = addrRow?.address ?? customer?.address ?? ''
  const busStop = (addrRow as { bus_stop?: string | null } | null)?.bus_stop ?? ''

  const serviceRequest = await getOrCreateServiceRequest(psid, '')
  if (serviceRequest?.id) {
    const existing = (serviceRequest?.collected_fields_json ?? {}) as Record<string, unknown>
    clearLocation(existing)
    await supabaseAdmin.from('service_requests').update({
      collected_fields_json: { ...existing, service_type: serviceType ?? '', team_size: teamSize, township, bus_stop: busStop, address, addr_confirmed: true, date_confirmed: false },
      updated_at: new Date().toISOString(),
    }).eq('id', serviceRequest.id)
  }

  return {
    text: `${customer?.name ?? 'Customer'}! နောက်ဆုံး booking အတိုင်း ထပ်ခေါ်မှာလား?\n${serviceType ?? 'ဝန်ဆောင်မှု'} x ${teamSize} | ${township} | ${address}\n\nဘယ်ရက်?`,
    quickReplies: [
      { content_type: 'text', title: 'ဒီနေ့', payload: 'TODAY' },
      { content_type: 'text', title: 'မနက်ဖြန်', payload: 'TOMORROW' },
      { content_type: 'text', title: 'ဒီစနေ', payload: 'THIS_SAT' },
      { content_type: 'text', title: 'ကိုယ်တိုင်ရိုက်', payload: 'DATE_CUSTOM' },
    ],
  }
}

// ── Booking intent handler ────────────────────────────────────────────────────

async function handleBookingIntent(
  psid: string,
  intent: BookingIntent,
  history: ChatMessage[]
): Promise<ReplyResult> {
  const serviceRequest = await getOrCreateServiceRequest(psid, '')
  const existingFields = (serviceRequest?.collected_fields_json ?? {}) as Record<string, unknown>
  const effectiveServiceType = intent.service_type ?? (typeof existingFields?.service_type === 'string' ? String(existingFields?.service_type) : '')
  const effectiveTeamSize = intent.team_size ?? (typeof existingFields?.team_size === 'number' ? Number(existingFields?.team_size) : 1)
  const effectiveDate = intent.date ?? (typeof existingFields?.date === 'string' ? String(existingFields?.date) : undefined)
  const is8hrService = effectiveServiceType.toLowerCase().includes('8hr')
  let effectiveShift = is8hrService ? 'full_day' : (intent.shift ?? parseStoredShift(existingFields?.shift))
  const effectiveTownship = intent.township ?? (typeof existingFields?.township === 'string' ? String(existingFields?.township) : '')
  const effectiveBusStop = bookingLocation(existingFields).busStopName ?? ''
  const effectiveAddress = intent.address ?? (typeof existingFields?.address === 'string' ? String(existingFields?.address) : '')
  if (effectiveTownship && !effectiveBusStop && !existingFields.location_source) {
    if (existingFields.awaiting_location_manual) return { text: MANUAL_PROMPT }
    existingFields.township = effectiveTownship
    return serviceRequest?.id ? showMessengerLocation(serviceRequest, existingFields) : { text: STALE_CHOICE }
  }
  if (effectiveTownship && existingFields.location_source && !effectiveAddress) {
    existingFields.awaiting_street_address = true
    if (!serviceRequest?.id || !await saveMessengerDraft(serviceRequest, existingFields)) return { text: STALE_CHOICE }
    return { text: ADDRESS_PROMPT }
  }
  const customer = await getOrCreateCustomer(psid)
  const hasRealName = !!customer?.name && customer?.name !== 'Messenger Customer'
  const hasRealPhone = !!customer?.phone && !customer?.phone?.startsWith('FB-')
  const storedCustomerName = typeof existingFields?.customer_name === 'string' ? String(existingFields?.customer_name).trim() : ''
  const storedPhone = typeof existingFields?.phone === 'string' ? String(existingFields?.phone).trim() : ''
  const isDateConfirmed = existingFields?.date_confirmed === true
  const isAddrConfirmed = existingFields?.addr_confirmed === true
  const addonPrice = typeof existingFields?.addon_price === 'number' ? Number(existingFields?.addon_price) : 0
  const addonLocked = existingFields?.addon_locked === true
  const hasCustomerName = hasRealName || !!storedCustomerName
  const hasPhone = hasRealPhone || !!storedPhone

  // ── Missing fields check — AI-first: ask ALL missing in 1 message ──────────
  const missingFields: string[] = []
  if (!effectiveServiceType) missingFields.push('ဝန်ဆောင်မှု အမျိုးအစား')
  if (!hasCustomerName) missingFields.push('အမည်')
  if (!hasPhone) missingFields.push('ဖုန်းနံပါတ်')
  if (!effectiveDate) missingFields.push('ရက်')

  if (missingFields.length > 0) {
    // If only service_type missing, show buttons
    if (missingFields.length === 1 && !effectiveServiceType) {
      return {
        text: 'ဘယ် ဝန်ဆောင်မှု အမျိုးအစား ချင်ပါသလဲရှင်?',
        quickReplies: [
          ...(await buildServiceQuickReplies(effectiveTeamSize)),
          { content_type: 'text', title: '2 ယောက်နဲ့အထက်', payload: 'TEAM_MULTI' },
        ],
      }
    }
    // Multiple fields missing — ask ALL in 1 natural message
    if (intent.clarifying_question) {
      return { text: intent.clarifying_question }
    }
    return { text: `${missingFields.join('၊ ')} ပြောပြပေးပါရှင်` }
  }

  // Update customer DB if needed
  if (storedCustomerName && !hasRealName) {
    await supabaseAdmin.from('customers').update({ name: storedCustomerName, updated_at: new Date().toISOString() }).eq('id', customer.id)
  }
  if (storedPhone && !hasRealPhone) {
    await supabaseAdmin.from('customers').update({ phone: storedPhone, updated_at: new Date().toISOString() }).eq('id', customer.id)
  }
  if (serviceRequest?.id && !serviceRequest?.customer_id) {
    await supabaseAdmin.from('service_requests').update({ customer_id: customer.id, updated_at: new Date().toISOString() }).eq('id', serviceRequest.id)
  }

  // Date confirm
  if (effectiveDate && !isDateConfirmed) {
    const formattedDate = formatDateLabel(effectiveDate)
    const [dateCtx, settings, dateService] = await Promise.all([getDateContext(effectiveDate), getPricingSettings(), findMatchingService(effectiveServiceType)])
    let suffix = ''
    if (dateCtx.isSameDay) suffix += `\n(Urgent fee ${settings.urgent_fee.toLocaleString('en-US')} ks ပါမယ်နော်)`
    if (dateService && (dateCtx.isWeekend || dateCtx.isHoliday)) {
      const rate = effectiveServicePrice(dateService, dateCtx)
      const fees = calculatePrice({servicePrice: rate, dateCtx, pricingSettings: settings, hasExplicitWeekendPrice: dateService.weekend_price != null})
      suffix += `\n(Rate ${rate.toLocaleString('en-US')} ks${fees.holidayFee ? ` + fee ${fees.holidayFee.toLocaleString('en-US')} ks` : ''})`
    }

    if (serviceRequest?.id) {
      await supabaseAdmin.from('service_requests').update({ collected_fields_json: { ...existingFields, date: effectiveDate, date_confirmed: false }, updated_at: new Date().toISOString() }).eq('id', serviceRequest.id)
    }
    return {
      text: `${formattedDate} ဟုတ်ပါသလား?${suffix}`,
      quickReplies: [
        { content_type: 'text', title: 'ဟုတ်ပါတယ်', payload: 'DATE_OK' },
        { content_type: 'text', title: 'မဟုတ်ပါ', payload: 'DATE_REDO' },
      ],
    }
  }

  // Shift
  if (!effectiveShift) {
    const is8hr = is8hrService
    if (is8hr) {
      effectiveShift = 'full_day'
      if (serviceRequest?.id) {
        await supabaseAdmin.from('service_requests').update({ collected_fields_json: { ...existingFields, shift: 'full_day' }, updated_at: new Date().toISOString() }).eq('id', serviceRequest.id)
      }
    } else {
      const shiftBase = `SELECT_SHIFT|${effectiveServiceType}|${effectiveDate}|${effectiveTownship || ''}`
      return {
        text: 'ဘယ်အချိန်ဆိုင်း ရွေးချယ်လိုပါသလဲရှင်?',
        quickReplies: [
          { content_type: 'text', title: 'မနက် (9AM-12PM)', payload: `${shiftBase}|morning` },
          { content_type: 'text', title: 'နေ့ (2PM-5PM)', payload: `${shiftBase}|noon` },
        ],
      }
    }
  }

  // Address
  if (!effectiveTownship) {
    return { text: 'ဘယ်မြို့နယ်မှာ ဝန်ဆောင်မှုယူမလဲရှင်။' }
  }

  if (!effectiveAddress) return { text: ADDRESS_PROMPT }

  if (!isAddrConfirmed) {
    const addressSummary = [effectiveAddress, effectiveTownship, effectiveBusStop || 'မြေပုံ Pin']
      .map((value) => value.trim())
      .filter(Boolean)
      .join('၊ ')
    return {
      text: `လိပ်စာ အချက်အလက် မှန်ပါသလားရှင်?\n${addressSummary}`,
      quickReplies: [
        { content_type: 'text', title: 'ဟုတ်ပါတယ်', payload: 'ADDR_OK' },
        { content_type: 'text', title: 'ပြင်ရိုက်မယ်', payload: 'ADDR_REDO' },
      ],
    }
  }

  // All fields present — validate + confirm card
  const service_type = effectiveServiceType
  const date = effectiveDate!
  const township = effectiveTownship
  const shift = effectiveShift ?? parseStoredShift(existingFields?.shift) ?? 'morning'
  const shiftForOps = shift === 'full_day' ? 'morning' : shift
  const teamSize = effectiveTeamSize

  const service = await findMatchingService(service_type)
  if (!service) {
    return {
      text: `ဆောရီပါ — "${service_type}" ဝန်ဆောင်မှု မတွေ့ပါဘူး။`,
      quickReplies: [
        { content_type: 'text', title: '3hr Standard', payload: 'SELECT_SERVICE|3hr standard' },
        { content_type: 'text', title: '3hr VIP', payload: 'SELECT_SERVICE|3hr vip' },
        { content_type: 'text', title: '8hr Standard', payload: 'SELECT_SERVICE|8hr standard' },
        { content_type: 'text', title: '8hr VIP', payload: 'SELECT_SERVICE|8hr vip' },
      ],
    }
  }

  if (violates48HrRule(date, service.duration_hours)) {
    return { text: TEMPLATES.error48Hr(service.name) }
  }

  const dateCtx = await getDateContext(date)
  const servicePrice = effectiveServicePrice(service, dateCtx)
  const workerCount = await countAvailableWorkers(date, shiftForOps, service.tier)
  if (workerCount === 0) {
    return { text: TEMPLATES.errorNoWorkers(formatDateLabel(date), SHIFT_TIMES[shift]) }
  }

  const pkg = await findActivePackage(customer.id, service.id)
  const priceBreakdown = calculatePrice({ servicePrice, dateCtx, teamSize, pkg, addonsTotal: addonPrice, pricingSettings: await getPricingSettings(), hasExplicitWeekendPrice: service.weekend_price != null })

  const dateLabel = formatDateLabel(date)
  const shiftLabel = SHIFT_TIMES[shift]
  const customerName = (storedCustomerName || customer?.name || 'Customer').trim()
  const showPaymentInfo = !pkg || addonPrice > 0
  const packageLabel = pkg ? `Package ${(pkg.used_sessions ?? 0) + 1}/${pkg.total_sessions}` : undefined

  if (serviceRequest?.id) {
    await supabaseAdmin.from('service_requests').update({
      collected_fields_json: {
        ...existingFields, service_type, team_size: teamSize, date, shift, township,
        bus_stop: effectiveBusStop, address: effectiveAddress, service_id: service.id,
        service_name: service.name, service_price: priceBreakdown.basePrice,
        total_price: priceBreakdown.totalPrice, package_id: pkg?.id ?? null,
        package_total_sessions: pkg?.total_sessions ?? null,
        package_used_sessions: pkg?.used_sessions ?? null, addon_price: addonPrice,
      },
      updated_at: new Date().toISOString(),
    }).eq('id', serviceRequest.id)
  }

  const cardText = await buildConfirmCardText({
    name: customerName, service: service.name, teamSize, date: dateLabel,
    shift: shiftLabel, township, busStop: effectiveBusStop,
    address: String(effectiveAddress ?? ''), servicePrice: priceBreakdown.basePrice,
    urgentFee: priceBreakdown.urgentFee, holidayFee: priceBreakdown.holidayFee,
    addonsTotal: priceBreakdown.addonsTotal, total: priceBreakdown.totalPrice,
    packageLabel, showPaymentInfo,
  })

  let quickReplies: QuickReply[] = []
  const [tools, chemicals, pro] = await Promise.all([resolveAddonByType('tools'), resolveAddonByType('chemicals'), resolveAddonByType('pro_kit')])
  const button = (label: string, price: number, quantity: number, payload: string): QuickReply => {
    const amount = (price * quantity).toLocaleString('en-US')
    const prefix = quantity > 1 ? `${quantity}x ` : ''
    const title = `${prefix}${label} ${amount}`
    return { content_type: 'text', title: title.length <= 20 ? title : `${prefix}${amount}`, payload }
  }
  const addonButtons: QuickReply[] = teamSize >= 2
    ? [...(pro ? [button('Pro', pro.price, 2, 'ADDON_PRO_2'), button('Pro', pro.price, 1, 'ADDON_PRO_1')] : []),
       ...(tools ? [button('Tools', tools.price, 2, 'ADDON_TOOLS_2'), button('Tools', tools.price, 1, 'ADDON_TOOLS_1')] : [])]
    : [...(tools ? [button('Tools', tools.price, 1, 'ADDON_TOOLS')] : []),
       ...(chemicals ? [button('Chem', chemicals.price, 1, 'ADDON_CHEM')] : []),
       ...(pro ? [button('Pro', pro.price, 1, 'ADDON_PRO')] : [])]
  addonButtons.push({ content_type: 'text', title: 'မလိုပါ', payload: 'ADDON_NONE' })
  const actionButtons: QuickReply[] = [
    { content_type: 'text', title: 'အတည်ပြု + ငွေချေမယ်', payload: 'CONFIRM_PAY' },
    { content_type: 'text', title: 'ပယ်ဖျက်', payload: 'CANCEL_BOOKING' },
    { content_type: 'text', title: 'ပြင်ချင်ပါတယ်', payload: 'EDIT_BOOKING' },
  ]

  if (addonLocked) {
    quickReplies = addonPrice > 0
      ? [{ content_type: 'text', title: 'ပစ္စည်း ပြောင်းမယ်', payload: 'ADDON_CHANGE' }, ...actionButtons]
      : actionButtons
  } else {
    quickReplies = [...addonButtons, ...actionButtons]
  }

  return { text: cardText, quickReplies }
}

// ── Shift selection ───────────────────────────────────────────────────────────

async function handleShiftSelection(psid: string, payload: string): Promise<ReplyResult> {
  const [, serviceType, date, township, shiftRaw] = payload.split('|')
  const shift = parseStoredShift(shiftRaw)
  if (!serviceType || !date || !shift) return { text: TEMPLATES.humanHandoff }
  const serviceRequest = await getOrCreateServiceRequest(psid, '')
  const fields = (serviceRequest?.collected_fields_json ?? {}) as Record<string, unknown>
  const teamSize = typeof fields?.team_size === 'number' ? Number(fields.team_size) : 1
  const storedTownship = typeof fields?.township === 'string' ? fields.township.trim() : ''
  const effectiveTownship = township?.trim() || storedTownship
  const mergedFields = { ...fields, shift, ...(effectiveTownship ? { township: effectiveTownship } : {}) }
  if (serviceRequest?.id) {
    await supabaseAdmin
      .from('service_requests')
      .update({ collected_fields_json: mergedFields, updated_at: new Date().toISOString() })
      .eq('id', serviceRequest.id)
  }
  const history = await loadConversationHistory(psid)
  return handleBookingIntent(psid, {
    intent: 'booking',
    service_type: serviceType,
    date,
    shift,
    township: effectiveTownship || undefined,
    team_size: teamSize,
  }, history)
}

// ── Inquiry ───────────────────────────────────────────────────────────────────

async function handleInquiryIntent(): Promise<ReplyResult> {
  const { services, addons } = await fetchPricingData()
  return {
    text: TEMPLATES.priceList({ services, addons, urgentFee: (await getPricingSettings()).urgent_fee }),
    quickReplies: [
      { content_type: 'text', title: '📅 Booking ချင်တယ်', payload: 'SELECT_SERVICE|3hr standard' },
      { content_type: 'text', title: '❓ အခြားမေးမြန်းမည်', payload: 'OTHER_INQUIRY' },
    ],
  }
}

// ── Cancellation ──────────────────────────────────────────────────────────────

async function handleCancellationIntent(psid: string, history: ChatMessage[]): Promise<ReplyResult> {
  const reply = await chat([...history, { role: 'user', content: `ဖျက်ချင်ပါတယ်` }], await liveSystemPrompt())
  return { text: reply }
}

// ── Complaint ─────────────────────────────────────────────────────────────────

async function handleComplaintIntent(psid: string, userMessage: string): Promise<ReplyResult> {
  const customer = await getOrCreateCustomer(psid).catch(() => null)
  let bookingId: string | null = null
  if (customer) {
    const { data: lastBooking } = await supabaseAdmin.from('bookings').select('id').eq('customer_id', customer.id).order('created_at', { ascending: false }).limit(1).maybeSingle()
    bookingId = lastBooking?.id ?? null
  }
  const noteContent = `[PSID:${psid}] ` + (userMessage.trim() ? `Customer complaint/handoff via Messenger: "${userMessage.slice(0, 480)}"` : `Customer triggered handoff (no message text)`)
  await supabaseAdmin.from('booking_notes').insert({ booking_id: bookingId, author: 'ai_agent', content: noteContent })
  return { text: TEMPLATES.complaintAck }
}

// ── Conversation history ──────────────────────────────────────────────────────

async function loadConversationHistory(psid: string): Promise<ChatMessage[]> {
  const { data: messages, error } = await supabaseAdmin
    .from('message_log')
    .select('direction, message_text')
    .or(`sender_id.eq.${psid},recipient_id.eq.${psid}`)
    .eq('channel', 'messenger')
    .gte('created_at', historyStart())
    .order('created_at', { ascending: false })
    .limit(HISTORY_WINDOW)

  if (error || !messages?.length) return []
  return draftHistory(messages.reverse().filter((m) => m?.message_text).map((m) => ({
    role: m?.direction === 'inbound' ? 'user' : 'assistant',
    content: m?.message_text!,
  })))
}

// ── Logging ───────────────────────────────────────────────────────────────────

async function logMessage(entry: InsertMessageLog): Promise<void> {
  const { error } = await supabaseAdmin.from('message_log').insert(entry)
  if (error) console.error('[Messenger] Failed to log message:', error.message)
}

// ── Date formatting ───────────────────────────────────────────────────────────

function formatDateLabel(iso: string): string {
  const d = new Date(iso + 'T00:00:00')
  const datePart = d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
  const weekday = d.toLocaleDateString('en-US', { weekday: 'long' })
  return `${datePart} (${weekday})`
}
