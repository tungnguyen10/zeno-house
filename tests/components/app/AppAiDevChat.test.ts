import { mount } from '@vue/test-utils'
import { nextTick, reactive, ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AiActionPlanDto, AiReadAnswer } from '~/types/ai'
import AppAiDevChat from '../../../app/components/app/AppAiDevChat.vue'

const completedPayment: AiActionPlanDto = {
  id: 'plan-1',
  conversationId: 'conversation-1',
  actionType: 'record_invoice_payments',
  status: 'succeeded',
  title: 'Ghi thu phòng 02',
  summary: 'Đã ghi thu đủ.',
  buildingId: 'building-1',
  preview: {},
  warnings: [],
  expiresAt: '2026-08-03T12:00:00.000Z',
}

const iconStubs = {
  IconInfoCircle: true,
  IconMessageCircle: true,
  IconSend: true,
  IconTrash: true,
  IconX: true,
  IconArrowUpRight: true,
  IconMaximize: true,
  IconMinimize: true,
}

function mountChat() {
  return mount(AppAiDevChat, {
    global: {
      stubs: {
        AppAiActionCard: {
          props: ['plan'],
          template: '<div data-testid="action-card">{{ plan.title }}</div>',
        },
        NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
        ...iconStubs,
      },
    },
  })
}

function stubAiChat(options: {
  messages?: Array<{ role: 'user' | 'assistant', content: string, actionPlanIds: string[] }>
  actionPlans?: AiActionPlanDto[]
  answers?: Map<number, AiReadAnswer>
  suggestions?: string[]
} = {}) {
  const prompt = ref('')
  const send = vi.fn()
  const loadSuggestions = vi.fn(async () => {})
  const actionPlans = options.actionPlans ?? []

  vi.stubGlobal('useAiChat', () => ({
    conversationId: ref('conversation-1'),
    messages: ref(options.messages ?? []),
    actionPlans: ref(actionPlans),
    answers: ref(options.answers ?? new Map<number, AiReadAnswer>()),
    suggestions: ref(options.suggestions ?? []),
    loadSuggestions,
    prompt,
    sending: ref(false),
    canSend: ref(false),
    lastModel: ref(null),
    lastProvider: ref(null),
    lastToolCalls: ref([]),
    errorCode: ref(null),
    errorDetails: ref(null),
    actionErrors: ref({}),
    actionBusyId: ref(null),
    actionPlansForMessage: (message: { actionPlanIds: string[] }) =>
      actionPlans.filter(plan => message.actionPlanIds.includes(plan.id)),
    send,
    resume: vi.fn(),
    confirmAction: vi.fn(),
    cancelAction: vi.fn(),
    clearChat: vi.fn(),
    abort: vi.fn(),
  }))

  return { prompt, send, loadSuggestions }
}

const route = reactive({ name: 'dashboard', fullPath: '/dashboard', params: {} as Record<string, string> })

