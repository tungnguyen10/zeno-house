/** One TTL policy (seconds) for every storage signed URL. Values match what ran before the policy existed. */
export const SIGNED_URL_TTL = {
  contractDocument: 60,
  invoiceAsset: 600,
  avatar: 300,
  tenantDocument: 300,
  identityImage: 300,
  expenseReceipt: 300,
} as const

export const SIGNED_URL_MAX_TTL_SECONDS = 600
export const IDENTITY_SIGNED_URL_MAX_TTL_SECONDS = 300
