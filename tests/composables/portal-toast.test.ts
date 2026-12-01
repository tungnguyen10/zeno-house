import { afterEach, describe, expect, it } from 'vitest'
import { usePortalToast } from '~/composables/tenant-portal/usePortalToast'

describe('usePortalToast timing', () => {
  afterEach(() => {
    usePortalToast().toasts.value = []
  })

  it('keeps errors visible long enough to read and act on while successes stay brief', () => {
    const toast = usePortalToast()
    toast.success('Đã lưu.')
    toast.error('Chưa lưu được. Vui lòng thử lại.')

    const [success, error] = toast.toasts.value
    expect(success?.remaining).toBe(3500)
    expect(error?.remaining).toBeGreaterThanOrEqual(8000)
  })
})
