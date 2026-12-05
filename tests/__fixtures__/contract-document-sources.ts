import type { ContractDocumentSources, DocParty } from '../../server/services/contract-documents/build-data'

export const docParty = (name: string, overrides: Partial<DocParty> = {}): DocParty => ({
  fullName: name, dateOfBirth: '1990-01-02', permanentAddress: '12 Lê Lợi, Huế',
  idNumber: '012345678901', idIssuedDate: '2021-05-01', idIssuedPlace: 'Cục CS QLHC', phone: '0901234567', ...overrides,
})

export function contractDocumentSources(overrides: Partial<ContractDocumentSources> = {}): ContractDocumentSources {
  return {
    contract: { contractCode: 'HD-2026-001', roomNumber: 'P101', startDate: '2026-11-12', endDate: '2027-11-11', monthlyRent: 3_000_000, deposit: 4_500_000, occupantCount: 3 },
    building: { name: 'Zeno', address: '1 Nguyễn Huệ', code: 'ZEN', electricityPricingType: 'per_kwh', defaultElectricityRate: 3500, waterPricingType: 'per_m3', defaultWaterRate: 15000, billingGenerationDay: 1, paymentDueDay: 5, gracePeriodDays: 5 } as never,
    lessor: {
      buildingId: 'b-1', lessorFullName: 'Chủ Nhà', lessorDateOfBirth: '1975-01-01', lessorPermanentAddress: 'Huế',
      lessorIdNumber: '012000000001', lessorIdIssuedDate: '2020-01-01', lessorIdIssuedPlace: 'Huế', lessorPhone: '0900000000',
      lessorIdentityMasked: false, brandName: 'Zeno House', defaultTermMonths: 12, defaultDepositMonths: 1.5,
      noticeDays: 30, depositRefundDays: 7, renewalMonths: 6, extraOccupantFee: 500000, drillingFee: 50000, fingerprintResetFee: 100000,
      signedCopies: 2, copiesPerParty: 1, updatedAt: '', updatedBy: null,
    },
    invoiceProfile: { bankName: 'VCB', accountHolder: 'CHU NHA', accountNumber: '0123', transferContentTemplate: '{building_code} {room_number} {invoice_code} {period}' },
    tenant: docParty('Người Thuê Giả Lập'),
    occupants: [docParty('Người Ở A'), docParty('Người Ở B')],
    vehicles: [{ id: 'v1', ownerName: 'Người Thuê', plateNumber: '59X1 123.45', vehicleType: 'Xe máy', note: null, sortOrder: 0 }],
    services: [
      { name: 'Vệ sinh', pricingType: 'fixed_per_room', amount: 50000, notes: null },
      { name: 'Giữ xe', pricingType: 'per_vehicle', amount: 100000, notes: 'Ngoài trời' },
    ],
    inventory: { sourceContractId: null, sourceContractCode: null, items: [{ id: 'i1', name: 'Giường đơn', quantity: 1, condition: 'good', unitValue: 2_000_000, note: null, sortOrder: 0 }] },
    handoverDate: '2026-11-12',
    signedDate: '2026-12-05',
    ...overrides,
  }
}
