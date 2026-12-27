import { test as base } from '@playwright/test'
import { mock } from 'node:test'
import { AuthClient } from '@supabase/supabase-js'
import { requestAsyncStorage, type RequestStore } from 'next/dist/client/components/request-async-storage.external'
import { RequestCookies } from 'next/dist/server/web/spec-extension/cookies'

const fallbacks = {
  NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test-anon',
  SUPABASE_SERVICE_ROLE_KEY: 'test-service',
} as const
const originalEnv = Object.fromEntries(Object.keys(fallbacks).map(key => [key, process.env[key]]))
for (const [key, value] of Object.entries(fallbacks)) process.env[key] ||= value

export const test = base.extend<{ serverActionContext: void }>({
  serverActionContext: [async ({}, use) => {
    const cookies = new RequestCookies(new Headers())
    const store = { cookies, mutableCookies: cookies } as unknown as RequestStore
    const requestStore = mock.method(requestAsyncStorage, 'getStore', () => store)
    const getUser = mock.method(AuthClient.prototype, 'getUser', (async () => ({
      data: { user: { id: 'synthetic-admin' } }, error: null,
    })) as typeof AuthClient.prototype.getUser)
    try {
      await use()
    } finally {
      getUser.mock.restore()
      requestStore.mock.restore()
    }
  }, { auto: true }],
})

test.afterAll(() => {
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})
