/** Flag `dashboardSnapshotV2` (NUXT_DASHBOARD_SNAPSHOT_V2, server only); off by default. Read per request. */
export function dashboardSnapshotV2Enabled(): boolean {
  return useRuntimeConfig().dashboardSnapshotV2 === true
}
