/** Flag `propertySummaryV2` (NUXT_PUBLIC_PROPERTY_SUMMARY_V2); off by default. */
export function propertySummaryV2Enabled(): boolean {
  return useRuntimeConfig().public.propertySummaryV2 === true
}