describe('AppAiDevChat', () => {
  beforeEach(() => {
    vi.stubGlobal('useRuntimeConfig', () => ({ public: { aiDevChatEnabled: true } }))
    Object.assign(route, { name: 'dashboard', fullPath: '/dashboard', params: {} })
    vi.stubGlobal('useRoute', () => route)
  })

  it('keeps a completed action beside the assistant message that created it', async () => {
    stubAiChat({
      messages: [
        { role: 'user', content: 'Ghi thu phòng 02.', actionPlanIds: [] },
        { role: 'assistant', content: 'Hãy xác nhận khoản thu.', actionPlanIds: ['plan-1'] },
        { role: 'user', content: 'Kỳ mới là tháng nào?', actionPlanIds: [] },
        { role: 'assistant', content: 'Kỳ mới là tháng 08/2026.', actionPlanIds: [] },
      ],
      actionPlans: [completedPayment],
    })
    const wrapper = mountChat()

    await wrapper.get('button').trigger('click')
    await nextTick()

    const html = wrapper.html()
    const cardIndex = html.indexOf('data-testid="action-card"')
    expect(html.indexOf('Hãy xác nhận khoản thu.')).toBeLessThan(cardIndex)
    expect(cardIndex).toBeLessThan(html.indexOf('Kỳ mới là tháng nào?'))
  })

  it('shows every operator-facing AI task in grouped suggestions', async () => {
    stubAiChat()
    const wrapper = mountChat()

    await wrapper.get('button').trigger('click')
    await nextTick()

    expect(wrapper.text()).toContain('Kỳ billing')
    expect(wrapper.text()).toContain('Chỉ số')
    expect(wrapper.text()).toContain('Hóa đơn')

    const expectedSuggestions = [
      'Mở kỳ billing hiện tại.',
      'Xem tổng quan kỳ billing hiện tại.',
      'Tính và giải thích billing draft kỳ hiện tại.',
      'Kiểm tra tiến độ nhập chỉ số điện nước kỳ hiện tại.',
      'Tôi muốn nhập hàng loạt chỉ số điện nước; hãy yêu cầu tôi dán dữ liệu.',
      'Sửa một chỉ số điện nước đã nhập.',
      'Điều chỉnh mức tiêu thụ điện nước của một phòng.',
      'Xem trước và phát hành hóa đơn kỳ hiện tại.',
      'Ghi thu các phòng còn nợ kỳ hiện tại.',
      'Huỷ một hóa đơn chưa ghi thu.',
      'Phát hành lại một hóa đơn đã huỷ.',
      'Điều chỉnh một hóa đơn đã ghi thu hoặc ghi thu một phần.',
    ]

    for (const suggestion of expectedSuggestions) {
      expect(wrapper.text()).toContain(suggestion)
    }
    expect(wrapper.findAll('[data-testid^="ai-suggestion-"]')).toHaveLength(12)
    expect(wrapper.text()).not.toContain('get_user_context')
    expect(wrapper.text()).not.toContain('list_buildings')
  })

  it('sends a clicked suggestion through the existing chat flow', async () => {
    const { prompt, send } = stubAiChat()
    const wrapper = mountChat()

    await wrapper.get('button').trigger('click')
    await wrapper.get('[data-testid="ai-suggestion-record-payments"]').trigger('click')

    expect(prompt.value).toBe('Ghi thu các phòng còn nợ kỳ hiện tại.')
    expect(send).toHaveBeenCalledOnce()
  })

  const baseAnswer: AiReadAnswer = {
    kind: 'answer', intent: 'overdue', text: 'Có 3 hóa đơn quá hạn.', asOf: '2026-12-21T03:05:00.000Z',
    scope: { dataScope: 'real', buildingCount: 2, buildingIds: ['a', 'b'], period: null },
    figures: { count: 3 }, total: 1, hasMore: false,
    links: [{ label: 'Hóa đơn quá hạn', href: '/dashboard/invoices?status=overdue' }],
    choices: [], source: 'deterministic',
  }

  it('shows the as-of time in Vietnam time, the scope and a keyboard-reachable link', async () => {
    stubAiChat({
      messages: [
        { role: 'user', content: 'Hóa đơn nào quá hạn?', actionPlanIds: [] },
        { role: 'assistant', content: 'Có 3 hóa đơn quá hạn.', actionPlanIds: [] },
      ],
      answers: new Map([[1, baseAnswer]]),
    })
    const wrapper = mountChat()
    await wrapper.get('button').trigger('click')
    await nextTick()

    expect(wrapper.get('[data-testid="ai-answer-meta"]').text()).toBe('Số liệu lúc 10:05 21/12/2026 · Phạm vi: 2 tòa')
    const link = wrapper.get('[data-testid="ai-answer-link"]')
    expect(link.attributes('href')).toBe('/dashboard/invoices?status=overdue')
    expect(link.text()).toContain('Hóa đơn quá hạn')
  })

  it('omits the as-of line for an answer without a time', async () => {
    stubAiChat({
      messages: [{ role: 'user', content: 'x', actionPlanIds: [] }, { role: 'assistant', content: 'Bạn không có quyền.', actionPlanIds: [] }],
      answers: new Map([[1, { ...baseAnswer, kind: 'refuse', asOf: null, links: [] }]]),
    })
    const wrapper = mountChat()
    await wrapper.get('button').trigger('click')
    await nextTick()

    expect(wrapper.find('[data-testid="ai-answer-meta"]').exists()).toBe(false)
  })

  it('renders clarify choices and sends the message of the clicked choice', async () => {
    const { send } = stubAiChat({
      messages: [{ role: 'user', content: 'Phòng trống ở Tân?', actionPlanIds: [] }, { role: 'assistant', content: 'Bạn muốn hỏi tòa nào?', actionPlanIds: [] }],
      answers: new Map([[1, {
        ...baseAnswer, kind: 'clarify', asOf: null, links: [],
        choices: [
          { label: 'Vĩnh Tân — vinh-tan', message: 'Phòng trống ở Vĩnh Tân' },
          { label: 'Tân Bình — tan-binh', message: 'Phòng trống ở Tân Bình' },
        ],
      }]]),
    })
    const wrapper = mountChat()
    await wrapper.get('button').trigger('click')
    await nextTick()

    const buttons = wrapper.findAll('[data-testid="ai-answer-choice"]')
    expect(buttons).toHaveLength(2)
    expect(buttons[0]!.text()).toBe('Vĩnh Tân — vinh-tan')
    await buttons[1]!.trigger('click')
    expect(send).toHaveBeenCalledWith('Phòng trống ở Tân Bình')
  })

  it('shows at most five suggestions from the API in the empty state', async () => {
    const { send } = stubAiChat({
      suggestions: ['Hôm nay cần xử lý gì?', 'Hóa đơn nào quá hạn?', 'Còn bao nhiêu phòng trống?', 'Tháng này thu được bao nhiêu?', 'Có bao nhiêu tòa?', 'Thừa'],
    })
    const wrapper = mountChat()
    await wrapper.get('button').trigger('click')
    await nextTick()

    const items = wrapper.findAll('[data-testid="ai-screen-suggestion"]')
    expect(items).toHaveLength(5)
    expect(items[0]!.text()).toBe('Hôm nay cần xử lý gì?')
    await items[1]!.trigger('click')
    expect(send).toHaveBeenCalledWith('Hóa đơn nào quá hạn?')
    expect(wrapper.find('[data-testid^="ai-suggestion-"]').exists()).toBe(false)
  })

  it('reloads suggestions for the new screen when the route changes while the empty panel is open', async () => {
    const { loadSuggestions } = stubAiChat()
    const wrapper = mountChat()
    await wrapper.get('button').trigger('click')
    await nextTick()
    expect(loadSuggestions).toHaveBeenCalledTimes(1)

    Object.assign(route, { name: 'dashboard-buildings-id', fullPath: '/dashboard/buildings/building-1', params: { id: 'building-1' } })
    await vi.waitFor(() => expect(loadSuggestions).toHaveBeenCalledTimes(2))

    await wrapper.get('button').trigger('click')
    await nextTick()
    Object.assign(route, { name: 'dashboard', fullPath: '/dashboard', params: {} })
    await nextTick()
    await nextTick()
    expect(loadSuggestions).toHaveBeenCalledTimes(2)
  })
})
