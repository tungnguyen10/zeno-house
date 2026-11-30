import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PortalInvoicePaymentInstructions from '~/components/portal/PortalInvoicePaymentInstructions.vue'

const toast = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
}))

vi.mock('~/composables/tenant-portal/usePortalToast', () => ({
  usePortalToast: () => toast,
}))

const profile = {
  bankName: 'Vietcombank',
  accountHolder: 'ZENO HOUSE',
  accountNumber: '0123456789',
  transferContent: 'INV-2607-001 P101',
  qrImageUrl: 'https://signed.example/qr.png',
  logoImageUrl: null,
  snapshottedAt: '2026-07-01T00:00:00.000Z',
}

const stubs = {
  IconAlertCircle: true,
  IconCheckSmall: true,
  IconCopy: true,
  IconDownload: true,
  IconReceipt: true,
  PortalCard: { template: '<div><slot /></div>' },
  PortalButton: {
    props: ['ariaLabel', 'loading', 'disabled'],
    emits: ['click'],
    template: '<button v-bind="$attrs" :aria-label="ariaLabel" :aria-busy="loading" :disabled="disabled || loading" @click="$emit(\'click\')"><slot /></button>',
  },
}

describe('PortalInvoicePaymentInstructions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    })
  })

  it('makes an outstanding invoice actionable with amount, QR, and copy controls', () => {
    const wrapper = mount(PortalInvoicePaymentInstructions, {
      props: { profile, amount: 1_500_000, mode: 'outstanding' },
      global: { stubs },
    })

    expect(wrapper.text()).toContain('Thanh toán chuyển khoản')
    expect(wrapper.text()).toContain('Số tiền cần chuyển')
    expect(wrapper.text()).toContain('1.500.000')
    expect(wrapper.get('img[alt="Mã QR chuyển khoản"]').attributes('src')).toBe(profile.qrImageUrl)
    expect(wrapper.get('[aria-label="Sao chép số tài khoản"]')).toBeTruthy()
    expect(wrapper.get('[aria-label="Sao chép nội dung chuyển khoản"]')).toBeTruthy()
    expect(wrapper.get('[aria-label="Sao chép số tiền"]')).toBeTruthy()
  })

  it('keeps paid history read-only without amount, QR, or copy controls', () => {
    const wrapper = mount(PortalInvoicePaymentInstructions, {
      props: { profile, amount: 0, mode: 'history' },
      global: { stubs },
    })

    expect(wrapper.text()).toContain('Thông tin chuyển khoản khi phát hành')
    expect(wrapper.text()).not.toContain('Số tiền cần chuyển')
    expect(wrapper.find('img[alt="Mã QR chuyển khoản"]').exists()).toBe(false)
    expect(wrapper.find('[aria-label^="Sao chép"]').exists()).toBe(false)
  })

  it('explains a missing historical snapshot without inventing current details', () => {
    const wrapper = mount(PortalInvoicePaymentInstructions, {
      props: { profile: null, amount: 1_500_000, mode: 'outstanding' },
      global: { stubs },
    })

    expect(wrapper.text()).toContain('Chưa có thông tin chuyển khoản')
    expect(wrapper.text()).toContain('Liên hệ quản lý')
    expect(wrapper.text()).toContain('Liên hệ quản lý để xác nhận tài khoản nhận tiền')
  })

  it('offers the management contact when the transfer snapshot is missing (D7)', () => {
    const wrapper = mount(PortalInvoicePaymentInstructions, {
      props: { profile: null, amount: 1_500_000, mode: 'outstanding', contact: { phone: '0901234567', zalo: null } },
      global: { stubs: { ...stubs, PortalManagementContact: { props: ['contact'], template: '<a data-contact :href="`tel:${contact.phone}`" />' } } },
    })

    expect(wrapper.get('[data-contact]').attributes('href')).toBe('tel:0901234567')
  })

  it('does not render a contact block for a missing snapshot without a published contact (D7)', () => {
    const wrapper = mount(PortalInvoicePaymentInstructions, {
      props: { profile: null, amount: 1_500_000, mode: 'outstanding', contact: null },
      global: { stubs: { ...stubs, PortalManagementContact: { props: ['contact'], template: '<a data-contact />' } } },
    })

    expect(wrapper.find('[data-contact]').exists()).toBe(false)
  })

  it('keeps text details available when the QR asset is unavailable', () => {
    const wrapper = mount(PortalInvoicePaymentInstructions, {
      props: {
        profile: { ...profile, qrImageUrl: null },
        amount: 1_500_000,
        mode: 'outstanding',
      },
      global: { stubs },
    })

    expect(wrapper.text()).toContain('QR chưa khả dụng')
    expect(wrapper.text()).toContain(profile.accountNumber)
    expect(wrapper.text()).toContain(profile.transferContent)
  })

  it('copies the exact account number silently with an inline confirmation', async () => {
    const wrapper = mount(PortalInvoicePaymentInstructions, {
      props: { profile, amount: 1_500_000, mode: 'outstanding' },
      global: { stubs },
    })

    await wrapper.get('[aria-label="Sao chép số tài khoản"]').trigger('click')
    await vi.waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(profile.accountNumber)
      expect(wrapper.get('[data-copy-status]').text()).toBe('Đã sao chép số tài khoản')
    })
    expect(toast.success).not.toHaveBeenCalled()
    expect(wrapper.find('icon-check-small-stub').exists()).toBe(true)
  })

  it('copies the transfer amount as plain digits for the bank app', async () => {
    const wrapper = mount(PortalInvoicePaymentInstructions, {
      props: { profile, amount: 1_500_000, mode: 'outstanding' },
      global: { stubs },
    })

    await wrapper.get('[aria-label="Sao chép số tiền"]').trigger('click')
    await vi.waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith('1500000')
      expect(wrapper.get('[data-copy-status]').text()).toBe('Đã sao chép số tiền')
    })
  })

  it('ignores repeated copy taps while the clipboard request is in flight without a spinner', async () => {
    let resolveCopy: (() => void) | undefined
    vi.mocked(navigator.clipboard.writeText).mockImplementationOnce(
      () => new Promise<void>((resolve) => { resolveCopy = resolve }),
    )
    const wrapper = mount(PortalInvoicePaymentInstructions, {
      props: { profile, amount: 1_500_000, mode: 'outstanding' },
      global: { stubs },
    })

    const button = wrapper.get('[aria-label="Sao chép số tài khoản"]')
    await button.trigger('click')
    await button.trigger('click')

    expect(button.attributes('aria-busy')).not.toBe('true')
    expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(1)

    resolveCopy?.()
    await vi.waitFor(() => expect(wrapper.get('[data-copy-status]').text()).toBe('Đã sao chép số tài khoản'))
  })

  it('keeps the transfer content legible on a neutral surface', () => {
    const wrapper = mount(PortalInvoicePaymentInstructions, {
      props: { profile, amount: 1_500_000, mode: 'outstanding' },
      global: { stubs },
    })

    const content = wrapper.get('[data-transfer-content]')
    expect(content.text()).toBe(profile.transferContent)
    expect(content.classes()).toEqual(expect.arrayContaining(['text-base', 'text-portal-title', 'break-all']))
    expect(content.classes()).not.toContain('text-xs')
    expect(content.classes()).not.toContain('text-portal-accent')
  })

  it('puts a ~200 px QR and its save action first, with transfer details below (D6)', () => {
    const wrapper = mount(PortalInvoicePaymentInstructions, {
      props: { profile, amount: 1_500_000, mode: 'outstanding' },
      global: { stubs },
    })

    const qr = wrapper.get('img[alt="Mã QR chuyển khoản"]')
    expect(Number(qr.attributes('width'))).toBeGreaterThanOrEqual(192)
    expect(wrapper.get('[data-save-qr]').text()).toContain('Lưu mã QR')
    const html = wrapper.html()
    expect(html.indexOf('Mã QR chuyển khoản')).toBeLessThan(html.indexOf('data-save-qr'))
    expect(html.indexOf('data-save-qr')).toBeLessThan(html.indexOf('Số tiền cần chuyển'))
    expect(html.indexOf('Số tiền cần chuyển')).toBeLessThan(html.indexOf('data-transfer-content'))
  })

  it('names the action "Lưu hoặc chia sẻ mã QR" where the share sheet can take the image (D6)', async () => {
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true })
    Object.defineProperty(navigator, 'share', { configurable: true, value: vi.fn() })
    const wrapper = mount(PortalInvoicePaymentInstructions, {
      props: { profile, amount: 1_500_000, mode: 'outstanding' },
      global: { stubs },
    })
    await wrapper.vm.$nextTick()

    expect(wrapper.get('[data-save-qr]').text()).toContain('Lưu hoặc chia sẻ mã QR')
    Reflect.deleteProperty(navigator, 'canShare')
    Reflect.deleteProperty(navigator, 'share')
  })

  it('shows a compact notice instead of an empty QR square when the QR is unavailable (D6)', () => {
    const wrapper = mount(PortalInvoicePaymentInstructions, {
      props: { profile: { ...profile, qrImageUrl: null }, amount: 1_500_000, mode: 'outstanding' },
      global: { stubs },
    })

    expect(wrapper.find('[data-save-qr]').exists()).toBe(false)
    expect(wrapper.find('.aspect-square').exists()).toBe(false)
    expect(wrapper.get('[data-qr-unavailable]').text()).toContain('QR chưa khả dụng')
  })

  it('saves the QR through the share sheet when files can be shared', async () => {
    const blob = new Blob(['qr'], { type: 'image/png' })
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, blob: async () => blob } as Response)
    const share = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true })
    Object.defineProperty(navigator, 'share', { configurable: true, value: share })
    const wrapper = mount(PortalInvoicePaymentInstructions, {
      props: { profile, amount: 1_500_000, mode: 'outstanding' },
      global: { stubs },
    })

    await wrapper.get('[data-save-qr]').trigger('click')
    await vi.waitFor(() => expect(share).toHaveBeenCalledTimes(1))
    expect(fetchSpy).toHaveBeenCalledWith(profile.qrImageUrl, { cache: 'no-store' })
    expect(toast.error).not.toHaveBeenCalled()
    Reflect.deleteProperty(navigator, 'canShare')
    Reflect.deleteProperty(navigator, 'share')
    fetchSpy.mockRestore()
  })

  it('falls back to downloading the QR when iOS refuses the share sheet after the fetch', async () => {
    const blob = new Blob(['qr'], { type: 'image/png' })
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, blob: async () => blob } as Response)
    // Safari drops transient user activation during the fetch and rejects share().
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true })
    Object.defineProperty(navigator, 'share', { configurable: true, value: vi.fn().mockRejectedValue(new DOMException('No activation', 'NotAllowedError')) })
    const createObjectURL = vi.fn(() => 'blob:qr')
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL })
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const wrapper = mount(PortalInvoicePaymentInstructions, {
      props: { profile, amount: 1_500_000, mode: 'outstanding' },
      global: { stubs },
    })

    await wrapper.get('[data-save-qr]').trigger('click')
    await vi.waitFor(() => expect(click).toHaveBeenCalledTimes(1))
    expect(createObjectURL).toHaveBeenCalledWith(blob)
    expect(toast.error).not.toHaveBeenCalled()
    click.mockRestore()
    fetchSpy.mockRestore()
    Reflect.deleteProperty(navigator, 'canShare')
    Reflect.deleteProperty(navigator, 'share')
  })

  it('explains how to save manually when the QR cannot be downloaded', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'))
    const wrapper = mount(PortalInvoicePaymentInstructions, {
      props: { profile, amount: 1_500_000, mode: 'outstanding' },
      global: { stubs },
    })

    await wrapper.get('[data-save-qr]').trigger('click')
    await vi.waitFor(() => expect(toast.error).toHaveBeenCalledWith('Chưa lưu được mã QR. Hãy nhấn giữ ảnh QR để lưu.'))
    fetchSpy.mockRestore()
  })

  it('reports clipboard failure instead of claiming success', async () => {
    vi.mocked(navigator.clipboard.writeText).mockRejectedValueOnce(new Error('denied'))
    const wrapper = mount(PortalInvoicePaymentInstructions, {
      props: { profile, amount: 1_500_000, mode: 'outstanding' },
      global: { stubs },
    })

    await wrapper.get('[aria-label="Sao chép nội dung chuyển khoản"]').trigger('click')
    await vi.waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Không thể sao chép. Hãy nhấn giữ để sao chép thủ công.')
      expect(toast.success).not.toHaveBeenCalled()
    })
  })
})
