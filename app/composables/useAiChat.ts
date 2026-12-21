import type { AiActionPlanDto, AiChatContext, AiChatScreen, AiConversationTranscript, AiReadAnswer, AiStreamEvent } from '~/types/ai'
import { getApiErrorCode, getApiErrorDetails, getApiErrorMessage } from '~/utils/api-error'
import { formatCurrencyNumber } from '~/utils/format/currency'
import { usePwaWorkGuard } from '~/composables/usePwaWorkGuard'
import { AI_CONVERSATION_STORAGE_KEY } from '~/utils/auth/private-client-state'

type ChatRole = 'user' | 'assistant'

interface ChatMessage {
  role: ChatRole
  content: string
  actionPlanIds: string[]
}

interface ToolCallSummary {
  name: string
  status: 'started' | 'succeeded' | 'failed'
  durationMs?: number
}

const STORAGE_KEY = AI_CONVERSATION_STORAGE_KEY

export function parseAiSseFrames(buffer: string): { events: AiStreamEvent[]; remainder: string } {
  const normalized = buffer.replace(/\r\n/g, '\n')
  const frames = normalized.split('\n\n')
  const remainder = frames.pop() ?? ''
  const events: AiStreamEvent[] = []
  for (const frame of frames) {
    const data = frame.split('\n')
      .filter(line => line.startsWith('data:'))
      .map(line => line.slice(5).trimStart())
      .join('\n')
    if (!data) continue
    try {
      events.push(JSON.parse(data) as AiStreamEvent)
    }
    catch {
      // A malformed server frame is ignored; a later structured error/done
      // event still terminates the request deterministically.
    }
  }
  return { events, remainder }
}

export function invoicePaymentConfirmationMessage(
  plan: AiActionPlanDto,
  replayed: boolean,
): string | null {
  if (plan.actionType !== 'record_invoice_payments') return null
  if (replayed) return 'Các khoản thu này đã được ghi nhận trước đó.'
  const result = plan.result && typeof plan.result === 'object'
    ? plan.result as Record<string, unknown>
    : {}
  const count = typeof result.count === 'number' ? result.count : 0
  const totalAmount = typeof result.totalAmount === 'number' ? result.totalAmount : 0
  if (count === 1) {
    const invoices = Array.isArray(result.invoices) ? result.invoices : []
    const first = invoices[0] && typeof invoices[0] === 'object'
      ? invoices[0] as Record<string, unknown>
      : {}
    const roomNumber = typeof first.roomNumber === 'string' ? first.roomNumber : '—'
    return `Đã ghi thu phòng ${roomNumber}: ${formatCurrencyNumber(totalAmount)} ₫.`
  }
  return `Đã ghi thu ${count} phòng: ${formatCurrencyNumber(totalAmount)} ₫.`
}

/**
 * Screen context for the read pilot, from the route name and params. It only narrows: the server
 * re-resolves `buildingRef` inside the actor's scope.
 */
export function aiContextFromRoute(route: { name?: unknown, params?: Record<string, unknown> } | null | undefined): AiChatContext {
  const name = typeof route?.name === 'string' ? route.name : ''
  let screen: AiChatScreen = 'other'
  if (name === 'dashboard' || name === 'dashboard-index') screen = 'dashboard'
  else if (name.startsWith('dashboard-buildings-id')) screen = 'building'
  else if (name.startsWith('dashboard-invoices')) screen = 'invoices'
  else if (name.startsWith('dashboard-billing')) screen = 'billing'
  else if (name.startsWith('dashboard-contracts')) screen = 'contracts'
  const id = route?.params?.id
  const rawRef = Array.isArray(id) ? id[0] : id
  const buildingRef = screen === 'building' && typeof rawRef === 'string' && rawRef.trim() ? rawRef.trim() : undefined
  return { screen, ...(buildingRef && { buildingRef }) }
}

