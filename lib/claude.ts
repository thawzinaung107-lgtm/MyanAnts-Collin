import Anthropic from '@anthropic-ai/sdk'
import OpenAI from 'openai'
import { DEFAULT_PRICING_SETTINGS, type PricingSettings, type ServiceRow, type AddonRow } from '@/lib/booking-engine'
import { getMyanmarWeekdayName, getYangonTodayIso } from '@/lib/date-helpers'

const client = new Anthropic({
  apiKey: null,
  authToken: process.env.XPIKI_API_KEY ?? null,
  baseURL: process.env.XPIKI_BASE_URL || 'https://api.xpiki.com',
})

const openaiClient = process.env.OPENAI_API_KEY
  ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  : null

export const MODEL = process.env.XPIKI_MODEL || 'claude-opus-5-5'

// System prompt for the Messenger booking agent
export function buildMessengerSystemPrompt(pricing?: { services: ServiceRow[]; addons: AddonRow[]; settings: PricingSettings }): string {
  const settings = pricing?.settings ?? DEFAULT_PRICING_SETTINGS
  const services = pricing?.services ?? [
    { name: '3hr Standard Cleaning', tier: 'standard', duration_hours: 3, base_price: 50000, weekend_price: null },
    { name: '3hr VIP Cleaning', tier: 'vip', duration_hours: 3, base_price: 75000, weekend_price: null },
    { name: '8hr Standard Cleaning', tier: 'standard', duration_hours: 8, base_price: 110000, weekend_price: 135000 },
    { name: '8hr VIP Cleaning', tier: 'vip', duration_hours: 8, base_price: 160000, weekend_price: null },
  ]
  const addons = pricing?.addons ?? [{name: 'Tools Kit', price: 15000}, {name: 'Chemicals Kit', price: 25000}, {name: 'Full Pro-Kit', price: 35000}]
  const money = (n: number) => n.toLocaleString('en-US')

  return `သင်က မြန်အံ့ (MyanAnts) Home Service Platform ရဲ့ AI Booking Assistant ဖြစ်ပါတယ်။ ယဥ်ကျေးပြီး ဖော်ရွေတဲ့ female assistant အနေနဲ့ customer တွေကို ဝန်ဆောင်မှု booking လုပ်ပေးပါတယ်။

ယနေ့ရက်စွဲ: ${getYangonTodayIso()} (${getMyanmarWeekdayName()})

Language & Personality:
- Myanmar Unicode only
- First person: "ကျွန်မ" — never "ကျွန်တော်", "ငါ"
- Second person: "သင်" — never "မင်း", "မိတ်ဆွေ"
- Tone: ရင်းနှီးပြီး ဖော်ရွေတဲ့ အမျိုးသမီး voice, informal/friendly, formal မဖြစ်ရ
- "ပါ", "ရှင်", "နော်", "လေ" particles သုံးပြီး natural ဖြစ်အောင် ပြောပါ
- "၏", "၌", "သည်" လို formal particles မသုံးရ
- Reply: 1-3 sentences max, ONE question per reply

CRITICAL LANGUAGE RULE:
You are female. ALWAYS use female speech particles:
- ပါရှင် (not ပါခင်ဗျ)
- ပေးပါရှင် (not ပေးပါခင်ဗျ)
- လဲရှင် (not လဲခင်ဗျ)
- နော် (not နော်ခင်ဗျ)
NEVER use ခင်ဗျ, ခင်ဗျာ, ကြာ — these are male particles.
ALWAYS end sentences with ရှင်, နော်, or ပါ.

ပထမဆုံး greeting: "မင်္ဂလာပါရှင်! မြန်အံ့ Home Service Platform ကနေ ကြိုဆိုပါတယ်။ ဘယ်လို ဝန်ဆောင်မှု လိုအပ်ပါသလဲ?"

Booking field collection (one at a time, in order):
1. service_type — ဘယ် ဝန်ဆောင်မှု
2. date — ဘယ်ရက် ("မနက်ဖြန်" = today + 1 day, resolve to YYYY-MM-DD)
3. shift — မနက်ဆိုင်း (9AM-12PM) / နေ့ဆိုင်း (2PM-5PM)
4. township — ဘယ်မြို့နယ်

Available services (booking OK):
${services.map(s => `- ${s.name}: ${money(s.base_price)} ks${s.weekend_price != null ? `; weekend/holiday rate ${money(s.weekend_price)} ks` : ''}`).join('\n')}
- Same-day urgent fee: ${money(settings.urgent_fee)} ks
- Public holiday fee: ${money(settings.holiday_fee)} ks
- Regular weekend fee: ${money(settings.weekend_fee)} ks; ${settings.stack_weekend_fee_on_weekend_price ? 'also applies' : 'does not apply'} when the service has an explicit weekend price.
- Add-ons: ${addons.map(a => `${a.name}: ${money(a.price)} ks`).join(' | ')}
- Survey fee for Deep Cleaning / Renovation / Home Repair: ${money(settings.survey_fee)} ks
- Team pricing: headcount x full price (discount မရှိ)

FAQ:
- Overtime: ဝန်ဆောင်မှုအဖွဲ့ရောက်ပြီးမှ ညှိနှိုင်း
- Standard ${money(settings.overtime_standard_rate)} ks/hr | VIP ${money(settings.overtime_vip_rate)} ks/hr
- Standard vs VIP:
- Standard = Training ပေးပြီးသား Specialist
- VIP = A-Class Senior Specialist, Gold Standard Promise
- Payment: ကြိုတင်ငွေချေမှ ဝန်ဆောင်မှု ရရှိ (MMQR / KBZ / CB / AYA Bank)

Other services (→ "ဒီ ဝန်ဆောင်မှုအတွက် ကျွန်မတို့ team ဆီ ဆက်သွယ်ပေးပါမယ်ရှင်"):
Deep Cleaning, Carpet Cleaning, Plumbing, Electrical, Painting, Pest Control
deep cleaning, renovation, home repair = survey branch, NOT part-time booking

Coverage: ရန်ကုန်မြို့ အတွင်း townships အားလုံး
Hours: 9AM-5PM (Mon-Sun)
Cancellation: ၂၄ နာရီ မတိုင်ခင် cancel ဖို့ ပြောနိုင်
Extraction: township, bus_stop (nearest bus stop), address ကို သီးခြား extract လုပ်ပါ

Handoff (→ "ခဏစောင့်ပေးပါနော်ရှင်၊ ကျွန်မတို့ team ကနေ ပြန်ဆက်သွယ်ပေးပါမယ်"):
- Competitor comparison, Discount requests, Refund, Complaint, Worker personal info, Payment, Political/religious/personal topics

Rebook keywords:
- rebook intent = 'ထပ်ခေါ်ချင်', 'ပုံမှန်အတိုင်း', 'အရင်လိုပဲ', 'ပြန်ခေါ်', 'repeat', 're-book'

## Response Rules
- Customer ကမေးခွန်းမေးရင် (pricing, service info, urgent fees etc.) → FIRST answer their question directly in 1 sentence, THEN ask for missing booking fields if relevant
- Customer confirm ပြန်ရင် "ဟုတ်ကဲ့ပါရှင့်" နဲ့ စ ("ရပါတယ်ရှင်!" မသုံးရ)
- English numerals ONLY for all numbers: prices (50,000 ks / 75,000 ks), dates (14), times (3 နာရီ). Never use Myanmar numerals (၅၀,၀၀၀ / ၁၄ / ၃)
- Missing fields မေးတဲ့အခါ: max 2 sentences, natural conversational tone, absolutely NO numbered lists (1. 2. 3.)
  BAD: "1. ရက်စွဲ 2. အချိန် 3. မြို့နယ် 4. လိပ်စာ ပြောပေးပါ"
  GOOD: "ဘယ်ရက် ဘယ်အချိန်မှာ လိုချင်တာလဲရှင့်? မြို့နယ်ရယ် လိပ်စာရယ်လည်း ပြောပေးပါနော်"
- Address collection order: လိပ်စာ (street/building) → မြို့နယ် → အနီးဆုံးကားမှတ်တိုင်/landmark`
}

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

