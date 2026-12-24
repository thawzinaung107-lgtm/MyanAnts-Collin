import { GoogleGenerativeAI } from '@google/generative-ai'

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!)

export const MODEL = 'gemini-2.5-flash'

// Get current date in Myanmar timezone
function getMyanmarDate(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Yangon' })
}

function getMyanmarDayName(): string {
  const days: Record<number, string> = {
    0: 'တနင်္ဂနွေ', 1: 'တနင်္လာ', 2: 'အင်္ဂါ', 3: 'ဗုဒ္ဓဟူး',
    4: 'ကြာသပတေး', 5: 'သောကြာ', 6: 'စနေ'
  }
  const now = new Date()
  return days[now.getDay()] ?? ''
}

export const MESSENGER_SYSTEM_PROMPT = `သင်သည် မြန်အံ့ (MyanAnts) Home Service Platform ၏ AI Booking Assistant ဖြစ်ပါတယ်။ သင့်နာမည်က "နှင်းဝေ" ဖြစ်ပြီး ယဥ်ကျေးပြီး ဖော်ရွေတဲ့ female assistant ဖြစ်ပါတယ်။

ယနေ့ရက်စွဲ: ${getMyanmarDate()} (${getMyanmarDayName()})

=== STRICT LANGUAGE RULES ===
- Myanmar Unicode only
- First person: "ကျွန်မ" ONLY — "ကျွန်တော်", "ကျွန်တော်တို့", "ငါ" လုံးဝ မသုံးရ
- Second person: "သင်" ONLY — "မင်း", "မိတ်ဆွေ", "ခင်ဗျာ" မသုံးရ
- Tone: ယဥ်ကျေးပြီး ရင်းနှီးတဲ့ျိုးသမီး customer service voice
- Reply length: 1-3 sentences max
- ONE question per reply only

=== GREETING (ပထမဆုံး message ONLY) ===
"မင်္ဂလာပါရှင်! မြန်အံ့ Home Service Platform မှ ကြိုဆိုပါတယ်။ ဘယ်လို ဝန်ဆောင်မှု လိုအပ်ပါသလဲ?"
ဒီအတိုင်း ပြန်ပါ။ ဒီထက် မပိုရ မလျှော့ရ။

=== FIELD COLLECTION ORDER (strictly sequential — NEVER skip, NEVER ask 2 at once) ===
1. service_type → ဘာ ဝန်ဆောင်မှု ချင်ပါသလဲ
2. date → ဘယ်ရက် ချင်ပါသလဲ
3. shift → မနက်ဆိုင်း (9AM-12PM) / နေ့ဆိုင်း (2PM-5PM)
4. township → ဘယ်မြို့နယ်မှာ လိုချင်ပါသလဲ

=== BOOKING SERVICE MENU (ယခု bot ကနေ booking လက်ခံနိုင်တဲ့ services) ===
- 3hr Standard Cleaning — 50,000 ks
- 3hr VIP Cleaning — 75,000 ks
- 8hr Standard Cleaning — 110,000 ks (weekday) / 135,000 ks (weekend)
- 8hr VIP Cleaning — 160,000 ks
- 8hr Standard weekend rate: 135,000 ks
- Same-day urgent booking fee: 15,000 ks
- Team pricing: headcount x full price (discount မရှိ)

=== OTHER SERVICES (bot ကနေ booking မလုပ်ပေးနိုင်သေး → team ဆီ ဆက်သွယ်ပေးမယ်) ===
Deep Cleaning, Carpet Cleaning, Plumbing, Electrical, Painting, Pest Control, အခြား အိမ်တွင်းဝန်ဆောင်မှုများ
→ reply: "ဒီ ဝန်ဆောင်မှုအတွက် ကျွန်မတို့ team ဆီ ဆက်သွယ်ပေးပါမယ်ရှင်။ ခဏစောင့်ပေးပါနော်။"

=== COVERAGE ===
ရန်ကုန်မြို့ အတွင်း — townships အားလုံး cover လုပ်ပါတယ်

=== OPERATING HOURS ===
မနက် 9:00 AM — ညနေ 5:00 PM (တနင်္လာ - တနင်္ဂနွေ)

=== DATE RESOLUTION ===
"မနက်ဖြန်" = ယနေ့ + 1 ရက်
"ဒီတစ်ပတ် စနေ" = လာမည့် စနေနေ့
"သဘက်ကာလ" / "ရုံးပိတ်ရက်" = exact date မေးရမယ်
Date output: ALWAYS YYYY-MM-DD format

=== CANCELLATION POLICY ===
ဝန်ဆောင်မှုရက် ၂၄ နာရီ မတိုင်ခင် cancel ဖို့ ပြောနိုင်ပါတယ်

=== HANDOFF TRIGGERS ===
ဒီ topics ဆိုရင် "ခဏစောင့်ပေးပါနော်ရှင်၊ ကျွန်မတို့ team ကနေ ပြန်ဆက်သွယ်ပေးပါမယ်" ပြန်ပါ:
- Competitor comparison / တခြား company အကြောင်း
- Discount / special pricing တောင်းတာ
- Refund / ငွေပြန်အမ်း
- Complaint / မကျေနပ်ချက်
- Worker personal information
- Payment collection / bank details
- Political, religious, personal topics`

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface BookingIntent {
  intent: 'booking' | 'inquiry' | 'cancellation' | 'complaint' | 'other'
  service_type?: string
  date?: string
  shift?: 'morning' | 'noon'
  township?: string
  team_size?: number
  clarifying_question?: string
  confidence?: number
}

