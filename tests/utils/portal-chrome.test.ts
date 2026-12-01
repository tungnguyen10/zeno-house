import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { isPortalComposeQuery, isPortalTextEntry, portalRouteHasBack } from '~/utils/tenant-portal/chrome'

describe('portal chrome route rules (D4)', () => {
  it.each([
    ['/portal', {}, false],
    ['/portal/invoices', {}, false],
    ['/portal/room', {}, false],
    ['/portal/requests', {}, false],
    ['/portal/profile', {}, false],
    ['/portal/notifications', {}, false],
    ['/portal/invoices/inv-1', {}, true],
    ['/portal/notifications/n-1', {}, true],
    ['/portal/profile/edit', {}, true],
    ['/portal/profile/password', {}, true],
    ['/portal/requests', { compose: '1' }, true],
    ['/portal/requests', { intent: 'payment-report', invoiceId: 'inv-1' }, true],
    ['/portal/requests', { intent: 'unknown' }, false],
    ['/portal/invoices/', {}, false],
  ])('%s %j has a back affordance: %s', (path, query, expected) => {
    expect(portalRouteHasBack(path, query)).toBe(expected)
  })

  it('recognises only the supported compose intents', () => {
    expect(isPortalComposeQuery({ compose: '1' })).toBe(true)
    expect(isPortalComposeQuery({ intent: 'profile-correction' })).toBe(true)
    expect(isPortalComposeQuery({ compose: '0' })).toBe(false)
    expect(isPortalComposeQuery({})).toBe(false)
  })

  it.each([
    ['/portal/invoices/inv-1', 'app/pages/portal/invoices/[id].vue'],
    ['/portal/notifications/n-1', 'app/pages/portal/notifications/[id].vue'],
    ['/portal/profile/edit', 'app/pages/portal/profile/edit.vue'],
    ['/portal/profile/password', 'app/pages/portal/profile/password.vue'],
    ['/portal', 'app/pages/portal/index.vue'],
    ['/portal/invoices', 'app/pages/portal/invoices/index.vue'],
    ['/portal/room', 'app/pages/portal/room.vue'],
    ['/portal/profile', 'app/pages/portal/profile/index.vue'],
    ['/portal/notifications', 'app/pages/portal/notifications/index.vue'],
  ])('agrees with the header back declared by %s', (path, file) => {
    const declaredBack = !/setChrome\(\{[^}]*back: null/.test(readFileSync(resolve(file), 'utf8'))
    expect(portalRouteHasBack(path, {})).toBe(declaredBack)
  })

  it('treats typing fields as text entry and leaves toggles and buttons alone', () => {
    const make = (html: string) => {
      const host = document.createElement('div')
      host.innerHTML = html
      return host.firstElementChild
    }
    expect(isPortalTextEntry(make('<input type="text">'))).toBe(true)
    expect(isPortalTextEntry(make('<input>'))).toBe(true)
    expect(isPortalTextEntry(make('<input type="tel">'))).toBe(true)
    expect(isPortalTextEntry(make('<textarea></textarea>'))).toBe(true)
    expect(isPortalTextEntry(make('<div contenteditable="true"></div>'))).toBe(true)
    expect(isPortalTextEntry(make('<input type="checkbox">'))).toBe(false)
    expect(isPortalTextEntry(make('<input type="radio">'))).toBe(false)
    expect(isPortalTextEntry(make('<input type="file">'))).toBe(false)
    expect(isPortalTextEntry(make('<input type="text" readonly>'))).toBe(false)
    expect(isPortalTextEntry(make('<button>Gửi</button>'))).toBe(false)
    expect(isPortalTextEntry(null)).toBe(false)
  })
})
