import { randomBytes } from 'crypto'

/**
 * Generate feedback link token
 * Format: {booking_number}-{6char_hex}
 * Example: MA-2641-X7K9P2
 *
 * V3.7 P1.2 OVERRIDE (Apr 26 2026): suffix uppercased to satisfy
 * isValidTokenFormat regex /^[A-Z0-9-]+$/ (V3 line 745 validator).
 * Original V3 line 733 produced lowercase hex which the validator rejected.
 */
export function generateFeedbackToken(bookingNumber: string): string {
  if (!bookingNumber) {
    throw new Error('booking_number required for token generation')
  }
  const suffix = randomBytes(3).toString('hex').toUpperCase()
  return `${bookingNumber}-${suffix}`
}

/**
 * Validate token format before DB lookup (security)
 * Allows: A-Z, 0-9, hyphen
 * Length: 9-30 chars (booking_number 6-20 + dash + 6 hex)
 */
export function isValidTokenFormat(token: string): boolean {
  if (!token || typeof token !== 'string') return false
  if (token.length < 9 || token.length > 30) return false
  return /^[A-Z0-9-]+$/.test(token)
}
