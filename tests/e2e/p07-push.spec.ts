import { randomBytes, randomUUID } from 'node:crypto'
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'
import { loginAs } from './support/auth'
import { readE2eEnv } from './support/env'
import { expectQaBuilding } from './support/qa-target'
import { assertLocalBaseUrl } from './support/safety'

test.beforeEach(({ baseURL }) => assertLocalBaseUrl(baseURL!))

const b64url = (bytes: number) => randomBytes(bytes).toString('base64url')

/** A syntactically valid device for the subscription API. It points at no real browser, so nothing can be delivered to it. */
function fakeDevice(tag: string) {
  return {
    endpoint: `https://fcm.googleapis.com/fcm/send/zeno-e2e-${tag}-${randomUUID()}`,
    keys: { p256dh: b64url(65), auth: b64url(16) },
    userAgent: 'zeno-e2e',
  }
}

async function devices(request: APIRequestContext): Promise<number> {
  const response = await request.get('/api/tenant/push-subscriptions')
  expect(response.ok(), `GET push-subscriptions: HTTP ${response.status()}`).toBe(true)
  return (await response.json() as { data: { devices: number } }).data.devices
}

async function tenantPage(browser: Browser, role: 'primary' | 'roommate'): Promise<Page> {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, storageState: { cookies: [], origins: [] } })
  const page = await context.newPage()
  await loginAs(page, role)
  return page
}

test('P07-1: người thuê chính và người ở ghép đăng ký thiết bị riêng; không ai gỡ được thiết bị của người kia', async ({ browser }) => {
  const primary = await tenantPage(browser, 'primary')
  const roommate = await tenantPage(browser, 'roommate')
  const mine = fakeDevice('primary')
  const theirs = fakeDevice('roommate')
  const before = { primary: await devices(primary.request), roommate: await devices(roommate.request) }
  try {
    expect((await primary.request.put('/api/tenant/push-subscriptions', { data: mine })).status()).toBe(200)
    expect((await roommate.request.put('/api/tenant/push-subscriptions', { data: theirs })).status()).toBe(200)
    expect(await devices(primary.request)).toBe(before.primary + 1)
    expect(await devices(roommate.request)).toBe(before.roommate + 1)

    // Re-registering the same device does not add a second one.
    await primary.request.put('/api/tenant/push-subscriptions', { data: mine })
    expect(await devices(primary.request)).toBe(before.primary + 1)

    // The roommate cannot remove the primary tenant's device: a silent no-op.
    await roommate.request.delete('/api/tenant/push-subscriptions', { data: { endpoint: mine.endpoint } })
    expect(await devices(primary.request)).toBe(before.primary + 1)

    // A device endpoint outside the allowed push services is rejected.
    const bad = await primary.request.put('/api/tenant/push-subscriptions', { data: { ...mine, endpoint: 'https://example.com/push' } })
    expect(bad.status()).toBe(422)
  }
  finally {
    await primary.request.delete('/api/tenant/push-subscriptions', { data: { endpoint: mine.endpoint } })
    await primary.request.delete('/api/tenant/push-subscriptions', { data: { endpoint: 'https://example.com/push' } })
    await roommate.request.delete('/api/tenant/push-subscriptions', { data: { endpoint: theirs.endpoint } })
  }
  expect(await devices(primary.request)).toBe(before.primary)
  expect(await devices(roommate.request)).toBe(before.roommate)
  await primary.context().close()
  await roommate.context().close()
})

interface Period { period: { id: string, status: string, periodYear: number, periodMonth: number } }
interface Preview { snapshotHash: string, operationId: string, issuableCount: number, exclusions: { reason: string, messages: string[] }[] }
interface InboxItem { id: string, kind: string }
interface InboxDetail { invoice: { invoiceId: string, periodYear: number, periodMonth: number } | null }

async function inboxIds(request: APIRequestContext): Promise<string[]> {
  const response = await request.get('/api/tenant/notifications?limit=50')
  expect(response.ok(), `Hộp thư: HTTP ${response.status()}`).toBe(true)
  return (await response.json() as { data: InboxItem[] }).data.filter(item => item.kind === 'invoice.issued').map(item => item.id)
}

/**
 * Issues one real invoice in the QA building, so it runs only when asked:
 * E2E_ALLOW_PERMANENT=1 and E2E_PUSH_PILOT=1, after the owner has turned on invoice notifications
 * for the QA building. The local dispatcher kill switch stays off, so no device push is sent.
 */
test('P07-1: phát hành hoá đơn QA thì cả người thuê chính và người ở ghép nhận thông báo trong hộp thư', async ({ page, browser }) => {
  test.skip(process.env.E2E_ALLOW_PERMANENT !== '1' || process.env.E2E_PUSH_PILOT !== '1', 'Cần E2E_ALLOW_PERMANENT=1 và E2E_PUSH_PILOT=1')
  const { E2E_QA_BUILDING_ID: qa, E2E_CONTRACT_ID: contractId } = readE2eEnv(['E2E_QA_BUILDING_ID', 'E2E_CONTRACT_ID'])
  await loginAs(page, 'admin')
  await expectQaBuilding(page.request, qa)
  const periods = (await (await page.request.get(`/api/billing/periods?building_id=${qa}&limit=50`)).json() as { data: Period[] }).data
  const draft = periods.map(p => p.period).find(p => p.status === 'draft')
  expect(draft, 'Toà QA cần một kỳ đang nháp').toBeTruthy()

  const previewResponse = await page.request.post(`/api/billing/periods/${draft!.id}/issue-preview`, { data: { contract_ids: [contractId] } })
  expect(previewResponse.ok(), `issue-preview: HTTP ${previewResponse.status()}`).toBe(true)
  const preview = (await previewResponse.json() as { data: Preview }).data
  expect(preview.issuableCount, `Hợp đồng QA chưa phát hành được: ${preview.exclusions.flatMap(e => e.messages).join('; ')}`).toBe(1)

  // Open both inboxes first, so only a notification created by this issue counts.
  const tenants = { primary: await tenantPage(browser, 'primary'), roommate: await tenantPage(browser, 'roommate') }
  const seen = { primary: await inboxIds(tenants.primary.request), roommate: await inboxIds(tenants.roommate.request) }

  const issued = await page.request.post(`/api/billing/periods/${draft!.id}/issue`, {
    data: { contract_ids: [contractId], snapshot_hash: preview.snapshotHash, operation_id: preview.operationId },
  })
  expect(issued.ok(), `issue: HTTP ${issued.status()}`).toBe(true)

  const invoiceIds: string[] = []
  for (const role of ['primary', 'roommate'] as const) {
    const request = tenants[role].request
    let fresh: string | undefined
    await expect.poll(async () => {
      fresh = (await inboxIds(request)).find(id => !seen[role].includes(id))
      return Boolean(fresh)
    }, { message: `${role} phải nhận thông báo hoá đơn mới (đã bật thông báo hoá đơn cho toà QA chưa?)`, timeout: 30_000 }).toBe(true)
    const detail = (await (await request.get(`/api/tenant/notifications/${fresh}`)).json() as { data: InboxDetail }).data
    expect(detail.invoice, `${role}: thông báo phải gắn với hoá đơn đọc được`).not.toBeNull()
    expect([detail.invoice!.periodYear, detail.invoice!.periodMonth]).toEqual([draft!.periodYear, draft!.periodMonth])
    invoiceIds.push(detail.invoice!.invoiceId)
    await tenants[role].context().close()
  }
  expect(invoiceIds[0], 'Hai người phải nhận thông báo của cùng một hoá đơn').toBe(invoiceIds[1])
})
