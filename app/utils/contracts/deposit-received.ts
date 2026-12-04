export type DepositReceivedMode = 'full' | 'partial' | 'none'

function toAmount(value: string | number | null | undefined): number {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : 0
}

/** Amount of deposit actually collected at signing; 0 whenever there is no deposit. */
export function resolveDepositReceived(mode: DepositReceivedMode, deposit: string | number, partialAmount: string | number): number {
  const total = toAmount(deposit)
  if (total === 0 || mode === 'none') return 0
  if (mode === 'full') return total
  return toAmount(partialAmount)
}

export function depositReceivedError(mode: DepositReceivedMode, deposit: string | number, partialAmount: string | number): string | undefined {
  const total = toAmount(deposit)
  if (mode !== 'partial' || total === 0) return undefined
  const amount = toAmount(partialAmount)
  if (amount === 0) return 'Nhập số đã thu lớn hơn 0'
  if (amount >= total) return 'Số đã thu phải nhỏ hơn tiền đặt cọc. Chọn Thu đủ nếu đã thu toàn bộ.'
  return undefined
}
