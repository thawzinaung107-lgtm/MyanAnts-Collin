import { expect, test } from '@playwright/test'
import { mock } from 'node:test'
import {
  DEFAULT_PAYMENT_SETTINGS,
  getPaymentSettings,
  paymentInfoLinesFromSettings,
  validatePaymentSetting,
} from '@/lib/payment-settings'
import { paymentKeyboard } from '@/lib/telegram-payment'

test('payment settings validation accepts seeded accounts and rejects malformed numbers', () => {
  for (const setting of DEFAULT_PAYMENT_SETTINGS) {
    expect(validatePaymentSetting({
      method: setting.method,
      displayName: setting.displayName,
      accountNumber: setting.accountNumber ?? '',
      enabled: true,
    })).toBeNull()
  }

  expect(validatePaymentSetting({
    method: 'KBZ', displayName: 'KBZ Bank', accountNumber: '1234A', enabled: true,
  })).toContain('ဂဏန်းများသာ')
  expect(validatePaymentSetting({
    method: 'AYA', displayName: 'AYA Bank', accountNumber: '123456789', enabled: true,
  })).toContain('10-15')
})

test('disabled methods are omitted from customer instructions and Telegram choices can be narrowed', () => {
  const settings = DEFAULT_PAYMENT_SETTINGS.map((row) => row.method === 'CB' ? { ...row, enabled: false } : row)
  const lines = paymentInfoLinesFromSettings(settings).join('\n')
  expect(lines).toContain('KBZ Bank')
  expect(lines).not.toContain('CB Bank')
  expect(paymentKeyboard('booking-1', ['MMQR', 'Cash']).inline_keyboard.flat().map((button) => button.text))
    .toEqual(['MMQR', 'Cash'])
})

test('settings read failure returns the current payment constants as fallback', async () => {
  mock.method(globalThis, 'fetch', async () => { throw new Error('synthetic database outage') })
  const settings = await getPaymentSettings()
  expect(settings).toEqual(DEFAULT_PAYMENT_SETTINGS)
  mock.restoreAll()
})

test('database rows override display details and enabled state', async () => {
  mock.method(globalThis, 'fetch', async () => Response.json([
    { method: 'MMQR', display_name: 'New QR Name', account_number: null, enabled: true },
    { method: 'KBZ', display_name: 'KBZ Ops', account_number: '1234567890', enabled: false },
  ]))
  const settings = await getPaymentSettings()
  expect(settings.find((row) => row.method === 'MMQR')).toMatchObject({ displayName: 'New QR Name', enabled: true })
  expect(settings.find((row) => row.method === 'KBZ')).toMatchObject({ displayName: 'KBZ Ops', accountNumber: '1234567890', enabled: false })
  expect(settings.find((row) => row.method === 'CB')).toMatchObject({ displayName: 'CB Bank', accountNumber: '0050600900026328', enabled: true })
  mock.restoreAll()
})