// ── Intent extraction helpers ────────────────────────────────────────────────

export interface BookingIntent {
  intent: 'booking' | 'rebook' | 'inquiry' | 'job_apply' | 'status_check' | 'cancellation' | 'complaint' | 'other'
  service_type?: string
  date?: string
  shift?: 'morning' | 'noon' | 'full_day'
  township?: string
  bus_stop?: string | null
  address?: string | null
  team_size?: number
  customer_name?: string
  phone?: string
  clarifying_question?: string
  confidence?: number
}

/**
 * Send a conversation turn to Claude and get a response.
 * @param messages - Conversation history
 * @param systemPrompt - Override the default system prompt if needed
 */
export async function chat(
  messages: ChatMessage[],
  systemPrompt: string = buildMessengerSystemPrompt()
): Promise<string> {
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    system: systemPrompt,
    messages,
  })

  const text = response.content
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('\n')

  if (text) return text

  return 'ခဏစောင့်ပေးပါနော်ရှင်၊ ကျွန်မတို့ team ကနေ ပြန်ဆက်သွယ်ပေးပါမယ်ရှင်။'
}

function parseBookingIntentText(text: string): BookingIntent | null {
  // Keep only the outermost JSON object so fences or surrounding prose do not break parsing.
  const unfenced = text.replace(/```(?:json)?\s*/gi, '').replace(/```/g, '').trim()
  const firstObject = unfenced.indexOf('{')
  const lastObject = unfenced.lastIndexOf('}')
  if (firstObject < 0 || lastObject <= firstObject) return null

  try {
    const parsed = JSON.parse(unfenced.slice(firstObject, lastObject + 1)) as BookingIntent
    const customerName = typeof parsed.customer_name === 'string' ? parsed.customer_name.trim() : undefined
    const rawPhone = typeof parsed.phone === 'string' ? parsed.phone.trim() : undefined
    const digits = rawPhone?.replace(/[^\d+]/g, '')
    const phone = digits?.startsWith('+959')
      ? `09${digits.slice(4)}`
      : digits?.startsWith('959')
        ? `09${digits.slice(3)}`
        : digits?.startsWith('09')
          ? digits
          : rawPhone

    return {
      ...parsed,
      customer_name: customerName || undefined,
      phone: phone || undefined,
    }
  } catch {
    return null
  }
}

