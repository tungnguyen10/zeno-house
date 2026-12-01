import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import {
  PORTAL_PUSH_RELEASE_TIMEOUT_MS,
  createPortalPushController,
  releasePortalPushDevice,
  type PortalPushEnvironment,
  type PortalPushSubscriptionLike,
} from '~/composables/tenant-portal/usePortalPushSubscription'

const VAPID = 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U'
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/device-1'
const KEYS = { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) }

function fakeSubscription(endpoint = ENDPOINT, key: ArrayBuffer | null = null): PortalPushSubscriptionLike & { unsubscribe: ReturnType<typeof vi.fn> } {
  return {
    endpoint,
    options: { applicationServerKey: key },
    toJSON: () => ({ endpoint, keys: KEYS }),
    unsubscribe: vi.fn(async () => true),
  }
}

function environment(overrides: Partial<PortalPushEnvironment> = {}) {
  let current: ReturnType<typeof fakeSubscription> | null = null
  let permission: NotificationPermission = 'default'
  const manager = {
    getSubscription: vi.fn(async () => current),
    subscribe: vi.fn(async () => {
      current = fakeSubscription()
      return current
    }),
  }
  const env: PortalPushEnvironment = {
    vapidPublicKey: VAPID,
    supported: () => true,
    needsInstall: () => false,
    permission: () => permission,
    requestPermission: vi.fn(async () => {
      permission = 'granted'
      return permission
    }),
    pushManager: vi.fn(async () => manager),
    save: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
    userAgent: 'Test UA',
    ...overrides,
  }
  return {
    env,
    manager,
    setPermission: (value: NotificationPermission) => { permission = value },
    setSubscription: (value: ReturnType<typeof fakeSubscription> | null) => { current = value },
    current: () => current,
  }
}

function setup(env: PortalPushEnvironment, session = ref('portal-a')) {
  const scope = effectScope()
  const controller = scope.run(() => createPortalPushController({ env, sessionKey: session }))!
  return { controller, session, scope }
}

