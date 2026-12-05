import { describe, expect, it, vi } from 'vitest'

const pages = vi.hoisted(() => ({ range: vi.fn() }))
vi.mock('../../../server/utils/db', () => ({
  db: () => ({
    from: () => ({
      select: () => ({ neq: () => ({ order: () => ({ range: pages.range }) }) }),
    }),
  }),
}))

const ids = (from: number, count: number) => Array.from({ length: count }, (_, i) => ({ id: `t-${from + i}` }))

describe('TenantRepository.findAllActiveIds', () => {
  it('pages past the row cap until an empty page', async () => {
    pages.range
      .mockResolvedValueOnce({ data: ids(0, 1000), error: null })
      .mockResolvedValueOnce({ data: ids(1000, 250), error: null })
      .mockResolvedValueOnce({ data: [], error: null })
    const { TenantRepository } = await import('../../../server/repositories/tenants')
    const result = await TenantRepository.findAllActiveIds({ context: {} } as never)
    expect(result).toHaveLength(1250)
    expect(pages.range.mock.calls).toEqual([[0, 999], [1000, 1999], [1250, 2249]])
  })

  it('maps a database error to a 500', async () => {
    pages.range.mockReset().mockResolvedValue({ data: null, error: { message: 'boom' } })
    const { TenantRepository } = await import('../../../server/repositories/tenants')
    await expect(TenantRepository.findAllActiveIds({ context: {} } as never)).rejects.toMatchObject({ statusCode: 500 })
  })
})