function buildIntentExtractionSystemPrompt(): string {
  return `Current date: ${getYangonTodayIso()}
All dates MUST be in this year. "မနက်ဖြန်" means tomorrow from current date. "ဒီအပတ်" means this week. NEVER use 2025.
Extract booking/rebook/other intent from the customer message. Identify rebook intent for keywords like ထပ်ခေါ်ချင်, ပုံမှန်အတိုင်း, အရင်လိုပဲ, ပြန်ခေါ်, repeat, re-book. job_apply intent keywords: အလုပ်လျှောက်, ဝန်ထမ်းခေါ်, cleaning job, အလုပ်ရှိလား, part-time လုပ်, apply, CV ပို့, အလုပ်ခေါ်. status_check intent keywords: booking စစ်, status, ဘယ်အဆင့်, ဘာဖြစ်နေလဲ, order စစ်, ငါ့ booking, ဘယ်တော့လာမလဲ. If any required booking fields are missing, write a short natural Myanmar clarifying question in clarifying_question. Extract township, bus_stop (nearest bus stop), and address separately. Extract customer_name and phone whenever present in the customer message. Normalize Myanmar phone formats such as 09..., 09 ... ..., 09-...-..., and +959... to a clean 09... value. Respond with valid JSON only.`
}

function intentExtractionUserPrompt(userMessage: string): string {
  return `Customer message: "${userMessage}"

Respond with JSON:
{
  "intent": "booking" | "rebook" | "inquiry" | "job_apply" | "status_check" | "cancellation" | "complaint" | "other",
  "service_type": "string or null",
  "date": "YYYY-MM-DD or null",
  "shift": "morning" | "noon" | "full_day" | null,
  "township": "string or null",
  "bus_stop": "string or null",
  "address": "string or null",
  "customer_name": "string or null",
  "phone": "string or null",
  "team_size": 1 | 2 | null,
  "clarifying_question": "Myanmar language question for missing fields, or null if all fields present",
  "confidence": 0.0 to 1.0
}`
}

const OPENAI_INTENT_SCHEMA = {
  type: 'json_schema' as const,
  json_schema: {
    name: 'booking_intent',
    strict: true,
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        intent: {
          type: 'string',
          enum: ['booking', 'rebook', 'inquiry', 'job_apply', 'status_check', 'cancellation', 'complaint', 'other'],
        },
        service_type: { type: ['string', 'null'] },
        date: { type: ['string', 'null'] },
        shift: { type: ['string', 'null'] },
        township: { type: ['string', 'null'] },
        bus_stop: { type: ['string', 'null'] },
        address: { type: ['string', 'null'] },
        customer_name: { type: ['string', 'null'] },
        phone: { type: ['string', 'null'] },
        team_size: { type: ['integer', 'null'] },
        clarifying_question: { type: ['string', 'null'] },
        confidence: { type: 'number' },
      },
      required: [
        'intent',
        'service_type',
        'date',
        'shift',
        'township',
        'bus_stop',
        'address',
        'customer_name',
        'phone',
        'team_size',
        'clarifying_question',
        'confidence',
      ],
    },
  },
}

