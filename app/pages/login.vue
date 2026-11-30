<script setup lang="ts">
import { isPortalDevice } from '~/utils/auth/portal-device-hint'

definePageMeta({
  layout: 'auth',
  title: 'Đăng nhập',
  middleware: 'guest',
})

const { login, loginWithGoogle } = useAuth()
// Internal portal target kept by the auth middleware; useAuth re-validates it.
const route = useRoute()
const redirect = computed(() => (typeof route.query.redirect === 'string' ? route.query.redirect : undefined))

// Tenant accounts are created by management, so self-registration is hidden when the
// sign-in is for the portal or this device has opened the portal before (/register stays
// reachable directly). Decided after mount: the device hint lives in local storage and must
// not cause a hydration mismatch; the template reserves the line so nothing shifts.
const portalDevice = ref(true)
onMounted(() => { portalDevice.value = isPortalDevice() })
const showRegister = computed(() => !portalDevice.value && !redirect.value?.startsWith('/portal'))

const email = ref('')
const password = ref('')
const loading = ref(false)
const googleLoading = ref(false)
const errorMessage = ref<string | null>(null)

async function handleSubmit() {
  if (!email.value || !password.value) {
    errorMessage.value = 'Vui lòng nhập email và mật khẩu'
    return
  }

  loading.value = true
  errorMessage.value = null

  try {
    await login(email.value, password.value, redirect.value)
  }
  catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Đăng nhập thất bại'
    errorMessage.value = message
  }
  finally {
    loading.value = false
  }
}

async function handleGoogleLogin() {
  googleLoading.value = true
  errorMessage.value = null

  try {
    await loginWithGoogle(redirect.value)
  }
  catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Đăng nhập Google thất bại'
    errorMessage.value = message
    googleLoading.value = false
  }
}
</script>

<template>
  <div>
    <AuthConsoleCard
      eyebrow="Chào mừng trở lại"
      title="Đăng nhập Zeno House"
      subtitle="Đăng nhập bằng tài khoản của bạn để tiếp tục."
    >
      <form class="space-y-4" @submit.prevent="handleSubmit">
        <UiInput
          v-model="email"
          label="Email"
          type="email"
          placeholder="you@example.com"
          autocomplete="email"
          :disabled="loading"
          required
        >
          <template #prefix><IconMail class="size-4" aria-hidden="true" /></template>
        </UiInput>
        <AuthPasswordField
          v-model="password"
          label="Mật khẩu"
          placeholder="••••••••"
          autocomplete="current-password"
          :disabled="loading"
          required
        />

        <div class="flex justify-end">
          <NuxtLink to="/forgot-password" class="-mr-2 inline-flex min-h-11 items-center rounded-md px-2 text-xs font-medium text-cyan hover:text-cyan/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan/40">
            Quên mật khẩu?
          </NuxtLink>
        </div>

        <UiAlert v-if="errorMessage" severity="danger" role="alert">
          {{ errorMessage }}
        </UiAlert>

        <UiButton type="submit" class="w-full" size="md" :loading="loading">
          Đăng nhập
        </UiButton>
      </form>

      <div class="my-5 flex items-center gap-3">
        <div class="h-px flex-1 bg-dark-border" />
        <span class="text-xs text-muted">hoặc</span>
        <div class="h-px flex-1 bg-dark-border" />
      </div>

      <UiButton
        class="w-full"
        variant="secondary"
        size="md"
        :loading="googleLoading"
        :disabled="loading"
        @click="handleGoogleLogin"
      >
        <IconGoogle v-if="!googleLoading" class="h-4 w-4 shrink-0" aria-hidden="true" />
        Đăng nhập với Google
      </UiButton>
    </AuthConsoleCard>

    <p class="mt-6 text-center text-sm text-muted">
      Người thuê: đăng nhập bằng email và mật khẩu ban quản lý đã gửi cho bạn.
    </p>
    <!-- Always laid out (one line tall) so resolving the device hint after mount never shifts the page. -->
    <p data-register-line class="mt-2 min-h-5 text-center text-sm text-muted">
      <template v-if="showRegister">
        Chưa có tài khoản?
        <NuxtLink to="/register" class="font-medium text-cyan hover:text-cyan/80">Đăng ký</NuxtLink>
      </template>
    </p>
  </div>
</template>
