import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { mapTenant } from '~/utils/mappers/tenants'
import {
  tenantInvoiceListQuerySchema,
  tenantProfileUpdateSchema,
  tenantSupportRequestCreateSchema,
} from '~/utils/validators/tenant-portal'
import {
  mapTenantContractSummary,
  mapTenantInvoiceDetail,
  mapTenantInvoiceListItem,
  mapTenantProfile,
  mapTenantSupportRequest,
} from '~/utils/mappers/tenant-portal'

describe('tenant portal validators', () => {
  it('keeps exactly four self-service contact fields', () => {
    expect(tenantProfileUpdateSchema.parse({ phone: '0900000000', occupation: ' Fixture ', emergency_contact_name: null, emergency_contact_phone: null }))
      .toEqual({ phone: '0900000000', occupation: 'Fixture', emergency_contact_name: null, emergency_contact_phone: null })
    expect(tenantProfileUpdateSchema.safeParse({ full_name: 'Fixture', phone: '0900000000' }).success).toBe(false)
  })

  it('rejects profile updates with no whitelisted fields', () => {
    expect(tenantProfileUpdateSchema.safeParse({ status: 'archived', tenant_id: 'tenant-2' }).success).toBe(false)
    expect(tenantProfileUpdateSchema.safeParse({}).success).toBe(false)
  })

  it('normalizes invoice pagination defaults and bounds', () => {
    expect(tenantInvoiceListQuerySchema.parse({})).toEqual({ page: 1, page_size: 20 })
    expect(tenantInvoiceListQuerySchema.safeParse({ page_size: 101 }).success).toBe(false)
  })

  it('accepts an optional invoice scope and rejects unknown ones', () => {
    expect(tenantInvoiceListQuerySchema.parse({ scope: 'outstanding' })).toEqual({ page: 1, page_size: 20, scope: 'outstanding' })
    expect(tenantInvoiceListQuerySchema.parse({ scope: 'history', page: '2' })).toMatchObject({ page: 2, scope: 'history' })
    expect(tenantInvoiceListQuerySchema.safeParse({ scope: 'draft' }).success).toBe(false)
  })

  it('accepts support request content and strips client-declared context', () => {
    expect(tenantSupportRequestCreateSchema.parse({
      title: '  Leaking tap  ',
      description: '  Water is leaking under the sink.  ',
      tenant_id: 'other-tenant',
      building_id: 'other-building',
      contract_id: 'other-contract',
      status: 'resolved',
      attachment: {
        name: 'photo.jpg',
        mimeType: 'image/jpeg',
        size: 1024,
      },
    })).toEqual({
      title: 'Leaking tap',
      description: 'Water is leaking under the sink.',
      attachment: {
        name: 'photo.jpg',
        mimeType: 'image/jpeg',
        size: 1024,
      },
    })
  })

  it('rejects empty support request content and invalid attachment metadata', () => {
    expect(tenantSupportRequestCreateSchema.safeParse({
      title: ' ',
      description: 'Details',
    }).success).toBe(false)
    expect(tenantSupportRequestCreateSchema.safeParse({
      title: 'Issue',
      description: 'Details',
      attachment: { name: 'bad.txt', mimeType: 'text/plain', size: 10 },
    }).success).toBe(false)
  })
})

