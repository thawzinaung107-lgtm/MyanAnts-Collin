import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { cookies } from 'next/headers'
import { supabaseAdmin } from '@/lib/supabase'
import { sanitizePhone } from '@/lib/phone-utils'

export const WORKER_SESSION_COOKIE = 'myanants_worker_session'

const WORKER_SESSION_MAX_AGE = 60 * 60 * 24 * 30

type WorkerSessionPayload = {
  workerId: string
  exp: number
}

export type AuthenticatedWorker = {
  id: string
  name: string
  phone: string
  branch: string
  tier: string
  employment_status: string
}

function workerSessionSecret() {
  return process.env.WORKER_SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || 'dev-worker-session-fallback'
}

function signWorkerSessionPayload(encodedPayload: string) {
  return createHmac('sha256', workerSessionSecret())
    .update(encodedPayload)
    .digest('base64url')
}

export function normalizeWorkerPin(pin: string): string | null {
  const normalized = pin?.trim()
  return /^\d{4,6}$/.test(normalized) ? normalized : null
}

export function hashWorkerPin(pin: string): string {
  const salt = randomBytes(16).toString('hex')
  const derivedKey = scryptSync(pin, salt, 64).toString('hex')
  return `${salt}:${derivedKey}`
}

export function verifyWorkerPin(pin: string, storedHash: string): boolean {
  try {
    const [salt, storedDerivedHex, ...extra] = storedHash.split(':')
    if (!salt || !storedDerivedHex || extra.length > 0 || !/^[0-9a-f]+$/i.test(storedDerivedHex)) return false

    const storedDerived = Buffer.from(storedDerivedHex, 'hex')
    const derived = scryptSync(pin, salt, storedDerived.length)
    if (storedDerived.length !== derived.length) return false
    return timingSafeEqual(storedDerived, derived)
  } catch {
    return false
  }
}

export function createWorkerSessionToken(workerId: string, nowMs = Date.now()): string {
  const payload: WorkerSessionPayload = {
    workerId,
    exp: Math.floor((nowMs + WORKER_SESSION_MAX_AGE * 1000) / 1000),
  }
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return `${encodedPayload}.${signWorkerSessionPayload(encodedPayload)}`
}

export function verifyWorkerSessionToken(token: string, nowMs = Date.now()): { workerId: string } | null {
  try {
    const [encodedPayload, signature, ...extra] = token.split('.')
    if (!encodedPayload || !signature || extra.length > 0) return null

    const expectedSignature = signWorkerSessionPayload(encodedPayload)
    const receivedSignature = Buffer.from(signature, 'base64url')
    const expectedSignatureBuffer = Buffer.from(expectedSignature, 'base64url')
    if (receivedSignature.length !== expectedSignatureBuffer.length) return null
    if (!timingSafeEqual(receivedSignature, expectedSignatureBuffer)) return null

    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as Partial<WorkerSessionPayload>
    if (typeof payload?.workerId !== 'string' || !payload.workerId || typeof payload?.exp !== 'number') return null
    if (Math.floor(nowMs / 1000) >= payload.exp) return null

    return { workerId: payload.workerId }
  } catch {
    return null
  }
}

export async function setWorkerSessionCookie(workerId: string) {
  const cookieStore = await cookies()
  cookieStore.set(WORKER_SESSION_COOKIE, createWorkerSessionToken(workerId), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: WORKER_SESSION_MAX_AGE,
  })
}

export async function clearWorkerSessionCookie() {
  const cookieStore = await cookies()
  cookieStore.set(WORKER_SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  })
}

export async function getAuthenticatedWorker(): Promise<AuthenticatedWorker | null> {
  const cookieStore = await cookies()
  const token = cookieStore.get(WORKER_SESSION_COOKIE)?.value
  if (!token) return null

  const session = verifyWorkerSessionToken(token)
  if (!session) return null

  const { data: worker, error } = await supabaseAdmin
    .from('workers')
    .select('id, name, phone, branch, tier, employment_status')
    .eq('id', session.workerId)
    .eq('employment_status', 'active')
    .maybeSingle()

  if (error || !worker) return null
  return worker as AuthenticatedWorker
}

