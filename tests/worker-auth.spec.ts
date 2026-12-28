import { expect, test } from '@playwright/test'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54321'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service'
process.env.WORKER_SESSION_SECRET = 'test-worker-session-secret'

// eslint-disable-next-line @typescript-eslint/no-require-imports
const {
  createWorkerSessionToken,
  hashWorkerPin,
  normalizeWorkerPin,
  verifyWorkerPin,
  verifyWorkerSessionToken,
} = require('../lib/worker-auth') as typeof import('../lib/worker-auth')

test('normalizeWorkerPin accepts 4–6 digits and rejects invalid values', () => {
  expect(normalizeWorkerPin('1234')).toBe('1234')
  expect(normalizeWorkerPin(' 123456 ')).toBe('123456')
  expect(normalizeWorkerPin('123')).toBeNull()
  expect(normalizeWorkerPin('1234567')).toBeNull()
  expect(normalizeWorkerPin('12a4')).toBeNull()
  expect(normalizeWorkerPin('၁၂၃၄')).toBeNull()
})

test('hashWorkerPin verifies the correct PIN and rejects a wrong PIN', () => {
  const firstHash = hashWorkerPin('2468')
  const secondHash = hashWorkerPin('2468')

  expect(firstHash).not.toBe(secondHash)
  expect(verifyWorkerPin('2468', firstHash)).toBe(true)
  expect(verifyWorkerPin('1357', firstHash)).toBe(false)
  expect(verifyWorkerPin('2468', secondHash)).toBe(true)
})

test('worker session tokens validate fresh tokens and reject tampering or expiry', () => {
  const issuedAt = 1_000_000
  const token = createWorkerSessionToken('worker-123', issuedAt)

  expect(verifyWorkerSessionToken(token, issuedAt)).toEqual({ workerId: 'worker-123' })

  const lastCharacter = token.at(-1) === 'a' ? 'b' : 'a'
  const tamperedToken = `${token.slice(0, -1)}${lastCharacter}`
  expect(verifyWorkerSessionToken(tamperedToken, issuedAt)).toBeNull()
  expect(verifyWorkerSessionToken(token, issuedAt + 30 * 24 * 60 * 60 * 1000 + 1000)).toBeNull()
})
