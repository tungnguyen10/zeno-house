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

  it('makes an outstanding invoice actionable with amount and copy controls', () => {
    const wrapper = mount(PortalInvoicePaymentInstructions, {
      props: { profile, amount: 1_500_000, mode: 'outstanding' },
      global: { stubs },
    })

    expect(wrapper.text()).toContain('Thanh toán chuyển khoản')
    expect(wrapper.text()).toContain('Số tiền cần chuyển')
    expect(wrapper.text()).toContain('1.500.000')
    expect(wrapper.get('[aria-label="Sao chép số tài khoản"]')).toBeTruthy()
    expect(wrapper.get('[aria-label="Sao chép nội dung chuyển khoản"]')).toBeTruthy()
    expect(wrapper.get('[aria-label="Sao chép số tiền"]')).toBeTruthy()
  })

  it('keeps paid history read-only without amount or copy controls', () => {
    const wrapper = mount(PortalInvoicePaymentInstructions, {
      props: { profile, amount: 0, mode: 'history' },
      global: { stubs },
    })

    expect(wrapper.text()).toContain('Thông tin chuyển khoản khi phát hành')
    expect(wrapper.text()).not.toContain('Số tiền cần chuyển')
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

  it('never renders a QR image, QR save action or QR notice', () => {
    const wrapper = mount(PortalInvoicePaymentInstructions, {
      props: { profile: { ...profile, qrImageUrl: 'https://signed.example/qr.png' }, amount: 1_500_000, mode: 'outstanding' },
      global: { stubs },
    })

    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.find('[data-save-qr]').exists()).toBe(false)
    expect(wrapper.find('[data-qr-unavailable]').exists()).toBe(false)
    expect(wrapper.text()).not.toMatch(/QR|VietQR/i)
    expect(wrapper.text()).toContain(profile.accountNumber)
    expect(wrapper.text()).toContain(profile.transferContent)
  })

  it('keeps copy actions for amount, account and transfer content', () => {
    const wrapper = mount(PortalInvoicePaymentInstructions, {
      props: { profile, amount: 1_500_000, mode: 'outstanding' },
      global: { stubs },
    })

    for (const label of ['Sao chép số tiền', 'Sao chép số tài khoản', 'Sao chép nội dung chuyển khoản']) {
      expect(wrapper.find(`[aria-label="${label}"]`).exists()).toBe(true)
    }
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

  it('shows the amount before the account and transfer content', () => {
    const wrapper = mount(PortalInvoicePaymentInstructions, {
      props: { profile, amount: 1_500_000, mode: 'outstanding' },
      global: { stubs },
    })

    const html = wrapper.html()
    expect(html.indexOf('Số tiền cần chuyển')).toBeLessThan(html.indexOf('Số tài khoản'))
    expect(html.indexOf('Số tài khoản')).toBeLessThan(html.indexOf('data-transfer-content'))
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