export async function setWorkerPin(workerId: string, pin: string) {
  const normalizedPin = normalizeWorkerPin(pin)
  if (!normalizedPin) throw new Error('PIN သည် ဂဏန်း ၄ လုံးမှ ၆ လုံးအထိ ဖြစ်ရပါမည်။')
  if (!workerId?.trim()) throw new Error('Worker ID မတွေ့ပါ')

  const { error } = await supabaseAdmin
    .from('worker_credentials')
    .upsert({
      worker_id: workerId,
      pin_hash: hashWorkerPin(normalizedPin),
      failed_attempts: 0,
      locked_until: null,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'worker_id' })

  if (error) throw new Error(`Worker PIN သိမ်းမရပါ: ${error.message}`)
}

export async function hasWorkerPin(workerId: string): Promise<boolean> {
  if (!workerId?.trim()) return false

  const { data, error } = await supabaseAdmin
    .from('worker_credentials')
    .select('worker_id')
    .eq('worker_id', workerId)
    .maybeSingle()

  if (error) return false
  return Boolean(data?.worker_id)
}

function normalizeWorkerPhone(phone: string): string {
  const digits = sanitizePhone(phone ?? '')
  if (digits.startsWith('959')) return `0${digits.slice(2)}`
  return digits
}

type WorkerLoginResult =
  | { ok: true; worker: AuthenticatedWorker }
  | { ok: false; error: string }

export async function authenticateWorkerByPhonePin(phone: string, pin: string): Promise<WorkerLoginResult> {
  const normalizedPhone = normalizeWorkerPhone(phone)
  const normalizedPin = normalizeWorkerPin(pin)
  if (!normalizedPhone || !normalizedPin) {
    return { ok: false, error: 'ဖုန်းနံပါတ် သို့မဟုတ် PIN မမှန်ပါ။' }
  }

  const { data: workers, error: workerError } = await supabaseAdmin
    .from('workers')
    .select('id, name, phone, branch, tier, employment_status')
    .eq('employment_status', 'active')

  if (workerError) throw new Error(`Worker စာရင်း ဖတ်မရပါ: ${workerError.message}`)

  const worker = (workers ?? []).find((row) => normalizeWorkerPhone(row?.phone) === normalizedPhone) as AuthenticatedWorker | undefined
  if (!worker) return { ok: false, error: 'ဖုန်းနံပါတ် သို့မဟုတ် PIN မမှန်ပါ။' }

  const { data: credential, error: credentialError } = await supabaseAdmin
    .from('worker_credentials')
    .select('worker_id, pin_hash, failed_attempts, locked_until')
    .eq('worker_id', worker?.id)
    .maybeSingle()

  if (credentialError) return { ok: false, error: 'PIN login စနစ် မပြင်ဆင်ရသေးပါ။' }
  if (!credential) return { ok: false, error: 'PIN မသတ်မှတ်ရသေးပါ။ Admin ထံ ဆက်သွယ်ပါ။' }

  const nowMs = Date.now()
  const lockedUntilMs = credential?.locked_until ? new Date(credential.locked_until).getTime() : 0
  if (lockedUntilMs > nowMs) {
    return { ok: false, error: 'PIN မှားယွင်းမှု များနေသဖြင့် ၁၅ မိနစ်ကြာမှ ပြန်စမ်းပါ။' }
  }

  if (!verifyWorkerPin(normalizedPin, credential?.pin_hash ?? '')) {
    const failedAttempts = Number(credential?.failed_attempts ?? 0) + 1
    const nextLockedUntil = failedAttempts >= 5
      ? new Date(nowMs + 15 * 60 * 1000).toISOString()
      : null
    const { error: updateError } = await supabaseAdmin
      .from('worker_credentials')
      .update({ failed_attempts: failedAttempts, locked_until: nextLockedUntil, updated_at: new Date(nowMs).toISOString() })
      .eq('worker_id', worker?.id)

    if (updateError) throw new Error(`PIN ကြိုးစားမှု သိမ်းမရပါ: ${updateError.message}`)
    return {
      ok: false,
      error: failedAttempts >= 5
        ? 'PIN မှားယွင်းမှု များနေသဖြင့် ၁၅ မိနစ်ကြာမှ ပြန်စမ်းပါ။'
        : 'PIN မှားနေပါသည်။ ထပ်စမ်းကြည့်ပါ။',
    }
  }

  const { error: resetError } = await supabaseAdmin
    .from('worker_credentials')
    .update({ failed_attempts: 0, locked_until: null, updated_at: new Date(nowMs).toISOString() })
    .eq('worker_id', worker?.id)

  if (resetError) throw new Error(`PIN login အခြေအနေ သိမ်းမရပါ: ${resetError.message}`)
  return { ok: true, worker }
}
