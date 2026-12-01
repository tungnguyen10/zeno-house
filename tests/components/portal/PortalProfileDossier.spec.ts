import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { TenantProfile } from '~/types/tenant-portal'
import PortalProfileDossier from '~/components/portal/PortalProfileDossier.vue'

const profile: TenantProfile = {
  id: 'tenant-1',
  code: 'KH-024',
  status: 'active',
  fullName: 'Nguyễn Thanh Tùng',
  phone: '0901234567',
  email: 'tung@example.com',
  gender: 'male',
  dateOfBirth: '1995-08-12',
  occupation: 'Kỹ sư',
  permanentAddress: 'Quận 7, TP.HCM',
  idNumber: '079095001234',
  idIssuedDate: '2021-05-10',
  idIssuedPlace: 'Cục CSQLHC',
  emergencyContactName: 'Nguyễn Văn B',
  emergencyContactPhone: '0912345678',
}

const stubs = {
  NuxtLink: {
    props: ['to'],
    template: '<a :href="to"><slot /></a>',
  },
  PortalCard: {
    props: ['padded'],
    template: '<section><slot /></section>',
  },
  PortalChip: {
    props: ['tone'],
    template: '<span><slot /></span>',
  },
}

describe('PortalProfileDossier', () => {
  it('does not compile template helpers to native Object prototype methods', () => {
    const filename = resolve('app/components/portal/PortalProfileDossier.vue')
    const source = readFileSync(filename, 'utf8')
    const { descriptor } = parse(source, { filename })
    const script = compileScript(descriptor, { id: 'portal-profile-dossier' })
    const template = compileTemplate({
      source: descriptor.template?.content ?? '',
      filename,
      id: 'portal-profile-dossier',
      ssr: true,
      ssrCssVars: descriptor.cssVars,
      compilerOptions: { bindingMetadata: script.bindings },
    })

    expect(template.code).not.toContain('_toDisplayString(valueOf(')
  })

  it('renders every tenant profile field without housing data', () => {
    const wrapper = mount(PortalProfileDossier, {
      props: { profile },
      global: { stubs },
    })

    for (const value of [
      profile.fullName,
      profile.code,
      profile.phone,
      profile.email,
      'Nam',
      '12/08/1995',
      profile.occupation,
      profile.permanentAddress,
      profile.idNumber,
      '10/05/2021',
      profile.idIssuedPlace,
      profile.emergencyContactName,
      profile.emergencyContactPhone,
    ]) {
      expect(wrapper.text()).toContain(value)
    }
    expect(wrapper.text()).not.toContain('Phòng')
    expect(wrapper.text()).not.toContain('Hợp đồng')
  })

  it('matches the Figma identity-first account hierarchy', () => {
    const wrapper = mount(PortalProfileDossier, {
      props: { profile },
      global: { stubs },
    })

    expect(wrapper.get('a[href="/portal/profile/edit"]').text()).toContain('Sửa thông tin')
    expect(wrapper.text()).toContain('Thông tin cá nhân')
    expect(wrapper.text()).toContain('Liên hệ')
    expect(wrapper.text()).toContain('Giấy tờ tùy thân')
    expect(wrapper.text()).toContain('Liên hệ khẩn cấp')
    expect(wrapper.text()).not.toContain('Ghi chú')
    expect(wrapper.findAll('[data-profile-section]')).toHaveLength(4)
  })

  it('does not render internal notes from a stale profile object', () => {
    const wrapper = mount(PortalProfileDossier, {
      props: { profile: { ...profile, notes: 'PRIVATE INTERNAL FIXTURE' } as TenantProfile },
      global: { stubs },
    })
    expect(wrapper.text()).not.toContain('PRIVATE INTERNAL FIXTURE')
    expect(wrapper.find('[aria-labelledby="profile-notes-heading"]').exists()).toBe(false)
  })

  it('uses an explicit missing-value label', () => {
    const wrapper = mount(PortalProfileDossier, {
      props: {
        profile: {
          ...profile,
          occupation: null,
        },
      },
      global: { stubs },
    })

    expect(wrapper.text()).toContain('Chưa cập nhật')
  })

  it('renders a missing email without invoking the native valueOf helper', () => {
    const wrapper = mount(PortalProfileDossier, {
      props: {
        profile: {
          ...profile,
          email: null,
        },
      },
      global: { stubs },
    })

    expect(wrapper.text()).toContain('Chưa cập nhật')
  })

  it('shows read-only identity and a correction request without claiming verification', () => {
    const wrapper = mount(PortalProfileDossier, {
      props: { profile },
      global: { stubs },
    })

    expect(wrapper.text()).toContain('Giấy tờ tùy thân')
    expect(wrapper.get('a[href="/portal/requests?intent=profile-correction"]').text()).toContain('Yêu cầu chỉnh sửa')
    expect(wrapper.text()).toContain('Thông tin định danh được ban quản lý đối chiếu trước khi cập nhật.')
    expect(wrapper.find('input').exists()).toBe(false)
  })

  it('keeps identity numbers, images and the single correction action in one section', () => {
    const wrapper = mount(PortalProfileDossier, {
      props: { profile },
      slots: { 'identity-images': '<div data-test="identity-images">Ảnh CCCD</div>' },
      global: { stubs },
    })

    const identity = wrapper.get('[aria-labelledby="profile-identity-heading"]')
    expect(identity.text()).toContain(profile.idNumber)
    expect(identity.find('[data-test="identity-images"]').exists()).toBe(true)
    expect(wrapper.findAll('a[href="/portal/requests?intent=profile-correction"]')).toHaveLength(1)
  })
})
