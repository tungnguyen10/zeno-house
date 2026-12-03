import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8')

describe('building inventory pages', () => {
  it('create page uses the floor generator', () => {
    const page = read('app/pages/dashboard/buildings/create.vue')
    expect(page).toContain('<RoomBatchGenerator')
    expect(page).not.toContain('label="Số lượng phòng"')
  })

  it('batch page loads existing rooms and offers template inventory', () => {
    const page = read('app/pages/dashboard/buildings/[id]/rooms/batch.vue')
    expect(page).toContain('existingRoomNumbers')
    expect(page).toContain('Áp dụng nội thất mẫu')
    expect(page).toContain('useRoomBatchCreate(')
    // Unlike create.vue, batch keeps the composable's sensible non-zero default.
    expect(page).toContain('useQuickRoomPreview({ enabled: true })')
    expect(page).not.toContain('initialRoomsPerFloor')
  })

  it('includes archived rooms and explains the bounded duplicate preview', () => {
    const page = read('app/pages/dashboard/buildings/[id]/rooms/batch.vue')
    expect(page).toContain('status: roomStatusSchema.options')
    expect(page).toContain('roomsPreviewIncomplete')
    expect(page).toContain('Hệ thống vẫn kiểm tra trùng khi tạo phòng.')
  })

  it('batch page links straight to the inventory template step', () => {
    expect(read('app/pages/dashboard/buildings/[id]/rooms/batch.vue')).toContain('#inventory-template')
  })

  it('settings page has the inventory template section with apply modal', () => {
    const page = read('app/pages/dashboard/buildings/[id]/settings.vue')
    const step = read('app/components/buildings/settings/steps/InventoryStep.vue')
    expect(page).toContain('<template #step-inventory-template>')
    expect(page).toContain('<InventoryStep')
    expect(step).toContain('<InventoryItemsEditor')
    expect(step).toContain('<InventoryApplyModal')
  })
})
