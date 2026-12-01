import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (relative: string) => readFileSync(resolve(process.cwd(), relative), 'utf8')

const sw = read('app/service-worker/sw.ts')
const tenantNotifications = read('app/service-worker/tenant-notifications.ts')
const tenantPush = read('app/utils/pwa/tenant-push.ts')
const config = read('nuxt.config.ts')

const workerSources = { sw, tenantNotifications, tenantPush }

const DENYLIST = '{ denylist: [/^\\/api\\//, /^\\/auth\\//] }'

const findCachingStrategies = (source: string) =>
  source.match(/\b(CacheFirst|CacheOnly|StaleWhileRevalidate|NetworkFirst)\b/g) ?? []

const findCacheWrites = (source: string) =>
  source.match(/\bcaches\.open\(|\bcache\.(put|add|addAll)\(/g) ?? []

describe('service worker private-data policy', () => {
  it('serves navigations through NetworkOnly', () => {
    expect(sw).toContain("import { NetworkOnly } from 'workbox-strategies'")
    expect(sw).toContain('new NetworkOnly()')
    expect(sw).toContain('return await networkOnly.handle(options)')
  })

  it('never uses a caching strategy in the worker or its tenant push modules', () => {
    for (const [name, source] of Object.entries(workerSources)) {
      expect(findCachingStrategies(source), name).toEqual([])
    }
  })

  it('never writes to the Cache API in the worker or its tenant push modules', () => {
    for (const [name, source] of Object.entries(workerSources)) {
      expect(findCacheWrites(source), name).toEqual([])
    }
  })

  it('registers exactly one route, the navigation route, so no runtime cache targets /api/', () => {
    expect(sw.match(/registerRoute\(/g)).toHaveLength(1)
    expect(sw).toContain(`new NavigationRoute(`)
    expect(sw).toContain(DENYLIST)
    expect(sw.replace(DENYLIST, '')).not.toMatch(/\/api\//)
  })

  it('denylists /api and /auth navigations from the offline fallback', () => {
    expect(sw).toContain("OFFLINE_URL = '/offline'")
    expect(sw).toContain('const cached = await matchPrecache(OFFLINE_URL)')
  })

  it('precaches only the offline page, icons and favicon', () => {
    expect(config).toMatch(/globPatterns:\s*\["offline\.html", "icons\/\*\.png", "favicon\.ico"\]/)
    expect(config).not.toMatch(/runtimeCaching/)
  })

  it('detectors trip on the policy violations they guard against', () => {
    expect(findCachingStrategies('registerRoute(r, new CacheFirst())')).toEqual(['CacheFirst'])
    expect(findCachingStrategies('new StaleWhileRevalidate({ cacheName: "api" })')).toEqual(['StaleWhileRevalidate'])
    expect(findCachingStrategies('new NetworkFirst()')).toEqual(['NetworkFirst'])
    expect(findCacheWrites("const c = await caches.open('api'); await cache.put(req, res)")).toEqual([
      'caches.open(',
      'cache.put(',
    ])
    expect(findCacheWrites('cache.addAll(urls)')).toEqual(['cache.addAll('])
  })
})
