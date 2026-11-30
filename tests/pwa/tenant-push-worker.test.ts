import { describe, expect, it, vi } from 'vitest'
import {
  handleTenantNotificationClick,
  handleTenantPush,
  handleTenantPushSubscriptionChange,
  type TenantPushWorkerScope,
} from '~/service-worker/tenant-notifications'
import {
  TENANT_PUSH_BODY,
  TENANT_PUSH_INVALIDATE_MESSAGE,
  TENANT_PUSH_OPEN_MESSAGE,
  TENANT_PUSH_TITLE,
  resolveTenantNotificationPath,
} from '~/utils/pwa/tenant-push'

const ORIGIN = 'https://zeno.example'

interface FakeClient {
  url: string
  focused?: boolean
  postMessage: ReturnType<typeof vi.fn>
  focus: ReturnType<typeof vi.fn>
}

function client(path: string, overrides: Partial<FakeClient> = {}): FakeClient {
  return {
    url: `${ORIGIN}${path}`,
    postMessage: vi.fn(),
    focus: vi.fn(async function (this: unknown) { return this }),
    ...overrides,
  }
}

function scope(options: { clients?: FakeClient[]; matchAll?: () => Promise<FakeClient[]> } = {}) {
  const showNotification = vi.fn(async () => {})
  const openWindow = vi.fn(async () => null)
  const subscribe = vi.fn()
  const fetch = vi.fn(async () => new Response(null, { status: 200 }))
  const worker = {
    location: { origin: ORIGIN },
    registration: { showNotification, pushManager: { subscribe } },
    clients: {
      matchAll: vi.fn(options.matchAll ?? (async () => options.clients ?? [])),
      openWindow,
    },
    fetch,
  }
  return { worker: worker as unknown as TenantPushWorkerScope, showNotification, openWindow, subscribe, fetch, matchAll: worker.clients.matchAll }
}

function extendable<T extends object>(fields: T) {
  let pending: Promise<unknown> = Promise.resolve()
  const event = { ...fields, waitUntil: vi.fn((promise: Promise<unknown>) => { pending = promise }) }
  return { event, settled: () => pending }
}

function pushData(value: unknown) {
  return { json: () => (typeof value === 'string' ? JSON.parse(value) : value) }
}

describe('tenant push worker — push', () => {
  it('always shows the neutral notification, even while a portal tab is focused', async () => {
    const focused = client('/portal', { focused: true })
    const { worker, showNotification } = scope({ clients: [focused] })
    const { event, settled } = extendable({ data: pushData({ notificationId: 'n_123' }) })

    handleTenantPush(event, worker)
    await settled()

    expect(event.waitUntil).toHaveBeenCalledOnce()
    expect(showNotification).toHaveBeenCalledOnce()
    expect(showNotification).toHaveBeenCalledWith(TENANT_PUSH_TITLE, expect.objectContaining({
      body: TENANT_PUSH_BODY,
      tag: 'tenant-notification-n_123',
      data: { url: '/portal/notifications/n_123' },
    }))
    expect(focused.postMessage).toHaveBeenCalledWith({ type: TENANT_PUSH_INVALIDATE_MESSAGE })
  })

  it('uses the exact neutral copy from the design', () => {
    expect(TENANT_PUSH_TITLE).toBe('Zeno House')
    expect(TENANT_PUSH_BODY).toBe('Bạn có thông báo mới')
  })

  it('does not let a failing postMessage or client enumeration block showNotification', async () => {
    const broken = client('/portal', { postMessage: vi.fn(() => { throw new Error('detached') }) })
    const healthy = client('/portal/invoices')
    const first = scope({ clients: [broken, healthy] })
    const one = extendable({ data: pushData({ notificationId: 'abc' }) })
    handleTenantPush(one.event, first.worker)
    await expect(one.settled()).resolves.toBeDefined()
    expect(first.showNotification).toHaveBeenCalledOnce()
    expect(healthy.postMessage).toHaveBeenCalledWith({ type: TENANT_PUSH_INVALIDATE_MESSAGE })

    const second = scope({ matchAll: async () => { throw new Error('clients unavailable') } })
    const two = extendable({ data: pushData({ notificationId: 'abc' }) })
    handleTenantPush(two.event, second.worker)
    await expect(two.settled()).resolves.toBeDefined()
    expect(second.showNotification).toHaveBeenCalledOnce()
  })

  it.each([
    ['absent payload', undefined],
    ['non-JSON text', { json: () => { throw new SyntaxError('bad') } }],
    ['wrong shape', pushData({ id: 1 })],
    ['unsafe id', pushData({ notificationId: '../../profile' })],
    ['oversized id', pushData({ notificationId: 'x'.repeat(200) })],
  ])('falls back to a generic notification for a %s', async (_label, data) => {
    const { worker, showNotification } = scope()
    const { event, settled } = extendable({ data })
    handleTenantPush(event, worker)
    await settled()
    expect(showNotification).toHaveBeenCalledWith(TENANT_PUSH_TITLE, expect.objectContaining({
      body: TENANT_PUSH_BODY,
      tag: 'tenant-notification',
      data: { url: '/portal/notifications' },
    }))
  })

  it('never puts payload content other than the opaque id into the notification', async () => {
    const { worker, showNotification } = scope()
    const { event, settled } = extendable({ data: pushData({ notificationId: 'n1', title: 'Hóa đơn 5.000.000 ₫', body: 'secret' }) })
    handleTenantPush(event, worker)
    await settled()
    const serialized = JSON.stringify(showNotification.mock.calls[0])
    expect(serialized).not.toContain('secret')
    expect(serialized).not.toContain('5.000.000')
  })
})

