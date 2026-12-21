import { describe, expect, it, vi } from 'vitest'
import { invoicePaymentConfirmationMessage, parseAiSseFrames, useAiChat } from '../../app/composables/useAiChat'

describe('AI SSE parser', () => {
  it('keeps fragmented frames until they are complete', () => {
    const first = parseAiSseFrames('data: {"type":"text-delta","text":"Xin')
    expect(first.events).toEqual([])
    expect(first.remainder).toContain('text-delta')

    const second = parseAiSseFrames(`${first.remainder} chào"}\n\n`)
    expect(second.events).toEqual([{ type: 'text-delta', text: 'Xin chào' }])
    expect(second.remainder).toBe('')
  })

  it('parses tool, action, error, and done events in order', () => {
    const source = [
      { type: 'tool-status', tool: 'get_meter_status', status: 'succeeded' },
      { type: 'action-plan', plan: { id: 'plan-1', status: 'pending' } },
      { type: 'error', error: { code: 'CONFLICT', message: 'Stale' } },
      {
        type: 'done', conversationId: 'conversation-1', requestId: 'request-1',
        model: 'fallback-model', requestedModel: 'primary-model', fallbackUsed: true, provider: 'openrouter',
      },
    ].map(event => `data: ${JSON.stringify(event)}\n\n`).join('')

    expect(parseAiSseFrames(source).events.map(event => event.type)).toEqual([
      'tool-status', 'action-plan', 'error', 'done',
    ])
  })

  it('ignores malformed frames without discarding later valid events', () => {
    const parsed = parseAiSseFrames('data: nope\n\ndata: {"type":"text-delta","text":"ok"}\n\n')
    expect(parsed.events).toEqual([{ type: 'text-delta', text: 'ok' }])
  })
})

describe('AI invoice payment confirmation feedback', () => {
  const paymentPlan = (count: number) => ({
    id: 'plan-1', actionType: 'record_invoice_payments', status: 'succeeded',
    result: {
      count, totalAmount: count === 1 ? 1_000_000 : 5_000_000,
      invoices: [{ roomNumber: '02' }],
    },
  }) as never

  it('formats single and batch payment success messages', () => {
    expect(invoicePaymentConfirmationMessage(paymentPlan(1), false))
      .toBe('Đã ghi thu phòng 02: 1.000.000 ₫.')
    expect(invoicePaymentConfirmationMessage(paymentPlan(5), false))
      .toBe('Đã ghi thu 5 phòng: 5.000.000 ₫.')
  })

  it('prioritizes the idempotent replay message', () => {
    expect(invoicePaymentConfirmationMessage(paymentPlan(1), true))
      .toBe('Các khoản thu này đã được ghi nhận trước đó.')
  })

  it('does not create a payment toast for another action type', () => {
    expect(invoicePaymentConfirmationMessage({ ...paymentPlan(1), actionType: 'issue_invoices' }, false)).toBeNull()
  })
})

describe('AI action message association', () => {
  it('attaches a streamed action plan only to the assistant message for that turn', async () => {
    vi.stubGlobal('useToast', () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }))
    vi.stubGlobal('useRoute', () => ({ name: 'dashboard', params: {} }))
    const actionPlan = {
      id: 'plan-1', conversationId: 'conversation-1', actionType: 'record_invoice_payments',
      status: 'pending', title: 'Ghi thu phòng 02', summary: 'Xác nhận ghi thu.',
      buildingId: 'building-1', preview: {}, warnings: [], expiresAt: '2026-08-03T12:00:00.000Z',
    }
    const body = [
      { type: 'text-delta', text: 'Hãy xác nhận khoản thu.' },
      { type: 'action-plan', plan: actionPlan },
      {
        type: 'done', conversationId: 'conversation-1', requestId: 'request-1',
        model: 'model', requestedModel: 'model', fallbackUsed: false, provider: 'openrouter',
      },
    ].map(event => `data: ${JSON.stringify(event)}\n\n`).join('')
    vi.stubGlobal('fetch', vi.fn(async () => new Response(body, {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' },
    })))

    const chat = useAiChat()
    chat.prompt.value = 'Ghi thu phòng 02.'
    await chat.send()

    expect(chat.messages.value[0]?.actionPlanIds).toEqual([])
    expect(chat.messages.value[1]?.actionPlanIds).toEqual(['plan-1'])
    expect(chat.actionPlansForMessage(chat.messages.value[1]!)).toEqual([actionPlan])
  })
})

