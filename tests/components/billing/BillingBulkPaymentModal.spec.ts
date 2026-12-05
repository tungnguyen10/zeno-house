import { mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import BillingBulkPaymentModal from '~/components/billing/BillingBulkPaymentModal.vue'
import UiCombobox from '~/components/ui/UiCombobox.vue'
import { buildInvoice } from '../../__fixtures__/billing/invoice'

const passthrough = defineComponent({
  template: '<div><slot /><slot name="footer" /></div>',
})

function mountModal() {
  return mount(BillingBulkPaymentModal, {
    props: { open: true, invoices: [buildInvoice()] },
    global: {
      components: { UiCombobox },
      stubs: {
        UiModal: passthrough,
        UiSection: passthrough,
        UiAlert: passthrough,
        UiTable: true,
        UiInput: true,
        UiDatePicker: true,
        UiButton: defineComponent({
          template: '<button type="button"><slot /></button>',
        }),
        IconCheckSmall: true,
        IconChevronDown: true,
        IconPlus: true,
        IconSpinner: true,
        IconX: true,
      },
    },
  })
}

describe('BillingBulkPaymentModal payment method', () => {
  it('records a preset method with its API value for every selected invoice', async () => {
    const wrapper = mountModal()
    await wrapper.setProps({ open: false, invoices: [buildInvoice(), buildInvoice({ id: 'invoice-2' })] })
    await wrapper.setProps({ open: true })

    await wrapper.get('[role="combobox"]').trigger('click')
    await wrapper.get('input[type="text"]').setValue('')
    await wrapper.findAll('[role="option"]').find(option => option.text() === 'Chuyển khoản')!.trigger('mousedown')
    await wrapper.findAll('button').find(button => button.text().startsWith('Ghi thu'))!.trigger('click')

    expect(wrapper.emitted('submit')?.[0]?.[0]).toEqual([
      expect.objectContaining({ invoice_id: 'invoice-1', payment_method: 'bank_transfer', amount: 3_500_000 }),
      expect.objectContaining({ invoice_id: 'invoice-2', payment_method: 'bank_transfer', amount: 3_500_000 }),
    ])
    wrapper.unmount()
  })

  it('records a trimmed custom method selected with Enter', async () => {
    const wrapper = mountModal()
    await wrapper.get('[role="combobox"]').trigger('click')
    await wrapper.get('input[type="text"]').setValue('  MoMo cá nhân  ')
    await wrapper.get('input[type="text"]').trigger('keydown', { key: 'Enter' })
    await wrapper.findAll('button').find(button => button.text().startsWith('Ghi thu'))!.trigger('click')

    expect(wrapper.emitted('submit')?.[0]?.[0]).toEqual([
      expect.objectContaining({ payment_method: 'MoMo cá nhân' }),
    ])
    wrapper.unmount()
  })

  it('preserves optional clearing and resets to cash when reopened', async () => {
    const wrapper = mountModal()
    await wrapper.get('button[aria-label="Xóa lựa chọn"]').trigger('click')
    await wrapper.findAll('button').find(button => button.text().startsWith('Ghi thu'))!.trigger('click')
    expect(wrapper.emitted('submit')?.[0]?.[0]).toEqual([
      expect.objectContaining({ payment_method: null }),
    ])

    await wrapper.setProps({ open: false })
    await wrapper.setProps({ open: true })
    expect(wrapper.get('[role="combobox"]').text()).toContain('Tiền mặt')
    wrapper.unmount()
  })

  it('prevents method changes while payments are being recorded', async () => {
    const wrapper = mountModal()
    await wrapper.setProps({ submitting: true })
    expect(wrapper.get('[role="combobox"]').attributes('disabled')).toBeDefined()
    await wrapper.get('[role="combobox"]').trigger('click')
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false)
    wrapper.unmount()
  })
})
