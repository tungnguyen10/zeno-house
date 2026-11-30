<script setup lang="ts">
const props = withDefaults(defineProps<{
  /**
   * Called when the user pulls past the threshold. Resolve `true` only when fresh
   * data arrived: Nuxt useFetch/useAsyncData refreshes resolve even on failure.
   */
  onRefresh: () => Promise<boolean>
  disabled?: boolean
  threshold?: number
}>(), {
  disabled: false,
  threshold: 72,
})

const root = ref<HTMLElement | null>(null)
const pull = ref(0)
const refreshing = ref(false)
const active = ref(false)
const statusMessage = ref('')
const REFRESH_FAILED = 'Chưa cập nhật được. Kéo xuống để thử lại.'
let startY = 0
let scrollParent: HTMLElement | null = null
let statusTimer: ReturnType<typeof setTimeout> | undefined

function announce(message: string) {
  statusMessage.value = message
  if (statusTimer) clearTimeout(statusTimer)
  statusTimer = setTimeout(() => { statusMessage.value = '' }, 2000)
}

onBeforeUnmount(() => { if (statusTimer) clearTimeout(statusTimer) })

function findScrollParent(el: HTMLElement | null): HTMLElement | null {
  let node = el?.parentElement ?? null
  while (node) {
    const overflowY = getComputedStyle(node).overflowY
    if (overflowY === 'auto' || overflowY === 'scroll') return node
    node = node.parentElement
  }
  return null
}

function onTouchStart(event: TouchEvent) {
  if (props.disabled || refreshing.value) return
  scrollParent = findScrollParent(root.value)
  const top = scrollParent?.scrollTop ?? 0
  if (top > 0) return
  const touch = event.touches[0]
  if (!touch) return
  active.value = true
  startY = touch.clientY
}

function onTouchMove(event: TouchEvent) {
  if (!active.value) return
  const touch = event.touches[0]
  if (!touch) return
  const delta = touch.clientY - startY
  if (delta <= 0) {
    pull.value = 0
    return
  }
  // Rubber-band resistance.
  pull.value = Math.min(delta * 0.5, props.threshold * 1.6)
  if (pull.value > 4 && event.cancelable) event.preventDefault()
}

async function onTouchEnd() {
  if (!active.value) return
  active.value = false
  if (pull.value >= props.threshold) {
    refreshing.value = true
    pull.value = props.threshold
    try {
      const succeeded = await props.onRefresh()
      announce(succeeded ? 'Đã cập nhật' : REFRESH_FAILED)
    }
    catch {
      announce(REFRESH_FAILED)
    }
    finally {
      refreshing.value = false
      pull.value = 0
    }
    return
  }
  pull.value = 0
}

const indicatorStyle = computed(() => ({
  transform: `translateY(${pull.value - 36}px)`,
  opacity: pull.value > 6 || refreshing.value ? 1 : 0,
}))

const contentStyle = computed(() => ({
  transform: pull.value ? `translateY(${pull.value}px)` : undefined,
}))

const spinnerStyle = computed(() =>
  refreshing.value ? undefined : { transform: `rotate(${(pull.value / props.threshold) * 300}deg)` },
)
</script>

<template>
  <div
    ref="root"
    class="relative"
    @touchstart="onTouchStart"
    @touchmove="onTouchMove"
    @touchend="onTouchEnd"
    @touchcancel="onTouchEnd"
  >
    <div
      class="pointer-events-none absolute inset-x-0 top-0 z-10 flex justify-center"
      :style="indicatorStyle"
    >
      <span class="flex h-9 w-9 items-center justify-center rounded-full bg-portal-surface shadow-md">
        <IconRefresh
          class="h-5 w-5 text-portal-accent"
          :class="refreshing ? 'animate-spin motion-reduce:animate-none' : ''"
          :style="spinnerStyle"
          aria-hidden="true"
        />
      </span>
    </div>
    <Transition
      enter-active-class="transition-opacity duration-150 motion-reduce:transition-none"
      leave-active-class="transition-opacity duration-150 motion-reduce:transition-none"
      enter-from-class="opacity-0"
      leave-to-class="opacity-0"
    >
      <p
        v-if="statusMessage"
        class="pointer-events-none absolute inset-x-0 top-2 z-10 mx-auto w-max max-w-[calc(100%-2rem)] rounded-full border border-portal-border bg-portal-surface px-3 py-1 text-center portal-type-caption text-portal-title shadow-[var(--portal-elevation-resting)]"
        aria-hidden="true"
      >
        {{ statusMessage }}
      </p>
    </Transition>
    <p data-refresh-status class="sr-only" role="status" aria-live="polite">{{ statusMessage }}</p>
    <div
      :class="!active && 'transition-transform duration-[220ms] [transition-timing-function:cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none'"
      :style="contentStyle"
    >
      <slot />
    </div>
  </div>
</template>
