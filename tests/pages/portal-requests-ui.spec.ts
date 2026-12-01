import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createSSRApp, nextTick, reactive, ref } from 'vue'
import { renderToString } from '@vue/server-renderer'
import RequestsPage from '~/pages/portal/requests.vue'
import { usePortalUnsavedChanges } from '~/composables/tenant-portal/usePortalUnsavedChanges'
import type { TenantSupportRequest } from '~/types/tenant-portal'

const page = readFileSync(resolve('app/pages/portal/requests.vue'), 'utf8')

describe('portal requests refreshed UI', () => {
  it('uses the shared page rhythm, list status badge, and card skeletons', () => {
    expect(page).toContain('px-4 py-5 lg:px-8 lg:py-8')
    expect(page).toContain('<PortalStatusBadge :status="request.status" />')
    expect(page).toContain('data-request-skeleton')
    expect(page).toContain('portal-type-heading')
    expect(page).toContain('portal-type-caption')
  })

  it('uses portal text controls for readable mobile form text and unified errors', () => {
    expect(page.match(/<PortalInput/g)).toHaveLength(4)
    expect(page).toContain('textarea')
    expect(page).not.toContain('<PortalTextField')
    expect(page).toContain(':error="formErrors.title"')
    expect(page).toContain(':error="formErrors.description"')
    expect(page.match(/<input/g)).toHaveLength(1)
    expect(page).toContain('type="file"')
  })

  it('gives the attachment field a visible focus and error relationship', () => {
    expect(page).toContain('focus-within:ring-2')
    expect(page).toMatch(/<label[^>]*border-portal-border-control[^>]*>/)
    expect(page).toContain(':aria-describedby="attachmentError ? \'request-attachment-error\' : undefined"')
    expect(page).toContain('id="request-attachment-error"')
  })
})

// Exercise the actual intent/create lifecycle; these mocks never call a business API.

const route = reactive({ query: {} as Record<string, unknown> })
const contract = ref<unknown>({ id: 'fixture-contract' })
const housingStatus = ref('success')
const submit = vi.fn(async () => false)
const apiError = ref<string | null>(null)
const toastSuccess = vi.fn()
const toastError = vi.fn()
const setChrome = vi.fn()
function makeList() {
  return {
    items: ref<TenantSupportRequest[]>([]),
    status: ref('success'),
    error: ref<unknown>(null),
    hasMore: ref(false),
    loadMore: vi.fn(),
    loadingMore: ref(false),
    loadMoreError: ref<string | null>(null),
    refresh: vi.fn(async () => {}),
  }
}
const open = makeList()
const resolved = makeList()
const refresh = vi.fn(async () => {})
const loadDetail = vi.fn()
const loadInvoiceContext = vi.fn()
const invoiceId = '10000000-0000-4000-8000-000000000001'
const submitting = ref(false)
const progress = ref(0)
const sessionKey = ref('portal-tenant-a-requests')
// Minimal vue-router stand-in: same-route query changes run the update guard first.
let updateGuard: ((to: { query: Record<string, unknown> }) => unknown) | null = null
async function navigateQuery(to: { path?: string, query?: Record<string, unknown> }) {
  const target = { query: to.query ?? {} }
  const allowed = updateGuard ? await updateGuard(target) : true
  if (allowed === false) return
  route.query = target.query
}
const router = {
  push: vi.fn(navigateQuery),
  replace: vi.fn(navigateQuery),
  back: vi.fn(),
}
const fieldStub = { props: ['modelValue', 'label', 'error', 'readonly', 'disabled', 'maxlength'], emits: ['update:modelValue'], template: '<label>{{label}}<input :data-label="label" :value="modelValue" :readonly="readonly" :disabled="disabled" :maxlength="maxlength" :aria-invalid="error ? \'true\' : undefined" @input="$emit(\'update:modelValue\', $event.target.value)" /><span>{{error}}</span></label>' }
const stubs = {
  Teleport: { template: '<div data-teleport><slot /></div>' },
  IconPlus: true, IconMessageCircle: true, IconDocumentText: true, IconChevronRight: true, PortalSkeleton: true, PortalStatusBadge: true,
  PortalCard: { template: '<section><slot /></section>' },
  PortalBottomSheet: { props: ['modelValue', 'title'], template: '<section v-if="modelValue" role="dialog" :aria-label="title"><h2>{{title}}</h2><slot /></section>' },
  PortalPullToRefresh: { props: ['onRefresh'], template: '<div><slot /></div>' },
  PortalButton: { props: ['loading', 'disabled', 'type'], template: '<button :type="type || \'button\'" :disabled="disabled || loading"><slot /></button>' },
  PortalEmptyState: { props: ['title', 'description'], template: '<section>{{title}} {{description}}</section>' },
  PortalInput: fieldStub,
}
beforeEach(() => {
  vi.clearAllMocks()
  route.query = {}
  contract.value = { id: 'fixture-contract' }
  housingStatus.value = 'success'
  apiError.value = null
  submit.mockResolvedValue(false)
  for (const list of [open, resolved]) {
    list.items.value = []
    list.status.value = 'success'
    list.error.value = null
    list.hasMore.value = false
    list.loadingMore.value = false
    list.loadMoreError.value = null
  }
  refresh.mockImplementation(async () => {})
  loadDetail.mockResolvedValue(null)
  loadInvoiceContext.mockResolvedValue({ invoiceId, invoiceCode: 'INV-2026-001', buildingName: 'Tòa A', roomNumber: 'A101' })
  submitting.value = false
  progress.value = 0
  sessionKey.value = 'portal-tenant-a-requests'
  vi.stubGlobal('definePageMeta', () => {})
  vi.stubGlobal('useRoute', () => route)
  vi.stubGlobal('usePortalChrome', () => ({ setChrome }))
  vi.stubGlobal('usePortalToast', () => ({ success: toastSuccess, error: toastError }))
  vi.stubGlobal('usePortalUnsavedChanges', usePortalUnsavedChanges)
  vi.stubGlobal('onBeforeRouteLeave', vi.fn())
  updateGuard = null
  vi.stubGlobal('onBeforeRouteUpdate', (guard: typeof updateGuard) => { updateGuard = guard })
  vi.stubGlobal('useRouter', () => router)
  vi.stubGlobal('usePortalContract', () => ({ contract, status: housingStatus, error: ref(null), refresh: vi.fn() }))
  vi.stubGlobal('usePortalRequests', () => ({ sessionKey, open, resolved, refresh, loadDetail, loadInvoiceContext, submit, submitting, progress, apiError }))
})

