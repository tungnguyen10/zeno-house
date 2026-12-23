import { writeFileSync } from 'node:fs'
import { expect, test, type Page, type Response } from '@playwright/test'
import { loginAs } from './support/auth'
import { readE2eEnv } from './support/env'
import { expectQaBuilding } from './support/qa-target'
import { redactApiPath } from './support/redact-api-path'
import { assertLocalBaseUrl } from './support/safety'

// MM-03 browser timing. Read-only: navigates and reloads two pages and records timings.
// Only route templates are written to disk, never the building id.

test.beforeEach(({ baseURL }) => assertLocalBaseUrl(baseURL!))

interface ApiSample { route: string, status: number, roundTripMs: number | null, encodedBodySize: number | null, serverTimingApp: number | null }
interface PassSample {
  pass: 'cold' | 'reload'
  navigation: { responseStart: number, domContentLoadedEventEnd: number, loadEventEnd: number }
  apiRequestCount: number
  apiEncodedBytes: number
  api: ApiSample[]
}

function parseServerTimingApp(header: string | undefined): number | null {
  const match = header?.match(/(?:^|,)\s*app(?:;[^,]*?)?;dur=([\d.]+)/)
  return match ? Number(match[1]) : null
}

async function sample(page: Page, pass: PassSample['pass'], action: () => Promise<unknown>): Promise<PassSample> {
  const responses: Response[] = []
  const onResponse = (r: Response) => {
    if (new URL(r.url()).pathname.startsWith('/api/') && r.request().method() === 'GET') responses.push(r)
  }
  page.on('response', onResponse)
  try {
    await action()
    await page.waitForLoadState('networkidle')
  }
  finally {
    page.off('response', onResponse)
  }

  const navigation = await page.evaluate(() => {
    const entry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming
    return { responseStart: entry.responseStart, domContentLoadedEventEnd: entry.domContentLoadedEventEnd, loadEventEnd: entry.loadEventEnd }
  })

  const api: ApiSample[] = []
  for (const response of responses) {
    const request = response.request()
    const timing = request.timing()
    const sizes = await request.sizes().catch(() => null)
    const headers = await response.allHeaders().catch(() => ({} as Record<string, string>))
    api.push({
      route: redactApiPath(new URL(response.url()).pathname),
      status: response.status(),
      roundTripMs: timing.responseEnd >= 0 ? Math.round(timing.responseEnd) : null,
      encodedBodySize: sizes ? sizes.responseBodySize : null,
      serverTimingApp: parseServerTimingApp(headers['server-timing']),
    })
  }
  return {
    pass,
    navigation,
    apiRequestCount: api.length,
    apiEncodedBytes: api.reduce((sum, a) => sum + (a.encodedBodySize ?? 0), 0),
    api,
  }
}

test('MM-03: đo thời gian trình duyệt của dashboard và chi tiết toà QA (chỉ đọc)', async ({ page }, testInfo) => {
  const { E2E_QA_BUILDING_ID: qa } = readE2eEnv(['E2E_QA_BUILDING_ID'])
  await loginAs(page, 'admin')
  await expectQaBuilding(page.request, qa)

  // Runtime read-only guard, installed after login (login needs its own writes). No write is allowed.
  const blockedWrites: string[] = []
  await page.route('**/api/**', (route) => {
    const method = route.request().method()
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return route.continue()
    blockedWrites.push(`${method} ${redactApiPath(new URL(route.request().url()).pathname)}`)
    return route.abort()
  })

  const pages = [
    { route: '/dashboard', url: '/dashboard?data_scope=qa' },
    { route: '/dashboard/buildings/:id', url: `/dashboard/buildings/${qa}` },
  ]

  const results: Array<{ route: string, passes: PassSample[] }> = []
  for (const target of pages) {
    const cold = await sample(page, 'cold', () => page.goto(target.url))
    const reload = await sample(page, 'reload', () => page.reload())
    expect(cold.navigation.loadEventEnd, `${target.route}: trang phải tải xong`).toBeGreaterThan(0)
    results.push({ route: target.route, passes: [cold, reload] })
  }

  expect(blockedWrites, 'Spec chỉ đọc: không được có request ghi').toEqual([])
  writeFileSync(testInfo.outputPath('mm03-perf.json'), JSON.stringify({ scope: 'qa', results }, null, 2))
})
