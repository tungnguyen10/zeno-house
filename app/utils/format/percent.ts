const PERCENT_VI = new Intl.NumberFormat('vi-VN', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 })

/** 0.875 -> "87,5%"; no rate (nothing to divide by) -> "—". */
export function formatRateVi(rate: number | null): string {
  return rate === null ? '—' : PERCENT_VI.format(rate)
}
