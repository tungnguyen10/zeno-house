import { beforeEach, describe, expect, it } from 'vitest'
import { vi } from 'vitest'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('../../../server/utils/db', () => ({ db: () => ({ rpc }) }))

const event = {} as never
const emptyBundle = { checkout: null, statement: null, depositHeld: 0, creditHeld: 0, refunds: [], sources: [] }
const input = { operation_id: 'op-1', amount: 500_000, reason: 'Thiếu 500.000đ tiền cọc' }

describe('CheckoutRepository.ackDepositShortfall', () => {
  beforeEach(() => vi.clearAllMocks())

  it('calls the new RPC with the contract id, actor id, and acknowledgement input', async () => {
    rpc.mockResolvedValue({ data: emptyBundle, error: null })
    const { CheckoutRepository } = await import('../../../server/repositories/checkout')
    await CheckoutRepository.ackDepositShortfall(event, 'contract-1', 'actor-1', input)
    expect(rpc).toHaveBeenCalledExactlyOnceWith('contract_checkout_ack_deposit_shortfall', {
      p_contract_id: 'contract-1', p_actor_id: 'actor-1', p_operation_id: 'op-1', p_amount: 500_000, p_reason: 'Thiếu 500.000đ tiền cọc',
    })
  })

  it.each([
    ['CHECKOUT_DEPOSIT_RECONCILIATION_REQUIRED', 422, 'Tiền cọc thực nhận chưa đủ so với hợp đồng. Ghi nhận khoản cọc còn thiếu hoặc xác nhận số cọc thực nhận trước khi quyết toán.'],
    ['CHECKOUT_DEPOSIT_SHORTFALL_CHANGED', 409, 'Số tiền cọc thực nhận vừa thay đổi. Tải lại và kiểm tra trước khi xác nhận.'],
    ['CHECKOUT_DEPOSIT_SHORTFALL_NONE', 422, 'Hợp đồng đã nhận đủ tiền cọc, không cần xác nhận thiếu cọc.'],
    ['CHECKOUT_DEPOSIT_ACK_CONFLICT', 409, 'Thao tác xác nhận này đã được ghi với nội dung khác.'],
    ['CHECKOUT_DEPOSIT_ACK_REASON_REQUIRED', 422, 'Nhập lý do xác nhận thiếu cọc.'],
  ])('maps %s to status %i with the exact Vietnamese message', async (code, status, message) => {
    rpc.mockResolvedValue({ data: null, error: { message: code } })
    const { CheckoutRepository } = await import('../../../server/repositories/checkout')
    const error = await CheckoutRepository.ackDepositShortfall(event, 'contract-1', 'actor-1', input).catch(e => e)
    expect(error.statusCode).toBe(status)
    expect(error.data.error.message).toBe(message)
    expect(error.data.error.details.reason).toBe(code)
  })

  it.each([
    ['CHECKOUT_ALREADY_CONFIRMED', 409],
    ['CHECKOUT_OPERATION_REQUIRED', 422],
    ['CHECKOUT_CONTRACT_NOT_FOUND', 404],
  ])('keeps mapping pre-existing %s as before (status %i)', async (code, status) => {
    rpc.mockResolvedValue({ data: null, error: { message: code } })
    const { CheckoutRepository } = await import('../../../server/repositories/checkout')
    const error = await CheckoutRepository.ackDepositShortfall(event, 'contract-1', 'actor-1', input).catch(e => e)
    expect(error.statusCode).toBe(status)
  })

  it('gives the ack path its own draft-required message', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'CHECKOUT_DRAFT_REQUIRED' } })
    const { CheckoutRepository } = await import('../../../server/repositories/checkout')
    const error = await CheckoutRepository.ackDepositShortfall(event, 'contract-1', 'actor-1', input).catch(e => e)
    expect(error.statusCode).toBe(422)
    expect(error.data.error.message).toBe('Cần lưu hồ sơ trả phòng trước khi xác nhận thiếu cọc.')
    expect(error.data.error.details.reason).toBe('CHECKOUT_DRAFT_REQUIRED')
  })

  it('maps a reused operation id (Postgres 23505) to the ack conflict instead of a 500', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint' } })
    const { CheckoutRepository } = await import('../../../server/repositories/checkout')
    const error = await CheckoutRepository.ackDepositShortfall(event, 'contract-1', 'actor-1', input).catch(e => e)
    expect(error.statusCode).toBe(409)
    expect(error.data.error.details.reason).toBe('CHECKOUT_DEPOSIT_ACK_CONFLICT')
  })

  it('fails with HTTP 503 CHECKOUT_DEPOSIT_ACK_NOT_READY when the RPC is not deployed yet', async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: 'PGRST202', message: 'Could not find the function public.contract_checkout_ack_deposit_shortfall' },
    })
    const { CheckoutRepository } = await import('../../../server/repositories/checkout')
    await expect(CheckoutRepository.ackDepositShortfall(event, 'contract-1', 'actor-1', input))
      .rejects.toMatchObject({ statusCode: 503, data: { error: { code: 'CHECKOUT_DEPOSIT_ACK_NOT_READY' } } })
  })

  it('does not silently fall back to an empty bundle for the missing RPC (unlike the read-only get call)', async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: '42883', message: 'function public.contract_checkout_ack_deposit_shortfall(...) does not exist' },
    })
    const { CheckoutRepository } = await import('../../../server/repositories/checkout')
    await expect(CheckoutRepository.ackDepositShortfall(event, 'contract-1', 'actor-1', input))
      .rejects.toMatchObject({ statusCode: 503 })
  })
})
