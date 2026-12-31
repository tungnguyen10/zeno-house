<script setup lang="ts">
import { onClickOutside, onKeyStroke, StorageSerializers, useDraggable, useStorage, useWindowSize } from '@vueuse/core'
import clsx from 'clsx'
import type { AiReadAnswer } from '~/types/ai'
import { renderChatMarkdown } from '~/utils/format/chat-markdown'
import { formatTimeAndDateVi } from '~/utils/format/time'

interface FabPosition {
  x: number
  y: number
}

const FAB_STORAGE_KEY = 'app-ai-dev-chat-fab-position-v1'
const FAB_SIZE = 48
const FAB_MARGIN = 24
const DRAG_CLICK_THRESHOLD = 4
const WIDGET_WIDTH = 320
const WIDGET_MAX_HEIGHT = 480
const WIDGET_GAP = 12
// Below `lg` a floating bottom tab bar covers this much of the viewport — keep the FAB above it.
const MOBILE_BREAKPOINT = 1024
const MOBILE_TAB_BAR_RESERVE = 96

const open = ref(false)
const fullscreen = ref(false)
const showDebug = ref(false)
const messagesEl = ref<HTMLElement | null>(null)
const widgetEl = ref<HTMLElement | null>(null)
const fabEl = ref<HTMLElement | null>(null)
const suppressFabClick = ref(false)
const dragStartPosition = ref<FabPosition | null>(null)
const runtimeConfig = useRuntimeConfig()
const { width: viewportWidth, height: viewportHeight } = useWindowSize()
const bottomReserve = computed(() => (viewportWidth.value < MOBILE_BREAKPOINT ? MOBILE_TAB_BAR_RESERVE : 0))
// Explicit `object` serializer: a `null` default makes useStorage fall back to
// the plain string serializer, which corrupts stored objects as "[object Object]".
const storedFabPosition = useStorage<FabPosition | null>(FAB_STORAGE_KEY, null, undefined, {
  serializer: StorageSerializers.object,
})

const enabled = computed(() =>
  import.meta.dev || runtimeConfig.public.aiDevChatEnabled === true,
)

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

function defaultFabPosition(): FabPosition {
  return {
    x: Math.max(FAB_MARGIN, viewportWidth.value - FAB_SIZE - FAB_MARGIN),
    y: Math.max(FAB_MARGIN, viewportHeight.value - FAB_SIZE - FAB_MARGIN - bottomReserve.value),
  }
}

function clampFabPosition(position: FabPosition): FabPosition {
  return {
    x: clamp(position.x, FAB_MARGIN, Math.max(FAB_MARGIN, viewportWidth.value - FAB_SIZE - FAB_MARGIN)),
    y: clamp(position.y, FAB_MARGIN, Math.max(FAB_MARGIN, viewportHeight.value - FAB_SIZE - FAB_MARGIN - bottomReserve.value)),
  }
}

// Snap to the nearer left/right edge so the FAB always rests clear of page
// content (table columns, pagination) instead of settling mid-screen —
// covers both a fresh drag release and correcting any stale stored position.
function snapFabPosition(position: FabPosition): FabPosition {
  const clamped = clampFabPosition(position)
  const leftEdge = FAB_MARGIN
  const rightEdge = Math.max(FAB_MARGIN, viewportWidth.value - FAB_SIZE - FAB_MARGIN)
  const nearRight = Math.abs(clamped.x - rightEdge) <= Math.abs(clamped.x - leftEdge)
  return {
    x: nearRight ? rightEdge : leftEdge,
    y: clamped.y,
  }
}

function syncFabPosition(position: FabPosition) {
  const next = snapFabPosition(position)
  fabX.value = next.x
  fabY.value = next.y
  storedFabPosition.value = next
}

