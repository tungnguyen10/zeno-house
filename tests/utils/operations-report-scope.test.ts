import { describe, expect, it } from 'vitest'
import { nextBuildingForScope } from '~/utils/data-scope'

describe('nextBuildingForScope', () => {
  const scoped = [{ id: 'a' }, { id: 'b' }]
  it('keeps the current building while it is in scope', () => expect(nextBuildingForScope('b', scoped)).toBe('b'))
  it('moves to the first in-scope building', () => expect(nextBuildingForScope('q', scoped)).toBe('a'))
  it('clears the selection when nothing is in scope', () => expect(nextBuildingForScope('a', [])).toBeNull())
})
