/**
 * Convert Myanmar Unicode digits (၀-၉) to ASCII digits, one character for one
 * character. Other characters are left untouched, so text offsets stay valid.
 */
export function toAsciiDigits(value: string): string {
  return value.replace(/[၀-၉]/g, (d) => {
    const i = '၀၁၂၃၄၅၆၇၈၉'.indexOf(d)
    return i >= 0 ? String(i) : ''
  })
}

/**
 * Normalize Myanmar Unicode digits to ASCII, then strip non-digits.
 * Leading ASCII `0` is kept (e.g. "098888888" stays nine characters).
 */
export function sanitizePhone(value: string): string {
  return toAsciiDigits(value).replace(/[^0-9]/g, '')
}

/** Must start with 09 and have at least 11 digits total (09 + 9 subscriber digits). */
export function isValidMyanmarMobileDigits(value: string): boolean {
  const s = sanitizePhone(value)
  return s.startsWith('09') && s.length >= 11
}

/** Package modal search: 09 prefix + at least 9 digits (matches booking form auto-search threshold). */
export function canTriggerPackagePhoneSearch(value: string): boolean {
  const s = sanitizePhone(value)
  return s.startsWith('09') && s.length >= 9
}