describe('tenant portal mappers', () => {
  it('maps only safe tenant profile fields', () => {
    const row = {
      id: 'tenant-1',
      code: 'T-001',
      status: 'active',
      full_name: 'Nguyen Van A',
      phone: '0901234567',
      email: 'tenant@example.com',
      gender: 'male',
      date_of_birth: '1990-01-01',
      occupation: 'Engineer',
      permanent_address: '12 Le Loi, HCM',
      id_number: '012345678901',
      id_issued_date: '2018-05-20',
      id_issued_place: 'Cuc Canh sat QLHC',
      emergency_contact_name: 'Tran Thi B',
      emergency_contact_phone: '0907654321',
      notes: 'Call after 5pm',
    }
    const profile = mapTenantProfile(row)

    expect(profile).toEqual({
      id: 'tenant-1',
      code: 'T-001',
      status: 'active',
      fullName: 'Nguyen Van A',
      phone: '0901234567',
      email: 'tenant@example.com',
      gender: 'male',
      dateOfBirth: '1990-01-01',
      occupation: 'Engineer',
      permanentAddress: '12 Le Loi, HCM',
      idNumber: '012345678901',
      idIssuedDate: '2018-05-20',
      idIssuedPlace: 'Cuc Canh sat QLHC',
      emergencyContactName: 'Tran Thi B',
      emergencyContactPhone: '0907654321',
    })
    expect(profile).not.toHaveProperty('notes')
    expect(mapTenant(row as never).notes).toBe('Call after 5pm')
  })

  it('maps an active contract summary with room and building labels', () => {
    const summary = mapTenantContractSummary({
      id: 'contract-1',
      contract_code: 'C-001',
      start_date: '2026-01-01',
      end_date: '2026-12-31',
      monthly_rent: 5000000,
      deposit: 10000000,
      payment_due_day: 5,
      occupant_count: 2,
      discount_amount: 150000,
      surcharge_amount: 50000,
      status: 'active',
      rooms: { room_number: 'A101', buildings: { name: 'Zeno One', payment_due_day: 10 } },
    }, 'roommate', 'Nguyen Van Chinh')

    expect(summary).toMatchObject({
      id: 'contract-1',
      contractCode: 'C-001',
      roomNumber: 'A101',
      buildingName: 'Zeno One',
      monthlyRent: 5000000,
      deposit: 10000000,
      paymentDueDay: 5,
      paymentDueDaySource: 'contract',
      occupantCount: 2,
      discountAmount: 150000,
      surchargeAmount: 50000,
      status: 'active',
      assignmentRole: 'roommate',
      primaryTenantName: 'Nguyen Van Chinh',
    })
    expect(summary).not.toHaveProperty('notes')
  })

  it('resolves the payment due day from the building without exposing contract notes', () => {
    const summary = mapTenantContractSummary({
      id: 'contract-1', contract_code: 'C-001', start_date: '2026-01-01', end_date: '2026-12-31',
      monthly_rent: 5_000_000, deposit: 5_000_000, payment_due_day: null,
      occupant_count: 1, discount_amount: 0, surcharge_amount: 0, status: 'active',
      rooms: { room_number: 'A101', buildings: { name: 'Zeno One', payment_due_day: 12 } },
    })

    expect(summary.paymentDueDay).toBe(12)
    expect(summary.paymentDueDaySource).toBe('building')
    expect(summary).not.toHaveProperty('notes')
  })

  it('exposes only the building management phone and Zalo to the tenant (D7)', () => {
    const base = {
      id: 'contract-1', contract_code: 'C-001', start_date: '2026-01-01', end_date: '2026-12-31',
      monthly_rent: 5_000_000, deposit: 5_000_000, payment_due_day: null,
      occupant_count: 1, discount_amount: 0, surcharge_amount: 0, status: 'active',
    }
    const withContact = mapTenantContractSummary({
      ...base,
      rooms: {
        room_number: 'A101',
        buildings: {
          name: 'Zeno One',
          payment_due_day: 12,
          management_contact_phone: '0901234567',
          management_contact_zalo: null,
          address: '12 Private Street',
          owner_user_id: 'owner-1',
        },
      },
    } as never)
    expect(withContact.managementContact).toEqual({ phone: '0901234567', zalo: null })
    expect(JSON.stringify(withContact)).not.toContain('12 Private Street')
    expect(JSON.stringify(withContact)).not.toContain('owner-1')

    const without = mapTenantContractSummary({
      ...base,
      rooms: { room_number: 'A101', buildings: { name: 'Zeno One', payment_due_day: 12, management_contact_phone: null, management_contact_zalo: null } },
    } as never)
    expect(without.managementContact).toBeNull()
  })

  it('selects only the two contact columns from the building for the housing DTO (D7)', () => {
    const housing = readFileSync(resolve('server/repositories/tenant-portal/housing.ts'), 'utf8')
    expect(housing).toContain("buildings!inner(name, payment_due_day)")
    expect(housing).toContain(".select('management_contact_phone, management_contact_zalo'")
  })

  it('maps invoice list and detail into camel-case DTOs', () => {
    const row = {
      id: 'invoice-1',
      invoice_code: 'INV-001',
      billing_period_id: 'period-1',
      period_year: 2026,
      period_month: 7,
      building_id: 'building-1',
      building_name: 'Zeno One',
      building_slug: 'zeno-one',
      room_id: 'room-1',
      room_number: 'A101',
      contract_id: 'contract-1',
      contract_code: 'C-001',
      tenant_id: 'tenant-1',
      tenant_name: 'Nguyen Van A',
      total_amount: 5500000,
      paid_amount: 1000000,
      balance_amount: 4500000,
      due_date: '2026-07-10',
      grace_period_days: 0,
      overdue_date: '2026-07-10',
      status: 'overdue' as const,
      issued_at: '2026-07-01T00:00:00.000Z',
      voided_at: null,
      void_reason: null,
      notes: null,
    }

    const item = mapTenantInvoiceListItem(row)
    expect(item).toMatchObject({
      id: 'invoice-1',
      invoiceCode: 'INV-001',
      periodYear: 2026,
      roomNumber: 'A101',
      status: 'overdue',
      balanceAmount: 4500000,
    })

    const detail = mapTenantInvoiceDetail(row, [{
      id: 'charge-1',
      invoice_id: 'invoice-1',
      charge_type: 'rent',
      label: 'Rent',
      quantity: 1,
      unit_price: 5000000,
      amount: 5000000,
      sort_order: 0,
    }])
    expect(detail.charges).toEqual([{
      id: 'charge-1',
      chargeType: 'rent',
      label: 'Rent',
      quantity: 1,
      unitPrice: 5000000,
      amount: 5000000,
      sortOrder: 0,
      meterReading: null,
    }])
  })

  it('maps a support request with server-derived context and a signed attachment URL', () => {
    expect(mapTenantSupportRequest({
      id: 'request-1',
      tenant_id: 'tenant-1',
      building_id: 'building-1',
      contract_id: 'contract-1',
      title: 'Leaking tap',
      description: 'Water is leaking under the sink.',
      status: 'new',
      attachment_path: 'tenant-1/requests/request-1/photo.jpg',
      created_at: '2026-07-17T10:00:00.000Z',
      updated_at: '2026-07-17T10:00:00.000Z',
    }, 'https://signed.test/photo')).toEqual({
      id: 'request-1',
      tenantId: 'tenant-1',
      buildingId: 'building-1',
      contractId: 'contract-1',
      invoiceId: null,
      invoiceCode: null,
      title: 'Leaking tap',
      description: 'Water is leaking under the sink.',
      status: 'new',
      attachmentSignedUrl: 'https://signed.test/photo',
      attachmentUnavailable: false,
      publicResponse: null,
      respondedAt: null,
      createdAt: '2026-07-17T10:00:00.000Z',
      updatedAt: '2026-07-17T10:00:00.000Z',
    })
  })
})
