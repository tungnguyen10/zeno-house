/** Flag `buildingFinanceSummary` (NUXT_BUILDING_FINANCE_SUMMARY); server-only, off by default. */
export function buildingFinanceSummaryEnabled(): boolean {
  return useRuntimeConfig().buildingFinanceSummary === true
}