const { x: fabX, y: fabY } = useDraggable(fabEl, {
  initialValue: defaultFabPosition(),
  preventDefault: false,
  stopPropagation: false,
  buttons: [0],
  onStart() {
    // `onStart`'s position arg is pointer-relative to the target, not the
    // absolute drag position `onMove`/`onEnd` use — read the current x/y instead.
    dragStartPosition.value = { x: fabX.value, y: fabY.value }
  },
  onMove(position) {
    const next = clampFabPosition(position)
    if (next.x !== position.x) {
      fabX.value = next.x
    }
    if (next.y !== position.y) {
      fabY.value = next.y
    }
  },
  onEnd(position) {
    const next = snapFabPosition(position)
    fabX.value = next.x
    fabY.value = next.y
    storedFabPosition.value = next

    if (!dragStartPosition.value) {
      return
    }

    const movedX = Math.abs(next.x - dragStartPosition.value.x)
    const movedY = Math.abs(next.y - dragStartPosition.value.y)
    dragStartPosition.value = null

    if (movedX > DRAG_CLICK_THRESHOLD || movedY > DRAG_CLICK_THRESHOLD) {
      suppressFabClick.value = true
      requestAnimationFrame(() => {
        suppressFabClick.value = false
      })
    }
  },
})

const fabStyle = computed(() => ({
  left: `${Math.round(fabX.value)}px`,
  top: `${Math.round(fabY.value)}px`,
}))

// Anchor the widget next to the FAB's current position instead of a fixed
// corner, so a dragged FAB never ends up hidden behind the popup.
const widgetStyle = computed(() => {
  const maxLeft = Math.max(FAB_MARGIN, viewportWidth.value - WIDGET_WIDTH - FAB_MARGIN)
  const maxTop = Math.max(FAB_MARGIN, viewportHeight.value - WIDGET_MAX_HEIGHT - FAB_MARGIN)

  const left = clamp(fabX.value + FAB_SIZE / 2 - WIDGET_WIDTH / 2, FAB_MARGIN, maxLeft)

  const spaceAbove = fabY.value - FAB_MARGIN
  const spaceBelow = viewportHeight.value - (fabY.value + FAB_SIZE) - FAB_MARGIN
  const placeAbove = spaceAbove >= WIDGET_MAX_HEIGHT || spaceAbove >= spaceBelow
  const top = placeAbove
    ? clamp(fabY.value - WIDGET_GAP - WIDGET_MAX_HEIGHT, FAB_MARGIN, maxTop)
    : clamp(fabY.value + FAB_SIZE + WIDGET_GAP, FAB_MARGIN, maxTop)

  return {
    left: `${Math.round(left)}px`,
    top: `${Math.round(top)}px`,
  }
})

const {
  conversationId,
  messages,
  answers,
  suggestions,
  prompt,
  sending,
  canSend,
  lastModel,
  lastProvider,
  lastToolCalls,
  errorCode,
  errorDetails,
  actionErrors,
  actionBusyId,
  actionPlansForMessage,
  send,
  resume,
  loadSuggestions,
  confirmAction,
  cancelAction,
  clearChat,
  abort,
} = useAiChat()

const suggestionsLoading = ref(false)
const SCREEN_SUGGESTION_LIMIT = 5
const screenSuggestions = computed(() => suggestions.value.slice(0, SCREEN_SUGGESTION_LIMIT))

// A route change during a load asks for one more load, so the list ends on the current screen.
let suggestionsStale = false

async function refreshSuggestions() {
  if (messages.value.length > 0) return
  if (suggestionsLoading.value) {
    suggestionsStale = true
    return
  }
  suggestionsLoading.value = true
  try {
    do {
      suggestionsStale = false
      await loadSuggestions()
    } while (suggestionsStale && open.value && messages.value.length === 0)
  }
  finally {
    suggestionsLoading.value = false
  }
}

watch(open, (isOpen) => {
  if (isOpen) refreshSuggestions()
})

// Suggestions follow the screen: reload them when the route changes while the empty panel is open.
const route = useRoute()
watch(() => route.fullPath, () => {
  if (open.value) refreshSuggestions()
})

/** "Số liệu lúc HH:mm dd/MM/yyyy · Phạm vi: N tòa"; an answer without a data time shows no claim about freshness. */
function answerMeta(answer: AiReadAnswer): string | null {
  const asOf = formatTimeAndDateVi(answer.asOf)
  if (!asOf) return null
  return `Số liệu lúc ${asOf} · Phạm vi: ${answer.scope.buildingCount} tòa`
}

