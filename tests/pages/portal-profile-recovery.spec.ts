import { mount, flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import type { TenantDocument } from '~/types/tenant-portal'
import ProfilePage from '~/pages/portal/profile/index.vue'

const profile = ref<unknown>({ id: 'tenant-a', fullName: 'Khách giả lập' })
const profileError = ref<unknown>(null)
const profileStatus = ref('success')
const identityError = ref<unknown>(null)
const identityRefresh = vi.fn(async () => {})
const profileRefresh = vi.fn(async () => {})
const logout = vi.fn(async () => {})
const toastError = vi.fn()
const toastSuccess = vi.fn()
const documents = ref<TenantDocument[]>([])
const opening = ref<string | null>(null)
const openErrors = ref<Record<string, string>>({})
const openDocument = vi.fn()
const uploadDocument = vi.fn()
const removeDocument = vi.fn()
const sessionKey = ref('portal-tenant-a-profile-actions')

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

const stubs = {
  PortalButton: { props: ['loading'], template: '<button :disabled="loading"><slot /></button>' },
  PortalCard: { template: '<section><slot /></section>' },
  PortalProfileDossier: { template: '<div data-test="dossier"><slot name="identity-images" /></div>' },
  PortalBottomSheet: { props: ['modelValue', 'title'], template: '<section v-if="modelValue" data-test="document-removal"><h2>{{title}}</h2><slot /></section>' },
  PortalSkeleton: true,
  PortalIdentityImageSlot: { template: '<div class="identity-slot">Chưa có ảnh</div>' },
  PortalEmptyState: { props: ['title', 'description', 'actionLabel'], emits: ['action'], template: '<section class="empty"><h2>{{title}}</h2><p>{{description}}</p><button @click="$emit(\'action\')">{{actionLabel}}</button></section>' },
  NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
  IconShield: true, IconLock: true, IconChevronRight: true, IconDocument: true, IconDocumentText: true,
  IconPlus: true, IconLogOut: true, IconTrash: true,
}

beforeEach(() => {
  vi.clearAllMocks()
  profile.value = { id: 'tenant-a', fullName: 'Khách giả lập' }
  profileError.value = null
  profileStatus.value = 'success'
  identityError.value = null
  documents.value = []
  opening.value = null
  openErrors.value = {}
  uploadDocument.mockReset()
  removeDocument.mockReset()
  sessionKey.value = 'portal-tenant-a-profile-actions'
  logout.mockResolvedValue(undefined)
  vi.stubGlobal('definePageMeta', vi.fn())
  vi.stubGlobal('usePortalSessionKey', () => sessionKey)
  vi.stubGlobal('usePortalChrome', () => ({ setChrome: vi.fn() }))
  vi.stubGlobal('usePortalToast', () => ({ error: toastError, success: toastSuccess }))
  vi.stubGlobal('useAuth', () => ({ logout }))
  vi.stubGlobal('usePortalProfile', () => ({ profile, error: profileError, status: profileStatus, refresh: profileRefresh }))
  vi.stubGlobal('usePortalContract', () => ({ contract: ref(null) }))
  vi.stubGlobal('usePortalIdentityImages', () => ({ images: ref({ frontSignedUrl: null, backSignedUrl: null }), status: ref('success'), error: identityError, refresh: identityRefresh }))
  vi.stubGlobal('usePortalDocuments', () => ({
    documents, status: ref('success'), error: ref(null), refresh: vi.fn(), uploading: ref(false), progress: ref(0),
    opening, openErrors, open: openDocument, removing: ref([]), upload: uploadDocument, remove: removeDocument,
  }))
})

describe('profile recovery stays available', () => {
  it('keeps the current profile mounted while the shared bootstrap refreshes', async () => {
    const wrapper = mount(ProfilePage, { global: { stubs } })
    const dossier = wrapper.get('[data-test="dossier"]').element
    profileStatus.value = 'pending'
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[data-test="dossier"]').element).toBe(dossier)
    wrapper.unmount()
  })

  it('distinguishes an identity fetch error from missing images and retries the endpoint', async () => {
    identityError.value = new Error('Unavailable')
    const wrapper = mount(ProfilePage, { global: { stubs } })
    expect(wrapper.text()).toContain('Không tải được ảnh định danh')
    expect(wrapper.find('.identity-slot').exists()).toBe(false)
    const retry = wrapper.get('[role="alert"]').findAll('button').find(button => button.text().includes('Thử lại'))!
    await retry.trigger('click')
    expect(identityRefresh).toHaveBeenCalledOnce()
    wrapper.unmount()
  })

  it('allows logout even when the account no longer has a readable tenant profile', async () => {
    profile.value = null
    profileError.value = new Error('Tenant unavailable')
    const wrapper = mount(ProfilePage, { global: { stubs } })
    expect(wrapper.text()).toContain('Không tải được hồ sơ')
    const button = wrapper.findAll('button').find(item => item.text().includes('Đăng xuất'))!
    await button.trigger('click')
    expect(logout).toHaveBeenCalledOnce()
    wrapper.unmount()
  })

  it('shows a sign-out failure and permits another attempt', async () => {
    logout.mockRejectedValueOnce(new Error('Sign-out unavailable'))
    const wrapper = mount(ProfilePage, { global: { stubs } })
    const button = wrapper.findAll('button').find(item => item.text().includes('Đăng xuất'))!
    await button.trigger('click')
    await flushPromises()
    expect(toastError).toHaveBeenCalledOnce()
    expect(button.attributes('disabled')).toBeUndefined()
    await button.trigger('click')
    expect(logout).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('offers owned access actions for saved files instead of navigating cached signed links', async () => {
    documents.value = [
      { id: 'available', name: 'Có thể mở.pdf', mimeType: 'application/pdf', size: 1024, createdAt: '', signedUrl: 'https://example.test/expired' },
      { id: 'unavailable', name: 'Đã lưu.pdf', mimeType: 'application/pdf', size: 2048, createdAt: '', signedUrl: null },
    ]
    const wrapper = mount(ProfilePage, { global: { stubs } })

    expect(wrapper.find('a[href="https://example.test/expired"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Tệp đã lưu, nhưng chưa mở được. Chọn tệp để thử lại.')
    await wrapper.get('button[aria-label="Mở Có thể mở.pdf"]').trigger('click')
    expect(openDocument).toHaveBeenCalledWith('available')
    await wrapper.get('button[aria-label="Thử mở lại Đã lưu.pdf"]').trigger('click')
    expect(openDocument).toHaveBeenCalledWith('unavailable')

    opening.value = 'unavailable'
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('Đang mở…')
    expect(wrapper.get('button[aria-label="Thử mở lại Đã lưu.pdf"]').attributes('aria-busy')).toBe('true')
    expect(wrapper.get('button[aria-label="Mở Có thể mở.pdf"]').attributes('disabled')).toBeDefined()
    opening.value = null
    openErrors.value = { unavailable: 'Chưa mở được tài liệu. Vui lòng thử lại.' }
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[role="alert"]').text()).toContain('Vui lòng thử lại.')
    expect(wrapper.get('button[aria-label="Thử mở lại Đã lưu.pdf"]').attributes('disabled')).toBeUndefined()
    wrapper.unmount()
  })

  it('confirms a saved upload even when its initial access link is unavailable', async () => {
    const saved: TenantDocument = {
      id: 'saved', name: 'Đã lưu.pdf', mimeType: 'application/pdf', size: 3, createdAt: '', signedUrl: null,
    }
    uploadDocument.mockImplementation(async () => {
      documents.value = [saved]
      return saved
    })
    const wrapper = mount(ProfilePage, { global: { stubs } })
    const file = new File(['pdf'], saved.name, { type: saved.mimeType })
    const input = wrapper.get('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [file], configurable: true })

    await input.trigger('change')
    await flushPromises()

    expect(uploadDocument).toHaveBeenCalledOnce()
    expect(toastSuccess).toHaveBeenCalledWith('Đã lưu tài liệu. Chọn tệp trong danh sách để thử mở lại.')
    expect(toastError).not.toHaveBeenCalled()
    expect(wrapper.get('button[aria-label="Thử mở lại Đã lưu.pdf"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('keeps a new removal busy when an earlier A-session removal settles after A → B → A', async () => {
    const firstRemoval = deferred<undefined>()
    const currentRemoval = deferred<undefined>()
    removeDocument.mockReturnValueOnce(firstRemoval.promise).mockReturnValueOnce(currentRemoval.promise)
    documents.value = [
      { id: 'first', name: 'Tệp trước.pdf', mimeType: 'application/pdf', size: 3, createdAt: '', signedUrl: null },
      { id: 'current', name: 'Tệp hiện tại.pdf', mimeType: 'application/pdf', size: 3, createdAt: '', signedUrl: null },
    ]
    const wrapper = mount(ProfilePage, { global: { stubs } })
    await wrapper.findAll('button[aria-label^="Xóa tài liệu "]')[0]!.trigger('click')
    await wrapper.get('[data-test="document-removal"]').findAll('button')[1]!.trigger('click')
    sessionKey.value = 'portal-tenant-b-profile-actions'
    await wrapper.vm.$nextTick()
    sessionKey.value = 'portal-tenant-a-profile-actions'
    await wrapper.vm.$nextTick()

    await wrapper.findAll('button[aria-label^="Xóa tài liệu "]')[1]!.trigger('click')
    await wrapper.get('[data-test="document-removal"]').findAll('button')[1]!.trigger('click')
    expect(removeDocument.mock.calls).toEqual([['first'], ['current']])
    firstRemoval.reject(new DOMException('Cancelled', 'AbortError'))
    await flushPromises()

    const confirmation = wrapper.get('[data-test="document-removal"]')
    expect(confirmation.text()).toContain('Tệp hiện tại.pdf')
    expect(confirmation.findAll('button')[1]!.attributes('disabled')).toBeDefined()
    expect(toastSuccess).not.toHaveBeenCalled()
    expect(toastError).not.toHaveBeenCalled()

    currentRemoval.resolve(undefined)
    await flushPromises()
    expect(wrapper.find('[data-test="document-removal"]').exists()).toBe(false)
    expect(toastSuccess).toHaveBeenCalledExactlyOnceWith('Đã xóa tài liệu.')
    wrapper.unmount()
  })

  it.each(['account round trip', 'page disposal'])('suppresses late upload feedback after %s', async (transition) => {
    const upload = deferred<TenantDocument>()
    uploadDocument.mockReturnValueOnce(upload.promise)
    const wrapper = mount(ProfilePage, { global: { stubs } })
    const input = wrapper.get('input[type="file"]')
    Object.defineProperty(input.element, 'files', {
      value: [new File(['pdf'], 'Tài liệu.pdf', { type: 'application/pdf' })], configurable: true,
    })
    await input.trigger('change')
    if (transition === 'account round trip') {
      sessionKey.value = 'portal-tenant-b-profile-actions'
      await wrapper.vm.$nextTick()
      sessionKey.value = 'portal-tenant-a-profile-actions'
      await wrapper.vm.$nextTick()
    }
    else wrapper.unmount()

    upload.resolve({ id: 'old', name: 'Tài liệu.pdf', mimeType: 'application/pdf', size: 3, createdAt: '', signedUrl: null })
    await flushPromises()
    expect(toastSuccess).not.toHaveBeenCalled()
    expect(toastError).not.toHaveBeenCalled()
    if (transition === 'account round trip') wrapper.unmount()
  })

  it('suppresses a late removal error after the page is disposed', async () => {
    const removal = deferred<undefined>()
    removeDocument.mockReturnValueOnce(removal.promise)
    documents.value = [{ id: 'old', name: 'Tài liệu.pdf', mimeType: 'application/pdf', size: 3, createdAt: '', signedUrl: null }]
    const wrapper = mount(ProfilePage, { global: { stubs } })
    await wrapper.get('button[aria-label^="Xóa tài liệu "]').trigger('click')
    await wrapper.get('[data-test="document-removal"]').findAll('button')[1]!.trigger('click')
    wrapper.unmount()

    removal.reject(new Error('Removal unavailable'))
    await flushPromises()
    expect(toastError).not.toHaveBeenCalled()
    expect(toastSuccess).not.toHaveBeenCalled()
  })
})

describe('account screen structure', () => {
  const structureStubs = {
    ...stubs,
    // Mirrors the real dossier headings so the page-level group order is checked end to end.
    PortalProfileDossier: {
      template: '<div><h2>Thông tin cá nhân</h2><h2>Giấy tờ tùy thân</h2><slot name="identity-images" /><a href="/portal/requests?intent=profile-correction">Yêu cầu chỉnh sửa</a></div>',
    },
    PortalPushDeviceSetting: { template: '<div data-test="push-setting" />' },
    PortalThemeSetting: { template: '<div data-test="theme-setting" />' },
    ClientOnly: { template: '<div><slot /></div>' },
  }

  it('lists the account groups in order with sign out last', () => {
    const wrapper = mount(ProfilePage, { global: { stubs: structureStubs } })
    const headingLabels = ['Thông tin cá nhân', 'Giấy tờ tùy thân', 'Giấy tờ đã tải lên', 'Bảo mật', 'Thông báo', 'Giao diện']
    const headings = wrapper.findAll('h2')
    const labels = [...headingLabels, 'Đăng xuất']
    const nodes = headingLabels.map((label) => {
      const heading = headings.find(item => item.text() === label)
      expect(heading, `group heading "${label}" is rendered`).toBeDefined()
      return heading!.element
    })
    const signOut = wrapper.findAll('button').find(item => item.text().includes('Đăng xuất'))
    expect(signOut, 'sign-out control is rendered').toBeDefined()
    nodes.push(signOut!.element)
    const outOfOrder = labels.filter((label, index) =>
      index > 0 && !(nodes[index - 1]!.compareDocumentPosition(nodes[index]!) & Node.DOCUMENT_POSITION_FOLLOWING))
    expect(outOfOrder, 'each group must follow the previous group in page order').toEqual([])
    wrapper.unmount()
  })

  it('keeps uploaded documents inside the identity-documents group before password and notifications', () => {
    const wrapper = mount(ProfilePage, { global: { stubs: structureStubs } })
    const html = wrapper.html()
    const documents = html.indexOf('profile-documents-heading')
    expect(documents).toBeGreaterThan(html.indexOf('Giấy tờ tùy thân'))
    expect(documents).toBeLessThan(html.indexOf('profile-security-heading'))
    expect(html.indexOf('data-test="push-setting"')).toBeLessThan(html.indexOf('data-test="theme-setting"'))
    wrapper.unmount()
  })

  it('keeps identity values out of route queries and storage', () => {
    profile.value = { id: 'tenant-a', fullName: 'Khách giả lập', idNumber: '012345678901' }
    const wrapper = mount(ProfilePage, { global: { stubs: structureStubs } })
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
    for (const link of wrapper.findAll('a')) expect(link.attributes('href')).not.toMatch(/cccd|\d{9,}/i)
    wrapper.unmount()
  })
})
