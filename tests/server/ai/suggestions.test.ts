import { beforeEach, describe, expect, it, vi } from 'vitest'
import { aiSuggestionsQuerySchema } from '~/utils/validators/ai'
import { listAiSuggestions } from '../../../server/services/ai/read/suggestions'
import { PILOT_SUGGESTIONS } from '../../../server/services/ai/pilot-chat'
import { event, makeFakePorts, manager, owner, stubCapabilities } from './read/fake-ports'

vi.mock('#supabase/server', () => ({
  serverSupabaseServiceRole: vi.fn(),
  serverSupabaseClient: vi.fn(),
}))

let runtime: Record<string, unknown>
const ports = makeFakePorts({ dashboards: {} })

beforeEach(() => {
  stubCapabilities()
  runtime = { aiChatEnabled: true, aiReadPilot: true, public: {} }
  vi.stubGlobal('useRuntimeConfig', () => runtime)
})

describe('listAiSuggestions', () => {
  it('offers the overdue question to an owner on the dashboard', async () => {
    const suggestions = await listAiSuggestions(event, owner, { screen: 'dashboard' }, ports as never)
    expect(suggestions).toContain('Hóa đơn nào quá hạn?')
    expect(suggestions.length).toBeLessThanOrEqual(5)
  })

  it('drops money questions when the actor lacks billing.read', async () => {
    stubCapabilities(['billing.read'])
    const suggestions = await listAiSuggestions(event, manager, { screen: 'dashboard' }, ports as never)
    expect(suggestions).not.toContain('Hóa đơn nào quá hạn?')
    expect(suggestions).not.toContain('Tháng này thu được bao nhiêu?')
    expect(suggestions).toContain('Còn bao nhiêu phòng trống?')
  })

  it('offers the room question without dashboard.read only on a building screen', async () => {
    stubCapabilities(['dashboard.read'])
    const rooms = 'Còn bao nhiêu phòng trống?'
    for (const screen of ['dashboard', 'invoices', 'billing', 'contracts', 'other'] as const) {
      expect(await listAiSuggestions(event, owner, { screen }, ports as never), screen).not.toContain(rooms)
    }
    expect(await listAiSuggestions(event, owner, { screen: 'building', buildingRef: 'vinh-tan' }, ports as never)).toContain(rooms)
  })

  it('returns nothing while the pilot or the chat is off', async () => {
    runtime.aiReadPilot = false
    expect(await listAiSuggestions(event, owner, { screen: 'dashboard' }, ports as never)).toEqual([])
    runtime.aiReadPilot = true
    runtime.aiChatEnabled = false
    expect(await listAiSuggestions(event, owner, { screen: 'dashboard' }, ports as never)).toEqual([])
  })

  it('treats a building outside the scope as absent', async () => {
    const generic = PILOT_SUGGESTIONS.other.map(s => s.message)
    const outside = await listAiSuggestions(event, manager, { screen: 'building', buildingRef: 'thao-dien' }, ports as never)
    expect(outside).toEqual(generic)
    const inside = await listAiSuggestions(event, manager, { screen: 'building', buildingRef: 'vinh-tan' }, ports as never)
    expect(inside).toEqual(PILOT_SUGGESTIONS.building.map(s => s.message))
  })
})

describe('aiSuggestionsQuerySchema', () => {
  it('rejects an unknown screen with the project validation error (422) through parseQuery', () => {
    vi.stubGlobal('getQuery', () => ({ screen: 'admin-secrets' }))
    expect(() => parseQuery(event, aiSuggestionsQuerySchema)).toThrowError(expect.objectContaining({ statusCode: 422 }))
  })

  it('accepts a known screen with an optional building reference', () => {
    expect(aiSuggestionsQuerySchema.parse({ screen: 'building', buildingRef: 'vinh-tan' })).toEqual({
      screen: 'building', buildingRef: 'vinh-tan',
    })
  })
})
