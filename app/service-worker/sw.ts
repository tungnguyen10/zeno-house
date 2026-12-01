// Custom PWA service worker (injectManifest). The app is server-rendered and
// pages may contain authenticated personal data, so navigations use NetworkOnly
// and are NEVER cached. Only the injected static build assets + the non-sensitive
// offline shell are precached. When a navigation fails (offline), we serve the
// precached offline shell instead of any authenticated content.
import { cleanupOutdatedCaches, matchPrecache, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { NetworkOnly } from 'workbox-strategies'
import {
  handleTenantNotificationClick,
  handleTenantPush,
  handleTenantPushSubscriptionChange,
  type TenantNotificationClickEventLike,
  type TenantPushEventLike,
  type TenantPushSubscriptionChangeEventLike,
  type TenantPushWorkerScope,
} from './tenant-notifications'

interface PrecacheEntry {
  url: string
  revision: string | null
}

interface ExtendableEventLike {
  waitUntil: (promise: Promise<unknown>) => void
}

interface MessageEventLike extends ExtendableEventLike {
  data?: { type?: string }
}

interface ServiceWorkerScope extends TenantPushWorkerScope {
  // workbox-build injects the precache manifest at the literal `self.__WB_MANIFEST`.
  __WB_MANIFEST: PrecacheEntry[]
  skipWaiting: () => void
  clients: TenantPushWorkerScope['clients'] & { claim: () => Promise<void> }
  addEventListener: {
    (type: 'activate', listener: (event: ExtendableEventLike) => void): void
    (type: 'message', listener: (event: MessageEventLike) => void): void
    (type: 'push', listener: (event: TenantPushEventLike) => void): void
    (type: 'notificationclick', listener: (event: TenantNotificationClickEventLike) => void): void
    (type: 'pushsubscriptionchange', listener: (event: TenantPushSubscriptionChangeEventLike) => void): void
  }
}

// Module-scoped ambient declaration shadows the DOM `self` with the SW surface
// we use, without pulling in the webworker lib globally. Keeps the literal
// `self.__WB_MANIFEST` that workbox-build searches for when injecting the manifest.
declare const self: ServiceWorkerScope

// @vite-pwa/nuxt strips ".html" from precache URLs, so the entry key is "/offline".
const OFFLINE_URL = '/offline'

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') event.waitUntil(Promise.resolve(self.skipWaiting()))
})
self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

// Tenant notifications (V1b): neutral alert + tab invalidation, guarded click target,
// and re-registration when the browser rotates the subscription.
self.addEventListener('push', event => handleTenantPush(event, self))
self.addEventListener('notificationclick', event => handleTenantNotificationClick(event, self))
self.addEventListener('pushsubscriptionchange', event => handleTenantPushSubscriptionChange(event, self))

cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)

// Navigations always hit the network; fall back to the offline shell when down.
const networkOnly = new NetworkOnly()
registerRoute(
  new NavigationRoute(
    async (options) => {
      try {
        return await networkOnly.handle(options)
      }
      catch {
        const cached = await matchPrecache(OFFLINE_URL)
        return cached ?? Response.error()
      }
    },
    { denylist: [/^\/api\//, /^\/auth\//] },
  ),
)
