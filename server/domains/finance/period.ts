/** 00:00 on the first day of the period, Vietnam time (UTC+7), as a UTC instant. */
export function periodStartInstant(year: number, month: number): string {
  return new Date(Date.UTC(year, month - 1, 1) - 7 * 60 * 60 * 1000).toISOString()
}