onClickOutside(widgetEl, onClose, { ignore: [fabEl] })
onKeyStroke('Escape', () => {
  if (open.value) onClose()
})

onMounted(() => {
  if (storedFabPosition.value) {
    syncFabPosition(storedFabPosition.value)
  }
  else {
    syncFabPosition(defaultFabPosition())
  }

  resume()
})
onBeforeUnmount(() => abort())

watch([viewportWidth, viewportHeight], () => {
  const current = snapFabPosition({ x: fabX.value, y: fabY.value })
  if (current.x !== fabX.value) {
    fabX.value = current.x
  }
  if (current.y !== fabY.value) {
    fabY.value = current.y
  }

  if (!storedFabPosition.value || storedFabPosition.value.x !== current.x || storedFabPosition.value.y !== current.y) {
    storedFabPosition.value = current
  }
})

const toolCallsLabel = computed(() => {
  if (lastToolCalls.value.length === 0) return 'No tool call'
  return lastToolCalls.value.map(tool => tool.name).join(', ')
})

const suggestionGroups = [
  {
    label: 'Kỳ billing',
    suggestions: [
      { id: 'open-period', text: 'Mở kỳ billing hiện tại.' },
      { id: 'period-overview', text: 'Xem tổng quan kỳ billing hiện tại.' },
      { id: 'calculate-draft', text: 'Tính và giải thích billing draft kỳ hiện tại.' },
    ],
  },
  {
    label: 'Chỉ số',
    suggestions: [
      { id: 'meter-status', text: 'Kiểm tra tiến độ nhập chỉ số điện nước kỳ hiện tại.' },
      { id: 'meter-import', text: 'Tôi muốn nhập hàng loạt chỉ số điện nước; hãy yêu cầu tôi dán dữ liệu.' },
      { id: 'meter-update', text: 'Sửa một chỉ số điện nước đã nhập.' },
      { id: 'usage-override', text: 'Điều chỉnh mức tiêu thụ điện nước của một phòng.' },
    ],
  },
  {
    label: 'Hóa đơn',
    suggestions: [
      { id: 'issue-invoices', text: 'Xem trước và phát hành hóa đơn kỳ hiện tại.' },
      { id: 'record-payments', text: 'Ghi thu các phòng còn nợ kỳ hiện tại.' },
      { id: 'void-invoice', text: 'Huỷ một hóa đơn chưa ghi thu.' },
      { id: 'reissue-invoice', text: 'Phát hành lại một hóa đơn đã huỷ.' },
      { id: 'adjust-paid-invoice', text: 'Điều chỉnh một hóa đơn đã ghi thu hoặc ghi thu một phần.' },
    ],
  },
] as const

async function onSend() {
  await send()
  await nextTick()
  messagesEl.value?.scrollTo({ top: messagesEl.value.scrollHeight, behavior: 'smooth' })
}

async function onChoice(message: string) {
  if (sending.value) return
  await send(message)
  await nextTick()
  messagesEl.value?.scrollTo({ top: messagesEl.value.scrollHeight, behavior: 'smooth' })
}

async function onSuggestion(text: string) {
  if (sending.value) return
  prompt.value = text
  await onSend()
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    if (canSend.value) onSend()
  }
}

function onClose() {
  abort()
  open.value = false
  fullscreen.value = false
}

function toggleFullscreen() {
  fullscreen.value = !fullscreen.value
}

function onFabClick() {
  if (suppressFabClick.value) {
    return
  }

  open.value = !open.value
}
</script>

