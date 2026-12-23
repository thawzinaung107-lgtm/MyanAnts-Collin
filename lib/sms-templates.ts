import { formatMMK } from '@/lib/admin-formatters'

export type AddonSummary = { addon_name: string; quantity: number }

function normalizeAddonName(rawName: string): string {
  const name = (rawName ?? '').toLowerCase()
  if (name.includes('full pro-kit')) return 'Chemical နဲ့ သန့်ရှင်းရေးပစ္စည်း'
  if (name.includes('chemicals kit')) return 'Chemical'
  if (name.includes('tools kit')) return 'သန့်ရှင်းရေးပစ္စည်း'
  return rawName
}

function aggregateAddonNames(addons: AddonSummary[]): Array<{ name: string; count: number }> {
  const map = new Map<string, number>()
  for (const addon of addons ?? []) {
    const normalized = normalizeAddonName(addon?.addon_name ?? '').trim()
    if (!normalized) continue
    const qty = Number(addon?.quantity ?? 1) || 1
    map.set(normalized, (map.get(normalized) ?? 0) + Math.max(1, qty))
  }
  return Array.from(map.entries()).map(([name, count]) => ({ name, count }))
}

function renderAddonLines(addons: AddonSummary[], mode: 'worker' | 'customer'): string {
  const rows = aggregateAddonNames(addons)
  if (!rows.length) return ''

  const suffix = mode === 'worker' ? '\n   ယူသွားရန်' : '\n   ပါဝင်ပါမည်'
  const lines = rows.map(({ name, count }, idx) => {
    const qtyText = count > 1 ? ` x${count}` : ''
    const prefix = idx === 0 ? '📦' : '   📦'
    return `${prefix} ${name}${qtyText} ${suffix}`
  })
  return lines.join('\n')
}

export function renderWorkerSMS(input: {
  order_number: string
  service_date_display: string
  service_tier_display: string
  addons: AddonSummary[]
  customer_name: string
  customer_phone: string
  address: string
}): string {
  const addonLine = renderAddonLines(input.addons, 'worker')
  const addonBlock = addonLine ? `${addonLine}\n\n` : ''

  return `မြန်အံ့ · Since 2017
━━━━━━━━━━━━
Order #${input.order_number}

📅 ${input.service_date_display}
🏷 ${input.service_tier_display}
${addonBlock}Customer အမည်: ${input.customer_name}
ဖုန်း: ${input.customer_phone}

လိပ်စာ:
${input.address}

အကောင်းဆုံးဝန်ဆောင်မှု 
ဖြစ်အောင်လုပ်ပေးခဲ့ပါ 🙏`
}

export function renderCustomerSMS(input: {
  order_number: string
  service_date_display: string
  service_tier_display: string
  addons: AddonSummary[]
  worker_name: string
  ops_contact_1: string
  ops_contact_2: string
  cancel_fee_amount: number
}): string {
  const addonLine = renderAddonLines(input.addons, 'customer')
  const addonBlock = addonLine ? `${addonLine}\n\n` : ''

  return `မြန်အံ့ · Since 2017
━━━━━━━━━━━━
Order #${input.order_number} အတည်ပြုပြီ

📅 ${input.service_date_display}
🏷 ${input.service_tier_display}
👤 အကူ: ${input.worker_name}
${addonBlock}⚠ တန်ဖိုးကြီးပစ္စည်းများ 
စနစ်တကျ သိမ်းထားပေးပါ။

ဆက်သွယ်ရန်: ${input.ops_contact_1}, ${input.ops_contact_2}

⏱ Cancel fee ${formatMMK(input.cancel_fee_amount)}။
ရုံးချိန်အတွင်း 1 ရက်ကြိုအသိပေးရန်။`
}

export interface SurveySMSInput {
  order_number: string
  worker_name: string
}

export function renderSurveySMS(input: SurveySMSInput): string {
  return `မြန်အံ့ · Since 2017
━━━━━━━━━━━━
Order #${input.order_number} ပြီးဆုံးပြီ

မြန်အံ့ဝန်ဆောင်မှုကို 
အသုံးပြုလို့ ကျေးဇူးတင်ပါတယ်ရှင့် 🙏

အကူ ${input.worker_name} ရဲ့ 
ဝန်ဆောင်မှုကို ၁-၅ ★ 
ပေးစေချင်ပါတယ်:

https://review.myanants.com/${input.order_number}

10 စက္ကန့် ကြာပါတယ်`
}

/**
 * Render Survey SMS V4 template
 * @param input booking + worker + token data
 * @returns SMS text ready for clipboard copy
 */
export function renderOrderFeedbackSMS(input: {
  booking_number: string
  worker_name: string
  token: string
}): string {
  return `မြန်အံ့ · Since 2017
━━━━━━━━━━━━
Order #${input.booking_number} ပြီးဆုံးပြီ

မြန်အံ့ဝန်ဆောင်မှုကို
အသုံးပြုလို့ ကျေးဇူးတင်ပါတယ်ရှင့် 🙏

အကူ ${input.worker_name} ရဲ့
ဝန်ဆောင်မှုကို ၁-၅ ★
ပေးစေချင်ပါတယ်:

https://agent.myanants.com/r/${input.token}

10 စက္ကန့် ကြာပါတယ်`
}