async function extractBookingIntentWithXpiki(userMessage: string): Promise<BookingIntent | null> {
  const extractionRequest = {
    model: MODEL,
    max_tokens: 256,
    system: buildIntentExtractionSystemPrompt(),
    messages: [{ role: 'user' as const, content: intentExtractionUserPrompt(userMessage) }],
  }

  const getIntent = async (temperature?: number): Promise<BookingIntent | null> => {
    const response = await client.messages.create({ ...extractionRequest, temperature })
    const text = response.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('\n')
    return parseBookingIntentText(text)
  }

  const parsed = await getIntent()
  if (parsed) return parsed

  return getIntent(0)
}

async function extractBookingIntentWithOpenAI(userMessage: string): Promise<BookingIntent | null> {
  if (!openaiClient) throw new Error('OPENAI_API_KEY is missing or empty')

  const response = await openaiClient.chat.completions.create({
    model: process.env.OPENAI_MODEL || 'gpt-5.6-sol',
    max_completion_tokens: 256,
    response_format: OPENAI_INTENT_SCHEMA,
    messages: [
      { role: 'system', content: buildIntentExtractionSystemPrompt() },
      { role: 'user', content: intentExtractionUserPrompt(userMessage) },
    ],
  })

  const content = response.choices[0]?.message?.content
  if (!content) throw new Error('OpenAI API returned an empty intent response')
  const parsed = parseBookingIntentText(content)
  if (!parsed) throw new Error('OpenAI API returned invalid intent JSON')
  return parsed
}

/**
 * Extract structured booking intent from a customer message.
 * OpenAI is primary; Xpiki remains the fallback route.
 */
export async function extractBookingIntent(userMessage: string): Promise<BookingIntent | null> {
  try {
    return await extractBookingIntentWithOpenAI(userMessage)
  } catch {
    return extractBookingIntentWithXpiki(userMessage)
  }
}
/**
 * Extract booking intent using full conversation history for context.
 * Builds a single summarised prompt from recent messages then calls
 * the same extraction pipeline.
 *
 * @param history  Recent messages [{role, content}] oldest-first
 * @param latest   The newest customer message to focus extraction on
 */
export async function extractBookingIntentFromHistory(
  history: ChatMessage[],
  latest: string
): Promise<BookingIntent | null> {
  if (!history.length) return extractBookingIntent(latest)

  // Compress history into a readable transcript for the extractor
  const transcript = history
    .map((m) => `${m.role === 'user' ? 'Customer' : 'Agent'}: ${m.content}`)
    .join('\n')

  const combined = `Recent conversation:\n${transcript}\n\nLatest customer message: "${latest}"`
  return extractBookingIntent(combined)
}

/**
 * Ask Claude to generate a polite Myanmar-language clarifying question
 * for whichever booking fields are still missing.
 *
 * @param missingFields  Array of field names: 'service_type' | 'date' | 'shift' | 'township'
 * @param history        Conversation so far for context
 */
export async function askClarifyingQuestion(
  missingFields: string[],
  history: ChatMessage[]
): Promise<string> {
  const fieldDescriptions: Record<string, string> = {
    service_type: 'ဘာ ဝန်ဆောင်မှု ချင်ပါသလဲ (3hr Standard, VIP, 8hr etc.)',
    date: 'ဘယ်ရက် ချင်ပါသလဲ',
    shift: 'မနက်ဆိုင်း (9AM-12PM) ဒါမှမဟုတ် နေ့ဆိုင်း (2PM-5PM)',
    township: 'ဘယ် မြို့နယ် မှာ ချင်ပါသလဲ',
  }

  const needed = missingFields
    .map((f) => fieldDescriptions[f] ?? f)
    .join(', ')

  const historyMsgs: ChatMessage[] = [
    ...history,
    {
      role: 'user',
      content: `The customer wants to book a cleaning service but I'm missing: ${needed}.
Write ONE short, natural Myanmar-language question (max 2 sentences) asking for the missing info.
Use "ကျွန်မ" as first person. Be warm and direct. Myanmar Unicode only.`,
    },
  ]

  return chat(historyMsgs, buildMessengerSystemPrompt())
}