export function useAiChat() {
  const route = useRoute()
  const conversationId = ref<string | null>(null)
  const messages = ref<ChatMessage[]>([])
  const actionPlans = ref<AiActionPlanDto[]>([])
  /** Sourced answers keyed by the index of the assistant message they belong to. */
  const answers = ref(new Map<number, AiReadAnswer>())
  const suggestions = ref<string[]>([])
  const prompt = ref('')
  const sending = ref(false)
  const resuming = ref(false)

  const lastModel = ref<string | null>(null)
  const lastFallbackUsed = ref(false)
  const lastProvider = ref<string | null>(null)
  const lastRequestId = ref<string | null>(null)
  const lastToolCalls = ref<ToolCallSummary[]>([])

  const errorMessage = ref<string | null>(null)
  const errorCode = ref<string | null>(null)
  const errorDetails = ref<unknown>(null)

  const actionErrors = ref<Record<string, string>>({})
  const actionBusyId = ref<string | null>(null)
  const pwa = usePwaWorkGuard({ dirty: () => prompt.value.length > 0, busy: () => sending.value || Boolean(actionBusyId.value) })

  const toast = useToast()
  let controller: AbortController | null = null

  const canSend = computed(() => prompt.value.trim().length > 0 && !sending.value)
  const actionPlansById = computed(() => new Map(actionPlans.value.map(plan => [plan.id, plan])))

  function upsertPlan(plan: AiActionPlanDto) {
    const index = actionPlans.value.findIndex(item => item.id === plan.id)
    if (index === -1) actionPlans.value.push(plan)
    else actionPlans.value[index] = plan
  }

  function actionPlansForMessage(message: ChatMessage): AiActionPlanDto[] {
    return message.actionPlanIds.flatMap(id => actionPlansById.value.get(id) ?? [])
  }

  function attachPlanToMessage(messageIndex: number, planId: string) {
    const message = messages.value[messageIndex]
    if (!message || message.actionPlanIds.includes(planId)) return
    message.actionPlanIds.push(planId)
  }

  function setActionError(planId: string, message: string | null) {
    if (message) {
      actionErrors.value = { ...actionErrors.value, [planId]: message }
      return
    }
    const { [planId]: _omit, ...rest } = actionErrors.value
    actionErrors.value = rest
  }

  function abort() {
    controller?.abort()
    controller = null
  }

  function applyEvent(event: AiStreamEvent, assistantIndex: number) {
    if (event.type === 'text-delta') {
      const placeholder = messages.value[assistantIndex]
      if (placeholder) placeholder.content += event.text
    }
    else if (event.type === 'tool-status') {
      const index = lastToolCalls.value.findIndex(item => item.name === event.tool)
      const summary = { name: event.tool, status: event.status, ...(event.durationMs !== undefined && { durationMs: event.durationMs }) }
      if (index === -1) lastToolCalls.value.push(summary)
      else lastToolCalls.value[index] = summary
    }
    else if (event.type === 'answer') {
      answers.value = new Map(answers.value).set(assistantIndex, event.answer)
    }
    else if (event.type === 'action-plan') {
      upsertPlan(event.plan)
      attachPlanToMessage(assistantIndex, event.plan.id)
    }
    else if (event.type === 'error') {
      errorMessage.value = event.error.message
      errorCode.value = event.error.code
      errorDetails.value = event.error.details ?? null
    }
    else if (event.type === 'done') {
      conversationId.value = event.conversationId
      lastRequestId.value = event.requestId
      lastModel.value = event.model
      lastFallbackUsed.value = event.fallbackUsed
      lastProvider.value = event.provider
      if (import.meta.client) sessionStorage.setItem(STORAGE_KEY, event.conversationId)
    }
  }

  /** Without an argument the draft is sent; a clarify choice passes its own message and leaves the draft alone. */
  async function send(message?: string) {
    const fromDraft = typeof message !== 'string'
    const content = (fromDraft ? prompt.value : message).trim()
    if (!content || sending.value) return

    errorMessage.value = null
    errorCode.value = null
    errorDetails.value = null
    lastToolCalls.value = []
    messages.value.push({ role: 'user', content, actionPlanIds: [] })
    if (fromDraft) prompt.value = ''
    sending.value = true
    messages.value.push({ role: 'assistant', content: '', actionPlanIds: [] })
    const assistantIndex = messages.value.length - 1

    controller?.abort()
    const activeController = new AbortController()
    controller = activeController
    const finish = pwa.beginOperation()

    try {
      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: conversationId.value ?? undefined, message: content, context: aiContextFromRoute(route) }),
        signal: activeController.signal,
      })
      if (!response.ok) {
        const err = await response.json().catch(() => ({}))
        throw err
      }
      const reader = response.body?.getReader()
      if (!reader) throw new Error('Không nhận được dữ liệu từ máy chủ.')

      const decoder = new TextDecoder()
      let buffer = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const parsed = parseAiSseFrames(buffer)
        buffer = parsed.remainder
        for (const event of parsed.events) applyEvent(event, assistantIndex)
      }
      buffer += decoder.decode()
      const parsed = parseAiSseFrames(`${buffer}\n\n`)
      for (const event of parsed.events) applyEvent(event, assistantIndex)

      const final = messages.value[assistantIndex]
      if (final && !final.content.trim() && errorMessage.value) final.content = `Lỗi: ${errorMessage.value}`
    }
    catch (error) {
      if (activeController.signal.aborted) return
      errorMessage.value = getApiErrorMessage(error, 'Không thể gọi trợ lý AI.')
      errorCode.value = getApiErrorCode(error) ?? null
      errorDetails.value = getApiErrorDetails(error) ?? null
      const placeholder = messages.value[assistantIndex]
      if (placeholder) placeholder.content = `Lỗi: ${errorMessage.value}`
    }
    finally {
      finish()
      if (controller === activeController) controller = null
      sending.value = false
    }
  }

  async function loadSuggestions() {
    const { screen, buildingRef } = aiContextFromRoute(route)
    try {
      const response = await $fetch<{ data: { suggestions: string[] } }>('/api/ai/suggestions', {
        query: { screen, ...(buildingRef && { buildingRef }) },
      })
      suggestions.value = Array.isArray(response.data.suggestions) ? response.data.suggestions.slice(0, 5) : []
    }
    catch {
      // Suggestions are optional; the chat stays usable without them.
      suggestions.value = []
    }
  }

  async function resume() {
    if (!import.meta.client || resuming.value || messages.value.length > 0) return
    const storedId = sessionStorage.getItem(STORAGE_KEY)
    if (!storedId) return
    resuming.value = true
    try {
      const response = await $fetch<{ data: AiConversationTranscript }>(`/api/ai/conversations/${storedId}`)
      conversationId.value = response.data.conversation.id
      messages.value = response.data.messages.map((message) => {
        const storedIds = message.metadata.actionPlanIds
        return {
          role: message.role,
          content: message.content,
          actionPlanIds: Array.isArray(storedIds)
            ? storedIds.filter((id): id is string => typeof id === 'string')
            : [],
        }
      })
      actionPlans.value = response.data.actionPlans
    }
    catch {
      sessionStorage.removeItem(STORAGE_KEY)
    }
    finally {
      resuming.value = false
    }
  }

  async function confirmAction(planId: string) {
    if (actionBusyId.value) return
    actionBusyId.value = planId
    setActionError(planId, null)
    const finish = pwa.beginOperation()
    try {
      const response = await $fetch<{ data: AiActionPlanDto; meta?: { replayed?: boolean } }>(`/api/ai/actions/${planId}/confirm`, { method: 'POST' })
      upsertPlan(response.data)
      const successMessage = invoicePaymentConfirmationMessage(response.data, response.meta?.replayed === true)
      if (successMessage) toast.success(successMessage)
    }
    catch (error) {
      const message = getApiErrorMessage(error, 'Không thể xác nhận thao tác.')
      setActionError(planId, message)
      toast.error(message)
    }
    finally {
      finish()
      actionBusyId.value = null
    }
  }

  async function cancelAction(planId: string) {
    if (actionBusyId.value) return
    actionBusyId.value = planId
    setActionError(planId, null)
    const finish = pwa.beginOperation()
    try {
      const response = await $fetch<{ data: AiActionPlanDto }>(`/api/ai/actions/${planId}/cancel`, { method: 'POST' })
      upsertPlan(response.data)
    }
    catch (error) {
      const message = getApiErrorMessage(error, 'Không thể hủy thao tác.')
      setActionError(planId, message)
      toast.error(message)
    }
    finally {
      finish()
      actionBusyId.value = null
    }
  }

  function clearChat() {
    abort()
    sending.value = false
    conversationId.value = null
    messages.value = []
    actionPlans.value = []
    answers.value = new Map()
    prompt.value = ''
    lastModel.value = null
    lastFallbackUsed.value = false
    lastProvider.value = null
    lastRequestId.value = null
    lastToolCalls.value = []
    errorMessage.value = null
    errorCode.value = null
    errorDetails.value = null
    actionErrors.value = {}
    actionBusyId.value = null
    if (import.meta.client) sessionStorage.removeItem(STORAGE_KEY)
  }

  return {
    conversationId, messages, actionPlans, answers, suggestions, prompt, sending, resuming, canSend,
    lastModel, lastFallbackUsed, lastProvider, lastRequestId, lastToolCalls, errorMessage, errorCode, errorDetails,
    actionErrors, actionBusyId, actionPlansForMessage,
    send, resume, loadSuggestions, confirmAction, cancelAction, clearChat, abort,
  }
}
