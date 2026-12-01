<script setup lang="ts">
import type { TenantPasswordChangeInput } from '~/utils/validators/tenant-portal'
import { tenantPasswordChangeSchema } from '~/utils/validators/tenant-portal'

definePageMeta({
  layout: 'tenant',
  pageTransition: { name: 'portal-push', mode: 'out-in' },
})

const { setChrome } = usePortalChrome()
setChrome({ title: 'Đổi mật khẩu', back: '/portal/profile' })

const toast = usePortalToast()
const supabaseUser = useSupabaseUser()
const accountEmail = computed(() => (supabaseUser.value as { email?: string } | null)?.email ?? '')
const {
  change,
  saving,
  fieldErrors: serverFieldErrors,
  apiError,
} = usePortalPassword()

const form = reactive<TenantPasswordChangeInput>({
  current_password: '',
  password: '',
  password_confirmation: '',
})
const touched = reactive<Partial<Record<keyof TenantPasswordChangeInput, boolean>>>({})
const submitted = ref(false)
watch(usePortalSessionKey('password-form'), () => {
  Object.assign(form, { current_password: '', password: '', password_confirmation: '' })
  Object.assign(touched, { current_password: false, password: false, password_confirmation: false })
  submitted.value = false
}, { flush: 'sync' })

const validation = computed(() => tenantPasswordChangeSchema.safeParse(form))
const clientFieldErrors = computed<Record<string, string[]>>(() => (
  validation.value.success
    ? {}
    : validation.value.error.flatten().fieldErrors as Record<string, string[]>
))
const canSubmit = computed(() => validation.value.success && !saving.value)
const dirty = computed(() => Object.values(form).some(Boolean))
const guard = usePortalUnsavedChanges(dirty)
onBeforeRouteLeave(() => {
  if (saving.value) {
    toast.info('Mật khẩu đang được cập nhật. Vui lòng chờ kết quả trước khi rời trang.')
    return false
  }
  return guard.guardRouteLeave()
})
onMounted(() => { window.addEventListener('beforeunload', guard.onBeforeUnload) })
onBeforeUnmount(() => { window.removeEventListener('beforeunload', guard.onBeforeUnload) })

function touchField(field: keyof TenantPasswordChangeInput) {
  touched[field] = true
}

function visibleError(field: keyof TenantPasswordChangeInput): string | undefined {
  if (!touched[field] && !submitted.value) return undefined
  return clientFieldErrors.value[field]?.[0] ?? serverFieldErrors.value[field]?.[0]
}

async function onSubmit() {
  submitted.value = true
  if (!validation.value.success) return

  const changed = await change(validation.value.data)
  if (!changed) return

  form.current_password = ''
  form.password = ''
  form.password_confirmation = ''
  guard.allowNextLeave()
  toast.success('Đã đổi mật khẩu.')
  await navigateTo('/portal/profile')
}
</script>

<template>
  <div class="mx-auto w-full max-w-2xl px-4 py-5 lg:px-8 lg:py-8">
    <form class="space-y-5" @submit.prevent="onSubmit">
      <!-- Lets password managers store the new password against the signed-in account. -->
      <input
        type="text"
        name="username"
        autocomplete="username"
        :value="accountEmail"
        class="sr-only"
        tabindex="-1"
        aria-hidden="true"
        readonly
      >
      <PortalCard class="space-y-4">
        <div>
          <h2 class="portal-type-heading text-portal-title">
            Bảo vệ tài khoản
          </h2>
          <p class="mt-1 portal-type-caption text-portal-body">
            Xác nhận mật khẩu hiện tại trước khi tạo mật khẩu mới.
          </p>
        </div>

        <PortalInput
          v-model="form.current_password"
          label="Mật khẩu hiện tại"
          type="password"
          revealable
          autocomplete="current-password"
          required
          :disabled="saving"
          :error="visibleError('current_password')"
          @blur="touchField('current_password')"
        />

        <div class="border-t border-portal-border pt-4">
          <PortalInput
            v-model="form.password"
            label="Mật khẩu mới"
            type="password"
            revealable
            autocomplete="new-password"
            required
            hint="Từ 8 đến 72 ký tự và khác mật khẩu hiện tại."
            :disabled="saving"
            :error="visibleError('password')"
            @blur="touchField('password')"
          />

          <PortalInput
            v-model="form.password_confirmation"
            class="mt-1"
            label="Xác nhận mật khẩu mới"
            type="password"
            revealable
            autocomplete="new-password"
            required
            :disabled="saving"
            :error="visibleError('password_confirmation')"
            @blur="touchField('password_confirmation')"
          />
        </div>
      </PortalCard>

      <p
        v-if="apiError"
        role="alert"
        class="rounded-xl border border-portal-danger/25 bg-portal-danger/5 px-4 py-3 portal-type-body text-portal-danger-ink"
      >
        {{ apiError }}
      </p>

      <PortalButton
        type="submit"
        block
        :loading="saving"
        :disabled="!canSubmit"
      >
        Đổi mật khẩu
      </PortalButton>
    </form>
    <PortalBottomSheet :model-value="guard.discardOpen.value" title="Bỏ thay đổi?" @update:model-value="guard.onDiscardSheetUpdate">
      <p class="portal-type-body text-portal-body">Mật khẩu vừa nhập chưa được lưu.</p>
      <div data-confirm-actions class="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <PortalButton block data-autofocus @click="guard.keepEditing">Tiếp tục chỉnh sửa</PortalButton>
        <PortalButton variant="secondary" block class="!text-portal-danger-ink" @click="guard.discardChanges">Bỏ thay đổi</PortalButton>
      </div>
    </PortalBottomSheet>
  </div>
</template>
