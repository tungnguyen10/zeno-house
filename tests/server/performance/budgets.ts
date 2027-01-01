/**
 * Database round-trip budgets per route (MM-G14). A ratchet: each value is the
 * CURRENT measured count, so the budget can only go down. The same number must
 * hold for the BI fixture and for S, M and L; any growth with size is an N+1.
 * Measured with the fake client of `fake-supabase.ts` on 2026-12-21.
 */
export const QUERY_BUDGET: Record<
  'dashboard.summary' | 'buildings.get' | 'buildings.summary' | 'buildings.summary.finance' | 'rooms.listByBuilding' | 'invoices.listOverdue',
  number
> = {
  // +1 on 2027-01-01 = hợp đồng quá hạn chưa xử lý, chạy song song với snapshot; only allowed to decrease
  'dashboard.summary': 5,
  'buildings.get': 3, // measured 2026-12-21; only allowed to decrease
  'buildings.summary': 4, // measured 2026-12-21; only allowed to decrease
  // +2 = hóa đơn trong phạm vi + khoản thu từ đầu kỳ; cờ tắt vẫn 4
  'buildings.summary.finance': 6, // measured 2026-12-21; only allowed to decrease
  'rooms.listByBuilding': 5, // measured 2026-12-21; only allowed to decrease
  'invoices.listOverdue': 3, // measured 2026-12-21; only allowed to decrease
}
