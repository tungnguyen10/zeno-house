import { computed, ref, toValue } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.stubGlobal('ref', ref)
vi.stubGlobal('computed', computed)
vi.stubGlobal('toValue', toValue)

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

async function composable() {
  return (await import('../../app/composables/buildings/useBuildingQaClone')).useBuildingQaClone
}

describe('useBuildingQaClone', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('prefills the QA name from the source building', async () => {
    vi.stubGlobal('apiFetch', vi.fn())
    const qa = (await composable())('toa-a', () => 'Tòa A')
    qa.reset()
    expect(qa.name.value).toBe('QA - Tòa A')
  })

  it('posts one idempotency key per dialog session and reuses it on retry', async () => {
    const apiFetch = vi.fn()
      .mockRejectedValueOnce({ data: { error: { message: 'Dữ liệu tòa gốc vừa thay đổi trong lúc sao chép. Vui lòng thử lại.' } } })
      .mockResolvedValueOnce({ data: { building: { id: 'qa-1', slug: 'qa-toa-a' }, replayed: false, counts: {} } })
    vi.stubGlobal('apiFetch', apiFetch)
    const qa = (await composable())('toa a', () => 'Tòa A')
    qa.reset()

    await expect(qa.submit()).resolves.toBeNull()
    expect(qa.error.value).toBe('Dữ liệu tòa gốc vừa thay đổi trong lúc sao chép. Vui lòng thử lại.')
    const result = await qa.submit()

    expect(result).toMatchObject({ building: { id: 'qa-1' } })
    expect(apiFetch).toHaveBeenCalledTimes(2)
    const [firstUrl, firstOptions] = apiFetch.mock.calls[0]!
    const [, secondOptions] = apiFetch.mock.calls[1]!
    expect(firstUrl).toBe('/api/buildings/toa%20a/qa-clone')
    expect(firstOptions).toMatchObject({ method: 'POST', body: { name: 'QA - Tòa A' } })
    expect(firstOptions.body.idempotency_key).toMatch(UUID)
    expect(secondOptions.body.idempotency_key).toBe(firstOptions.body.idempotency_key)
    expect(qa.error.value).toBeNull()

    qa.reset()
    await qa.submit()
    expect(apiFetch.mock.calls[2]![1].body.idempotency_key).not.toBe(firstOptions.body.idempotency_key)
  })

  it('validates the name on the client before calling the API', async () => {
    const apiFetch = vi.fn()
    vi.stubGlobal('apiFetch', apiFetch)
    const qa = (await composable())('toa-a', () => 'Tòa A')
    qa.reset()
    qa.name.value = 'Tòa A bản sao'

    await expect(qa.submit()).resolves.toBeNull()
    expect(qa.nameError.value).toBe('Tên tòa QA phải có chữ "QA"')
    expect(apiFetch).not.toHaveBeenCalled()
  })

  it('ignores a second submit while one is in flight', async () => {
    let resolve!: (value: unknown) => void
    const apiFetch = vi.fn(() => new Promise(r => { resolve = r }))
    vi.stubGlobal('apiFetch', apiFetch)
    const qa = (await composable())('toa-a', () => 'Tòa A')
    qa.reset()

    const pending = qa.submit()
    expect(qa.submitting.value).toBe(true)
    await expect(qa.submit()).resolves.toBeNull()
    resolve({ data: { building: { id: 'qa-1' }, replayed: false, counts: {} } })
    await pending
    expect(apiFetch).toHaveBeenCalledTimes(1)
    expect(qa.submitting.value).toBe(false)
  })
})
