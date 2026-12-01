import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = process.cwd()

function source(path: string) {
  return readFileSync(resolve(root, path), 'utf8')
}

describe('portal interaction polish', () => {
  it('defines scoped motion tokens and removes route translation for reduced motion', () => {
    const styles = source('app/assets/scss/main.scss')

    expect(styles).toContain('--portal-motion-micro: 120ms')
    expect(styles).toContain('--portal-motion-short: 220ms')
    expect(styles).toContain('--portal-ease-out: cubic-bezier(0.16, 1, 0.3, 1)')
    expect(styles).toMatch(/prefers-reduced-motion:[\s\S]*?transform: none/)
  })

  it('switches tab roots instantly and slides only pushed screens in', () => {
    for (const root of ['index', 'invoices/index', 'room', 'requests', 'profile/index']) {
      expect(source(`app/pages/portal/${root}.vue`), root).toContain('pageTransition: false')
    }
    for (const pushed of ['invoices/[id]', 'notifications/index', 'notifications/[id]', 'profile/edit', 'profile/password']) {
      expect(source(`app/pages/portal/${pushed}.vue`), pushed).toContain("pageTransition: { name: 'portal-push', mode: 'out-in' }")
    }
    const styles = source('app/assets/scss/main.scss')
    expect(styles).toContain('.portal-push-enter-active')
    // The outgoing screen must not animate, otherwise out-in doubles the wait.
    expect(styles).not.toContain('portal-push-leave-active')
    expect(styles).not.toContain('portal-page-enter-active')
  })

  it('does not use transition-all in portal UI', () => {
    const files = [
      'app/components/portal/PortalBottomSheet.vue',
      'app/components/portal/PortalInstallPrompt.vue',
      'app/components/portal/PortalToastHost.vue',
    ]

    for (const file of files) {
      expect(source(file), file).not.toContain('transition-all')
    }
  })

  it('keeps close controls visibly focusable', () => {
    for (const file of [
      'app/components/portal/PortalBottomSheet.vue',
      'app/components/portal/PortalInstallPrompt.vue',
      'app/components/portal/PortalToastHost.vue',
    ]) {
      expect(source(file), file).toContain('focus-visible:ring-2')
    }
  })

  it('keeps the Apple install guide current and browser-neutral', () => {
    const prompt = source('app/components/portal/PortalInstallPrompt.vue')

    expect(prompt).toContain('useAuthStore()')
    expect(prompt).toContain('authStore.isAuthenticated')
    expect(prompt).toContain('Mở dưới dạng ứng dụng web')
    expect(prompt).toContain('Nếu không thấy lựa chọn này')
    expect(prompt).toContain("isPortalRoute.value ? resolvedTheme.value : 'dark'")
    expect(prompt).not.toContain('trên thanh công cụ Safari')
  })

  it('keeps the install banner from inheriting the full-height portal shell', () => {
    const prompt = source('app/components/portal/PortalInstallPrompt.vue')
    const styles = source('app/assets/scss/main.scss')

    expect(prompt).toContain('portal-shell portal-install-host')
    expect(styles).toMatch(
      /\.portal-shell\.portal-install-host\s*\{[\s\S]*?min-height:\s*0;[\s\S]*?background:\s*transparent;/,
    )
  })

  it('does not make the live-region status itself clickable', () => {
    const toast = source('app/components/portal/PortalToastHost.vue')

    const statusOpeningTag = toast.match(/<div[^>]*?:role="toast\.severity[\s\S]*?>/)?.[0]
    expect(statusOpeningTag).toBeDefined()
    expect(statusOpeningTag).not.toContain('@click')
    expect(toast).toContain('aria-label="Đóng thông báo"')
  })
})
