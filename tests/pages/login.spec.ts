import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'

const login = vi.fn()
const loginWithGoogle = vi.fn()
const navigateTo = vi.fn()

vi.stubGlobal('definePageMeta', vi.fn())
vi.stubGlobal('navigateTo', navigateTo)
vi.stubGlobal('useAuth', () => ({ login, loginWithGoogle }))
const routeQuery: Record<string, unknown> = {}
vi.stubGlobal('useRoute', () => ({ query: routeQuery }))

const LoginPage = (await import('../../app/pages/login.vue')).default

const UiInputStub = defineComponent({
  props: ['modelValue', 'type', 'disabled'],
  emits: ['update:modelValue'],
  template: `
    <input
      :type="type"
      :value="modelValue"
      :disabled="disabled"
      @input="$emit('update:modelValue', $event.target.value)"
    >
  `,
})

const UiButtonStub = defineComponent({
  props: ['type', 'loading', 'disabled'],
  template: `
    <button
      :type="type || 'button'"
      :disabled="loading || disabled"
      :data-loading="String(Boolean(loading))"
    ><slot /></button>
  `,
})

const AuthPasswordFieldStub = defineComponent({
  props: ['modelValue', 'disabled'],
  emits: ['update:modelValue'],
  template: `
    <input
      type="password"
      :value="modelValue"
      :disabled="disabled"
      @input="$emit('update:modelValue', $event.target.value)"
    >
  `,
})

function mountLogin() {
  return mount(LoginPage, {
    global: {
      stubs: {
        AuthPasswordField: AuthPasswordFieldStub,
        IconGoogle: true,
        IconMail: true,
        IconLogo: true,
        NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
        UiAlert: { template: '<div role="alert"><slot /></div>' },
        UiButton: UiButtonStub,
        UiInput: UiInputStub,
      },
    },
  })
}

async function fillCredentials(wrapper: ReturnType<typeof mountLogin>) {
  const [email, password] = wrapper.findAll('input')
  await email!.setValue('admin@zeno.test')
  await password!.setValue('wrong-password')
}

describe('login page', () => {
  beforeEach(() => {
    login.mockReset()
    loginWithGoogle.mockReset()
    navigateTo.mockReset()
    delete routeQuery.redirect
  })

  it('forwards the kept portal target to password sign-in', async () => {
    routeQuery.redirect = '/portal/notifications/n_1'
    login.mockResolvedValue(undefined)
    const wrapper = mountLogin()
    await fillCredentials(wrapper)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(login).toHaveBeenCalledWith('admin@zeno.test', 'wrong-password', '/portal/notifications/n_1')
  })

  it('shows the credentials error without redirecting', async () => {
    login.mockRejectedValue(new Error('Sai thông tin đăng nhập'))
    const wrapper = mountLogin()
    await fillCredentials(wrapper)

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toBe('Sai thông tin đăng nhập')
    expect(navigateTo).not.toHaveBeenCalled()
  })

  it('disables the submit button while login is in flight', async () => {
    let resolveLogin!: () => void
    login.mockReturnValue(new Promise<void>((resolve) => { resolveLogin = resolve }))
    const wrapper = mountLogin()
    await fillCredentials(wrapper)

    await wrapper.get('form').trigger('submit')

    const submit = wrapper.get('button[type="submit"]')
    expect(submit.attributes('disabled')).toBeDefined()
    expect(submit.attributes('data-loading')).toBe('true')

    resolveLogin()
    await flushPromises()

    expect(submit.attributes('disabled')).toBeUndefined()
    expect(submit.attributes('data-loading')).toBe('false')
  })

  it('puts the email form first and offers Google as the alternative (D8)', () => {
    const wrapper = mountLogin()
    const html = wrapper.html()
    expect(html.indexOf('<form')).toBeGreaterThan(-1)
    expect(html.indexOf('<form')).toBeLessThan(html.indexOf('Đăng nhập với Google'))
  })

  it('keeps the copy role-neutral and tells tenants which account to use (D8)', () => {
    const text = mountLogin().text()
    expect(text).not.toMatch(/công việc|vận hành/i)
    expect(text).toContain('Người thuê: đăng nhập bằng email và mật khẩu ban quản lý đã gửi cho bạn.')
  })

  it('reserves the register line before mount so revealing the link does not shift the page', () => {
    window.localStorage.removeItem('zeno-portal-device')
    const wrapper = mountLogin()
    // Before onMounted resolves the device hint, the link is hidden but its line is already laid out.
    expect(wrapper.get('[data-register-line]').classes()).toContain('min-h-5')
  })

  it('offers self-registration on a device with no tenant context', async () => {
    window.localStorage.removeItem('zeno-portal-device')
    const wrapper = mountLogin()
    await flushPromises()
    expect(wrapper.find('a[href="/register"]').exists()).toBe(true)
  })

  it('hides the register link when the sign-in is for the tenant portal (D8)', async () => {
    routeQuery.redirect = '/portal/invoices'
    const wrapper = mountLogin()
    await flushPromises()
    expect(wrapper.find('a[href="/register"]').exists()).toBe(false)
  })

  it('hides the register link on a device that has opened the tenant portal (D8)', async () => {
    window.localStorage.setItem('zeno-portal-device', '1')
    const wrapper = mountLogin()
    await flushPromises()
    expect(wrapper.find('a[href="/register"]').exists()).toBe(false)
    // The line keeps its height so nothing below shifts when the link resolves after mount.
    expect(wrapper.get('[data-register-line]').classes()).toContain('min-h-5')
    window.localStorage.removeItem('zeno-portal-device')
  })
})
