import { expect, test } from '@playwright/test'
import {
  computeServiceEndTimeUtc,
  DEFAULT_FOLLOWUP_SETTINGS as defaults,
  evaluateDormantCustomer,
  evaluatePostServiceFollowup,
  formatFollowupDate,
  formatFollowupShiftMm,
  POST_SERVICE_TEMPLATE_VARS,
  DORMANT_TEMPLATE_VARS,
  isWithinQuietHours,
  renderFollowupTemplate,
  validateFollowupSettings,
  type DormantCandidate,
  type PostServiceCandidate,
} from '../lib/followup-engine'

const yangon = (date: string, time = '12:00') => new Date(`${date}T${time}:00+06:30`)
const post: PostServiceCandidate = { serviceDate: '2026-12-01', shift: 'morning', status: 'confirmed', alreadySent: false, marketingOptOut: false }
const dormant: DormantCandidate = { lastServiceDate: '2026-11-01', marketingOptOut: false, hasActiveBooking: false, logs: [] }
const log = (date: string, status: 'sent' | 'queued_ops' | 'failed' | 'skipped' = 'sent', followupType: 'dormant' | 'post_service' = 'dormant') => ({ sentAt: yangon(date).toISOString(), status, followupType })

test.describe('follow-up engine', () => {
  test('calculates service ends in Yangon and validates input', () => {
    expect(computeServiceEndTimeUtc('2026-12-01', 'morning')?.toISOString()).toBe('2026-12-01T05:30:00.000Z')
    expect(computeServiceEndTimeUtc('2026-12-01', 'afternoon', 3)?.toISOString()).toBe('2026-12-01T10:30:00.000Z')
    expect(computeServiceEndTimeUtc('2026-12-01', 'full_day', null)?.toISOString()).toBe('2026-12-01T10:30:00.000Z')
    expect(computeServiceEndTimeUtc('2026-12-01', 'morning', 3.5)?.toISOString()).toBe('2026-12-01T06:00:00.000Z')
    for (const date of ['2026-02-29', '2026-13-01', '2026-12-1', 'invalid']) expect(computeServiceEndTimeUtc(date, 'morning')).toBeNull()
    expect(computeServiceEndTimeUtc('2026-12-01', 'noon')).toBeNull()
    expect(computeServiceEndTimeUtc('2026-12-01', 'morning', -1)).toBeNull()
  })

  test('handles overnight, daytime and disabled quiet hours at boundaries', () => {
    for (const [time, expected] of [['22:00', true], ['02:00', true], ['08:00', false], ['14:00', false], ['21:00', true]] as const) {
      expect(isWithinQuietHours(yangon('2026-12-01', time), 21, 8)).toBe(expected)
    }
    expect(isWithinQuietHours(yangon('2026-12-01', '13:00'), 13, 15)).toBe(true)
    expect(isWithinQuietHours(yangon('2026-12-01', '15:00'), 13, 15)).toBe(false)
    expect(isWithinQuietHours(yangon('2026-12-01', '14:00'), 13, 13)).toBe(false)
  })

  test('checks status, delay, deduplication, opt-out and quiet hours', () => {
    for (const status of ['cancelled', 'pending']) expect(evaluatePostServiceFollowup({ ...post, status }, defaults, yangon('2026-12-01', '15:00')).due).toBe(false)
    for (const status of ['confirmed', 'assigned', 'in_progress', 'completed']) expect(evaluatePostServiceFollowup({ ...post, status }, defaults, yangon('2026-12-01', '14:00')).due).toBe(true)
    const early = evaluatePostServiceFollowup(post, defaults, yangon('2026-12-01', '13:59'))
    expect(early.reason).toBe('not_due')
    expect(early.dueAt?.toISOString()).toBe('2026-12-01T07:30:00.000Z')
    expect(evaluatePostServiceFollowup({ ...post, alreadySent: true }, defaults, yangon('2026-12-01', '15:00')).reason).toBe('already_sent')
    expect(evaluatePostServiceFollowup({ ...post, marketingOptOut: true }, defaults, yangon('2026-12-01', '15:00')).reason).toBe('opted_out')
    expect(evaluatePostServiceFollowup(post, defaults, yangon('2026-12-01', '22:00')).reason).toBe('quiet_hours')
    expect(evaluatePostServiceFollowup(post, { ...defaults, post_service_enabled: false }, yangon('2026-12-01')).reason).toBe('disabled')
    expect(evaluatePostServiceFollowup({ ...post, serviceDate: 'invalid' }, defaults, yangon('2026-12-01')).reason).toBe('invalid_date')
  })

  test('checks inactivity using Yangon calendar dates and excludes active or opted-out customers', () => {
    expect(evaluateDormantCustomer(dormant, defaults, yangon('2026-11-30', '23:59'))).toMatchObject({ due: false, daysSinceLast: 29 })
    expect(evaluateDormantCustomer(dormant, defaults, yangon('2026-12-01', '08:00'))).toMatchObject({ due: true, daysSinceLast: 30, nextAttemptNumber: 1 })
    expect(evaluateDormantCustomer({ ...dormant, hasActiveBooking: true }, defaults, yangon('2026-12-01')).reason).toBe('active_booking')
    expect(evaluateDormantCustomer({ ...dormant, marketingOptOut: true }, defaults, yangon('2026-12-01')).reason).toBe('opted_out')
    expect(evaluateDormantCustomer({ ...dormant, lastServiceDate: '2026-02-30' }, defaults, yangon('2026-12-01')).reason).toBe('invalid_date')
    expect(evaluateDormantCustomer(dormant, defaults, yangon('2026-12-01', '22:00')).reason).toBe('quiet_hours')
    expect(evaluateDormantCustomer(dormant, { ...defaults, dormant_enabled: false }, yangon('2026-12-01')).reason).toBe('disabled')
  })

  test('counts only successful dormant logs after the latest service and respects cooldown and cap', () => {
    const candidate: DormantCandidate = { ...dormant, logs: [log('2026-11-10'), log('2026-11-11', 'failed'), log('2026-11-12', 'skipped'), log('2026-11-13', 'sent', 'post_service')] }
    expect(evaluateDormantCustomer(candidate, defaults, yangon('2026-12-09'))).toMatchObject({ reason: 'frequency_cooldown', nextAttemptNumber: 2 })
    expect(evaluateDormantCustomer(candidate, defaults, yangon('2026-12-10'))).toMatchObject({ due: true, nextAttemptNumber: 2 })
    const capped = { ...candidate, logs: [log('2026-11-02'), log('2026-11-03', 'queued_ops'), log('2026-11-04')] }
    expect(evaluateDormantCustomer(capped, defaults, yangon('2026-12-10'))).toMatchObject({ reason: 'max_attempts', nextAttemptNumber: 4 })
    expect(evaluateDormantCustomer({ ...capped, lastServiceDate: '2026-11-05' }, defaults, yangon('2026-12-10'))).toMatchObject({ due: true, nextAttemptNumber: 1 })
    expect(evaluateDormantCustomer({ ...dormant, logs: [log('2026-12-31')] }, defaults, yangon('2026-12-01'))).toMatchObject({ due: true, nextAttemptNumber: 1 })
  })

  test('renders Burmese templates with optional placeholders and newlines', () => {
    const template = 'မင်္ဂလာပါ {{customer_name}} ရှင်\n{{review_url}}  ကျေးဇူးပါ'
    expect(renderFollowupTemplate(template, { customer_name: 'မမ', review_url: 'https://example.com' })).toBe('မင်္ဂလာပါ မမ ရှင်\nhttps://example.com ကျေးဇူးပါ')
    expect(renderFollowupTemplate(template, { customer_name: 'မမ', review_url: null })).toBe('မင်္ဂလာပါ မမ ရှင်\nကျေးဇူးပါ')
    expect(renderFollowupTemplate('ရက် {{days_since_last}} {{missing}}', { days_since_last: 0 })).toBe('ရက် 0')
  })

  test('formats and renders rich follow-up variables', () => {
    expect(formatFollowupDate('2026-12-28')).toBe('28 Dec 2026')
    for (const date of [null, undefined, '2026-02-29', '2026-13-01']) expect(formatFollowupDate(date)).toBe('')
    expect(['morning', 'afternoon', 'noon', 'full_day', 'unknown'].map(formatFollowupShiftMm)).toEqual(['မနက်ပိုင်း', 'နေ့လယ်ပိုင်း', 'နေ့လယ်ပိုင်း', 'တစ်နေ့လုံး', ''])
    expect(POST_SERVICE_TEMPLATE_VARS).toEqual(['customer_name', 'service_type', 'service_name', 'service_date', 'booking_number', 'shift', 'review_url'])
    expect(DORMANT_TEMPLATE_VARS).toEqual(['customer_name', 'last_service_type', 'last_service_name', 'last_service_date', 'days_since_last'])
    expect(renderFollowupTemplate('{{service_type}} | {{service_date}} | {{booking_number}} | {{shift}}', { service_type: 'Cleaning', service_date: formatFollowupDate('2026-12-28'), booking_number: 'MA-1', shift: formatFollowupShiftMm('morning') })).toBe('Cleaning | 28 Dec 2026 | MA-1 | မနက်ပိုင်း')
    expect(renderFollowupTemplate('{{last_service_type}} | {{last_service_date}}', { last_service_type: 'Cleaning', last_service_date: formatFollowupDate('2026-11-28') })).toBe('Cleaning | 28 Nov 2026')
  })

  test('validates settings defaults, bounds, integers and non-empty templates', () => {
    expect(validateFollowupSettings({})).toEqual({ valid: true, errors: [], normalized: defaults })
    expect(validateFollowupSettings({ post_service_delay_hours: 168, dormant_daily_cap: 500, quiet_hours_start: 0 }).valid).toBe(true)
    const invalid = validateFollowupSettings({ post_service_delay_hours: 169, dormant_inactivity_days: 0, dormant_frequency_days: 366, dormant_max_attempts: 21, dormant_daily_cap: 501, quiet_hours_start: -1, quiet_hours_end: 24, post_service_template: '  ', dormant_template: '' })
    expect(invalid.valid).toBe(false)
    expect(invalid.errors).toHaveLength(9)
    expect(validateFollowupSettings({ dormant_frequency_days: 1.5 }).valid).toBe(false)
    expect(validateFollowupSettings({ post_service_delay_hours: NaN }).valid).toBe(false)
  })
})