<template>
  <ClientOnly>
    <div v-if="enabled">
      <!-- FAB -->
      <button
        v-if="!(open && fullscreen)"
        ref="fabEl"
        type="button"
        class="fixed z-[60] flex size-12 touch-none select-none items-center justify-center rounded-full bg-ui-accent text-ui-on-accent shadow-lg transition-transform hover:scale-105 hover:bg-ui-accent/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent focus-visible:ring-offset-2"
        :style="fabStyle"
        :aria-label="open ? 'Đóng AI chat' : 'Mở AI chat'"
        @click="onFabClick"
      >
        <IconX v-if="open" class="size-5" aria-hidden="true" />
        <IconMessageCircle v-else class="size-5" aria-hidden="true" />
      </button>
  
      <!-- Widget popup -->
      <Transition
        enter-active-class="transition duration-200 ease-out"
        enter-from-class="opacity-0 translate-y-3 scale-95"
        enter-to-class="opacity-100 translate-y-0 scale-100"
        leave-active-class="transition duration-150 ease-in"
        leave-from-class="opacity-100 translate-y-0 scale-100"
        leave-to-class="opacity-0 translate-y-3 scale-95"
      >
        <div
          v-if="open"
          ref="widgetEl"
          :class="clsx(
            'fixed z-50 flex flex-col rounded-xl border border-ui-border bg-ui-chrome shadow-xl transition-all duration-200',
            fullscreen ? 'inset-3 sm:inset-6 lg:inset-12' : 'w-80 max-h-[30rem]',
          )"
          :style="fullscreen ? undefined : widgetStyle"
        >
          <!-- Header -->
          <div class="flex items-center justify-between border-b border-ui-border px-4 py-3">
            <div class="flex items-center gap-2">
              <span class="size-2 rounded-full bg-ui-accent" aria-hidden="true" />
              <span class="text-sm font-semibold text-ui-primary">Trợ lý</span>
            </div>
            <div class="flex items-center gap-1">
              <button
                type="button"
                :class="clsx(
                  'flex size-6 items-center justify-center rounded text-xs transition-colors',
                  showDebug ? 'text-ui-accent' : 'text-ui-muted hover:text-ui-primary',
                )"
                :title="showDebug ? 'Ẩn debug info' : 'Hiện debug info'"
                @click="showDebug = !showDebug"
              >
                <IconInfoCircle class="size-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                class="flex size-6 items-center justify-center rounded text-ui-muted transition-colors hover:text-ui-primary"
                :title="fullscreen ? 'Thu nhỏ' : 'Phóng to toàn màn hình'"
                :aria-label="fullscreen ? 'Thu nhỏ AI chat' : 'Phóng to AI chat toàn màn hình'"
                @click="toggleFullscreen"
              >
                <IconMinimize v-if="fullscreen" class="size-3.5" aria-hidden="true" />
                <IconMaximize v-else class="size-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                class="flex size-6 items-center justify-center rounded text-ui-muted transition-colors hover:text-ui-primary"
                title="Xóa hội thoại"
                :disabled="sending"
                @click="clearChat"
              >
                <IconTrash class="size-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                class="flex size-6 items-center justify-center rounded text-ui-muted transition-colors hover:text-ui-primary"
                title="Đóng"
                @click="onClose"
              >
                <IconX class="size-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
  
          <!-- Debug meta (collapsible) -->
          <div
            v-if="showDebug"
            class="border-b border-ui-border bg-ui-surface px-3 py-2 text-xs text-ui-muted space-y-0.5"
          >
            <p><span class="text-ui-primary/60">Provider:</span> {{ lastProvider ?? 'N/A' }}</p>
            <p><span class="text-ui-primary/60">Model:</span> {{ lastModel ?? 'N/A' }}</p>
            <p><span class="text-ui-primary/60">Conv:</span> {{ conversationId ? conversationId.slice(0, 8) + '…' : 'N/A' }}</p>
            <p><span class="text-ui-primary/60">Tools:</span> {{ toolCallsLabel }}</p>
            <p v-if="errorCode" class="text-status-danger"><span class="text-ui-primary/60">Error:</span> {{ errorCode }}</p>
            <p v-if="errorDetails" class="break-all text-status-danger">{{ typeof errorDetails === 'string' ? errorDetails : JSON.stringify(errorDetails) }}</p>
          </div>
  
          <!-- Messages -->
          <div
            ref="messagesEl"
            class="flex-1 overflow-y-auto px-3 py-3 space-y-2"
            style="min-height: 0;"
          >
            <div v-if="messages.length === 0" class="py-4">
              <p class="text-center text-xs text-ui-muted">
                Hỏi về phòng, công nợ và kỳ thu tiền. Bắt đầu với:
              </p>
              <p
                v-if="suggestionsLoading && screenSuggestions.length === 0"
                class="mt-3 text-center text-xs text-ui-muted"
                role="status"
              >
                Đang tải gợi ý…
              </p>
              <ul v-else-if="screenSuggestions.length > 0" class="mt-3 space-y-1.5">
                <li v-for="suggestion in screenSuggestions" :key="suggestion">
                  <button
                    type="button"
                    :disabled="sending"
                    data-testid="ai-screen-suggestion"
                    class="w-full rounded-lg border border-ui-border bg-ui-surface px-3 py-2 text-left text-xs text-ui-primary/80 transition-colors hover:border-ui-accent/40 hover:text-ui-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent/40 disabled:cursor-not-allowed disabled:opacity-50"
                    @click="onChoice(suggestion)"
                  >
                    {{ suggestion }}
                  </button>
                </li>
              </ul>
              <div v-else class="mt-3 space-y-3">
                <section
                  v-for="group in suggestionGroups"
                  :key="group.label"
                >
                  <h3
                    class="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-ui-muted"
                  >
                    {{ group.label }}
                  </h3>
                  <ul class="space-y-1.5">
                    <li v-for="suggestion in group.suggestions" :key="suggestion.id">
                      <button
                        type="button"
                        :disabled="sending"
                        :data-testid="`ai-suggestion-${suggestion.id}`"
                        class="w-full rounded-lg border border-ui-border bg-ui-surface px-3 py-2 text-left text-xs text-ui-primary/80 transition-colors hover:border-ui-accent/40 hover:text-ui-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ui-accent/40 disabled:cursor-not-allowed disabled:opacity-50"
                        @click="onSuggestion(suggestion.text)"
                      >
                        {{ suggestion.text }}
                      </button>
                    </li>
                  </ul>
                </section>
              </div>
            </div>
  
            <template
              v-for="(message, index) in messages"
              :key="`${message.role}-${index}`"
            >
              <div
                v-if="message.role === 'user' || message.content.trim()"
                :class="clsx('flex', message.role === 'user' ? 'justify-end' : 'justify-start')"
              >
                <div
                  v-if="message.role === 'user'"
                  class="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-ui-accent px-3 py-2 text-sm leading-relaxed text-ui-on-accent"
                >
                  {{ message.content }}
                </div>
                <!-- eslint-disable-next-line vue/no-v-html -- renderChatMarkdown escapes all raw text before adding tags -->
                <div
                  v-else
                  class="chat-markdown max-w-[85%] rounded-2xl rounded-bl-sm border border-ui-border bg-ui-surface px-3 py-2 text-sm leading-relaxed text-ui-primary"
                  v-html="renderChatMarkdown(message.content)"
                />
              </div>
  
              <div
                v-if="answers.get(index)"
                class="max-w-[85%] space-y-1.5"
                data-testid="ai-answer"
              >
                <p
                  v-if="answerMeta(answers.get(index)!)"
                  class="text-[11px] leading-snug text-ui-muted"
                  data-testid="ai-answer-meta"
                >
                  {{ answerMeta(answers.get(index)!) }}
                </p>
                <ul v-if="answers.get(index)!.links.length > 0" class="flex flex-wrap gap-1.5" aria-label="Liên kết liên quan">
                  <li v-for="link in answers.get(index)!.links" :key="link.href">
                    <NuxtLink
                      :to="link.href"
                      data-testid="ai-answer-link"
                      class="inline-flex items-center gap-1 rounded-md border border-ui-border-strong bg-ui-surface px-2.5 py-1.5 text-xs font-medium text-ui-primary transition-colors hover:bg-ui-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent/40"
                      @click="onClose"
                    >
                      {{ link.label }}
                      <IconArrowUpRight class="size-3 shrink-0 text-ui-muted" aria-hidden="true" />
                    </NuxtLink>
                  </li>
                </ul>
                <ul v-if="answers.get(index)!.kind === 'clarify' && answers.get(index)!.choices.length > 0" class="space-y-1">
                  <li v-for="choice in answers.get(index)!.choices" :key="choice.message">
                    <button
                      type="button"
                      :disabled="sending"
                      data-testid="ai-answer-choice"
                      class="w-full rounded-lg border border-ui-border bg-ui-surface px-3 py-1.5 text-left text-xs text-ui-primary/80 transition-colors hover:border-ui-accent/40 hover:text-ui-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent/40 disabled:cursor-not-allowed disabled:opacity-50"
                      @click="onChoice(choice.message)"
                    >
                      {{ choice.label }}
                    </button>
                  </li>
                </ul>
              </div>

              <AppAiActionCard
                v-for="plan in actionPlansForMessage(message)"
                :key="plan.id"
                :plan="plan"
                :busy="actionBusyId === plan.id"
                :error="actionErrors[plan.id] ?? null"
                @confirm="confirmAction"
                @cancel="cancelAction"
              />
            </template>
  
            <!-- Typing indicator -->
            <div v-if="sending" class="flex justify-start">
              <div class="flex items-center gap-1 rounded-2xl rounded-bl-sm border border-ui-border bg-ui-surface px-3 py-2.5">
                <span class="size-1.5 animate-bounce rounded-full bg-muted" style="animation-delay: 0ms" />
                <span class="size-1.5 animate-bounce rounded-full bg-muted" style="animation-delay: 150ms" />
                <span class="size-1.5 animate-bounce rounded-full bg-muted" style="animation-delay: 300ms" />
              </div>
            </div>
          </div>
  
          <!-- Input -->
          <div class="border-t border-ui-border px-3 py-2.5">
            <div class="flex items-end gap-2">
              <textarea
                v-model="prompt"
                rows="1"
                placeholder="Nhập tin nhắn…"
                :disabled="sending"
                class="flex-1 resize-none rounded-lg border border-ui-border bg-ui-surface px-3 py-2 text-base sm:text-sm text-ui-primary placeholder-ui-muted focus:border-ui-accent/60 focus:outline-none focus:ring-1 focus:ring-ui-accent/30 disabled:opacity-50"
                style="max-height: 96px; overflow-y: auto;"
                @keydown="onKeydown"
              />
              <button
                type="button"
                :disabled="!canSend"
                class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-ui-accent text-ui-on-accent transition-colors hover:bg-ui-accent/90 disabled:cursor-not-allowed disabled:opacity-40"
                aria-label="Gửi"
                @click="onSend"
              >
                <IconSend class="size-4" aria-hidden="true" />
              </button>
            </div>
            <p class="mt-1 text-center text-[10px] text-ui-muted/60">Enter gửi · Shift+Enter xuống dòng</p>
          </div>
        </div>
      </Transition>
    </div>
  </ClientOnly>
</template>

<style scoped lang="scss">
// Typography for AI reply markup rendered via v-html (raw tags, no class hooks available).
.chat-markdown {
  :deep(p + p) { margin-top: 0.5rem; }
  :deep(strong) { font-weight: 600; }
  :deep(ul) {
    margin-top: 0.375rem;
    padding-left: 1.125rem;
    list-style: disc;
  }
  :deep(li + li) { margin-top: 0.25rem; }
  :deep(code) {
    padding: 0.0625rem 0.25rem;
    border-radius: 0.25rem;
    background-color: rgb(var(--ui-primary) / 0.08);
    font-size: 0.8125rem;
  }
  :deep(table) {
    margin-top: 0.5rem;
    width: 100%;
    border-collapse: collapse;
    font-size: 0.8125rem;
  }
  :deep(th),
  :deep(td) {
    border: 1px solid rgb(var(--ui-primary) / 0.12);
    padding: 0.25rem 0.5rem;
    text-align: left;
    vertical-align: top;
  }
  :deep(th) {
    font-weight: 600;
    background-color: rgb(var(--ui-primary) / 0.05);
  }
}
</style>
