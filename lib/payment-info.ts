/** Keep account details in one place for Messenger and Telegram. */
export const PAYMENT_DETAILS = {
  MMQR: '📱 MMQR: MyanAnts Ygn (အသုံးအများဆုံး - Pay အားလုံးရ)',
  KBZ: '🏦 KBZ Bank: 23151123900067901',
  CB: '🏦 CB Bank: 0050600900026328',
  AYA: '🏦 AYA Bank: 40037925406',
} as const
export type PaymentChoice = keyof typeof PAYMENT_DETAILS | 'Cash'
export const PAYMENT_CHOICES: PaymentChoice[] = [...Object.keys(PAYMENT_DETAILS) as (keyof typeof PAYMENT_DETAILS)[], 'Cash']

export const PAYMENT_INFO_LINES = [
  'ငွေချေရန်:',
  ...Object.values(PAYMENT_DETAILS),
  '',
  'ကြိုတင်ငွေချေမှ ဝန်ဆောင်မှု ရရှိမှာ ဖြစ်ပါတယ်',
] as const