describe('portal push controller', () => {
  beforeEach(() => vi.useRealTimers())

  it('reports unsupported, not configured and iOS-install states without touching permissions', async () => {
    const unsupported = environment({ supported: () => false })
    const a = setup(unsupported.env)
    await a.controller.refresh()
    expect(a.controller.state.value).toBe('unsupported')

    const missingKey = environment({ vapidPublicKey: '' })
    const b = setup(missingKey.env)
    await b.controller.refresh()
    expect(b.controller.state.value).toBe('not-configured')

    const iosTab = environment({ needsInstall: () => true, supported: () => false })
    const c = setup(iosTab.env)
    await c.controller.refresh()
    expect(c.controller.state.value).toBe('needs-install')
    expect(await c.controller.enable()).toBe('needs-install')

    for (const env of [unsupported.env, missingKey.env, iosTab.env]) {
      expect(env.requestPermission).not.toHaveBeenCalled()
    }
  })

  it('never asks for permission while only reading state', async () => {
    const { env } = environment()
    const { controller } = setup(env)
    await controller.refresh()
    expect(controller.state.value).toBe('off')
    expect(controller.permission.value).toBe('default')
    expect(env.requestPermission).not.toHaveBeenCalled()
  })

  it('requests permission first, then subscribes and registers the device', async () => {
    const { env, manager } = environment()
    const { controller } = setup(env)
    await controller.refresh()

    expect(await controller.enable()).toBe('on')

    expect(env.requestPermission).toHaveBeenCalledOnce()
    expect(manager.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: expect.any(Uint8Array) })
    expect(env.save).toHaveBeenCalledWith({ endpoint: ENDPOINT, keys: KEYS, userAgent: 'Test UA' })
    expect(controller.state.value).toBe('on')
  })

  it('moves to denied without subscribing when the browser blocks notifications', async () => {
    const { env, manager, setPermission } = environment({
      requestPermission: vi.fn(async () => 'denied' as NotificationPermission),
    })
    const { controller } = setup(env)
    await controller.refresh()
    setPermission('denied')

    expect(await controller.enable()).toBe('denied')
    expect(controller.state.value).toBe('denied')
    expect(manager.subscribe).not.toHaveBeenCalled()

    const fresh = setup(env)
    await fresh.controller.refresh()
    expect(fresh.controller.state.value).toBe('denied')
  })

  it('keeps the device off and drops the local subscription when the server rejects it', async () => {
    const { env, current } = environment({ save: vi.fn(async () => { throw new Error('500') }) })
    const { controller } = setup(env)
    await controller.refresh()
    expect(await controller.enable()).toBe('error')
    expect(controller.state.value).toBe('off')
    expect(current()?.unsubscribe).toHaveBeenCalledOnce()
  })

  it('turns off by deleting the endpoint on the server before unsubscribing locally', async () => {
    const order: string[] = []
    const subscription = fakeSubscription()
    subscription.unsubscribe.mockImplementation(async () => { order.push('unsubscribe'); return true })
    const { env, setSubscription, setPermission } = environment({
      remove: vi.fn(async () => { order.push('delete') }),
    })
    setPermission('granted')
    setSubscription(subscription)
    const { controller } = setup(env)
    await controller.refresh()
    expect(controller.state.value).toBe('on')

    expect(await controller.disable()).toBe('off')
    expect(env.remove).toHaveBeenCalledWith(ENDPOINT)
    expect(order).toEqual(['delete', 'unsubscribe'])
    expect(controller.state.value).toBe('off')
  })

  it('ignores a slow enable that finishes after the account changed (A→B→A)', async () => {
    let releaseSave!: () => void
    const { env, current } = environment({
      save: vi.fn(() => new Promise<void>((resolve) => { releaseSave = resolve })),
    })
    const session = ref('portal-a')
    const { controller } = setup(env, session)
    await controller.refresh()
    const pending = controller.enable()
    await flushPromises()

    session.value = 'portal-b'
    await flushPromises()
    session.value = 'portal-a'
    await flushPromises()
    releaseSave()

    expect(await pending).toBe('cancelled')
    expect(current()?.unsubscribe).toHaveBeenCalled()
    expect(controller.busy.value).toBe(false)
  })

  it('re-subscribes with the configured key when the stored subscription used a rotated VAPID key', async () => {
    const stale = fakeSubscription('https://fcm.googleapis.com/fcm/send/old', new Uint8Array([4, 9, 9]).buffer)
    const { env, manager, setSubscription, setPermission } = environment()
    setPermission('granted')
    setSubscription(stale)
    const { controller } = setup(env)
    await controller.refresh()
    expect(stale.unsubscribe).toHaveBeenCalledOnce()
    expect(manager.subscribe).toHaveBeenCalledOnce()
    expect(env.save).toHaveBeenCalledOnce()
    expect(env.requestPermission).not.toHaveBeenCalled()
    expect(controller.state.value).toBe('on')
  })
})

describe('releasePortalPushDevice (logout)', () => {
  it('deletes the current endpoint and unsubscribes before sign-out', async () => {
    const subscription = fakeSubscription()
    const remove = vi.fn(async () => {})
    await releasePortalPushDevice({
      pushManager: async () => ({ getSubscription: async () => subscription }),
      remove,
    })
    expect(remove).toHaveBeenCalledWith(ENDPOINT)
    expect(subscription.unsubscribe).toHaveBeenCalledOnce()
  })

  it('still unsubscribes when the server call fails, and does nothing without a subscription', async () => {
    const subscription = fakeSubscription()
    await releasePortalPushDevice({
      pushManager: async () => ({ getSubscription: async () => subscription }),
      remove: async () => { throw new Error('offline') },
    })
    expect(subscription.unsubscribe).toHaveBeenCalledOnce()

    const remove = vi.fn()
    await releasePortalPushDevice({ pushManager: async () => null, remove })
    expect(remove).not.toHaveBeenCalled()
  })

  it('gives up after the bounded timeout so sign-out is never blocked', async () => {
    vi.useFakeTimers()
    const remove = vi.fn(() => new Promise<void>(() => {}))
    let done = false
    void releasePortalPushDevice({
      pushManager: async () => ({ getSubscription: async () => fakeSubscription() }),
      remove,
    }).then(() => { done = true })
    await vi.advanceTimersByTimeAsync(PORTAL_PUSH_RELEASE_TIMEOUT_MS)
    expect(done).toBe(true)
    expect(PORTAL_PUSH_RELEASE_TIMEOUT_MS).toBeLessThanOrEqual(2000)
    vi.useRealTimers()
  })
})
