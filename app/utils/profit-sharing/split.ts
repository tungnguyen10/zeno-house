export const RATIO_TOTAL_BP = 10_000

export interface SplitLine { shareholderId: string, ratioBp: number, isRemainderRecipient: boolean }
export interface SplitResult extends SplitLine { amount: number }

/**
 * Floors every share and gives the whole remainder to the remainder recipient, exactly like
 * `public.profit_share_split`. BigInt keeps `amount × ratio` exact above 2^53.
 */
export function splitDistributable(amount: number, lines: readonly SplitLine[]): SplitResult[] {
  if (!Number.isSafeInteger(amount) || amount < 0) throw new RangeError('amount must be a non-negative whole number')
  const shares = lines.map(line => ({ ...line, amount: Number((BigInt(amount) * BigInt(line.ratioBp)) / BigInt(RATIO_TOTAL_BP)) }))
  const remainder = amount - shares.reduce((sum, line) => sum + line.amount, 0)
  return shares.map(line => (line.isRemainderRecipient ? { ...line, amount: line.amount + remainder } : line))
}

export function defaultRemainderIndex(lines: readonly { ratioBp: number }[]): number {
  return lines.reduce((best, line, index) => (line.ratioBp > (lines[best]?.ratioBp ?? -1) ? index : best), 0)
}

/** "33,33" or "33.33" → 3333; more than two decimals, ≤ 0 or > 100 → null. */
export function percentToBp(input: string): number | null {
  const text = input.trim().replace(',', '.')
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(text)) return null
  const bp = Math.round(Number(text) * 100)
  return bp >= 1 && bp <= RATIO_TOTAL_BP ? bp : null
}

export function formatBpPercent(bp: number): string {
  return `${(bp / 100).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} %`
}
