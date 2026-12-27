import type { PaymentSetting } from '@/lib/payment-settings'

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