describe('profile correction request intent', () => {
  it.each(['identity', 'disposal'])('ignores submission feedback after %s changes', async (change) => {
    route.query = { intent: 'profile-correction' }
    let finish!: (value: boolean) => void
    submit.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const wrapper = mount(RequestsPage, { global: { stubs } })
    await wrapper.get('[data-label="Mô tả"]').setValue('A pending request')
    await wrapper.get('form').trigger('submit')
    if (change === 'identity') sessionKey.value = 'portal-tenant-b-requests'
    else wrapper.unmount()
    finish(false)
    await flushPromises()
    expect(toastSuccess).not.toHaveBeenCalled()
    expect(toastError).not.toHaveBeenCalled()
    if (change === 'identity') wrapper.unmount()
  })

  it('opens creation with a fixed title while ignoring supplied identity query values', async () => {
    route.query = { intent: 'profile-correction', full_name: 'Do not copy', id_number: 'PRIVATE' }
    const wrapper = mount(RequestsPage, { global: { stubs } })
    expect((wrapper.get('[data-label="Tiêu đề"]').element as HTMLInputElement).value).toBe('Yêu cầu chỉnh sửa hồ sơ')
    expect(wrapper.text()).toContain('Thông tin hồ sơ chỉ thay đổi sau khi ban quản lý đối chiếu và cập nhật.')
    expect(wrapper.text()).toContain('một tệp PDF')
    expect(wrapper.html()).not.toContain('PRIVATE')
    await wrapper.get('[data-label="Mô tả"]').setValue('Nội dung giả lập')
    route.query = { intent: 'profile-correction', id_number: 'ANOTHER' }
    await nextTick()
    expect((wrapper.get('[data-label="Mô tả"]').element as HTMLInputElement).value).toBe('Nội dung giả lập')
    expect(submit).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('keeps rejected correction text in memory and shows the server message', async () => {
    route.query = { intent: 'profile-correction' }
    submit.mockImplementationOnce(async () => { apiError.value = 'Không gửi được yêu cầu giả lập'; return false })
    const wrapper = mount(RequestsPage, { global: { stubs } })
    await wrapper.get('[data-label="Mô tả"]').setValue('Sửa thông tin giả lập')
    await wrapper.get('form').trigger('submit')
    expect(submit).toHaveBeenCalledWith({ title: 'Yêu cầu chỉnh sửa hồ sơ', description: 'Sửa thông tin giả lập', attachment: undefined })
    expect(wrapper.text()).toContain('Không gửi được yêu cầu giả lập')
    expect((wrapper.get('[data-label="Mô tả"]').element as HTMLInputElement).value).toBe('Sửa thông tin giả lập')
    expect(toastSuccess).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('keeps the typed request form mounted while housing refreshes and blocks submission until resolved', async () => {
    route.query = { intent: 'profile-correction' }
    const wrapper = mount(RequestsPage, { global: { stubs } })
    await wrapper.get('[data-label="Mô tả"]').setValue('Draft after selecting an attachment')
    const input = wrapper.get('[data-label="Mô tả"]').element
    housingStatus.value = 'pending'
    await nextTick()
    expect(wrapper.get('[data-label="Mô tả"]').element).toBe(input)
    expect((input as HTMLInputElement).value).toBe('Draft after selecting an attachment')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()
    await wrapper.get('form').trigger('submit')
    expect(submit).not.toHaveBeenCalled()
    housingStatus.value = 'success'
    await nextTick()
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeUndefined()
    wrapper.unmount()
  })

  it('confirms submission without claiming the profile changed', async () => {
    route.query = { intent: 'profile-correction' }
    submit.mockResolvedValue(true)
    const wrapper = mount(RequestsPage, { global: { stubs } })
    await wrapper.get('[data-label="Mô tả"]').setValue('Nội dung giả lập')
    await wrapper.get('form').trigger('submit')
    expect(toastSuccess).toHaveBeenCalledWith('Đã gửi yêu cầu, thông tin hồ sơ chưa thay đổi')
    expect(wrapper.find('form').exists()).toBe(false)
    wrapper.unmount()
  })

  it('does not offer an unroutable correction form without active housing', () => {
    route.query = { intent: 'profile-correction' }
    contract.value = null
    const wrapper = mount(RequestsPage, { global: { stubs } })
    expect(wrapper.text()).toContain('Vui lòng liên hệ trực tiếp ban quản lý.')
    expect(wrapper.find('form').exists()).toBe(false)
    expect(submit).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})

describe('request list pull to refresh', () => {
  it('refreshes both lists and reports the real outcome', async () => {
    refresh.mockImplementationOnce(async () => { open.error.value = new Error('offline') })
    const wrapper = mount(RequestsPage, { global: { stubs } })
    const onRefresh = wrapper.findComponent(stubs.PortalPullToRefresh).props('onRefresh') as () => Promise<boolean>
    await expect(onRefresh()).resolves.toBe(false)
    refresh.mockImplementationOnce(async () => { open.error.value = null })
    await expect(onRefresh()).resolves.toBe(true)
    refresh.mockImplementationOnce(async () => { resolved.error.value = new Error('offline') })
    await expect(onRefresh()).resolves.toBe(false)
    expect(refresh).toHaveBeenCalledTimes(3)
    wrapper.unmount()
  })
})

describe('request compose navigation', () => {
  it('opens a new request in the URL with a header back to the list', async () => {
    const wrapper = mount(RequestsPage, { global: { stubs } })
    expect(wrapper.find('form').exists()).toBe(false)
    await wrapper.get('[data-create-request]').trigger('click')
    await flushPromises()
    expect(router.push).toHaveBeenCalledWith({ query: { compose: '1' } })
    expect(wrapper.find('form').exists()).toBe(true)
    expect(setChrome).toHaveBeenLastCalledWith({ title: 'Yêu cầu mới', back: '/portal/requests' })
    wrapper.unmount()
  })

  it('returns to the list when history goes back from a clean compose URL', async () => {
    route.query = { compose: '1' }
    const wrapper = mount(RequestsPage, { global: { stubs } })
    expect(wrapper.find('form').exists()).toBe(true)
    await navigateQuery({ query: {} })
    await flushPromises()
    expect(wrapper.find('form').exists()).toBe(false)
    expect(setChrome).toHaveBeenLastCalledWith({ title: 'Hỗ trợ', back: null })
    wrapper.unmount()
  })

  it('keeps a changed draft on back until the tenant confirms the discard', async () => {
    route.query = { compose: '1' }
    const wrapper = mount(RequestsPage, { global: { stubs } })
    await wrapper.get('[data-label="Tiêu đề"]').setValue('Vòi nước bị rò rỉ')
    const back = navigateQuery({ query: {} })
    await flushPromises()
    expect(wrapper.text()).toContain('Bỏ yêu cầu đang soạn?')
    await wrapper.findAll('button').find(button => button.text() === 'Tiếp tục soạn')!.trigger('click')
    await back
    await flushPromises()
    expect(route.query).toEqual({ compose: '1' })
    expect((wrapper.get('[data-label="Tiêu đề"]').element as HTMLInputElement).value).toBe('Vòi nước bị rò rỉ')
    wrapper.unmount()
  })

  it('leaves compose through the router when cancelled and after a successful submit', async () => {
    route.query = { intent: 'profile-correction' }
    submit.mockResolvedValue(true)
    const wrapper = mount(RequestsPage, { global: { stubs } })
    await wrapper.get('[data-label="Mô tả"]').setValue('Sai ngày sinh')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(router.replace).toHaveBeenCalledWith({ path: '/portal/requests' })
    expect(route.query).toEqual({})
    expect(wrapper.find('form').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('support detail and safe draft workflow', () => {
  const request: TenantSupportRequest = {
    id: 'request-1', tenantId: 'tenant-1', buildingId: 'building-1', contractId: 'contract-1',
    invoiceId: null, invoiceCode: null,
    title: 'A complete long request title', description: 'Full request body\nSecond line with all the details.',
    status: 'in_progress', attachmentSignedUrl: null, attachmentUnavailable: true,
    publicResponse: 'Maintenance will visit tomorrow.\nPlease be available.', respondedAt: '2026-11-26T10:00:00.000Z',
    createdAt: '2026-11-25T10:00:00.000Z', updatedAt: '2026-11-26T10:00:00.000Z',
  }

  it('renders a matching pending shell on SSR without an unauthenticated imperative preview request', async () => {
    route.query = { intent: 'payment-report', invoiceId }
    const app = createSSRApp(RequestsPage)
    for (const [name, component] of Object.entries(stubs)) {
      if (name !== 'Teleport') app.component(name, component === true ? { template: '<span />' } : component)
      else app.component('Teleport', { template: '<div />' })
    }
    const html = await renderToString(app)
    expect(html).toContain('Đang xác định hóa đơn và nơi tiếp nhận')
    expect(html).not.toContain('<form')
    expect(loadInvoiceContext).not.toHaveBeenCalled()
  })

  it('opens complete detail with local dates, public response and recoverable attachment failure', async () => {
    open.items.value = [request]
    loadDetail.mockResolvedValue({ ...request, publicResponse: 'The latest public response.' })
    const wrapper = mount(RequestsPage, { global: { stubs } })
    await wrapper.get('[data-request-row="request-1"]').trigger('click')
    await flushPromises()
    const dialog = wrapper.get('[role="dialog"]')
    expect(dialog.text()).toContain(request.title)
    expect(dialog.text()).toContain(request.description)
    expect(dialog.text()).toContain('The latest public response.')
    expect(dialog.text()).toContain('Đã gửi:')
    expect(dialog.text()).toContain('Cập nhật:')
    expect(dialog.text()).not.toContain('T10:00:00.000Z')
    expect(dialog.text()).toContain('nội dung yêu cầu vẫn được lưu')
    expect(loadDetail).toHaveBeenCalledWith('request-1')
    loadDetail.mockRejectedValueOnce(new Error('offline'))
    await dialog.get('button').trigger('click')
    await flushPromises()
    expect(dialog.text()).toContain('Chưa tải được cập nhật mới')
    expect(dialog.text()).toContain(request.description)
    wrapper.unmount()
  })

  it('requires an explicit discard before leaving a changed request draft', async () => {
    route.query = { intent: 'profile-correction' }
    const wrapper = mount(RequestsPage, { global: { stubs } })
    await wrapper.get('[data-label="Mô tả"]').setValue('Unsaved evidence description')
    await wrapper.findAll('button').find(button => button.text() === 'Hủy')!.trigger('click')
    expect(wrapper.text()).toContain('Bỏ yêu cầu đang soạn?')
    expect(wrapper.find('form').exists()).toBe(true)
    await wrapper.findAll('button').find(button => button.text() === 'Tiếp tục soạn')!.trigger('click')
    await flushPromises()
    expect((wrapper.get('[data-label="Mô tả"]').element as HTMLInputElement).value).toBe('Unsaved evidence description')
    await wrapper.findAll('button').find(button => button.text() === 'Hủy')!.trigger('click')
    await wrapper.findAll('button').find(button => button.text() === 'Bỏ bản nháp')!.trigger('click')
    await flushPromises()
    expect(wrapper.find('form').exists()).toBe(false)
    expect(submit).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('shows the authorized payment reference and never trusts query financial claims', async () => {
    route.query = { intent: 'payment-report', invoiceId, invoice: 'FORGED-CODE', paid: 'true', amount: '1000000' }
    submit.mockResolvedValue(true)
    const wrapper = mount(RequestsPage, { global: { stubs } })
    await flushPromises()
    expect((wrapper.get('[data-label="Tiêu đề"]').element as HTMLInputElement).value).toBe('Yêu cầu đối chiếu thanh toán')
    expect(wrapper.text()).toContain('INV-2026-001')
    expect(wrapper.text()).toContain('Tòa A')
    expect(wrapper.text()).not.toContain('FORGED-CODE')
    expect((wrapper.get('[data-label="Mô tả"]').element as HTMLInputElement).value).not.toContain('1000000')
    expect(wrapper.text()).toContain('không tự xác nhận thanh toán')
    await wrapper.get('[data-label="Mô tả"]').setValue('Please check my transfer for INV-2026-001.')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(submit).toHaveBeenCalledWith({ title: 'Yêu cầu đối chiếu thanh toán', description: 'Please check my transfer for INV-2026-001.', attachment: undefined, invoiceId })
    expect(toastSuccess).toHaveBeenCalledWith('Đã gửi yêu cầu đối chiếu. Số dư hóa đơn chưa thay đổi.')
    wrapper.unmount()
  })

  it('ignores an invalid invoice code and retains edits if the route query changes', async () => {
    route.query = { intent: 'payment-report', invoiceId, invoice: '<private-invoice>' }
    const wrapper = mount(RequestsPage, { global: { stubs } })
    await flushPromises()
    expect((wrapper.get('[data-label="Mô tả"]').element as HTMLInputElement).value).not.toContain('private-invoice')
    await wrapper.get('[data-label="Mô tả"]').setValue('My unsent message')
    route.query = { intent: 'payment-report', invoiceId: '20000000-0000-4000-8000-000000000002', invoice: 'INV-OTHER' }
    await nextTick()
    expect((wrapper.get('[data-label="Mô tả"]').element as HTMLInputElement).value).toBe('My unsent message')
    await wrapper.get('form').trigger('submit')
    expect(submit).toHaveBeenCalledWith(expect.objectContaining({ invoiceId }))
    wrapper.unmount()
  })

  it('composes structured transfer details into the reconciliation request', async () => {
    route.query = { intent: 'payment-report', invoiceId }
    const wrapper = mount(RequestsPage, { global: { stubs } })
    await flushPromises()
    expect((wrapper.get('[data-label="Số tiền đã chuyển"]').element as HTMLInputElement).value).toBe('')
    await wrapper.get('[data-label="Số tiền đã chuyển"]').setValue('1.500.000')
    await wrapper.get('[data-label="Thời gian chuyển"]').setValue('2026-11-30T21:05')
    await wrapper.get('form').trigger('submit')
    expect(submit).toHaveBeenCalledWith({
      title: 'Yêu cầu đối chiếu thanh toán',
      description: 'Nhờ ban quản lý kiểm tra thanh toán cho hóa đơn được chọn.\nSố tiền đã chuyển: 1.500.000 ₫\nThời gian chuyển: 21:05 30/11/2026',
      attachment: undefined,
      invoiceId,
    })
    wrapper.unmount()
  })

  it('moves focus to the first invalid field when submission is blocked', async () => {
    route.query = { intent: 'payment-report', invoiceId }
    const wrapper = mount(RequestsPage, { global: { stubs }, attachTo: document.body })
    await flushPromises()
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(document.activeElement).toBe(wrapper.get('[data-label="Số tiền đã chuyển"]').element)
    wrapper.unmount()
  })

  it('requires payment context beyond the empty prefilled prompts', async () => {
    route.query = { intent: 'payment-report', invoiceId }
    const wrapper = mount(RequestsPage, { global: { stubs } })
    await flushPromises()
    await wrapper.get('form').trigger('submit')
    expect(wrapper.text()).toContain('Bổ sung số tiền, thời gian chuyển hoặc chọn minh chứng')
    expect(submit).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('allows an authorized historical report without current housing', async () => {
    route.query = { intent: 'payment-report', invoiceId }
    contract.value = null
    const wrapper = mount(RequestsPage, { global: { stubs } })
    expect(wrapper.find('form').exists()).toBe(false)
    await flushPromises()
    expect(wrapper.text()).toContain('Tòa A')
    await wrapper.get('[data-label="Mô tả"]').setValue('Đã chuyển khoản, nhờ kiểm tra.')
    await wrapper.get('form').trigger('submit')
    expect(submit).toHaveBeenCalledWith(expect.objectContaining({ invoiceId }))
    wrapper.unmount()
  })

  it('keeps a rejected invoice reference from falling back to the current building', async () => {
    route.query = { intent: 'payment-report', invoiceId }
    loadInvoiceContext.mockRejectedValueOnce({ data: { error: { message: 'Không tìm thấy hóa đơn' } } })
    const wrapper = mount(RequestsPage, { global: { stubs } })
    await flushPromises()
    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.text()).toContain('Không tìm thấy hóa đơn')
    expect(submit).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it.each([{ invoice: 'INV-OLD-CODE' }, { invoiceId: '../forged' }])('asks to select the invoice again for a missing or malformed stable reference: %j', async (query) => {
    route.query = { intent: 'payment-report', ...query }
    const wrapper = mount(RequestsPage, { global: { stubs } })
    await flushPromises()
    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.text()).toContain('Chọn lại hóa đơn')
    expect(loadInvoiceContext).not.toHaveBeenCalled()
    expect(submit).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('does not show an obsolete invoice preview after switching accounts', async () => {
    route.query = { intent: 'payment-report', invoiceId }
    let finish!: (value: unknown) => void
    loadInvoiceContext.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const wrapper = mount(RequestsPage, { global: { stubs } })
    sessionKey.value = 'portal-tenant-b-requests'
    finish({ invoiceId, invoiceCode: 'PRIVATE-OLD-INVOICE', buildingName: 'OLD-BUILDING', roomNumber: 'A101' })
    await flushPromises()
    expect(wrapper.text()).not.toContain('PRIVATE-OLD-INVOICE')
    expect(wrapper.find('form').exists()).toBe(false)
    wrapper.unmount()
  })

  it('allows removing an invalid optional file without blocking a text-only request', async () => {
    route.query = { intent: 'profile-correction' }
    const wrapper = mount(RequestsPage, { global: { stubs } })
    await wrapper.get('[data-label="Mô tả"]').setValue('A text-only request')
    const input = wrapper.get('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [new File(['bad'], 'bad.txt', { type: 'text/plain' })], configurable: true })
    await input.trigger('change')
    expect(wrapper.text()).toContain('Tệp phải là ảnh JPEG, PNG, WebP hoặc PDF.')
    await wrapper.findAll('button').find(button => button.text() === 'Bỏ tệp đã chọn')!.trigger('click')
    await wrapper.get('form').trigger('submit')
    expect(submit).toHaveBeenCalledWith({ title: 'Yêu cầu chỉnh sửa hồ sơ', description: 'A text-only request', attachment: undefined })
    wrapper.unmount()
  })

  it('shows measured upload progress and prevents closing during submission', async () => {
    route.query = { intent: 'profile-correction' }
    const wrapper = mount(RequestsPage, { global: { stubs } })
    const input = wrapper.get('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [new File(['evidence'], 'proof.pdf', { type: 'application/pdf' })], configurable: true })
    await input.trigger('change')
    submitting.value = true
    progress.value = 37
    await nextTick()
    expect(wrapper.get('progress').attributes('value')).toBe('37')
    expect(wrapper.text()).toContain('Đang tải tệp 37%')
    expect(wrapper.findAll('button').find(button => button.text() === 'Hủy')!.attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })

  it('exposes the next request page and its recoverable error without hiding history', async () => {
    open.items.value = [request]
    open.hasMore.value = true
    open.loadMoreError.value = 'Could not load older requests'
    const wrapper = mount(RequestsPage, { global: { stubs } })
    await wrapper.findAll('button').find(button => button.text() === 'Xem yêu cầu cũ hơn')!.trigger('click')
    expect(open.loadMore).toHaveBeenCalledTimes(1)
    expect(resolved.loadMore).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain(request.title)
    expect(wrapper.text()).toContain('Could not load older requests')
    wrapper.unmount()
  })

  it('closes locally retained request details immediately when the account changes', async () => {
    open.items.value = [request]
    const wrapper = mount(RequestsPage, { global: { stubs } })
    await wrapper.get('[data-request-row="request-1"]').trigger('click')
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true)
    open.items.value = []
    sessionKey.value = 'portal-tenant-b-requests'
    await nextTick()
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain(request.description)
    wrapper.unmount()
  })
})

describe('request topic shortcuts', () => {
  const titleValue = (wrapper: ReturnType<typeof mount>) => (wrapper.get('[data-label="Tiêu đề"]').element as HTMLInputElement).value
  const topicButton = (wrapper: ReturnType<typeof mount>, label: string) =>
    wrapper.get('[data-request-topics]').findAll('button').find(button => button.text() === label)!

  it('fills an empty title, toggles off and switches between topics', async () => {
    route.query = { compose: '1' }
    const wrapper = mount(RequestsPage, { global: { stubs } })
    await topicButton(wrapper, 'Sự cố nước').trigger('click')
    expect(titleValue(wrapper)).toBe('Sự cố nước')
    expect(topicButton(wrapper, 'Sự cố nước').attributes('aria-pressed')).toBe('true')
    await topicButton(wrapper, 'Sự cố điện').trigger('click')
    expect(titleValue(wrapper)).toBe('Sự cố điện')
    await topicButton(wrapper, 'Sự cố điện').trigger('click')
    expect(titleValue(wrapper)).toBe('')
    wrapper.unmount()
  })

  it('never overwrites a title the tenant typed', async () => {
    route.query = { compose: '1' }
    const wrapper = mount(RequestsPage, { global: { stubs } })
    await wrapper.get('[data-label="Tiêu đề"]').setValue('Cửa sổ bị kẹt')
    await topicButton(wrapper, 'Hỏng thiết bị').trigger('click')
    expect(titleValue(wrapper)).toBe('Cửa sổ bị kẹt')
    wrapper.unmount()
  })

  it.each(['profile-correction', 'payment-report'])('hides topics for the fixed-title %s intent', async (intent) => {
    route.query = { intent, invoiceId }
    const wrapper = mount(RequestsPage, { global: { stubs } })
    await flushPromises()
    expect(wrapper.find('[data-request-topics]').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('Hỗ trợ screen groups', () => {
  const base: TenantSupportRequest = {
    id: 'open-1', tenantId: 'tenant-1', buildingId: 'building-1', contractId: 'contract-1',
    invoiceId: null, invoiceCode: null, title: 'Vòi nước bị rò rỉ', description: 'Nước rò dưới bồn rửa.',
    status: 'new', attachmentSignedUrl: null, attachmentUnavailable: false, publicResponse: null, respondedAt: null,
    createdAt: '2026-11-25T10:00:00.000Z', updatedAt: '2026-11-25T10:00:00.000Z',
  }
  const openRequest: TenantSupportRequest = { ...base }
  const resolvedRequest: TenantSupportRequest = { ...base, id: 'resolved-1', title: 'Thay bóng đèn hành lang', status: 'resolved' }

  it('titles the screen Hỗ trợ and shows one primary create action', () => {
    const wrapper = mount(RequestsPage, { global: { stubs } })
    expect(setChrome).toHaveBeenLastCalledWith({ title: 'Hỗ trợ', back: null })
    expect(wrapper.findAll('[data-create-request]')).toHaveLength(1)
    expect(wrapper.get('[data-create-request]').text()).toContain('Tạo yêu cầu')
    wrapper.unmount()
  })

  it('keeps a single create action when both groups are empty', () => {
    const wrapper = mount(RequestsPage, { global: { stubs } })
    expect(wrapper.findAll('[data-create-request]')).toHaveLength(1)
    expect(wrapper.findAll('button').filter(button => button.text().includes('Tạo yêu cầu'))).toHaveLength(1)
    wrapper.unmount()
  })

  it('groups requests into Đang xử lý and Đã giải quyết from separate lists', () => {
    open.items.value = [openRequest]
    resolved.items.value = [resolvedRequest]
    const wrapper = mount(RequestsPage, { global: { stubs } })
    const openGroup = wrapper.get('[data-request-group="open"]')
    const resolvedGroup = wrapper.get('[data-request-group="resolved"]')
    expect(openGroup.text()).toContain('Đang xử lý')
    expect(openGroup.text()).toContain(openRequest.title)
    expect(openGroup.text()).not.toContain(resolvedRequest.title)
    expect(resolvedGroup.text()).toContain('Đã giải quyết')
    expect(resolvedGroup.text()).toContain(resolvedRequest.title)
    expect(resolvedGroup.text()).not.toContain(openRequest.title)
    wrapper.unmount()
  })

  it('shows the open empty copy and hides the resolved group when it is empty', () => {
    const wrapper = mount(RequestsPage, { global: { stubs } })
    expect(wrapper.get('[data-request-group="open"]').text()).toContain('Không có yêu cầu đang xử lý.')
    expect(wrapper.find('[data-request-group="resolved"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('paginates each group independently', async () => {
    open.items.value = [openRequest]
    resolved.items.value = [resolvedRequest]
    resolved.hasMore.value = true
    const wrapper = mount(RequestsPage, { global: { stubs } })
    expect(wrapper.get('[data-request-group="open"]').findAll('button').some(button => button.text() === 'Xem yêu cầu cũ hơn')).toBe(false)
    await wrapper.get('[data-request-group="resolved"]').findAll('button').find(button => button.text() === 'Xem yêu cầu cũ hơn')!.trigger('click')
    expect(resolved.loadMore).toHaveBeenCalledTimes(1)
    expect(open.loadMore).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('keeps a resolved list failure inside its own group', () => {
    open.items.value = [openRequest]
    resolved.error.value = new Error('offline')
    const wrapper = mount(RequestsPage, { global: { stubs } })
    expect(wrapper.get('[data-request-group="open"]').text()).toContain(openRequest.title)
    expect(wrapper.get('[data-request-group="resolved"]').text()).toContain('Không tải được yêu cầu đã giải quyết')
    wrapper.unmount()
  })

  it('uses the Đã giải quyết heading only in the group structure', () => {
    expect(page).toContain('data-request-group')
    expect(page).toContain('Đã giải quyết')
    expect(page).not.toContain('<Teleport to="#portal-header-action">')
  })

  it('keeps the unsaved draft in memory only', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    route.query = { compose: '1' }
    const wrapper = mount(RequestsPage, { global: { stubs } })
    await wrapper.get('[data-label="Tiêu đề"]').setValue('Vòi nước bị rò rỉ')
    await wrapper.get('[data-label="Mô tả"]').setValue('Nước rò dưới bồn rửa.')
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
    expect(setItem).not.toHaveBeenCalled()
    wrapper.unmount()
    setItem.mockRestore()
  })

  it('keeps the typed draft after a failed submit', async () => {
    route.query = { compose: '1' }
    submit.mockImplementationOnce(async () => { apiError.value = 'Không gửi được yêu cầu giả lập'; return false })
    const wrapper = mount(RequestsPage, { global: { stubs } })
    await wrapper.get('[data-label="Tiêu đề"]').setValue('Vòi nước bị rò rỉ')
    await wrapper.get('[data-label="Mô tả"]').setValue('Nước rò dưới bồn rửa.')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(submit).toHaveBeenCalledTimes(1)
    expect((wrapper.get('[data-label="Tiêu đề"]').element as HTMLInputElement).value).toBe('Vòi nước bị rò rỉ')
    expect((wrapper.get('[data-label="Mô tả"]').element as HTMLInputElement).value).toBe('Nước rò dưới bồn rửa.')
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
    wrapper.unmount()
  })
})
