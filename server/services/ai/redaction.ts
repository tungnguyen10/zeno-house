/** Label that replaces personal data before a message leaves for the model (design §13.7, PII). */
export const REDACTED = '[đã ẩn]'

const NOT_DIGIT_BEFORE = '(?<![\\p{L}\\p{N}])'
const NOT_DIGIT_AFTER = '(?![\\p{L}\\p{N}])'

const PATTERNS: readonly RegExp[] = [
  // Signed storage URLs and any URL carrying a token (trailing sentence punctuation stays).
  /https?:\/\/\S*?(?:\/object\/sign\/|[?&]token=)(?:\S*[^\s.,;:!?)\]])?/giu,
  // Email addresses.
  /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu,
  // Vietnamese phone numbers: +84 / 84 / 0 followed by 9 digits, single spaces, dots or dashes allowed.
  new RegExp(`${NOT_DIGIT_BEFORE}(?:\\+84|84|0)(?:[ .-]?\\d){9}${NOT_DIGIT_AFTER}`, 'gu'),
  // Identity numbers (9 or 12 digits) and bank accounts (8–19 digits), digits optionally grouped by a space or dash.
  new RegExp(`${NOT_DIGIT_BEFORE}\\d(?:[ -]?\\d){7,18}${NOT_DIGIT_AFTER}`, 'gu'),
]

/**
 * Replaces phone numbers, identity numbers, emails, account numbers and signed URLs with `[đã ẩn]`.
 * Room numbers, periods ("12/2026") and dotted amounts ("9.500.000") stay readable.
 */
export function redactForLlm(text: string): string {
  return PATTERNS.reduce((value, pattern) => value.replace(pattern, REDACTED), text)
}