describe('AI read answers and screen context', () => {
  const answer = {
    kind: 'answer', intent: 'overdue', text: 'Có 3 hóa đơn quá hạn.', asOf: '2026-12-21T03:00:00.000Z',
    scope: { dataScope: 'real', buildingCount: 2, buildingIds: ['a', 'b'], period: null },
    figures: { count: 3 }, total: 1, hasMore: false,
    links: [{ label: 'Hóa đơn quá hạn', href: '/dashboard/invoices?status=overdue' }],
    choices: [], source: 'deterministic',
  }

  function stubStream(events: object[]) {
    const body = events.map(event => `data: ${JSON.stringify(event)}\n\n`).join('')
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(body, {
      status: 200, headers: { 'Content-Type': 'text/event-stream' },
    }))
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  const done = {
    type: 'done', conversationId: 'conversation-1', requestId: 'request-1',
    model: 'deterministic', requestedModel: 'deterministic', fallbackUsed: false, provider: 'internal',
  }

  it('stores an answer event against the assistant message of that turn', async () => {
    vi.stubGlobal('useToast', () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }))
    vi.stubGlobal('useRoute', () => ({ name: 'dashboard', params: {} }))
    stubStream([{ type: 'text-delta', text: answer.text }, { type: 'answer', answer }, done])

    const chat = useAiChat()
    chat.prompt.value = 'Hóa đơn nào quá hạn?'
    await chat.send()

    expect(chat.answers.value.get(1)).toEqual(answer)
    expect(chat.answers.value.has(0)).toBe(false)
  })

  it('sends the screen and the building reference from the route', async () => {
    vi.stubGlobal('useToast', () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }))
    vi.stubGlobal('useRoute', () => ({ name: 'dashboard-buildings-id', params: { id: 'vinh-tan' } }))
    const fetchMock = stubStream([done])

    const chat = useAiChat()
    chat.prompt.value = 'Còn mấy phòng trống?'
    await chat.send()

    const body = JSON.parse(String(fetchMock.mock.calls[0]![1]!.body))
    expect(body.context).toEqual({ screen: 'building', buildingRef: 'vinh-tan' })
  })

  it('send(message) sends a choice without touching the draft', async () => {
    vi.stubGlobal('useToast', () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }))
    vi.stubGlobal('useRoute', () => ({ name: 'dashboard-invoices', params: {} }))
    const fetchMock = stubStream([done])

    const chat = useAiChat()
    chat.prompt.value = 'draft in progress'
    await chat.send('Vĩnh Tân — vinh-tan')

    const body = JSON.parse(String(fetchMock.mock.calls[0]![1]!.body))
    expect(body.message).toBe('Vĩnh Tân — vinh-tan')
    expect(body.context).toEqual({ screen: 'invoices' })
    expect(chat.prompt.value).toBe('draft in progress')
  })

  it('loads suggestions for the current screen and keeps them empty on failure', async () => {
    vi.stubGlobal('useToast', () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }))
    vi.stubGlobal('useRoute', () => ({ name: 'dashboard-buildings-id', params: { id: 'vinh-tan' } }))
    const fetchApi = vi.fn(async () => ({ data: { suggestions: ['Còn bao nhiêu phòng trống?'] } }))
    vi.stubGlobal('$fetch', fetchApi)

    const chat = useAiChat()
    await chat.loadSuggestions()
    expect(fetchApi).toHaveBeenCalledWith('/api/ai/suggestions', { query: { screen: 'building', buildingRef: 'vinh-tan' } })
    expect(chat.suggestions.value).toEqual(['Còn bao nhiêu phòng trống?'])

    vi.stubGlobal('$fetch', vi.fn(async () => { throw new Error('boom') }))
    await chat.loadSuggestions()
    expect(chat.suggestions.value).toEqual([])
  })
})
