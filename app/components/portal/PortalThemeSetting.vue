<script setup lang="ts">
import type { PortalThemePreference } from '~/composables/tenant-portal/usePortalTheme'

const { preference, setPreference } = usePortalTheme()
const name = useId()

const options: Array<{ value: PortalThemePreference, label: string }> = [
  { value: 'system', label: 'Theo hệ thống' },
  { value: 'light', label: 'Sáng' },
  { value: 'dark', label: 'Tối' },
]

const selected = computed({
  get: () => preference.value,
  set: (next: PortalThemePreference) => setPreference(next),
})
</script>

<template>
  <PortalCard>
    <fieldset aria-describedby="portal-theme-setting-hint">
      <legend class="portal-type-body font-semibold text-portal-title">Giao diện</legend>
      <p id="portal-theme-setting-hint" class="mt-0.5 portal-type-caption text-portal-body">
        “Theo hệ thống” dùng chế độ sáng hoặc tối đang bật trên thiết bị.
      </p>
      <div class="mt-3 grid grid-cols-3 gap-1 rounded-xl bg-portal-surface-muted p-1">
        <label
          v-for="option in options"
          :key="option.value"
          class="flex min-h-11 min-w-0 cursor-pointer items-center justify-center rounded-lg px-2 text-center portal-type-label transition-colors [transition-duration:var(--portal-motion-micro)] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-portal-accent has-[:focus-visible]:ring-offset-2 motion-reduce:transition-none"
          :class="selected === option.value
            ? 'bg-portal-accent text-portal-canvas'
            : 'text-portal-body [@media(hover:hover)]:hover:text-portal-title'"
        >
          <input
            v-model="selected"
            type="radio"
            class="sr-only"
            :name="name"
            :value="option.value"
          >
          {{ option.label }}
        </label>
      </div>
    </fieldset>
  </PortalCard>
</template>
