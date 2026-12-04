import { describe, expect, it } from 'vitest'
import { throwDbError } from '../../../server/utils/errors'

describe('checkout persistence boundary errors', () => {
  it('returns a safe conflict when an ordinary API tries to edit an allocated receipt', () => {
    expect(() => throwDbError({ code: 'P0001', message: 'CHECKOUT_RECEIPT_ALLOCATED' }, 'contractPayments.update'))
      .toThrow(expect.objectContaining({ statusCode: 409 }))
  })
})

describe('contract-payments deposit-receipt guard (D-11)', () => {
  it.each(['CHECKOUT_DEPOSIT_RECEIPT_ALLOCATED', 'CHECKOUT_RECEIPT_ALLOCATED'])(
    'maps %s to a 409 conflict with the specific receipt-allocated message when deleting or updating a deposit receipt',
    (code) => {
      let caught: unknown
      try {
        throwDbError({ code: 'P0001', message: code }, 'contractPayments.deleteById')
      }
      catch (error) {
        caught = error
      }
      expect(caught).toMatchObject({
        statusCode: 409,
        data: { error: { message: 'Khoản cọc này đã được dùng để cấn trừ hoặc hoàn tiền, không thể sửa hoặc xoá.', details: { reason: code } } },
      })
    },
  )
})