describe('tenant push worker — notification click', () => {
  function clickEvent(url: unknown) {
    const close = vi.fn()
    return { ...extendable({ notification: { close, data: { url } } }), close }
  }

  it.each([
    ['/portal/notifications/n_1', '/portal/notifications/n_1'],
    ['/portal/notifications', '/portal/notifications'],
    [`${ORIGIN}/portal/notifications/n_1`, '/portal/notifications/n_1'],
    ['https://evil.example/portal/notifications/n_1', '/portal/notifications'],
    ['//evil.example/portal/notifications', '/portal/notifications'],
    ['javascript:alert(1)', '/portal/notifications'],
    ['/portal/profile', '/portal/notifications'],
    ['/portal/notifications-evil', '/portal/notifications'],
    ['/portal/notifications/../profile', '/portal/notifications'],
    ['/portal/notifications/a/b', '/portal/notifications'],
    [undefined, '/portal/notifications'],
    [42, '/portal/notifications'],
  ])('accepts only same-origin inbox paths (%s → %s)', (raw, expected) => {
    expect(resolveTenantNotificationPath(raw, ORIGIN)).toBe(expected)
  })

  it('focuses an open portal tab and asks it to navigate through its own route guards', async () => {
    const login = client('/login')
    const portal = client('/portal/requests')
    const { worker, openWindow } = scope({ clients: [login, portal] })
    const { event, settled, close } = clickEvent('/portal/notifications/n_9')

    handleTenantNotificationClick(event, worker)
    await settled()

    expect(close).toHaveBeenCalledOnce()
    expect(portal.focus).toHaveBeenCalledOnce()
    expect(portal.postMessage).toHaveBeenCalledWith({ type: TENANT_PUSH_OPEN_MESSAGE, url: '/portal/notifications/n_9' })
    expect(login.postMessage).not.toHaveBeenCalled()
    expect(openWindow).not.toHaveBeenCalled()
  })

  it('opens a new window with the sanitized path when no portal tab exists', async () => {
    const { worker, openWindow } = scope({ clients: [client('/dashboard')] })
    const { event, settled } = clickEvent('https://evil.example/steal')
    handleTenantNotificationClick(event, worker)
    await settled()
    expect(openWindow).toHaveBeenCalledWith('/portal/notifications')
  })

  it('falls back to a new window when focusing the existing tab fails', async () => {
    const portal = client('/portal', { focus: vi.fn(async () => { throw new Error('not allowed') }) })
    const { worker, openWindow } = scope({ clients: [portal] })
    const { event, settled } = clickEvent('/portal/notifications/n_2')
    handleTenantNotificationClick(event, worker)
    await settled()
    expect(openWindow).toHaveBeenCalledWith('/portal/notifications/n_2')
  })
})

describe('tenant push worker — pushsubscriptionchange', () => {
  const keys = { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) }
  function subscription(endpoint: string) {
    return { toJSON: () => ({ endpoint, expirationTime: null, keys }) }
  }

  it('re-registers the new subscription with the session cookie', async () => {
    const { worker, fetch } = scope()
    const { event, settled } = extendable({ newSubscription: subscription('https://fcm.googleapis.com/fcm/send/new') })
    handleTenantPushSubscriptionChange(event, worker)
    await settled()
    expect(fetch).toHaveBeenCalledOnce()
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/tenant/push-subscriptions')
    expect(init).toMatchObject({ method: 'PUT', credentials: 'same-origin' })
    expect(JSON.parse(String(init.body))).toEqual({ endpoint: 'https://fcm.googleapis.com/fcm/send/new', keys })
  })

  it('resubscribes with the old application server key when the browser gives no new subscription', async () => {
    const { worker, fetch, subscribe } = scope()
    const applicationServerKey = new Uint8Array([4, 1, 2]).buffer
    subscribe.mockResolvedValue(subscription('https://web.push.apple.com/again'))
    const { event, settled } = extendable({ oldSubscription: { options: { applicationServerKey } } })
    handleTenantPushSubscriptionChange(event, worker)
    await settled()
    expect(subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey })
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('lets the endpoint expire quietly when the session is gone (401/403) or nothing can be resubscribed', async () => {
    const denied = scope()
    denied.fetch.mockResolvedValue(new Response(null, { status: 401 }))
    const one = extendable({ newSubscription: subscription('https://fcm.googleapis.com/fcm/send/x') })
    handleTenantPushSubscriptionChange(one.event, denied.worker)
    await expect(one.settled()).resolves.toBeUndefined()
    expect(denied.fetch).toHaveBeenCalledOnce()

    const empty = scope()
    const two = extendable({})
    handleTenantPushSubscriptionChange(two.event, empty.worker)
    await expect(two.settled()).resolves.toBeUndefined()
    expect(empty.fetch).not.toHaveBeenCalled()
    expect(empty.subscribe).not.toHaveBeenCalled()
  })
})
