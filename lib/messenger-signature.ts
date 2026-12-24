import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Verify Facebook's x-hub-signature-256 header against the unparsed body.
 * The secret is injectable for tests; production callers use the env value.
 */
export function verifyMessengerSignature(
  rawBody: string,
  signatureHeader: string | null,
  appSecret = process.env.MESSENGER_APP_SECRET
): boolean {
  if (!appSecret || !signatureHeader) return false

  const match = /^sha256=([0-9a-fA-F]{64})$/.exec(signatureHeader)
  if (!match) return false

  const expected = createHmac('sha256', appSecret).update(rawBody, 'utf8').digest()
  const provided = Buffer.from(match[1], 'hex')

  if (provided.length !== expected.length) return false
  return timingSafeEqual(provided, expected)
}
