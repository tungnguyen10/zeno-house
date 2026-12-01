<script setup lang="ts">
import { POST_LOGIN_REDIRECT_STORAGE_KEY, resolvePostLoginRedirect } from '~/utils/auth-redirect'
import { requiresTenantOnboarding } from '~/utils/tenant-onboarding'

definePageMeta({
  layout: 'auth',
})

// @nuxtjs/supabase plugin (enforce: "pre") auto-exchanges the PKCE code
// via detectSessionInUrl during client initialization. Manually calling
// exchangeCodeForSession would fail because the verifier is already consumed.
// Instead, just watch for the session to be populated via onAuthStateChange.
const user = useSupabaseUser()
const errorMessage = ref<string | null>(null)
let timeoutId: ReturnType<typeof setTimeout>

function takePostLoginRedirect(): string | null {
  try {
    const value = sessionStorage.getItem(POST_LOGIN_REDIRECT_STORAGE_KEY)
    sessionStorage.removeItem(POST_LOGIN_REDIRECT_STORAGE_KEY)
    return value
  }
  catch {
    return null
  }
}

watch(user, async (newUser) => {
  if (newUser) {
    clearTimeout(timeoutId)
    if (requiresTenantOnboarding(newUser)) {
      await navigateTo('/auth/complete-account')
      return
    }
    const role = newUser.app_metadata?.role as string | null | undefined
    await navigateTo(resolvePostLoginRedirect(role, takePostLoginRedirect()))
  }
}, { immediate: true })

onMounted(() => {
  if (!user.value) {
    timeoutId = setTimeout(() => {
      if (!user.value) {
        errorMessage.value = 'Đăng nhập thất bại. Vui lòng thử lại.'
      }
    }, 8000)
  }
})

onUnmounted(() => {
  clearTimeout(timeoutId)
})
</script>

<template>
  <div class="rounded-2xl border border-dark-border bg-dark-surface p-6 text-center shadow-xl">
    <IconSpinner v-if="!errorMessage" class="mx-auto mb-4 h-6 w-6 animate-spin text-cyan" aria-hidden="true" />
    <IconAlertCircle v-else class="mx-auto mb-4 h-6 w-6 text-error" aria-hidden="true" />

    <p class="text-sm font-medium text-white">
      {{ errorMessage || 'Đang đăng nhập...' }}
    </p>

    <UiButton v-if="errorMessage" class="mt-5 w-full" variant="secondary" @click="navigateTo('/login')">
      Quay lại đăng nhập
    </UiButton>
  </div>
</template>
