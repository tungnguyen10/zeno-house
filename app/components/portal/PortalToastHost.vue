<script setup lang="ts">
import clsx from 'clsx'
import type { PortalToastSeverity } from '~/composables/tenant-portal/usePortalToast'

const { toasts, dismiss } = usePortalToast()
const { resolvedTheme } = usePortalTheme()

const toneClass: Record<PortalToastSeverity, string> = {
  success: 'border-portal-positive/30 text-portal-positive-ink',
  error: 'border-portal-danger/30 text-portal-danger-ink',
  info: 'border-portal-accent/30 text-portal-accent',
}

function containerClass(severity: PortalToastSeverity) {
  return clsx(
    'pointer-events-none flex w-full max-w-lg items-center gap-3 rounded-2xl border bg-portal-surface py-2 pl-4 pr-2 shadow-lg',
    toneClass[severity],
  )
}
</script>

<template>
  <Teleport to="body">
    <div
      class="portal-shell portal-install-host portal-safe-x pointer-events-none fixed inset-x-0 top-[calc(4rem+env(safe-area-inset-top)+0.5rem)] z-[80] flex flex-col items-center gap-2 px-4"
      :data-theme="resolvedTheme"
      aria-label="Thông báo"
    >
      <TransitionGroup
        enter-active-class="transition-[opacity,transform] duration-200 [transition-timing-function:cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
        leave-active-class="transition-[opacity,transform] duration-150 [transition-timing-function:cubic-bezier(0.32,0,0.67,0)] motion-reduce:transition-none"
        enter-from-class="opacity-0 translate-y-2"
        leave-to-class="opacity-0 scale-95"
        move-class="transition-transform duration-200 motion-reduce:transition-none"
      >
        <div
          v-for="toast in toasts"
          :key="toast.id"
          :class="containerClass(toast.severity)"
          :role="toast.severity === 'error' ? 'alert' : 'status'"
        >
          <IconCheckCircle v-if="toast.severity === 'success'" class="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <IconAlertCircle v-else-if="toast.severity === 'error'" class="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <IconInfoCircle v-else class="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <p class="min-w-0 flex-1 break-words text-sm font-medium text-portal-title">{{ toast.message }}</p>
          <button
            type="button"
            class="pointer-events-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-portal-body [@media(hover:hover)]:hover:bg-portal-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-portal-accent"
            aria-label="Đóng thông báo"
            @click="dismiss(toast.id)"
          >
            <IconX class="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>
