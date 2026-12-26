import { PAYMENT_DETAILS, type PaymentChoice } from '@/lib/payment-info'
import { supabaseRead } from '@/lib/supabase'

export type PaymentMethod = Exclude<PaymentChoice, 'Cash'>

export type PaymentSetting = {
  method: PaymentMethod
  displayName: string
  accountNumber: string | null
  enabled: boolean
}

export const PAYMENT_METHODS: PaymentMethod[] = Object.keys(PAYMENT_DETAILS) as PaymentMethod[]

function fallbackParts(method: PaymentMethod): Pick<PaymentSetting, 'displayName' | 'accountNumber'> {
  const detail = PAYMENT_DETAILS[method]
  if (method === 'MMQR') {
    return { displayName: detail.replace(/^📱 MMQR:\s*/, ''), accountNumber: null }
  }
  const plain = detail.replace(/^🏦\s*/, '')
  const separator = plain.lastIndexOf(':')
  return {
    displayName: separator >= 0 ? plain.slice(0, separator).trim() : plain,
    accountNumber: separator >= 0 ? plain.slice(separator + 1).trim() : null,
  }
}

export const DEFAULT_PAYMENT_SETTINGS: PaymentSetting[] = PAYMENT_METHODS.map((method) => ({
  method,
  ...fallbackParts(method),
  enabled: true,
}))

const ACCOUNT_RULES: Record<Exclude<PaymentMethod, 'MMQR'>, { min: number; max: number }> = {
  KBZ: { min: 10, max: 20 },
  CB: { min: 10, max: 20 },
  AYA: { min: 10, max: 15 },
}

export type PaymentSettingsInput = {
  method: PaymentMethod
  displayName: string
  accountNumber: string
  enabled: boolean
}

export function validatePaymentSetting(input: PaymentSettingsInput): string | null {
  if (!PAYMENT_METHODS.includes(input.method)) return 'ငွေပေးချေနည်း မမှန်ကန်ပါ'

  const displayName = input.displayName?.trim() ?? ''
  if (!displayName || displayName.length > 120) {
    return `${input.method} အမည်ကို ဖြည့်ပြီး အများဆုံး ၁၂၀ လုံးအတွင်း ထည့်ပါ`
  }

  if (input.method === 'MMQR') return null

  const accountNumber = input.accountNumber?.trim() ?? ''
  const rule = ACCOUNT_RULES[input.method]
  if (!/^\d+$/.test(accountNumber)) {
    return `${input.method} account number သည် ဂဏန်းများသာ ဖြစ်ရပါမည်`
  }
  if (accountNumber.length < rule.min || accountNumber.length > rule.max) {
    return `${input.method} account number သည် ${rule.min}-${rule.max} ဂဏန်းအတွင်း ဖြစ်ရပါမည်`
  }
  return null
}

export function validatePaymentSettings(inputs: PaymentSettingsInput[]): string | null {
  if (inputs.length !== PAYMENT_METHODS.length || new Set(inputs.map((row) => row.method)).size !== PAYMENT_METHODS.length) {
    return 'ငွေပေးချေနည်း အချက်အလက် မပြည့်စုံပါ'
  }
  for (const input of inputs) {
    const error = validatePaymentSetting(input)
    if (error) return error
  }
  return null
}

function fallbackFor(method: PaymentMethod): PaymentSetting {
  return DEFAULT_PAYMENT_SETTINGS.find((row) => row.method === method) ?? {
    method,
    ...fallbackParts(method),
    enabled: true,
  }
}

function normalizeRow(method: PaymentMethod, row: Record<string, unknown> | undefined): PaymentSetting {
  const fallback = fallbackFor(method)
  const displayName = typeof row?.display_name === 'string' && row.display_name.trim()
    ? row.display_name.trim()
    : fallback.displayName
  const accountNumber = method === 'MMQR'
    ? null
    : typeof row?.account_number === 'string' && /^\d+$/.test(row.account_number.trim())
      ? row.account_number.trim()
      : fallback.accountNumber
  return {
    method,
    displayName,
    accountNumber,
    enabled: typeof row?.enabled === 'boolean' ? row.enabled : fallback.enabled,
  }
}

/** Read payment settings without allowing a missing or broken table to affect a customer flow. */
export async function getPaymentSettings(): Promise<PaymentSetting[]> {
  try {
    const { data, error } = await supabaseRead
      .from('payment_settings')
      .select('method, display_name, account_number, enabled')

    if (error) {
      console.error('[payment-settings] Read failed:', error.message)
      return DEFAULT_PAYMENT_SETTINGS
    }

    const rows = Array.isArray(data) ? data as Array<Record<string, unknown>> : []
    return PAYMENT_METHODS.map((method) =>
      normalizeRow(method, rows.find((row) => row?.method === method))
    )
  } catch (error) {
    console.error('[payment-settings] Read exception:', error instanceof Error ? error.message : error)
    return DEFAULT_PAYMENT_SETTINGS
  }
}

export function formatPaymentDetail(setting: PaymentSetting): string {
  if (setting.method === 'MMQR') return `📱 MMQR: ${setting.displayName}`
  return `🏦 ${setting.displayName}: ${setting.accountNumber ?? ''}`
}

export function paymentInfoLinesFromSettings(settings: PaymentSetting[]): string[] {
  return [
    'ငွေချေရန်:',
    ...settings.filter((setting) => setting.enabled).map(formatPaymentDetail),
    '',
    'ကြိုတင်ငွေချေမှ ဝန်ဆောင်မှု ရရှိမှာ ဖြစ်ပါတယ်',
  ]
}

export async function getPaymentInfoLines(): Promise<string[]> {
  return paymentInfoLinesFromSettings(await getPaymentSettings())
}

export async function getEnabledPaymentChoices(): Promise<PaymentChoice[]> {
  const settings = await getPaymentSettings()
  return [
    ...settings.filter((setting) => setting.enabled).map((setting) => setting.method),
    'Cash',
  ]
}

export async function getPaymentSettingMap(): Promise<Record<PaymentMethod, PaymentSetting>> {
  const settings = await getPaymentSettings()
  return Object.fromEntries(settings.map((setting) => [setting.method, setting])) as Record<PaymentMethod, PaymentSetting>
}
