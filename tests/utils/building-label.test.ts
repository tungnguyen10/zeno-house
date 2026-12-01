import { describe, expect, it } from 'vitest'
import { buildingOptionLabel } from '~/utils/building-label'

describe('buildingOptionLabel', () => {
  it('marks QA buildings in plain-text selectors without repeating a QA name', () => {
    expect(buildingOptionLabel({ name: 'Tòa A', isQa: false })).toBe('Tòa A')
    expect(buildingOptionLabel({ name: 'Tòa A' })).toBe('Tòa A')
    expect(buildingOptionLabel({ name: 'Thử nghiệm', isQa: true })).toBe('Thử nghiệm · QA')
    expect(buildingOptionLabel({ name: 'QA - Tòa A', isQa: true })).toBe('QA - Tòa A')
  })
})