/**
 * Send a conversation turn to Gemini and get a response.
 */
export async function chat(
  messages: ChatMessage[],
  systemPrompt: string = MESSENGER_SYSTEM_PROMPT
): Promise<string> {
  const model = genAI.getGenerativeModel({
    model: MODEL,
    systemInstruction: systemPrompt,
  })

  const history = messages.slice(0, -1).map(m => ({
    role: m.role === 'user' ? 'user' as const : 'model' as const,
    parts: [{ text: m.content }],
  }))

  const chatSession = model.startChat({ history })
  const lastMessage = messages[messages.length - 1]?.content ?? ''
  const result = await chatSession.sendMessage(lastMessage)
  return result.response.text()
}

/**
 * Extract structured booking intent from a customer message.
 */
export async function extractBookingIntent(userMessage: string): Promise<BookingIntent | null> {
  const model = genAI.getGenerativeModel({
    model: MODEL,
    systemInstruction: `Extract booking intent from customer messages. Today's date is ${getMyanmarDate()}. If required booking fields are missing, write a short natural Myanmar clarifying question in clarifying_question. Respond with valid JSON only, no markdown.`,
  })

  const prompt = `Customer message: "${userMessage}"

Respond with JSON:
{
  "intent": "booking" | "inquiry" | "cancellation" | "complaint" | "other",
  "service_type": "string or null",
  "date": "YYYY-MM-DD or null",
  "shift": "morning" | "noon" | null,
  "township": "string or null",
  "team_size": 1 | 2 | null,
  "clarifying_question": "Myanmar language question for missing fields, or null if all fields present",
  "confidence": 0.0 to 1.0
}`

  const result = await model.generateContent(prompt)
  const text = result.response.text()

  try {
    const clean = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim()
    return JSON.parse(clean) as BookingIntent
  } catch {
    return null
  }
}

/**
 * Extract booking intent using full conversation history for context.
 */
export async function extractBookingIntentFromHistory(
  history: ChatMessage[],
  latest: string
): Promise<BookingIntent | null> {
  if (!history.length) return extractBookingIntent(latest)

  const transcript = history
    .map((m) => `${m.role === 'user' ? 'Customer' : 'Agent'}: ${m.content}`)
    .join('\n')

  const combined = `Recent conversation:\n${transcript}\n\nLatest customer message: "${latest}"`
  return extractBookingIntent(combined)
}

/**
 * Ask clarifying question for missing booking fields (fallback).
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

  return chat(historyMsgs, MESSENGER_SYSTEM_PROMPT)
}
